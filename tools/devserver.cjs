// 開発用サーバー: 静的ファイル配信 + ローカル MQTT ブローカー（WebSocket: /mqtt）
// 使い方: node tools/devserver.cjs [port]
// ゲームを ?broker=ws://localhost:PORT/mqtt で開くと、このブローカーだけを使う。
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer, createWebSocketStream } = require('ws');
const aedes = require('aedes')();

const port = Number(process.argv[2]) || 8080;
const root = path.resolve(__dirname, '..');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.md': 'text/plain; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let file = path.join(root, decodeURIComponent(url.pathname));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  });
});

// /mqtt はだれでも使える中継、/mqtt-auth は名前・合言葉（public / public）が必要な中継
const locked = require('aedes')({
  authenticate: (client, user, pass, done) => {
    const ok = user === 'public' && String(pass || '') === 'public';
    if (ok) return done(null, true);
    const err = new Error('bad user name or password'); err.returnCode = 4;
    return done(err, false);
  },
});
const wss = new WebSocketServer({ noServer: true, handleProtocols: (protocols) => (protocols.has('mqtt') ? 'mqtt' : false) });
server.on('upgrade', (req, socket, head) => {
  const p = new URL(req.url, 'http://x').pathname;
  const broker = p === '/mqtt' ? aedes : p === '/mqtt-auth' ? locked : null;
  if (!broker) { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => broker.handle(createWebSocketStream(ws)));
});
let msgs = 0;
aedes.on('publish', (packet, client) => { if (client) msgs++; });
server.listen(port, () => console.log(`devserver http://localhost:${port}  mqtt ws://localhost:${port}/mqtt`));
process.on('SIGTERM', () => { console.log('published', msgs); process.exit(0); });
