export const HP = 500, RESPAWN = 8000, PROTECT = 2500, REGEN_AFTER = 7000, REGEN = 25, MAX = 8;
export const COLORS = ['#ffd23f', '#3ec6ff', '#ff6bb5', '#7be05a', '#ffffff', '#b98cff', '#ff8a3d', '#35e0c2'];
export const TEAMS = [{ name: 'Gelb', color: '#ffd23f' }, { name: 'Blau', color: '#3ec6ff' }];
export const WEAPONS = {
  pistol: { name: 'Pistole', note: 'Treffsicher, Munition ohne Ende', dmg: 50, mag: 12, gap: 260, reload: 1100, zoom: 1.6, inf: true, kick: 1 },
  smg: { name: 'Sturm', note: 'Dauerfeuer, streut aus der Hüfte', dmg: 25, mag: 30, gap: 105, reload: 1700, zoom: 1.5, auto: true, spread: 0.018, mags: 4, kick: 0.6 },
  shotgun: { name: 'Schrot', note: 'Acht Kugeln, stark aus der Nähe', dmg: 30, mag: 6, gap: 800, reload: 2100, zoom: 1.25, pellets: 8, spread: 0.07, mags: 4, kick: 2.2 },
  sniper: { name: 'Fern', note: 'Vierfach-Zoom, ein Schuss sitzt', dmg: 200, mag: 5, gap: 1200, reload: 2300, zoom: 4, mags: 3, kick: 2.6 },
};
export const ZONE = { head: 2, body: 1, limb: 0.5 };
