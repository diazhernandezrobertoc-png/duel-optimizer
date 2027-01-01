import test from 'node:test';
import assert from 'node:assert/strict';
import { search, unpack } from '../src/core/cards';
import * as D from '../src/core/deck';
import { relations } from '../src/core/relations';
import { atLeast, monteCarlo, draw } from '../src/core/prob';

// Cartas ficticias: solo sirven para probar la lógica.
const mk = (id: number, name: string, o: any = {}): any => ({
  id, altIds: [id + 1000], name, type: 'Monster', frame: 'effect', desc: '', race: 'Spellcaster', attribute: 'DARK', level: 7,
  archetypes: [], ban: 'Unlimited', tcg: true, sets: [], esStatus: 'pendiente', ...o });
const mage = mk(1, 'Test Mage');
const cards = [mage,
  mk(2, 'Test Searcher', { desc: 'Add 1 "Test Mage" from your Deck to your hand.' }),
  mk(3, 'Test Excluder', { desc: 'Add 1 monster from your Deck to your hand, except "Test Mage".' }),
  mk(4, 'Test Fusion', { frame: 'fusion', desc: '"Test Mage" + 1 monster' }),
  mk(5, 'Test Xyz', { frame: 'xyz', desc: '2 Level 7 monsters', level: 7 }),
  mk(6, 'Strict Xyz', { frame: 'xyz', desc: '2 Level 7 LIGHT monsters' }),
  mk(7, 'Banned One', { ban: 'Forbidden', race: 'Rock' }),
  mk(8, 'Limited One', { ban: 'Limited', race: 'Rock' })];
const byId = new Map(cards.map((c) => [c.id, c]));

test('relaciones: texto, exclusiones, material y compatibilidad', () => {
  const r = relations(mage, cards), g = (n: string) => { const x = r.find((y) => y.card.name === n); return x && Object.keys(x.groups)[0]; };
  assert.equal(g('Test Searcher'), 'search');
  assert.equal(g('Test Excluder'), undefined);
  assert.equal(g('Test Fusion'), 'extra');
  assert.equal(g('Test Xyz'), 'extra');
  assert.equal(g('Strict Xyz'), undefined);
});
test('límites de copias, zonas y banlist', () => {
  let d = D.emptyDeck();
  for (let i = 0; i < 5; i++) d = D.add(d, mage);
  d = D.add(d, mage, 'side');
  assert.equal(D.copies(d, 1), 3);
  assert.match(D.addError(d, byId.get(7)!, 'main')!, /prohibida/);
  d = D.add(d, byId.get(8)!); d = D.add(d, byId.get(8)!, 'side');
  assert.equal(D.copies(d, 8), 1);
  assert.match(D.addError(d, byId.get(4)!, 'main')!, /Extra/);
  assert.ok(D.validate(d, byId).some((e) => e.includes('mínimo 40')));
});
test('YDK y enlace compartido', () => {
  const { deck, unknown } = D.fromYdk('#main\n1\n1001\n999999\n#extra\n4\n!side\n8\n', byId);
  assert.deepEqual([deck.main, deck.extra, deck.side, unknown], [[1, 1], [4], [8], [999999]]);
  assert.deepEqual(D.fromYdk(D.toYdk(deck), byId).deck.main, [1, 1]);
  const s = D.decodeShare(D.encodeShare({ ...deck, name: 'Mazo ñ' }));
  assert.equal(s.name, 'Mazo ñ'); assert.deepEqual(s.main, [1, 1]);
});
test('probabilidad exacta y Monte Carlo coinciden', () => {
  const exact = atLeast(40, 3, 5);
  assert.ok(Math.abs(exact - (1 - (35 * 34 * 33) / (40 * 39 * 38))) < 1e-12);
  const deck = Array.from({ length: 40 }, (_, i) => i < 3);
  assert.ok(Math.abs(monteCarlo(deck, 5, 100000, (h) => h.includes(true)) - exact) < 0.01);
  assert.equal(new Set(draw([...Array(40).keys()], 6)).size, 6);
});
