// Ein Einschussloch hängt nicht an einem Punkt, sondern an bis zu 12 Ecken und Kanten der Umgebung (Anker).
// Hält Punkte an Wänden und Möbeln fest: folgt der Bildbewegung von Kamerabild zu Kamerabild,
// jeder Punkt merkt sich zusätzlich das Muster um sich herum. Koordinaten in Bildpunkten (Breite 320).
const TN = 11, TS = 3, HALF = 5;
export class Tracker {
  constructor() { this.holes = []; this.pts = []; this.prev = null; this.w = this.h = 0; this.lost = 0; }
  reset() { this.pts = []; this.holes = []; this.prev = null; }
  static small(g, w, h) {
    const W = w >> 2, H = h >> 2, o = new Float32Array(W * H); let m = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let j = 0; j < 4; j++) { const r = (y * 4 + j) * w + x * 4; s += g[r] + g[r + 1] + g[r + 2] + g[r + 3]; } m += o[y * W + x] = s / 16; }
    m /= W * H; for (let i = 0; i < o.length; i++) o[i] -= m; return { d: o, W, H };
  }
  coarse(a, b, px, py) { // grobe Verschiebung a -> b
    const { W, H } = a, R = 11; let best = 1e18, bx = 0, by = 0, zero = 0; px = Math.round(px / 4); py = Math.round(py / 4);
    const cost = (dx, dy) => { let s = 0, n = 0; for (let y = Math.max(0, -dy); y < Math.min(H, H - dy); y += 2) for (let x = Math.max(0, -dx) + (y >> 1 & 1); x < Math.min(W, W - dx); x += 2) { const d = a.d[y * W + x] - b.d[(y + dy) * W + x + dx]; s += d * d; n++; } return n > (W * H) / 14 ? s / n : 1e18; };
    for (let dy = py - R; dy <= py + R; dy += 2) for (let dx = px - R; dx <= px + R; dx += 2) { const c = cost(dx, dy); if (c < best) { best = c; bx = dx; by = dy; } }
    const cx = bx, cy = by; for (let dy = cy - 1; dy <= cy + 1; dy++) for (let dx = cx - 1; dx <= cx + 1; dx++) { const c = cost(dx, dy); if (c < best) { best = c; bx = dx; by = dy; } }
    zero = cost(0, 0); return { x: bx * 4, y: by * 4, c: best, zero };
  }
  flow(a, b, x, y, gx, gy) { // ein Stück 17x17 genau verfolgen
    const { w, h } = this, r = 8, R = 5; if (x < r || y < r || x >= w - r || y >= h - r) return null;
    let m = 0, v = 0; for (let j = -r; j <= r; j += 2) for (let i = -r; i <= r; i += 2) { const p = a[(y + j) * w + x + i]; m += p; v += p * p; } m /= 81; v = v / 81 - m * m; if (v < 30) return null;
    const N = 2 * R + 1, C = new Float32Array(N * N).fill(1e9); let best = 1e9, bi = -1;
    for (let q = 0; q < N * N; q++) {
      const X = x + gx + (q % N) - R, Y = y + gy + ((q / N) | 0) - R; if (X < r || Y < r || X >= w - r || Y >= h - r) continue;
      let s = 0, k = 0; for (let j = -r; j <= r; j += 2) for (let i = -r; i <= r; i += 2) { const d = a[(y + j) * w + x + i] - b[(Y + j) * w + X + i]; s += d * d; k += d; }
      s = s / 81 - (k / 81) ** 2; C[q] = s; if (s < best) { best = s; bi = q; }
    }
    if (bi < 0 || best > v * 0.45) return null; const ix = bi % N, iy = (bi / N) | 0; if (!ix || !iy || ix === N - 1 || iy === N - 1) return null;
    const sub = (l, c, r) => { const d = l + r - 2 * c; return d > 1e-6 && l < 1e8 && r < 1e8 ? Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / d)) : 0; };
    return [x, y, x + gx + ix - R + sub(C[bi - 1], best, C[bi + 1]), y + gy + iy - R + sub(C[bi - N], best, C[bi + N])];
  }
  fit(v) { // Drehung, Größe, Verschiebung: x' = a x - b y + c, y' = b x + a y + d
    let use = v, M = null;
    for (let it = 0; it < 4 && use.length >= 4; it++) {
      let mx = 0, my = 0, nx = 0, ny = 0; for (const [x, y, X, Y] of use) { mx += x; my += y; nx += X; ny += Y; } const n = use.length; mx /= n; my /= n; nx /= n; ny /= n;
      let p = 0, q = 0, z = 0; for (const [x, y, X, Y] of use) { const u = x - mx, t = y - my, U = X - nx, V = Y - ny; p += u * U + t * V; q += u * V - t * U; z += u * u + t * t; }
      const a = z ? p / z : 1, b = z ? q / z : 0; M = { a, b, c: nx - a * mx + b * my, d: ny - b * mx - a * my, n };
      const e = v.map((o) => Math.hypot(M.a * o[0] - M.b * o[1] + M.c - o[2], M.b * o[0] + M.a * o[1] + M.d - o[3])), md = [...e].sort((x, y) => x - y)[v.length >> 1]; use = v.filter((_, i) => e[i] <= Math.max(0.7, md * 1.6));
    }
    if (!M || use.length < 4 || M.a < 0.7 || M.a > 1.4 || Math.abs(M.b) > 0.4) return null; M.use = use; return M;
  }
  sample(g, x, y, s, r, out) {
    const { w, h } = this, c = Math.cos(r) * s * TS, n = Math.sin(r) * s * TS; let m = 0;
    for (let j = 0, k = 0; j < TN; j++) for (let i = 0; i < TN; i++, k++) {
      const u = i - HALF, v = j - HALF, X = x + u * c - v * n, Y = y + u * n + v * c; if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) return 0;
      const ix = X | 0, iy = Y | 0, fx = X - ix, fy = Y - iy, o = iy * w + ix; m += out[k] = (g[o] * (1 - fx) + g[o + 1] * fx) * (1 - fy) + (g[o + w] * (1 - fx) + g[o + w + 1] * fx) * fy;
    }
    m /= TN * TN; let e = 0; for (let k = 0; k < out.length; k++) { out[k] -= m; e += out[k] * out[k]; } return Math.sqrt(e) || 1e-6;
  }
  add(x, y, data = {}) {
    const p = { x, y, s: 1, r: 0, on: true, seen: performance.now(), ...data }, t = new Float32Array(TN * TN), e = this.prev ? this.sample(this.prev, x, y, 1, 0, t) : 0;
    p.tpl = e > 32 ? t : null; p.e = e; p.ts = 1; p.tr = 0; this.pts.push(p); return p;
  }
  // Auffällige Stellen (Ecken) rund um den Einschlag suchen, gut verteilt
  corners(x, y, rad, max, have, least = 900) {
    const g = this.prev, { w, h } = this, c = [], st = rad > 90 ? 6 : 4; if (!g) return [];
    for (let Y = Math.max(20, Math.round(y - rad)); Y < Math.min(h - 20, y + rad); Y += st) for (let X = Math.max(20, Math.round(x - rad)); X < Math.min(w - 20, x + rad); X += st) {
      let a = 0, b = 0, d = 0; for (let j = -4; j <= 4; j += 2) for (let i = -4; i <= 4; i += 2) { const o = (Y + j) * w + X + i, u = g[o + 1] - g[o - 1], v = g[o + w] - g[o - w]; a += u * u; b += u * v; d += v * v; }
      const e = (a + d) / 2 - Math.sqrt(((a - d) / 2) ** 2 + b * b); if (e > least) c.push([Math.sqrt(e) / (1 + Math.hypot(X - x, Y - y) / 45), X, Y]);
    }
    c.sort((p, q) => q[0] - p[0]); const out = [];
    for (const [, X, Y] of c) { if (out.length >= max) break; if (out.concat(have).every((o) => Math.hypot(o.x - X, o.y - Y) > 13)) out.push({ x: X, y: Y }); }
    return out;
  }
  // Loch an die Umgebung hängen
  stick(x, y, data = {}) {
    const p = { x, y, s: 1, r: 0, on: true, m: [1, 0, 0, 1], seen: performance.now(), ...data };
    const good = () => this.pts.filter((a) => a.tpl && a.on && !a.off && performance.now() - a.seen < 200).map((a) => [Math.hypot(a.x - x, a.y - y), a]).sort((a, b) => a[0] - b[0]);
    if (this.prev) for (const [rad, need, least] of [[75, 9, 900], [170, 5, 900], [60, 4, 260], [250, 4, 260]]) { // zuletzt auch schwache Muster, zum Beispiel Raufaser
      const near = good().filter(([d]) => d < rad); if (near.length >= need) continue;
      for (const c of this.corners(x, y, rad, need - near.length + 2, this.pts.filter((a) => a.on && !a.off), least)) { const a = this.add(c.x, c.y); if (!a.tpl) this.pts.pop(); }
    }
    p.ref = good().slice(0, 12).map(([d, a]) => { a.used = performance.now(); return { a, x: a.x, y: a.y, s: a.s, r: a.r, w: Math.exp(-((d / 60) ** 2)) + 0.03 }; });
    p.x0 = x; p.y0 = y; this.holes.push(p); return p;
  }
  // Lage aller Löcher aus ihren Ankern neu berechnen. Ohne sichere Anker wird ein Loch ausgeblendet statt mitzuschweben.
  place(now) {
    for (const p of this.holes) {
      const all = p.ref.filter((o) => o.a.on && !o.a.off && now - o.a.seen < 200); let v = all, M = null;
      for (let it = 0; it < 3 && v.length; it++) {
        M = this.solve(v, p); if (v.length < 4) break; const e = v.map((o) => Math.hypot(M[0] * (o.x - p.x0) + M[1] * (o.y - p.y0) + M[4] - o.a.x, M[2] * (o.x - p.x0) + M[3] * (o.y - p.y0) + M[5] - o.a.y));
        const md = [...e].sort((a, b) => a - b)[e.length >> 1], keep = v.filter((_, i) => e[i] <= Math.max(1.6, md * 2.2)); if (keep.length === v.length || keep.length < 3) break; v = keep;
      }
      if (all.length >= 4) for (const o of all) { o.bad = v.includes(o) ? 0 : (o.bad || 0) + 1; } // Anker auf anderen Gegenständen fliegen raus
      if (M && (v.length < all.length * 0.45 || Math.hypot(M[4] - p.x, M[5] - p.y) > 45 && now - p.seen < 200)) M = null;
      // Gegenprobe: jeder Anker einmal weggelassen. Springt das Loch dabei, ist die Lage unsicher und es wird lieber ausgeblendet.
      if (M && v.length >= 3) { let far = 0; for (let i = 0; i < v.length; i++) { const q = this.solve(v.filter((_, k) => k !== i), p, v.length < 6); far = Math.max(far, Math.hypot(q[4] - M[4], q[5] - M[5])); } p.far = (p.far || 0) * 0.7 + far * 0.3; if (p.far > 3.5) M = null; }
      if (p.ref.some((o) => o.bad > 6)) p.ref = p.ref.filter((o) => !(o.bad > 6));
      if (M && v.length >= 3 && v.length < 6 && now - (p.fill || 0) > 120) { p.fill = now; this.more(p, M); }
      if (M && (v.length > 1 || p.ref.length < 3)) { p.m = M; p.x = M[4]; p.y = M[5]; p.seen = now; p.s = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) || 1; }
      else if (this.M && now - p.seen < 400) { const m = this.M, x = p.x, y = p.y; p.x = m.a * x - m.b * y + m.c; p.y = m.b * x + m.a * y + m.d; if (!p.ref.length) p.seen = Math.max(p.seen, m.n > 5 ? now : p.seen); }
      p.n = v.length;
      // Steht das Loch sicher, verlorene Anker an der berechneten Stelle wiederfinden. So bleibt es auch nach langem Wegschauen fest.
      if (p.seen === now && v.length >= 3) { const d = Math.sqrt(Math.abs(p.m[0] * p.m[3] - p.m[1] * p.m[2])) || 1, r = Math.atan2(p.m[2], p.m[0]); let k = 0;
        for (let q = 0; q < p.ref.length && k < 3; q++) { const o = p.ref[p.turnRef = ((p.turnRef || 0) + 1) % p.ref.length], a = o.a; if (v.includes(o) || (a.on && !a.off && now - a.seen < 200) || a.try === now) continue; a.try = now; k++;
          const X = o.x - p.x0, Y = o.y - p.y0, x = p.m[0] * X + p.m[1] * Y + p.x, y = p.m[2] * X + p.m[3] * Y + p.y; if (x < 14 || y < 14 || x > this.w - 14 || y > this.h - 14) continue;
          const old = [a.x, a.y, a.s, a.r]; a.x = x; a.y = y; a.s = o.s * d; a.r = o.r + r; if (this.refine(this.prev, a, 6)) { a.on = true; a.off = false; a.seen = now; } else [a.x, a.y, a.s, a.r] = old; } }
    }
  }
  // Zu wenige Anker im Bild: neue dazunehmen und auf den Augenblick des Einschlags zurückrechnen
  more(p, M) {
    const [x, y] = [M[4], M[5]], d = M[0] * M[3] - M[1] * M[2]; if (Math.abs(d) < 0.05 || !this.prev) return; const now = performance.now();
    const free = this.pts.filter((a) => a.tpl && a.on && !a.off && now - a.seen < 100 && Math.hypot(a.x - x, a.y - y) < 90 && !p.ref.some((o) => o.a === a)).slice(0, 4);
    for (const c of this.pts.length < 60 ? this.corners(x, y, 80, 4 - free.length, this.pts.filter((a) => a.on && !a.off)) : []) { const a = this.add(c.x, c.y); if (a.tpl) free.push(a); else this.pts.pop(); }
    const s = Math.sqrt(Math.abs(d)), r = Math.atan2(M[2], M[0]);
    for (const a of free) { const u = a.x - x, w = a.y - y; p.ref.push({ a, x: p.x0 + (M[3] * u - M[1] * w) / d, y: p.y0 + (-M[2] * u + M[0] * w) / d, s: a.s / s, r: a.r - r, w: Math.exp(-(((u * u + w * w) / 3600) / (s * s))) * 0.6 + 0.03 }); }
    if (p.ref.length > 24) p.ref = p.ref.filter((o) => o.a.on && !o.a.off).concat(p.ref.filter((o) => !o.a.on || o.a.off).slice(-10));
  }
  // Beste Abbildung alt -> neu um das Loch: 1 Anker Verschiebung, 2 bis 4 Drehung und Größe, ab 5 auch Schräge
  solve(v, p, stiff) {
    let W = 0, mx = 0, my = 0, nx = 0, ny = 0; for (const o of v) { W += o.w; mx += o.w * o.x; my += o.w * o.y; nx += o.w * o.a.x; ny += o.w * o.a.y; } mx /= W; my /= W; nx /= W; ny /= W;
    let a = 1, b = 0, xx = 0, xy = 0, yy = 0, ux = 0, uy = 0, vx = 0, vy = 0;
    for (const o of v) { const X = o.x - mx, Y = o.y - my, U = o.a.x - nx, V = o.a.y - ny, w = o.w / W; xx += w * X * X; xy += w * X * Y; yy += w * Y * Y; ux += w * U * X; uy += w * U * Y; vx += w * V * X; vy += w * V * Y; }
    if (v.length > 1 && xx + yy > 40) { a = (ux + vy) / (xx + yy); b = (vx - uy) / (xx + yy); } else { const o = v[0]; a = (o.a.s / o.s) * Math.cos(o.a.r - o.r); b = (o.a.s / o.s) * Math.sin(o.a.r - o.r); }
    let m = [a, -b, b, a]; const L = 300, det = (xx + L) * (yy + L) - xy * xy; // Schräge nur so weit, wie die Anker sie belegen
    if (!stiff && v.length >= 5 && xx * yy - xy * xy > 2e4) {
      const p1 = ux - (m[0] * xx + m[1] * xy), p2 = uy - (m[0] * xy + m[1] * yy), q1 = vx - (m[2] * xx + m[3] * xy), q2 = vy - (m[2] * xy + m[3] * yy);
      m = [m[0] + (p1 * (yy + L) - p2 * xy) / det, m[1] + (p2 * (xx + L) - p1 * xy) / det, m[2] + (q1 * (yy + L) - q2 * xy) / det, m[3] + (q2 * (xx + L) - q1 * xy) / det];
    }
    const X = p.x0 - mx, Y = p.y0 - my; return [...m, nx + m[0] * X + m[1] * Y, ny + m[2] * X + m[3] * Y];
  }
  refine(g, p, R) {
    if (!p.tpl) return false; const o = this._o ||= new Float32Array(TN * TN); let best = 0, bx = 0, by = 0, bs = 1;
    const score = (dx, dy, k) => { const e = this.sample(g, p.x + dx, p.y + dy, (p.s * k) / p.ts, p.r - p.tr, o); if (e < 12) return 0; let s = 0; for (let i = 0; i < o.length; i++) s += o[i] * p.tpl[i]; return s / (e * p.e); };
    const st = R > 5 ? 2 : 1; for (let y = -R; y <= R; y += st) for (let x = -R; x <= R; x += st) { const c = score(x, y, 1); if (c > best) { best = c; bx = x; by = y; } }
    if (best < 0.5) return false;
    for (const k of [0.95, 1.05]) { const c = score(bx, by, k); if (c > best + 0.004) { best = c; bs = k; } }
    for (const d of [0.5, 0.25]) for (const [x, y] of [[d, 0], [-d, 0], [0, d], [0, -d]]) { const c = score(bx + x, by + y, bs); if (c > best) { best = c; bx += x; by += y; } }
    p.q = best; if (best < (R > 5 ? 0.86 : 0.83)) return false;
    p.x += bx; p.y += by; p.s *= 1 + (bs - 1) * 0.5;
    const k = p.s / p.ts; if (best > 0.8 && (k > 1.35 || k < 0.72)) { const e = this.sample(g, p.x, p.y, 1, 0, o); if (e > 45) { p.tpl = Float32Array.from(o); p.e = e; p.ts = p.s; p.tr = p.r; } } // Muster bei neuem Abstand erneuern
    return true;
  }
  // g: Graubild. hint: vom Sensor erwartete Verschiebung [dx, dy]
  step(g, w, h, hint) {
    const sm = Tracker.small(g, w, h); let M = null;
    if (this.prev && this.w === w && this.h === h) {
      const c = this.coarse(this.psm, sm, hint?.[0] || 0, hint?.[1] || 0), v = [];
      for (let j = 0; j < 6; j++) for (let i = 0; i < 9; i++) { const f = this.flow(this.prev, g, Math.round((w * (i + 0.5)) / 9), Math.round((h * (j + 0.5)) / 6), c.x, c.y); if (f) v.push(f); }
      M = this.fit(v) || (c.c < 400 && (c.c < c.zero * 0.8 || c.zero < 30) ? { a: 1, b: 0, c: c.x, d: c.y, n: 0 } : null);
      this.lost = M ? 0 : this.lost + 1; if (!M && hint) M = { a: 1, b: 0, c: hint[0], d: hint[1], n: 0 }; M ||= { a: 1, b: 0, c: 0, d: 0, n: 0 };
      const S = Math.hypot(M.a, M.b), A = Math.atan2(M.b, M.a);
      for (const p of this.pts) {
        if (p.off) continue; const x = p.x, y = p.y; let nx = M.a * x - M.b * y + M.c, ny = M.b * x + M.a * y + M.d;
        if (M.use) { let sx = 0, sy = 0, sw = 0.25; for (const f of M.use) { const q = Math.exp(-((f[0] - x) ** 2 + (f[1] - y) ** 2) / 1800); sx += q * (f[2] - M.a * f[0] + M.b * f[1] - M.c); sy += q * (f[3] - M.b * f[0] - M.a * f[1] - M.d); sw += q; } nx += sx / sw; ny += sy / sw; } // Umgebung zählt mehr als das ganze Bild
        p.x = nx; p.y = ny; p.s *= S; p.r += A; p.on = nx > -8 && ny > -8 && nx < w + 8 && ny < h + 8;
        if (p.on && this.refine(g, p, 3)) p.seen = performance.now();
      }
    }
    this.prev = g; this.psm = sm; this.w = w; this.h = h; this.M = M; return M;
  }
}
