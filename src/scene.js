import * as THREE from 'three';
import { view } from './view.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mat = (c, r = 0.6, m = 0.2, e) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...(e ? { emissive: e, emissiveIntensity: 0.9 } : {}) });
let R, world, hands, cam, handCam, gun, flash, W = 1, H = 1;
const M = {};
const pose = { ads: 0, kick: 0, down: 0, reload: 0, sway: V(0, 0, 0) };
const fx = [];

const box = (g, m, w, h, d, x, y, z, r = 0.006, rx = 0, rz = 0) => { const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); g.add(o); return o; };
const tube = (g, m, r, len, x, y, z, r2 = r) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r2, len, 20), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, z); g.add(o); return o; };
const limb = (g, m, a, b, r, r2 = r) => { const d = b.clone().sub(a), o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, d.length(), 14), m); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); g.add(o); for (const [p, q] of [[a, r], [b, r2]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(q, 14, 10), m); s.position.copy(p); g.add(s); } return o; };

function hand(g, side, at, grip) {      // side 1 rechts, -1 links
  const h = new THREE.Group(); h.position.copy(at); g.add(h);
  const s = side;
  limb(h, M.sleeve, V(s * 0.16, -0.24, 0.34), V(s * 0.035, -0.07, 0.09), 0.062, 0.04);
  limb(h, M.cuff, V(s * 0.05, -0.088, 0.118), V(s * 0.032, -0.066, 0.082), 0.045, 0.042);
  box(h, M.glove, 0.062, 0.085, 0.078, s * 0.022, -0.035, 0.035, 0.026, 0.25, s * -0.15);
  box(h, M.pad, 0.018, 0.055, 0.05, s * 0.052, -0.022, 0.034, 0.009, 0.25, s * -0.15);
  for (let i = 0; i < 4; i++) {
    const y = -0.002 - i * 0.021, z = -0.004 + i * 0.004;
    if (grip === 'trigger' && i === 0) { limb(h, M.glove, V(s * 0.036, y + 0.004, z), V(s * 0.03, y + 0.008, z - 0.05), 0.0115, 0.0095); continue; }
    limb(h, M.glove, V(s * 0.042, y, z + 0.004), V(s * 0.034, y, z - 0.03), 0.0125, 0.0115);
    limb(h, M.glove, V(s * 0.034, y, z - 0.03), V(s * -0.014, y - 0.002, z - 0.036), 0.0115, 0.0095);
    box(h, M.pad, 0.012, 0.014, 0.016, s * 0.049, y, z, 0.005);
  }
  limb(h, M.glove, V(s * 0.005, 0.0, 0.05), V(s * -0.03, 0.022, 0.012), 0.0145, 0.012);
  limb(h, M.glove, V(s * -0.03, 0.022, 0.012), V(s * -0.032, 0.026, -0.022), 0.012, 0.0095);
  return h;
}
const BUILD = {
  pistol(g) {
    const slide = new THREE.Group(); g.add(slide); g.userData.slide = slide;
    box(slide, M.dark, 0.034, 0.036, 0.215, 0, 0.012, -0.06, 0.006);
    box(slide, M.steel, 0.036, 0.007, 0.13, 0, 0.0, -0.075, 0.002);
    for (let i = 0; i < 5; i++) box(slide, M.black, 0.0365, 0.024, 0.0035, 0, 0.013, 0.012 + i * 0.008, 0.001);
    for (const x of [-0.0095, 0.0095]) box(slide, M.black, 0.008, 0.011, 0.012, x, 0.035, 0.036, 0.002);
    box(slide, M.glow, 0.004, 0.01, 0.007, 0, 0.034, -0.158, 0.001);
    box(slide, M.glow, 0.02, 0.018, 0.003, 0, 0.01, 0.0482, 0.002);
    box(g, M.body, 0.03, 0.026, 0.17, 0, -0.019, -0.065, 0.005); box(g, M.black, 0.02, 0.012, 0.07, 0, -0.036, -0.105, 0.003);
    tube(g, M.black, 0.008, 0.02, 0, 0.012, -0.172);
    box(g, M.body, 0.031, 0.1, 0.05, 0, -0.068, 0.028, 0.01, 0.2); box(g, M.black, 0.006, 0.004, 0.05, 0, -0.056, -0.02, 0.001);
    hand(g, 1, V(0.004, -0.045, 0.024), 'trigger'); hand(g, -1, V(-0.006, -0.056, 0.012));
    return { sight: 0.043, muzzle: V(0, 0.012, -0.19) };
  },
  smg(g) {
    box(g, M.dark, 0.048, 0.062, 0.25, 0, 0, -0.05, 0.01); box(g, M.body, 0.05, 0.05, 0.16, 0, 0.002, -0.245, 0.012);
    for (let i = 0; i < 4; i++) box(g, M.black, 0.052, 0.012, 0.02, 0, 0.006, -0.195 - i * 0.032, 0.004);
    box(g, M.steel, 0.02, 0.01, 0.36, 0, 0.037, -0.13, 0.002); tube(g, M.black, 0.012, 0.09, 0, 0.004, -0.365); tube(g, M.steel, 0.017, 0.04, 0, 0.004, -0.41);
    box(g, M.body, 0.028, 0.15, 0.045, 0, -0.105, -0.115, 0.007, -0.18); box(g, M.glow, 0.03, 0.05, 0.008, 0, -0.1, -0.09, 0.002, -0.18);
    box(g, M.body, 0.03, 0.09, 0.045, 0, -0.07, 0.045, 0.01, 0.25); box(g, M.dark, 0.03, 0.05, 0.11, 0, -0.005, 0.12, 0.012); 
    box(g, M.black, 0.034, 0.008, 0.045, 0, 0.046, -0.02, 0.002); for (const x of [-0.019, 0.019]) box(g, M.black, 0.005, 0.036, 0.03, x, 0.064, -0.02, 0.002); box(g, M.black, 0.043, 0.005, 0.03, 0, 0.083, -0.02, 0.002);
    box(g, M.glow, 0.0025, 0.0025, 0.002, 0, 0.064, -0.03, 0.0005);
    hand(g, 1, V(0.004, -0.045, 0.045), 'trigger'); hand(g, -1, V(-0.008, -0.038, -0.24));
    return { sight: 0.064, muzzle: V(0, 0.004, -0.44) };
  },
  shotgun(g) {
    box(g, M.dark, 0.05, 0.066, 0.22, 0, 0, -0.02, 0.012); tube(g, M.steel, 0.0155, 0.42, 0, 0.018, -0.33); tube(g, M.dark, 0.0145, 0.36, 0, -0.016, -0.3);
    const pump = new THREE.Group(); g.add(pump); g.userData.pump = pump;
    box(pump, M.wood, 0.052, 0.044, 0.15, 0, -0.018, -0.27, 0.014); for (let i = 0; i < 6; i++) box(pump, M.black, 0.0535, 0.03, 0.005, 0, -0.018, -0.215 - i * 0.021, 0.002);
    box(g, M.black, 0.044, 0.05, 0.022, 0, 0.002, -0.525, 0.006); box(g, M.glow, 0.005, 0.008, 0.006, 0, 0.038, -0.52, 0.001);
    box(g, M.wood, 0.034, 0.07, 0.15, 0, -0.042, 0.14, 0.014, 0.18); for (let i = 0; i < 4; i++) box(g, M.glow, 0.012, 0.034, 0.014, 0.031, 0, 0.03 - i * 0.024, 0.005);
    box(g, M.black, 0.018, 0.008, 0.16, 0, 0.036, -0.02, 0.002);
    hand(g, 1, V(0.006, -0.035, 0.085), 'trigger'); hand(pump, -1, V(-0.008, -0.036, -0.265));
    return { sight: 0.045, muzzle: V(0, 0.018, -0.55) };
  },
  sniper(g) {
    box(g, M.body, 0.046, 0.06, 0.34, 0, -0.008, -0.04, 0.012); tube(g, M.dark, 0.012, 0.46, 0, 0.008, -0.42); box(g, M.black, 0.034, 0.03, 0.06, 0, 0.008, -0.66, 0.006);
    tube(g, M.black, 0.02, 0.2, 0, 0.066, -0.06); tube(g, M.black, 0.028, 0.06, 0, 0.066, -0.175, 0.021); tube(g, M.black, 0.026, 0.045, 0, 0.066, 0.05); tube(g, M.glow, 0.021, 0.002, 0, 0.066, 0.073);
    for (const z of [-0.12, 0.01]) box(g, M.steel, 0.02, 0.034, 0.018, 0, 0.036, z, 0.003); box(g, M.black, 0.02, 0.018, 0.02, 0.022, 0.07, -0.055, 0.004);
    box(g, M.body, 0.034, 0.08, 0.17, 0, -0.03, 0.2, 0.012); box(g, M.body, 0.028, 0.08, 0.06, 0, -0.065, -0.1, 0.006); box(g, M.steel, 0.05, 0.01, 0.012, 0.04, 0.01, 0.05, 0.004);
    hand(g, 1, V(0.006, -0.036, 0.095), 'trigger'); hand(g, -1, V(-0.008, -0.045, -0.24));
    return { sight: 0.066, muzzle: V(0, 0.008, -0.7) };
  },
};

