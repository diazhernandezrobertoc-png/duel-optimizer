/* Lector de efectos. El texto oficial inglés sigue una gramática fija («condición: coste; efecto»), así que se puede
 * descomponer con reglas. Lo que no se entiende entero se marca y NO se usa para calcular jugadas. */
import type { Card } from './types';
import { isExtra, kind } from './cards';

export type Place = 'hand' | 'deck' | 'extra' | 'gy' | 'field' | 'banished';
interface Atom {
  name?: string; series?: string; soft?: string; /** «o 1 carta que la mencione» */ mentions?: string; kinds?: ('monster' | 'spell' | 'trap')[]; sub?: string; frames?: string[]; notExtra?: boolean;
  races?: string[]; attrs?: string[]; tuner?: boolean; normal?: boolean; effect?: boolean;
  lvMin?: number; lvMax?: number; atkMin?: number; atkMax?: number; defMin?: number; defMax?: number;
}
export interface Filter {
  any: Atom[]; not: Atom[]; min: number; max: number; text: string;
  /** La carta debe nombrar X en su texto, o tener X como material. */
  mentions?: string; material?: string;
  /** palabras que no se han entendido */
  odd?: string;
}
export type Do = 'add' | 'summon' | 'send' | 'set' | 'place' | 'draw' | 'discard' | 'fusion' | 'ritual' | 'banish' | 'normal' | 'destroy' | 'negate' | 'bounce' | 'shuffle' | 'self' | 'equip';
export interface Act { do: Do; f?: Filter; from: Place[]; text: string; n?: number; target?: boolean; /** adónde van los materiales */ how?: 'banish' | 'deck'; withSelf?: boolean }
export type When = 'cast' | 'normal' | 'special' | 'gy' | 'banished' | 'hand' | 'field' | 'inGy' | 'foe' | 'other';
export type Cost = { do: 'discardSelf' | 'banishSelf' | 'tributeSelf' | 'sendSelf' | 'none' } | { do: 'discard' | 'send' | 'tribute' | 'banish' | 'reveal' | 'detach' | 'shuffle'; f: Filter; from: Place[] };
export interface Lock { extra: boolean; except?: Filter; turn: boolean }
export interface Effect {
  when: When[]; extraSummon?: string; cost: Cost[]; acts: Act[]; quick: boolean; once: boolean; lock?: Lock; noNormal?: boolean;
  /** «Si controlas X» / «Si no controlas monstruos» */
  need?: { empty?: boolean; have?: Filter; target?: { f: Filter; from: Place[] } };
  text: string; ok: boolean; key: string;
}

const RACES = ['Beast-Warrior', 'Winged Beast', 'Sea Serpent', 'Divine-Beast', 'Dragon', 'Fiend', 'Zombie', 'Fairy', 'Cyberse', 'Warrior', 'Rock', 'Spellcaster', 'Plant', 'Beast', 'Machine', 'Fish', 'Thunder', 'Pyro', 'Aqua', 'Reptile', 'Psychic', 'Insect', 'Illusion', 'Dinosaur', 'Wyrm'];
const ATTRS = ['DARK', 'LIGHT', 'EARTH', 'WATER', 'FIRE', 'WIND', 'DIVINE'];
const Q = '\u0001(\\d+)\u0001';

/** Cambia los nombres entre comillas por marcas para que su contenido no confunda a las reglas. */
function mask(s: string) {
  const names: string[] = [];
  const t = s.replace(/"([^"]+)"/g, (_, n) => { names.push(n); return `\u0001${names.length - 1}\u0001`; });
  return { t, names, back: (x: string) => x.replace(/\u0001(\d+)\u0001/g, (_, i) => `"${names[+i]}"`) };
}
type Masked = ReturnType<typeof mask>;

