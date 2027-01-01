// Emparejamientos y clasificación. Tabla de rondas y desempates según la política de torneos de KONAMI Europa 2.5 (págs. 24 y 46).
export const roundsFor = (n) => (n <= 8 ? 3 : n <= 16 ? 4 : n <= 32 ? 5 : n <= 64 ? 6 : n <= 128 ? 7 : n <= 256 ? 8 : 9);
export const cutFor = (n) => (n <= 8 ? 0 : n <= 32 ? 4 : 8);
/** Resultado de una mesa para cada jugador: 1 gana, 0 pierde. Sin ganador, los dos pierden. */
const won = (m, id) => (m.b === null ? 1 : (m.a === id ? m.sa > m.sb : m.sb > m.sa) ? 1 : 0);
export function standings(players, matches) {
  const swiss = matches.filter((m) => m.phase === 'S' && m.status === 'done'), rows = new Map(players.map((p) => [p.id, { ...p, points: 0, wins: 0, losses: 0, played: 0, rivals: [], lost: 0 }]));
  for (const m of swiss) for (const id of [m.a, m.b]) { const r = id !== null && rows.get(id); if (!r) continue; const w = won(m, id); r.played++; r.points += w * 3; if (w) r.wins++; else { r.losses++; r.lost += m.round * m.round; } if (m.b !== null) r.rivals.push(id === m.a ? m.b : m.a); }
  const pct = (r) => (r && r.played ? (r.wins / r.played) * 100 : 0), avg = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0), cut = (x) => Math.round(x * 10) / 10;
  for (const r of rows.values()) r.omw = avg(r.rivals.map((id) => pct(rows.get(id)))); for (const r of rows.values()) r.oomw = avg(r.rivals.map((id) => rows.get(id)?.omw ?? 0));
  return [...rows.values()].map((r) => ({ id: r.id, name: r.name, user: r.user_id, status: r.status, points: r.points, wins: r.wins, losses: r.losses, omw: cut(r.omw), oomw: cut(r.oomw), lost: r.lost })).sort((a, b) => b.points - a.points || b.omw - a.omw || b.oomw - a.oomw || b.lost - a.lost || a.name.localeCompare(b.name)).map((r, i) => ({ ...r, rank: i + 1 }));
}
/** Suizo: por puntos, al azar dentro de cada grupo y sin repetir rival mientras sea posible. */
export function pairSwiss(players, matches, random = Math.random) {
  const met = new Map(), bye = new Set(); for (const m of matches) { if (m.phase !== 'S') continue; if (m.b === null) { bye.add(m.a); continue; } for (const [x, y] of [[m.a, m.b], [m.b, m.a]]) { if (!met.has(x)) met.set(x, new Set()); met.get(x).add(y); } }
  const points = new Map(standings(players, matches).map((r) => [r.id, r.points])), list = players.filter((p) => p.status === 'in').map((p) => ({ id: p.id, k: points.get(p.id) ?? 0, r: random() })).sort((a, b) => b.k - a.k || a.r - b.r).map((p) => p.id), out = [];
  let free = null; if (list.length % 2) { let i = list.length - 1; while (i >= 0 && bye.has(list[i])) i--; free = list.splice(i < 0 ? list.length - 1 : i, 1)[0]; }
  let budget = 20000;
  const solve = (rest) => { if (!rest.length) return []; if (budget-- < 0) return null; const [a, ...others] = rest; for (let i = 0; i < others.length; i++) if (!met.get(a)?.has(others[i])) { const tail = solve([...others.slice(0, i), ...others.slice(i + 1)]); if (tail) return [[a, others[i]], ...tail]; } return null; };
  const pairs = solve(list) ?? list.reduce((acc, id, i) => (i % 2 ? (acc.at(-1).push(id), acc) : [...acc, [id]]), []); out.push(...pairs); if (free !== null) out.push([free, null]); return out;
}
/** Cuadro eliminatorio: 1.º contra último, y así. Si no es potencia de dos, pasan directos los mejores. */
export function bracket(seeds) { let size = 2; while (size < seeds.length) size *= 2; let order = [1, 2]; while (order.length < size) { const n = order.length * 2 + 1; order = order.flatMap((x) => [x, n - x]); } const at = (k) => seeds[k - 1] ?? null, out = []; for (let i = 0; i < size; i += 2) { const a = at(order[i]), b = at(order[i + 1]); out.push(a === null ? [b, null] : [a, b]); } return out; }
export const nextBracket = (ms) => { const w = [...ms].sort((a, b) => a.tbl - b.tbl).map((m) => (m.b === null || m.sa > m.sb ? m.a : m.b)), out = []; for (let i = 0; i < w.length; i += 2) out.push([w[i], w[i + 1] ?? null]); return out; };
