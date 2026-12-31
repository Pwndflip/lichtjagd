// Bewegt sich jemand gerade? Das eigene Handy misst Schritte, die Mitspieler vergleichen das mit der Person im Bild.
let e = 0, on = false, last = 0;
addEventListener('devicemotion', (ev) => { const a = ev.acceleration; if (!a || a.x == null) return; const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; on = true; e += (Math.min(60, a.x * a.x + a.y * a.y + a.z * a.z) - e) * Math.min(1, dt * 1.8); });
// 0 steht, 1 läuft deutlich, null unbekannt
export const moving = () => (!on || performance.now() - last > 1000 ? null : Math.round(Math.max(0, Math.min(1, (Math.sqrt(e) - 0.5) / 1.5)) * 10) / 10);
