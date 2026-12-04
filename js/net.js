// 一閃 — 通信（公開 MQTT 中継サーバー経由の2台対戦）
// ・MQTT 3.1.1 over WebSocket の最小クライアント（QoS0 のみ）
// ・複数の中継サーバーに同時接続し、届いた中で一番新しい状態を採用する
// ・各端末は「自分の状態一式」を送り続ける（取りこぼしても自動で追いつく）
// ・2台が同じ中継サーバーに1つでもつながれば対戦できる。学校や会社の回線は
//   443番以外のポートを止めることが多いので、443番のサーバーを複数入れておく

export const BROKERS = [
  { name: 'EMQX', url: 'wss://broker.emqx.io:8084/mqtt' },
  { name: 'HiveMQ', url: 'wss://broker.hivemq.com:8884/mqtt' },
  { name: 'Eclipse', url: 'wss://mqtt.eclipseprojects.io/mqtt' }, // 443番
  { name: 'shiftr.io', url: 'wss://public:public@public.cloud.shiftr.io' }, // 443番（公開用の共通ID）
  { name: 'Mosquitto', url: 'wss://test.mosquitto.org:8081' },
];
const LOBBY_GHOST_MS = 10000; // 対戦前、この時間なにも届かない相手は「いなくなった」とみなす

const enc = new TextEncoder();
const dec = new TextDecoder();

// 通信そのものが禁止された環境（Claude アプリ内のページなど）を見分ける
const health = { blocked: false, listeners: [] };
function markBlocked() {
  if (health.blocked) return;
  health.blocked = true;
  for (const f of health.listeners) { try { f(); } catch (e) { /* noop */ } }
}
export function onNetBlocked(fn) { health.listeners.push(fn); if (health.blocked) fn(); }
if (typeof document !== 'undefined') {
  document.addEventListener('securitypolicyviolation', (e) => {
    if (/^wss?:/i.test(e.blockedURI || '') || /connect-src/.test(e.effectiveDirective || e.violatedDirective || '')) markBlocked();
  });
}

function varLen(n) {
  const out = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 0x80;
    out.push(b);
  } while (n > 0);
  return out;
}
function str(s) {
  const b = enc.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
}
function packet(type, body) {
  return new Uint8Array([type, ...varLen(body.length), ...body]);
}

// 'wss://user:pass@host/path' → 接続先と、CONNECT で送る名前・合言葉に分ける
function parseBroker(b) {
  const def = typeof b === 'string' ? { url: b } : b;
  try {
    const u = new URL(def.url);
    const user = decodeURIComponent(u.username), pass = decodeURIComponent(u.password);
    u.username = ''; u.password = '';
    return { name: def.name || u.hostname, url: u.toString(), user, pass };
  } catch (e) {
    return { name: def.name || String(def.url), url: String(def.url), user: '', pass: '' };
  }
}

class MqttWs {
  constructor(broker, clientId, topic, { onMessage, onState }) {
    const b = parseBroker(broker);
    this.name = b.name;
    this.url = b.url;
    this.user = b.user;
    this.pass = b.pass;
    this.clientId = clientId;
    this.topic = topic;
    this.onMessage = onMessage;
    this.onState = onState;
    this.ws = null;
    this.ok = false;
    this.alive = true;
    this.retry = 0;
    this.buf = new Uint8Array(0);
    this.pid = 1;
    this.ping = null;
    this.timer = null;
    this.lastRx = 0;
    this.fails = 0; // 前回つながってから失敗した回数（画面の診断用）
    this.echo = 0; // 自分の送った状態がこのサーバー経由で戻ってきた時刻
    this.peer = 0; // 相手の状態がこのサーバー経由で届いた時刻
    this.refused = 0; // CONNACK の拒否コード
    this.open();
  }

