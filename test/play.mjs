// Drei simulierte Handys: Raum öffnen, beitreten, scannen, schießen.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs'; import { execFileSync } from 'child_process'; import { serve } from './server.mjs';
const stop = await serve(), out = '/tmp/shots'; execFileSync('mkdir', ['-p', out]);
// Kamerabilder: B (heller Mantel) mittig, C (dunkler Mantel) mittig, leer
const src = (n, x, y) => { const f = `/tmp/shots/${n}.y4m`; execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-i', '/tmp/img/bus.jpg', '-t', '1', '-r', '10', '-vf', `pad=2400:2000:800:400:0x888888,crop=1280:720:${x + 800 - 640}:${y + 400 - 360},format=yuv420p`, f]); return f; };
const cams = { B: src('B', 135, 600), C: src('C', 285, 600), X: src('X', 480, 330) };
const phone = async (cam, vp, lang = 'de') => { const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + cams[cam], '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] }); const c = await b.newContext({ viewport: vp, hasTouch: true, permissions: ['camera'], deviceScaleFactor: 1 }); await c.addInitScript((l) => localStorage.setItem('lj-lang', l), lang); const p = await c.newPage(); p.b = b; p.tr = lang === 'tr'; p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message + (e.stack || '').slice(0, 300))); await p.goto('http://localhost:8099/?broker=ws://localhost:8099/mqtt'); return p; };
const [A, B, C] = await Promise.all([phone('B', { width: 844, height: 390 }), phone('C', { width: 390, height: 844 }, 'tr'), phone('X', { width: 844, height: 390 })]);
const pic = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
const ok = (n, v, x = '') => console.log(v ? 'OK  ' : 'FEHLER', n, x);
await pic(B, '1-home'); await pic(A, '1-home-quer');
for (const [p, n] of [[A, 'Anna'], [B, 'Ben'], [C, 'Cem']]) await p.fill('.field input', n);
await A.click('text=Raum öffnen'); await A.waitForSelector('.code'); const code = await A.textContent('.code .big');
for (const p of [B, C]) { await p.fill('.join input', code); await p.click(p.tr ? 'text=Katıl' : 'text=Mitspielen'); await p.waitForSelector('.code'); }
await A.waitForFunction(() => Object.keys(LJ.S.players).length === 3); ok('3 Spieler im Raum', true, code);
// Anna sieht Ben (heller Mantel), Ben sieht Cem (dunkler Mantel)
const scan = async (p, n) => { await p.click(`li:has-text("${n}") ${p.tr ? '>> button' : '>> text=Scannen'}`); await p.waitForTimeout(2500); await pic(p, '2-scan-' + n); await p.waitForSelector('.skip', { timeout: 40000 }); await p.waitForTimeout(400); await pic(p, '2-fern-' + n); await p.click('.skip'); await p.waitForSelector('.code', { timeout: 60000 }); };
await Promise.all([scan(A, 'Ben'), scan(B, 'Cem')]);
await A.waitForFunction(() => Object.keys(LJ.sigs).length === 2); 
// Anna selbst: gleiche Daten wie eine dritte Kleidung (künstlich, blau)
await A.evaluate(() => { const top = Array(20).fill(0); top[10] = 1; const low = Array(20).fill(0); low[19] = 1; const id = LJ.S.host; LJ.net.send('sig', { id, samples: [[top, low]] }); LJ.host.handle({ t: 'sig', from: id, id, samples: [[top, low]] }); LJ.sigs[id] = [[top, low]]; });
ok('Handys direkt verbunden', await Promise.all([A, B, C].map((p) => p.waitForFunction(() => Object.keys(LJ.net.peers).length === 2 && Object.keys(LJ.net.peers).every((i) => LJ.net.direct(i)), null, { timeout: 15000 }))).then(() => true, () => false)); await A.waitForTimeout(300); await pic(B, '3-lobby'); await A.evaluate(() => scrollTo(0, 0)); await pic(A, '3-lobby-quer');
await A.click('text=Runde starten'); for (const p of [A, B, C]) await p.waitForFunction(() => LJ.view === 'play');
await A.waitForTimeout(2500); await pic(A, '4-count'); await pic(B, '4-count-hoch');
// Laufzeit messen: Schuss bei Anna bis Wirkung bei Ben
for (const p of [A, B]) await p.evaluate(() => { window.log = []; document.addEventListener('pointerdown', () => log.push(['schuss', Date.now()]), true); new MutationObserver(() => { if (document.querySelector('.hurt')?.style.opacity === '1') log.push(['getroffen', Date.now()]); }).observe(document.querySelector('.hurt'), { attributes: true }); }); await A.waitForFunction(() => LJ.S.phase === 'play', null, { timeout: 15000 }); await A.waitForTimeout(1500);
const hp = () => A.evaluate(() => Object.fromEntries(Object.values(LJ.S.players).map((p) => [p.name, p.hp + (p.alive ? '' : ' raus') + ' k' + p.kills])));
const tap = async (p, s, ms = 60) => { await p.dispatchEvent(s, 'pointerdown', { pointerId: 1 }); await p.waitForTimeout(ms); await p.dispatchEvent(s, 'pointerup', { pointerId: 1 }); };
ok('Fadenkreuz rot auf Ben', await A.evaluate(() => document.querySelector('.cross').classList.contains('on')) && !(await C.evaluate(() => document.querySelector('.cross').classList.contains('on')))); ok('Fadenkreuz erkennt Ben', (await A.textContent('.name')) === 'Ben', await A.textContent('.name'));
await tap(A, '.swap'); await A.waitForTimeout(500); await tap(A, '.fire'); await A.waitForTimeout(350); await pic(A, '5-treffer'); await A.waitForTimeout(1200);
{ const a = await A.evaluate(() => log.filter((x) => x[0] === 'schuss').at(-1)[1]), b = await B.evaluate(() => log.find((x) => x[0] === 'getroffen')?.[1]); console.log('Schuss bis Treffer beim Gegner', b - a, 'ms, davon Bildprüfung', await A.evaluate(() => LJ.G.lag | 0), 'ms'); }
let h = await hp(); ok('Anna trifft nur Ben', !h.Ben.startsWith('500') && h.Cem.startsWith('500'), JSON.stringify(h));
await tap(B, '.swap'); await B.waitForTimeout(500); await tap(B, '.fire'); await B.waitForTimeout(500); await pic(B, '5-hoch'); await B.waitForTimeout(1200); h = await hp(); ok('Ben trifft Cem', !h.Cem.startsWith('500'), JSON.stringify(h));
await tap(C, '.fire'); await C.waitForTimeout(1800); const h2 = await hp(); ok('Cem schießt auf niemanden, kein Schaden', h2.Anna.startsWith('500'), JSON.stringify(h2));
await tap(A, '.swap'); await A.waitForTimeout(500); await tap(A, '.fire', 6000); await A.waitForTimeout(900); await pic(A, '6-kill'); await pic(B, '6-raus'); ok('Kill-Cam läuft bei Ben', await B.waitForFunction(() => LJ.film?.shown > 5 && !document.querySelector('.film').hidden, null, { timeout: 6000 }).then(() => true, () => false)); await pic(B, '6-raus'); await B.dispatchEvent('.pick button:nth-child(2)', 'click'); ok('Waffe gewechselt, während Ben raus ist', await B.evaluate(() => LJ.G.w === 'shotgun'), await B.evaluate(() => LJ.G.w)); h = await hp(); ok('Dauerfeuer schaltet Ben aus', /raus/.test(h.Ben) && /k1/.test(h.Anna), JSON.stringify(h));
await tap(A, '.fire', 800); await A.waitForTimeout(1500); await A.waitForFunction(() => Object.values(LJ.S.players).find((p) => p.name === 'Ben').alive, null, { timeout: 12000 }); await B.waitForTimeout(500); h = await hp(); ok('Ben kommt zurück', h.Ben.startsWith('500'), JSON.stringify(h)); await pic(B, '7-zurueck');
{ await C.waitForTimeout(3000); const v = await hp(); await tap(C, '.nade'); await C.waitForTimeout(300); await pic(C, '8-wurf'); await C.waitForTimeout(500); await pic(A, '8-bombe'); await C.waitForTimeout(500); const n = await hp(); ok('Bombe trifft beide, ohne dass Cem jemanden sieht', parseInt(n.Anna) < parseInt(v.Anna) && parseInt(n.Ben) < parseInt(v.Ben), JSON.stringify(n)); }
await tap(B, '.flashb'); await B.waitForTimeout(700); await C.waitForTimeout(500); await pic(C, '8-blend');
await A.evaluate(() => { LJ.host.end = Date.now() + 300; }); for (const p of [A, B, C]) await p.waitForFunction(() => LJ.view === 'end'); await pic(A, '9-ende'); await pic(B, '9-ende-tr'); ok('Ergebnis bei allen', true, (await A.textContent('h1')) + ' / ' + (await B.textContent('h1')));
await A.click('text=Nochmal'); await B.waitForFunction(() => LJ.view === 'play'); ok('Zweite Runde', true); await A.waitForFunction(() => LJ.S.phase === 'play', null, { timeout: 12000 }); await B.waitForTimeout(300); ok('Alle wieder voll', await B.evaluate(() => LJ.G.nade === 1 && LJ.G.flash === 1 && LJ.G.ammo.shotgun.n === 6 && Object.values(LJ.S.players).every((p) => p.hp === 500)));
// Neuer Raum nach Neuladen: Scans sind noch da
await A.reload(); await C.reload(); await C.click('text=Raum öffnen'); await C.waitForSelector('.code'); const code2 = await C.textContent('.code .big'); await A.fill('.join input', code2); await A.click('text=Mitspielen'); await A.waitForSelector('.code'); await A.waitForTimeout(1500); ok('Scans gelten im neuen Raum weiter', await C.evaluate(() => Object.values(LJ.S.players).length === 2 && Object.values(LJ.S.players).every((p) => p.scan))); await pic(C, '11-neuer-raum'); await A.close(); await B.waitForTimeout(200);
await C.evaluate(() => 0); console.log('ms Erkennung', await B.evaluate(() => LJ.vision.ms | 0)); 
console.log('Ohne Übersetzung:', await B.evaluate(() => [...LJ.missing])); await pic(B, '10-tr-runde2');
for (const [n, p] of [['A', A], ['B', B], ['C', C]]) if (p.errs.length) console.log('FEHLER', n, p.errs);
for (const p of [A, B, C]) await p.b.close(); stop(); process.exit(0);
