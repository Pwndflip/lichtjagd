// Einschusslöcher: gezeichnete Krater, die der Tracker an Wand und Möbeln festhält.
import * as THREE from 'three';
import { view } from './view.js';
import { Tracker } from './tracker.js';
const tr = new Tracker(), LONG = 400, F = 0.8 * LONG;
let cv, g2, small, sg, lastTime = -1, qPrev = new THREE.Quaternion(), art = [], bits = [];
const v = new THREE.Vector3(), qi = new THREE.Quaternion();

function crater(seed) { // Putz platzt ab, dunkles Loch, feine Risse
  const c = document.createElement('canvas'); c.width = c.height = 160; const g = c.getContext('2d'); let s = seed * 9301 + 49297; const R = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  g.translate(80, 80); const ring = (r, j, n = 26) => { const o = Array.from({ length: n }, () => r * (1 - j + R() * j * 2)); g.beginPath(); for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832, q = o[i % n]; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); };
  let gr = g.createRadialGradient(0, 0, 14, 0, 0, 66); gr.addColorStop(0, 'rgba(20,16,14,.55)'); gr.addColorStop(1, 'rgba(20,16,14,0)'); g.fillStyle = gr; g.fillRect(-80, -80, 160, 160);
  g.strokeStyle = 'rgba(15,12,10,.7)'; for (let i = 0; i < 5; i++) { let a = R() * 6.28, r = 28; g.lineWidth = 1.6; g.beginPath(); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); for (let k = 0; k < 3; k++) { r += 8 + R() * 9; a += (R() - 0.5) * 0.4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); }
  g.save(); g.translate(0, 1.5); ring(37, 0.16); g.fillStyle = 'rgba(250,244,236,.75)'; g.fill(); g.restore();
  ring(35, 0.15); gr = g.createLinearGradient(-20, -34, 18, 34); gr.addColorStop(0, '#6d655d'); gr.addColorStop(0.55, '#a59b90'); gr.addColorStop(1, '#d8cfc4'); g.fillStyle = gr; g.fill();
  for (let i = 0; i < 26; i++) { const a = R() * 6.28, r = 17 + R() * 15; g.fillStyle = R() < 0.5 ? 'rgba(50,43,38,.5)' : 'rgba(240,232,222,.55)'; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, 0.8 + R() * 2.2, 0, 7); g.fill(); }
  ring(19, 0.14, 18); gr = g.createRadialGradient(-2, -3, 2, 0, 0, 21); gr.addColorStop(0, '#050404'); gr.addColorStop(0.7, '#0d0a09'); gr.addColorStop(1, '#3a322c'); g.fillStyle = gr; g.fill(); return c;
}
export const holes = {
  get count() { return tr.holes.length; },
  tr,
  init(canvas) { cv = canvas; g2 = cv.getContext('2d'); small = document.createElement('canvas'); sg = small.getContext('2d', { willReadFrequently: true }); art = [1, 2, 3, 4, 5].map(crater); },
  turn() { tr.prev = null; for (const p of tr.pts) if (p.dir) p.off = true; else p.dead = true; tr.pts = tr.pts.filter((p) => !p.dead); }, // Bild wurde gedreht: Anker über die Richtung wiederfinden
  clear() { tr.reset(); bits = []; lastTime = -1; if (cv) g2.clearRect(0, 0, cv.width, cv.height); },
  size(w, h) { const d = Math.min(devicePixelRatio, 1.6); cv.width = w * d; cv.height = h * d; },
  _dir(p, q) { return new THREE.Vector3((p.x - tr.w / 2) / F, -(p.y - tr.h / 2) / F, -1).normalize().applyQuaternion(q); },
  _proj(dir, q) { v.copy(dir).applyQuaternion(qi.copy(q).invert()); return v.z > -0.05 ? null : [tr.w / 2 + (F * v.x) / -v.z, tr.h / 2 - (F * v.y) / -v.z]; },
  back: 0,
  grab(video, q, sensor) {
    const [vw, vh] = view.dims(video); if (!vw) return false; const k = LONG / Math.max(vw, vh), w = Math.round(vw * k), h = Math.round(vh * k);
    if (small.width !== w || small.height !== h) { small.width = w; small.height = h; tr.reset(); }
    view.draw(sg, video, w, h); const d = sg.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    let hint = null; if (sensor && tr.prev) { const o = this._proj(new THREE.Vector3(0, 0, -1).applyQuaternion(qPrev), q); if (o) hint = [o[0] - w / 2, o[1] - h / 2]; }
    tr.step(g, w, h, hint); qPrev.copy(q); lastTime = video.currentTime; const now = performance.now();
    for (const p of tr.pts) {
      if (!p.off && p.on) p.dir = sensor ? this._dir(p, q) : null;
      if (!p.on && !p.off && sensor && p.dir) { p.off = true; p.gone = now; }
      if (p.off) { const o = sensor && this._proj(p.dir, q); if (o && o[0] > 6 && o[1] > 6 && o[0] < w - 6 && o[1] < h - 6) { [p.x, p.y] = o; p.off = false; p.on = true; p.n = 0; p.seen = tr.refine(g, p, 14) ? now : 0; } }
      else if (p.on && p.tpl && now - p.seen > 300 && (p.n = (p.n || 0) + 1) % 5 === 0 && tr.refine(g, p, 14)) p.seen = now;
    }
    // Nichts wiedergefunden, obwohl die Stelle im Bild sein müsste (man ist gelaufen): zwei Anker pro Bild im weiten Umkreis suchen
    const lost = sensor ? tr.pts.filter((p) => !p.off && p.tpl && now - p.seen > 300 && p.x > 10 && p.y > 10 && p.x < w - 10 && p.y < h - 10) : [];
    for (let i = 0; i < Math.min(2, lost.length); i++) { const p = lost[this.back++ % lost.length], old = [p.x, p.y]; if (tr.refine(g, p, 34) && p.q > 0.9) p.seen = now; else [p.x, p.y] = old; }
    tr.place(now); const used = new Set(tr.holes.flatMap((p) => p.ref.map((o) => o.a))); tr.holes = tr.holes.filter((p) => !p.dead); tr.pts = tr.pts.filter((p) => used.has(p)); return true;
  },
  // px, py: Schusspunkt als Anteil der kurzen Bildseite ab Bildmitte
  shoot(video, q, sensor, pts, size, wait) {
    if (!video.videoWidth) return []; if (!tr.holes.length) tr.prev = null; this.grab(video, q, sensor); const m = Math.min(tr.w, tr.h);
    // Schüsse steil nach unten oder oben landen auf Boden oder Decke: dort liegt das Loch flach
    const tilt = sensor ? (x, y) => { const s = Math.abs(this._dir({ x, y }, q).y); return s > 0.5 ? s : 1; } : () => 1;
    const out = pts.map(([x, y]) => tr.stick(tr.w / 2 + x * m, tr.h / 2 + y * m, { flat: tilt(tr.w / 2 + x * m, tr.h / 2 + y * m), art: (Math.random() * art.length) | 0, turn: Math.random() * 6.28, size: size * (0.85 + Math.random() * 0.35), born: performance.now(), wait, a: 0 }));
    if (!wait) out.forEach((p) => this.show(p)); while (tr.holes.length > 60) tr.holes.shift(); return out;
  },
  show(p) { p.wait = false; for (let i = 0; i < 7; i++) bits.push({ p, x: 0, y: 0, vx: (Math.random() - 0.5) * 60, vy: -15 - Math.random() * 45, r: 0.5 + Math.random() * 0.9, t: 0.55 }); },
  drop(p) { p.dead = true; },
  frame(dt, video, q, sensor, zoom, W, H) {
    if (tr.holes.length && video.currentTime !== lastTime) this.grab(video, q, sensor);
    const d = cv.width / W; g2.setTransform(d, 0, 0, d, 0, 0); g2.clearRect(0, 0, W, H); if (!tr.holes.length || !video.videoWidth) return; const now = performance.now();
    const k = Math.max(W / tr.w, H / tr.h) * zoom, X = (p) => W / 2 + (p.x - tr.w / 2) * k, Y = (p) => H / 2 + (p.y - tr.h / 2) * k;
    // Kamerabild selbst mitzeichnen: so gehören Bild und Loch immer zum selben Augenblick und nichts schwimmt beim Schwenken
    const [vw, vh] = view.dims(video), z = Math.max(W / vw, H / vh) * zoom; g2.save(); g2.translate(W / 2 - (vw * z) / 2, H / 2 - (vh * z) / 2); view.draw(g2, video, vw * z, vh * z); g2.restore();
    for (const p of tr.holes) {
      const vis = !p.wait && !p.dead && now - p.seen < 250 && p.x > -20 && p.y > -20 && p.x < tr.w + 20 && p.y < tr.h + 20; p.a += ((vis ? 1 : 0) - p.a) * Math.min(1, dt * 18); if (p.a < 0.03) continue;
      const s = p.size * k * 11.3, x = X(p), y = Y(p); g2.save(); g2.translate(x, y); g2.globalAlpha = p.a; g2.save(); g2.transform(p.m[0], p.m[2], p.m[1], p.m[3], 0, 0); g2.scale(1, p.flat); g2.save(); g2.rotate(p.turn); g2.drawImage(art[p.art], -s / 2, -s / 2, s, s); g2.restore();
      const hot = 1 - (now - p.born) / 900; if (hot > 0) { const r = s * 0.42, gr = g2.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, `rgba(255,190,90,${hot})`); gr.addColorStop(0.45, `rgba(255,90,20,${hot * 0.75})`); gr.addColorStop(1, 'rgba(255,90,20,0)'); g2.fillStyle = gr; g2.beginPath(); g2.arc(0, 0, r, 0, 7); g2.fill(); } g2.restore();
      const puff = (now - p.born) / 420; if (puff < 1) { g2.globalAlpha = p.a * (1 - puff) * 0.45; g2.fillStyle = '#d9d0c6'; g2.beginPath(); g2.arc(0, -s * 0.2 * puff, s * (0.25 + puff * 0.6), 0, 7); g2.fill(); } g2.restore();
    }
    g2.fillStyle = '#6b625a'; bits = bits.filter((b) => (b.t -= dt) > 0 && !b.p.dead); for (const b of bits) { b.vy += 190 * dt; b.x += b.vx * dt; b.y += b.vy * dt; g2.globalAlpha = Math.min(1, b.t * 4) * b.p.a; g2.beginPath(); g2.arc(X(b.p) + b.x * k * 0.4, Y(b.p) + b.y * k * 0.4, b.r * k * 0.5 * b.p.s, 0, 7); g2.fill(); } g2.globalAlpha = 1;
  },
};