export const scene = {
  world: null, q: new THREE.Quaternion(), sensor: false, drones: [], shots: [],
  init(cv) {
    R = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, powerPreference: 'high-performance' });
    R.autoClear = false; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.25;
    world = this.world = new THREE.Scene(); hands = new THREE.Scene();
    cam = new THREE.PerspectiveCamera(50, 1, 0.05, 100); handCam = new THREE.PerspectiveCamera(48, 1, 0.01, 10);
    for (const s of [world, hands]) { s.add(new THREE.HemisphereLight(0xffffff, 0x4a4640, 2)); const d = new THREE.DirectionalLight(0xffffff, 2.8); d.position.set(-1.5, 3, 2); s.add(d); }
    const rim = new THREE.DirectionalLight(0xffc08a, 1.6); rim.position.set(3, 1, -2); hands.add(rim);
    Object.assign(M, { dark: mat('#34373b', 0.42, 0.65), body: mat('#24272a', 0.62, 0.25), black: mat('#121314', 0.7, 0.2), steel: mat('#8b9094', 0.32, 0.85), wood: mat('#7a4a2b', 0.6, 0), glove: mat('#2b2a29', 0.85, 0), pad: mat('#4b4845', 0.55, 0.1), sleeve: mat('#4d5142', 0.95, 0), cuff: mat('#1c1c1c', 0.9, 0), glow: mat('#ff5a1f', 0.4, 0, '#ff5a1f') });
    flash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), new THREE.MeshBasicMaterial({ map: star(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); flash.visible = false;
    this.light = new THREE.PointLight('#ffb070', 0, 1.5); hands.add(this.light);
    this.weapon('pistol');
  },
  accent(c) { M.glow.color.set(c); M.glow.emissive.set(c); },
  weapon(k) {
    if (gun) hands.remove(gun);
    gun = new THREE.Group(); const i = BUILD[k](gun); gun.userData = { ...gun.userData, ...i, k }; flash.position.copy(i.muzzle); gun.add(flash); hands.add(gun); pose.down = 1; pose.kick = 0;
  },
  kick(n) { pose.kick = Math.min(1.6, pose.kick + n * 0.6); flash.visible = true; flash.userData.t = 0.05; flash.rotation.z = Math.random() * 6; flash.scale.setScalar(0.7 + n * 0.35); this.light.intensity = 3; if (gun.userData.pump) gun.userData.rack = 0.55; },
  reload(ms) { pose.reload = 1; pose.rl = ms / 1000; },
  size(w, h) { W = w; H = h; R.setPixelRatio(Math.min(devicePixelRatio, 1.6)); R.setSize(w, h, false); handCam.aspect = w / h; handCam.fov = w > h ? 46 : 62; handCam.updateProjectionMatrix(); },
  fov(focal, scale) { const f = (2 * Math.atan(H / 2 / (focal * scale)) * 180) / Math.PI; if (Math.abs(cam.fov - f) > 0.05 || cam.aspect !== W / H) { cam.fov = f; cam.aspect = W / H; cam.updateProjectionMatrix(); } },
  // Handylage -> Blickrichtung
  orient(e) {
    if (e.alpha == null) return; this.sensor = true; const r = Math.PI / 180, o = (view.rot ? 90 : (screen.orientation?.angle ?? window.orientation) || 0) * r;
    this.q.setFromEuler(new THREE.Euler(e.beta * r, e.alpha * r, -e.gamma * r, 'YXZ')).multiply(new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -o));
  },
  look: { x: 0, y: 0 },
  drag(dx, dy) { if (this.sensor) return; this.look.x -= dx * 0.004; this.look.y = Math.max(-1.3, Math.min(1.3, this.look.y - dy * 0.004)); this.q.setFromEuler(new THREE.Euler(this.look.y, this.look.x, 0, 'YXZ')); },
  // --- Drohnen ---
  drone(o) {
    const g = new THREE.Group(), boss = o.boss, c = boss ? '#ff3b30' : o.fast ? '#ffd23f' : '#ff5a1f';
    const shell = mat(boss ? '#2c2f35' : '#dfe3e6', 0.35, 0.35), dark = mat('#1c1f23', 0.5, 0.5), eye = mat(c, 0.3, 0, c);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), shell); b.scale.set(1, 0.72, 1); g.add(b);
    const vis = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), dark); vis.position.z = 0.055; vis.scale.set(0.95, 0.55, 1); g.add(vis);
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), eye); e.position.z = 0.2; g.add(e);
    const rot = [];
    for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const a = V(x * 0.12, 0.04, z * 0.12), t = V(x * 0.31, 0.09, z * 0.31); limb(g, dark, a, t, 0.022, 0.015);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.013, 8, 28), shell); ring.rotation.x = Math.PI / 2; ring.position.copy(t); g.add(ring);
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.005, 0.025), dark); p.position.copy(t); g.add(p); rot.push(p);
    }
    const s = boss ? 2.1 : o.fast ? 0.8 : 1.1; g.scale.setScalar(s);
    const fwd = V(0, 0, -1).applyQuaternion(this.q), base = Math.atan2(-fwd.x, -fwd.z) + (Math.random() - 0.5) * (o.range || 2);
    const d = { g, eye, rot, hp: o.hp, max: o.hp, boss, r: 0.3 * s, a: base, el: 0.05 + Math.random() * 0.4, dist: 3.5 + Math.random() * 3, sp: (Math.random() < 0.5 ? -1 : 1) * (o.speed || 0.15), t: Math.random() * 9, charge: -2 - Math.random() * 4, dmg: o.dmg || 40 };
    world.add(g); this.drones.push(d); return d;
  },
  clear() { for (const d of this.drones) world.remove(d.g); this.drones = []; for (const f of fx) world.remove(f.o); fx.length = 0; },
  // Schuss auf Drohnen: dx, dy als Anteil der Bildhöhe
  ray(dx = 0, dy = 0) {
    const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((dx * 2 * H) / W, -dy * 2), cam); let hit = null, near = 1e9;
    for (const d of this.drones) { const p = rc.ray.closestPointToPoint(d.g.position, V(0, 0, 0)).distanceTo(d.g.position), l = d.g.position.length(); if (p < d.r && l < near) { near = l; hit = d; } }
    return hit;
  },
  burst(p, c = '#ff8a3d', n = 26, s = 1) {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), v = []; for (let i = 0; i < n; i++) { p.toArray(pos, i * 3); v.push(V(Math.random() - 0.5, Math.random() - 0.4, Math.random() - 0.5).multiplyScalar(5 * s)); }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const o = new THREE.Points(g, new THREE.PointsMaterial({ color: c, size: 0.09 * s, transparent: true })); world.add(o); fx.push({ o, v, t: 0.7, T: 0.7 });
  },
  kill(d) { this.burst(d.g.position, '#ff8a3d', d.boss ? 90 : 34, d.boss ? 2 : 1); world.remove(d.g); this.drones = this.drones.filter((x) => x !== d); },
  // Richtung zur nächsten Drohne außerhalb des Bildes (Bogenmaß) oder null
  hint() {
    let best = null; for (const d of this.drones) { const p = d.g.position.clone().project(cam), beh = d.g.position.clone().applyQuaternion(cam.quaternion.clone().invert()).z > 0; if (!beh && Math.abs(p.x) < 1 && Math.abs(p.y) < 1) return null; const l = d.g.position.clone().applyQuaternion(cam.quaternion.clone().invert()); if (!best || l.z < best.z) best = l; }
    return best ? Math.atan2(-best.y, best.x) : null;
  },
  frame(dt, { ads, solo, onShot, hide }) {
    cam.quaternion.copy(this.q); cam.updateMatrixWorld();
    const k = 1 - Math.exp(-dt * 14); pose.ads += ((ads ? 1 : 0) - pose.ads) * k; pose.kick *= Math.exp(-dt * 11); pose.down *= Math.exp(-dt * 7);
    let rl = 0; if (pose.reload > 0) { pose.reload -= dt / pose.rl; rl = Math.sin(Math.max(0, pose.reload) * Math.PI); }
    const t = performance.now() / 1000, u = gun.userData, a = pose.ads, tall = W < H;
    const long = u.k !== 'pistol', hip = tall ? V(0.06, -0.17, long ? -0.62 : -0.52) : V(0.15, long ? -0.15 : -0.125, long ? -0.62 : -0.5), aim = V(0, -u.sight - 0.012, -0.36);
    gun.position.lerpVectors(hip, aim, a).add(V(Math.sin(t * 1.3) * 0.0025 * (1 - a), Math.sin(t * 2.1) * 0.003 * (1 - a * 0.8) - rl * 0.13 - pose.down * 0.3, pose.kick * 0.045));
    gun.rotation.set(pose.kick * 0.16 - rl * 0.5, (1 - a) * 0.13 + rl * 0.35, (1 - a) * 0.04 + rl * 0.35);
    if (u.slide) u.slide.position.z = Math.min(0.04, pose.kick * 0.055);
    if (u.pump) { u.rack = Math.max(0, (u.rack || 0) - dt); u.pump.position.z = Math.sin(Math.min(1, u.rack / 0.4) * Math.PI) * 0.09; }
    if (flash.visible && (flash.userData.t -= dt) < 0) flash.visible = false; this.light.intensity *= Math.exp(-dt * 25); this.light.position.copy(gun.position).add(u.muzzle);
    if (solo) for (const d of this.drones) {
      d.t += dt; d.a += d.sp * dt; const p = d.g.position; p.set(-Math.sin(d.a) * d.dist, d.el * d.dist * 0.5 + Math.sin(d.t * 1.7) * 0.25, -Math.cos(d.a) * d.dist); d.g.lookAt(0, 0, 0); d.g.rotateZ(Math.sin(d.t * 1.1) * 0.12);
      d.rot.forEach((r, i) => { r.rotation.y += dt * 40 * (i % 2 ? 1 : -1); });
      const was = d.charge; d.charge += dt; if (was < 0 && d.charge >= 0) onShot('charge', d);
      d.eye.emissiveIntensity = d.charge > 0 ? 1 + d.charge * 3 : 0.7; if (d.charge > 1.8) { d.charge = -2.5 - Math.random() * 4; onShot('fire', d); }
    }
    for (let i = fx.length - 1; i >= 0; i--) { const f = fx[i]; f.t -= dt; const p = f.o.geometry.attributes.position; f.v.forEach((v, j) => { v.y -= 5 * dt; p.setXYZ(j, p.getX(j) + v.x * dt, p.getY(j) + v.y * dt, p.getZ(j) + v.z * dt); }); p.needsUpdate = true; f.o.material.opacity = f.t / f.T; if (f.t <= 0) { world.remove(f.o); f.o.geometry.dispose(); fx.splice(i, 1); } }
    R.clear(); if (solo) R.render(world, cam); R.clearDepth(); if (!hide) R.render(hands, handCam);
  },
};
function star() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.translate(64, 64);
  const r = g.createRadialGradient(0, 0, 2, 0, 0, 62); r.addColorStop(0, '#fff'); r.addColorStop(0.3, '#ffd08a'); r.addColorStop(1, 'rgba(255,90,20,0)'); g.fillStyle = r;
  g.beginPath(); for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, l = i % 2 ? 18 : 40 + (i * 13) % 22; g.lineTo(Math.cos(a) * l, Math.sin(a) * l); } g.fill(); return new THREE.CanvasTexture(c);
}
