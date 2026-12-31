import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';
import { vision, camera } from './vision.js';
import { zoneAt } from './zone.js';
import { moving } from './motion.js';
import { recorder, Player } from './clip.js';
import { stats, rank, nextRank, xp, quote } from './stats.js';
import { voice, said } from './voice.js';
import { heading, yaw, turnTo } from './heading.js';
import { Net, cleanCode } from './net.js';
import { Host } from './host.js';
import { view as cam } from './view.js';
import { scene } from './scene.js';
import { holes } from './holes.js';
import { Identifier, best } from './ident.js';
import { T, TN, getLang, setLang, missing } from './i18n.js';
import { played, buf, sfx, buzz, unlock } from './audio.js';
import { HP, COLORS, TEAMS, WEAPONS, ZONE, MODES, allies, order } from './rules.js';

const $ = (s) => document.querySelector(s), ui = $('#ui'), game = $('#game'), hud = $('#hud'), video = $('#video');
const h = (tag, p = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(p)) if (v == null || v === false) continue; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'cls') e.className = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v);
  e.append(...kids.flat().filter((x) => x != null && x !== false)); return e;
};
const svg = (s) => { const d = document.createElement('div'); d.innerHTML = s; return d.firstElementChild; };
let tt; const toast = (m, ms = 2600) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms); };
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

// Feste Kennung dieses Handys (eine echte Gerätenummer gibt der Browser nicht heraus). Dazu gehört der Scan.
let id = store.get('lj-pid'); if (!/^[a-z0-9]{10,16}$/.test(id || '')) store.set('lj-pid', id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => (x % 36).toString(36)).join(''));
let scans = {}; try { scans = JSON.parse(store.get('lj-scans')) || {}; } catch {}
function keepScan(i, samples, at = Date.now()) { scans[i] = { s: samples.map((x) => x), at, n: P()[i]?.name }; const e = Object.entries(scans).sort((a, b) => b[1].at - a[1].at).slice(0, 40); scans = Object.fromEntries(e); store.set('lj-scans', JSON.stringify(scans)); }
const known = (i) => { const s = scans[i]?.s; return Array.isArray(s) && s.length ? s.slice() : null; };
const me = { id, name: store.get('lj-name') || '' };
const PRIMARY = ['smg', 'shotgun', 'sniper'];
let net, host, S = null, sigs = {}, gotAt = 0, view = 'home', primary = WEAPONS[store.get('lj-gun')] ? store.get('lj-gun') : 'smg', installEvt, joinT, hbT;
const P = () => S?.players || {}, mine = () => P()[me.id];
const color = (p) => (S?.mode === 'team' ? TEAMS[p.team].color : COLORS[(p.num - 1) % 8]);
const left = () => Math.max(0, (S?.left || 0) - (performance.now() - gotAt));
const toHost = (t, d = {}) => (host ? host.handle({ ...d, t, from: me.id }) : net?.send(t, d));

// ---------- Menü ----------
const standalone = matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches || navigator.standalone;
const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (view === 'home') home(); });

