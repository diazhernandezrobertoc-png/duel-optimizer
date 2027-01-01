// «Adivina la carta»: comparar, descartar y dar pistas. Lo usan el servidor y la pantalla para que siempre digan lo mismo.
// Carta: [id, nombre, clase, atributo, tipo, nivel, atk, def, arquetipos]
export const TRIES = 8, HINTS = 3;
const KEYS = ['frame', 'attr', 'race', 'level', 'atk', 'def'], cmp = (v, t) => (v === t ? '=' : v < t ? '+' : '-');
/** Resultado de probar `g` cuando la escondida es `c`. «+» significa que la escondida tiene más. */
export function compare(g, c) {
  const ok = g[0] === c[0], r = { id: g[0], name: g[1] };
  KEYS.forEach((k, i) => { const v = g[i + 2], t = c[i + 2]; r[k] = [v, i < 3 ? (v === t ? '=' : 'x') : cmp(v, t)]; });
  r.arch = ok || g[8].some((a) => c[8].includes(a)) ? '=' : 'x'; r.ok = ok; return r;
}
const first = (c) => [...c[1]][0], words = (c) => c[1].split(/\s+/).length;
/** Cartas que siguen siendo posibles con lo que ya se sabe. `known`: { hint, words } que se dan solas al cuarto y sexto intento. */
export function remaining(pool, rows, hints, known = {}) {
  const byId = new Map(pool.map((c) => [c[0], c]));
  return pool.filter((c) => rows.every((r) => c[0] !== r.id && KEYS.every((k, i) => { const [v, m] = r[k], t = c[i + 2]; return m === 'x' ? t !== v : (i < 3 ? (v === t ? '=' : 'x') : cmp(v, t)) === m; }) && (!byId.has(r.id) || byId.get(r.id)[8].some((a) => c[8].includes(a)) === (r.arch === '=')))
    && hints.every((h) => (h.hint === 'letter' ? first(c) : c[KEYS.indexOf(h.hint) + 2]) === h.v) && (!known.hint || first(c) === known.hint) && (!known.words || words(c) === known.words));
}
/** Siguiente pista útil: algo que la persona todavía no sepa. */
export function nextHint(c, rows, hints) {
  if (hints.length >= HINTS) return null;
  const k = [...KEYS.slice(0, 4), 'letter', 'atk', 'def'].find((x) => !hints.some((h) => h.hint === x) && (x === 'letter' ? rows.length < 4 : !rows.some((r) => r[x][1] === '=')));
  return k ? { hint: k, v: k === 'letter' ? first(c) : c[KEYS.indexOf(k) + 2] } : null;
}
export const letterOf = first, wordsOf = words;
