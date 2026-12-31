// Kill-Cam: Jedes Handy behält die letzten 10 Sekunden des eigenen Spielbilds als kleine Bilder im Speicher.
// Wer jemanden ausschaltet, schickt sie nur an dieses eine Handy, direkt und verschlüsselt, nie über den Vermittler.
import { view } from './view.js';
export const LEN = 10000; const WIDTH = 560, HEAD = 12, PART = 15000;
let c, g, buf = [], busy = false, next = 0, gap = 100, slow = 0, epoch = 0;
export const recorder = {
  clear() { buf = []; epoch++; },
  get frames() { return buf; },
  // Direkt nach dem Zeichnen aufrufen, solange das 3D-Bild noch lesbar ist
  take(video, layers, zoom, W, H, aim, now = performance.now()) {
    if (busy || now < next || !video.videoWidth) return; next = now + gap; const w = WIDTH, h = Math.round((WIDTH * H) / W);
    if (!c) { c = document.createElement('canvas'); g = c.getContext('2d', { alpha: false }); } if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const [vw, vh] = view.dims(video), z = Math.max(w / vw, h / vh) * zoom; g.save(); g.translate(w / 2 - (vw * z) / 2, h / 2 - (vh * z) / 2); view.draw(g, video, vw * z, vh * z); g.restore();
    for (const l of layers) if (l) g.drawImage(l, 0, 0, w, h);
    g.strokeStyle = aim ? '#ff2020' : '#fff'; g.lineWidth = 2; g.beginPath(); for (const [x, y] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { g.moveTo(w / 2 + x * 6, h / 2 + y * 6); g.lineTo(w / 2 + x * 15, h / 2 + y * 15); } g.stroke();
    busy = true; const t0 = performance.now(), e = epoch; c.toBlob((b) => {
      busy = false; slow = slow * 0.9 + (performance.now() - t0) * 0.1; gap = slow > 60 ? 170 : 100; if (!b || e !== epoch) return;
      buf.push({ t: now, b }); while (buf.length && now - buf[0].t > LEN + 600) buf.shift();
    }, 'image/jpeg', 0.5);
  },
  // Sehenswerten Abschuss aufheben, bis die Runde vorbei ist
  keep(id, at = performance.now()) { const o = { id, at, f: buf.filter((x) => x.t > at - 6000) }, e = epoch; setTimeout(() => { if (e === epoch) o.f.push(...buf.filter((x) => x.t > at && x.t < at + 700 && !o.f.includes(x))); }, 750); return o; },
  // dc: Leitung oder eine Funktion, die die Teile selbst entgegennimmt
  async give(dc, o) { for (const f of o.f) if (!(await part(dc, o.id, f, o.at))) return false; return true; },
  // Clip bis kurz nach dem Treffer verschicken, ältestes Bild zuerst, ohne Treffermeldungen auszubremsen
  async send(dc, id, at = performance.now()) {
    if (dc?.readyState !== 'open') return false; let last = at - LEN;
    while (dc.readyState === 'open') {
      const f = buf.find((x) => x.t > last); if (!f) { if (performance.now() > at + 700) break; await new Promise((r) => setTimeout(r, 60)); continue; } if (f.t > at + 500) break; last = f.t;
      if (!(await part(dc, id, f, at))) return false;
    }
    return true;
  },
};
async function part(dc, id, f, at) {
  const d = new Uint8Array(await f.b.arrayBuffer()), n = Math.ceil(d.length / PART);
  for (let i = 0; i < n; i++) {
    while (dc?.bufferedAmount > 120000 && dc.readyState === 'open') await new Promise((r) => setTimeout(r, 8)); if (dc?.readyState !== 'open') return false;
    const p = d.subarray(i * PART, (i + 1) * PART), o = new Uint8Array(HEAD + p.length), v = new DataView(o.buffer); v.setUint32(0, id); v.setInt32(4, Math.round(f.t - at)); v.setUint16(8, i); v.setUint16(10, n); o.set(p, HEAD); dc.send(o);
  } return true;
}
export class Player {
  constructor(id, from, canvas, loop = false) { this.loop = loop; this.id = id; this.from = from; this.cv = canvas; this.g = canvas.getContext('2d'); this.f = []; this.part = null; this.start = 0; this.i = -1; this.shown = 0; }
  take(buf) {
    const v = new DataView(buf); if (buf.byteLength <= HEAD || v.getUint32(0) !== this.id) return; const t = v.getInt32(4), i = v.getUint16(8), n = v.getUint16(10); if (n > 40 || this.f.length > 200) return;
    if (i === 0) this.part = { t, d: [] }; if (this.part?.t !== t) return; this.part.d.push(buf.slice(HEAD)); if (this.part.d.length < n) return;
    const b = new Blob(this.part.d, { type: 'image/jpeg' }); this.part = null; const f = { t }; this.f.push(f); createImageBitmap(b).then((m) => { if (this.gone) m.close(); else f.m = m; }, () => {});
  }
  // left: Zeit bis zum Wiedereinstieg. Der Clip läuft so, dass der Treffer kurz davor zu sehen ist.
  frame(now, left) {
    if (!this.start && (this.f.length < 4 || !this.f[0].m)) return false; // gezeigte Bilder werden freigegeben, deshalb nur vor dem Start prüfen
    if (!this.start) { this.start = now; this.t0 = this.f[0].t; this.rate = Math.max(1, Math.min(1.6, (400 - this.t0) / Math.max(1500, left - 350))); }
    const t = this.t0 + (now - this.start) * this.rate; let i = this.i; while (i + 1 < this.f.length && this.f[i + 1].t <= t && this.f[i + 1].m) i++;
    if (i !== this.i && i >= 0) { if (!this.loop) for (let k = Math.max(0, this.i); k < i; k++) { this.f[k].m?.close(); this.f[k].m = null; } this.i = i; const m = this.f[i].m; if (m) { if (this.cv.width !== m.width || this.cv.height !== m.height) { this.cv.width = m.width; this.cv.height = m.height; } this.g.drawImage(m, 0, 0); this.shown++; } }
    if (this.loop && t > this.f[this.f.length - 1].t + 900) { this.start = 0; this.i = -1; }
    this.hit = t > -60 && t < 350; return this.i >= 0;
  }
  close() { this.gone = true; for (const f of this.f) f.m?.close(); this.f = []; }
}
