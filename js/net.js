// 一閃 — 通信（公開 MQTT 中継サーバー経由の2台対戦）
// ・MQTT 3.1.1 over WebSocket の最小クライアント（QoS0 のみ）
// ・複数の中継サーバーに同時接続し、届いた中で一番新しい状態を採用する
// ・各端末は「自分の状態一式」を送り続ける（取りこぼしても自動で追いつく）

export const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://mqtt.eclipseprojects.io/mqtt',
];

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

class MqttWs {
  constructor(url, clientId, topic, { onMessage, onState }) {
    this.url = url;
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
    this.open();
  }

  open() {
    if (!this.alive) return;
    let ws;
    try {
      ws = new WebSocket(this.url, ['mqtt']);
    } catch (e) {
      if (e && e.name === 'SecurityError') markBlocked();
      this.schedule();
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    const giveUp = setTimeout(() => { if (!this.ok) try { ws.close(); } catch (e) { /* noop */ } }, 8000);
    ws.onopen = () => {
      const body = [...str('MQTT'), 4, 0x02, 0, 30, ...str(this.clientId)];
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
    ws.onclose = () => {
      clearTimeout(giveUp);
      this.down();
      this.schedule();
    };
    ws.onerror = () => { /* onclose が続けて呼ばれる */ };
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
    const cid = 'issen-' + Math.random().toString(36).slice(2, 10);
    this.topic = topic;
    this.links = urls.map((u, k) => new MqttWs(u, `${cid}-${k}`, topic, {
      onMessage: (t, text) => onMessage(text, k),
      onState: () => onState(this.count()),
    }));
  }
  count() { return this.links.filter((l) => l.ok).length; }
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
  constructor({ code, role, id, name, title, brokers = BROKERS, onChange }) {
    this.code = code;
    this.id = id;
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
      onMessage: (text) => this.receive(text),
      onState: (n) => {
        const first = this.links === 0 && n > 0;
        this.links = n;
        if (first) this.send();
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

  receive(text) {
    let msg;
    try { msg = JSON.parse(text); } catch (e) { return; }
    if (!msg || msg.v !== 1 || typeof msg.id !== 'string' || msg.id === this.id) return;
    if (!msg.st || typeof msg.st !== 'object' || typeof msg.seq !== 'number') return;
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
    if (this.links === 0 && this.status !== 'paired') this.status = 'connecting';
    if (this.st.role === 'h') {
      if (this.oppId) {
        const o = this.peers.get(this.oppId);
        if (o && o.st.bye) this.status = 'left';
        else this.status = 'paired';
      } else {
        for (const [pid, p] of this.peers) {
          if (p.st.role === 'g' && !p.st.bye && (p.st.partner === null || p.st.partner === this.id)) {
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
          if (p.st.role !== 'h' || p.st.bye) continue;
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
    partner: typeof st.partner === 'string' ? st.partner.slice(0, 20) : null,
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
