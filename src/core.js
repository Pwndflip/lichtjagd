// Bilderkennung: findet Personen, prüft pixelgenau ob ein Schuss sie trifft,
// und beschreibt ihre Kleidung als Farb-Fingerabdruck. Läuft im Worker.
import { FilesetResolver, ObjectDetector, PoseLandmarker } from '@mediapipe/tasks-vision';

const DET = 320, POSE = 256;
let det, pose, detCtx, poseCtx;
const canvas = (n) => {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(n, n) : Object.assign(document.createElement('canvas'), { width: n, height: n });
  return c.getContext('2d', { willReadFrequently: true });
};

export async function load(base) {
  const files = await FilesetResolver.forVisionTasks(base + 'wasm');
  det = await ObjectDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: base + 'models/person.tflite', delegate: 'CPU' },
    runningMode: 'IMAGE', scoreThreshold: 0.35, maxResults: 6, categoryAllowlist: ['person'],
  });
  pose = await PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: base + 'models/pose.task', delegate: 'CPU' },
    runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true,
    minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4,
  });
  detCtx = canvas(DET); poseCtx = canvas(POSE);
  // Probelauf: scheitert er im Worker (ältere iPhones), wechselt die App in den Hauptthread
  det.detect(detCtx.canvas); pose.detect(poseCtx.canvas).segmentationMasks?.forEach((m) => m.close());
}

// Personen im mittigen Quadrat mit Seitenlänge side*size (Bildpixel-Koordinaten zurück)
function detect(img, size, part) {
  const s = size * part, o = (size - s) / 2;
  detCtx.drawImage(img, o, o, s, s, 0, 0, DET, DET);
  const k = s / DET;
  return det.detect(detCtx.canvas).detections.map(({ boundingBox: b, categories }) => ({
    x: o + b.originX * k, y: o + b.originY * k, w: b.width * k, h: b.height * k, score: categories[0].score,
  }));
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

function inspect(img, size, box, points, focal) {
  const s = Math.max(box.w, box.h) * 1.25, ox = box.x + box.w / 2 - s / 2, oy = box.y + box.h / 2 - s / 2, k = POSE / s;
  poseCtx.fillStyle = '#777'; poseCtx.fillRect(0, 0, POSE, POSE);
  // Nur diese Person zeigen: alles neben der Box grau, sonst erwischt die Pose den Nachbarn
  const mx = box.w * 0.06, my = box.h * 0.04;
  poseCtx.save(); poseCtx.beginPath();
  poseCtx.rect((box.x - mx - ox) * k, (box.y - my - oy) * k, (box.w + 2 * mx) * k, (box.h + 2 * my) * k); poseCtx.clip();
  poseCtx.drawImage(img, ox, oy, s, s, 0, 0, POSE, POSE); poseCtx.restore();
  const px = poseCtx.getImageData(0, 0, POSE, POSE).data;
  const r = pose.detect(poseCtx.canvas);
  const local = points.map(([x, y]) => [(x - ox) * k, (y - oy) * k]);
  const bx = (box.x - ox) * k, by = (box.y - oy) * k, bw = box.w * k, bh = box.h * k;
  let out;
  const lm = r.landmarks[0];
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
    out = { zones: local.map(([x, y]) => zone(x, y)), sig: outfit(px, (x, y) => at(x, y) > 0.6, [top, low]), dist: (focal * wl) / (len / k), pose: true };
    r.segmentationMasks.forEach((q) => q.close());
  } else {
    // Nur ein Stück der Person sichtbar (hinter Sofa, Ecke): innerer Teil der Box zählt
    const inner = (x, y, m) => x > bx + bw * m && x < bx + bw * (1 - m) && y > by + bh * m * 0.5 && y < by + bh * (1 - m * 0.5);
    r.segmentationMasks?.forEach((q) => q.close());
    out = {
      zones: local.map(([x, y]) => (inner(x, y, 0.18) ? 'body' : null)),
      sig: outfit(px, () => true, [(x, y) => inner(x, y, 0.25), null]), dist: (focal * 1.6) / box.h, pose: false,
    };
  }
  return out;
}

// img: quadratischer Mittelausschnitt der Kamera. points: Schusspunkte (Pixel, Mitte = size/2)
export function analyze({ img, size, focal, points = [], all = false }) {
  const t = performance.now(), c = size / 2;
  points = [[c, c], ...points.map(([x, y]) => [c + x, c + y])];
  const near = (b) => points.some(([x, y]) => inside(b, x, y, 0.06));
  let boxes = detect(img, size, 1);
  if (!boxes.some(near)) {                       // weit weg: mit 2,5-fach Lupe nochmal
    const far = detect(img, size, 0.4).filter((b) => b.score > 0.4);
    if (far.length) boxes = boxes.filter((b) => !far.some((f) => inside(b, f.x + f.w / 2, f.y + f.h / 2))).concat(far);
  }
  const pick = (all ? boxes : boxes.filter(near)).sort((a, b) => b.score - a.score).slice(0, all ? 4 : 2);
  const persons = pick.map((box) => ({ box: [box.x / size, box.y / size, box.w / size, box.h / size], score: box.score, ...inspect(img, size, box, points, focal) }));
  persons.sort((a, b) => b.zones.filter(Boolean).length - a.zones.filter(Boolean).length || a.dist - b.dist);
  return { persons, ms: performance.now() - t };
}
