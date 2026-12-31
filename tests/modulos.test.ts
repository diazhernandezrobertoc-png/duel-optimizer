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