  open() {
    if (!this.alive) return;
    let ws;
    try {
      ws = new WebSocket(this.url, ['mqtt']);
    } catch (e) {
      if (e && e.name === 'SecurityError') markBlocked();
      this.fails++;
      this.schedule();
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    const giveUp = setTimeout(() => { if (!this.ok) try { ws.close(); } catch (e) { /* noop */ } }, 8000);
    ws.onopen = () => {
      // 接続フラグ：0x02 = clean session、0x80/0x40 = 名前・合言葉つき
      const flags = 0x02 | (this.user ? 0x80 : 0) | (this.pass ? 0x40 : 0);
      const body = [...str('MQTT'), 4, flags, 0, 30, ...str(this.clientId)];
      if (this.user) body.push(...str(this.user));
      if (this.pass) body.push(...str(this.pass));
      this.send(packet(0x10, body));
    };
    ws.onmessage = (e) => {
      this.lastRx = Date.now();
      const chunk = new Uint8Array(e.data);
      const joined = new Uint8Array(this.buf.length + chunk.length);
      joined.set(this.buf);
      joined.set(chunk, this.buf.length);
      this.buf = joined;
      this.parse();
    };
    // 切れた・つながらなかった（環境によって close が来ず error だけのこともある）
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      clearTimeout(giveUp);
      if (this.ws !== ws) return; // 張り直した後の古い接続
      if (!this.ok) this.fails++;
      this.down();
      this.schedule();
    };
    ws.onclose = end;
    ws.onerror = () => { if (ws.readyState !== 1) end(); };
  }

  parse() {
    let i = 0;
    const b = this.buf;
    while (i < b.length) {
      const start = i;
      const head = b[i++];
      let mult = 1, len = 0, byte;
      do {
        if (i >= b.length) { i = start; this.buf = b.slice(start); return; }
        byte = b[i++];
        len += (byte & 127) * mult;
        mult *= 128;
      } while (byte & 128);
      if (i + len > b.length) { this.buf = b.slice(start); return; }
      this.handle(head, b.subarray(i, i + len));
      i += len;
    }
    this.buf = new Uint8Array(0);
  }

  handle(head, body) {
    const type = head >> 4;
    if (type === 2) { // CONNACK
      if (body[1] === 0) {
        this.ok = true;
        this.retry = 0;
        this.fails = 0;
        this.refused = 0;
        const id = this.pid++;
        this.send(packet(0x82, [id >> 8, id & 255, ...str(this.topic), 0]));
        clearInterval(this.ping);
        this.ping = setInterval(() => {
          // 応答が途絶えた接続（スマホの裏に回した後など）は切って張り直す
          if (Date.now() - this.lastRx > 50000) { try { this.ws.close(); } catch (e) { /* noop */ } return; }
          this.send(new Uint8Array([0xc0, 0]));
        }, 20000);
        this.onState();
      } else {
        this.refused = body[1];
        try { this.ws.close(); } catch (e) { /* noop */ }
      }
    } else if (type === 3) { // PUBLISH
      const qos = (head >> 1) & 3;
      const tl = (body[0] << 8) | body[1];
      const topic = dec.decode(body.subarray(2, 2 + tl));
      let p = 2 + tl;
      if (qos > 0) p += 2;
      try { this.onMessage(topic, dec.decode(body.subarray(p))); } catch (e) { console.warn(e); }
    }
  }

  send(bytes) {
    if (this.ws && this.ws.readyState === 1) {
      try { this.ws.send(bytes); return true; } catch (e) { return false; }
    }
    return false;
  }

  publish(topic, text) {
    if (!this.ok) return false;
    return this.send(packet(0x30, [...str(topic), ...enc.encode(text)]));
  }

  down() {
    const was = this.ok;
    this.ok = false;
    clearInterval(this.ping);
    if (was) this.onState();
  }

  // 画面に戻ったときなど：切れていたらすぐ張り直す
  wake() {
    if (!this.alive) return;
    if (this.ok && Date.now() - this.lastRx > 30000) { try { this.ws.close(); } catch (e) { /* noop */ } return; }
    if (this.ok || (this.ws && this.ws.readyState === 0)) return;
    clearTimeout(this.timer);
    this.retry = 0;
    this.open();
  }

  schedule() {
    if (!this.alive) return;
    clearTimeout(this.timer);
    const wait = Math.min(10000, 800 * 2 ** this.retry++);
    this.timer = setTimeout(() => this.open(), wait);
  }

  close() {
    this.alive = false;
    clearTimeout(this.timer);
    clearInterval(this.ping);
    if (this.ws) {
      try { if (this.ok) this.ws.send(new Uint8Array([0xe0, 0])); } catch (e) { /* noop */ }
      try { this.ws.close(); } catch (e) { /* noop */ }
    }
    this.ok = false;
  }
}

