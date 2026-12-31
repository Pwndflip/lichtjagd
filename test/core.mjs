import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { sim } from '../src/ident.js';
import http from 'http'; import fs from 'fs';
const s = http.createServer((q, r) => { const f = q.url.startsWith('/img/') ? '/tmp' + q.url : '/home/user/game' + q.url; try { const b = fs.readFileSync(f.split('?')[0]); r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('js') ? 'text/javascript' : f.endsWith('wasm') ? 'application/wasm' : 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(8099);
const b = await chromium.launch(); const p = await b.newPage(); p.on('console', m => m.text().startsWith('DBG') && console.log(m.text()));
await p.goto('http://localhost:8099/test/core.html');
console.log('load', await p.evaluate(() => call('load', location.origin + '/dist/')));
const sig = {};
const t = async (n, ...a) => { const r = await p.evaluate(a => shot(...a), a); if (r.err) return console.log(n, r.err); console.log(n, r.res.ms | 0, 'ms', r.res.persons.map(q => ({ box: q.box.map(v => +v.toFixed(2)), z: q.zones, d: +q.dist.toFixed(1), pose: q.pose, top: !!q.sig[0], low: !!q.sig[1] }))); sig[n] = r.res.persons[0]?.sig; };
await t('bus A', '/img/bus.jpg', 740, 520, 640, [[0, -100], [150, 0]]);
await t('bus B', '/img/bus.jpg', 140, 560, 640, [[0, -140]]);
await t('bus C', '/img/bus.jpg', 285, 560, 640, []);
await t('bus leer', '/img/bus.jpg', 450, 300, 640, []);
await t('bus alle', '/img/bus.jpg', 400, 600, 800, [], true);
await t('pose', '/img/pose.jpg', 500, 330, 640, []);
await t('girl', '/img/girl.jpg', 480, 330, 640, []);
for (const f of ['brightness(0.6)', 'brightness(1.3)', 'sepia(0.25)', 'contrast(0.75) brightness(0.8)']) { await t('B ' + f, '/img/bus.jpg', 140, 560, 640, [], false, f); await t('C ' + f, '/img/bus.jpg', 285, 560, 640, [], false, f); await t('P ' + f, '/img/pose.jpg', 500, 330, 640, [], false, f); }
const k = Object.keys(sig).filter(x => sig[x]); for (const a of k) console.log(a.padEnd(34), k.map(c => (sim(sig[a], sig[c]) ?? 0).toFixed(2)).join(' '));

await b.close(); s.close();
