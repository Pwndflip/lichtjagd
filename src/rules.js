export const HP = 500, RESPAWN = 10000, PROTECT = 3000, REGEN_AFTER = 7000, REGEN = 25, MAX = 8;
export const COLORS = ['#ffd23f', '#3ec6ff', '#ff6bb5', '#7be05a', '#ffffff', '#b98cff', '#ff8a3d', '#35e0c2'];
export const TEAMS = [{ name: 'Gelb', color: '#ffd23f' }, { name: 'Blau', color: '#3ec6ff' }];
export const WEAPONS = {
  pistol: { name: 'Pistole', note: 'Treffsicher, Munition ohne Ende', dmg: 50, mag: 12, gap: 260, reload: 1100, zoom: 1.6, inf: true, kick: 1 },
  smg: { name: 'Sturm', note: 'Dauerfeuer, streut aus der Hüfte', dmg: 25, mag: 30, gap: 105, reload: 1700, zoom: 1.5, auto: true, spread: 0.018, mags: 4, kick: 0.6 },
  shotgun: { name: 'Schrot', note: 'Acht Kugeln, stark aus der Nähe', dmg: 30, mag: 6, gap: 800, reload: 2100, zoom: 1.25, pellets: 8, spread: 0.07, mags: 4, kick: 2.2 },
  sniper: { name: 'Fern', note: 'Vierfach-Zoom, ein Schuss sitzt', dmg: 200, mag: 5, gap: 1200, reload: 2300, zoom: 4, mags: 3, kick: 2.6 },
};
export const ZONE = { head: 2, body: 1, limb: 0.5 };
// Modi mit festen Regeln
export const LIVES = 3, BOSS_HP = 600, BOSS_HEAL = 150, BOSS_KILLS = 3; // Boss: Leben und Abschussziel je Gegner
export const MODES = {
  ffa: { name: 'Jeder gegen jeden', min: 2, rule: 'Jeder Abschuss gibt einen Punkt. Wer am Ende die meisten Punkte hat, gewinnt. Wer allein führt, trägt ab 2 Punkten das Kopfgeld: Ihn auszuschalten bringt doppelte Punkte. Bei Gleichstand gewinnt, wer seltener raus war.' },
  team: { name: 'Zwei Teams', min: 2, rule: 'Jeder Abschuss gibt einen Punkt, das Team mit den meisten gewinnt. Wer allein führt, trägt ab 2 Punkten das Kopfgeld: Ihn auszuschalten bringt doppelte Punkte. Das eigene Team kannst du nicht treffen.' },
  lms: { name: 'Letzter Überlebender', min: 2, rule: 'Jeder hat 3 Leben. Wer alle verliert, ist raus. Der Letzte gewinnt. Ist die Zeit um, zählen übrige Leben, dann Abschüsse.' },
  boss: { name: 'Einer gegen alle', min: 3, rule: 'Ein Spieler ist der Boss, jede Runde ein anderer. Er hat nur ein Leben, aber 600 Lebenspunkte pro Gegner, und jeder Abschuss heilt ihn um 150. Er gewinnt mit 3 Abschüssen pro Gegner oder wenn er bis zum Ende durchhält. Alle anderen kommen wieder und gewinnen, wenn der Boss fällt.' },
};
// Dürfen sich a und b nicht treffen?
export const allies = (s, a, b) => (s.mode === 'team' ? a.team === b.team : s.mode === 'boss' ? !a.boss && !b.boss : false);
export const order = (s) => ([, a], [, b]) => (s.mode === 'lms' ? (b.lives || 0) - (a.lives || 0) || (b.gone || 0) - (a.gone || 0) : 0) || (b.pts || 0) - (a.pts || 0) || b.kills - a.kills || a.deaths - b.deaths;
// Kopfgeld: wer allein führt und mindestens 2 Punkte hat
export function leader(s) { if (s.mode !== 'ffa' && s.mode !== 'team') return null; const r = Object.entries(s.players).filter(([, p]) => p.on).sort((a, b) => b[1].pts - a[1].pts); return r.length > 1 && r[0][1].pts >= 2 && r[0][1].pts > r[1][1].pts ? r[0][0] : null; }