// 複数サーバーへの同時接続
export class Relay {
  constructor({ urls, topic, onMessage, onState }) {
    // クライアントIDは英数字だけ（どのサーバーでも必ず受け付けられる形）
    const cid = 'issen' + randomId(10);
    this.topic = topic;
    this.links = urls.map((u, k) => new MqttWs(u, `${cid}${k}`, topic, {
      onMessage: (t, text) => onMessage(text, k),
      onState: () => onState(this.count()),
    }));
  }
  count() { return this.links.filter((l) => l.ok).length; }
  // 画面の診断用：サーバーごとの状態
  report() {
    const now = Date.now();
    return this.links.map((l) => ({
      name: l.name,
      state: l.ok ? 'ok' : l.fails > 0 ? 'fail' : 'wait',
      echo: l.ok && now - l.echo < 8000,
      peer: now - l.peer < 8000,
      refused: l.refused,
    }));
  }
  publish(obj) {
    const text = JSON.stringify(obj);
    let n = 0;
    for (const l of this.links) if (l.publish(this.topic, text)) n++;
    return n;
  }
  wake() { for (const l of this.links) l.wake(); }
  close() { for (const l of this.links) l.close(); }
}

// ---- 部屋（2人の組み合わせと状態の同期） ------------------------------

export function randomId(n = 10) {
  const a = 'abcdefghijkmnopqrstuvwxyz23456789';
  let s = '';
  const r = crypto.getRandomValues(new Uint8Array(n));
  for (const x of r) s += a[x % a.length];
  return s;
}

export function newRoomCode() {
  const r = crypto.getRandomValues(new Uint32Array(1))[0];
  return String(1000 + (r % 9000));
}

// st（自分の状態）:
//   role 'h'|'g' / name / title / partner / rd(準備できた試合番号) / m(試合番号)
//   c[] コミット / r[] 公開（"手.塩"）/ w 迷った回数（wt 手番の）/ bye 退出
export class Room {
  // id は入室ごとに新しく作る（同じ端末が入り直しても、相手が古い番号の続きと取り違えない）
  constructor({ code, role, id = randomId(12), name, title, brokers = BROKERS, onChange, ghostMs = LOBBY_GHOST_MS }) {
    this.code = code;
    this.id = id;
    this.ghostMs = ghostMs;
    this.inMatch = false; // 一度でも試合が始まったら true（対戦前だけ相手の入れ替えを許す）
    this.closed = false;
    this.onChange = onChange || (() => {});
    this.seq = 0;
    this.st = { role, name, title, partner: null, rd: -1, m: -1, c: [], r: [], w: 0, wt: -1, bye: false };
    this.peers = new Map(); // id -> { st, seq, seen }
    this.oppId = null;
    this.status = 'connecting';
    this.links = 0;
    this.started = Date.now();
    this.relay = new Relay({
      urls: brokers,
      topic: `issen-duel/v1/${code}`,
      onMessage: (text, k) => this.receive(text, k),
      onState: (n) => {
        const more = n > this.links; // つながったサーバーが増えたら、すぐ自分の状態を流す
        this.links = n;
        if (more) this.send();
        this.evaluate();
        this.onChange('link');
      },
    });
    this.beat = setInterval(() => { this.send(); this.evaluate(); this.onChange('tick'); }, 2000);
  }

  get opp() {
    const p = this.oppId && this.peers.get(this.oppId);
    return p ? p.st : null;
  }
  oppSeen() {
    const p = this.oppId && this.peers.get(this.oppId);
    return p ? Date.now() - p.seen : Infinity;
  }

  update(patch) {
    Object.assign(this.st, patch);
    this.seq++;
    this.send();
    this.evaluate();
  }

  send() {
    this.relay.publish({ v: 1, id: this.id, seq: this.seq, st: this.st });
  }

