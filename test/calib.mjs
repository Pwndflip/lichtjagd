// Schwenk mit bekannter Brennweite und Kameraverzögerung: findet die Abstimmung beides?
import * as THREE from 'three'; import { execFileSync } from 'child_process'; import { Tracker } from '../src/tracker.js'; import { calib } from '../src/calib.js'; import { Identifier } from '../src/ident.js';
const IW = 810, IH = 1080, img = execFileSync('ffmpeg', ['-v', 'error', '-i', '/tmp/img/bus.jpg', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1e8 }), W = 400, H = 225;
for (const [F, LAG, geh] of [[0.72, 80, 0], [0.9, 30, 0], [0.76, 110, 0.6]]) {
  Object.assign(calib, { f: 0.8, lag: 50, hist: [], data: [], n: 0, ok: false }); const yaw = (t) => 0.35 * Math.sin(t / 900) + 0.1 * Math.sin(t / 310), pit = (t) => 0.12 * Math.sin(t / 700), Q = (t) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pit(t), yaw(t), 0, 'YXZ'));
  const tr = new Tracker(), v = new THREE.Vector3(); let last = 0, s = 0;
  for (let t = 0; t < 6000; t += 33) {
    for (; s <= t; s += 16.7) calib.push(Q(s + (Math.random() - 0.5) * 2), s); const q = Q(t - LAG), g = new Uint8Array(W * H), px = (geh * t) / 1000 * 0.15;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { v.set((x - W / 2) / (F * W), -(y - H / 2) / (F * W), -1).applyQuaternion(q); const X = Math.max(0, Math.min(IW - 1, 405 + (v.x / -v.z + px) * 420)), Y = Math.max(0, Math.min(IH - 1, 540 - (v.y / -v.z) * 420)); g[y * W + x] = img[(Y | 0) * IW + (X | 0)]; }
    const M = tr.step(g, W, H, null); if (M?.n > 7 && last) calib.add(last, t, (M.a * W / 2 - M.b * H / 2 + M.c - W / 2) / W, (M.b * W / 2 + M.a * H / 2 + M.d - H / 2) / W); last = t;
  }
  console.log(Math.abs(calib.f - F) < 0.03 && Math.abs(calib.lag - LAG) < 16 ? 'OK  ' : 'FEHLER', 'echt', F, LAG + ' ms', 'gemessen', calib.f.toFixed(3), calib.lag.toFixed(0) + ' ms', geh ? '(beim Gehen)' : '');
}
// Zwei Spieler in fast gleicher Kleidung: der im Bild steht still
const h = (i) => Array.from({ length: 20 }, (_, k) => (k === i ? 0.9 : k === i + 1 ? 0.1 : 0)), sig = [h(3), h(12)], run = (pace, step) => { const id = new Identifier(); let r; for (let k = 0; k < 12; k++) r = id.who({ box: [0.4 + k * step, 0.2, 0.1, 0.5], sig, sure: true, pose: true, score: 0.8 }, [{ id: 'A', samples: [sig], pace: pace[0] }, { id: 'B', samples: [sig], pace: pace[1] }], 1000 + k * 150); return r; };
for (const [n, r, w] of [['ohne Sensor', run([null, null], 0), undefined], ['A läuft, Person steht', run([1, 0], 0), 'B'], ['A läuft, Person läuft', run([1, 0], 0.03), 'A']]) console.log((r.id ?? undefined) === w ? 'OK  ' : 'FEHLER', n, r.id || r.why);
process.exit(0);
