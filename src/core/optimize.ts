import type { Card, Deck } from './types';
import { atLeast } from './prob';
import { relations } from './relations';
import { named, limitOf, zoneFor } from './deck';

export interface Change { remove: number | null; add: number; qty: number; reason: string; synergy: string; pros: string; cons: string; effect: string }

/** Candidatas reales y legales: relacionadas con las cartas del mazo y, si se pide, solo de la colección. */
export function candidates(deck: Deck, byId: Map<number, Card>, all: Card[], owned?: Set<number>, limit = 40): Card[] {
  const score = new Map<number, number>();
  for (const id of [...new Set(deck.main)].slice(0, 25)) {
    const c = byId.get(id); if (!c) continue;
    for (const r of relations(c, all)) if (r.group === 'direct' || r.group === 'archetype') score.set(r.card.id, (score.get(r.card.id) ?? 0) + (r.group === 'direct' ? 2 : 1));
  }
  return [...score].sort((a, b) => b[1] - a[1]).map(([id]) => byId.get(id)!)
    .filter((c) => zoneFor(c) === 'main' && named(deck, c) < limitOf(c) && (!owned || owned.has(c.id))).slice(0, limit);
}

/** Descarta cualquier cambio que use cartas inexistentes, ilegales o que no estén en la lista enviada. */
export function validateChanges(raw: unknown, deck: Deck, byId: Map<number, Card>, pool: Card[], keep: number[] = []): Change[] {
  if (!Array.isArray(raw)) return [];
  const ok = new Set(pool.map((c) => c.id)), out: Change[] = [];
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 500) : 'No indicado');
  for (const x of raw as any[]) {
    const add = byId.get(Number(x?.add)), qty = Math.min(3, Math.max(1, Math.trunc(Number(x?.qty)) || 1));
    const remove = x?.remove == null ? null : Number(x.remove);
    if (!add || !ok.has(add.id) || named(deck, add) + qty > limitOf(add)) continue;
    if (remove !== null && (keep.includes(remove) || deck.main.filter((i) => i === remove).length < qty)) continue;
    if (remove === null && deck.main.length + qty > 60) continue;
    out.push({ add: add.id, remove, qty, reason: text(x.reason), synergy: text(x.synergy), pros: text(x.pros), cons: text(x.cons), effect: text(x.effect) });
  }
  return out;
}
export function applyChange(deck: Deck, c: Change): Deck {
  const main = [...deck.main];
  if (c.remove !== null) for (let i = 0; i < c.qty; i++) main.splice(main.lastIndexOf(c.remove), 1);
  for (let i = 0; i < c.qty; i++) main.push(c.add);
  return { ...deck, main, updated: Date.now() };
}

/** Sugerencias matemáticas: cuánto cambia abrir un starter al sustituir una carta sin función por otra copia. */
export function mathSuggestions(deck: Deck, byId: Map<number, Card>) {
  const N = deck.main.length, S = deck.main.filter((i) => deck.roles[i]?.includes('starter')).length;
  if (N < 40 || !S) return [];
  const before = atLeast(N, S, 5);
  return [...new Set(deck.main)].filter((i) => deck.roles[i]?.includes('starter') && byId.get(i) && named(deck, byId.get(i)!) < limitOf(byId.get(i)!))
    .map((i) => ({ id: i, before, swap: atLeast(N, S + 1, 5), grow: atLeast(N + 1, S + 1, 5) }));
}
