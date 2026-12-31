// Safari-Technik (WebKit) mit nachgebauter Kamera: QR lesen, beitreten, scannen, schießen.
import { webkit, chromium, devices } from '/opt/node22/lib/node_modules/playwright/index.mjs'; import fs from 'fs'; import { serve } from './server.mjs';
const stop = await serve(process.argv[2] ? 8095 : 8097), U = `http://localhost:${process.argv[2] ? 8095 : 8097}/?broker=ws://localhost:${process.argv[2] ? 8095 : 8097}/mqtt`, img = (n) => 'data:image/png;base64,' + fs.readFileSync(`/tmp/shots/${n}.png`).toString('base64');
const cr = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }), wk = await webkit.launch();
const h = await (await cr.newContext({ permissions: ['camera'] })).newPage(); await h.addInitScript(() => localStorage.setItem('lj-lang', 'de')); await h.goto(U); await h.fill('.field input', 'Host'); await h.click('text=Raum öffnen'); await h.waitForSelector('.code'); const code = await h.textContent('.code .big');
const qr = 'data:image/png;base64,' + (await (await h.$('.code svg')).screenshot()).toString('base64');
const PORT = process.argv[2] === 'hoch', p = await (await wk.newContext({ ...devices['iPhone 15'] })).newPage(); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => ['warning', 'error'].includes(m.type()) && !/^(I|W)\d{4}|INFO/.test(m.text()) && console.log('  ', m.text().slice(0, 200)));
await p.addInitScript(({ qr, body, port }) => {
  localStorage.setItem('lj-lang', 'de'); let open = 0; window.calls = 0;
  const c = document.createElement('canvas'); c.width = port ? 720 : 1280; c.height = port ? 1280 : 720; const g = c.getContext('2d'), im = new Image(); window.cam = (n) => { im.src = n === 'qr' ? qr : body; window.mode = n; }; window.cam('qr'); let k = 0;
  setInterval(() => { g.fillStyle = '#666'; g.fillRect(0, 0, c.width, c.height); if (im.complete && im.width) window.mode === 'qr' ? g.drawImage(im, c.width / 2 - 200, c.height / 2 - 200, 400, 400) : g.drawImage(im, 0, 0); g.fillStyle = k++ % 2 ? '#000' : '#111'; g.fillRect(0, 0, 4, 4); }, 60);
  const md = {}; Object.defineProperty(Navigator.prototype, 'mediaDevices', { get: () => md, configurable: true });
  let last; Object.defineProperty(md, 'getUserMedia', { value: async () => { window.calls++; last?.getTracks().forEach((t) => t.stop()); await new Promise((r) => setTimeout(r, 400)); return (last = c.captureStream(20)); } });
}, { qr, body: img(PORT ? 'Hoch' : 'Bf'), port: PORT });
await p.goto(U); await p.fill('.field input', 'Mia'); await p.click('text=QR-Code scannen'); await p.waitForTimeout(700); await p.screenshot({ path: '/tmp/shots/wk-qr' + (PORT ? 'h' : '') + '.png' });
const ok = (n, v, x = '') => console.log(v ? 'OK  ' : 'FEHLER', n, x);
await p.waitForSelector('.code', { timeout: 15000 }).then(() => ok('QR gelesen und beigetreten', true, code), () => ok('QR', false)); await p.evaluate(() => window.cam('body'));
await p.click('li:has-text("Host") >> button'); const t = Date.now(); await p.waitForTimeout(500);
await p.waitForSelector('.scan.on, .prob', { timeout: 25000 }).catch(() => {}); await p.screenshot({ path: '/tmp/shots/wk-scan' + (PORT ? 'h' : '') + '.png' });
await p.click('.skip', { timeout: 25000 }).catch(() => {}); await p.waitForSelector('.code', { timeout: 20000 }).then(() => ok('Mitspieler gescannt', true, (Date.now() - t) + ' ms'), async () => ok('Scan', false, await p.textContent('#hud')));
ok('nie zwei Kameraanfragen gleichzeitig', (await p.evaluate(() => window.calls)) === 2); ok('im Worker', await p.evaluate(() => !!LJ.vision._w), 'ms ' + await p.evaluate(() => LJ.vision.ms | 0));
await h.click('text=Runde starten'); await p.waitForFunction(() => LJ.S?.phase === 'play', null, { timeout: 15000 }); await p.waitForTimeout(1500); await p.dispatchEvent('.fire', 'pointerdown', { pointerId: 1 }); await p.waitForTimeout(1200); await p.screenshot({ path: '/tmp/shots/wk-play' + (PORT ? 'h' : '') + '.png' }); await p.dispatchEvent('.fire', 'pointerup', { pointerId: 1 });
await p.waitForTimeout(500); const hp = await h.evaluate(() => Object.values(LJ.S.players).find((x) => x.name === 'Host').hp); ok('Treffer zählt', hp < 500, hp);
await cr.close(); await wk.close(); stop(); process.exit(0);