function atom(s: string, m: Masked): { a: Atom; odd: string } {
  const a: Atom = {}; let t = ` ${s} `;
  const take = (r: RegExp, f?: (x: RegExpMatchArray) => void) => { const x = t.match(r); if (x) { f?.(x); t = t.replace(r, ' '); return true; } return false; };
  take(/that (?:mentions?|lists?) it\b/i, () => { a.mentions = '?'; });
  take(/\bLevels?(?:\/Rank)? (\d+) (?:or lower|or less)/i, (x) => { a.lvMax = +x[1]; }); take(/\bLevel (\d+) or (?:higher|more)/i, (x) => { a.lvMin = +x[1]; });
  take(/\b(?:Level|Rank) (\d+)(?: or (\d+))?\b/i, (x) => { a.lvMin = Math.min(+x[1], +(x[2] ?? x[1])); a.lvMax = Math.max(+x[1], +(x[2] ?? x[1])); });
  take(/(?:with |and )?(\d+) or less ATK(?! ?\/)/, (x) => { a.atkMax = +x[1]; }); take(/(?:with |and )?(\d+) or more ATK/, (x) => { a.atkMin = +x[1]; });
  take(/(?:with |and )?(\d+) or less DEF/, (x) => { a.defMax = +x[1]; }); take(/(?:with |and )?(\d+) DEF/, (x) => { a.defMin = a.defMax = +x[1]; }); take(/(?:with |and )?(\d+) ATK/, (x) => { a.atkMin = a.atkMax = +x[1]; });
  take(/non-Tuner/i, () => { a.tuner = false; }) || take(/\bTuners?\b/, () => { a.tuner = true; });
  for (const r of RACES) take(new RegExp(`\\b${r}(?:-Type)?\\b(?!-)`), () => { (a.races ??= []).push(r); });
  for (const r of ATTRS) take(new RegExp(`\\b${r}\\b`), () => { (a.attrs ??= []).push(r); });
  take(/non-Effect/i, () => { a.effect = false; });
  for (const f of ['Fusion', 'Synchro', 'Xyz', 'Link', 'Pendulum']) take(new RegExp(`\\b${f}\\b`), () => { (a.frames ??= []).push(f.toLowerCase()); });
  take(/\b(Ritual|Normal|Quick-Play|Continuous|Equip|Field|Counter) (?=(?:Spells?|Traps?|Monsters?)\b)/, (x) => { a.sub = x[1]; });
  take(/\bEffect (?=monsters?)/i, () => { a.effect = true; });
  const named = take(new RegExp(Q), (x) => { a.name = m.names[+x[1]]; });
  const kinds: ('monster' | 'spell' | 'trap')[] = [];
  if (take(/\bSpells?\/Traps?(?: Cards?)?\b/i)) kinds.push('spell', 'trap');
  if (take(/\bSpells?(?: Cards?)?\b/i)) kinds.push('spell'); if (take(/\bTraps?(?: Cards?)?\b/i)) kinds.push('trap'); if (take(/\bmonsters?(?: Cards?)?\b/i)) kinds.push('monster');
  const card = take(/\bcards?\b/i);
  if (kinds.length) a.kinds = [...new Set(kinds)];
  if (named && (kinds.length || card)) { a.series = a.name; delete a.name; }
  if (a.sub === 'Normal' && a.kinds?.includes('monster')) { a.normal = true; delete a.sub; }
  const odd = t.replace(/\bin your hand\b/, ' ').replace(/\b(an?|the|of|your|with|and\/or|and|or|other|face-up|different|names?|each|any|number|up to|from|among|them|Type|both|exactly|original|by|\d+)\b|[+,.()]/gi, ' ').replace(/\s+/g, ' ').trim();
  return { a, odd };
}
/** «1 Level 4 or lower "X" monster or "Y"» → condiciones que se pueden comprobar en una carta. */
export function parseFilter(raw: string, m: Masked): Filter {
  let s = raw.trim().replace(/^(?:either |any )/, '');
  const f: Filter = { any: [], not: [], min: 1, max: 1, text: m.back(s) };
  s = s.replace(new RegExp(`(?:that |which )?(?:specifically )?(mentions?|lists?) (?:a |the card )?${Q}(?: monsters?)?( as material)?`), (_, _v, i, mat) => { f[mat ? 'material' : 'mentions'] = m.names[+i]; return ''; });
  const ex = s.match(/,? ?\(?except (.+)$/);
  if (ex) { s = s.slice(0, ex.index); for (const p of ex[1].split(/,| or | and /)) { const r = atom(p, m); if (r.a.name || r.a.series || r.a.kinds || r.a.races || r.a.attrs || r.a.frames) f.not.push(r.a); } }
  const n = s.match(/^(?:up to )?(\d+)(\+| or more)?(?: |$)/); if (n) { f.min = /^up to/.test(s) ? 1 : +n[1]; f.max = n[2] ? 9 : +n[1]; s = s.slice(n[0].length); }
  else if (/^(all|any number of)/.test(s)) f.max = 9;
  const parts = s.split(new RegExp(`,? (?:and\\/or|or|and) (?=(?:\\d+ |an? )?(?:[A-Z][\\w-]* )*${Q.replace('(', '(?:')})|, (?=${Q.replace('(', '(?:')})| (?:and\\/or|or) (?=1 )`));
  const got = parts.map((p) => atom(p, m));
  // «"A" or "B" monster»: el tipo del final vale también para los anteriores si son arquetipos.
  got.forEach((g, i) => { if (g.a.mentions) { const n = got.slice(0, i).map((x) => x.a.name ?? x.a.series).filter(Boolean).at(-1); if (n) g.a.mentions = n; else { delete g.a.mentions; g.odd += ' mentions it'; } } });
  const last = got.at(-1)!.a;
  for (const g of got.slice(0, -1)) if (g.a.name && (last.kinds || last.series) && !g.a.kinds) g.a.soft = g.a.name;
  for (const g of got) if (g.a.soft && last.kinds) g.a.kinds ??= undefined;
  f.any = got.map((g) => g.a); const odd = got.map((g) => g.odd).filter(Boolean).join(' '); if (odd) f.odd = odd;
  return f;
}
const aliasCache = new WeakMap<Card, string[]>();
export function aliases(c: Card) {
  let a = aliasCache.get(c);
  if (!a) aliasCache.set(c, a = [c.name, ...[...c.desc.matchAll(/name (?:is|becomes) (?:always )?(?:treated as )?"([^"]+)"/g)].map((m) => m[1])]);
  return a;
}
const inSeries = (c: Card, s: string) => c.archetypes.includes(s) || [...c.desc.matchAll(/always treated as an? "([^"]+)"/g)].some((m) => m[1] === s);
export const tuner = (c: Card) => /\bTuner\b/.test(c.type);
function hit(c: Card, a: Atom) {
  if (a.soft) { if (!aliases(c).includes(a.soft) && !inSeries(c, a.soft)) return false; }
  else if (a.name && !aliases(c).includes(a.name)) return false;
  if (a.mentions && !c.desc.includes(`"${a.mentions}"`)) return false;
  const k = kind(c);
  if (a.series && !inSeries(c, a.series)) return false;
  if (a.kinds && !a.kinds.includes(k)) return false;
  if (a.sub && !(a.sub === 'Ritual' ? /Ritual/.test(c.type) : c.type.includes(a.sub))) return false;
  if (a.frames && !a.frames.some((f) => c.frame.includes(f))) return false;
  if (a.races && !(k === 'monster' && a.races.includes(c.race.trim()))) return false;
  if (a.attrs && !a.attrs.includes(c.attribute ?? '')) return false;
  if (a.tuner !== undefined && (k !== 'monster' || tuner(c) !== a.tuner)) return false;
  if (a.normal && !/Normal/.test(c.type)) return false;
  if (a.effect !== undefined && /Effect/.test(c.type) !== a.effect) return false;
  if ((a.lvMin !== undefined && !(c.level! >= a.lvMin)) || (a.lvMax !== undefined && !(c.level != null && c.level <= a.lvMax))) return false;
  if ((a.atkMin !== undefined && !(c.atk! >= a.atkMin)) || (a.atkMax !== undefined && !(c.atk != null && c.atk <= a.atkMax))) return false;
  if ((a.defMin !== undefined && !(c.def! >= a.defMin)) || (a.defMax !== undefined && !(c.def != null && c.def <= a.defMax))) return false;
  return true;
}
export function matches(c: Card, f: Filter) {
  if (!f.any.some((a) => hit(c, a)) || f.not.some((a) => Object.keys(a).length && hit(c, a))) return false;
  if (f.mentions && !c.desc.includes(`"${f.mentions}"`)) return false;
  if (f.material && !materialText(c).includes(`"${f.material}"`)) return false;
  return true;
}
/** ¿El filtro señala algo concreto, o valdría cualquier carta? */
export function precision(f: Filter, c?: Card): 'name' | 'series' | 'type' | 'any' {
  const any = c ? f.any.filter((a) => hit(c, a)) : f.any;
  if (any.some((a) => a.name && !a.soft)) return 'name';
  if (f.mentions || f.material || any.some((a) => a.series || a.soft || a.mentions)) return 'series';
  return any.length > 0 && any.every((a) => a.races || a.attrs || a.normal || (a.tuner && a.lvMax !== undefined) || (a.sub && a.kinds?.includes('monster')) || a.frames?.includes('pendulum')) ? 'type' : 'any';
}

export const materialText = (c: Card) => {
  const t = isExtra(c) ? c.materials ?? c.desc.split(/\r?\n/).find((l) => !l.startsWith('(')) ?? '' : '';
  return /^(?:Must|Cannot|This card|You |Any |If |When |Once )/.test(t) ? '' : t;
};
export interface Mats { slots: Filter[]; including?: Filter; distinct?: 'name' | 'attribute' | 'race' }
const matCache = new WeakMap<Card, Mats | null>();
/** Materiales del Extra Deck; null si llevan condiciones que no se pueden comprobar. */
export function materials(c: Card): Mats | null {
  if (matCache.has(c)) return matCache.get(c)!;
  const m = mask(materialText(c).trim()); let t = m.t, r: Mats | null = null;
  const inc = t.match(/,? (?:including|with) (?:at least )?((?:\d+ |an? ).+)$/); if (inc && /including/.test(inc[0])) t = t.slice(0, inc.index);
  const dis = t.match(/,? with different (names|Attributes|Types(?=$|,))/)?.[1], distinct = dis ? ({ n: 'name', A: 'attribute', T: 'race' } as const)[dis[0] as 'n'] : undefined;
  // «con distinto nombre» se comprueba; otras condiciones («mismo Tipo», «distinto Atributo»…) no.
  t = t.replace(/,? with different (?:names|Attributes|Types)/, '').replace(/,? except Tokens/, '');
  if (t && t.length < 220) {
    const slots = t.split(' + ').map((p) => parseFilter(p, m));
    const including = inc ? parseFilter(inc[1], m) : undefined;
    if (!slots.some((f) => f.odd) && !including?.odd) r = { slots, including, distinct };
  }
  matCache.set(c, r); return r;
}

const P = '(your hand, Deck, Extra Deck, or GY|your [^.;:,]*?(?:hand|Deck|GY|Graveyard|field|banishment|Zone)(?:,? (?:,|or|and\\/or|and) (?:your )?(?:hand|Deck|Extra Deck|GY|Graveyard|field|banishment))*|your hand, (?:Deck|GY|field),? (?:and\\/or|or) (?:Deck|GY|field)|the GY|either GY)';
function places(s: string): Place[] {
  const o: Place[] = []; const x = s.replace(/Extra Deck/g, '#');
  if (/hand/.test(x)) o.push('hand'); if (/Deck/.test(x)) o.push('deck'); if (/#/.test(x)) o.push('extra'); if (/GY|Graveyard/.test(x)) o.push('gy'); if (/field|you control/.test(x)) o.push('field'); if (/banish/.test(x)) o.push('banished');
  return o;
}
/** Acciones de una frase. `target` es lo elegido antes con «target». */
function acts(s: string, m: Masked, chosen?: { f: Filter; from: Place[] }): { list: Act[]; rest: string } {
  const list: Act[] = [], at = new Map<Act, number>(); let t = s;
  const run = (r: RegExp, f: (x: RegExpMatchArray) => Act | Act[] | null) => { const x = t.match(r); if (!x) return; const a = f(x); if (a) { for (const y of [a].flat()) { list.push(y); at.set(y, x.index!); } t = t.slice(0, x.index) + '✓' + '\u0002'.repeat(x[0].length - 1) + t.slice(x.index! + x[0].length); } };
  const act = (d: Do, what: string, from: string | Place[], extra = ''): Act => ({ do: d, f: parseFilter(what + extra, m), from: typeof from === 'string' ? places(from) : from, text: '' });
  run(new RegExp(`Fusion Summon (1 [^.;]*?Fusion Monster[^.;]*?)(?: from your Extra Deck)?( that mentions [^,;.]*?as material)?(?: from your Extra Deck)?,? (?:using|by) ([^.;]+)`), (x) => {
    const how = x[3], src = how.match(/(?:from|in) (?:your|either|the) ([^.;]*?)(?=,? (?:on the bottom|into|including|as |but|also|then|except)|$)/)?.[1] ?? ''; return { ...act('fusion', x[1].replace(/ from your Extra Deck/, ''), places(src), x[2] ?? ''), how: /banish/.test(x[0]) ? 'banish' : /shuffling|placing|into the Deck|bottom of the Deck/.test(x[0]) ? 'deck' : undefined, withSelf: /including this card/.test(how) }; });
  run(new RegExp(`Ritual Summon (1 [^.;]*?|any )(?:Ritual Monster|${Q})[^.;]*? from your ([^.;,]+)`), (x) => act('ritual', x[1] + (x[2] ? `\u0001${x[2]}\u0001` : 'Ritual Monster'), x[3]));
  // «take 1 X from your Deck, and either add it to your hand or ...»
  run(new RegExp(`(?:take|reveal) ((?:up to )?\\d+ [^.;]*?) from ${P}(, except [^,;.]*)?,? (?:and|then) (?:either )?(add it to your hand|Special Summon it|send it to the GY|Set it)(?:,? or (add it to your hand|Special Summon it|send it to the GY|place it[^.;,]*))?`), (x) =>
    [x[4], x[5]].filter(Boolean).filter((y) => !/^place/.test(y)).map((y) => act(/^add/.test(y) ? 'add' : /^Sp/.test(y) ? 'summon' : /^Set/.test(y) ? 'set' : 'send', x[1], x[2], x[3] ?? '')));
  run(new RegExp(`(?:add|Add) ((?:up to )?\\d+ [^.;]*?|${Q}) from ${P}(, except [^,;.]*)? to your hand(,? that (?:mentions?|lists?) ${Q})?(, except [^,;.]*)?`), (x) => act('add', x[1] + (x[6] ? ` that mentions \u0001${x[6]}\u0001` : ''), x[3], x[4] ?? x[7] ?? ''));
  run(new RegExp(`(?:add|Add) ((?:up to )?\\d+ [^.;]*?)(, except [^,;.]*)? to your hand,? from ${P}(, except [^,;.]*)?`), (x) => act('add', x[1], x[3], x[2] ?? x[4] ?? ''));
  run(new RegExp(`Special Summon ((?:up to )?\\d+ [^.;]*?|${Q}) from ${P}(, except [^,;.]*)?(?: in (?:face-up )?(?:Attack|Defense) Position)?(, except [^,;.]*)?`), (x) => act('summon', x[1], x[3], x[4] ?? x[5] ?? ''));
  run(new RegExp(`(?:send|Send) ((?:up to )?\\d+ [^.;]*?) from ${P} to the (?:GY|Graveyard)(, except [^,;.]*)?`), (x) => act('send', x[1], x[2], x[3] ?? ''));
  run(new RegExp(`(?:Set|set) ((?:up to )?\\d+ [^.;]*?) (?:directly )?from ${P}(, except [^,;.]*)?`), (x) => act('set', x[1], x[2], x[3] ?? ''));
  run(new RegExp(`(?:place|Place|activate) ((?:up to )?\\d+ [^.;]*?)(, except [^,;.]*)? (?:directly )?from ${P}(, except [^,;.]*?)?,? (?:face-up )?(?:in(?:to)? your (?:Spell & Trap|Field|Pendulum) Zone|on your field)(?: face-up| as a face-up Continuous (?:Spell|Trap))?`), (x) => act('place', x[1], x[3], x[2] ?? x[4] ?? ''));
  if (chosen) {
    run(/Special Summon (?:it|that target|them|that monster)/, () => ({ do: 'summon', f: chosen.f, from: chosen.from, text: '', target: true }));
    run(/(?:add|return) (?:it|that target|them|that card) to (?:your|the) hand/i, () => ({ do: chosen.from.includes('field') ? 'bounce' : 'add', f: chosen.f, from: chosen.from, text: '', target: true }));
    run(/Set (?:it|them)/, () => ({ do: 'set', f: chosen.f, from: chosen.from, text: '', target: true }));
    run(/destroy (?:it|that target|them|both)/i, () => ({ do: 'destroy', f: chosen.f, from: chosen.from, text: '', target: true }));
    run(/banish (?:it|that target|them)/i, () => ({ do: 'banish', f: chosen.f, from: chosen.from, text: '', target: true }));
    run(/shuffle (?:it|them) into the Deck/i, () => ({ do: 'shuffle', f: chosen.f, from: chosen.from, text: '', target: true }));
    run(/(?:negate its effects|its effects are negated)/i, () => ({ do: 'negate', f: chosen.f, from: chosen.from, text: '', target: true }));
  }
  run(/Special Summon this card(?: \(?from your (hand|GY|hand or GY)\)?)?/, () => ({ do: 'self', from: [], text: '' }));
  run(/(?:draw|Draw) (\d+) cards?/, (x) => ({ do: 'draw', from: ['deck'], text: '', n: +x[1] }));
  run(/then (?:discard|send) (\d+) cards?(?: from your hand to the GY)?/, (x) => ({ do: 'discard', from: ['hand'], text: '', n: +x[1] }));
  run(/negate (?:the|that|its) (?:activation|effect|Summon|attack)s?/i, () => ({ do: 'negate', from: [], text: '' }));
  run(/destroy (?:it|both [^.;]*|that card|that monster|all [^.;,]*|(?:up to )?\d+ [^.;,]*)/i, () => ({ do: 'destroy', from: [], text: '' }));
  run(/banish (?:it|that card|all [^.;,]*|\d+ (?:card|monster|Spell\/Trap)[^.;,]*)/i, () => ({ do: 'banish', from: [], text: '' }));
  run(/return (?:it|\d+ [^.;]*?|all [^.;]*?) to (?:the|their|its owner's) hand/i, () => ({ do: 'bounce', from: [], text: '' }));
  return { list: list.sort((a, b) => at.get(a)! - at.get(b)!), rest: t.replace(/\u0002+/g, ' ') };
}

function parseLock(s: string, m: Masked): Lock | undefined {
  const x = s.match(/(?:cannot|can only) Special Summon([^.;]*)/); if (!x || /once per turn/.test(x[1])) return;
  const only = /can only/.test(x[0]), ex = x[1].match(/except (?:for )?([^.;]+?)(?:,? (?:the turn|for the rest|until|during|while)[^.;]*)?$/);
  let what = only ? x[1].replace(/(?:monsters )?(?:from the Extra Deck)?[^.;]*?\b(?:the turn|this turn|for the rest)[^.;]*/, '') : ex?.[1];
  what = what?.replace(/ from the Extra Deck/, '');
  const ok = what?.trim() ? parseFilter(what.trim(), m) : undefined;
  return { extra: /Extra Deck/.test(x[1]), turn: /the turn you/.test(x[1]), except: ok && !ok.odd ? ok : undefined };
}
function parseCost(s: string, m: Masked): Cost[] | null {
  const t = s.trim().replace(/^(?:You can |you can )/, '').replace(/,$/, ''), both = t.match(/^((?:discard|banish|Tribute) this card(?: from your (?:GY|hand))?) and (\d+ .+)$/i);
  const list = both ? [both[1], `${both[1].split(' ')[0]} ${both[2]}`] : t.split(/(?:,? then |,? and )(?=(?:send|discard|banish|Tribute|pay|reveal|shuffle) (?:\d|this|half))/i), out: Cost[] = [];
  for (const x of list) { const c = oneCost(x, m); if (!c) return null; out.push(...c); }
  return out;
}
function oneCost(s: string, m: Masked): Cost[] | null {
  let t = s.trim().replace(/^(?:You can |you can )/, '').replace(/,$/, '');
  if (!t) return [];
  if (/^(?:discard this card(?: to the GY)?|send this card from your hand to the (?:GY|Graveyard))$/i.test(t)) return [{ do: 'discardSelf' }];
  if (/^send this card from your hand or field to the GY$/i.test(t) || /^send this (?:face-up )?card (?:you control |from the field )?to the GY$/i.test(t)) return [{ do: 'sendSelf' }];
  if (/^banish this card(?: from your (?:GY|Graveyard|hand|hand or GY))?$/i.test(t)) return [{ do: 'banishSelf' }];
  if (/^Tribute this card$/i.test(t)) return [{ do: 'tributeSelf' }];
  if (/^pay (?:\d+ LP|half your LP)$/i.test(t) || /^reveal this card in your hand$/i.test(t)) return [{ do: 'none' }];
  let x = t.match(/^detach (\d+) (?:Xyz )?materials? from this card$/i); if (x) return [{ do: 'detach', f: parseFilter(x[1] + ' card', m), from: [] }];
  x = t.match(/^discard (this card and )?(\d+ .+?)(?: from your hand)?$/i); if (x) { const f = parseFilter(x[2], m); return f.odd ? null : [...(x[1] ? [{ do: 'discardSelf' } as Cost] : []), { do: 'discard', f, from: ['hand'] }]; }
  x = t.match(/^(send|banish) (\d+ .+?) (?:from your ([^.;]+?)|you control)(?: to the (?:GY|Graveyard))?(, except .+)?$/i);
  if (x) { const f = parseFilter(x[2] + (x[4] ?? ''), m), from = x[3] ? places(x[3]) : (['field'] as Place[]); return f.odd || !from.length || /deck/i.test(x[3] ?? '') && /top/.test(x[2]) ? null : [{ do: x[1].toLowerCase() as 'send', f, from }]; }
  x = t.match(/^(send|Tribute|banish) (\d+) (.+?)(?: you control)?(?: to the GY)?,? including this card$/i);
  if (x) { const f = parseFilter(`${+x[2] - 1} ${x[3]}`, m); return f.odd ? null : [{ do: ({ s: 'sendSelf', t: 'tributeSelf', b: 'banishSelf' } as const)[x[1][0].toLowerCase() as 's'] }, { do: x[1].toLowerCase() as 'send', f, from: ['field'] }]; }
  x = t.match(/^shuffle (\d+ .+?) from your GY into the (?:Deck|Extra Deck|Deck\/Extra Deck)$/i); if (x) { const f = parseFilter(x[1], m); return f.odd ? null : [{ do: 'shuffle', f, from: ['gy'] }]; }
  x = t.match(/^Tribute (\d+ .+?)(?: you control| from your hand or field)?$/i); if (x) { const f = parseFilter(x[1], m); return f.odd ? null : [{ do: 'tribute', f, from: ['field'] }]; }
  x = t.match(/^reveal (\d+ .+?) in your hand$/i); if (x) { const f = parseFilter(x[1], m); return f.odd ? null : [{ do: 'reveal', f, from: ['hand'] }]; }
  return null;
}
function parseWhen(s: string, m: Masked): { when: When[]; kindOf?: string; need?: Effect['need'] } {
  const t = s.replace(/\((?:except during the Damage Step|Quick Effect)\)/g, '').replace(/^(?:Once per turn|During your Main Phase|Once per Chain)[,]? ?/gi, '').replace(/^(?:during (?:your|the) Main Phase(?: 1)?)[,]? ?/i, '').replace(/,? except the turn (?:this card|it) was sent there/, '').trim();
  const need: Effect['need'] = {};
  const sub = (x: string) => parseFilter(x, m);
  if (!t) return { when: ['field'] };
  if (/opponent|attack|battle|damage|Standby|End Phase/i.test(t)) return { when: ['foe'] };
  const sm = t.match(/^(?:If|When) this card is ((?:Normal|Special|Flip|Link|Fusion|Synchro|Xyz|Ritual|Tribute|Pendulum|,| or )+ )?Summoned(?: from (?:the|your) (\w+))?$/);
  if (sm) { const k = sm[1] ?? 'Normal or Special'; if (sm[2]) return { when: ['other'] };
    const w: When[] = []; if (/Normal|Tribute/.test(k)) w.push('normal'); if (/Special|Link|Fusion|Synchro|Xyz|Ritual/.test(k)) w.push('special'); return { when: w.length ? w : ['other'], kindOf: k.match(/Link|Fusion|Synchro|Xyz|Ritual/)?.[0].toLowerCase() }; }
  if (/^(?:If|When) this card is (?:sent to (?:the|your) (?:GY|Graveyard)(?: by (?:a )?card effect)?|sent from the (?:field|hand or field|hand or Deck|Deck) to the (?:GY|Graveyard))$/.test(t) || /^If this card is sent to the GY as (?:Link|Fusion|Synchro) Material/.test(t)) return { when: ['gy'], kindOf: /as \w+ Material/.test(t) ? 'material' : /by (?:a )?card effect/.test(t) ? 'effect' : /from the (field|Deck|hand or Deck|hand or field)/.exec(t)?.[1] };
  if (/^(?:If|When) this card is banished$/.test(t)) return { when: ['banished'] };
  if (/^If this card is in your (?:GY|Graveyard)$/.test(t)) return { when: ['inGy'] };
  if (/^If this card is in your hand$/.test(t)) return { when: ['hand'] };
  if (/^If this card is in your hand or GY$/.test(t)) return { when: ['hand', 'inGy'] };
  if (/^(?:If|While) you control no (?:face-up )?monsters$/.test(t)) return { when: ['field'], need: { empty: true } };
  const c = t.match(/^(?:If|While) you control (an? .+|\u0001\d+\u0001)$/); if (c) { const f = sub(c[1].replace(/^an? /, '1 ')); if (!f.odd) { need.have = f; return { when: ['field'], need }; } }
  return { when: ['other'] };
}

const cache = new WeakMap<Card, Effect[]>();
export function effects(c: Card): Effect[] {
  const old = cache.get(c); if (old) return old;
  const out: Effect[] = []; cache.set(c, out);
  if (c.frame === 'normal' || (/Normal/.test(c.type) && kind(c) === 'monster')) return out;
  let d = c.desc.replace(/\r/g, '').replace(/\bGraveyard\b/g, 'GY').replace(/“|”/g, '"');
  const mt = materialText(c); if (isExtra(c) && mt) d = d.replace(mt, '').trim();
  const m = mask(d), k = kind(c), pend = c.frame.includes('pendulum');
  const all = m.t;
  const wide = parseLock(all.split(/(?<=\.)\s+|\n/).find((s) => /^(?:● )?You cannot Special Summon|^You can only Special Summon/.test(s)) ?? '', m);
  const shared = new RegExp(`You can only (?:use|activate) 1 (?:\u0001\\d+\u0001 effect|of (?:these|the (?:following|above)) effects|effect of \u0001\\d+\u0001)[^.]*per turn`).test(all);
  const hardOnce = /once per turn|per turn/i.test(all);
  // Las viñetas heredan la condición de la frase que las presenta.
  const units: string[] = []; let lead = '';
  for (const line of m.t.split('\n')) {
    const bullet = line.startsWith('●'), ss = line.replace(/^● ?/, '').split(/(?<=\.)\s+(?=[A-Z(\u0001])/);
    if (bullet) { const own = /^(?:If|When|During|Once|You can|\(Quick)/.test(ss[0]) && /[:;]|You can/.test(ss[0]); units.push((own ? '' : lead) + ss[0]); units.push(...ss.slice(1)); }
    else { units.push(...ss); const l = ss.at(-1)!; lead = /(?:these effects|effects)[^.]*[;:.]?$/.test(l) ? (l.match(/^([^:]+: )/)?.[1] ?? '') + (/^[^:]*: You can|^You can/.test(l) ? 'You can ' : '') : ''; }
  }
  const spell = k !== 'monster';
  units.forEach((u, i) => {
    if (/^You can only|^You cannot|^This card|^Cannot|^Must|^\(/.test(u) && !/^\(Quick Effect\)/.test(u)) return;
    const quick = /\(Quick Effect\)|either player's turn|opponent's (?:turn|Main Phase)/.test(u), colon = u.match(/^([^:]{1,260}?): (.+)$/s);
    let head = colon?.[1] ?? '', body = colon?.[2] ?? u;
    // «If you control no monsters, you can Special Summon this card (from your hand)»
    const inline = !colon && (body.match(/^((?:If|While) you control [^,]+), (you can .+)$/s) ?? body.match(/^((?:If|When) this card is (?:Normal |Special |Flip |or )+Summoned), ((?:you can )?(?:add|Special|send|Set) .+)$/s)); if (inline) { head = inline[1]; body = inline[2]; }
    const w = parseWhen(head.replace(/^\u0001\d+\u0001 /, ''), m);
    const semi = body.indexOf(';'); let costText = semi > 0 ? body.slice(0, semi) : '', rest = semi > 0 ? body.slice(semi + 1) : body;
    if (/activate (?:1|this|one)/i.test(costText)) costText = '';
    rest = rest.replace(/^\s*(?:You can |you can )/, '').trim();
    let chosen: { f: Filter; from: Place[] } | undefined;
    const tg = costText.match(/(?:^|,? ?(?:then )?)(?:You can |you can )?[Tt]arget ((?:up to )?\d+ [^;]+)$/);
    if (tg) { costText = costText.slice(0, tg.index); const g = tg[1].match(/^(.+?)(?: (?:in|from) (?:your|either|the) (GY|hand)| (you control)| on the field)(, except .+)?$/);
      const ban = tg[1].match(/^(\d+) of your banished (.+)$/);
      if (ban) chosen = { f: parseFilter(`${ban[1]} ${ban[2]}`, m), from: ['banished'] };
      else if (g) chosen = { f: parseFilter(g[1] + (g[4] ?? ''), m), from: g[2] === 'GY' ? ['gy'] : ['field'] }; else chosen = { f: parseFilter(tg[1], m), from: [] }; }
    const cost = parseCost(costText, m), a = acts(rest, m, chosen);
    if (!a.list.length) return;
    const own = /this card \(?from your hand|this card \(from your hand/.test(body) || cost?.some((x) => x.do === 'discardSelf') || /reveal this card in your hand/i.test(costText);
    let when = w.when;
    if (when[0] === 'field') {
      if (own) when = ['hand']; else if (/this card from your GY/.test(body)) when = ['inGy'];
      else if (spell && !/^(?:You can|Once per turn|During)/.test(u.replace(/^.*?: /, (h) => (/^(?:If|While)/.test(h) ? '' : h))) && !(i > 0 && /^You can/.test(body))) when = ['cast'];
    }
    if (spell && when[0] === 'other' && /^(?:When|If) this card is activated/.test(head)) when = ['cast'];
    const left = a.rest.replace(/\u0001\d+\u0001/g, 'N');
    const first = left.split('✓')[0].trim();
    const loose = (first && !/^(?:either|and|then|also|,|immediately after this effect resolves,?)*$/i.test(first)) || /✓,? ?(?:that|with|whose|using|by|equal|which|mentioned|listed|for each|from|plus)\b/.test(left) || (!!chosen && !a.list.some((x) => x.target) && (!!first || !chosen.from.length));
    // Lo que queda sin entender solo se acepta si son detalles que no cambian los pasos.
    const scary = a.list.some((x) => x.f?.odd) || /(?:declare|excavate|look at|toss|roll|random|opponent (?:can|gains|draws|chooses)|choose|whose|equal to|same name|total|until your opponent|skip)/i.test(a.rest.split('✓')[0] + (/(whose|equal to|same name as|less than|total)/i.test(left) ? 'whose' : ''));
    out.push({ when, extraSummon: w.kindOf, need: chosen && !a.list.some((x) => x.target) ? { ...w.need, target: chosen } : w.need, cost: cost ?? [], acts: a.list, quick, once: hardOnce || k === 'monster', lock: parseLock(u, m) ?? wide, noNormal: /cannot (?:Normal Summon|Normal or Special Summon)/.test(u),
      text: m.back(u), ok: cost !== null && !scary && !loose && !chosen?.f.odd && !when.includes('other') && !when.includes('foe') && !(pend && when[0] === 'field') && !/Flip/.test(head), key: shared ? c.name : `${c.name}#${i}` });
  });
  return out;
}
