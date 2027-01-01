import type { Card, Deck, Zone } from './types';
import { isExtra, isToken, displayName } from './cards';

export const MAX = { main: 60, extra: 15, side: 15 } as const;
export const limitOf = (c: Card) => ({ Forbidden: 0, Limited: 1, 'Semi-Limited': 2, Unlimited: 3 })[c.ban];
export const copies = (d: Deck, id: number) => [...d.main, ...d.extra, ...d.side].filter((x) => x === id).length;
/** Copias que cuentan para el límite: todas las cartas con el mismo nombre. */
export const named = (d: Deck, c: Card) => (c.same ?? [c.id]).reduce((n, id) => n + copies(d, id), 0);
export const zoneFor = (c: Card): Zone => (isExtra(c) ? 'extra' : 'main');
export const emptyDeck = (name = 'Mazo nuevo'): Deck =>
  ({ id: crypto.randomUUID(), name, updated: Date.now(), main: [], extra: [], side: [], roles: {} });

export function addError(d: Deck, c: Card, zone: Zone): string | null {
  if (isToken(c)) return 'Las fichas y cartas de habilidad no van en el mazo.';
  if (!c.tcg) return 'No consta como publicada en TCG.';
  if (zone === 'main' && isExtra(c)) return 'Esta carta va en el Extra Deck.';
  if (zone === 'extra' && !isExtra(c)) return 'Esta carta no puede ir en el Extra Deck.';
  if (named(d, c) >= limitOf(c))
    return limitOf(c) === 0 ? 'Carta prohibida.' : `Máximo ${limitOf(c)} copia(s) entre Main, Extra y Side.`;
  if (d[zone].length >= MAX[zone]) return `${zone.toUpperCase()} Deck completo (${MAX[zone]}).`;
  return null;
}
export const add = (d: Deck, c: Card, zone = zoneFor(c)): Deck =>
  addError(d, c, zone) ? d : { ...d, [zone]: [...d[zone], c.id], updated: Date.now() };
export function remove(d: Deck, id: number, zone: Zone): Deck {
  const i = d[zone].lastIndexOf(id);
  return i < 0 ? d : { ...d, [zone]: d[zone].filter((_, j) => j !== i), updated: Date.now() };
}

/** Cartas que superan su límite, con las copias que hay y las permitidas. */
export function overLimit(d: Deck, byId: Map<number, Card>): string[] {
  return [...new Set([...d.main, ...d.extra, ...d.side])].flatMap((id) => { const c = byId.get(id); if (!c) return []; const n = named(d, c), max = limitOf(c); return n > max && (!c.same || id === c.same.find((x) => copies(d, x))) ? [max ? `${displayName(c)}: ${n} copias, permitidas ${max}` : `${displayName(c)} está prohibida`] : []; });
}
export function validate(d: Deck, byId: Map<number, Card>): string[] {
  const out: string[] = [];
  if (d.main.length < 40) out.push(`Main Deck con ${d.main.length} cartas (mínimo 40).`);
  for (const z of ['main', 'extra', 'side'] as Zone[])
    if (d[z].length > MAX[z]) out.push(`${z.toUpperCase()} supera ${MAX[z]} cartas.`);
  for (const id of new Set([...d.main, ...d.extra, ...d.side])) {
    const c = byId.get(id);
    if (!c) { out.push(`Carta ${id} no encontrada en el catálogo.`); continue; }
    const n = named(d, c);
    if (!c.tcg) out.push(`${displayName(c)}: no consta en TCG.`);
    if (n > limitOf(c) && (!c.same || id === c.same.find((x) => copies(d, x)))) out.push(`${displayName(c)}: ${n} copias${c.same ? ' contando las de igual nombre' : ''}, permitidas ${limitOf(c)}.`);
  }
  return out;
}

export function toYdk(d: Deck): string {
  return ['#created by DUEL OPTIMIZER', '#main', ...d.main, '#extra', ...d.extra, '!side', ...d.side, ''].join('\n');
}
export function fromYdk(text: string, byId: Map<number, Card>, name = 'Importado'): { deck: Deck; unknown: number[] } {
  const alias = new Map<number, number>();
  for (const c of byId.values()) for (const a of c.altIds) alias.set(a, c.id);
  const deck = emptyDeck(name), unknown: number[] = [];
  let zone: Zone | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (l === '#main') zone = 'main'; else if (l === '#extra') zone = 'extra'; else if (l === '!side') zone = 'side';
    else if (/^\d+$/.test(l) && zone) {
      const id = alias.get(Number(l)) ?? Number(l);
      if (byId.has(id)) deck[zone].push(id); else unknown.push(Number(l));
    }
  }
  return { deck, unknown };
}

export function encodeShare(d: Deck): string {
  const json = JSON.stringify([d.name, d.main, d.extra, d.side]);
  return btoa(String.fromCharCode(...new TextEncoder().encode(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeShare(s: string): Deck {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const [name, main, extra, side] = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  const ok = (a: unknown, max: number) => Array.isArray(a) && a.length <= max && a.every(Number.isInteger);
  if (typeof name !== 'string' || !ok(main, 60) || !ok(extra, 15) || !ok(side, 15)) throw new Error('Enlace no válido');
  return { ...emptyDeck(name.slice(0, 80)), main, extra, side };
}
