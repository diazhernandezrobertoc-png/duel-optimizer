import type { Card, Deck, Role } from './types';
import { kind } from './cards';
import { directReason } from './relations';

export const ROLES: [Role, string][] = [['starter', 'Starter'], ['extender', 'Extender'], ['handtrap', 'Handtrap'], ['interrupt', 'Interrupción'], ['breaker', 'Rompe-mesas'], ['recovery', 'Recuperación']];

/** Sugerencias por patrones de texto. No son un juicio de juego: el usuario las confirma. */
export function suggestRoles(c: Card): Role[] {
  const d = c.desc, out: Role[] = [];
  if (/add 1 [^.]*from your Deck to your hand/i.test(d)) out.push('starter');
  if (/Special Summon this card(?: \([^)]*\))? from your hand/i.test(d)) out.push('extender');
  if (kind(c) === 'monster' && /(discard this card|send this card from your hand)/i.test(d)) out.push('handtrap');
  if (/negate (the|that) (activation|effect|Summon)/i.test(d)) out.push('interrupt');
  if (/(destroy|banish|return) all [^.]*(opponent|Spells|monsters)/i.test(d)) out.push('breaker');
  if (/from your GY[^.]*to your hand/i.test(d)) out.push('recovery');
  return out;
}

const none = (N: number, k: number, n: number) => { if (k <= 0) return 1; let p = 1; for (let i = 0; i < n; i++) p *= Math.max(0, N - k - i) / (N - i); return p; };

export interface Score { name: string; value: number; formula: string }
export function analyze(deck: Deck, byId: Map<number, Card>) {
  const main = deck.main, N = main.length;
  const has = (id: number, ...r: Role[]) => r.some((x) => deck.roles[id]?.includes(x));
  const k = (...r: Role[]) => main.filter((id) => has(id, ...r)).length;
  const any = (n: number, ...r: Role[]) => 1 - none(N, k(...r), n);
  /** P(al menos uno de A y al menos uno de B), por inclusión-exclusión. */
  const both = (n: number, a: Role[], b: Role[]) => Math.max(0, 1 - none(N, k(...a), n) - none(N, k(...b), n) + none(N, k(...a, ...b), n));
  const S = k('starter'), U = k('starter', 'extender');
  // P(hay starter) menos P(la única carta de starter/extender en mano es un starter)
  const resist = N >= 5 ? any(5, 'starter') - S * 5 / N * none(N - 1, U - 1, 4) : 0;
  const multi = main.filter((id) => (deck.roles[id]?.length ?? 0) > 1).length;
  const scores: Score[] = N >= 8 ? [
    { name: 'Consistencia', value: any(5, 'starter'), formula: 'P(≥1 starter en 5 cartas)' },
    { name: 'Primer turno', value: both(5, ['starter'], ['extender', 'interrupt', 'handtrap']), formula: 'P(starter y además extender, interrupción o handtrap, en 5)' },
    { name: 'Segundo turno', value: both(6, ['starter'], ['breaker', 'handtrap']), formula: 'P(starter y además rompe-mesas o handtrap, en 6)' },
    { name: 'Interacción', value: any(5, 'handtrap', 'interrupt'), formula: 'P(≥1 handtrap o interrupción en 5)' },
    { name: 'Resistencia', value: Math.max(0, resist), formula: 'P(≥1 starter y al menos otra carta starter o extender, en 5)' },
    { name: 'Recuperación', value: any(Math.min(8, N), 'recovery'), formula: 'P(haber visto ≥1 carta de recuperación tras 8 cartas)' },
    { name: 'Flexibilidad', value: multi / N, formula: 'Proporción del Main con dos o más funciones marcadas' },
  ] : [];
  const cards = main.map((id) => byId.get(id)).filter(Boolean) as Card[];
  const tally = (f: (c: Card) => string | undefined) => cards.reduce<Record<string, number>>((m, c) => { const x = f(c); if (x) m[x] = (m[x] ?? 0) + 1; return m; }, {});
  const all = [...new Set([...deck.main, ...deck.extra, ...deck.side])].map((id) => byId.get(id)).filter(Boolean) as Card[];
  return {
    scores,
    kinds: tally((c) => ({ monster: 'Monstruos', spell: 'Mágicas', trap: 'Trampas' })[kind(c)]),
    levels: tally((c) => (kind(c) === 'monster' && c.level != null ? 'Nivel ' + c.level : undefined)),
    extra: deck.extra.reduce<Record<string, number>>((m, id) => { const f = byId.get(id)?.frame ?? '?'; m[f] = (m[f] ?? 0) + 1; return m; }, {}),
    situational: all.filter((c) => /^(?:.*\. )?If you control (?!no )/m.test(c.desc)),
    unmarked: all.filter((c) => main.includes(c.id) && !deck.roles[c.id]?.length),
  };
}

/** Enlaces de búsqueda: "add ... from your Deck to your hand" que nombra una carta o arquetipo presente en el mazo. */
export function searchLinks(deck: Deck, byId: Map<number, Card>) {
  const ids = [...new Set(deck.main)], cards = ids.map((i) => byId.get(i)).filter(Boolean) as Card[];
  const out: { from: Card; to: Card; text: string }[] = [];
  for (const from of cards)
    for (const s of from.desc.split(/(?<=[.;])\s+|\n+/)) {
      if (!/your Deck/i.test(s) || !/\badd\b[^.]*to your hand/i.test(s)) continue;
      for (const m of s.matchAll(/"([^"]+)"( (?:\w+ )?(?:monsters?|cards?|Spells?|Traps?)\b)?/g)) {
        const before = s.slice(0, m.index);
        // Exclusiones, cartas que solo "mencionan" el nombre y condiciones previas no cuentan
        if (/(except|mentions?|lists?|the card|control|If)\s*(a |an |the )?$/i.test(before)) continue;
        for (const to of cards) {
          const hit = m[2] ? to.archetypes.includes(m[1]) : to.name === m[1];
          const typeOk = !m[2] || (/monster/.test(m[2]) ? kind(to) === 'monster' : /Spell/.test(m[2]) ? kind(to) === 'spell' : /Trap/.test(m[2]) ? kind(to) === 'trap' : true);
          if (hit && typeOk && to.id !== from.id && !out.some((x) => x.from === from && x.to === to)) out.push({ from, to, text: s.trim() });
        }
      }
    }
  return out;
}
export { directReason };
