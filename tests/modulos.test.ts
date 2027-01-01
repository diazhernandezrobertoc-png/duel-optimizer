import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unpack } from '../src/core/cards';
import * as D from '../src/core/deck';
import { analyze, searchLinks, suggestRoles } from '../src/core/analyze';
import { candidates, validateChanges, applyChange } from '../src/core/optimize';
import { draw } from '../src/core/prob';

const cards = unpack(JSON.parse(readFileSync('public/data/catalog.json', 'utf8')));
const byId = new Map(cards.map((c) => [c.id, c])), get = (n: string) => cards.find((c) => c.name === n)!;
const fill = () => {
  let d = D.emptyDeck();
  for (const n of ['Dark Magician', 'Magician\'s Rod', 'Dark Magical Circle', 'Magician Navigation', 'Eternal Soul']) for (let i = 0; i < 3; i++) d = D.add(d, get(n));
  for (const c of cards.filter((c) => c.frame === 'normal' && c.ban === 'Unlimited').slice(0, 25)) d = D.add(d, c);
  return d;
};
test('puntuaciones exactas frente a simulación', () => {
  const d = fill(), ids = d.main;
  d.roles = { [ids[0]]: ['extender'], [get("Magician's Rod").id]: ['starter'], [get('Dark Magical Circle').id]: ['starter'], [get('Eternal Soul').id]: ['interrupt'] };
  const s = Object.fromEntries(analyze(d, byId).scores.map((x) => [x.name, x.value]));
  const sim = (n: number, ok: (h: number[]) => boolean) => { let c = 0; for (let i = 0; i < 100000; i++) if (ok(draw(d.main, n))) c++; return c / 1e5; };
  const r = (i: number, x: string) => d.roles[i]?.includes(x as any);
  assert.ok(Math.abs(s['Resistencia'] - sim(5, (h) => h.some((i) => r(i, 'starter')) && h.filter((i) => r(i, 'starter') || r(i, 'extender')).length >= 2)) < 0.01);
  assert.ok(Math.abs(s['Primer turno'] - sim(5, (h) => h.some((i) => r(i, 'starter')) && h.some((i) => r(i, 'extender') || r(i, 'interrupt')))) < 0.01);
});
test('enlaces de búsqueda reales y sugerencias de función', () => {
  const l = searchLinks(fill(), byId).map((x) => `${x.from.name} > ${x.to.name}`);
  assert.ok(l.includes('Dark Magical Circle > Dark Magician'), l.join());
  assert.ok(!l.includes("Magician's Rod > Dark Magician"));
  assert.ok(suggestRoles(get('Ash Blossom & Joyous Spring')).includes('handtrap'));
});
test('optimizador: solo cartas reales, legales y candidatas', () => {
  const d = fill(), pool = candidates(d, byId, cards);
  assert.ok(pool.length > 5 && pool.every((c) => c.ban !== 'Forbidden'));
  const rm = d.main.at(-1)!;
  const out = validateChanges([{ add: pool[0].id, remove: rm, qty: 1 }, { add: 123, remove: rm }, { add: get('Pot of Greed').id, remove: rm }], d, byId, pool);
  assert.equal(out.length, 1);
  assert.equal(applyChange(d, out[0]).main.length, d.main.length);
  assert.equal(validateChanges([{ add: pool[0].id, remove: rm }], d, byId, pool, [rm]).length, 0);
});
import { buildDeck } from '../src/core/builder';
test('crear mazo desde cartas: legal, 40 cartas y con motivo', () => {
  for (const names of [['Dark Magician'], ['Buster Blader'], ['Lunalight Black Sheep'], ['Nekroz of Brionac'], ['Blue-Eyes White Dragon'], ['Dark Magician', 'Buster Blader']]) {
    const r = buildDeck(names.map(get), cards);
    console.log(names.join('+'), r.deck.main.length, r.deck.extra.length, r.engine, r.picks.slice(1, 8).map((p) => byId.get(p.id)!.name).join('; '));
    assert.equal(r.deck.main.length, 40); assert.ok(r.deck.extra.length <= 15);
    assert.deepEqual(D.validate(r.deck, byId), []);
    assert.ok(r.picks.every((p) => p.reason));
  }
});
import { advise } from '../src/core/advisor';
const meta = JSON.parse(readFileSync('public/data/meta.json', 'utf8'));
test('consejos: meta real y nunca quitar cartas con interacción', () => {
  const list = meta[1];
  const filler = cards.filter((c) => c.frame === 'normal' && !c.archetypes.length && c.ban === 'Unlimited').slice(100, 101)[0];
  const key = list.main[list.main.findIndex((i: number) => byId.get(i)!.archetypes.length)];
  const main = list.main.filter((i: number) => i !== key); const n = list.main.length - main.length;
  for (let i = 0; i < n; i++) main.push(filler.id);
  const a = advise({ ...D.emptyDeck(), main, extra: list.extra }, byId, cards, meta);
  assert.equal(a.matched[0].archetype, 'Angelechy');
  assert.ok(a.adds.some((x) => x.id === key && x.qty >= 1), 'recupera la carta clave');
  assert.deepEqual(a.removes.map((x) => x.id), [filler.id]);
  const b = buildDeck([get('Dark Magician')], cards, meta);
  const r = advise(b.deck, byId, cards, meta);
  assert.equal(r.matched.length, 0);
  assert.ok(!r.removes.some((x) => [get('Dark Magician').id, get('Dark Magical Circle').id, get('Eternal Soul').id].includes(x.id)));
  console.log('DM quitar:', r.adds.map((x) => byId.get(x.id)!.name + ' => ' + x.reason).join(' || '), r.removes.map((x) => byId.get(x.id)!.name).join('; '), '| añadir:', r.adds.slice(0, 5).map((x) => byId.get(x.id)!.name).join('; '));
  const real = buildDeck([byId.get(key)!], cards, meta);
  assert.ok(real.real); assert.deepEqual(D.validate(real.deck, byId), []);
});
test('las 8 listas del meta son legales', () => {
  for (const r of meta) assert.deepEqual(D.validate({ ...D.emptyDeck(), main: r.main, extra: r.extra, side: r.side }, byId), [], r.archetype);
});

test('jugadas: todas las cartas existen y la mano decide si se puede', async () => {
  const { LINES, namesIn, playable } = await import('../src/core/playbook');
  const cat = JSON.parse((await import('node:fs')).readFileSync('public/data/catalog.json', 'utf8')).cards;
  const byName = new Map<string, any>(cat.map((c: any) => [c.name, c])), byId = new Map<number, any>(cat.map((c: any) => [c.id, c]));
  const { buildDeck } = await import('../src/core/builder');
  const meta = JSON.parse((await import('node:fs')).readFileSync('public/data/meta.json', 'utf8'));
  const a = await import('node:assert/strict');
  for (const l of LINES) for (const n of namesIn(l)) a.ok(byName.has(n), `${l.id}: ${n}`);
  const dm = LINES.find((l) => l.id === 'dm')!, cur = byName.get('Dark Magical Curtain').id, x = byName.get('Mulcharmy Fuwalos').id;
  a.equal(playable(dm, [cur, x, x, x, x], byId), true);
  a.equal(playable(dm, [x, x, x, x, x], byId), false);
  const built = buildDeck([byName.get('Dark Magician')], cat, meta);
  const all = [...built.deck.main, ...built.deck.extra];
  const missing = namesIn(dm).filter((n) => !all.includes(byName.get(n).id) && n !== 'Mulcharmy Fuwalos');
  console.log('DM main', built.deck.main.length, 'extra', built.deck.extra.length, 'faltan', missing);
});