function show(v, ...n) { view = v; ui.hidden = false; stopLoop(); camera.stop(video); game.hidden = true; cam.set(false); document.body.append($('#toast')); ui.replaceChildren(h('div', { cls: 'wrap ' + v }, ...n)); }
function home(given) {
  leaveNet();
  const code = typeof given === 'string' ? given : cleanCode(location.hash.slice(1));
  const name = h('input', { value: me.name, maxlength: 12, placeholder: T('So sehen dich die anderen'), autocomplete: 'off', oninput: (e) => { me.name = e.target.value.trim(); store.set('lj-name', me.name); } });
  const inp = h('input', { value: code, maxlength: 5, placeholder: T('Raumcode'), 'aria-label': T('Raumcode'), autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', onkeydown: (e) => e.key === 'Enter' && join(inp.value) });
  show('home',
    h('div', { cls: 'left' }, h('div', { cls: 'seg lang' }, [['de', 'Deutsch'], ['tr', 'Türkçe']].map(([l, n]) => h('button', { lang: l, 'aria-pressed': String(l === getLang()), onclick: () => { setLang(l); home(); } }, n))), h('h1', {}, 'Licht\u00adjagd'), h('p', { cls: 'lead' }, T('Lasertag mit der Handykamera. Ziele auf deine Freunde und drück ab.'))),
    h('label', { cls: 'field' }, T('Dein Name'), name),
    code ? null : h('button', { cls: 'btn', onclick: create }, T('Raum öffnen')),
    h('div', { cls: 'join' }, inp, h('button', { cls: 'btn' + (code ? '' : ' two'), onclick: () => join(inp.value) }, T('Mitspielen'))),
    h('button', { cls: 'btn two', onclick: scanCode }, T('QR-Code scannen')),
    h('button', { cls: 'btn line', onclick: solo }, T('Allein gegen Drohnen')),
    stats.list().length > 0 && h('button', { cls: 'btn line', onclick: board }, T('Statistik')),
    !standalone && (installEvt
      ? h('button', { cls: 'link', onclick: async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; home(); } }, T('Zum Startbildschirm hinzufügen'))
      : h('p', { cls: 'note' }, h('b', {}, T('Als App: ')), ios ? T('Auf Teilen tippen, dann „Zum Home-Bildschirm“.') : T('Im Browsermenü „Zum Startbildschirm hinzufügen“ wählen.'))),
    h('p', { cls: 'note' }, T('Spielt drinnen oder im eigenen Garten, nur mit Leuten, die mitmachen. Nicht rennen, auf Stufen und Möbel achten. Es gibt helle Lichtblitze.')),
    h('a', { cls: 'link', href: 'credits.html' }, T('Waffenmodelle und Sounds: Quellen')));
}
function board() {
  const m = stats.get(me.id), n = nextRank(m), line = (s) => [T(s.rounds === 1 ? '{0} Runde' : '{0} Runden', s.rounds), T(s.wins === 1 ? '{0} Sieg' : '{0} Siege', s.wins), T(s.kills === 1 ? '{0} Abschuss' : '{0} Abschüsse', s.kills), quote(s) == null ? null : T('{0} % getroffen', quote(s)), s.solo ? T('{0} Punkte allein', s.solo) : null].filter(Boolean).join(', ');
  show('stats', h('button', { cls: 'link', onclick: home }, T('Zurück')), h('h2', { cls: 'big', style: 'font-size:64px' }, T('Statistik')),
    m && h('p', { cls: 'lead' }, n ? T('Dein Rang: {0}. Noch {1} Punkte bis {2}.', T(rank(m)), n[0] - xp(m), T(n[1])) : T('Dein Rang: {0}. Höher geht es nicht.', T(rank(m)))),
    h('ul', { cls: 'players' }, stats.list().map(([i, s], k) => h('li', {}, h('span', { cls: 'bib', style: 'background:' + COLORS[k % 8] }, String(k + 1)), h('div', { cls: 'who' }, h('b', {}, (i !== me.id ? s.name : s.name ? T('{0} (du)', s.name) : T('Du')) + ' · ' + T(rank(s))), h('small', {}, line(s))), h('span', { cls: 'pts' }, String(xp(s)))))),
    h('p', { cls: 'note' }, T('Jede Runde gibt 20 Punkte, jeder Abschuss 10 und jeder Sieg 50. Allein gegen Drohnen gibt es bis zu 30 Punkte pro Spiel. Hier stehen alle, mit denen du gespielt hast.')));
}
let statT = 0; const sendStats = () => { clearTimeout(statT); statT = setTimeout(() => { const s = stats.mine(me.id); if (s && net) net.send('st', { s }); }, 400); };
const need = () => { if (!me.name) { toast(T('Gib zuerst deinen Namen ein')); ui.querySelector('.field input')?.focus(); return true; } unlock(); voice.unlock(); motion(); };
// Bewegungssensor: hält Einschusslöcher auch außerhalb des Bildes an ihrem Platz
let motionP; const motion = () => (motionP ||= typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission ? DeviceOrientationEvent.requestPermission().then((x) => { if (x !== 'granted') motionP = null; return x; }, () => { motionP = null; return 'denied'; }) : Promise.resolve('granted'));
function wait(text) { show('wait', h('h2', { cls: 'big', style: 'font-size:52px' }, text), h('div', { cls: 'bar run' }, h('i')), h('button', { cls: 'link', onclick: home }, T('Abbrechen'))); }
let attempt = 0;
async function create() {
  if (need()) return; const a = ++attempt; wait(T('Raum wird geöffnet'));
  try {
    const n = await Net.create(me.id); if (a !== attempt || view !== 'wait') return n.close();
    net = n; wire(); host = new Host(net, me, (t, d) => receive({ t, ...d }), known); Object.assign(sigs, host.sigs); host.push(); vision.load().catch(() => {}); lobby();
  } catch { if (view === 'wait') { home(); toast(T('Keine Verbindung. Prüfe dein Internet und versuch es nochmal.'), 4500); } }
}
async function join(raw) {
  const code = cleanCode(raw); if (code.length !== 5) return toast(T('Der Raumcode hat 5 Buchstaben'));
  if (need()) return; const a = ++attempt; wait(T('Raum {0} wird gesucht', code));
  try {
    const n = await Net.join(me.id, code); if (a !== attempt || view !== 'wait') return n.close();
    net = n; wire(); vision.load().catch(() => {}); let tries = 0;
    const ask = () => { if (S || !net) return; if (++tries > 6) { home(); return toast(T('Raum {0} gibt es nicht. Ist der Code richtig?', code), 4500); } net.send('join', { name: me.name }); joinT = setTimeout(ask, 1500); };
    ask(); hbT = setInterval(() => net?.send('hb', {}, 0), 3000);
  } catch { if (view === 'wait') { home(); toast(T('Keine Verbindung. Prüfe dein Internet und versuch es nochmal.'), 4500); } }
}
function wire() { S = null; sigs = {}; offered = new Set(); seq = 0; net.on = (m) => { if (host) { host.handle(m); if (m.t === 'join' && host.sigs[m.from]) sigs[m.from] = host.sigs[m.from]; } receive(m); }; net.onclip = (i, d) => { if (film && film.from === i) film.take(d); if (best1 && best1.from === i) best1.take(d); else if (!best1 && ['play', 'over'].includes(S?.phase) && d.byteLength < 2e4 && (early.push([i, d]), early.length > 400)) early.shift(); }; net.status = (ok) => { if (!ok) toast(T('Verbindung weg, verbinde neu …'), 4000); else if (!host && net) net.send('join', { name: me.name }); }; }
function leaveNet() {
  attempt++; clearTimeout(joinT); clearInterval(hbT);
  if (host) { net?.send('closed'); host.close(); } else if (S && net) net.send('bye');
  net?.close(); net = host = S = null; sigs = {};
}
let offered = new Set(), seq = 0; const felt = new Set();
// Gespeicherte Scans von früher in den Raum geben, wenn dort noch einer fehlt
function offer() { for (const [i, p] of Object.entries(P())) { const s = !p.scan && !offered.has(i) && known(i); if (!s) continue; offered.add(i); sigs[i] = s; const d = { id: i, samples: s, old: 1, at: scans[i].at }; net.send('sig', d); if (host) host.handle({ ...d, t: 'sig', from: me.id }); } }
function receive(m) {
  if (m.t === 'state' && m.s?.players) {
    if (!host) { if (m.s.n <= seq) return; seq = m.s.n; }
    if (!host && !m.s.players[me.id]) { if (S) net.send('join', { name: me.name }); return; }
    const old = S; S = m.s; gotAt = performance.now(); offer(); if (Object.keys(S.players).some((i) => !old?.players[i])) sendStats();
    if (S.phase === 'lobby' && !['lobby', 'scan'].includes(view)) lobby();
    else if (S.phase === 'lobby' && view === 'lobby') { const k = lobbyKey(); if (k !== lobbyK) lobby(); }
    else if (['ready', 'play', 'over'].includes(S.phase) && (view !== 'play' || old?.round !== S.round)) enter();
    else if (S.phase === 'end' && view !== 'end') result(); else if (S.phase === 'end') revenge();
    if (view === 'play') hudState(old);
  } else if (m.t === 'sig' && m.id && Array.isArray(m.samples)) { if (m.old && sigs[m.id]) return; sigs[m.id] = m.samples; if (!m.old || !scans[m.id]) keepScan(m.id, m.samples, m.at); if (view === 'lobby') lobby(); }
  else if (m.t === 'st') { if (P()[m.from] && stats.take(m.from, P()[m.from].name, m.s) && view === 'lobby') lobby(); }
  else if (m.t === 'mv') pace[m.from] = [m.v, performance.now()];
  else if (m.t === 'see' && m.id === me.id) spot[m.from] = performance.now();
  else if (m.t === 'hit' && !host) feel(m);
  else if (m.t === 'ev') event(m.e);
  else if (m.t === 'full') { home(); toast(T('Der Raum ist voll')); }
  else if (m.t === 'who') net.send('join', { name: me.name });
  else if (m.t === 'closed' && !host && m.from === S?.host) { home(); toast(T('Der Raum wurde geschlossen')); }
}

// ---------- Lobby ----------
let lobbyK; const lobbyKey = () => JSON.stringify([S.mode, S.mins, S.cam, Object.entries(P()).map(([i, p]) => [i, p.name, p.team, p.on, p.scan, !!sigs[i]])]);
function shade(sig) {
  if (!sig) return null; let i = 0; sig.forEach((v, j) => { if (v > sig[i]) i = j; });
  return i < 16 ? `hsl(${i * 22.5} 72% 48%)` : ['#17181a', '#6b6d70', '#b9bbbd', '#f7f7f5'][i - 16];
}
const alike = () => {
  const e = Object.entries(sigs).filter(([i]) => P()[i]), out = [];
  for (let a = 0; a < e.length; a++) for (let b = a + 1; b < e.length; b++) {
    if (S.mode === 'team' && allies(S, P()[e[a][0]], P()[e[b][0]])) continue;
    const v = e[a][1].map((s) => best(s, e[b][1])).filter((x) => x != null); if (v.length && v.reduce((x, y) => x + y) / v.length > 0.93) out.push(T('{0} und {1}', P()[e[a][0]].name, P()[e[b][0]].name));
  } return out;
};
function lobby() {
  const y = document.scrollingElement.scrollTop; lobbyK = lobbyKey();
  const ids = Object.keys(P()), url = location.origin + location.pathname + '#' + net.code, q = qrcode(0, 'M'); q.addData(url); q.make();
  const seg = (label, opts, cur, set) => h('div', {}, h('p', { cls: 'label' }, label), h('div', { cls: 'seg' }, opts.map(([v, t]) => h('button', { 'aria-pressed': String(v === cur), disabled: !host, onclick: () => { set(v); host.push(); lobby(); } }, t))));
  const twins = ids.length > 2 ? alike() : [], open = ids.filter((i) => i !== me.id && !P()[i].scan), many = ids.length > 2;
  const teamsOk = S.mode !== 'team' || new Set(Object.values(P()).map((p) => p.team)).size > 1;
  show('lobby',
    h('div', { cls: 'top' }, h('button', { cls: 'link', onclick: home }, T('Raum verlassen')), h('button', { cls: 'btn small line', onclick: () => share(url) }, T('Einladen'))),
    h('div', { cls: 'code' }, h('div', {}, h('p', { cls: 'note' }, T('Raumcode')), h('div', { cls: 'big' }, net.code)), svg(q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }))),
    h('ul', { cls: 'players' }, ids.map((i) => { const p = P()[i], s = sigs[i]?.[0]; return h('li', { cls: p.on ? '' : 'off' },
      h('span', { cls: 'bib', style: 'background:' + color(p) }, String(p.num)),
      h('div', { cls: 'who' }, h('b', {}, i === me.id ? T('{0} (du)', p.name) : p.name, stats.get(i)?.rounds ? h('em', { cls: 'rk' }, T(rank(stats.get(i)))) : null), h('small', {}, !p.on ? T('offline') : p.scan && s ? [Date.now() - (scans[i]?.at || 0) > 3 * 36e5 ? T('Früherer Scan') : T('Gescannt'), ...s.map(shade).filter(Boolean).map((c) => h('i', { cls: 'sw', style: 'background:' + c }))] : T('Noch nicht gescannt'))),
      i === me.id ? (S.mode === 'team' && h('button', { cls: 'btn small line', onclick: () => toHost('team', { team: p.team ? 0 : 1 }) }, T('Zu {0}', T(TEAMS[p.team ? 0 : 1].name)))) : h('button', { cls: 'btn small' + (p.scan ? ' line' : ''), onclick: () => scan(i) }, p.scan ? T('Neu') : T('Scannen'))); })),
    ids.length > 1 && open.length > 0 && h('p', { cls: 'note' }, many ? T('Jeder muss einmal gescannt werden, egal von wem. So erkennt das Spiel an der Kleidung, wen du triffst.') : T('Scannt euch gegenseitig. Dann zählen Treffer auf andere Leute im Raum nicht.')),
    ids.some((i) => P()[i].scan && scans[i] && Date.now() - scans[i].at > 3 * 36e5) && h('p', { cls: 'note' }, T('Frühere Scans gelten weiter. Wer etwas anderes anhat, wird mit „Neu“ neu gescannt.')),
    twins.length > 0 && h('p', { cls: 'warn' }, T('{0} sehen sich zu ähnlich. Zieht etwas in einer anderen Farbe an und scannt neu.', twins.join(', '))),
    h('div', { cls: 'modes' }, seg(T('Modus'), Object.entries(MODES).map(([k, m]) => [k, T(m.name)]), S.mode, (v) => { host.s.mode = v; }), h('p', { cls: 'note' }, T(MODES[S.mode].rule))),
    seg(T('Rundenzeit'), [3, 5, 10].map((m) => [m, T('{0} min', m)]), S.mins, (v) => { host.s.mins = v; }),
    h('div', {}, seg(T('Kill-Cam'), [[true, T('An')], [false, T('Aus')]], S.cam !== false, (v) => { host.s.cam = v; }), h('p', { cls: 'note', style: 'margin-top:8px' }, T('Wer ausgeschaltet wird, sieht die letzten 10 Sekunden aus Sicht des Gegners. Dafür gehen kleine Kamerabilder verschlüsselt direkt an dieses eine Handy. Den besten Abschuss der Runde sehen am Ende alle im Raum. Nichts davon wird gespeichert.'))),
    h('div', {}, h('p', { cls: 'label' }, T('Ansagen auf diesem Handy')), h('div', { cls: 'seg' }, [[true, T('An')], [false, T('Aus')]].map(([v, t]) => h('button', { 'aria-pressed': String(v === voice.on), onclick: () => { voice.on = v; voice.unlock(); if (v) voice.say('Los!', true); lobby(); } }, t)))),
    h('div', {}, h('p', { cls: 'label' }, T('Deine Waffe, dazu immer die Pistole')), gunPick()),
    host ? h('button', { cls: 'btn', disabled: ids.length < MODES[S.mode].min || !teamsOk || (many && open.length > 0) || (many && !P()[me.id].scan), onclick: () => host.start() }, ids.length < 2 ? T('Warte auf Mitspieler') : ids.length < MODES[S.mode].min ? T('Braucht mindestens {0} Spieler', MODES[S.mode].min) : !teamsOk ? T('Beide Teams brauchen Spieler') : many && (open.length || !P()[me.id].scan) ? T('Erst alle scannen') : T('Runde starten'))
      : h('p', { cls: 'lead' }, T('{0} startet die Runde.', P()[S.host]?.name || T('Der Host'))));
  document.scrollingElement.scrollTop = y;
}
// Waffenwahl: Lobby, Ergebnis und während man raus ist
function gunPick(small, then) { const b = h('div', { cls: small ? '' : 'guns' }, PRIMARY.map((k) => h('button', { 'aria-pressed': String(k === primary), onclick: () => { primary = k; store.set('lj-gun', k); [...b.children].forEach((c, i) => c.setAttribute('aria-pressed', String(PRIMARY[i] === k))); sfx.ready(); then?.(); } }, small ? T(WEAPONS[k].name) : h('b', {}, T(WEAPONS[k].name)), small ? null : T(WEAPONS[k].note)))); return b; }
const camText = (e) => (e.name === 'NoFrames' ? T('Die Kamera liefert kein Bild. Schließ die App ganz und öffne sie neu. Klappt es dann immer noch nicht, spiel im Browser weiter.') : e.name === 'NotAllowedError' ? T('Kamera ist blockiert. Erlaube sie in den Browser-Einstellungen und lade neu.') : e.name === 'NoApi' ? T('Dieser Browser gibt die Kamera nicht frei. Öffne den Link in Safari oder Chrome.') : T('Kamera lässt sich nicht öffnen. Nutzt sie eine andere App?') + ' (' + e.name + ')');
const camFail = (e) => e.name !== 'Stopped' && toast(camText(e), 8000);
async function share(url) { try { if (navigator.share) await navigator.share({ title: 'Lichtjagd', text: T('Spiel mit, Raum {0}', net.code), url }); else { await navigator.clipboard.writeText(url); toast(T('Link kopiert')); } } catch {} }

