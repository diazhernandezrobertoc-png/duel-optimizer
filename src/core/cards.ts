import type { Card } from './types';

/** Reconstruye las cartas a partir del catálogo compacto generado por scripts/import.mjs. */
export function unpack(file: any): Card[] {
  return groupByName(file.cards.map((c: any) => ({ ...c, sets: c.sets.map(([lang, code, n, r, cm]: [string, string, number, number, [string, number][]?]) => ({ lang, code, name: file.setNames[n], rarity: file.rarities[r], cm: cm ?? [] })) })));
}
/** «This card's name is always treated as "X"»: comparte con X el máximo de copias. */
export function groupByName(cards: Card[]): Card[] {
  const name = (c: Card) => c.desc.match(/This card's name is always treated as "([^"]+)"/)?.[1] ?? c.name;
  const groups = new Map<string, Card[]>();
  for (const c of cards) { const k = name(c), g = groups.get(k); if (g) g.push(c); else groups.set(k, [c]); }
  for (const g of groups.values()) if (g.length > 1) { const ids = g.map((c) => c.id); for (const c of g) c.same = ids; }
  return cards;
}
export const ES_STATUS = { oficial: 'Verificado oficialmente', secundaria: 'Fuente secundaria', pendiente: 'Pendiente de verificación' };
export const cardmarketUrl = (query: string) => `https://www.cardmarket.com/es/YuGiOh/Products/Search?searchString=${encodeURIComponent(query)}`;

export const isToken = (c: Card) => c.frame === 'token' || c.frame === 'skill';
export const isExtra = (c: Card) => /^(fusion|synchro|xyz|link)/.test(c.frame);
export const kind = (c: Card): 'monster' | 'spell' | 'trap' =>
  c.frame === 'spell' ? 'spell' : c.frame === 'trap' ? 'trap' : 'monster';
export const displayName = (c: Card) => c.nameEs ?? c.name;

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export interface Filters {
  q?: string; effect?: string; archetype?: string; kind?: string; frame?: string;
  attribute?: string; race?: string; level?: number; atkMin?: number; defMin?: number;
}
export function search(cards: Card[], f: Filters, limit = 60): Card[] {
  const q = fold(f.q ?? ''), e = fold(f.effect ?? ''), a = fold(f.archetype ?? ''), r = fold(f.race ?? '');
  const out: Card[] = [];
  for (const c of cards) {
    if (q && !fold(c.name).includes(q) && !fold(c.nameEs ?? '').includes(q)) continue;
    if (e && !fold(c.desc + ' ' + (c.textEs ?? '')).includes(e)) continue;
    if (a && !c.archetypes.some((x) => fold(x).includes(a))) continue;
    if (r && !fold(c.race).includes(r)) continue;
    if (f.kind && kind(c) !== f.kind) continue;
    if (f.frame && !c.frame.includes(f.frame)) continue;
    if (f.attribute && c.attribute !== f.attribute) continue;
    if (f.level != null && c.level !== f.level) continue;
    if (f.atkMin != null && !((c.atk ?? -1) >= f.atkMin)) continue;
    if (f.defMin != null && !((c.def ?? -1) >= f.defMin)) continue;
    out.push(c);
  }
  out.sort((x, y) => Number(fold(y.name) === q) - Number(fold(x.name) === q) || x.name.localeCompare(y.name));
  return out.slice(0, limit);
}

/** Enlace directo por idProduct. El formato no se ha podido comprobar contra la web. */
export const productUrl = (id: number) => `https://www.cardmarket.com/es/YuGiOh/Products?idProduct=${id}`;
