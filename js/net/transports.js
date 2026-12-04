// Transports all expose the same small interface:
//   events: 'open' (the other device is connected), 'close', 'message' (object), 'status' (string)
//   send(obj), dropPeer(), destroy(), connected (bool), kind ('peer' | 'ws' | 'loop')
//
// - PeerHostTransport / PeerGuestTransport: WebRTC DataChannel via PeerJS (GitHub Pages version)
// - WsTransport: WebSocket relay through `node server.js` (local version)
// - createLoopPair: in-memory pair with artificial latency (CPU practice / demo)

import { Emitter } from '../util.js';
import { ROOM_PREFIX } from '../config.js';

function peerOptions() {
  // Optional override for testing with a self-hosted PeerServer:
  //   ?peerhost=localhost&peerport=9000&peerpath=/&peersecure=0
  const p = new URLSearchParams(location.search);
  const opts = { debug: 1 };
  if (p.get('peerhost')) {
    opts.host = p.get('peerhost');
    opts.port = Number(p.get('peerport') || 9000);
    opts.path = p.get('peerpath') || '/';
    opts.secure = p.get('peersecure') === '1';
  }
  return opts;
}

const SERVER_ERRORS = new Set(['network', 'server-error', 'socket-error', 'socket-closed', 'browser-incompatible']);

export class PeerHostTransport extends Emitter {
  constructor(code) {
    super();
    this.kind = 'peer';
    this.code = code;
    this.conn = null;
    this.connected = false;
    this.destroyed = false;
    this.serverReady = false;
    if (typeof window.Peer !== 'function') {
      setTimeout(() => this.emit('status', 'no-webrtc'), 0);
      return;
    }
    this._open();
  }

  _open() {
    const peer = (this.peer = new window.Peer(ROOM_PREFIX + this.code, peerOptions()));
    peer.on('open', () => {
      this.serverReady = true;
      this.emit('status', 'ready');
    });
    peer.on('connection', (conn) => this._accept(conn));
    peer.on('disconnected', () => {
      this.serverReady = false;
      if (this.destroyed) return;
      this.emit('status', 'reconnecting');
      setTimeout(() => {
        if (!this.destroyed && peer.disconnected && !peer.destroyed) {
          try { peer.reconnect(); } catch (e) { console.warn(e); }
        }
      }, 1500);
    });
    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') this.emit('status', 'id-taken');
      else if (SERVER_ERRORS.has(err.type)) this.emit('status', 'server-error');
      else console.warn('peer error', err.type, err);
    });
  }

  _accept(conn) {
    conn.on('open', () => {
      // The newest connection wins: this lets a reloaded iPhone take over its old slot.
      if (this.conn && this.conn !== conn) {
        try { this.conn.close(); } catch { /* ignore */ }
      }
      const wasConnected = this.connected;
      this.conn = conn;
      this.connected = true;
      if (wasConnected) this.emit('close');
      this.emit('open');
    });
    conn.on('data', (d) => {
      if (conn === this.conn) this.emit('message', d);
    });
    conn.on('close', () => {
      if (conn === this.conn) {
        this.conn = null;
        this.connected = false;
        this.emit('close');
      }
    });
    conn.on('error', (e) => console.warn('connection error', e));
  }

  send(msg) {
    const c = this.conn;
    if (c && c.open) {
      try { c.send(msg); } catch (e) { console.warn(e); }
    }
  }

  dropPeer() {
    const c = this.conn;
    if (!c) return;
    this.conn = null;
    this.connected = false;
    try { c.close(); } catch { /* ignore */ }
    this.emit('close');
  }

  destroy() {
    this.destroyed = true;
    try { this.peer && this.peer.destroy(); } catch { /* ignore */ }
  }
}

export class PeerGuestTransport extends Emitter {
  constructor(code) {
    super();
    this.kind = 'peer';
    this.code = code;
    this.conn = null;
    this.connected = false;
    this.connecting = false;
    this.destroyed = false;
    this.retry = 0;
    this._retryTimer = null;
    if (typeof window.Peer !== 'function') {
      setTimeout(() => this.emit('status', 'no-webrtc'), 0);
      return;
    }
    this._init();
  }

