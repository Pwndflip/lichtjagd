// Bilderkennung: findet Personen, prüft pixelgenau ob ein Schuss sie trifft,
// und beschreibt ihre Kleidung als Farb-Fingerabdruck. Läuft im Worker.
import { GRID, CODE } from './zone.js';
import { FilesetResolver, ObjectDetector, PoseLandmarker } from '@mediapipe/tasks-vision';

const DET = 320, POSE = 256;
let turn = 0, det, pose, detCtx, poseCtx;
const canvas = (n) => {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(n, n) : Object.assign(document.createElement('canvas'), { width: n, height: n });
  return c.getContext('2d', { willReadFrequently: true });
};

export async function load({ base, delegate = 'CPU' }) {
  const files = await FilesetResolver.forVisionTasks(base + 'wasm');
  det = await ObjectDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: base + 'models/person.tflite', delegate },
    runningMode: 'IMAGE', scoreThreshold: 0.35, maxResults: 6, categoryAllowlist: ['person'],
  });
  pose = await PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: base + 'models/pose.task', delegate },
    runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true,
    minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4,
  });
  detCtx = canvas(DET); poseCtx = canvas(POSE);
  // Probelauf mit einem Foto (NASA, gemeinfrei): manche iPhones rechnen ohne Fehlermeldung falsch
  const img = await createImageBitmap(await (await fetch(base + 'models/probe.jpg')).blob());
  const p = analyze({ img, w: 320, h: 320, focal: 256 }).persons[0];
  if (!p) throw new Error('Probe: keine Person'); if (!p.pose || !p.zones[0]) throw new Error('Probe: kein Körper');
}

// Personen in einem Ausschnitt um die Bildmitte (Seitenlänge s, darf über den Rand gehen)
function detect(img, w, h, s) {
  const x = (w - s) / 2, y = (h - s) / 2, k = s / DET;
  detCtx.fillStyle = '#777'; detCtx.fillRect(0, 0, DET, DET);
  detCtx.drawImage(img, 0, 0, w, h, -x / k, -y / k, w / k, h / k);
  return det.detect(detCtx.canvas).detections.map(({ boundingBox: b, categories }) => {
    const l = Math.max(0, x + b.originX * k), t = Math.max(0, y + b.originY * k);
    return { x: l, y: t, w: Math.min(w, x + (b.originX + b.width) * k) - l, h: Math.min(h, y + (b.originY + b.height) * k) - t, score: categories[0].score };
  }).filter((b) => b.w > 4 && b.h > 4);
}
const inside = (b, x, y, m = 0) => x > b.x - b.w * m && x < b.x + b.w * (1 + m) && y > b.y - b.h * m && y < b.y + b.h * (1 + m);

const seg = (px, py, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - a.x - t * dx, py - a.y - t * dy);
};
const LIMBS = [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];

const BINS = 20;
function addPixel(h, r, g, b, gain) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const v = Math.min(1, (max / 255) * gain), sat = max ? d / max : 0;
  const c = Math.max(0, Math.min(1, (sat - 0.18) / 0.22)) * Math.max(0, Math.min(1, (max - 22) / 30));
  if (c > 0) {
    let hue = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hue = (hue / 6) * 16; const i = Math.floor(hue), f = hue - i;
    h[i % 16] += c * (1 - f); h[(i + 1) % 16] += c * f;
  }
  const p = v * 3, j = Math.min(2, Math.floor(p)), q = p - j;
  h[16 + j] += (1 - c) * (1 - q); h[17 + j] += (1 - c) * q;
}
function finish(h, n) {
  if (n < 25) return null;
  let s = 0; for (const x of h) s += x;
  return h.map((x) => Math.round((x / s) * 1000) / 1000);
}
// Kleidung oben / unten aus dem 256er Ausschnitt lesen
function outfit(px, isBody, regions) {
  let sum = 0, cnt = 0;
  for (let i = 0; i < px.length; i += 68) {
    if (px[i] === 119 && px[i + 1] === 119 && px[i + 2] === 119) continue; sum += Math.max(px[i], px[i + 1], px[i + 2]); cnt++; }
  const gain = Math.max(0.7, Math.min(1.8, 125 / (sum / cnt + 1)));
  return regions.map((test) => {
    if (!test) return null;
    const h = new Array(BINS).fill(0); let n = 0;
    for (let y = 1; y < POSE; y += 2) for (let x = 1; x < POSE; x += 2) {
      if (!isBody(x, y) || !test(x, y)) continue;
      const i = (y * POSE + x) * 4; addPixel(h, px[i], px[i + 1], px[i + 2], gain); n++;
    }
    return finish(h, n);
  });
}

