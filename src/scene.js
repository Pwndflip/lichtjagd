import * as THREE from 'three';
import { view } from './view.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mat = (c, r = 0.6, m = 0.2, e) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...(e ? { emissive: e, emissiveIntensity: 0.9 } : {}) });
let R, world, hands, cam, handCam, gun, flash, W = 1, H = 1;
const pose = { ads: 0, kick: 0, down: 0, reload: 0, sway: V(0, 0, 0) };
const fx = [];

const limb = (g, m, a, b, r, r2 = r) => { const d = b.clone().sub(a), o = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, d.length(), 14), m); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); g.add(o); for (const [p, q] of [[a, r], [b, r2]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(q, 14, 10), m); s.position.copy(p); g.add(s); } return o; };

// Fertige Modelle samt Händen (static/models/guns, Quellen in static/credits.html). Ursprung = Griff, Lauf nach -z, Meter.
const GUNS = {
  pistol: { sight: 0.083, muzzle: V(0, 0.055, -0.17), hip: V(0.12, -0.165, -0.44), z: -0.42 },
  smg: { sight: 0.19, muzzle: V(0, 0.125, -0.61), hip: V(0.13, -0.235, -0.4), z: -0.36 },
  shotgun: { sight: 0.108, muzzle: V(0, 0.075, -0.75), hip: V(0.13, -0.17, -0.42), z: -0.36 },
  sniper: { sight: 0.13, muzzle: V(0, 0.075, -0.92), hip: V(0.14, -0.21, -0.42), z: -0.36 },
};
const loader = new GLTFLoader(), ready = {};
const load = (k) => (ready[k] ||= loader.loadAsync(`models/guns/${k}.glb`).then(({ scene: s }) => {
  const g = new THREE.Group(), part = {};
  for (const n of ['main', 'slide', 'pump']) g.add((part[n] = new THREE.Group()));
  const all = []; s.traverse((o) => { if (o.isMesh) all.push(o); });
  for (const o of all) (part[o.name.split('_')[0]] || part.main).add(o);
  return { g, slide: part.slide.children.length ? part.slide : null, pump: part.pump.children.length ? part.pump : null };
}, (e) => { delete ready[k]; throw e; }));