// ---------- Scannen ----------
let scanRun = 0;
// Querformat herstellen
function stage() { cam.set(true); cam.video(video, G.on ? G.zoom || 1 : 1); game.append($('#toast')); }
function camView(v) { stopLoop(); view = v; ui.hidden = true; game.hidden = false; $('#gl').hidden = true; if (scene.world) holes.clear(); stage(); }
// Fehler bleibt stehen, damit man ihn lesen und einen Screenshot machen kann
function problem(text, again, back) { hud.replaceChildren(h('div', { cls: 'prob' }, h('p', {}, text), h('button', { cls: 'btn', onclick: again }, T('Nochmal versuchen')), h('button', { cls: 'btn two', onclick: back }, T('Zurück')))); }
async function scanCode() {
  unlock(); const run = ++scanRun, back = () => { scanRun++; home(); }; camView('qr');
  const text = h('div', { cls: 'scantext' }, T('Halte den QR-Code vom anderen Handy in den Rahmen'));
  hud.replaceChildren(h('div', { cls: 'scan qr' }), text, h('button', { cls: 'menu', onclick: back }, T('Abbrechen')));
  try { await camera.start(video); } catch (e) { if (run === scanRun) problem(camText(e), scanCode, back); return; }
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  while (run === scanRun) {
    const s = Math.min(video.videoWidth, video.videoHeight); if (s) {
      const n = c.width = c.height = Math.min(600, s); g.drawImage(video, (video.videoWidth - s) / 2, (video.videoHeight - s) / 2, s, s, 0, 0, n, n);
      const q = jsQR(g.getImageData(0, 0, n, n).data, n, n), hash = q?.data.split('#')[1], code = hash && cleanCode(hash);
      if (code?.length === 5) { scanRun++; sfx.ready(); buzz(60); home(code); if (me.name) join(code); else need(); return; }
      if (q) text.textContent = T('Das ist kein Raumcode von Lichtjagd');
    }
    await new Promise((r) => setTimeout(r, 130));
  }
}
async function scan(target) {
  unlock(); const run = ++scanRun, name = P()[target].name; camView('scan');
  const frame = h('div', { cls: 'scan' }), mark = h('div', { cls: 'found', hidden: true }), diag = h('div', { cls: 'diag' }), t1 = performance.now(); let lastSeen = t1; const text = h('div', { cls: 'scantext' }, T('Einen Moment …'));
  const done = () => { if (run !== scanRun) return; scanRun++; $('#gl').hidden = false; S ? (S.phase === 'lobby' ? lobby() : receive({ t: 'state', s: S })) : home(); };
  hud.replaceChildren(frame, mark, text, diag, h('button', { cls: 'menu', onclick: done }, T('Abbrechen')));
  try { await camera.start(video); } catch (e) { if (run === scanRun) problem(camText(e), () => scan(target), done); return; }
  try { if (!vision.ready) text.textContent = T('Erkennung wird geladen (einmalig etwa 24 MB) …'); await vision.load(); } catch (e) { if (run === scanRun) problem(T('Erkennung konnte nicht geladen werden. Prüfe dein Internet.') + ' (' + e.message.slice(0, 80) + ')', () => scan(target), done); return; }
  const got = [], sizes = []; let size1 = 1; const N = 12;
  while (run === scanRun && got.length < N && S) {
    const t0 = performance.now(); let r, f; try { f = await vision.grab(video); r = f && await vision.analyze(f, [], false, true); } catch (e) { if (run === scanRun) problem(T('Die Erkennung läuft auf diesem Handy nicht.') + ' (' + String(e.message).slice(0, 80) + ')', () => scan(target), done); return; }
    const now = performance.now(), any = r?.persons[0]; if (!r?.persons.some((q) => q.up)) cam.guess = !cam.guess; // ohne Lagesensor beide Richtungen probieren
    if (any) lastSeen = any.pose ? now : lastSeen;
    // Findet die Körpererkennung länger nichts, reicht auch der Umriss der Person
    const p = r?.persons.find((q) => q.pose && q.up && q.sig[0]) || (now - lastSeen > 5000 && r?.persons.find((q) => q.up && q.sig[0]));
    mark.hidden = !any; if (any) { const [vw, vh] = cam.dims(video), k = Math.max(cam.W / vw, cam.H / vh); let [x, y, w, z] = any.box; if (f.flat) [x, y, w, z] = [y, 1 - x - w, z, w]; mark.style.cssText = `left:${cam.W / 2 + (x - 0.5) * vw * k}px;top:${cam.H / 2 + (y - 0.5) * vh * k}px;width:${w * vw * k}px;height:${z * vh * k}px`; }
    if (now - t1 > 6000 && !got.length) diag.textContent = [vision.mode, Math.round(r?.ms || 0) + ' ms', video.videoWidth + '×' + video.videoHeight, (r?.seen ?? '-') + ' P', any ? any.score.toFixed(2) + (any.pose ? ' K' : '') : '', ...vision.log].join(' · ');
    frame.classList.toggle('on', !!p);
    if (p) { got.push(p.sig); sizes.push(p.box[f.flat ? 2 : 3]); size1 = [...sizes].sort((a, b) => a - b)[sizes.length >> 1]; sfx.tap(); }
    text.textContent = !p ? (now - t1 > 6000 && !any ? T('Ich sehe {0} noch nicht. Geh 2 bis 3 Meter zurück und sorgt für mehr Licht.', name) : T('Stell {0} ganz in den Rahmen', name)) : T('{0} hält das Handy wie beim Zielen und dreht sich langsam im Kreis: {1} %', name, Math.round((got.length / N) * 100));
    await new Promise((r) => setTimeout(r, Math.max(30, (p ? 480 : 160) - performance.now() + t0)));
  }
  if (run !== scanRun || !S) return;
  // Zweiter Teil: aus der Entfernung, so wie später im Spiel. Nur Bilder, die zum ersten Teil passen.
  const far = [], skip = h('button', { cls: 'btn skip', onclick: () => { left2 = 0; } }, T('Fertig')); let left2 = 25000, t2 = performance.now(); hud.append(skip); sfx.ready(); buzz(40); diag.textContent = '';
  while (run === scanRun && S && far.length < 5 && performance.now() - t2 < left2) {
    const t0 = performance.now(); let r, f; try { f = await vision.grab(video); r = f && await vision.analyze(f, [], false, true); } catch { break; }
    const p = r?.persons.find((q) => q.sure && q.up && q.sig[0] && q.box[f.flat ? 2 : 3] < size1 * 0.68 && best(q.sig, got) > 0.72); mark.hidden = true; frame.classList.toggle('on', !!p);
    if (p) { far.push(p.sig); sfx.tap(); t2 = Math.max(t2, performance.now() - 15000); }
    text.textContent = p || far.length ? T('Gut so, {0} dreht sich weiter: {1} %', name, far.length * 20) : T('Jetzt aus der Entfernung: Geh 4 bis 5 Schritte zurück. {0} hält das Handy wie beim Zielen.', name);
    await new Promise((r) => setTimeout(r, Math.max(30, (p ? 450 : 160) - performance.now() + t0)));
  }
  if (run !== scanRun || !S) return;
  const keep = [got.shift()]; while (keep.length < 8 && got.length) { got.sort((a, b) => best(a, keep) - best(b, keep)); keep.push(got.shift()); } keep.push(...far); delete learned[target];
  sigs[target] = keep; keepScan(target, keep); net.send('sig', { id: target, samples: keep, at: Date.now() }); if (host) host.handle({ t: 'sig', from: me.id, id: target, samples: keep }); else if (P()[target]) P()[target].scan = true;
  sfx.ready(); buzz(60); done();
}

