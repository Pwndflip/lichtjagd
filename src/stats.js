// Statistik über alle Runden. Jedes Handy führt die eigene und schickt sie den anderen im Raum, die sie sich merken.
const KEY = 'lj-stats', F = ['rounds', 'wins', 'kills', 'deaths', 'shots', 'hits', 'solo'];
let all = {}; try { all = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch {} };
export const RANKS = [[0, 'Rekrut'], [150, 'Jäger'], [400, 'Schütze'], [900, 'Scharfschütze'], [1800, 'Veteran'], [3500, 'Elite'], [7000, 'Legende']];
export const xp = (s) => (s ? s.rounds * 20 + s.kills * 10 + s.wins * 50 + (s.solo || 0) : 0);
export const rank = (s) => RANKS.filter(([n]) => xp(s) >= n).at(-1)[1];
export const nextRank = (s) => RANKS.find(([n]) => xp(s) < n);
export const quote = (s) => (s?.shots ? Math.round((Math.min(s.hits, s.shots) / s.shots) * 100) : null);
export const stats = {
  get: (id) => all[id],
  list: () => Object.entries(all).filter(([, s]) => s.rounds || s.solo).sort((a, b) => xp(b[1]) - xp(a[1])),
  // key verhindert, dass eine Runde nach dem Neuladen doppelt zählt
  add(id, name, d, key) { const s = all[id] ||= Object.fromEntries(F.map((k) => [k, 0])); if (key && s.key === key) return false; if (key) s.key = key; s.name = name; s.at = Date.now(); for (const k of F) s[k] = (s[k] || 0) + (d[k] || 0); save(); return true; },
  take(id, name, m) { // Stand eines anderen: nur gültige Zahlen und nie rückwärts
    if (!m || typeof m !== 'object') return false; const n = {}; m = { solo: 0, ...m }; for (const k of F) { if (!Number.isInteger(m[k]) || m[k] < 0 || m[k] > 1e7) return false; n[k] = m[k]; }
    const o = all[id]; if (o && (o.rounds > n.rounds || (o.solo || 0) > n.solo || (o.rounds === n.rounds && (o.solo || 0) === n.solo && o.name === name))) return false; all[id] = { ...n, name: String(name).slice(0, 12), at: Date.now() };
    const e = Object.entries(all).sort((a, b) => b[1].at - a[1].at); if (e.length > 60) all = Object.fromEntries(e.slice(0, 60)); save(); return true;
  },
  mine: (id) => { const s = all[id]; return s && Object.fromEntries(F.map((k) => [k, s[k] || 0])); },
};