export const scene = {
  world: null, q: new THREE.Quaternion(), sensor: false, drones: [], shots: [],
  init(cv) {
    R = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, powerPreference: 'high-performance' });
    R.autoClear = false; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.25;
    world = this.world = new THREE.Scene(); hands = new THREE.Scene();
    cam = new THREE.PerspectiveCamera(50, 1, 0.05, 100); handCam = new THREE.PerspectiveCamera(48, 1, 0.01, 10);
    for (const s of [world, hands]) { s.add(new THREE.HemisphereLight(0xffffff, 0x4a4640, 2)); const d = new THREE.DirectionalLight(0xffffff, 2.8); d.position.set(-1.5, 3, 2); s.add(d); }
    const rim = new THREE.DirectionalLight(0xffc08a, 1.6); rim.position.set(3, 1, -2); hands.add(rim);
    flash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), new THREE.MeshBasicMaterial({ map: star(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); flash.visible = false;
    this.light = new THREE.PointLight('#ffb070', 0, 1.5); hands.add(this.light);
    for (const k in GUNS) load(k).catch(() => {});
    this.weapon('pistol');
  },
  weapon(k) {
    if (gun) hands.remove(gun);
    const me = (gun = new THREE.Group()); me.userData = { ...GUNS[k], k }; flash.position.copy(GUNS[k].muzzle); me.add(flash); hands.add(me); pose.down = 1; pose.kick = 0;
    load(k).then((m) => { if (gun !== me) return; me.add(m.g); me.userData.slide = m.slide; me.userData.pump = m.pump; pose.down = 1; }, () => {});
  },
  jolt(n) { pose.down = Math.max(pose.down, 0.25 * n); },
  kick(n) { pose.kick = Math.min(1.6, pose.kick + n * 0.6); flash.visible = true; flash.userData.t = 0.05; flash.rotation.z = Math.random() * 6; flash.scale.setScalar(0.7 + n * 0.35); this.light.intensity = 3; if (gun.userData.pump) gun.userData.rack = 0.55; },
  reload(ms) { pose.reload = 1; pose.rl = ms / 1000; },
  size(w, h) { W = w; H = h; R.setPixelRatio(Math.min(devicePixelRatio, 1.6)); R.setSize(w, h, false); handCam.aspect = w / h; handCam.fov = w > h ? 46 : 62; handCam.updateProjectionMatrix(); },
  fov(focal, scale) { const f = (2 * Math.atan(H / 2 / (focal * scale)) * 180) / Math.PI; if (Math.abs(cam.fov - f) > 0.05 || cam.aspect !== W / H) { cam.fov = f; cam.aspect = W / H; cam.updateProjectionMatrix(); } },
  // Handylage -> Blickrichtung
  orient(e) {
    if (e.alpha == null) return; this.sensor = true; const r = Math.PI / 180, o = (view.rot ? 90 * view.side : (screen.orientation?.angle ?? window.orientation) || 0) * r;
    this.q.setFromEuler(new THREE.Euler(e.beta * r, e.alpha * r, -e.gamma * r, 'YXZ')).multiply(new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -o));
  },
  // Blickrichtung a, gesehen aus der Lage b
  dir(a, b) { return V(0, 0, -1).applyQuaternion(a).applyQuaternion(b.clone().invert()); },
  look: { x: 0, y: 0 },
  drag(dx, dy) { if (this.sensor) return; this.look.x -= dx * 0.004; this.look.y = Math.max(-1.3, Math.min(1.3, this.look.y - dy * 0.004)); this.q.setFromEuler(new THREE.Euler(this.look.y, this.look.x, 0, 'YXZ')); },
  // --- Drohnen ---
  drone(o) {
    const g = new THREE.Group(), boss = o.boss, c = boss ? '#ff3b30' : o.kind === 'shield' ? '#3ec6ff' : o.kind === 'ram' ? '#ff2020' : o.fast ? '#ffd23f' : '#ff5a1f';
    const shell = mat(boss ? '#2c2f35' : o.kind === 'ram' ? '#8c1d18' : '#dfe3e6', 0.35, 0.35), dark = mat('#1c1f23', 0.5, 0.5), eye = mat(c, 0.3, 0, c);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), shell); b.scale.set(1, 0.72, 1); g.add(b);
    const vis = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), dark); vis.position.z = 0.055; vis.scale.set(0.95, 0.55, 1); g.add(vis);
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), eye); e.position.z = 0.2; g.add(e);
    const rot = [];
    for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const a = V(x * 0.12, 0.04, z * 0.12), t = V(x * 0.31, 0.09, z * 0.31); limb(g, dark, a, t, 0.022, 0.015);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.013, 8, 28), shell); ring.rotation.x = Math.PI / 2; ring.position.copy(t); g.add(ring);
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.005, 0.025), dark); p.position.copy(t); g.add(p); rot.push(p);
    }
    let guard = null; if (o.kind === 'shield') { // Schild vor der Drohne, klappt zum Zielen auf
      guard = new THREE.Group(); const m = new THREE.Mesh(new THREE.CircleGeometry(0.42, 6), new THREE.MeshBasicMaterial({ color: '#3ec6ff', transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false })), rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 6, 6), mat('#bfeaff', 0.3, 0, '#3ec6ff')); guard.add(m, rim); guard.position.z = 0.36; g.add(guard);
    }
    if (o.kind === 'ram') for (const [x, y] of [[0.1, 0], [-0.1, 0], [0, 0.09], [0, -0.09]]) { const n = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.22, 10), dark); n.rotation.x = Math.PI / 2; n.position.set(x, y, 0.28); g.add(n); }
    const s = boss ? 2.1 : o.fast ? 0.8 : 1.1; g.scale.setScalar(s);
    const fwd = V(0, 0, -1).applyQuaternion(this.q), base = Math.atan2(-fwd.x, -fwd.z) + (Math.random() - 0.5) * (o.range || 2);
    const d = { g, eye, rot, hp: o.hp, max: o.hp, boss, r: 0.3 * s, a: base, el: 0.05 + Math.random() * 0.4, dist: 3.5 + Math.random() * 3, sp: (Math.random() < 0.5 ? -1 : 1) * (o.speed || 0.15), t: Math.random() * 9, charge: -2 - Math.random() * 4, dmg: o.dmg || 40, kind: o.kind, guard, open: 0, dive: false };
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
  // Schild ist zu, solange die Drohne nicht zielt und nicht geblendet ist
  guarded: (d) => !!d.guard && !d.open && d.charge < 0,
  stun(d) { d.charge = -6; d.open = 6; if (d.dive) { d.dive = false; d.dist = Math.max(d.dist, 3.5); d.el = 0.3; } },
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
    const hip = tall ? V(0.06, u.hip.y - 0.03, u.hip.z - 0.06) : u.hip, aim = V(0, -u.sight, u.z);
    gun.position.lerpVectors(hip, aim, a).add(V(Math.sin(t * 1.3) * 0.0025 * (1 - a), Math.sin(t * 2.1) * 0.003 * (1 - a * 0.8) - rl * 0.13 - pose.down * 0.3, pose.kick * 0.045));
    gun.rotation.set(pose.kick * 0.16 - rl * 0.5, (1 - a) * 0.13 + rl * 0.35, (1 - a) * 0.04 + rl * 0.35);
    if (u.slide) u.slide.position.z = Math.min(0.04, pose.kick * 0.055);
    if (u.pump) { u.rack = Math.max(0, (u.rack || 0) - dt); u.pump.position.z = Math.sin(Math.min(1, u.rack / 0.4) * Math.PI) * 0.09; }
    if (flash.visible && (flash.userData.t -= dt) < 0) flash.visible = false; this.light.intensity *= Math.exp(-dt * 25); this.light.position.copy(gun.position).add(u.muzzle);
    if (solo) for (const d of this.drones) {
      d.t += dt; if (!d.dive) d.a += d.sp * dt; else { d.dist -= dt * 2.4; d.el *= Math.exp(-dt * 1.5); } const p = d.g.position; p.set(-Math.sin(d.a) * d.dist, d.el * d.dist * 0.5 + Math.sin(d.t * 1.7) * 0.25 * Math.min(1, d.dist / 3), -Math.cos(d.a) * d.dist); d.g.lookAt(0, 0, 0); d.g.rotateZ(Math.sin(d.t * 1.1) * 0.12);
      d.rot.forEach((r, i) => { r.rotation.y += dt * 40 * (i % 2 ? 1 : -1); });
      if (d.guard) { d.open = Math.max(0, d.open - dt); const w = this.guarded(d) ? 1 : 0.001; d.guard.scale.setScalar(d.guard.scale.x + (w - d.guard.scale.x) * Math.min(1, dt * 12)); }
      if (d.dive) { d.eye.emissiveIntensity = 4 + Math.sin(d.t * 30) * 3; if (d.dist < 0.75) onShot('ram', d); continue; }
      const was = d.charge; d.charge += dt; if (was < 0 && d.charge >= 0) onShot('charge', d);
      d.eye.emissiveIntensity = d.charge > 0 ? 1 + d.charge * 3 : 0.7; if (d.kind === 'ram' && d.charge > 1) { d.dive = true; onShot('dive', d); }
      else if (d.charge > (d.guard ? 2.6 : 1.8)) { d.charge = -2.5 - Math.random() * 4; onShot('fire', d); }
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