// ---------- Spiel ----------
const G = { on: false, solo: false }; let E = {}, ident = new Identifier(), jobs = [], loop = 0, lastT = 0, lock;
const W = () => WEAPONS[G.w], A = () => G.ammo[G.w];
const playing = () => G.on && (G.solo ? G.hp > 0 : S?.phase === 'play' && mine()?.alive);
function arm() { G.ammo = {}; for (const k of [primary, 'pistol']) G.ammo[k] = { n: WEAPONS[k].mag, mags: WEAPONS[k].mags ?? 0 }; G.nade = 1; G.flash = 1; G.reload = 0; G.ads = false; G.trigger = false; }
function btn(cls, label, down, up) { const b = h('button', { cls, 'aria-label': label.length > 1 ? label : null }, h('span', {}, label)); b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} unlock(); down(); }); if (up) for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, up); return b; }
function buildHud() {
  E = {
    hurt: h('div', { cls: 'veil hurt' }), out: h('div', { cls: 'veil out' }), film: h('canvas', { cls: 'film', hidden: true }), scope: h('div', { cls: 'scope' }),
    cross: h('div', { cls: 'cross' }, svg('<svg viewBox="0 0 58 58"><path class="c" d="M29 4v11M29 43v11M4 29h11M43 29h11"/><circle cx="29" cy="29" r="1.8" fill="#fff"/><path class="mk" d="M15 15l7 7M43 15l-7 7M15 43l7-7M43 43l-7-7"/></svg>')),
    name: h('div', { cls: 'name' }), hint: h('div', { cls: 'hint', hidden: true }),
    hp: h('div', { cls: 'hp' }, h('b'), h('i', {}, h('u'))), clock: h('div', { cls: 'clock' }), feed: h('div', { cls: 'feed' }), mid: h('div', { cls: 'mid' }),
    am: h('div', { cls: 'am' }), menu: h('button', { cls: 'menu', onclick: quit }, T('Beenden')),
    ammo: btn('ammo', '', reload), aim: btn('r aim', T('Zielen'), () => { if (!G.reload) { G.ads = !G.ads; } }),
    fire: btn('r fire', T('Feuer'), () => { G.trigger = true; fire(); }, () => { G.trigger = false; }),
    swap: btn('swap', T('Wechseln'), () => setGun(G.w === 'pistol' ? primary : 'pistol')),
    nade: btn('r nade', T('Granate'), () => throwGear('nade')), flashb: btn('r flashb', T('Blend'), () => throwGear('flash')), boom: h('div', { cls: 'veil boom' }), rec: h('div', { cls: 'rec', hidden: true }), dir: h('div', { cls: 'dir' }), pick: h('div', { cls: 'pick', hidden: true }), white: h('div', { cls: 'veil white' }),
  };
  E.mk = E.cross.querySelector('.mk'); hud.replaceChildren(...Object.values(E).filter((e) => e !== E.mk)); 
}
async function enter() {
  scanRun++; G.solo = false; view = 'play'; begin();
  try { await camera.start(video); } catch (e) { camFail(e); }
  vision.load().catch(() => toast(T('Erkennung konnte nicht geladen werden. Lade die Seite neu.'), 6000));
}
function begin() {
  ui.hidden = true; game.hidden = false; stage(); $('#gl').hidden = false; if (!scene.world) { scene.init($('#gl')); holes.init($('#holes')); } scene.clear(); holes.clear();
  hud.classList.remove('cam'); stopBest(); keptClip = null; Object.assign(tally, { shots: 0, hits: 0 }); tally.key = net ? net.code + S.round + S.host.slice(0, 4) : ''; lastSay = ''; buildHud(); arm(); last = cur = null; recorder.clear(); endFilm(); for (const o of [spot, told, faced]) for (const k in o) delete o[k]; G.on = true; G.zoom = 1; ident = new Identifier(); jobs = []; setGun(primary, true); resize();
  const el = document.documentElement; if (!standalone && !ios && el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); else screen.orientation?.lock?.('landscape')?.catch?.(() => {});
  navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
  cancelAnimationFrame(loop); lastT = performance.now(); loop = requestAnimationFrame(tick); const r = ++watchRun; watch(r);
}
function stopLoop() { G.on = false; watchRun++; cancelAnimationFrame(loop); lock?.release?.().catch(() => {}); lock = null; }
let quitT = 0; function quit() { if (performance.now() - quitT > 2500) { quitT = performance.now(); return toast(T('Nochmal tippen zum Beenden'), 2300); } if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); if (view === 'solo') soloPay(); home(); }
function setGun(k, force) { if (G.w === k && !force) return; G.w = k; G.reload = 0; G.ads = false; G.next = performance.now() + 350; scene.weapon(k); sfx.ready(k); ammo(); }
function ammo() { const a = A(), w = W(); E.ammo.replaceChildren(h('b', {}, String(a.n)), h('small', {}, ' / ' + (w.inf ? '∞' : a.mags * w.mag)), h('br'), h('small', {}, G.reload ? T('Lädt …') : a.n === 0 ? (w.inf || a.mags ? T('Nachladen') : T('Leer')) : T(w.name))); const lo = a.n <= w.mag / 4; E.ammo.classList.toggle('low', lo); E.am.className = 'am' + (G.reload ? '' : lo ? ' low' : ' off'); E.am.textContent = G.reload ? T('Lädt …') : a.n ? String(a.n) : w.inf || a.mags ? T('Nachladen') : T('Leer');
  E.ammo.style.setProperty('--n', G.reload ? 0 : a.n / w.mag); }
