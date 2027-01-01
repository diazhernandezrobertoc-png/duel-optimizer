// El lector de efectos y el motor de jugadas, con cartas reales del catálogo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unpack } from '../src/core/cards';
import { effects, matches, materials } from '../src/core/effects';
import { relations, sections } from '../src/core/relations';
import { bestPlay } from '../src/core/play';
import { buildDeck } from '../src/core/builder';
import { draw } from '../src/core/prob';

const cards = unpack(JSON.parse(readFileSync('public/data/catalog.json', 'utf8'))), meta = JSON.parse(readFileSync('public/data/meta.json', 'utf8'));
const byId = new Map(cards.map((c) => [c.id, c])), get = (n: string) => cards.find((c) => c.name === n)!, id = (n: string) => get(n).id;

test('Fusión del Destino sale relacionada con todos los HÉROES y con su motivo', () => {
  for (const n of ['Elemental HERO Stratos', 'Vision HERO Faris', 'Destiny HERO - Malicious', 'Destiny HERO - Destroyer Phoenix Enforcer', 'Elemental HERO Neos']) {
    const r = relations(get(n), cards).find((x) => x.card.name === 'Fusion Destiny'); assert.ok(r, n); assert.notEqual(r.strength, 'generic', n);
  }
  const m = relations(get('Destiny HERO - Malicious'), cards).find((x) => x.card.name === 'Fusion Destiny')!; assert.ok(m.groups.summon?.includes('material'));
});
test('relaciones por lo que hace el texto, no por el nombre', () => {
  const r = relations(get('Elemental HERO Stratos'), cards), g = (n: string) => r.find((x) => x.card.name === n)?.groups;
  assert.ok(g('Reinforcement of the Army')?.search); assert.ok(g('Elemental HERO Liquid Soldier')?.recover); assert.ok(g('Vision HERO Faris')?.fetch); assert.ok(g('Xtra HERO Cross Crusader')?.extra);
  assert.equal(g('Ash Blossom & Joyous Spring'), undefined); // las trampas de mano genéricas ya no cuentan como relacionadas
  const rod = relations(get("Magician's Rod"), cards).filter((x) => x.groups.fetch); assert.ok(rod.length > 10 && rod.every((x) => x.card.desc.includes('"Dark Magician"')));
});
test('cada familia va junta, primero la de la carta', () => {
  const src = get('Vision HERO Faris'), s = sections(relations(src, cards).filter((x) => x.groups.archetype), src, cards);
  assert.equal(s[0].title, 'HÉROE Visión'); assert.ok(s[0].items.every((x) => x.card.archetypes.includes('Vision HERO')));
  assert.equal(new Set(s.map((x) => x.title)).size, s.length); assert.ok(s.some((x) => x.title === 'HÉROE Elemental'));
});
test('lector: condiciones, costes y restricciones', () => {
  const e = effects(get('Vision HERO Faris')); assert.equal(e[0].cost[0].do, 'discard'); assert.ok(e[1].lock?.extra && e[1].lock.except);
  assert.equal(effects(get('Mask Change')).some((x) => x.ok), false, 'lo que no se entiende entero no se usa');
  assert.equal(materials(get('Elemental HERO Sunrise'))?.distinct, 'attribute');
});
test('jugada conocida: Fusión del Destino trae a Phoenix Enforcer', () => {
  const main = [id('Fusion Destiny'), ...['Destiny HERO - Malicious', 'Destiny HERO - Dasher', 'Elemental HERO Stratos'].flatMap((n) => [id(n), id(n)])], filler = cards.filter((c) => c.frame === 'normal' && c.level! > 4).slice(0, 33).map((c) => c.id);
  const p = bestPlay([id('Fusion Destiny')], [...main, ...filler], [id('Destiny HERO - Destroyer Phoenix Enforcer')], byId);
  assert.ok(p.field.includes(id('Destiny HERO - Destroyer Phoenix Enforcer')), JSON.stringify(p.steps)); assert.ok(p.stops >= 1);
});
test('ninguna jugada usa más copias de las que lleva el mazo ni rompe lo básico', () => {
  const decks = [...meta, ...['Elemental HERO Stratos', 'Lunalight Tiger', 'Tri-Brigade Nervall', 'Salamangreat Gazelle', 'Blue-Eyes White Dragon', 'Nekroz of Brionac', 'Snake-Eye Ash'].map((n) => buildDeck([get(n)], cards).deck)];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let played = 0, total = 0, worst = 0;
  for (const d of decks) for (let k = 0; k < 15; k++) {
    const hand = draw(d.main as number[], 5, rnd), t = Date.now(), p = bestPlay(hand, d.main, d.extra, byId); worst = Math.max(worst, Date.now() - t); total++; if (p.field.length) played++;
    const all = [...d.main, ...d.extra], end = [...p.field, ...p.back, ...p.hand, ...p.gy];
    for (const x of new Set(end)) assert.ok(end.filter((y) => y === x).length <= all.filter((y: number) => y === x).length, `copias de ${byId.get(x)!.name}`);
    assert.ok(p.field.length <= 6 && p.steps.filter((s) => s.es.startsWith('Invoca de Modo Normal')).length <= 1);
    for (const s of p.steps) { const m = s.es.match(/^Invoca por (Enlace|Sincronía|Xyz)/); if (!m) continue; const [x, ...mats] = s.ids.map((i) => byId.get(i)!), need = materials(x)!; assert.ok(mats.every((c) => need.slots.some((f) => matches(c, f))), s.es); }
  }
  console.log(`manos que arrancan: ${played}/${total}; la más lenta, ${worst} ms`); assert.ok(played / total > 0.5);
});
