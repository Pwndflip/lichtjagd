// Wer ist es? Vergleicht den Farb-Fingerabdruck mit den Scans aus der Lobby.
const bc = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.sqrt(a[i] * b[i]); return s; };
export function sim(a, b) {           // a, b = [oben, unten]
  let s = 0, w = 0;
  if (a[0] && b[0]) { s += 0.62 * bc(a[0], b[0]); w += 0.62; }
  if (a[1] && b[1]) { s += 0.38 * bc(a[1], b[1]); w += 0.38; }
  return w ? s / w : null;
}
export const best = (sig, samples) => {
  const v = samples.map((x) => sim(sig, x)).filter((x) => x != null).sort((a, b) => b - a);
  return v.length ? (v[0] + (v[1] ?? v[0])) / 2 : null;
};
const iou = (a, b) => {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0; const i = w * h; return i / (a[2] * a[3] + b[2] * b[3] - i);
};
export class Identifier {
  constructor() { this.tracks = []; }
  // others: [{id, samples}] alle Mitspieler außer mir (auch Team und Ausgeschiedene)
  // shift: so weit ist das Bild seit dem letzten Mal durch die eigene Drehung gewandert (Anteil des Bilds)
  who(person, others, now = performance.now(), shift = [0, 0]) {
    if (this.at !== now) { this.at = now; for (const t of this.tracks) t.box = [t.box[0] + shift[0], t.box[1] + shift[1], t.box[2], t.box[3]]; }
    this.tracks = this.tracks.filter((t) => now - t.at < 900);
    let tr = this.tracks.map((t) => [iou(t.box, person.box), t]).sort((a, b) => b[0] - a[0])[0];
    tr = tr && tr[0] > 0.3 ? tr[1] : null;
    if (!tr) this.tracks.push(tr = { sum: {}, w: 0 });
    // Tempo der Person im Bild, in Körperhöhen pro Sekunde, eigene Drehung herausgerechnet
    if (tr.box && now - tr.at > 15) { const [x, y, a, b] = person.box, [X, Y, C, D] = tr.box, v = (Math.hypot((x + a / 2 - X - C / 2) * 1.78, (b - D) * 0.8) / b / (now - tr.at)) * 1000, k = Math.min(1, (now - tr.at) / 700); tr.v = tr.v == null ? v : tr.v + (Math.min(4, v) - tr.v) * k; tr.since ??= now; }
    tr.box = person.box; tr.at = now; tr.ev = (tr.ev || 0) * 0.65 + (person.sure ? 1 : person.pose && person.score > 0.4 ? 0.5 : 0); if (person.sure && (person.score > 0.7 || tr.ev >= 1.1)) tr.sure = now; // unklare Fälle müssen sich in mehreren Bildern bestätigen
    const known = others.filter((o) => o.samples?.length), open = others.filter((o) => !o.samples?.length);
    const scores = {}; let any = false;
    for (const o of known) { const s = best(person.sig, o.extra?.length ? o.samples.concat(o.extra) : o.samples); if (s != null) { scores[o.id] = s; any = true; } }
    if (any) {
      tr.w = tr.w * 0.75 + 1;
      for (const o of known) tr.sum[o.id] = (tr.sum[o.id] || 0) * 0.75 + (scores[o.id] ?? 0);
    }
    if (!others.length) return { id: null, why: 'none' };
    // Echt ist nur, wer wie ein Mensch gebaut ist. Halb verdeckt zählt, wenn eben noch der ganze Mensch zu sehen war.
    const top = Math.max(0, ...Object.values(scores)), real = (person.sure && (person.score > 0.7 || top > 0.8)) || tr.ev >= 1.1 || (now - (tr.sure ?? -1e9) < 1500 && person.score > 0.45) || (person.score > 0.6 && top > 0.85);
    if (!real) return { id: null, why: 'object' };
    // Passt das zur Bewegung, die das Handy des Mitspielers meldet? Hilft nur bei unklaren Farben, eindeutige Treffer bleiben unberührt.
    const seen = tr.since && now - tr.since > 700 ? Math.max(0, Math.min(1, (tr.v - 0.12) / 0.4)) : null, fit = (o) => (seen == null || o.pace == null ? 0 : 0.5 - Math.abs(seen - o.pace));
    if (others.length === 1 && seen === 0 && others[0].pace > 0.8 && tr.w && known.length && tr.sum[known[0].id] / tr.w < 0.78) return { id: null, why: 'object' }; // steht still, während der Gegner läuft
    const rank = tr.w ? known.map((o) => [tr.sum[o.id] / tr.w + fit(o) * 0.05, o.id]).sort((a, b) => b[0] - a[0]) : [];
    const [a, b] = rank, info = (id) => { // steady: über mehrere Bilder bestätigt. base, lead: Ähnlichkeit und Vorsprung nur nach dem echten Scan
      const own = known.find((o) => o.id === id), base = own ? best(person.sig, own.samples) : null, next = Math.max(0, ...known.filter((o) => o.id !== id).map((o) => best(person.sig, o.samples) ?? 0));
      return { id, steady: tr.ev >= 1.1, base, lead: open.some((o) => o.id !== id) ? 0 : known.length > 1 ? base - next : 1 };
    };
    if (others.length === 1) {        // 1 gegen 1: nur klar fremde Personen ablehnen
      if (a && a[0] < 0.66) return { id: null, why: 'stranger', s: a[0] };
      return { ...info(others[0].id), s: a?.[0] ?? null };
    }
    if (open.length === 1 && (!a || a[0] < 0.78)) return { ...info(open[0].id), s: null };
    if (open.length > 1 && (!a || a[0] < 0.78)) return { id: null, why: 'unscanned' };
    if (!a || a[0] < 0.68) return { id: null, why: 'stranger', s: a?.[0] };
    if (b && a[0] - b[0] < 0.035) return { id: null, why: 'similar', s: a[0] };
    return { ...info(a[1]), s: a[0], margin: b ? a[0] - b[0] : 1 };
  }
}
