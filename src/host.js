// Der Host entscheidet: Lebenspunkte, Abschüsse, Zeit. Alle anderen zeigen nur an.
import { HP, RESPAWN, PROTECT, REGEN_AFTER, REGEN, MAX, WEAPONS, ZONE, LIVES, BOSS_HP, BOSS_HEAL, BOSS_KILLS, allies, leader } from './rules.js';
export class Host {
  constructor(net, me, emit, known = () => null) {
    this.known = known; this.n = Date.now(); this.net = net; this.emit = emit; this.sigs = {}; this.last = {}; this.k = 0; this.end = 0;
    this.s = { phase: 'lobby', mode: 'ffa', mins: 5, left: 0, players: {}, host: me.id, cam: true }; this.turns = {};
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
  push() { this.s.n = ++this.n; this.s.left = this.end ? Math.max(0, this.end - Date.now()) : 0; const s = structuredClone(this.s), now = Date.now(); for (const p of Object.values(s.players)) { p.prot = now < (p.safe || 0); delete p.safe; delete p.hurt; delete p.back; delete p.run; } this.net?.send('state', { s }, 0); this.emit('state', { s }); }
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
    else if (m.t === 'rev' && this.s.phase === 'end') { P[m.from].rev = true; this.push(); }
    else if (m.t === 'hit') this.hit(m);
  }
  hit({ from, hits, gear, near, k, hd }) {
    const P = this.s.players, now = Date.now(), a = P[from];
    // Die Bombe trifft jeden Gegner: volle Wucht, wer gerade in der Nähe war, sonst die halbe
    if (gear === 'nade') { const c = new Set(Array.isArray(near) ? near : []); hits = Object.keys(P).map((id) => ({ id, near: c.has(id) })); }
    if (this.s.phase !== 'play' || !a || (!a.alive && gear !== 'nade') || !Array.isArray(hits)) return;
    for (const { id, w, zone, n = 1, near: close } of hits.slice(0, MAX)) {
      const v = P[id]; if (!v || !v.alive || id === from || now < (v.safe || 0)) continue;
      if (allies(this.s, a, v)) continue;
      if (gear === 'flash') { this.event({ k: 'flash', by: from, id }); continue; }
      const W = WEAPONS[w]; if (!W && gear !== 'nade') continue;
      const dmg = gear === 'nade' ? (close ? 200 : 100) : Math.round(W.dmg * (ZONE[zone] || 1) * Math.min(W.pellets || 1, Math.max(1, n)));
      v.hp = Math.max(0, v.hp - dmg); v.hurt = now;
      const kill = v.hp === 0; let top = false, two = false;
      if (kill) {
        v.alive = false; v.deaths++; v.back = now + RESPAWN; v.wait = RESPAWN; a.kills++; two = this.s.bounty === id; a.pts += two ? 2 : 1;
        // Wie sehenswert war das? Der beste Abschuss läuft am Ende bei allen
        a.run = (a.run || []).filter((t) => now - t < 10000); const v2 = gear === 'nade' ? 0.5 : 1 + (zone === 'head' ? 2 : 0) + a.run.length * 2 + (two ? 2 : 0) + (w === 'sniper' ? 1 : 0) + (a.hp <= a.max * 0.3 ? 1 : 0); a.run.push(now);
        if (!this.s.best || v2 > this.s.best.v) { this.s.best = { by: from, id, v: v2, a: a.name, b: v.name }; top = true; }
        if (a.boss && a.alive) a.hp = Math.min(a.max, a.hp + BOSS_HEAL);
        if (this.s.mode === 'lms' && --v.lives <= 0) { v.out = true; v.gone = now; } if (v.boss) v.out = true;
      }
      this.event({ k: 'hit', by: from, id, dmg, zone: zone || 'body', hp: v.hp, kill, gear, h: k, hd, top, two, run: kill ? a.run.length : 0 });
    }
    this.decide();
    this.s.bounty = leader(this.s); this.push();
  }
  // Ist die Runde vorzeitig entschieden?
  decide() {
    const s = this.s; if (s.phase !== 'play') return false; const on = Object.entries(s.players).filter(([, p]) => p.on), boss = on.find(([, p]) => p.boss); let win = null;
    if (s.mode === 'lms') { const l = on.filter(([, p]) => !p.out); if (l.length <= 1) win = l[0]?.[0] || 'none'; }
    if (s.mode === 'boss') { if (!boss || boss[1].out) win = 'hunters'; else if (on.length < 2 || boss[1].kills >= s.goal) win = 'boss'; }
    if (!win) return false; s.win = win; s.phase = 'over'; this.end = Date.now() + 3500; return true; // kurz stehen lassen, damit man den letzten Treffer sieht
  }
  start() {
    const s = this.s;
    for (const [id, p] of Object.entries(this.s.players)) { if (!p.on) { delete this.s.players[id]; continue; } Object.assign(p, { hp: HP, alive: true, kills: 0, pts: 0, run: [], rev: false, deaths: 0, safe: 0, hurt: 0, max: HP, boss: false, out: false, gone: 0, lives: s.mode === 'lms' ? LIVES : 0 }); }
    s.win = s.best = s.bounty = null; const ids = Object.keys(s.players);
    if (s.mode === 'boss') { // reihum: wer am seltensten Boss war
      const low = Math.min(...ids.map((i) => this.turns[i] || 0)), pool = ids.filter((i) => (this.turns[i] || 0) === low), b = pool[Math.floor(Math.random() * pool.length)], n = ids.length - 1;
      this.turns[b] = low + 1; Object.assign(s.players[b], { boss: true, max: BOSS_HP * n, hp: BOSS_HP * n }); s.goal = BOSS_KILLS * n;
    }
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
      if (!p.alive && p.out) p.wait = 0;
      else if (!p.alive) { p.wait = Math.max(0, p.back - now); if (!p.wait) { p.alive = true; p.hp = p.max; p.safe = now + PROTECT; this.event({ k: 'back', id }); } }
      else if (!p.boss && p.hp < HP && now - (p.hurt || 0) > REGEN_AFTER) p.hp = Math.min(HP, p.hp + REGEN / 2);
    }
    if (s.phase === 'play') s.bounty = leader(s); if (this.decide()) this.push();
    if (this.end && now >= this.end) {
      if (s.phase === 'ready') { s.phase = 'play'; this.end = now + s.mins * 60000; for (const p of Object.values(s.players)) p.safe = 0; }
      else if (s.phase === 'play' || s.phase === 'over') { if (!s.win && s.mode === 'boss') s.win = 'boss'; s.phase = 'end'; this.end = 0; }
      this.push(); this.k = 0; return;
    }
    if (++this.k % 2 || s.phase === 'play') this.push();
  }
  close() { clearInterval(this.iv); }
}
