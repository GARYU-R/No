#!/usr/bin/env node
// Local version of 天地決戦 SKY vs GROUND.
//
//   node server.js            (port 8080)
//   node server.js 3000       (another port)
//   node server.js --no-open  (do not open the browser automatically)
//
// Serves the game and relays messages between the Mac and the iPhone over WebSocket,
// so both devices only need to be on the same Wi-Fi. No internet connection or npm install needed.

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { exec } = require('child_process');

const args = process.argv.slice(2);
const PORT = Number(args.find((a) => /^\d+$/.test(a)) || process.env.PORT || 8080);
const NO_OPEN = args.includes('--no-open');
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

function lanAddresses() {
  const list = [];
  for (const [name, infos] of Object.entries(os.networkInterfaces())) {
    for (const info of infos || []) {
      const v4 = info.family === 'IPv4' || info.family === 4;
      if (!v4 || info.internal) continue;
      list.push({ name, address: info.address });
    }
  }
  // Prefer typical home/office LAN ranges and Wi-Fi interfaces (en0 on macOS).
  const score = (a) =>
    (a.address.startsWith('192.168.') ? 3 : a.address.startsWith('10.') ? 2 : /^172\.(1[6-9]|2\d|3[01])\./.test(a.address) ? 1 : 0) +
    (a.name === 'en0' ? 2 : 0) -
    (/^(utun|bridge|vmnet|docker|veth|br-)/.test(a.name) ? 5 : 0);
  return list.sort((a, b) => score(b) - score(a)).map((a) => a.address);
}

function lanUrls() {
  return lanAddresses().map((ip) => `http://${ip}:${PORT}/`);
}

function sendJson(res, obj) {
  res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  if (pathname === '/api/info') {
    sendJson(res, { mode: 'local', urls: lanUrls(), port: PORT });
    return;
  }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const segments = pathname.split('/').filter(Boolean);
  // Never serve dot-files (.git etc.) or anything outside the game folder.
  if (segments.some((s) => s.startsWith('.') || s === 'node_modules')) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const file = path.join(ROOT, ...segments);
  if (!file.startsWith(ROOT + path.sep)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  });
});

// ---------------------------------------------------------------------------------------------
// Minimal WebSocket (RFC 6455) – text frames only, which is all the game needs.

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeFrame(data, opcode = 0x1) {
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | opcode;
  return Buffer.concat([header, payload]);
}

class WsConn {
  constructor(socket, onText, onClose) {
    this.socket = socket;
    this.onText = onText;
    this.onClose = onClose;
    this.buf = Buffer.alloc(0);
    this.fragments = [];
    this.closed = false;
    socket.setNoDelay(true);
    socket.on('data', (chunk) => this._data(chunk));
    socket.on('close', () => this._closed());
    socket.on('end', () => this._closed());
    socket.on('error', () => this._closed());
  }

  _data(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let off = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        const big = this.buf.readBigUInt64BE(2);
        if (big > BigInt(1 << 24)) {
          this.close();
          return;
        }
        len = Number(big);
        off = 10;
      }
      const maskOff = off;
      if (masked) off += 4;
      if (this.buf.length < off + len) return;
      let payload = this.buf.subarray(off, off + len);
      if (masked) {
        const mask = this.buf.subarray(maskOff, maskOff + 4);
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      this.buf = this.buf.subarray(off + len);

      if (opcode === 0x8) {
        this.close();
        return;
      }
      if (opcode === 0x9) {
        this._write(encodeFrame(payload, 0xa));
        continue;
      }
      if (opcode === 0xa) continue;
      if (opcode === 0x1 || opcode === 0x0) {
        this.fragments.push(payload);
        if (fin) {
          const text = Buffer.concat(this.fragments).toString('utf8');
          this.fragments = [];
          this.onText(text);
        }
      }
    }
  }

  _write(buf) {
    if (!this.closed && this.socket.writable) this.socket.write(buf);
  }

  send(text) {
    this._write(encodeFrame(text));
  }

  close() {
    if (this.closed) return;
    try {
      this.socket.write(Buffer.from([0x88, 0x00]));
      this.socket.end();
    } catch {
      /* ignore */
    }
    this._closed();
  }

  _closed() {
    if (this.closed) return;
    this.closed = true;
    try { this.socket.destroy(); } catch { /* ignore */ }
    this.onClose();
  }
}

// rooms: code -> { host: WsConn|null, guest: WsConn|null }
const rooms = new Map();

function presence(room) {
  const both = !!(room.host && room.guest);
  const msg = JSON.stringify({ t: '_peer', on: both });
  if (room.host) room.host.send(msg);
  if (room.guest) room.guest.send(msg);
}

server.on('upgrade', (req, socket) => {
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    socket.destroy();
    return;
  }
  const key = req.headers['sec-websocket-key'];
  const room = (url.searchParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  const role = url.searchParams.get('role');
  if (url.pathname !== '/ws' || !key || !room || (role !== 'host' && role !== 'guest')) {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );

  if (!rooms.has(room)) rooms.set(room, { host: null, guest: null });
  const r = rooms.get(room);
  const other = role === 'host' ? 'guest' : 'host';

  const conn = new WsConn(
    socket,
    (text) => {
      const peer = r[other];
      if (peer && r[role] === conn) peer.send(text);
    },
    () => {
      if (r[role] === conn) {
        r[role] = null;
        presence(r);
        console.log(`  [${room}] ${role === 'host' ? 'Mac' : 'iPhone'} disconnected`);
      }
      if (!r.host && !r.guest) rooms.delete(room);
    },
  );

  // The newest connection for a role replaces the previous one (page reloads, reconnects).
  const previous = r[role];
  r[role] = conn;
  if (previous) previous.close();
  console.log(`  [${room}] ${role === 'host' ? 'Mac' : 'iPhone'} connected`);
  presence(r);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nポート ${PORT} は使用中です。別のポートを指定してください:  node server.js 8081\n`);
  } else {
    console.error(err);
  }
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  const urls = lanUrls();
  console.log('');
  console.log('  天地決戦 SKY vs GROUND — ローカル版');
  console.log('  ------------------------------------------------------------');
  console.log(`  1. Mac のブラウザで開く:   http://localhost:${PORT}/`);
  console.log('  2. 画面の QR コードを iPhone のカメラで読み取る');
  if (urls.length) {
    console.log(`     （iPhone から直接開く場合: ${urls[0]} ）`);
  } else {
    console.log('     ※ LAN の IP アドレスが見つかりません。Wi-Fi に接続しているか確認してください');
  }
  console.log('  ※ Mac と iPhone は同じ Wi-Fi に接続してください。終了は Ctrl + C');
  console.log('');
  if (!NO_OPEN && process.platform === 'darwin') exec(`open http://localhost:${PORT}/`);
});