function reload() { const w = W(), a = A(); if (G.reload || a.n === w.mag || !playing()) return; if (!w.inf && !a.mags) { sfx.empty(); return setGun('pistol'); } G.reload = performance.now() + w.reload; G.ads = false; scene.reload(w.reload); sfx.reload(G.w, w.reload); ammo(); }
const rnd = (s) => { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * s; return [Math.cos(a) * r, Math.sin(a) * r]; };
function fire() {
  const now = performance.now(), w = W(), a = A(); if (!playing() || G.reload || now < (G.next || 0)) return;
  if (!a.n) { G.trigger = false; return reload(); }
  a.n--; if (a.n && a.n <= w.mag / 4) sfx.low(); G.next = now + w.gap; sfx[G.w](); buzz(w.kick > 2 ? 45 : 18); scene.kick(w.kick * (G.ads ? 0.6 : 1)); ammo();
  if (!w.auto) G.trigger = false;
  const spread = (w.spread || 0) * (G.ads ? 0.35 : 1), pts = Array.from({ length: w.pellets || 1 }, () => rnd(spread));
  if (!a.n) setTimeout(() => { if (G.on && A() === a && !a.n) reload(); }, 350);
  const size = w.kick > 2.5 ? 1.5 : w.pellets ? 0.75 : 1;
  if (G.solo) { const free = pts.filter(([x, y]) => !scene.ray(...onScreen(x, y))); holes.shoot(video, scene.q, scene.sensor, free, size, false); return soloShot(pts, w); }
  // Steht vielleicht jemand im Fadenkreuz? Dann erst zeigen, wenn klar ist, dass der Schuss vorbeiging.
  const wait = vision.ready && performance.now() - (G.near || 0) < 700; shoot({ w: G.w, pts, holes: holes.shoot(video, scene.q, scene.sensor, pts, size, wait) });
}
// Bildanteil -> Anteil der Bildschirmhöhe
const onScreen = (x, y) => { let [vw, vh] = cam.dims(video); vw ||= 1280; vh ||= 720; const k = (Math.max(cam.W / vw, cam.H / vh) * G.zoom * Math.min(vw, vh)) / cam.H; return [x * k, y * k]; };
function throwGear(k) {
  if (!playing() || !G[k]) return; G[k] = 0; E[k === 'nade' ? 'nade' : 'flashb'].disabled = true; sfx[k === 'nade' ? (G.solo ? 'boom' : 'throw') : 'flash'](); buzz(70); scene.kick(1.5);
  if (G.solo) { if (k === 'nade') for (const d of [...scene.drones]) hurtDrone(d, 200, true); else scene.drones.forEach((d) => scene.stun(d)); return; }
  const s = { gear: k, pts: [] }; shoot(s); if (k !== 'nade') return;
  // Bombe: fliegt kurz, trifft dann jeden Gegner. Wer mich eben gesehen hat oder von mir gesehen wurde, ist nah und bekommt die volle Wucht.
  setTimeout(() => {
    if (view !== 'play' || S?.phase !== 'play' || !G.on) return; const now = performance.now(), near = Object.keys(P()).filter((i) => s.seen?.includes(i) || now - (spot[i] ?? -1e9) < 15000);
    sfx.boom(); buzz([60, 40, 120]); veil(E.boom, 0.45, 90); holes.shoot(video, scene.q, scene.sensor, [[0, 0]], 3.2, false); toHost('hit', { gear: 'nade', near, hits: [], hd: heading(scene.q) });
  }, 700);
}
// Eine Schleife prüft laufend Kamerabilder. Ein Schuss kommt sofort dran und wird an dem Bild geprüft,
// das am nächsten an seinem Augenblick liegt. Die Handydrehung dazwischen wird herausgerechnet.
let cur = null, wake = null, last = null; const faced = {}, learned = {}, spot = {}, told = {}, pace = {};
let paceV = null; setInterval(() => { if (!net || view !== 'play' || S?.phase !== 'play') return; const v = moving(); if (v == null || (v === paceV && Math.random() < 0.7)) return; paceV = v; net.send('mv', { v }, 0, true); }, 300);
const shotJob = (s) => ({ t: s.t, q: s.q, frame: vision.grab(video), shots: [s], gear: s.gear });
function shoot(s) {
  if (!vision.ready) return toast(T('Erkennung lädt noch …'), 1200);
  if (!s.gear) tally.shots++; s.t = performance.now(); s.q = scene.q.clone(); s.hd = heading(s.q); const tol = scene.sensor ? 110 : 60, end = jobs[jobs.length - 1];
  if (s.gear) jobs.unshift(shotJob(s));
  else if (end && !end.gear && (s.t - end.t < tol || jobs.length > 1)) end.shots.push(s);
  else if (cur && !cur.gear && s.t - cur.t < tol) cur.shots.push(s);
  else jobs.push(shotJob(s));
  wake?.();
}
const nap = (ms) => new Promise((r) => { const t = setTimeout(r, ms); wake = () => { clearTimeout(t); r(); }; });
async function watch(run) {
  while (run === watchRun) {
    const on = !G.solo && vision.ready && video.videoWidth && S?.phase === 'play' && mine()?.alive; if (!on) { jobs = []; await nap(120); continue; }
    try {
      const j = cur = jobs.shift() || { t: performance.now(), q: scene.q.clone(), frame: vision.grab(video), shots: [] }, f = await j.frame;
      if (f) { const r = await vision.analyze(f, [], !!j.gear, !!j.gear, j.shots.length && !j.gear ? track(j, f) : null, G.zoom, j.shots.length > 0); cur = null; if (run !== watchRun || !S) return; judge(j, r, f); }
    } catch (e) { console.warn(e); await nap(200); } cur = null;
    if (!jobs.length) await nap(Math.min(200, Math.max(20, vision.ms * 0.4)));
  }
}
// Verschiebung zwischen zwei Blickrichtungen in Bildpunkten
function drift(from, to, focal) { if (!scene.sensor || !from || !to) return [0, 0]; const v = scene.dir(from, to); return v.z > -0.2 ? [0, 0] : [(focal * v.x) / -v.z, (-focal * v.y) / -v.z]; }
// Wo die Personen aus dem letzten Bild jetzt sein müssten: dann muss nicht neu gesucht werden
function track(j, f) {
  if (!last || j.t - last.t > 260 || last.w !== f.w || last.h !== f.h || f.flat || !last.persons.length) return null; const [dx, dy] = drift(last.q, j.q, f.focal);
  return last.persons.map((p) => [p.box[0] * f.w + dx, p.box[1] * f.h + dy, p.box[2] * f.w, p.box[3] * f.h, p.score]);
}
const others = () => Object.entries(P()).filter(([i]) => i !== me.id).map(([i]) => ({ id: i, samples: sigs[i], extra: learned[i], pace: pace[i] && performance.now() - pace[i][1] < 1500 ? pace[i][0] : null }));
function judge(j, r, f) {
  if (!r.persons.some((q) => q.up) && r.seen) cam.guess = !cam.guess;
  if (!G.on || !S || S.phase !== 'play') return; const [mx, my] = last ? drift(last.q, j.q, f.focal) : [0, 0], all = r.persons.map((p) => [p, ident.who(p, others(), j.t, f.flat ? [0, 0] : [mx / f.w, my / f.h])]), real = all.filter(([, t]) => t.why !== 'object'), now = performance.now();
  last = { t: j.t, q: j.q, w: f.w, h: f.h, persons: real.map(([p]) => p).filter((p) => p.sure) }; G.near = real.length ? now : 0;
  for (const [, t] of real) if (t.id) { spot[t.id] = now; if (t.steady) faced[t.id] = [now, yaw(j.q)]; if (now - (told[t.id] || 0) > 2000) { told[t.id] = now; net?.send('see', { id: t.id }, 0); } }
  if (j.gear) {
    const ids = [...new Set(real.map(([, t]) => t.id).filter((i) => i && foe(i)))];
    if (j.gear === 'nade') j.shots[0].seen = ids; else if (ids.length) { toHost('hit', { hits: ids.map((id) => ({ id })), gear: j.gear }); toast(T('Geblendet: {0}', ids.map((x) => P()[x].name).join(', ')), 1200); } else toast(T('Niemand im Bild'), 1000); return;
  }
  const at = (p, s, x, y) => { const [dx, dy] = drift(s.q, j.q, f.focal); const hit = (a, b) => { let u = x * f.size + a + dx, v = y * f.size + b + dy; if (f.flat) [u, v] = [-v * cam.side, u * cam.side]; return zoneAt(p, 0.5 + u / f.w, 0.5 + v / f.h); };
    const z = hit(0, 0); if (z || (s.pts?.length ?? 1) > 1) return z; // knapp daneben zählt als Streifschuss: gleicht Zittern und Bildverzug aus
    const e = (f.size * 0.011) / Math.max(1, G.zoom * 0.7); for (const [a, b] of [[e, 0], [-e, 0], [0, e], [0, -e]]) if (hit(a, b)) return 'limb'; return null; };
  // Fadenkreuz und Name
  const now0 = { q: scene.sensor ? scene.q : j.q }, aim = real.find(([p]) => at(p, now0, 0, 0)), id = aim?.[1].id; E.cross.classList.toggle('on', !!(id && foe(id) && aim[1].steady && aim[0].sure));
  if (!sayT) E.name.textContent = aim ? (id ? P()[id]?.name || '' : aim[1].why === 'similar' ? T('Nicht eindeutig') : '') : '';
  for (const s of j.shots) {
    const by = new Map(); s.pts.forEach(([x, y], k) => {
      let z = null; const i = real.findIndex(([p]) => (z = at(p, s, x, y))); if (i >= 0) { const l = by.get(i) || []; l.push(z); by.set(i, l); }
      const o = s.holes?.[k]; if (o) { if (i >= 0) holes.drop(o); else if (o.wait) holes.show(o); }
    });
    for (const [i, z] of by) {
      const [q, t] = real[i], p = t.id && P()[t.id];
      if (!p) { say(t.why === 'similar' ? T('Nicht eindeutig') : t.why === 'unscanned' ? T('Nicht gescannt') : T('Kein Mitspieler')); continue; }
      if (allies(S, mine(), p)) { say(T('{0} ist in deinem Team', p.name)); continue; }
      if (!p.alive) { say(T('{0} ist schon raus', p.name)); continue; } if (p.prot) { say(T('{0} ist geschützt', p.name)); continue; }
      const zone = ['head', 'body', 'limb'].sort((a, b) => z.filter((x) => x === b).length - z.filter((x) => x === a).length)[0], w = WEAPONS[s.w];
      if (!s.did) { s.did = true; tally.hits++; } G.lag = performance.now() - s.t; toHost('hit', { hits: [{ id: t.id, w: s.w, zone, n: z.length }], hd: s.hd }); pop(Math.round(w.dmg * ZONE[zone] * z.length), zone === 'head'); mark(); sfx[zone === 'head' ? 'head' : 'hit'](); buzz(25);
      learn(t, q);
    }
  }
}
const foe = (i) => { const p = P()[i]; return p?.alive && !p.prot && !allies(S, mine(), p); };
// Mitlernen: Nach einem sicheren Treffer merkt sich das Spiel, wie der Gegner im Licht dieser Runde aussieht.
// Geprüft wird immer gegen den echten Scan, nie gegen Gelerntes. So kann sich kein Fehler aufschaukeln, und nach der Runde ist alles vergessen.
function learn(t, p) {
  if (!sigs[t.id]?.length || !t.steady || !p.sure || p.score < 0.7 || !p.sig[0] || !p.sig[1] || !(t.base > 0.8) || !(t.lead > 0.12)) return;
  const l = learned[t.id] ||= []; if (best(p.sig, sigs[t.id].concat(l)) > 0.95) return; l.push(p.sig); if (l.length > 5) l.shift();
}
const mark = () => { E.mk.classList.remove('go'); void E.mk.getBoundingClientRect(); E.mk.classList.add('go'); };
let sum = 0, sumT = 0, sumEl;
function pop(n, head) { // Schaden kurz hintereinander zählt zusammen, wie im Original
  const now = performance.now(); sum = now - sumT < 1100 ? sum + n : n; sumT = now; n = sum; sumEl?.remove(); const e = h('div', { cls: 'num' + (head ? ' h' : ''), style: `margin-left:${Math.random() * 22 | 0}px` }, String(n)); hud.append(e); sumEl = e; setTimeout(() => e.remove(), 850); }
