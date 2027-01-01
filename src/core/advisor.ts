import type { Card, Deck, Result } from './types';
import { relations, directReason } from './relations';
import { suggestRoles, searchLinks } from './analyze';
import { copies, limitOf, zoneFor } from './deck';

const uniq = <T>(a: T[]) => [...new Set(a)];
const count = (a: number[], id: number) => a.filter((x) => x === id).length;

/** Cartas sin arquetipo presentes en 3 o más listas reales (Main o Side). */
export function staples(meta: Result[], byId: Map<number, Card>) {
  const n = new Map<number, number>();
  for (const r of meta) for (const id of uniq([...r.main, ...r.side])) n.set(id, (n.get(id) ?? 0) + 1);
  return new Map([...n].filter(([id, k]) => k >= 3 && byId.get(id) && !byId.get(id)!.archetypes.length && limitOf(byId.get(id)!) > 0).sort((a, b) => b[1] - a[1]));
}

/** Listas del meta que comparten motor con el mazo. */
export function matchMeta(deck: Deck, meta: Result[], byId: Map<number, Card>) {
  const generic = staples(meta, byId);
  const mine = uniq([...deck.main, ...deck.extra]).filter((id) => !generic.has(id));
  const scored = meta.map((r) => { const l = new Set([...r.main, ...r.extra]); return { r, n: mine.filter((id) => l.has(id)).length }; })
    .filter((x) => x.n >= 5 || (x.n >= 3 && x.n / mine.length >= 0.4));
  const best = Math.max(0, ...scored.map((x) => x.n));
  const arch = scored.find((x) => x.n === best)?.r.archetype;
  return scored.filter((x) => x.r.archetype === arch).map((x) => x.r);
}

function interacts(a: Card, b: Card) {
  return !!directReason(a, b.name, b.archetypes.includes(b.name)) || !!directReason(b, a.name, a.archetypes.includes(a.name))
    || a.archetypes.some((x) => b.archetypes.includes(x) || b.desc.includes(`"${x}"`)) || b.archetypes.some((x) => a.desc.includes(`"${x}"`));
}

export interface Advice { id: number; qty: number; reason: string }
export function advise(deck: Deck, byId: Map<number, Card>, all: Card[], meta: Result[]) {
  const matched = matchMeta(deck, meta, byId), generic = staples(meta, byId);
  const ids = uniq([...deck.main, ...deck.extra]), cards = ids.map((i) => byId.get(i)).filter(Boolean) as Card[];
  const linked = new Set<number>();
  for (const a of cards) for (const b of cards) if (a !== b && interacts(a, b)) linked.add(a.id);
  for (const l of searchLinks(deck, byId)) linked.add(l.from.id).add(l.to.id);
  const inMeta = new Set(matched.flatMap((r) => [...r.main, ...r.extra]));
  // Nunca se propone quitar: lo que interactúa, está en las listas, es genérica del meta o tiene una función útil.
  const keep = new Set(cards.filter((c) => linked.has(c.id) || inMeta.has(c.id) || generic.has(c.id) || suggestRoles(c).length || deck.roles[c.id]?.length).map((c) => c.id));
  const removes: Advice[] = uniq(deck.main).filter((i) => byId.has(i) && !keep.has(i)).map((id) => ({
    id, qty: count(deck.main, id), reason: 'No interactúa por texto ni arquetipo con el resto del mazo, no tiene una función detectada y no está en las listas comparadas.' }));

  const adds: Advice[] = [];
  const name = (c: Card) => c.nameEs ?? c.name;
  if (matched.length) {
    const arch = matched[0].archetype;
    for (const id of uniq(matched.flatMap((r) => [...r.main, ...r.extra]))) {
      const c = byId.get(id); if (!c) continue;
      const q = matched.map((r) => count([...r.main, ...r.extra], id)).filter(Boolean).sort((a, b) => a - b);
      if (q.length * 2 < matched.length) continue;
      const want = Math.min(q[Math.floor(q.length / 2)], limitOf(c)), diff = want - copies(deck, id);
      if (diff > 0) adds.push({ id, qty: diff, reason: `La juegan ${q.length} de ${matched.length} listas de ${arch} del ${matched[0].tournament}, normalmente ${want} copia(s).` });
    }
    adds.sort((a, b) => Number(b.reason.match(/\d+/)![0]) - Number(a.reason.match(/\d+/)![0]) || b.qty - a.qty);
  } else {
    const found = new Map<number, { card: Card; with: Set<string>; score: number }>();
    const arch = cards.flatMap((c) => c.archetypes);
    const core = new Set(arch.filter((x) => arch.filter((y) => y === x).length >= Math.max(2, cards.length * 0.25)
      // Muchas series de la fuente no las nombra ninguna carta: solo cuenta la que el mazo nombra de verdad.
      && cards.some((c) => c.name.includes(x) || c.desc.includes(`"${x}`))));
    for (const a of cards.slice(0, 30))
      for (const r of relations(a, all)) {
        if (!(r.group === 'direct' || r.group === 'archetype' || r.group === 'protection') || ids.includes(r.card.id) || !limitOf(r.card)) continue;
        // Solo soporte que nombra la carta, o cartas del arquetipo principal.
        if (r.group !== 'direct' && !r.card.archetypes.some((x) => core.has(x))) continue;
        const f = found.get(r.card.id) ?? { card: r.card, with: new Set<string>(), score: 0 };
        f.with.add(name(a)); f.score += r.group === 'direct' ? 3 : 1; found.set(r.card.id, f);
      }
    const best = [...found.values()].map((f) => ({ ...f, score: f.score + (suggestRoles(f.card).includes('starter') ? 5 : 0) }))
      // Solo cartas del arquetipo principal del mazo o que interactúan con dos o más de sus cartas.
      .filter((f) => zoneFor(f.card) === 'main' && (f.with.size >= 2 || f.card.archetypes.some((x) => core.has(x)))).sort((a, b) => b.score - a.score).slice(0, 8);
    for (const f of best) adds.push({ id: f.card.id, qty: Math.min(suggestRoles(f.card).includes('starter') ? 3 : 1, limitOf(f.card)),
      reason: `Interactúa con ${[...f.with].slice(0, 3).join(', ')}${f.with.size > 3 ? ` y ${f.with.size - 3} más` : ''}.` });
    for (const [id, k] of [...generic].filter(([id]) => !copies(deck, id)).slice(0, 5))
      adds.push({ id, qty: Math.min(3, limitOf(byId.get(id)!)), reason: `Genérica del meta: está en ${k} de ${meta.length} listas del Top 8.` });
  }
  return { matched, keep, adds, removes };
}