  receive(text, k = -1) {
    let msg;
    try { msg = JSON.parse(text); } catch (e) { return; }
    if (!msg || msg.v !== 1 || typeof msg.id !== 'string') return;
    const link = this.relay && this.relay.links[k];
    if (msg.id === this.id) { if (link) link.echo = Date.now(); return; } // 自分の声が戻ってきた＝このサーバーは使える
    if (!msg.st || typeof msg.st !== 'object' || typeof msg.seq !== 'number') return;
    if (link) link.peer = Date.now();
    const known = this.peers.get(msg.id);
    if (known) {
      known.seen = Date.now();
      if (msg.seq <= known.seq) return;
      known.seq = msg.seq;
      known.st = clean(msg.st);
    } else {
      this.peers.set(msg.id, { st: clean(msg.st), seq: msg.seq, seen: Date.now() });
      this.send(); // 新しい相手にはすぐ自分の状態を見せる
    }
    this.evaluate();
    this.onChange('msg');
  }

  // 組み合わせを決める
  evaluate() {
    const before = this.status;
    // 対戦前に相手がいなくなったら、組み合わせを解いて待ち直す
    //  ・ホスト：ゲストが退出した／応答が途絶えた → 部屋を開け直す（入り直しを受け付ける）
    //  ・ゲスト：ホストの応答が途絶えた → 探し直す（退出なら「相手が部屋を出ました」のまま）
    if (this.oppId && !this.inMatch && !this.closed) {
      const o = this.peers.get(this.oppId);
      const ghost = !o || (!o.st.bye && Date.now() - o.seen > this.ghostMs);
      if (ghost || (o.st.bye && this.st.role === 'h')) {
        this.peers.delete(this.oppId);
        this.oppId = null;
        this.update({ partner: null }); // ここから evaluate がもう一度走り、状態の変化も知らせる
        return;
      }
    }
    if (this.links === 0 && this.status !== 'paired') this.status = 'connecting';
    if (this.st.role === 'h') {
      if (this.oppId) {
        const o = this.peers.get(this.oppId);
        if (o && o.st.bye) this.status = 'left';
        else this.status = 'paired';
      } else {
        for (const [pid, p] of this.peers) {
          if (p.st.role === 'g' && !p.st.bye && Date.now() - p.seen < this.ghostMs && (p.st.partner === null || p.st.partner === this.id)) {
            this.oppId = pid;
            this.update({ partner: pid });
            return;
          }
        }
        if (this.links > 0) this.status = 'waiting';
      }
    } else {
      if (this.oppId) {
        const o = this.peers.get(this.oppId);
        if (o && o.st.bye) this.status = 'left';
        else if (o && o.st.partner && o.st.partner !== this.id) this.status = 'full';
        else this.status = o && o.st.partner === this.id ? 'paired' : 'searching';
      } else {
        let full = false;
        for (const [pid, p] of this.peers) {
          if (p.st.role !== 'h' || p.st.bye || Date.now() - p.seen > this.ghostMs) continue;
          if (p.st.partner === null || p.st.partner === this.id) {
            this.oppId = pid;
            this.update({ partner: pid });
            return;
          }
          full = true;
        }
        if (this.links > 0) this.status = full ? 'full' : 'searching';
      }
    }
    if (before !== this.status) this.onChange('status');
  }

  wake() {
    this.relay.wake();
    this.send();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.st.bye = true;
    this.seq++;
    this.send();
    clearInterval(this.beat);
    setTimeout(() => this.relay.close(), 300);
  }
}

function clean(st) {
  const s = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const arr = (v, n) => (Array.isArray(v) ? v.slice(0, 200).map((x) => s(x, n)) : []);
  const int = (v, d) => (Number.isInteger(v) ? v : d);
  return {
    role: st.role === 'h' ? 'h' : 'g',
    name: s(st.name, 12) || '名無し',
    title: s(st.title, 8),
    partner: typeof st.partner === 'string' ? st.partner.slice(0, 24) : null,
    rd: int(st.rd, -1),
    m: int(st.m, -1),
    c: arr(st.c, 24),
    r: arr(st.r, 24),
    w: int(st.w, 0),
    wt: int(st.wt, -1),
    bye: st.bye === true,
  };
}

// ---- コミット・リビール ----------------------------------------------

export async function digest(text) {
  try {
    if (crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
      return [...new Uint8Array(buf)].slice(0, 8).map((x) => x.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) { /* 下のフォールバックへ */ }
  // 非セキュアな環境用の簡易ハッシュ
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (const ch of enc.encode(text)) {
    h1 = Math.imul(h1 ^ ch, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ ch, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function commitText(act, salt, turn, match, id) {
  return `${act}.${salt}.${turn}.${match}.${id}`;
}
