// Der Host entscheidet: Lebenspunkte, Abschüsse, Zeit. Alle anderen zeigen nur an.
import { HP, RESPAWN, PROTECT, REGEN_AFTER, REGEN, MAX, WEAPONS, ZONE } from './rules.js';
export class Host {
  constructor(net, me, emit, known = () => null) {
    this.known = known; this.n = Date.now(); this.net = net; this.emit = emit; this.sigs = {}; this.last = {}; this.k = 0; this.end = 0;
    this.s = { phase: 'lobby', mode: 'ffa', mins: 5, left: 0, players: {}, host: me.id };
    this.add(me); this.iv = setInterval(() => this.tick(), 500);
  }
  add({ id, name }) {
    const P = this.s.players;
    if (!this.sigs[id]) { const s = this.known(id); if (s) this.sigs[id] = s; } // schon in einer früheren Runde gescannt
    if (!P[id]) {
      if (Object.keys(P).length >= MAX) return false;
      const used = Object.values(P).map((p) => p.num); let num = 1; while (used.includes(num)) num++;
      const t0 = Object.values(P).filter((p) => p.team === 0).length, all = Object.keys(P).length;
      P[id] = { name, num, team: t0 > all - t0 ? 1 : 0, hp: HP, alive: true, kills: 0, deaths: 0, scan: !!this.sigs[id] };
    }
    P[id].name = String(name).slice(0, 12); P[id].on = true; this.last[id] = Date.now(); return true;
  }
  push() { this.s.n = ++this.n; this.s.left = this.end ? Math.max(0, this.end - Date.now()) : 0; const s = structuredClone(this.s), now = Date.now(); for (const p of Object.values(s.players)) { p.prot = now < (p.safe || 0); delete p.safe; delete p.hurt; delete p.back; } this.net?.send('state', { s }, 0); this.emit('state', { s }); }
  event(e) { this.net?.send('ev', { e }); this.emit('ev', { e }); }
  handle(m) {
    const P = this.s.players;
    if (P[m.from]) { this.last[m.from] = Date.now(); P[m.from].on = true; }
    if (m.t === 'join') {
      if (!this.add({ id: m.from, name: m.name })) return this.net.send('full', { to: m.from });
      for (const [id, samples] of Object.entries(this.sigs)) this.net.send('sig', { id, samples, to: m.from });
      this.push();
    } else if (!P[m.from]) this.net?.send('who', { to: m.from }); // Host kennt dich nicht: neu anmelden
    else if (m.t === 'bye') { if (m.from !== this.s.host) { delete P[m.from]; this.push(); } }
    else if (m.t === 'sig' && P[m.id]) { if (m.old && this.sigs[m.id]) return; this.sigs[m.id] = m.samples; P[m.id].scan = true; this.push(); }
    else if (m.t === 'team' && this.s.phase === 'lobby') { P[m.from].team = m.team ? 1 : 0; this.push(); }
    else if (m.t === 'hit') this.hit(m);
  }
  hit({ from, hits, gear, near, k }) {
    const P = this.s.players, now = Date.now(), a = P[from];
    // Die Bombe trifft jeden Gegner: volle Wucht, wer gerade in der Nähe war, sonst die halbe
    if (gear === 'nade') { const c = new Set(Array.isArray(near) ? near : []); hits = Object.keys(P).map((id) => ({ id, near: c.has(id) })); }
    if (this.s.phase !== 'play' || !a || (!a.alive && gear !== 'nade') || !Array.isArray(hits)) return;
    for (const { id, w, zone, n = 1, near: close } of hits.slice(0, MAX)) {
      const v = P[id]; if (!v || !v.alive || id === from || now < (v.safe || 0)) continue;
      if (this.s.mode === 'team' && v.team === a.team) continue;
      if (gear === 'flash') { this.event({ k: 'flash', by: from, id }); continue; }
      const W = WEAPONS[w]; if (!W && gear !== 'nade') continue;
      const dmg = gear === 'nade' ? (close ? 200 : 100) : Math.round(W.dmg * (ZONE[zone] || 1) * Math.min(W.pellets || 1, Math.max(1, n)));
      v.hp = Math.max(0, v.hp - dmg); v.hurt = now;
      const kill = v.hp === 0;
      if (kill) { v.alive = false; v.deaths++; v.back = now + RESPAWN; v.wait = RESPAWN; a.kills++; }
      this.event({ k: 'hit', by: from, id, dmg, zone: zone || 'body', hp: v.hp, kill, gear, h: k });
    }
    this.push();
  }
  start() {
    for (const [id, p] of Object.entries(this.s.players)) { if (!p.on) { delete this.s.players[id]; continue; } Object.assign(p, { hp: HP, alive: true, kills: 0, deaths: 0, safe: 0, hurt: 0 }); }
    this.s.phase = 'ready'; this.end = Date.now() + 6000; this.s.round = (this.s.round || 0) + 1; this.push();
  }
  lobby() { this.s.phase = 'lobby'; this.end = 0; this.push(); }
  tick() {
    const now = Date.now(), s = this.s;
    this.last[s.host] = now;
    for (const [id, p] of Object.entries(s.players)) {
      p.on = now - (this.last[id] || 0) < 9000;
      if (!p.on && s.phase === 'lobby' && now - this.last[id] > 30000) delete s.players[id];
      if (s.phase !== 'play') continue;
      if (!p.alive) { p.wait = Math.max(0, p.back - now); if (!p.wait) { p.alive = true; p.hp = HP; p.safe = now + PROTECT; this.event({ k: 'back', id }); } }
      else if (p.hp < HP && now - (p.hurt || 0) > REGEN_AFTER) p.hp = Math.min(HP, p.hp + REGEN / 2);
    }
    if (this.end && now >= this.end) {
      if (s.phase === 'ready') { s.phase = 'play'; this.end = now + s.mins * 60000; for (const p of Object.values(s.players)) p.safe = 0; }
      else if (s.phase === 'play') { s.phase = 'end'; this.end = 0; }
      this.push(); this.k = 0; return;
    }
    if (++this.k % 2 || s.phase === 'play') this.push();
  }
  close() { clearInterval(this.iv); }
}
