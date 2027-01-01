/* Lógica de DUEL ARENA: un duelo presencial entre dos personas. */

/** Nombres tal y como aparecen en el reglamento oficial en español (v9), con una explicación breve. */
export const PHASES: [string, string][] = [
  ['Draw Phase', 'Robo'], ['Standby Phase', 'Efectos de mantenimiento'], ['Main Phase 1', 'Invocaciones, activaciones y colocar cartas'],
  ['Battle Phase', 'Ataques'], ['Main Phase 2', 'Después de atacar'], ['End Phase', 'Final del turno'],
];
export const START_LP = 8000;

export interface Counter { id: string; name: string; n: number }
export interface Board { lp: [number, number]; turn: number; active: 0 | 1; phase: number; counters: Counter[] }
export interface Arena extends Board { names: [string, string]; log: string[]; past: Board[]; timer: Timer }
export interface Timer { total: number; left: number; end: number | null }
export interface Duel { id: string; ts: number; names: [string, string]; lp: [number, number]; turns: number }

export const newArena = (names: [string, string] = ['Jugador 1', 'Jugador 2'], minutes = 40): Arena =>
  ({ names, lp: [START_LP, START_LP], turn: 1, active: 0, phase: 0, counters: [], log: [], past: [], timer: { total: minutes * 60000, left: minutes * 60000, end: null } });

const board = (a: Board): Board => ({ lp: [...a.lp], turn: a.turn, active: a.active, phase: a.phase, counters: a.counters.map((c) => ({ ...c })) });
/** Aplica un cambio y recuerda cómo estaba para poder deshacerlo. */
function change(a: Arena, next: Partial<Board>, text?: string): Arena {
  return { ...a, ...next, past: [...a.past, board(a)].slice(-100), log: text ? [...a.log, `T${a.turn} · ${text}`].slice(-100) : [...a.log, ''].slice(-100) };
}

export function setLp(a: Arena, p: 0 | 1, value: number): Arena {
  const v = Math.max(0, Math.min(999999, Math.round(value)));
  if (!Number.isFinite(v) || v === a.lp[p]) return a;
  const lp = [...a.lp] as [number, number];
  const d = v - lp[p]; lp[p] = v;
  return change(a, { lp }, `${a.names[p]}: ${d > 0 ? '+' : '−'}${Math.abs(d)} → ${v} LP`);
}
export const damage = (a: Arena, p: 0 | 1, n: number) => (n > 0 ? setLp(a, p, a.lp[p] - n) : a);
export const heal = (a: Arena, p: 0 | 1, n: number) => (n > 0 ? setLp(a, p, a.lp[p] + n) : a);
export const halve = (a: Arena, p: 0 | 1) => setLp(a, p, Math.ceil(a.lp[p] / 2));

export const setPhase = (a: Arena, phase: number) => (phase === a.phase ? a : change(a, { phase }));
export const endTurn = (a: Arena) => change(a, { turn: a.turn + 1, active: a.active ? 0 : 1, phase: 0 }, `turno de ${a.names[a.active ? 0 : 1]}`);
export const nextPhase = (a: Arena) => (a.phase < PHASES.length - 1 ? setPhase(a, a.phase + 1) : endTurn(a));

export const addCounter = (a: Arena, id: string, name: string) => change(a, { counters: [...a.counters, { id, name: name.trim().slice(0, 30) || 'Contador', n: 1 }] });
export const bumpCounter = (a: Arena, id: string, d: number) => change(a, { counters: a.counters.map((c) => (c.id === id ? { ...c, n: Math.max(0, c.n + d) } : c)) });
export const dropCounter = (a: Arena, id: string) => change(a, { counters: a.counters.filter((c) => c.id !== id) });

export function undo(a: Arena): Arena {
  const prev = a.past[a.past.length - 1];
  return prev ? { ...a, ...board(prev), past: a.past.slice(0, -1), log: a.log.slice(0, -1) } : a;
}

/* El temporizador se guarda como hora de fin: sigue contando aunque se cierre la app. */
export const remaining = (t: Timer, now: number) => Math.max(0, t.end ? t.end - now : t.left);
export const startTimer = (t: Timer, now: number): Timer => (t.end || t.left <= 0 ? t : { ...t, end: now + t.left });
export const pauseTimer = (t: Timer, now: number): Timer => ({ ...t, left: remaining(t, now), end: null });
export const clock = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Número entero entre 1 y `sides`, sin favorecer ninguno. */
export function roll(sides: number): number {
  const limit = Math.floor(0x100000000 / sides) * sides, x = new Uint32Array(1);
  do crypto.getRandomValues(x); while (x[0] >= limit);
  return (x[0] % sides) + 1;
}
