// Bewegungsabgleich und Mitlernen
import { Identifier } from '../src/ident.js';
const ok = (n, v, x = '') => console.log(v ? 'OK  ' : 'FEHLER', n, x), h = (i, k = 0.1) => Array.from({ length: 20 }, (_, j) => (j === i ? 1 - k : j === i + 1 ? k : 0)), sig = [h(3), h(12)], near = [h(3, 0.45), h(12, 0.45)];
const run = (others, { step = 0, cam = 0, s = sig } = {}) => { const id = new Identifier(); let r; for (let k = 0; k < 12; k++) r = id.who({ box: [0.4 + k * (step + cam), 0.2, 0.1, 0.5], sig: s, sure: true, pose: true, score: 0.8 }, others, 1000 + k * 150, [k ? cam : 0, 0]); return r; };
const two = (a, b) => [{ id: 'A', samples: [sig], pace: a }, { id: 'B', samples: [sig], pace: b }];
ok('gleiche Kleidung ohne Sensor bleibt unklar', run(two(null, null)).why === 'similar');
ok('Person steht, A läuft: es ist B', run(two(1, 0)).id === 'B'); ok('Person läuft, A läuft: es ist A', run(two(1, 0), { step: 0.03 }).id === 'A');
ok('eigener Schwenk zählt nicht als Bewegung', run(two(1, 0), { cam: 0.05 }).id === 'B'); ok('beide laufen: unklar', run(two(1, 1), { step: 0.03 }).why === 'similar');
ok('klare Farbe schlägt Sensor', run([{ id: 'A', samples: [sig], pace: 1 }, { id: 'B', samples: [[h(8), h(15)]], pace: 0 }]).id === 'A');
const r = run([{ id: 'A', samples: [[h(3, 0.9), h(12, 0.9)]], extra: [sig] }]); ok('Mitlernen misst gegen den echten Scan', r.id === 'A' && r.base < 0.8, r.base?.toFixed(2));
