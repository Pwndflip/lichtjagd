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
  who(person, others, now = performance.now()) {
    this.tracks = this.tracks.filter((t) => now - t.at < 900);
    let tr = this.tracks.map((t) => [iou(t.box, person.box), t]).sort((a, b) => b[0] - a[0])[0];
    tr = tr && tr[0] > 0.3 ? tr[1] : null;
    if (!tr) this.tracks.push(tr = { sum: {}, w: 0 });
    tr.box = person.box; tr.at = now; tr.ev = (tr.ev || 0) * 0.65 + (person.sure ? 1 : person.pose && person.score > 0.4 ? 0.5 : 0); if (person.sure && (person.score > 0.7 || tr.ev >= 1.1)) tr.sure = now; // unklare Fälle müssen sich in mehreren Bildern bestätigen
    const known = others.filter((o) => o.samples?.length), open = others.filter((o) => !o.samples?.length);
    const scores = {}; let any = false;
    for (const o of known) { const s = best(person.sig, o.samples); if (s != null) { scores[o.id] = s; any = true; } }
    if (any) {
      tr.w = tr.w * 0.75 + 1;
      for (const o of known) tr.sum[o.id] = (tr.sum[o.id] || 0) * 0.75 + (scores[o.id] ?? 0);
    }
    if (!others.length) return { id: null, why: 'none' };
    // Echt ist nur, wer wie ein Mensch gebaut ist. Halb verdeckt zählt, wenn eben noch der ganze Mensch zu sehen war.
    const top = Math.max(0, ...Object.values(scores)), real = (person.sure && (person.score > 0.7 || top > 0.8)) || tr.ev >= 1.1 || (now - (tr.sure ?? -1e9) < 1500 && person.score > 0.45) || (person.score > 0.6 && top > 0.85);
    if (!real) return { id: null, why: 'object' };
    const rank = tr.w ? known.map((o) => [tr.sum[o.id] / tr.w, o.id]).sort((a, b) => b[0] - a[0]) : [];
    const [a, b] = rank;
    if (others.length === 1) {        // 1 gegen 1: nur klar fremde Personen ablehnen
      if (a && a[0] < 0.66) return { id: null, why: 'stranger', s: a[0] };
      return { id: others[0].id, s: a?.[0] ?? null };
    }
    if (open.length === 1 && (!a || a[0] < 0.78)) return { id: open[0].id, s: null };
    if (open.length > 1 && (!a || a[0] < 0.78)) return { id: null, why: 'unscanned' };
    if (!a || a[0] < 0.68) return { id: null, why: 'stranger', s: a?.[0] };
    if (b && a[0] - b[0] < 0.035) return { id: null, why: 'similar', s: a[0] };
    return { id: a[1], s: a[0], margin: b ? a[0] - b[0] : 1 };
  }
}