// Jacken an der Garderobe, Stühle und Vorhänge aussortieren: Nur was wie ein ganzer Mensch gebaut ist, zählt
function human(q, box, shW) {
  if (q.sh < 0.9 || q.face < 0.75 || q.body < 0.33 || q.body > 0.62 || q.cover < 0.14 || q.cover > 1.25) return false;
  if (box.score >= 0.6) return true;
  return box.score >= 0.42 && shW > 0.13 && q.hip > 0.15 && q.arm > 0.4 && (q.hip > 0.6 || q.arm > 0.6);
}
function inspect(img, iw, ih, box, points, focal) {
  const s = Math.max(box.w, box.h) * 1.25, ox = box.x + box.w / 2 - s / 2, oy = box.y + box.h / 2 - s / 2, k = POSE / s;
  poseCtx.fillStyle = '#777'; poseCtx.fillRect(0, 0, POSE, POSE);
  // Nur diese Person zeigen: alles neben der Box grau, sonst erwischt die Pose den Nachbarn
  const mx = box.w * 0.06, my = box.h * 0.04;
  poseCtx.save(); poseCtx.beginPath();
  poseCtx.rect((box.x - mx - ox) * k, (box.y - my - oy) * k, (box.w + 2 * mx) * k, (box.h + 2 * my) * k); poseCtx.clip();
  poseCtx.drawImage(img, 0, 0, iw, ih, -ox * k, -oy * k, iw * k, ih * k); poseCtx.restore();
  const px = poseCtx.getImageData(0, 0, POSE, POSE).data;
  const r = pose.detect(poseCtx.canvas);
  const local = points.map(([x, y]) => [(x - ox) * k, (y - oy) * k]);
  const bx = (box.x - ox) * k, by = (box.y - oy) * k, bw = box.w * k, bh = box.h * k;
  let out;
  const lm = r.landmarks[0], sx = (POSE / GRID);
  const own = lm && inside({ x: bx, y: by, w: bw, h: bh }, ((lm[11].x + lm[12].x) / 2) * POSE, ((lm[11].y + lm[12].y) / 2) * POSE);
  if (own && r.segmentationMasks?.length) {
    const m = r.segmentationMasks[0], mask = m.getAsFloat32Array(), mw = m.width, mh = m.height;
    const at = (x, y) => { const ix = Math.floor((x / POSE) * mw), iy = Math.floor((y / POSE) * mh); return ix < 0 || iy < 0 || ix >= mw || iy >= mh ? 0 : mask[iy * mw + ix]; };
    const L = r.landmarks[0].map((p) => ({ x: p.x * POSE, y: p.y * POSE, v: p.visibility ?? 1 }));
    const W = r.worldLandmarks[0];
    const mid = (a, b) => ({ x: (L[a].x + L[b].x) / 2, y: (L[a].y + L[b].y) / 2 });
    const sh = mid(11, 12), hip = mid(23, 24), len = Math.hypot(sh.x - hip.x, sh.y - hip.y) || 1;
    const face = mid(7, 8), headR = Math.max(len * 0.24, Math.hypot(L[7].x - L[8].x, L[7].y - L[8].y) * 0.65);
    const head = { x: face.x, y: face.y - headR * 0.15 };
    const zone = (x, y) => {
      if (at(x, y) < 0.5) return null;
      if (Math.hypot(x - head.x, y - head.y) < headR * 1.15 && y < sh.y) return 'head';
      const spine = seg(x, y, sh, hip);
      let limb = 1e9; for (const [a, b] of LIMBS) if (L[a].v > 0.4 && L[b].v > 0.4) limb = Math.min(limb, seg(x, y, L[a], L[b]));
      const half = Math.max(len * 0.22, Math.hypot(L[11].x - L[12].x, L[11].y - L[12].y) * 0.42);
      return spine < half ? 'body' : limb < spine ? 'limb' : 'body';
    };
    const wl = Math.hypot((W[11].x + W[12].x - W[23].x - W[24].x) / 2, (W[11].y + W[12].y - W[23].y - W[24].y) / 2) || 0.5;
    const half = Math.max(len * 0.18, Math.hypot(L[11].x - L[12].x, L[11].y - L[12].y) * 0.4);
    const upperSeen = L[11].v + L[12].v > 0.8;
    const legsSeen = L[25].v + L[26].v > 1 && L[25].y < POSE * 1.02;
    const top = upperSeen ? (x, y) => y > Math.min(L[11].y, L[12].y) && seg(x, y, sh, hip) < half : null;
    const low = legsSeen ? (x, y) => Math.min(seg(x, y, L[23], L[25]), seg(x, y, L[24], L[26])) < len * 0.15 : null;
    // Trefferkarte: damit lassen sich Schüsse ohne neue Rechnung prüfen
    const grid = new Uint8Array(GRID * GRID); let fill = 0, inBox = 0;
    for (let j = 0, i = 0; j < GRID; j++) for (let l = 0; l < GRID; l++, i++) { const x = (l + 0.5) * sx, y = (j + 0.5) * sx, z = zone(x, y); if (z) { grid[i] = CODE.indexOf(z); fill++; } if (x > bx && x < bx + bw && y > by && y < by + bh) inBox++; }
    // Wie sicher ist das ein Mensch? Schultern, Hüfte und Gesicht erkennbar, Fläche passt zur Box, Körperbau stimmt
    const v = (...a) => a.reduce((s, q) => s + L[q].v, 0) / a.length, shW = Math.hypot(W[11].x - W[12].x, W[11].y - W[12].y, W[11].z - W[12].z);
    const q = { sh: v(11, 12), hip: v(23, 24), face: v(0, 7, 8), knee: v(25, 26), arm: v(13, 14), cover: fill / Math.max(1, inBox), shW, body: Math.hypot((W[11].x + W[12].x - W[23].x - W[24].x) / 2, (W[11].y + W[12].y - W[23].y - W[24].y) / 2, (W[11].z + W[12].z - W[23].z - W[24].z) / 2) };
    out = { grid, area: [ox / iw, oy / ih, s / iw, s / ih], q, zones: local.map(([x, y]) => zone(x, y)), sig: outfit(px, (x, y) => at(x, y) > 0.6, [top, low]), dist: (focal * wl) / (len / k), pose: true, sure: human(q, box, shW), up: hip.y - sh.y > Math.abs(hip.x - sh.x) };
    r.segmentationMasks.forEach((q) => q.close());
  } else {
    // Nur ein Stück der Person sichtbar (hinter Sofa, Ecke): innerer Teil der Box zählt
    const inner = (x, y, m) => x > bx + bw * m && x < bx + bw * (1 - m) && y > by + bh * m * 0.5 && y < by + bh * (1 - m * 0.5);
    r.segmentationMasks?.forEach((q) => q.close());
    out = {
      zones: local.map(([x, y]) => (inner(x, y, 0.18) ? 'body' : null)),
      sig: outfit(px, () => true, [(x, y) => inner(x, y, 0.25), null]), dist: (focal * 1.6) / box.h, pose: false, sure: false, up: box.h > box.w,
    };
  }
  return out;
}

