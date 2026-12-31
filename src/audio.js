// Alle Geräusche werden im Handy erzeugt, keine Dateien nötig.
let A, out, noiseBuf;
export function unlock() {
  if (!A) {
    A = new (window.AudioContext || window.webkitAudioContext)(); out = A.createDynamicsCompressor(); out.connect(A.destination);
    noiseBuf = A.createBuffer(1, A.sampleRate, A.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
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
  pistol() { noise(0.16, 0.7, 5200); tone(900, 110, 0.12, 0.28, 'sawtooth'); },
  smg() { noise(0.09, 0.5, 4200); tone(700, 160, 0.07, 0.2, 'sawtooth'); },
  shotgun() { noise(0.38, 1, 3000); tone(260, 40, 0.3, 0.5, 'sawtooth'); },
  sniper() { noise(0.55, 0.9, 6500); tone(1800, 60, 0.4, 0.35, 'sawtooth'); },
  empty() { tone(1500, 900, 0.03, 0.12); },
  reload() { noise(0.05, 0.4, 3500, 3, 'bandpass'); noise(0.06, 0.5, 2200, 3, 'bandpass', 0.35); },
  ready() { noise(0.05, 0.6, 2600, 4, 'bandpass'); tone(500, 760, 0.07, 0.1, 'triangle'); },
  hit() { tone(1250, 1250, 0.05, 0.22, 'triangle'); },
  head() { tone(1700, 1700, 0.05, 0.25, 'triangle'); tone(2300, 2300, 0.09, 0.22, 'triangle', 0.05); },
  kill() { [660, 880, 1320].forEach((f, i) => tone(f, f, 0.12, 0.25, 'triangle', i * 0.08)); },
  shot() { noise(0.22, 0.9, 2600); tone(150, 38, 0.25, 0.8, 'sine'); tone(190, 60, 0.18, 0.35, 'sawtooth'); },
  hurt() { tone(190, 60, 0.22, 0.5, 'sawtooth'); noise(0.15, 0.5, 900); },
  dead() { tone(420, 45, 0.9, 0.45, 'sawtooth'); },
  back() { [392, 523, 784].forEach((f, i) => tone(f, f, 0.14, 0.22, 'triangle', i * 0.09)); },
  boom() { noise(0.9, 1, 1600); tone(120, 28, 0.7, 0.7, 'sine'); },
  flash() { noise(0.3, 0.8, 7000); tone(3400, 3300, 1.8, 0.12, 'sine'); },
  throw() { noise(0.35, 0.35, 1800, 1.5, 'bandpass'); tone(300, 700, 0.3, 0.06, 'sine'); },
  beep() { tone(700, 700, 0.09, 0.22, 'square'); }, go() { tone(1100, 1100, 0.35, 0.25, 'square'); },
  charge() { tone(200, 900, 0.8, 0.12, 'sawtooth'); },
  clank() { tone(2100, 1500, 0.09, 0.22, 'triangle'); noise(0.05, 0.3, 5000, 4, 'bandpass'); },
  dive() { tone(300, 1700, 1.4, 0.2, 'sawtooth'); [0, 0.25, 0.5, 0.75].forEach((t) => tone(1400, 1400, 0.08, 0.16, 'square', t)); },
  heart() { tone(62, 40, 0.16, 0.9, 'sine'); tone(110, 50, 0.07, 0.25, 'triangle'); tone(56, 36, 0.18, 0.7, 'sine', 0.2); },
  low() { tone(980, 980, 0.04, 0.16, 'square'); },
  tap() { tone(520, 420, 0.03, 0.08, 'triangle'); },
};
export const buzz = (p) => { try { navigator.vibrate?.(p); } catch {} };
