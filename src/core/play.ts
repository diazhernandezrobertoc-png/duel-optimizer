/* Juega una mano: prueba miles de secuencias usando solo los efectos que el lector ha entendido enteros y se queda con
 * la que deja mejor campo. No conoce al rival ni sustituye a un juez: la pantalla lo avisa. */
import type { Card } from './types';
import { displayName, isExtra, kind } from './cards';
import { effects, matches, materials, tuner, type Act, type Effect, type Filter, type Lock, type Place } from './effects';

export interface PlayStep { ids: number[]; es: string; text?: string }
export interface Play { steps: PlayStep[]; field: number[]; back: number[]; hand: number[]; gy: number[]; score: number; stops: number }
interface Mon { id: number; neg?: boolean; mats: number[] }
interface State {
  hand: number[]; deck: number[]; extra: number[]; field: Mon[]; st: { id: number; set?: boolean }[]; gy: number[]; ban: number[];
  used: Set<string>; ns: boolean; locks: Lock[]; log: { id: number; ex: boolean }[]; pend: { id: number; e: Effect }[];
  steps: Link | null; n: number;
}
interface Link { prev: Link | null; step: PlayStep }

/* ---------- qué hace una carta en el turno del rival ---------- */
const stopCache = new WeakMap<Card, { es: string[]; v: number }>();
export function stops(c: Card) {
  let r = stopCache.get(c); if (r) return r;
  const es = new Set<string>(); let v = 0;
  const trap = kind(c) === 'trap', quickSpell = c.type.includes('Quick-Play');
  for (const e of effects(c)) {
    const vs = e.quick || trap || quickSpell || (e.when.includes('foe') && /opponent (?:activates|Special Summons|would|Summons)|a monster\(s\) is Special Summoned by your opponent/.test(e.text));
    if (/(?:discard this card|send this card from your hand|this card from your hand)/i.test(e.text) && kind(c) === 'monster') continue;
    if (!vs || /attack is declared|declares an attack|destroyed by battle/.test(e.text)) continue;
    for (const a of e.acts) {
      if (a.from.length && !a.from.includes('field')) continue;
      const w = ({ negate: ['negar', 7], destroy: ['destruir', 5], banish: ['desterrar', 5.5], bounce: ['devolver a la mano', 4.5], shuffle: ['devolver al Deck', 5] } as Record<string, [string, number]>)[a.do];
      if (w) { es.add(w[0]); v = Math.max(v, e.when.includes('other') && !/activate|Summon/.test(e.text.split(':')[0]) ? w[1] / 2 : w[1]); }
    }
  }
  if (/[Yy]our opponent cannot|[Nn]either player can/.test(c.desc) && !/Your opponent cannot target/.test(c.desc)) { es.add('limitar lo que puede hacer el rival'); v = Math.max(v, 3.5); }
  r = { es: [...es], v }; stopCache.set(c, r); return r;
}
export const fromHand = (c: Card) => (kind(c) === 'monster' && /\(Quick Effect\)|opponent/.test(c.desc) && /(?:discard this card|send this card from your hand)/i.test(c.desc)) || /activate this card from your hand/i.test(c.desc);

const restricted = (c: Card) => /Must (?:first )?be (?:either )?(?:Special|Ritual|Fusion|Synchro|Xyz|Link|Pendulum)|Cannot be (?:Normal Summoned|Special Summoned)/.test(c.desc);
const noNormal = (c: Card) => /Cannot be Normal Summoned|Must (?:first )?be (?:either )?(?:Special|Ritual)/.test(c.desc);
const ownWay = (c: Card) => /Must (?:first )?be (?:either )?Special Summoned/.test(c.desc);
const noMaterial = (c: Card) => /annot be used as (?:a )?(?:\w+ )?[Mm]aterial/.test(c.desc);
const single = (c: Card) => /You can only control (?:1|one)/.test(c.desc);
const onceSummon = (c: Card) => /You can only (?:Special|Link|Synchro|Xyz|Fusion) Summon[^.]*once per turn/.test(c.desc);