  _init() {
    const peer = (this.peer = new window.Peer(peerOptions()));
    peer.on('open', () => this._connect());
    peer.on('disconnected', () => {
      if (this.destroyed || peer.destroyed) return;
      setTimeout(() => {
        if (!this.destroyed && peer.disconnected && !peer.destroyed) {
          try { peer.reconnect(); } catch (e) { console.warn(e); }
        }
      }, 1000);
    });
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') {
        this.connecting = false;
        this.emit('status', 'not-found');
        this._scheduleRetry();
      } else if (SERVER_ERRORS.has(err.type)) {
        this.connecting = false;
        this.emit('status', 'server-error');
        this._scheduleRetry();
      } else {
        console.warn('peer error', err.type, err);
      }
    });
  }

  _connect() {
    if (this.destroyed || this.connected || this.connecting) return;
    const peer = this.peer;
    if (!peer.open) {
      if (peer.disconnected && !peer.destroyed) {
        try { peer.reconnect(); } catch (e) { console.warn(e); }
      }
      this._scheduleRetry();
      return;
    }
    this.connecting = true;
    this.emit('status', 'connecting');
    const conn = peer.connect(ROOM_PREFIX + this.code, { reliable: true, serialization: 'json' });
    this.conn = conn;
    const timer = setTimeout(() => {
      if (conn === this.conn && !conn.open) {
        this.connecting = false;
        try { conn.close(); } catch { /* ignore */ }
        this.emit('status', 'timeout');
        this._scheduleRetry();
      }
    }, 12000);
    conn.on('open', () => {
      clearTimeout(timer);
      if (conn !== this.conn) return;
      this.connecting = false;
      this.connected = true;
      this.retry = 0;
      this.emit('open');
    });
    conn.on('data', (d) => {
      if (conn === this.conn) this.emit('message', d);
    });
    conn.on('close', () => {
      clearTimeout(timer);
      if (conn !== this.conn) return;
      this.connecting = false;
      const was = this.connected;
      this.connected = false;
      if (was) this.emit('close');
      this._scheduleRetry();
    });
    conn.on('error', (e) => console.warn('connection error', e));
  }

  _scheduleRetry() {
    if (this.destroyed || this._retryTimer) return;
    const delay = Math.min(5000, 1000 + this.retry * 800);
    this.retry++;
    this._retryTimer = setTimeout(() => {
      this._retryTimer = null;
      if (!this.connected) this._connect();
    }, delay);
  }

  send(msg) {
    const c = this.conn;
    if (c && c.open && this.connected) {
      try { c.send(msg); } catch (e) { console.warn(e); }
    }
  }

  dropPeer() {
    const c = this.conn;
    this.conn = null;
    this.connecting = false;
    const was = this.connected;
    this.connected = false;
    try { c && c.close(); } catch { /* ignore */ }
    if (was) this.emit('close');
    this._scheduleRetry();
  }

  destroy() {
    this.destroyed = true;
    clearTimeout(this._retryTimer);
    try { this.peer && this.peer.destroy(); } catch { /* ignore */ }
  }
}

// Local version: both devices talk to `node server.js`, which relays messages inside a room.
export class WsTransport extends Emitter {
  constructor(role, code) {
    super();
    this.kind = 'ws';
    this.role = role;
    this.code = code;
    this.connected = false;
    this.destroyed = false;
    this.retry = 0;
    this._connect();
  }

  _connect() {
    if (this.destroyed) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/ws?room=${encodeURIComponent(this.code)}&role=${this.role}`;
    let ws;
    try {
      ws = this.ws = new WebSocket(url);
    } catch (e) {
      this._again();
      return;
    }
    ws.onopen = () => {
      this.retry = 0;
      this.emit('status', 'ready');
    };
    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m && m.t === '_peer') {
        if (m.on && !this.connected) {
          this.connected = true;
          this.emit('open');
        } else if (!m.on && this.connected) {
          this.connected = false;
          this.emit('close');
        }
        return;
      }
      this.emit('message', m);
    };
    ws.onclose = () => {
      if (ws !== this.ws) return;
      if (this.connected) {
        this.connected = false;
        this.emit('close');
      }
      if (!this.destroyed) this.emit('status', 'server-error');
      this._again();
    };
    ws.onerror = () => {};
  }

  _again() {
    if (this.destroyed) return;
    this.retry++;
    setTimeout(() => this._connect(), Math.min(4000, 600 * this.retry));
  }

  send(msg) {
    if (this.connected && this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  dropPeer() {
    try { this.ws && this.ws.close(); } catch { /* ignore */ }
  }

  destroy() {
    this.destroyed = true;
    try { this.ws && this.ws.close(); } catch { /* ignore */ }
  }
}

class LoopEnd extends Emitter {
  constructor(latencyMs) {
    super();
    this.kind = 'loop';
    this.latency = latencyMs;
    this.connected = false;
    this.lastAt = 0;
    this.other = null;
  }
  send(msg) {
    if (!this.connected) return;
    const data = JSON.stringify(msg);
    const at = Math.max(performance.now() + this.latency, this.lastAt);
    this.lastAt = at;
    const other = this.other;
    setTimeout(() => {
      if (other.connected) other.emit('message', JSON.parse(data));
    }, at - performance.now());
  }
  dropPeer() {}
  destroy() {
    this.connected = false;
  }
}

export function createLoopPair(latencyMs = 35) {
  const a = new LoopEnd(latencyMs);
  const b = new LoopEnd(latencyMs);
  a.other = b;
  b.other = a;
  setTimeout(() => {
    a.connected = b.connected = true;
    a.emit('open');
    b.emit('open');
  }, 30);
  return [a, b];
}
