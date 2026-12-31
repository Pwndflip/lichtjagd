export const GRID = 64, CODE = [null, 'head', 'body', 'limb']; // Trefferkarte um jede Person: 64 x 64 Felder
// Welche Zone liegt an diesem Punkt? x, y als Anteil des Kamerabilds
export function zoneAt(p, x, y) {
  if (!p.grid) { const [a, b, c, d] = p.box; return x > a + c * 0.18 && x < a + c * 0.82 && y > b + d * 0.09 && y < b + d * 0.91 ? 'body' : null; }
  const i = Math.floor(((x - p.area[0]) / p.area[2]) * GRID), j = Math.floor(((y - p.area[1]) / p.area[3]) * GRID);
  return i < 0 || j < 0 || i >= GRID || j >= GRID ? null : CODE[p.grid[j * GRID + i]];
}