let sayT; function say(t) { E.name.textContent = t; clearTimeout(sayT); sayT = setTimeout(() => { sayT = 0; E.name.textContent = ''; }, 900); }
let watchRun = 0;
function feed(...n) { const e = h('div', {}, ...n); E.feed.append(e); while (E.feed.children.length > 4) E.feed.firstChild.remove(); setTimeout(() => e.remove(), 4500); }
const tag = (i) => h('span', { style: 'color:' + color(P()[i]) }, P()[i].name);
function veil(e, v, ms) { e.classList.remove('fade'); e.style.opacity = v; void e.offsetWidth; setTimeout(() => { e.classList.add('fade'); e.style.opacity = 0; }, ms); }
function event(e) {
  if (view !== 'play' || !P()[e.id]) return;
  if (e.k === 'hit') {
    if (e.by === me.id && e.gear === 'nade') { pop(e.dmg); mark(); }
    if (e.id === me.id && e.gear === 'nade') { sfx.boom(); veil(E.boom, 0.95, 260); if (P()[e.by]) feed(...TN('Bombe von {0}', tag(e.by))); }
    if (e.id === me.id && !e.kill && e.h && felt.delete(e.h)) return;
    if (e.id === me.id) { struck(e.by, e.hd, e.kill); if (e.kill) died(e); if (!e.kill && P()[e.by]) feed(...TN('{0} trifft dich', tag(e.by))); }
    if (e.kill && e.by === me.id && S.cam !== false) recorder.send(net?.clip(e.id), clipId(me.id, e.id));
    if (e.kill && e.by === me.id && e.top && S.cam !== false) keptClip = recorder.keep(clipId(me.id, e.id) ^ 1);
    if (e.kill) announce(e);
    if (e.kill && P()[e.by]) { feed(...TN(e.two ? '{0} schaltet {1} aus und kassiert das Kopfgeld' : '{0} schaltet {1} aus', tag(e.by), tag(e.id))); if (e.by === me.id) { sfx.kill(); buzz([30, 40, 30]); const a = G.ammo[primary]; a.mags++; ammo(); center(e.run > 1 ? T(COMBO[Math.min(e.run, 4)]) : e.two ? T('Kopfgeld kassiert') : T('Ausgeschaltet'), T('{0}, +1 Magazin', P()[e.id].name), 1500); } }
  } else if (e.k === 'flash' && e.id === me.id) { sfx.flash(); veil(E.white, 0.96, 1700); }
  else if (e.k === 'back' && e.id === me.id) { sfx.back(); arm(); setGun(primary, true); E.nade.disabled = E.flashb.disabled = false; }
}
function bang(kill, laser) {
  sfx[laser ? 'laser' : 'shot'](); if (kill) sfx.dead(); buzz(kill ? [90, 60, 220] : 110); veil(E.hurt, 1, kill ? 300 : 170); if (scene.world) scene.jolt(1);
  hud.animate?.([{ transform: 'translate(0,0)' }, { transform: `translate(${Math.random() < 0.5 ? -9 : 9}px,6px)` }, { transform: 'translate(4px,-4px)' }, { transform: 'translate(0,0)' }], { duration: 190 });
}
// Getroffen: Knall, roter Blitz, Ruck und ein Bogen in die Richtung, aus der geschossen wurde (oben ist vorn)
function struck(by, hd, kill) {
  bang(kill);
  const f = faced[by], my = heading(scene.q); let a = null; // selbst gerade gesehen ist genauer als der Kompass
  if (f && performance.now() - f[0] < 2500) a = turnTo(f[1] - yaw(scene.q)); else if (hd != null && my != null) a = turnTo(hd + 180 - my);
  arc(a);
}
function arc(a) {
  if (a == null) return; E.dir.style.transform = `rotate(${a}deg)`; E.dir.classList.remove('go'); void E.dir.offsetWidth; E.dir.classList.add('go'); G.dir = a;
}
// ---------- Ansagen ----------
const COMBO = { 2: 'Doppelkill', 3: 'Dreifachkill', 4: 'Nicht zu stoppen' }, tally = { shots: 0, hits: 0, key: '' }; let lastSay = '', first = 0;
function announce(e) {
  const n = Object.values(P()).reduce((a, p) => a + p.deaths, 0);
  if (e.by === me.id) voice.say(e.run > 1 ? COMBO[Math.min(e.run, 4)] : e.two ? 'Kopfgeld kassiert' : first !== S.round && n <= 1 ? 'Erster Abschuss' : 'Ausgeschaltet', e.run > 1 || e.two);
  else if (e.id === me.id) voice.say(S.mode === 'lms' && mine().lives <= (mine().alive ? 1 : 0) ? 'Ausgeschieden' : 'Du bist raus', true);
  first = S.round;
}
// Ansagen, die an Zeit und Spielstand hängen. Jede kommt pro Runde nur einmal.
function calls(l, m, old) {
  if (l < 60000 && l > 57000 && S.mins * 60000 > 61000 && !lastSay.includes('1')) { lastSay += '1'; voice.say('Noch eine Minute', true); }
  if (l < 10500 && l > 8000 && !lastSay.includes('t')) { lastSay += 't'; voice.say('Noch zehn Sekunden', true); }
  if (S.mode === 'lms' && m.lives === 1 && m.alive && !lastSay.includes('l')) { lastSay += 'l'; voice.say('Letztes Leben', true); }
}
// ---------- Kill-Cam ----------
let film = null; const clipId = (a, b) => { let x = 7; for (const c of a + '>' + b + '#' + (S?.round || 0)) x = (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0; return x; };
function endFilm() { film?.close(); film = null; if (E.film) { E.film.hidden = E.rec.hidden = true; } }
function died(e) { recorder.clear(); endFilm(); if (S.cam === false || e.by === me.id || !net?.direct(e.by)) return; film = new Player(clipId(e.by, me.id), e.by, E.film); }
function filmTick(now) {
  if (!film) return false; const m = mine(), wait = m?.out ? 10000 : Math.max(0, (m?.wait || 0) - (now - gotAt)); if (m?.alive && film.start) { endFilm(); return false; }
  const on = film.frame(now, film.start ? 0 : wait || 10000); if (on && E.film.hidden) { E.film.hidden = E.rec.hidden = false; E.rec.textContent = T('Kill-Cam: {0}', P()[film.from]?.name || ''); } E.film.classList.toggle('hit', !!film.hit);
  if (on && film.i === film.f.length - 1 && film.f[film.i].t > 200 && now - film.start > 11000) { endFilm(); return false; } return on;
}
// Treffer auf mich sofort spüren, noch bevor der Host ihn bestätigt
function feel(m) {
  const x = view === 'play' && S?.phase === 'play' && m.gear == null && m.hits?.find?.((q) => q.id === me.id), p = mine(), a = P()[m.from]; if (!x || !p?.alive || p.prot || !a?.alive || allies(S, a, p)) return;
  felt.add(m.k); if (felt.size > 60) felt.clear(); struck(m.from, m.hd); feed(...TN('{0} trifft dich', tag(m.from)));
}
let midT; function center(a, b, ms) { E.mid.replaceChildren(h('span', { cls: 'big', style: a.length > 3 ? 'font-size:52px' : null }, a), b || ''); clearTimeout(midT); if (ms) midT = setTimeout(() => E.mid.replaceChildren(), ms); }
function hudState(old) { const m = mine(); if (!m || G.solo) return; setHp(m.hp, m.max); if (old?.phase === 'ready' && S.phase === 'play') { sfx.go(); buzz(120); center(T('Los!'), '', 900); voice.say(m.boss ? 'Du bist der Boss' : 'Los!', true); }
  if (S.phase === 'play' && old?.phase === 'play' && old.bounty !== S.bounty && S.bounty === me.id) { voice.say('Kopfgeld auf dich'); feed(T('Du führst. Auf dich gibt es doppelte Punkte.')); } if (S.phase === 'play') calls(left(), m, old); }
function setHp(v, max = HP) { v = Math.round(v); E.hp.firstChild.textContent = v; E.hp.querySelector('u').style.width = (v / max) * 100 + '%'; G.low = v > 0 && v <= max * 0.3; E.hp.classList.toggle('low', G.low); hud.classList.toggle('weak', G.low); hud.style.setProperty('--beat', v <= max * 0.15 ? '.6s' : '.95s'); G.beat = v <= max * 0.15 ? 600 : 950; }
const mmss = (ms) => { const s = Math.ceil(ms / 1000); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); };
let secs = -1;
function tick(t) {
  loop = requestAnimationFrame(tick); const dt = Math.min(0.05, (t - lastT) / 1000); lastT = t; const now = performance.now();
  if (G.reload && now >= G.reload) { const w = W(), a = A(); G.reload = 0; a.n = w.mag; if (!w.inf) a.mags--; sfx.ready(G.w); ammo(); }
  if (G.trigger && W().auto) fire(); if (G.low && playing() && now - (G.beatAt || 0) >= G.beat) { G.beatAt = now; sfx.heart(); buzz(30); }
  const z = G.ads ? W().zoom : 1; G.zoom += (z - G.zoom) * (1 - Math.exp(-dt * 16)); cam.video(video, G.zoom);
  const sc = G.ads && G.w === 'sniper'; E.scope.style.display = sc ? 'block' : 'none'; E.aim.classList.toggle('on', G.ads);
  let [vw, vh] = cam.dims(video); vw ||= 1280; vh ||= 720; const w = cam.W, hh = cam.H;
  scene.fov(0.8 * Math.max(vw, vh), Math.max(w / vw, hh / vh) * G.zoom);
  const alive = G.solo || mine()?.alive !== false;
  if (G.solo) soloTick(dt, now);
  else if (S) {
    const l = left(), s = Math.ceil(l / 1000), m = mine();
    if (S.phase === 'ready') { if (s !== secs && s > 0) { secs = s; sfx.beep(); center(String(s), intro(m)); } E.clock.textContent = ''; }
    else if (S.phase === 'over') { if (secs !== -2) { secs = -2; sfx.go(); center(verdict(), '', 0); } }
    else if (S.phase === 'play') {
      const lead = S.mode === 'lms' ? T('{0} Leben, noch {1} Spieler', m.lives, Object.values(P()).filter((p) => p.on && !p.out).length) : S.mode === 'boss' ? (m.boss ? T('{0} von {1} Abschüssen', m.kills, S.goal) : T('Boss {0}: {1}', bossOf()?.name || '', Math.round(bossOf()?.hp || 0))) : S.mode === 'team' ? TEAMS.map((x, i) => T(x.name) + ' ' + Object.values(P()).filter((p) => p.team === i).reduce((a, p) => a + p.pts, 0)).join('  ') : T(m.pts === 1 ? '{0} Punkt' : '{0} Punkte', m.pts), bty = S.bounty && P()[S.bounty];
      const key = mmss(l) + lead + S.bounty; if (key !== E.clock.k) { E.clock.k = key; E.clock.replaceChildren(mmss(l), h('small', {}, lead), bty ? h('small', { cls: 'bty' }, S.bounty === me.id ? T('Kopfgeld auf dich') : T('Kopfgeld: {0}', bty.name)) : ''); }
      if (!m.alive) { G.ads = false; G.trigger = false; const r = Math.ceil(Math.max(0, m.wait - (performance.now() - gotAt)) / 1000); if (secs !== r) { secs = r; center(m.out ? T('Ausgeschieden') : T('Raus'), m.out ? T('Schau zu, wer gewinnt') : T('Weiter in {0}', r)); } } else if (G.dead) E.mid.replaceChildren();
      G.dead = !m.alive;
      if (!host && performance.now() - gotAt > 6000) say(T('Keine Verbindung zum Host'));
    }
    const filmOn = filmTick(now); E.mid.classList.toggle('low', filmOn); hud.classList.toggle('cam', filmOn); E.out.style.opacity = alive ? 0 : filmOn ? 0 : 0.8; if (!alive) { E.cross.classList.remove('on'); if (!sayT) E.name.textContent = ''; }
  }
  const pick = !G.solo && (S?.phase === 'ready' || (S?.phase === 'play' && !alive && !mine()?.out)); if (E.pick.hidden === pick) { E.pick.hidden = !pick; if (pick) E.pick.replaceChildren(T('Waffe wechseln'), gunPick(true, () => { arm(); setGun(primary, true); })); }
  holes.frame(dt, video, scene.q, scene.sensor, G.zoom, w, hh);
  scene.frame(dt, { ads: G.ads, solo: G.solo, onShot: droneAct, hide: sc || !alive });
  if (!G.solo && ['play', 'over'].includes(S?.phase) && alive && S.cam !== false && Object.keys(P()).length > 1) recorder.take(video, [holes.count ? $('#holes') : null, sc ? null : $('#gl')], G.zoom, w, hh, E.cross.classList.contains('on'));
}
const bossOf = () => Object.values(P()).find((p) => p.boss);
const intro = (m) => (S.mode === 'team' ? T('Verteilt euch, du bist in Team {0}', T(TEAMS[m.team].name)) : S.mode === 'boss' ? (m.boss ? T('Du bist der Boss. Alle gegen dich!') : T('{0} ist der Boss. Schaltet ihn zusammen aus!', bossOf()?.name || '')) : S.mode === 'lms' ? T('Du hast 3 Leben. Der Letzte gewinnt.') : T('Verteilt euch'));
// Wer hat gewonnen? Aus meiner Sicht formuliert
function verdict() {
  const r = Object.entries(P()).sort(order(S)), m = mine(), [a, b] = r;
  if (S.mode === 'boss') return (S.win === 'boss') === !!m?.boss ? T('Gewonnen') : T('Verloren');
  if (S.mode === 'team') { const k = [0, 1].map((i) => r.filter(([, p]) => p.team === i).reduce((s, [, p]) => s + p.pts, 0)); return k[0] === k[1] ? T('Unentschieden') : k[m.team] > k[1 - m.team] ? T('Gewonnen') : T('Verloren'); }
  const lead = S.win && S.win !== 'none' ? S.win : b && !order(S)(a, b) ? null : a?.[0]; return !lead ? T('Unentschieden') : lead === me.id ? T('Gewonnen') : T('{0} gewinnt', P()[lead]?.name || '');
}
function result() {
  const last = { shots: tally.shots, hits: tally.hits, key: tally.key }; stopLoop(); endFilm(); stopBest(); hud.classList.remove('weak'); jobs = []; sfx.kill(); for (const k in learned) delete learned[k]; if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  const r = Object.entries(P()).sort(order(S)), title = verdict(), m = mine(), before = rank(stats.get(me.id)); voice.read(title, true);
  if (last.key && m && stats.add(me.id, me.name, { rounds: 1, wins: title === T('Gewonnen') ? 1 : 0, kills: m.kills, deaths: m.deaths, shots: last.shots, hits: last.hits }, last.key)) sendStats();
  const s = stats.get(me.id), up = s && rank(s) !== before, bestBox = S.best && S.cam !== false && P()[S.best.by] ? showBest() : null; recorder.clear();
  show('rank', h('h1', {}, title), s && h('p', { cls: 'lead' }, up ? T('Neuer Rang: {0}!', T(rank(s))) : T('Dein Rang: {0}.', T(rank(s))), last.shots ? ' ' + T('{0} % deiner Schüsse haben getroffen.', Math.round((last.hits / last.shots) * 100)) : ''),
    h('button', { cls: 'btn rev', onclick: () => { if (!host) return toHost('rev'); if (Object.values(P()).filter((p) => p.on).length < MODES[S.mode].min) { host.lobby(); return toast(T('Braucht mindestens {0} Spieler', MODES[S.mode].min)); } host.start(); } }, T('Revanche')), h('p', { cls: 'note revn' }),
    bestBox, h('ul', { cls: 'players' }, r.map(([i, p]) => h('li', {}, h('span', { cls: 'bib', style: 'background:' + color(p) }, String(p.num)), h('div', { cls: 'who' }, h('b', {}, i === me.id ? T('{0} (du)', p.name) : p.name), h('small', {}, T(p.kills === 1 ? '{0} Abschuss' : '{0} Abschüsse', p.kills) + ', ' + T('{0}× raus', p.deaths) + (S.mode === 'lms' ? ', ' + T('{0} Leben übrig', Math.max(0, p.lives || 0)) : p.boss ? ', ' + T('Boss') : ''))), h('span', { cls: 'pts' }, String(p.pts))))),
    h('div', {}, h('p', { cls: 'label' }, T('Deine Waffe für die nächste Runde')), gunPick()),
    host && h('button', { cls: 'btn line', onclick: () => host.lobby() }, T('Zur Lobby')), h('button', { cls: 'link', onclick: home }, T('Raum verlassen'))); view = 'end'; revenge();
}
// Wer will nochmal? Gäste melden sich, der Host startet dieselbe Runde ohne Lobby
function revenge() {
  const e = ui.querySelector('.revn'), b = ui.querySelector('.rev'); if (!e || !b) return; const n = Object.entries(P()).filter(([i, p]) => p.rev && p.on && i !== S.host).map(([, p]) => p.name); if (!host) b.disabled = !!mine()?.rev;
  e.textContent = [n.length ? T('Revanche wollen: {0}.', n.join(', ')) : '', host ? T('Startet sofort dieselbe Runde.') : T('{0} startet sie.', P()[S.host]?.name || T('Der Host'))].filter(Boolean).join(' ');
}
// ---------- Bester Moment ----------
let best1 = null, bestLoop = 0, keptClip = null, early = [];
function stopBest() { cancelAnimationFrame(bestLoop); best1?.close(); best1 = null; early = []; }
function showBest() {
  const b = S.best, id = clipId(b.by, b.id) ^ 1, cv = h('canvas', { cls: 'bestv' }), box = h('div', { cls: 'best', hidden: true }, h('p', { cls: 'label' }, T('Bester Moment: {0} schaltet {1} aus', b.a, b.b)), cv);
  const waiting = early; early = []; best1 = new Player(id >>> 0, b.by, cv, true); for (const [i, d] of waiting) if (i === b.by) best1.take(d);
  if (b.by === me.id && keptClip) { const k = { ...keptClip, id: id >>> 0 }; recorder.give({ readyState: 'open', send: (o) => best1?.take(o.buffer) }, k); for (const i of Object.keys(P())) if (i !== me.id) recorder.give(net?.clip(i), k); }
  const run = (t) => { if (!best1) return; bestLoop = requestAnimationFrame(run); if (best1.frame(t, 1e6)) { box.hidden = false; cv.classList.toggle('hit', !!best1.hit); } }; bestLoop = requestAnimationFrame(run); return box;
}

