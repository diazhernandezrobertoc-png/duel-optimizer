import type { Card, Zone } from './types';
import { isExtra, isToken, kind } from './cards';
import { zoneFor } from './deck';
import { aliases, effects, matches, materials, materialText, precision, type Act, type Filter } from './effects';

/* Una carta está relacionada si al leer los efectos se ve que una actúa sobre la otra. Cada motivo sale de una frase concreta. */
export type Group = 'search' | 'summon' | 'recover' | 'extra' | 'fetch' | 'send' | 'support' | 'protection' | 'archetype' | 'type';
export const GROUPS: Record<Group, string> = {
  search: 'La buscan', summon: 'La invocan', recover: 'La recuperan', extra: 'Extra Deck con ella', fetch: 'Las que ella trae', support: 'La apoyan',
  protection: 'La protegen', send: 'La mandan al Cementerio', archetype: 'Mismo arquetipo', type: 'Por tipo o atributo',
};
/** name: nombra la carta · series: nombra su arquetipo · generic: le sirve por tipo, atributo, nivel o materiales */
export type Strength = 'name' | 'series' | 'generic';
export interface Relation { card: Card; groups: Partial<Record<Group, string>>; strength: Strength; zone: Zone; family: string; same: boolean; /** arquetipo que comparten */ root?: string }
export const STRENGTH: Record<Strength, string> = { name: 'Nombra la carta', series: 'De su arquetipo', generic: 'Le sirve por tipo, atributo o nivel' };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "X" monster / "X" card se refiere al arquetipo X, no a la carta llamada X. */
const asArchetype = (name: string) => new RegExp(`"${esc(name)}"(?: (?:Ritual|Fusion|Synchro|Xyz|Link|Pendulum|Normal|Effect))? (?:monsters?|cards?|Spells?|Traps?)\\b`, 'g');
const quoted = (s: string) => [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const sentences = (s: string) => s.split(/(?<=[.;])\s+|\n+/);

/** Mención literal del nombre de una carta, y para qué la nombra. */
export function directReason(other: Card, name: string, isSeries = false): string | null {
  const q = `"${name}"`, text = isSeries ? other.desc.replace(asArchetype(name), '') : other.desc;
  if (!text.includes(q)) return null;
  const mat = materialText(other); if (mat.includes(q)) return `La usa como material: «${mat}»`;
  const s = sentences(text).filter((x) => x.includes(q)).find((h) => !new RegExp(`except[^.;:]*${esc(q)}`, 'i').test(h));
  return s ? `La nombra en su texto: «${s.trim()}»` : null;
}

/** Arquetipos que alguna carta nombra de verdad; el resto de series de la fuente no son arquetipos de juego. */
const seriesCache = new WeakMap<Card[], Set<string>>();
export function realSeries(all: Card[]) {
  let s = seriesCache.get(all);
  if (!s) { const q = new Set<string>(); for (const c of all) if (c.archetypes.length || c.desc.includes('"')) for (const m of c.desc.matchAll(/"([^"]+)"(?= (?:\w+ ){0,2}(?:monster|card|Spell|Trap))/g)) q.add(m[1]);
    s = new Set(all.flatMap((c) => c.archetypes).filter((a) => q.has(a))); seriesCache.set(all, s); }
  return s;
}
/** La familia más concreta que lleva en el nombre: «Vision HERO» antes que «HERO». */
export const familyOf = (c: Card, real: Set<string>) => [...c.archetypes].filter((a) => real.has(a)).sort((a, b) => Number(c.name.includes(b)) - Number(c.name.includes(a)) || b.length - a.length)[0] ?? '';
const esCache = new WeakMap<Card[], Map<string, string>>();
/** Nombre español de una familia, sacado de los nombres oficiales de sus cartas; si no coinciden, se deja en inglés. */
export function familyName(series: string, all: Card[]): string {
  let map = esCache.get(all); if (!map) esCache.set(all, map = new Map());
  const old = map.get(series); if (old) return old;
  const exact = all.find((c) => c.name === series)?.nameEs; if (exact) { map.set(series, exact); return exact; }
  const names = all.filter((c) => c.nameEs && c.archetypes.includes(series) && c.name.includes(series)).map((c) => c.nameEs!.split(/\s+/));
  const n = new Map<string, number>();
  for (const w of names) { const seen = new Set<string>(); for (let j = 0; j < w.length; j++) for (let i = 1; i <= 4 && j + i <= w.length; i++) seen.add(w.slice(j, j + i).join(' ').replace(/,$/, '')); for (const k of seen) n.set(k, (n.get(k) ?? 0) + 1); }
  const best = [...n].filter(([k, x]) => names.length >= 3 && x >= names.length * 0.6 && !/^(?:el|la|los|las|de|del|y|&|-|the|dragón|guerrero|caballero|mago)$/i.test(k)).sort((a, b) => b[0].length - a[0].length)[0]?.[0].replace(/^(?:de la|de los|de|del|el|la|los|las|-) /i, '').replace(/(?:\s(?:de|del|la|el|y|-|&))+$/i, '').replace(/[\s,-]+$/, '');
  map.set(series, best || series); return best || series;
}

const DO: Partial<Record<Act['do'], string>> = { add: 'añadirla a la mano', summon: 'invocarla', set: 'colocarla', place: 'colocarla', send: 'mandarla al Cementerio' };
export function relations(src: Card, all: Card[]): Relation[] {
  const real = realSeries(all), mine = src.archetypes.filter((a) => real.has(a)), names = aliases(src), out: Relation[] = [], mon = kind(src) === 'monster';
  const word = mon ? new RegExp(`\\b(?:${[src.race.trim(), src.attribute].filter(Boolean).map((x) => esc(x!)).join('|')})\\b`) : /$^/;
  const quotes = [...names, ...mine].map((n) => `"${n}"`), srcSaid = new Set(quoted(src.desc));
  const talks = [...srcSaid].filter((x) => real.has(x)), isSeries = src.archetypes.includes(src.name);
  // Monstruos de Fusión que aceptan esta carta como material concreto.
  const strong = (f: Filter, c: Card = src): Strength => { const p = precision(f, c); return p === 'name' ? 'name' : p === 'series' ? 'series' : 'generic'; };
  const slot = (c: Card) => { const m = materials(c); return m && mon ? [...m.slots, ...(m.including ? [m.including] : [])].find((f) => matches(src, f) && (precision(f, src) !== 'any' || (c.frame.startsWith('xyz') && f.any.some((a) => a.lvMin !== undefined && a.lvMin === a.lvMax)))) : undefined; };
  const fusions = mon ? all.filter((c) => c.tcg && c.frame.startsWith('fusion') && slot(c)).sort((a, b) => Number(mine.some((x) => b.archetypes.includes(x))) - Number(mine.some((x) => a.archetypes.includes(x)))) : [];
  const srcActs = effects(src).flatMap((e) => e.acts.filter((a) => a.f && !a.f.odd && precision(a.f) !== 'any' && a.from.length && !(a.from.length === 1 && a.from[0] === 'field')));
  const fusesAny = srcActs.filter((a) => a.do === 'fusion');

  for (const c of all) {
    if (c.id === src.id || !c.tcg || isToken(c)) continue;
    const groups: Relation['groups'] = {}; let strength: Strength = 'generic';
    const push = (g: Group, s: Strength, why: string) => { groups[g] ??= why; if (s === 'name' || (s === 'series' && strength === 'generic')) strength = s; };
    const says = quotes.some((q) => c.desc.includes(q)), typed = c.frame !== 'normal' && word.test(c.desc);
    // 1. Lo que la otra carta hace con esta.
    if (says || typed || (fusions.length && /Fusion Summon/.test(c.desc) && kind(c) !== 'monster')) for (const e of effects(c)) {
      for (const a of e.acts) {
        if (!a.f) continue;
        const text = `«${e.text.trim()}»`;
        if (a.do === 'fusion') {
          if (isExtra(src) && matches(src, a.f) && precision(a.f) !== 'any') push('summon', strong(a.f), `Puede invocarla por Fusión: ${text}`);
          const made = fusions.find((x) => matches(x, a.f!)); if (made) push('summon', a.f.material ? 'series' : precision(a.f) === 'any' ? 'generic' : strong(a.f), `La usa como material para «${made.nameEs ?? made.name}»: ${text}`);
          continue;
        }
        const p = precision(a.f, src); if (p === 'any' || !matches(src, a.f) || (a.f.odd && p === 'type')) continue;
        const gy = a.from.includes('gy') || a.from.includes('banished'), deck = a.from.includes('deck') || a.from.includes('extra');
        if (a.do === 'ritual') push('summon', strong(a.f), `Puede invocarla por Ritual: ${text}`);
        else if (a.do === 'add') { if (deck) push('search', strong(a.f), `Puede buscarla: ${text}`); if (gy) push('recover', strong(a.f), `Puede recuperarla: ${text}`); }
        else if (a.do === 'summon') { if (gy) push('recover', strong(a.f), `Puede revivirla: ${text}`); if (deck || a.from.includes('hand')) push('summon', strong(a.f), `Puede invocarla: ${text}`); }
        else if (a.do === 'set' || a.do === 'place') push('search', strong(a.f), `Puede colocarla: ${text}`);
        else if (a.do === 'send' && deck) push('send', strong(a.f), `Puede mandarla del Deck al Cementerio: ${text}`);
      }
    }
    // 2. Monstruos del Extra Deck que la piden como material.
    if (mon && isExtra(c)) {
      const s = slot(c); if (s) push('extra', strong(s), `Cumple como material: «${materialText(c)}»`);
      else if (names.some((n) => materialText(c).includes(`"${n}"`)) || mine.some((n) => materialText(c).includes(`"${n}"`))) push('extra', 'series', `Su material la incluye: «${materialText(c)}»`);
    }
    // 3. Lo que esta carta hace con la otra.
    const a = srcActs.find((x) => x.do !== 'fusion' && matches(c, x.f!) && precision(x.f!, c) !== 'any');
    if (a) push('fetch', strong(a.f!, c), `${src.nameEs ?? src.name} puede ${DO[a.do] ?? 'usarla'}.`);
    for (const f of fusesAny) if (matches(c, f.f!)) push('fetch', strong(f.f!, c), `${src.nameEs ?? src.name} puede invocarla por Fusión.`);
      else if (f.f!.material && kind(c) === 'monster' && !isExtra(c) && c.archetypes.includes(f.f!.material)) push('fetch', 'series', `Sirve de material para lo que invoca ${src.nameEs ?? src.name}.`);
    // 4. La nombra, o nombra a su arquetipo, por otro motivo.
    const named = names.map((n) => directReason(c, n, isSeries)).find(Boolean);
    if (named) push(groups.extra || !/material/.test(named) ? 'support' : 'extra', 'name', named);
    if (srcSaid.has(c.name) && directReason(src, c.name, c.archetypes.includes(c.name))) push(groups.fetch ? 'fetch' : 'support', 'name', `${src.nameEs ?? src.name} la nombra en su texto.`);
    const same = mine.some((x) => c.archetypes.includes(x));
    // «No puedes invocar, excepto HERO» también es apoyo: la carta está hecha para ese arquetipo.
    if (says) {
      const line = sentences(c.desc).find((s) => mine.some((x) => s.includes(`"${x}"`)) && !/non-"/.test(s));
      if (line && !Object.keys(groups).length) push('support', 'series', `Su texto está hecho para el arquetipo: «${line.trim()}»`);
      const guard = sentences(c.desc).find((s) => quotes.some((q) => s.includes(q)) && /cannot be (?:destroyed|targeted|banished)|would be destroyed|cannot target/.test(s));
      if (guard) push('protection', 'series', `La protege: «${guard.trim()}»`);
    }
    const kin = !same && talks.find((x) => c.archetypes.includes(x));
    if (kin && !Object.keys(groups).length) push('support', 'series', `${src.nameEs ?? src.name} está hecha para el arquetipo «${familyName(kin, all)}».`);
    if (same) push('archetype', 'series', `Comparte arquetipo: «${familyName(mine.filter((x) => c.archetypes.includes(x)).sort((p, q) => q.length - p.length)[0], all)}».`);
    if (typed && !Object.keys(groups).length && new RegExp(`\\b${esc(src.race.trim())}(?:-Type)? monsters?\\b`).test(c.desc)) push('type', 'generic', `Su texto habla de monstruos de tipo ${src.race.trim()}. No es apoyo específico.`);
    if (Object.keys(groups).length) out.push({ card: c, groups, strength, zone: zoneFor(c), family: familyOf(c, real), same: same || !!kin, root: [...mine, ...talks].filter((x) => c.archetypes.includes(x)).sort((p, q) => p.length - q.length)[0] });
  }
  return out;
}

const RANK = ['effect', 'normal', 'ritual', 'fusion', 'synchro', 'xyz', 'link', 'spell', 'trap'];
const rank = (c: Card) => { const i = RANK.findIndex((f) => c.frame.startsWith(f)); return i <= 1 ? 0 : i; };
/** Reúne las cartas de una categoría por familias: primero la de la carta, luego sus hermanas y al final las genéricas. */
export function sections(list: Relation[], src: Card, all: Card[]): { title: string; items: Relation[] }[] {
  const own = familyOf(src, realSeries(all)), size = new Map<string, number>();
  for (const r of list) if (r.strength !== 'generic' || r.same) size.set(r.family, (size.get(r.family) ?? 0) + 1);
  const OTHER = 'Otras cartas de apoyo', GENERIC = 'Genéricas que le sirven', map = new Map<string, Relation[]>();
  for (const r of list) { const k = r.same ? (r.family === own || size.get(r.family)! >= 3 ? r.family : r.root!) : r.strength === 'generic' ? GENERIC : OTHER; map.set(k, [...(map.get(k) ?? []), r]); }
  const order = (k: string) => (k === own ? -1e6 : k === GENERIC ? 1e6 : k === OTHER ? -1e5 : -map.get(k)!.length);
  return [...map].sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0])).map(([k, items]) => ({ title: k === OTHER || k === GENERIC ? k : familyName(k, all),
    items: items.sort((a, b) => rank(a.card) - rank(b.card) || (a.card.level ?? a.card.link ?? 0) - (b.card.level ?? b.card.link ?? 0) || (a.card.nameEs ?? a.card.name).localeCompare(b.card.nameEs ?? b.card.name, 'es')) }));
}