export function bestPlay(hand: number[], main: number[], extra: number[], byId: Map<number, Card>, o: { second?: boolean; width?: number; depth?: number } = {}): Play {
  const get = (id: number) => byId.get(id)!, name = (id: number) => `«${displayName(get(id))}»`, uniq = (a: number[]) => [...new Set(a)];
  const without = (a: number[], id: number) => { const i = a.indexOf(id); return i < 0 ? a : [...a.slice(0, i), ...a.slice(i + 1)]; };
  const rest = [...main]; for (const h of hand) { const i = rest.indexOf(h); if (i >= 0) rest.splice(i, 1); }
  const known = (a: number[]) => a.filter((i) => byId.has(i));
  const clone = (s: State): State => ({ ...s, used: new Set(s.used), locks: s.locks, log: s.log, pend: [...s.pend] });
  const say = (s: State, ids: number[], es: string, text?: string) => { s.steps = { prev: s.steps, step: { ids: uniq(ids), es, text } }; s.n++; };
  const pool = (s: State, p: Place) => (p === 'hand' ? s.hand : p === 'deck' ? s.deck : p === 'extra' ? s.extra : p === 'gy' ? s.gy : p === 'banished' ? s.ban : [...s.field.map((x) => x.id), ...s.st.map((x) => x.id)]);
  const PLACE: Record<Place, string> = { hand: 'de tu mano', deck: 'del Deck', extra: 'del Extra Deck', gy: 'de tu Cementerio', banished: 'del destierro', field: 'de tu campo' };

  /* Mide cuánto interesa tener la carta: sirve para elegir qué buscar y qué descartar. */
  const worthCache = new Map<number, number>();
  const worth = (id: number) => { let w = worthCache.get(id); if (w === undefined) { const c = get(id), es = effects(c); w = es.filter((e) => e.ok).length * 1.2 + stops(c).v * 0.35 + (fromHand(c) ? 2 : 0) + (es.some((e) => e.ok && (e.when.includes('normal') || e.when.includes('cast') || e.when.includes('hand'))) ? 1.5 : 0) + (c.atk ?? 0) / 4000; worthCache.set(id, w); } return w; };
  const gyGain = (id: number) => effects(get(id)).some((e) => e.ok && (e.when.includes('gy') || e.when.includes('inGy')));

  const allowed = (s: State, id: number, ex: boolean) => s.field.length < 6 && (!single(get(id)) || !s.field.some((x) => x.id === id)) && (!onceSummon(get(id)) || !s.log.some((x) => x.id === id))
    && s.locks.every((l) => (l.extra && !ex) || (!!l.except && matches(get(id), l.except)));
  const trigger = (s: State, id: number, test: (e: Effect) => boolean) => { for (const e of effects(get(id))) if (e.ok && test(e) && !s.used.has(e.key)) s.pend.push({ id, e }); };
  const summon = (s: State, id: number, how: 'normal' | 'special', ex: boolean, kindOf?: string, neg?: boolean, mats: number[] = []) => {
    s.field = [...s.field, { id, neg, mats }]; if (how === 'special') s.log = [...s.log, { id, ex }];
    if (!neg) trigger(s, id, (e) => e.when.includes(how) && (!e.extraSummon || e.extraSummon === kindOf));
  };
  const toGy = (s: State, id: number, cause: 'cost' | 'effect' | 'material', from: Place) => {
    if (get(id).frame.includes('pendulum') && from === 'field') { s.extra = s.extra; return; }
    s.gy = [...s.gy, id];
    trigger(s, id, (e) => e.when.includes('gy') && (!e.extraSummon || e.extraSummon === cause || (e.extraSummon !== 'material' && e.extraSummon.toLowerCase().includes(from))));
  };
  const leave = (s: State, id: number, from: Place) => {
    if (from === 'hand') s.hand = without(s.hand, id); else if (from === 'deck') s.deck = without(s.deck, id); else if (from === 'extra') s.extra = without(s.extra, id);
    else if (from === 'gy') s.gy = without(s.gy, id); else if (from === 'banished') s.ban = without(s.ban, id);
    else { const i = s.field.findIndex((x) => x.id === id); if (i >= 0) { for (const m of s.field[i].mats) s.gy = [...s.gy, m]; s.field = s.field.filter((_, j) => j !== i); } else { const k = s.st.findIndex((x) => x.id === id); s.st = s.st.filter((_, j) => j !== k); } }
  };
  const has = (s: State, id: number, p: Place) => pool(s, p).includes(id);

  /* ---------- costes y acciones: devuelven todas las formas de hacerlos ---------- */
  type Part = { s: State; es: string[]; ids: number[] };
  const pickFrom = (s: State, f: Filter, from: Place[], self: number, cheap: boolean, max: number): { id: number; p: Place }[] => {
    const out: { id: number; p: Place }[] = [];
    for (const p of from) for (const id of uniq(pool(s, p))) if (matches(get(id), f) && !(id === self && (p === 'field' || p === 'hand') && pool(s, p).filter((x) => x === id).length < 2)) out.push({ id, p });
    const v = (x: { id: number; p: Place }) => (cheap ? (gyGain(x.id) ? 2 : 0) - worth(x.id) : worth(x.id));
    return out.sort((a, b) => v(b) - v(a)).slice(0, max);
  };
  const many = (part: Part, f: Filter, from: Place[], self: number, cheap: boolean, width: number, n: number, each: (s: State, id: number, p: Place) => void | false): { part: Part; got: number[] }[] => {
    let list: { part: Part; got: number[] }[] = [{ part, got: [] }];
    for (let k = 0; k < n; k++) {
      const next: typeof list = [];
      for (const x of list) for (const c of pickFrom(x.part.s, f, from, self, cheap, width)) {
        const s = clone(x.part.s); if (each(s, c.id, c.p) === false) continue;
        next.push({ part: { s, es: x.part.es, ids: [...x.part.ids, c.id] }, got: [...x.got, c.id] });
      }
      list = next.slice(0, 12);
    }
    return list;
  };
  const names = (ids: number[]) => ids.map(name).join(' y ');
  function pay(start: Part, e: Effect, self: number, where: Place): Part[] {
    let parts = [start];
    for (const c of e.cost) parts = parts.flatMap((part) => {
      const s = clone(part.s), one = (es: string): Part[] => [{ s, es: [...part.es, es], ids: part.ids }];
      switch (c.do) {
        case 'none': return [part];
        case 'discardSelf': if (!has(s, self, 'hand')) return []; leave(s, self, 'hand'); toGy(s, self, 'cost', 'hand'); return one('descártala');
        case 'sendSelf': if (!has(s, self, where)) return []; leave(s, self, where); toGy(s, self, 'cost', where); return one('mándala al Cementerio');
        case 'tributeSelf': if (!has(s, self, 'field')) return []; leave(s, self, 'field'); toGy(s, self, 'cost', 'field'); return one('Sacrifícala');
        case 'banishSelf': if (!has(s, self, where)) return []; leave(s, self, where); s.ban = [...s.ban, self]; return one('destiérrala');
        case 'detach': { const i = s.field.findIndex((x) => x.id === self && x.mats.length >= c.f.min); if (i < 0) return []; const m = s.field[i], off = m.mats.slice(0, c.f.min);
          s.field = s.field.map((x, j) => (j === i ? { ...x, mats: x.mats.slice(c.f.min) } : x)); for (const id of off) toGy(s, id, 'cost', 'extra'); return one('acopla fuera ' + names(off)); }
        case 'reveal': return pickFrom(s, c.f, ['hand'], self, true, 1).map((x) => ({ s, es: [...part.es, 'enseña ' + name(x.id)], ids: part.ids }));
        default: {
          const verb = { discard: 'descarta', send: 'manda al Cementerio', tribute: 'Sacrifica', banish: 'destierra', shuffle: 'baraja en el Deck' }[c.do];
          return many(part, c.f, c.from, self, true, 3, c.f.min, (x, id, p) => { if (c.do === 'tribute' && !x.field.some((m) => m.id === id)) return false; leave(x, id, p); if (c.do === 'banish') x.ban = [...x.ban, id]; else if (c.do === 'shuffle') { if (isExtra(get(id))) x.extra = [...x.extra, id]; else x.deck = [...x.deck, id]; } else toGy(x, id, 'cost', p); })
            .map((r) => ({ ...r.part, es: [...part.es, `${verb} ${names(r.got)}`] }));
        }
      }
    });
    return parts;
  }
  const weak = (text: string) => /effects? (?:are|is) negated|negate (?:its|their) effects|cannot activate (?:its|their) effects/.test(text);
  function resolve(start: Part, e: Effect, self: number, at: Place): Part[] {
    let parts = [start]; const neg = weak(e.text);
    let stop = false;
    e.acts.forEach((a, k) => {
      if (stop) return;
      const next = parts.flatMap((part) => run(part, a, e, self, neg, at));
      // El primer efecto debe cumplirse; lo que va detrás se hace si se puede.
      if (!next.length) stop = true;
      parts = next.length || k === 0 ? next : parts;
    });
    return parts;
  }
  function run(part: Part, a: Act, e: Effect, self: number, neg: boolean, at: Place): Part[] {
    const wide = a.from.includes('deck') ? 9 : 4, f = a.f!;
    const made = (r: { part: Part; got: number[] }[], es: (g: number[]) => string): Part[] => r.map((x) => ({ ...x.part, es: [...part.es, es(x.got)] }));
    const fromTxt = a.from.map((p) => PLACE[p]).join(' o ');
    switch (a.do) {
      case 'add': if (!a.from.length || a.from.includes('field')) return []; return made(many(part, f, a.from, self, false, wide, f.max > 3 ? 1 : f.max === f.min ? f.min : 1, (s, id, p) => { if (p === 'hand') return false; leave(s, id, p); if (isExtra(get(id))) return false; s.hand = [...s.hand, id]; }), (g) => `añade ${names(g)} ${fromTxt} a tu mano`);
      case 'summon': return made(many(part, f, a.from, self, false, wide, f.max > 3 ? 1 : f.min, (s, id, p) => { const c = get(id); if (kind(c) !== 'monster' || restricted(c) || !allowed(s, id, p === 'extra')) return false; leave(s, id, p); summon(s, id, 'special', p === 'extra', undefined, neg); }), (g) => `invoca de Modo Especial a ${names(g)} ${fromTxt}`);
      case 'send': return made(many(part, f, a.from, self, true, a.from.includes('deck') ? 9 : 3, f.max > 3 ? 1 : f.min, (s, id, p) => { leave(s, id, p); toGy(s, id, 'effect', p); }), (g) => `manda ${names(g)} ${fromTxt} al Cementerio`);
      case 'set': case 'place': return made(many(part, f, a.from, self, false, wide, f.min, (s, id, p) => { if (s.st.length >= 6 || p === 'field') return false; if (a.do === 'set' && kind(get(id)) === 'monster') return false; leave(s, id, p); s.st = [...s.st, { id, set: a.do === 'set' }]; }), (g) => `coloca ${names(g)} ${fromTxt} ${a.do === 'set' ? 'boca abajo' : 'boca arriba en tu Zona de Magias y Trampas'}`);
      case 'self': { const s = clone(part.s), paid = e.cost.some((x) => x.do === 'discardSelf' || x.do === 'sendSelf'), p = paid ? 'gy' as Place : at; if (p === 'field' || !has(s, self, p) || !allowed(s, self, isExtra(get(self)))) return []; leave(s, self, p); summon(s, self, 'special', false, undefined, neg); return [{ s, es: [...part.es, `invócala de Modo Especial ${PLACE[p]}`], ids: part.ids }]; }
      // No se puede saber qué se roba: cuenta como cartas desconocidas y no se usan después.
      case 'draw': { const s = clone(part.s); s.hand = [...s.hand]; (s as any).drawn = ((s as any).drawn ?? 0) + a.n!; return [{ s, es: [...part.es, `roba ${a.n} carta${a.n! > 1 ? 's' : ''}`], ids: part.ids }]; }
      case 'discard': { if ((part.s as any).drawn >= a.n!) { const s = clone(part.s); (s as any).drawn -= a.n!; return [{ s, es: [...part.es, `descarta ${a.n} (la que menos te sirva)`], ids: part.ids }]; } return made(many(part, { any: [{}], not: [], min: a.n!, max: a.n!, text: '' }, ['hand'], -1, true, 2, a.n!, (s, id) => { leave(s, id, 'hand'); toGy(s, id, 'effect', 'hand'); }), (g) => `descarta ${names(g)}`); }
      case 'fusion': return fuse(part, a, self);
      case 'ritual': return ritual(part, a);
      case 'negate': return [part];
      default: return [];
    }
  }
  function fuse(part: Part, a: Act, self: number): Part[] {
    const out: Part[] = [];
    for (const id of uniq(part.s.extra)) {
      const c = get(id); if (!c.frame.startsWith('fusion') || !matches(c, a.f!) || ownWay(c) || !allowed(part.s, id, true)) continue;
      const m = materials(c); if (!m || m.including) continue;
      const need = m.slots.flatMap((f) => Array.from({ length: f.min }, () => f));
      const order: Place[] = ['deck', 'gy', 'hand', 'field'];
      const src = order.filter((p) => a.from.includes(p));
      const go = (s: State, k: number, got: number[], src0: Place[]): void => {
        if (out.length > 24) return;
        if (k === need.length) {
          if (a.withSelf && !got.includes(self)) return;
          if (m.distinct && new Set(got.map((g) => (m.distinct === 'name' ? get(g).name : m.distinct === 'attribute' ? get(g).attribute : get(g).race))).size < got.length) return;
          const t = clone(s); t.extra = without(t.extra, id); if (!allowed(t, id, true)) return;
          // Los materiales salen todos a la vez.
          got.forEach((g, i) => { if (a.how === 'deck') { if (isExtra(get(g))) t.extra = [...t.extra, g]; else t.deck = [...t.deck, g]; } else if (a.how === 'banish' || src0[i] === 'gy') t.ban = [...t.ban, g]; else toGy(t, g, 'material', src0[i]); }); summon(t, id, 'special', true, 'fusion');
          out.push({ s: t, es: [...part.es, `invoca por Fusión a ${name(id)} usando ${names(got)}`], ids: [...part.ids, ...got, id] }); return;
        }
        for (const x of pickFrom(s, need[k], src, -1, true, 3)) { if (kind(get(x.id)) !== 'monster') continue; const t = clone(s); leave(t, x.id, x.p); go(t, k + 1, [...got, x.id], [...src0, x.p]); }
      };
      go(part.s, 0, [], []);
    }
    return out;
  }
  function ritual(part: Part, a: Act): Part[] {
    const out: Part[] = [];
    for (const r of pickFrom(part.s, a.f!, a.from.filter((p) => p !== 'field'), -1, false, 3)) {
      const c = get(r.id); if (!/Ritual/.test(c.type) || kind(c) !== 'monster') continue;
      const s0 = clone(part.s); leave(s0, r.id, r.p);
      const trib = [...s0.hand.map((id) => ({ id, p: 'hand' as Place })), ...s0.field.map((x) => ({ id: x.id, p: 'field' as Place }))].filter((x) => kind(get(x.id)) === 'monster' && get(x.id).level && !/^(xyz|link)/.test(get(x.id).frame)).sort((x, y) => worth(x.id) - worth(y.id));
      for (let i = 0; i < trib.length; i++) { let sum = 0; const use: typeof trib = []; for (let j = i; j < trib.length && sum < c.level!; j++) { use.push(trib[j]); sum += get(trib[j].id).level!; }
        if (sum < c.level!) break; const s = clone(s0); for (const u of use) { leave(s, u.id, u.p); toGy(s, u.id, 'effect', u.p); } if (!allowed(s, r.id, false)) continue; summon(s, r.id, 'special', false, 'ritual');
        out.push({ s, es: [...part.es, `invoca por Ritual a ${name(r.id)} Sacrificando ${names(use.map((u) => u.id))}`], ids: [...part.ids, r.id] }); if (out.length > 5) break; }
    }
    return out;
  }
  const use = (s0: State, id: number, e: Effect, where: Place, lead: string, before?: (s: State) => void): State[] => {
    if ((e.once && s0.used.has(e.key)) || e.acts.every((a) => a.do === 'negate')) return [];
    if (e.need?.empty && s0.field.length) return []; if (e.need?.have && !s0.field.some((x) => matches(get(x.id), e.need!.have!)) && !s0.st.some((x) => matches(get(x.id), e.need!.have!))) return [];
    if (e.need?.target && !e.need.target.from.some((p) => pool(s0, p).some((x) => x !== id && matches(get(x), e.need!.target!.f)))) return [];
    if (e.lock?.turn && !s0.log.every((x) => (e.lock!.extra && !x.ex) || (e.lock!.except && matches(get(x.id), e.lock!.except)))) return [];
    const s = clone(s0); before?.(s); if (e.once) s.used.add(e.key); if (e.noNormal) s.ns = false;
    // Un bloqueo del turno entero también limita lo que invoque este mismo efecto.
    if (e.lock?.turn) s.locks = [...s.locks, e.lock];
    return pay({ s, es: [], ids: [id] }, e, id, where).flatMap((p) => resolve(p, e, id, where)).map((p) => {
      if (e.lock && !e.lock.turn) p.s.locks = [...p.s.locks, e.lock];
      say(p.s, p.ids, `${lead}: ${p.es.join('; ')}.`, e.text); return p.s;
    });
  };

  /* ---------- Invocaciones del Extra Deck ---------- */
  function extraMoves(s: State): State[] {
    const out: State[] = []; const F = s.field; if (!F.length) return out;
    for (const id of uniq(s.extra)) {
      const c = get(id), fr = c.frame.split('_')[0]; if (fr === 'fusion' || ownWay(c)) continue;
      const m = materials(c); if (!m) continue; let found = 0;
      const minN = m.slots.reduce((n, f) => n + f.min, 0);
      for (let bits = 1; bits < 1 << F.length && found < 4; bits++) {
        const set = F.filter((_, i) => bits & (1 << i)), ids = set.map((x) => x.id); if (ids.length < minN) continue;
        if (ids.some((i) => noMaterial(get(i)))) continue;
        if (fr === 'link') { const r = c.link ?? 0; let sums = new Set([0]); for (const i of ids) { const l = get(i).link, nx = new Set<number>(); for (const v of sums) { nx.add(v + 1); if (l) nx.add(v + l); } sums = nx; } if (!sums.has(r)) continue; }
        else if (ids.some((i) => get(i).frame.startsWith('link') || (fr === 'synchro' && get(i).frame.startsWith('xyz')))) continue;
        if (fr === 'synchro' && (ids.reduce((n, i) => n + (get(i).level ?? 99), 0) !== c.level || ids.filter((i) => tuner(get(i))).length < 1)) continue;
        if (fr === 'xyz' && ids.some((i) => get(i).frame.startsWith('xyz') || get(i).level !== c.level)) continue;
        if (!fits(ids, m.slots)) continue;
        if (m.including && !ids.some((i) => matches(get(i), m.including!))) continue;
        if (m.distinct && new Set(ids.map((g) => (m.distinct === 'name' ? get(g).name : m.distinct === 'attribute' ? get(g).attribute : get(g).race))).size < ids.length) continue;
        const t = clone(s); for (const i of ids) { leave(t, i, 'field'); if (fr !== 'xyz') toGy(t, i, 'material', 'field'); } t.extra = without(t.extra, id);
        if (!allowed(t, id, true)) continue;
        summon(t, id, 'special', true, fr, false, fr === 'xyz' ? ids : []);
        say(t, [id, ...ids], `Invoca por ${{ link: 'Enlace', synchro: 'Sincronía', xyz: 'Xyz' }[fr as 'link']} a ${name(id)} usando ${names(ids)}.`); out.push(t); found++;
      }
    }
    return out;
  }
  function fits(ids: number[], slots: Filter[]) {
    const n = slots.map(() => 0);
    const go = (i: number): boolean => { if (i === ids.length) return slots.every((f, k) => n[k] >= f.min);
      for (let k = 0; k < slots.length; k++) if (n[k] < slots[k].max && matches(get(ids[i]), slots[k])) { n[k]++; if (go(i + 1)) return true; n[k]--; } return false; };
    return go(0);
  }
  function moves(s: State): State[] {
    if (s.pend.length) {
      const [p, ...others] = s.pend, base = clone(s); base.pend = others;
      const at = (['field', 'gy', 'banished', 'hand'] as Place[]).find((x) => has(base, p.id, x)) ?? 'field';
      return [base, ...use(base, p.id, p.e, at, `Efecto de ${name(p.id)}`)];
    }
    const out: State[] = [];
    for (const id of uniq(s.hand)) {
      const c = get(id), k = kind(c), es = effects(c);
      if (k === 'monster') {
        if (s.ns && !noNormal(c) && c.level != null && !isExtra(c)) {
          const t = c.level >= 7 ? 2 : c.level >= 5 ? 1 : 0;
          if (s.field.length >= t && s.field.length - t < 5) { const trib = [...s.field].sort((a, b) => worth(a.id) - worth(b.id)).slice(0, t).map((x) => x.id), n = clone(s); n.ns = false; n.hand = without(n.hand, id); for (const x of trib) { leave(n, x, 'field'); toGy(n, x, 'cost', 'field'); } summon(n, id, 'normal', false);
            say(n, [id, ...trib], `Invoca de Modo Normal a ${name(id)}${t ? ` Sacrificando ${names(trib)}` : ''}.`); out.push(n); }
        }
        for (const e of es) if (e.ok && e.when.includes('hand') && !e.quick) out.push(...use(s, id, e, 'hand', `Usa ${name(id)} desde la mano`));
      } else if (k === 'spell' && !/Equip/.test(c.type)) {
        const stays = /Continuous|Field/.test(c.type);
        for (const e of es) if (e.ok && e.when.includes('cast')) out.push(...use(s, id, e, 'hand', `Activa ${name(id)}`, (n) => { n.hand = without(n.hand, id); if (stays) n.st = [...n.st, { id }]; else n.gy = [...n.gy, id]; }));
        if (stays && s.st.length < 6 && !es.some((e) => e.when.includes('cast')) && es.some((e) => e.ok && e.when.includes('field'))) { const n = clone(s); n.hand = without(n.hand, id); n.st = [...n.st, { id }]; say(n, [id], `Activa ${name(id)} y déjala boca arriba.`); out.push(n); }
      }
    }
    // Una Mágica Normal colocada por un efecto se puede activar en el mismo turno.
    for (const x of uniq(s.st.filter((f) => f.set).map((f) => f.id))) { const c = get(x); if (kind(c) === 'spell' && c.type.includes('Normal')) for (const e of effects(c)) if (e.ok && e.when.includes('cast')) out.push(...use(s, x, e, 'field', `Activa ${name(x)}, que estaba colocada`, (n) => { leave(n, x, 'field'); n.gy = [...n.gy, x]; })); }
    for (const x of uniq(s.field.filter((f) => !f.neg).map((f) => f.id))) for (const e of effects(get(x))) if (e.ok && !e.quick && e.when.includes('field')) out.push(...use(s, x, e, 'field', `Efecto de ${name(x)}`));
    for (const x of uniq(s.st.filter((f) => !f.set).map((f) => f.id))) if (kind(get(x)) !== 'monster') for (const e of effects(get(x))) if (e.ok && !e.quick && e.when.includes('field')) out.push(...use(s, x, e, 'field', `Efecto de ${name(x)}`));
    for (const x of uniq(s.gy)) for (const e of effects(get(x))) if (e.ok && !e.quick && e.when.includes('inGy')) out.push(...use(s, x, e, 'gy', `Efecto de ${name(x)} en el Cementerio`));
    out.push(...extraMoves(s));
    return out;
  }
  /* ---------- cuánto vale una posición ---------- */
  const body = (id: number) => { const c = get(id); return 0.7 + ((c.atk ?? 0) / 1000) * (o.second ? 0.9 : 0.45) + stops(c).v + (/cannot be (?:destroyed|targeted)/i.test(c.desc) ? 0.8 : 0); };
  const score = (s: State) => {
    const seen = new Set<number>(); let v = 0;
    for (const m of s.field) { v += m.neg ? 0.4 : seen.has(m.id) ? 0.9 : body(m.id); seen.add(m.id); }
    for (const x of s.st) { const c = get(x.id); v += kind(c) === 'monster' ? 0.8 : 1 + stops(c).v * 0.75; }
    for (const id of s.hand) { const c = get(id); v += fromHand(c) ? 3.2 : kind(c) === 'trap' ? 1 + stops(c).v * 0.6 : 1.1; }
    for (const id of uniq(s.gy)) for (const e of effects(get(id))) if (e.when.includes('inGy') && !s.used.has(e.key)) v += e.quick ? 1.2 : 0.35;
    return v + ((s as any).drawn ?? 0) * 1.1 - s.n * 0.07;
  };
  const hope = (s: State) => { let h = score(s) + (s.ns ? 1.2 : 0) + s.pend.length * 1.5 + s.field.length * 0.5; for (const id of uniq(s.hand)) if (effects(get(id)).some((e) => e.ok && !s.used.has(e.key) && !e.quick)) h += 0.9; return h; };
  const id = (s: State) => [s.hand, s.field.map((x) => x.id + (x.neg ? 0.5 : 0)), s.st.map((x) => x.id), s.gy].map((a) => [...a].sort((x, y) => x - y).join()).join('|') + s.ns + s.pend.length + [...s.used].sort().join();

  const first: State = { hand: known(hand), deck: known(rest), extra: known(extra), field: [], st: [], gy: [], ban: [], used: new Set(), ns: true, locks: [], log: [], pend: [], steps: null, n: 0 };
  let beam = [first], best = first, top = score(first); const seen = new Set<string>();
  for (let d = 0; d < (o.depth ?? 34) && beam.length; d++) {
    const next: { s: State; h: number }[] = [];
    for (const s of beam) { const kids: { s: State; h: number }[] = [];
      for (const n of moves(s)) { const k = id(n); if (seen.has(k)) continue; seen.add(k); kids.push({ s: n, h: hope(n) }); if (!n.pend.length) { const v = score(n); if (v > top) { top = v; best = n; } } }
      kids.sort((a, b) => b.h - a.h); next.push(...kids.slice(0, 14)); }
    beam = next.sort((a, b) => b.h - a.h).slice(0, o.width ?? 100).map((x) => x.s);
  }
  const steps: PlayStep[] = []; for (let l = best.steps; l; l = l.prev) steps.unshift(l.step);
  const sets = best.hand.filter((i) => (kind(get(i)) === 'trap' && stops(get(i)).v > 0) || (get(i).type.includes('Quick-Play') && stops(get(i)).v > 0)).slice(0, Math.max(0, 5 - best.st.length));
  if (sets.length && !o.second) steps.push({ ids: uniq(sets), es: `Coloca boca abajo ${names(sets)} y termina el turno.` });
  const back = [...best.st.map((x) => x.id), ...(o.second ? [] : sets)]; let hl = best.hand; if (!o.second) for (const x of sets) hl = without(hl, x);
  const fieldIds = best.field.map((x) => x.id);
  return { steps, field: fieldIds, back, hand: hl, gy: best.gy, score: top, stops: [...best.field.filter((x) => !x.neg).map((x) => x.id), ...back].filter((i) => stops(get(i)).v >= 3).length + hl.filter((i) => fromHand(get(i))).length };
}