// ---------- Allein gegen Drohnen ----------
async function solo() {
  unlock(); voice.unlock(); const mo = motion();
  leaveNet(); view = 'solo'; G.solo = true; begin(); Object.assign(G, { hp: HP, wave: 0, score: 0, paid: false, met: {}, calm: performance.now() + 1500 }); setHp(HP);
  camera.start(video).catch(camFail); if ((await mo) !== 'granted') toast(T('Ohne Bewegungssensor: zieh mit dem Finger, um dich umzusehen'), 5000);
}
function soloTick(dt, now) {
  if (G.hp <= 0) return;
  if (!scene.drones.length && now > G.calm) {
    G.wave++; const n = G.wave, boss = n % 5 === 0; sfx.go(); voice.read(T('Welle {0}', n) + (boss ? '. ' + T('Boss') : ''), true); if (n > 1) { G.ammo[primary].mags++; G.nade = G.flash = 1; E.nade.disabled = E.flashb.disabled = false; G.hp = Math.min(HP, G.hp + 120); setHp(G.hp); ammo(); }
    if (boss) scene.drone({ boss: true, hp: 600 + n * 100, dmg: 70, speed: 0.2, range: 1 }); const c = boss ? 2 : Math.min(8, 1 + n); let info = boss ? T('Boss') : ''; for (let i = 0; i < c; i++) {
      // Ab Welle 3 eine Drohne mit Schild, ab Welle 4 eine, die zustürzt, später mehr davon
      const kind = n > 2 && i % 4 === 1 ? 'shield' : n > 3 && i % 4 === 2 ? 'ram' : null; if (kind && !G.met[kind]) { G.met[kind] = 1; info = T(kind === 'shield' ? 'Neu: Schilddrohne. Triff sie, wenn sie zielt und der Schild offen ist.' : 'Neu: Rammdrohne. Schieß sie ab, bevor sie dich erreicht.'); }
      scene.drone({ kind, hp: 75 + n * 12, fast: n > 2 && i % 3 === 0, speed: 0.12 + n * 0.02 + (i % 3 === 0 && n > 2 ? 0.25 : 0), dmg: 30 + n * 2, range: Math.min(6, 1 + n) });
    } center(T('Welle {0}', n), info, info.length > 9 ? 3200 : 1400);
  }
  const a = scene.hint(); E.hint.hidden = a == null; if (a != null) E.hint.style.transform = `rotate(${a}rad)`;
  E.cross.classList.toggle('on', !!scene.ray()); const k = G.wave + '/' + G.score; if (k !== E.clock.k) { E.clock.k = k; E.clock.replaceChildren(String(G.score), h('small', {}, T('Welle {0}', Math.max(1, G.wave)))); }
}
// Rangpunkte: einer je zwei Drohnen, höchstens 30 pro Spiel, damit echte Runden mehr zählen
function soloPay() { if (G.paid) return 0; G.paid = true; const n = Math.min(30, Math.floor(G.score / 200)); if (n) stats.add(me.id, me.name, { solo: n }); return n; }
function soloShot(pts, w) { const by = new Map(); for (const [x, y] of pts) { const d = scene.ray(...onScreen(x, y)); if (d) by.set(d, (by.get(d) || 0) + 1); } for (const [d, n] of by) hurtDrone(d, w.dmg * n); }
function hurtDrone(d, n, force) { if (!force && scene.guarded(d)) { sfx.clank(); scene.burst(d.g.position, '#3ec6ff', 8, 0.5); return say(T('Schild')); } d.hp -= n; pop(n); mark(); sfx.metal(); if (d.hp <= 0) { scene.kill(d); sfx.droneBoom(); G.score += d.boss ? 500 : 100; if (!scene.drones.length) G.calm = performance.now() + 1800; } else scene.burst(d.g.position, '#ffffff', 6, 0.5); }
function droneAct(k, d) {
  if (view !== 'solo' || G.hp <= 0) return; if (k === 'charge') return sfx.charge(); if (k === 'dive') { sfx.dive(); say(T('Achtung!')); return; }
  const boom = k === 'ram', p = d.g.position, a = turnTo((Math.atan2(p.x, -p.z) * 180) / Math.PI - yaw(scene.q)); if (boom) { scene.kill(d); sfx.boom(); veil(E.boom, 0.8, 160); if (!scene.drones.length) G.calm = performance.now() + 1800; }
  G.hp = Math.max(0, G.hp - d.dmg * (boom ? 2 : 1)); setHp(G.hp); bang(!G.hp, !boom); arc(a);
  if (!G.hp) { const got = soloPay(), top = Math.max(+store.get('lj-top') || 0, G.score), neu = G.score > (+store.get('lj-top') || 0); store.set('lj-top', top); voice.read(neu ? T('Neuer Rekord') : T('Du bist raus'), true); setTimeout(() => { if (view !== 'solo') return; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); scene.clear(); show('rank', h('h1', {}, T('{0} Punkte', G.score)), h('p', { cls: 'lead' }, neu ? T('Welle {0}. Neuer Rekord!', G.wave) : T('Welle {0}. Dein Rekord: {1}', G.wave, top)), h('p', { cls: 'note' }, T(got === 1 ? '{0} Punkt für deinen Rang: {1}' : '{0} Punkte für deinen Rang: {1}', got, T(rank(stats.get(me.id))))), h('button', { cls: 'btn', onclick: solo }, T('Nochmal')), h('button', { cls: 'btn line', onclick: home }, T('Zum Menü'))); }, 1100); }
}

