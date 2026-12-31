// Himmelsrichtung, in die die Kamera schaut. Damit weiß der Getroffene, von wo geschossen wurde.
import * as THREE from 'three';
const Q = new THREE.Quaternion(), E = new THREE.Euler(), BACK = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), r = Math.PI / 180;
const V = (x, y, z) => new THREE.Vector3(x, y, z), course = (v) => Math.atan2(v.x, -v.z) / r, wrap = (a) => ((a + 540) % 360) - 180;
let off = null, rel = null;
const top = (e) => { const v = V(0, 1, 0).applyQuaternion(Q.setFromEuler(E.set(e.beta * r, e.alpha * r, -e.gamma * r, 'YXZ')).multiply(BACK)); return Math.abs(v.y) < 0.6 ? course(v) : null; };
const feed = (north) => { if (rel == null || north == null || !isFinite(north)) return; const d = wrap(north - rel); off = off == null ? d : wrap(off + wrap(d - off) * 0.05); };
addEventListener('deviceorientation', (e) => { if (e.alpha == null) return; rel = top(e); if (e.webkitCompassHeading != null && !(e.webkitCompassAccuracy < 0)) feed(e.webkitCompassHeading); });
addEventListener('deviceorientationabsolute', (e) => { if (e.alpha != null) feed(top(e)); });
export const yaw = (q) => course(V(0, 0, -1).applyQuaternion(q));
export const heading = (q) => (off == null ? null : Math.round(wrap(yaw(q) + off)));
export const turnTo = wrap;
