// Pruebas con el catálogo real importado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unpack, search } from '../src/core/cards';
import { relations } from '../src/core/relations';
import * as D from '../src/core/deck';

const cards = unpack(JSON.parse(readFileSync('public/data/catalog.json', 'utf8')));
const get = (n: string) => cards.find((c) => c.name === n)!;
// [inglés, español, arquetipo, una carta que debe salir relacionada]
const cases = [
  ['Dark Magician', 'Mago Oscuro', 'Dark Magician', 'Dark Magical Circle'],
  ['Blue-Eyes White Dragon', 'Dragón Blanco de Ojos Azules', 'Blue-Eyes', 'Sage with Eyes of Blue'],
  ['Buster Blader', 'Buster Blader', 'Buster Blader', 'Buster Blader, the Dragon Destroyer Swordsman'],
  ['Nekroz of Brionac', 'Necroz de Brionac', 'Nekroz', 'Nekroz Kaleidoscope'],
  ['Flower Cardian Cherry Blossom', 'Flor Cardian de Cerezo', 'Flower Cardian', 'Flower Cardian Cherry Blossom with Curtain'],
  ['Lunalight Black Sheep', 'Oveja Negra de la Lunaluz', 'Lunalight', 'Lunalight Tiger'],
];
for (const [en, es, arch, related] of cases)
  test(es, () => {
    const c = get(en);
    assert.equal(c.nameEs, es); assert.equal(c.esStatus, 'oficial'); assert.ok(c.textEs); assert.ok(c.archetypes.includes(arch));
    assert.ok(c.sets.some((s) => s.lang === 'es' && s.code && s.rarity));
    assert.equal(search(cards, { q: es })[0].name, en);
    const r = relations(c, cards);
    assert.ok(r.some((x) => x.card.name === related), `falta ${related}`);
    const count: Record<string, number> = {};
    for (const x of r) for (const g of Object.keys(x.groups)) count[g] = (count[g] ?? 0) + 1;
    console.log(es, c.ban, `es:${c.sets.filter((s) => s.lang === 'es').length}`, JSON.stringify(count));
    const d = D.add(D.emptyDeck(), c);
    assert.equal(D.copies(d, c.id), 1);
    for (const x of r.filter((y) => y.strength === 'name').slice(0, 5)) assert.equal(D.addError(d, x.card, x.zone), x.card.ban === 'Forbidden' ? 'Carta prohibida.' : null);
  });
test('banlist oficial aplicada', () => {
  assert.equal(get('Pot of Greed').ban, 'Forbidden'); assert.equal(get('Monster Reborn').ban, 'Limited');
  assert.equal(D.add(D.emptyDeck(), get('Pot of Greed')).main.length, 0);
});
test('sin duplicados', () => {
  assert.equal(new Set(cards.map((c) => c.id)).size, cards.length);
  assert.equal(new Set(cards.filter((c) => c.konamiId).map((c) => c.konamiId)).size, cards.filter((c) => c.konamiId).length);
});
test('Cardmarket: las seis cartas tienen metacard y algún producto español', () => {
  for (const [en] of cases) {
    const c = get(en), es = c.sets.filter((s) => s.lang === 'es');
    console.log(c.nameEs, 'metacard', c.metacard, 'impresiones ES con producto', es.filter((s) => s.cm.length).length, '/', es.length);
    assert.ok(c.metacard, c.name); assert.ok(es.some((s) => s.cm.length), c.name);
  }
});
