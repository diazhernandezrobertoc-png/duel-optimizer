// Genera SQL con upserts (repetible sin duplicar): node scripts/to-sql.mjs > carga.sql
import { readFileSync } from 'node:fs';
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const f = read('public/data/catalog.json'), m = read('public/data/manifest.json');
const j = (rows) => `'${JSON.stringify(rows).replace(/'/g, "''")}'::jsonb`;
const upsert = (table, cols, rows, pk) => {
  const names = cols.map((c) => c[0]), rest = names.filter((n) => !pk.includes(n));
  console.log(`insert into ${table} (${names}) select ${names} from jsonb_to_recordset(${j(rows)}) as x(${cols.map((c) => c.join(' '))}) on conflict (${pk}) do ${rest.length ? 'update set ' + rest.map((n) => `${n}=excluded.${n}`) : 'nothing'};`);
};
console.log('begin;');
upsert('cards', [['id', 'bigint'], ['konami_id', 'bigint'], ['name_en', 'text'], ['desc_en', 'text'], ['frame', 'text'], ['type', 'text'], ['race', 'text'], ['attribute', 'text'], ['level', 'int'], ['link', 'int'], ['atk', 'int'], ['def', 'int'], ['archetype', 'text'], ['tcg', 'boolean'], ['cardmarket_metacard_id', 'bigint']],
  f.cards.map((c) => ({ ...c, konami_id: c.konamiId, name_en: c.name, desc_en: c.desc, archetype: c.archetypes.join(' | '), cardmarket_metacard_id: c.metacard })), ['id']);
upsert('card_translations', [['card_id', 'bigint'], ['lang', 'text'], ['name', 'text'], ['effect', 'text'], ['source_url', 'text'], ['status', 'text']],
  f.cards.filter((c) => c.nameEs).map((c) => ({ card_id: c.id, lang: 'es', name: c.nameEs, effect: c.textEs, source_url: c.esSource ?? 'https://github.com/DawnbrandBots/yaml-yugi', status: c.esStatus })), ['card_id', 'lang']);
const prints = new Map();
for (const c of f.cards) for (const [lang, code, n, r, cm] of c.sets) prints.set([c.id, code, f.rarities[r], lang].join('|'), { card_id: c.id, set_code: code, set_name: f.setNames[n], rarity: f.rarities[r], lang, cardmarket_product_id: new Set(cm?.map((x) => x[1])).size === 1 ? cm[0][1] : null });
upsert('card_printings', [['card_id', 'bigint'], ['set_code', 'text'], ['set_name', 'text'], ['rarity', 'text'], ['lang', 'text'], ['cardmarket_product_id', 'bigint']], [...prints.values()], ['card_id', 'set_code', 'rarity', 'lang']);
upsert('banlists', [['effective_date', 'date'], ['card_id', 'bigint'], ['status', 'text'], ['source_url', 'text']],
  f.cards.filter((c) => c.ban !== 'Unlimited').map((c) => ({ effective_date: f.banlist.date, card_id: c.id, status: c.ban, source_url: f.banlist.source })), ['effective_date', 'card_id']);
upsert('card_relations', [['source_id', 'bigint'], ['target_id', 'bigint'], ['kind', 'text'], ['evidence', 'text'], ['reason', 'text'], ['origin', 'text'], ['confidence', 'text'], ['status', 'text']], read('data/relaciones-directas.json'), ['source_id', 'target_id', 'kind']);
upsert('import_versions', [['version', 'text'], ['imported_at', 'timestamptz'], ['source_commit', 'text'], ['cards', 'int']], [{ version: m.version, imported_at: m.imported, source_commit: m.sourceCommit, cards: m.cards }], ['version']);
console.log('commit;');
