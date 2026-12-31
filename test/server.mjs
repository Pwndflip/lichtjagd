import http from 'http'; import fs from 'fs'; import { Aedes } from 'aedes'; import { WebSocketServer, createWebSocketStream } from 'ws';
const T = { html: 'text/html', js: 'text/javascript', wasm: 'application/wasm', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' };
export async function serve(port = 8099) {
  const s = http.createServer((q, r) => { const u = q.url.split('?')[0]; try { const b = fs.readFileSync('dist' + (u === '/' ? '/index.html' : u)); r.writeHead(200, { 'content-type': T[u === '/' ? 'html' : u.split('.').pop()] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } });
  const a = await Aedes.createBroker(); new WebSocketServer({ server: s, path: '/mqtt', handleProtocols: () => 'mqtt' }).on('connection', (w) => a.handle(createWebSocketStream(w)));
  await new Promise((r) => s.listen(port, r)); return () => { s.closeAllConnections(); s.close(); a.close(); };
}
