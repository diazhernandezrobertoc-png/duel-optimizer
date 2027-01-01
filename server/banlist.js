// Lista oficial de Konami Europa (TCG, formato Avanzado). La usan el servidor y el importador: una sola forma de validarla.
export const OFFICIAL = 'https://www.yugioh-card.com/eu/_data/fllists/current.json', PAGE = 'https://www.yugioh-card.com/eu/es/play/forbidden-and-limited-list/';
const text = (s) => String(s ?? '').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
/** Lee el archivo oficial y lanza un error si algo no cuadra. Nunca completa ni supone datos. */
export function readOfficial(raw) {
  const m = String(raw?.from ?? '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (!m) throw new Error('sin fecha de entrada en vigor');
  const date = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; if (new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date) throw new Error('fecha imposible');
  const limits = {}, names = {}, sizes = [];
  for (const k of ['0', '1', '2']) { const list = raw[k]; if (!Array.isArray(list)) throw new Error('falta un bloque de la lista'); sizes.push(list.length);
    for (const c of list) { const id = Number(c?.cid); if (!Number.isInteger(id) || id < 1 || !text(c.nameeng)) throw new Error('carta sin identificar'); if (id in limits) throw new Error('carta repetida: ' + text(c.nameeng)); limits[id] = Number(k); names[id] = [text(c.nameeng), text(c.namespa)]; } }
  if (sizes[0] < 50 || sizes[0] > 500 || sizes[1] < 20 || sizes[1] > 400 || sizes[2] > 200) throw new Error('tamaño de lista inesperado: ' + sizes.join('/'));
  return { date, limits, names, sizes };
}
/** Una lista más antigua que la guardada, o con demasiados cambios de golpe, no se publica sola. */
export function compare(old, next) {
  if (!old) return { changes: [], error: '' };
  const ids = new Set([...Object.keys(old.limits), ...Object.keys(next.limits)]), changes = [...ids].filter((k) => old.limits[k] !== next.limits[k]).map((k) => ({ id: +k, name: next.names?.[k]?.[1] || next.names?.[k]?.[0] || old.names?.[k]?.[1] || old.names?.[k]?.[0] || k, from: old.limits[k] ?? 3, to: next.limits[k] ?? 3 }));
  return { changes, error: next.date < old.date ? `la fuente da una lista anterior (${next.date})` : changes.length > 150 ? `${changes.length} cambios de golpe` : '' };
}
