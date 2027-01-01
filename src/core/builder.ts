import type { Card, Deck, Result } from './types';
import { relations, directReason } from './relations';
import { emptyDeck, add, addError, zoneFor, limitOf } from './deck';
import { suggestRoles } from './analyze';
import { staples } from './advisor';
import { LINES, namesIn } from './playbook';

/** Selección editorial de genéricas habituales. NO son datos de torneos. */
export const GENERICS = ['Ash Blossom & Joyous Spring', 'Infinite Impermanence', 'Effect Veiler', 'Nibiru, the Primal Being', 'Ghost Ogre & Snow Rabbit',
  'Ghost Belle & Haunted Mansion', 'Droll & Lock Bird', 'Forbidden Droplet', "Harpie's Feather Duster", 'Lightning Storm', 'Dark Ruler No More', 'Evenly Matched'];
export interface Pick { id: number; qty: number; zone: 'main' | 'extra'; reason: string }

export function buildDeck(seeds: Card[], all: Card[], meta: Result[] = []) {
  const byId = new Map(all.map((c) => [c.id, c]));
  // Si las cartas elegidas están en una lista real del meta, se parte de esa lista.
  const generic = staples(meta, byId);
  const real = seeds.every((s) => !generic.has(s.id)) ? meta.find((r) => seeds.every((s) => r.main.includes(s.id) || r.extra.includes(s.id))) : undefined;
  if (real) {
    const deck: Deck = { ...emptyDeck(`${real.archetype} (${real.tournament} ${real.place})`.slice(0, 80)), main: [...real.main], extra: [...real.extra], side: [...real.side] };
    deck.roles = Object.fromEntries(deck.main.map((id) => [id, suggestRoles(byId.get(id)!)]));
    const picks: Pick[] = (['main', 'extra'] as const).flatMap((zone) => [...new Set(real[zone])].map((id) => ({
      id, zone, qty: real[zone].filter((x) => x === id).length, reason: `Lista real de ${real.player}, ${real.place} en ${real.tournament} (${real.date}).` })));
    return { deck, picks, engine: deck.main.length, real };
  }
  const found = new Map<number, { card: Card; score: number; reason: string; direct: boolean }>();
  for (const seed of seeds)
    for (const r of relations(seed, all)) {
      // Solo interacciones por texto o arquetipo; las coincidencias genéricas no entran.
      const direct = r.strength === 'name';
      const arch = !!r.groups.archetype;
      const mention = r.strength === 'series';
      if (!(direct || arch || mention) || limitOf(r.card) === 0) continue;
      const roles = suggestRoles(r.card), why = Object.values(r.groups);
      const score = (direct ? 10 : arch ? 5 : 3) + Math.min(3, why.length - 1) + (roles.includes('starter') ? 4 : 0) + (roles.includes('extender') ? 2 : 0)
        - ((r.card.level ?? 0) >= 7 && zoneFor(r.card) === 'main' && !roles.length ? 3 : 0);
      const old = found.get(r.card.id);
      if (old) { old.score += score; old.direct ||= direct; }
      else found.set(r.card.id, { card: r.card, score, direct, reason: `Con ${seed.nameEs ?? seed.name}: ${why[0]}` });
    }
  let deck: Deck = emptyDeck(('Mazo de ' + seeds.map((s) => s.nameEs ?? s.name).join(' + ')).slice(0, 80));
  const picks: Pick[] = [];
  const put = (card: Card, qty: number, reason: string, max = 40) => {
    const zone = zoneFor(card) as 'main' | 'extra';
    let n = 0;
    while (n < qty && !(zone === 'main' && deck.main.length >= max) && !addError(deck, card, zone)) { deck = add(deck, card, zone); n++; }
    if (n) picks.push({ id: card.id, qty: n, zone, reason });
  };
  for (const s of seeds) put(s, zoneFor(s) === 'extra' ? 2 : 3, 'Carta elegida por ti.');
  // Primero las piezas de la jugada publicada de esas cartas, para poder montarla.
  const line = LINES.find((l) => seeds.some((s) => l.seed.includes(s.name)));
  if (line) for (const n of namesIn(line)) {
    const c = all.find((x) => x.name === n);
    if (c) put(c, line.start.includes(n) ? 3 : 1, `Pieza de la jugada «${line.title}».`);
  }
  const ranked = [...found.values()].filter((x) => !seeds.some((s) => s.id === x.card.id) && !picks.some((p) => p.id === x.card.id))
    .sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name));
  for (const x of ranked) {
    if (zoneFor(x.card) === 'extra') {
      // Solo monstruos del Extra Deck ligados a las cartas elegidas o a su arquetipo.
      if (deck.extra.length < 15) put(x.card, 1, x.reason);
    } else {
      const starter = suggestRoles(x.card).includes('starter');
      put(x.card, starter ? 3 : x.direct ? 2 : 1, x.reason, 28);
    }
  }
  const engine = deck.main.length;
  for (const [id, n] of generic) { const c = byId.get(id)!; if (zoneFor(c) === 'main') put(c, 3, `Genérica del meta: está en ${n} de ${meta.length} listas registradas.`); }
  for (const n of GENERICS) { const c = all.find((x) => x.name === n); if (c) put(c, 3, 'Genérica habitual (selección de la app, no datos de torneos).'); }
  deck.roles = Object.fromEntries(deck.main.map((id) => [id, suggestRoles(byId.get(id)!)]));
  return { deck, picks, engine, real: undefined as Result | undefined };
}
export { directReason };