// ---------- Drumherum ----------
let turn = ''; function resize() {
  const k = innerWidth + 'x' + innerHeight + cam.side; if (!game.hidden && turn && turn !== k) { holes.turn(); last = null; game.classList.add('turn'); setTimeout(() => game.classList.remove('turn'), 220); } turn = k;
  if (!game.hidden) stage(); if (scene.world) { scene.size(cam.W, cam.H); holes.size(cam.W, cam.H); } }
addEventListener('resize', resize); addEventListener('orientationchange', () => { for (const t of [60, 250, 600]) setTimeout(resize, t); });
addEventListener('deviceorientation', (e) => scene.orient(e));
game.addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('gesturestart', (e) => e.preventDefault());
game.addEventListener('pointermove', (e) => { if (e.buttons && G.solo && !e.target.closest('button')) cam.rot ? scene.drag(e.movementY * cam.side, -e.movementX * cam.side) : scene.drag(e.movementX, e.movementY); });
addEventListener('keydown', (e) => { if (!G.on || e.repeat) return; ({ ' ': () => { G.trigger = true; fire(); }, r: reload, q: () => setGun(G.w === 'pistol' ? primary : 'pistol'), e: () => { G.ads = !G.ads; }, g: () => throwGear('nade'), f: () => throwGear('flash') })[e.key]?.(); }); addEventListener('keyup', (e) => { if (e.key === ' ') G.trigger = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (G.on || view === 'scan' || view === 'qr') { camera.start(video).catch(camFail); navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {}); } });
addEventListener('pagehide', () => { if (!host && S && net) net.send('bye'); });
if ('serviceWorker' in navigator && location.protocol === 'https:') { // neue Version sofort zeigen, solange man noch im Menü ist
  const had = navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && view === 'home') location.reload(); });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
if (['localhost', '127.0.0.1'].includes(location.hostname)) window.LJ = { played, buf, recorder, stats, said, get best() { return best1; }, get film() { return film; }, learned, pace, shots: () => jobs.length, spot, missing, holes, G, scene, vision, get S() { return S; }, get sigs() { return sigs; }, get host() { return host; }, get view() { return view; }, get net() { return net; } };
home();
