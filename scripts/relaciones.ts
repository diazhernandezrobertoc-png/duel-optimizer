// Exporta las relaciones textuales directas a data/relaciones-directas.json
import { readFileSync, writeFileSync } from 'node:fs';
import { unpack } from '../src/core/cards';
import { directReason } from '../src/core/relations';
const cards = unpack(JSON.parse(readFileSync('public/data/catalog.json', 'utf8')));
const byName = new Map(cards.map((c) => [c.name, c]));
const rows = [];
for (const c of cards)
  for (const n of new Set([...c.desc.matchAll(/"([^"]+)"/g)].map((m) => m[1]))) {
    const t = byName.get(n);
    if (!t || t.id === c.id) continue;
    const reason = directReason(c, n, t.archetypes.includes(n));
    if (reason) rows.push({ source_id: t.id, target_id: c.id, kind: 'direct', evidence: 'texto', reason, origin: 'texto inglés (yaml-yugi)', confidence: 'alta', status: 'derivada automáticamente' });
  }
writeFileSync('data/relaciones-directas.json', JSON.stringify(rows));
console.log('relaciones directas:', rows.length);
