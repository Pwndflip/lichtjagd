// Waffen, Einschläge und Bombe sind echte Aufnahmen (CC0, static/credits.html). Kurze Signaltöne entstehen im Handy.
// Solange eine Aufnahme noch nicht geladen ist, springt der erzeugte Ton ein.
const NAMES = 'pistol1 pistol2 smg1 smg2 shotgun1 shotgun2 sniper1 sniper2 r-pistol r-smg r-sniper r-shell rack cock switch boom drone-boom flash shot impact thud metal1 metal2 laser rocket heart'.split(' ');
const file = {}; export const buf = {}; export const played = [];
for (const n of NAMES) file[n] = fetch('sounds/' + n + '.mp3').then((r) => (r.ok ? r.arrayBuffer() : null), () => null);
async function decode() {
  for (const n of NAMES) { const d = await file[n]; if (d) A.decodeAudioData(d.slice(0), (b) => { // MP3 beginnt mit etwas Stille: weg damit, sonst käme jeder Schuss zu spät
    const c = b.getChannelData(0); let i = 0; while (i < c.length && Math.abs(c[i]) < 0.06) i++; buf[n] = { b, at: Math.max(0, i / b.sampleRate - 0.002) }; }, () => {}); }
}
// v Lautstärke, r Tempo, at Verzögerung in s, w leichte Schwankung, damit Dauerfeuer nicht gleich klingt
function play(n, { v = 1, r = 1, at = 0, w = 0 } = {}) {
  const x = buf[n]; if (!A || !x) return false; const s = A.createBufferSource(), g = A.createGain(); s.buffer = x.b; s.playbackRate.value = r * (1 + (Math.random() - 0.5) * w); g.gain.value = v * (1 + (Math.random() - 0.5) * w); s.connect(g).connect(out); s.start(A.currentTime + at, x.at); played.push(n); if (played.length > 200) played.shift(); return true;
}
let turn = 0; const take = (n, o) => play(n + (1 + (turn++ % 2)), { w: 0.08, ...o });
let A, out, noiseBuf;
export function unlock() {
  if (!A) {
    A = new (window.AudioContext || window.webkitAudioContext)(); out = A.createDynamicsCompressor(); out.connect(A.destination);
    noiseBuf = A.createBuffer(1, A.sampleRate, A.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; decode();
  }
  if (A.state !== 'running') A.resume().catch(() => {});
}
function env(g, v, t, d) { g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + d); }
function tone(f0, f1, d, v = 0.3, type = 'square', at = 0) {
  if (!A) return; const t = A.currentTime + at, o = A.createOscillator(), g = A.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d); env(g, v, t, d);
  o.connect(g).connect(out); o.start(t); o.stop(t + d);
}
function noise(d, v, f, q = 0.8, type = 'lowpass', at = 0) {
  if (!A) return; const t = A.currentTime + at, s = A.createBufferSource(), g = A.createGain(), b = A.createBiquadFilter();
  s.buffer = noiseBuf; b.type = type; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(60, f * 0.15), t + d); b.Q.value = q; env(g, v, t, d);
  s.connect(b).connect(g).connect(out); s.start(t, Math.random() * 0.4); s.stop(t + d);
}
export const sfx = {
  pistol() { if (!take('pistol')) { noise(0.16, 0.7, 5200); tone(900, 110, 0.12, 0.28, 'sawtooth'); } },
  smg() { if (!take('smg', { v: 0.85 })) { noise(0.09, 0.5, 4200); tone(700, 160, 0.07, 0.2, 'sawtooth'); } },
  shotgun() { if (!take('shotgun')) { noise(0.38, 1, 3000); tone(260, 40, 0.3, 0.5, 'sawtooth'); } play('rack', { v: 0.5, at: 0.3 }); },
  sniper() { if (!take('sniper')) { noise(0.55, 0.9, 6500); tone(1800, 60, 0.4, 0.35, 'sawtooth'); } play('cock', { v: 0.45, at: 0.55, r: 0.9 }); },
  empty() { if (!play('switch', { v: 0.8 })) { tone(1500, 900, 0.03, 0.12); } },
  reload(k, ms = 1500) { // so lang wie das Nachladen im Spiel
    if (k === 'shotgun') { if (play('r-shell', { v: 0.6 })) { for (const p of [0.3, 0.6]) play('r-shell', { v: 0.6, at: (ms / 1000) * p, w: 0.1 }); return; } } else if (buf['r-' + k]) return void play('r-' + k, { v: 0.75, r: Math.max(0.7, Math.min(1.5, (buf['r-' + k].b.duration * 1000) / (ms * 0.92))) });
    noise(0.05, 0.4, 3500, 3, 'bandpass'); noise(0.06, 0.5, 2200, 3, 'bandpass', 0.35);
  },
  ready(k) { if (!(k === 'shotgun' ? play('rack', { v: 0.6 }) : k ? play('cock', { v: 0.5, r: k === 'sniper' ? 0.85 : 1.1 }) : play('switch', { v: 0.6 }))) { noise(0.05, 0.6, 2600, 4, 'bandpass'); tone(500, 760, 0.07, 0.1, 'triangle'); } },
  hit() { play('impact', { v: 0.45, w: 0.1 }); tone(1250, 1250, 0.045, 0.14, 'triangle'); },
  head() { play('impact', { v: 0.6, r: 1.2 }); tone(1700, 1700, 0.05, 0.25, 'triangle'); tone(2300, 2300, 0.09, 0.22, 'triangle', 0.05); },
  kill() { [660, 880, 1320].forEach((f, i) => tone(f, f, 0.12, 0.25, 'triangle', i * 0.08)); },
  shot() { if (play('shot', { v: 0.95, w: 0.1 })) play('impact', { v: 0.8, r: 0.8 }); else { noise(0.22, 0.9, 2600); tone(150, 38, 0.25, 0.8, 'sine'); tone(190, 60, 0.18, 0.35, 'sawtooth'); } },
  hurt() { tone(190, 60, 0.22, 0.5, 'sawtooth'); noise(0.15, 0.5, 900); },
  dead() { play('thud', { v: 1, r: 0.8 }); tone(300, 45, 0.9, 0.25, 'sine'); },
  back() { [392, 523, 784].forEach((f, i) => tone(f, f, 0.14, 0.22, 'triangle', i * 0.09)); },
  boom() { if (!play('boom', { w: 0.06 })) { noise(0.9, 1, 1600); tone(120, 28, 0.7, 0.7, 'sine'); } },
  droneBoom() { if (!play('drone-boom', { v: 0.9, w: 0.12 })) this.boom(); },
  laser() { if (!play('laser', { v: 0.9, w: 0.1 })) tone(1600, 200, 0.2, 0.3, 'sawtooth'); play('impact', { v: 0.8, r: 0.8, at: 0.05 }); },
  metal() { play('metal' + (1 + (turn++ % 2)), { v: 0.5, w: 0.15 }); tone(1250, 1250, 0.045, 0.12, 'triangle'); },
  flash() { if (!play('flash')) noise(0.3, 0.8, 7000); tone(3400, 3300, 1.8, 0.1, 'sine'); },
  throw() { noise(0.35, 0.35, 1800, 1.5, 'bandpass'); tone(300, 700, 0.3, 0.06, 'sine'); },
  beep() { tone(700, 700, 0.09, 0.22, 'square'); }, go() { tone(1100, 1100, 0.35, 0.25, 'square'); },
  charge() { tone(200, 900, 0.8, 0.12, 'sawtooth'); },
  clank() { play('metal2', { v: 0.9, r: 1.3, w: 0.1 }); tone(2100, 1700, 0.12, 0.1, 'sine'); },
  dive() { if (!play('rocket', { v: 1, r: 1.25 })) tone(300, 1700, 1.4, 0.2, 'sawtooth'); [0, 0.25, 0.5, 0.75].forEach((t) => tone(1400, 1400, 0.08, 0.1, 'triangle', t)); },
  heart() { if (!play('heart', { v: 1, r: 0.9 })) { tone(62, 40, 0.16, 0.9, 'sine'); tone(110, 50, 0.07, 0.25, 'triangle'); tone(56, 36, 0.18, 0.7, 'sine', 0.2); } },
  low() { tone(980, 980, 0.04, 0.16, 'square'); },
  tap() { tone(520, 420, 0.03, 0.08, 'triangle'); },
};
export const buzz = (p) => { try { navigator.vibrate?.(p); } catch {} };