const iou = (a, b) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? (w * h) / Math.min(a.w * a.h, b.w * b.h) : 0; };
// img: ganzes Kamerabild. points: Schusspunkte als Abstand zur Bildmitte. full: ganzes Bild absuchen (Scan, Granate)
// track: Personen aus dem Bild davor [x, y, w, h] in Bildpunkten, spart die Suche und halbiert die Wartezeit
export function analyze({ img, w, h, focal, points = [], all = false, full = false, track = null, zoom = 1, deep = false }) {
  const t = performance.now(), cx = w / 2, cy = h / 2, sq = Math.min(w, h), max = Math.max(w, h), pad = sq * 0.08;
  points = [[cx, cy], ...points.map(([x, y]) => [cx + x, cy + y])];
  const near = (b) => points.some(([x, y]) => inside(b, x, y, 0.06) || (x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad));
  const look = (boxes) => {
    const pick = (all ? boxes : boxes.filter(near)).sort((a, b) => b.score - a.score).slice(0, all ? 4 : 2);
    return pick.map((box) => ({ box: [box.x / w, box.y / h, box.w / w, box.h / h], score: box.score, ...inspect(img, w, h, box, points, focal) }));
  };
  let persons = null, seen = 0, fast = false;
  if (track?.length && !all && !full) {
    const boxes = track.map(([x, y, a, b, s]) => ({ x: x - a * 0.05, y: y - b * 0.03, w: a * 1.1, h: b * 1.06, score: s })).filter(near);
    if (boxes.length) { persons = look(boxes); seen = boxes.length; fast = true; if (!persons.every((p) => p.sure)) persons = null; }
  }
  if (!persons) {
    fast = false; persons = [];
    // Erst das ganze Bild, dann mit der Lupe: Weit entfernte Spieler sind sonst nur ein paar Bildpunkte groß.
    // Beim Zielen mit Zoom gleich mit dem passenden Ausschnitt anfangen.
    const wide = all || full ? max : sq, steps = all || full ? [max, sq] : zoom > 1.4 ? [Math.max(sq * 0.22, (sq / zoom) * 1.15), sq] : [sq, sq * 0.42, sq * 0.2], n = deep || all || full ? steps.length : 2;
    if (!deep && !all && !full && zoom <= 1.4 && turn++ % 2) steps.splice(1, 1); // laufende Suche: Lupenstufen abwechselnd
    let boxes = [];
    for (let l = 0; l < Math.min(n, steps.length); l++) {
      let more = detect(img, w, h, steps[l]); if (steps[l] < wide * 0.9) more = more.filter((b) => b.score > 0.45);
      const half = steps[l] / 2, cut = (b) => near(b) && (b.x < cx - half * 0.96 && cx - half > 2 || b.x + b.w > cx + half * 0.96 && cx + half < w - 2 || b.y < cy - half * 0.96 && cy - half > 2 || b.y + b.h > cy + half * 0.96 && cy + half < h - 2);
      if (steps[l] < max && more.some(cut)) { const big = detect(img, w, h, Math.min(max, steps[l] * 2)); more = more.map((b) => (cut(b) && big.find((g) => iou(g, b) > 0.6)) || b); } // Person ragt aus dem Ausschnitt heraus
      more = more.filter((b) => !boxes.some((o) => iou(o, b) > 0.7 && o.score >= b.score)); if (!more.length) continue;
      boxes = boxes.filter((o) => !more.some((b) => iou(o, b) > 0.7)).concat(more); seen = boxes.length;
      persons = persons.filter((p) => boxes.some((b) => Math.abs(b.x / w - p.box[0]) < 1e-6 && Math.abs(b.y / h - p.box[1]) < 1e-6)).concat(look(more));
      if (persons.some((p) => p.sure && (all || full ? false : p.zones[0]))) break;
    }
    persons = persons.sort((a, b) => b.sure - a.sure || b.score - a.score).slice(0, all ? 4 : 3);
  }
  persons.sort((a, b) => b.zones.filter(Boolean).length - a.zones.filter(Boolean).length || a.dist - b.dist);
  return { persons, seen, fast, ms: performance.now() - t };
}
