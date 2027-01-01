// Importador de catálogo: node scripts/import.mjs <carpeta yaml-yugi> <carpeta yaml-yugi-limit-regulation>
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const [src, lim, ygj] = process.argv.slice(2);
if (!src || !lim || !ygj) throw new Error('Uso: node scripts/import.mjs <yaml-yugi> <yaml-yugi-limit-regulation> <ygjson>');
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim();
const LANGS = ['en', 'de', 'es', 'fr', 'it', 'pt'];
const official = json('data/oficial/banlist-tcg.json');
const checked = json('data/oficial/nombres-verificados.json');
const errors = [];

// YGJSON (datos CC BY 4.0): identificadores de Cardmarket, ilustraciones y contraste de nombres
for (const line of readFileSync(`${ygj}/SHA256SUMS`, 'utf8').split('\n')) {
  const [sum, file] = line.trim().split(/\s+\*?/);
  if (['AllCards.json', 'AllPrintings.json'].includes(file) && createHash('sha256').update(readFileSync(`${ygj}/${file}`)).digest('hex') !== sum)
    throw new Error(`${file} no coincide con SHA256SUMS`);
}
const yc = json(`${ygj}/AllCards.json`), yCards = Object.values(yc.data);
const byKonamiY = new Map(), konamiByOracle = new Map();
for (const c of yCards) if (c.identifiers?.konamiId) { byKonamiY.set(c.identifiers.konamiId, c); konamiByOracle.set(c.oracleId, c.identifiers.konamiId); }
const rar = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const products = new Map();
for (const p of Object.values(json(`${ygj}/AllPrintings.json`).data)) {
  const pid = p.identifiers?.cardmarketProductId;
  if (p.market !== 'tcg' || !['es', 'en'].includes(p.language) || !pid) continue;
  const key = [konamiByOracle.get(p.oracleId), p.language, p.number, p.rarity].join('|');
  const eds = products.get(key) ?? products.set(key, new Map()).get(key);
  (eds.get(p.edition) ?? eds.set(p.edition, new Set()).get(p.edition)).add(pid);
}
let ambiguous = 0;
const differences = [];

// 1. Cartas TCG, sin duplicados por konami_id
const groups = new Map();
for (const f of readdirSync(`${src}/data/cards`).filter((f) => f.endsWith('.json'))) {
  let d;
  try { d = json(`${src}/data/cards/${f}`); if (!d.name?.en) throw new Error('sin nombre inglés'); }
  catch (e) { errors.push(`${f}: ${e.message}`); continue; }
  if (!LANGS.some((l) => d.sets?.[l]?.length)) continue; // solo OCG o sin impresiones TCG
  if (/\bToken\b/.test(d.monster_type_line ?? '')) continue;
  const key = d.konami_id ?? f;
  (groups.get(key) ?? groups.set(key, []).get(key)).push(d);
}

// 2. Banlist: regulación vigente e historial
const dir = `${lim}/data/tcg`;
const vectors = readdirSync(dir).filter((f) => /^\d{4}-\d\d-\d\d\.vector\.json$/.test(f)).sort().map((f) => json(`${dir}/${f}`));
const current = vectors.filter((v) => v.date <= official.date).at(-1);
if (current.date !== official.date) errors.push(`AVISO: la fuente secundaria (${current.date}) aún no tiene la lista oficial (${official.date}). Manda la oficial.`);
if (vectors.at(-1).date > official.date) errors.push(`AVISO: hay una lista posterior (${vectors.at(-1).date}); importa la nueva lista oficial.`);

const cards = [], used = new Set();
for (const list of groups.values()) {
  list.sort((a, b) => (b.sets.en?.length ?? 0) - (a.sets.en?.length ?? 0));
  const d = list[0], line = d.monster_type_line ?? '';
  const ids = [...new Set(list.map((x) => x.password).filter(Boolean))];
  const id = ids[0] ?? 900000000 + (d.konami_id ?? d.yugipedia_page_id);
  const frame = d.card_type !== 'Monster' ? d.card_type.toLowerCase()
    : ['Fusion', 'Synchro', 'Xyz', 'Link', 'Ritual', 'Normal'].filter((t) => line.split(' / ').includes(t)).map((t) => t.toLowerCase())[0] ?? 'effect';
  if (used.has(id)) { errors.push(`ID repetido ${id}: ${d.name.en}`); continue; }
  used.add(id);
  // Los nombres españoles de la lista oficial de Konami Europa también son oficiales.
  const listed = official.names?.[d.konami_id]?.[1];
  const ok = checked[d.konami_id] ?? (listed && { name: listed, url: official.source });
  const esUnofficial = Boolean(d.is_translation_unofficial?.name?.es);
  let esStatus = 'pendiente', nameEs, textEs;
  if (d.name.es && !esUnofficial) { esStatus = 'secundaria'; nameEs = d.name.es; textEs = d.text?.es; }
  if (ok) esStatus = 'oficial';
  const y = byKonamiY.get(d.konami_id), yName = y?.names?.es;
  if (!ok && yName) {
    if (!nameEs) { esStatus = 'secundaria'; nameEs = yName; textEs = y.text?.es?.effect; }
    else if (yName !== nameEs) { esStatus = 'pendiente'; differences.push({ konamiId: d.konami_id, yamlYugi: nameEs, ygjson: yName }); }
  }
  if (ok) { nameEs = ok.name; textEs ??= y?.text?.es?.effect; }
  // Una carta nueva sin contraseña lleva un número provisional: se recuerda para no perderla en los mazos.
  const arts = [...new Set([...(y?.images ?? []).map((i) => i.id).filter(Boolean), ...(d.konami_id ? [900000000 + d.konami_id] : [])])];
  const desc = [d.pendulum_effect?.en ?? (typeof d.pendulum_effect === 'string' ? d.pendulum_effect : undefined), d.text?.en].filter(Boolean).join('\n');
  cards.push({
    id, altIds: [...new Set([...ids.slice(1), ...arts.filter((a) => a !== id)])], konamiId: d.konami_id, metacard: y?.identifiers?.cardmarketMetacardId, name: d.name.en, nameEs, textEs, esStatus,
    esSource: esStatus === 'oficial' ? ok.url : undefined,
    desc, materials: d.materials, type: [d.card_type, line, d.property].filter(Boolean).join(' · '), frame,
    race: d.card_type === 'Monster' ? line.split(' / ')[0] : d.property ?? '', attribute: d.attribute,
    level: d.level ?? d.rank, link: d.link_arrows?.length, atk: typeof d.atk === 'number' ? d.atk : undefined,
    def: typeof d.def === 'number' ? d.def : undefined, archetypes: d.series ?? [],
    ban: ['Forbidden', 'Limited', 'Semi-Limited'][(official.limits ?? current.regulation)[d.konami_id]] ?? 'Unlimited', tcg: true,
    sets: ['es', 'en'].flatMap((lang) => (d.sets[lang] ?? []).flatMap((s) =>
      (s.rarities?.length ? s.rarities : ['sin dato']).map((rarity) => {
        const eds = products.get([d.konami_id, lang, s.set_number, rar(rarity)].join('|'));
        // Solo se acepta un producto si es único para esa edición
        const cm = eds ? [...eds].flatMap(([edition, set]) => { if (set.size > 1) { ambiguous++; return []; } return [[edition, [...set][0]]]; }) : [];
        return { lang, code: s.set_number, name: s.set_name, rarity, cm };
      }))),
  });
}
cards.sort((a, b) => a.id - b.id);

// 3. Contraste carta a carta con la lista oficial de Konami
const norm = (s) => s.toUpperCase().replace(/[^\p{L}\p{N}★☆]/gu, '');
const mismatches = [];
if (official.limits) { const have = new Map(cards.map((c) => [c.konamiId, c])); for (const [id, v] of Object.entries(official.limits)) if (!have.has(+id)) mismatches.push(`${['Prohibida', 'Limitada', 'Semilimitada'][v]}: falta ${official.names[id][0]}`); else if (norm(have.get(+id).name) !== norm(official.names[id][0])) mismatches.push(`Nombre distinto: ${official.names[id][0]} / ${have.get(+id).name}`); }
else for (const [key, ban] of [['forbidden', 'Forbidden'], ['limited', 'Limited'], ['semilimited', 'Semi-Limited']]) {
  const want = new Set(official[key].map(norm)), have = new Set(cards.filter((c) => c.ban === ban).map((c) => norm(c.name)));
  for (const n of official[key]) if (!have.has(norm(n))) mismatches.push(`${ban}: falta ${n}`);
  for (const c of cards) if (c.ban === ban && !want.has(norm(c.name))) mismatches.push(`${ban}: sobra ${c.name}`);
}
if (cards.length < 13000) throw new Error(`Solo ${cards.length} cartas: importación descartada.`);

const history = [];
const byKonami = new Map(cards.map((c) => [c.konamiId, c.name]));
if (official.limits && current.date !== official.date) vectors.splice(vectors.indexOf(current) + 1, Infinity, { date: official.date, regulation: official.limits });
else vectors.splice(vectors.indexOf(current) + 1);
const label = (v) => ['Prohibida', 'Limitada a 1', 'Semilimitada a 2'][v] ?? 'Sin restricción';
for (let i = 1; i < vectors.length; i++) {
  const a = vectors[i - 1].regulation, b = vectors[i].regulation;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
    if (a[k] !== b[k] && byKonami.has(+k)) history.unshift({ date: vectors[i].date, name: byKonami.get(+k), from: label(a[k]), to: label(b[k]) });
}

const banlist = { date: official.date, source: official.source, region: official.region, format: official.format, mismatches };
const sourceCommit = git(src, 'rev-parse', 'HEAD'), limitCommit = git(lim, 'rev-parse', 'HEAD');
// Los nombres de set y rarezas se repiten miles de veces: se guardan una sola vez.
const setNames = [], rarities = [], at = (list, idx, v) => idx.get(v) ?? (idx.set(v, list.push(v) - 1), list.length - 1), si = new Map(), ri = new Map();
const packed = cards.map((c) => ({ ...c, sets: c.sets.map((s) => [s.lang, s.code, at(setNames, si, s.name), at(rarities, ri, s.rarity), ...(s.cm.length ? [s.cm] : [])]) }));
const body = JSON.stringify({ setNames, rarities, cards: packed, history: history.slice(0, 600), banlist });
const sha256 = createHash('sha256').update(body).digest('hex');
const count = (f) => cards.filter(f).length;
const report = {
  cartas: cards.length, nombreEspanolOficial: count((c) => c.esStatus === 'oficial'), nombreEspanolSecundario: count((c) => c.esStatus === 'secundaria'),
  nombreEspanolPendiente: count((c) => c.esStatus === 'pendiente'), textoEspanol: count((c) => c.textEs), conImpresionEspanola: count((c) => c.sets.some((s) => s.lang === 'es')),
  impresionesEs: cards.reduce((n, c) => n + c.sets.filter((s) => s.lang === 'es').length, 0), impresionesEn: cards.reduce((n, c) => n + c.sets.filter((s) => s.lang === 'en').length, 0),
  sinPassword: count((c) => c.id >= 900000000), conArquetipo: count((c) => c.archetypes.length), conMetacardCardmarket: count((c) => c.metacard), productosCardmarket: new Set(cards.flatMap((c) => c.sets.flatMap((s) => s.cm.map((x) => x[1])))).size,
  impresionesEsConProducto: cards.reduce((n, c) => n + c.sets.filter((s) => s.lang === 'es' && s.cm.length).length, 0), correspondenciasAmbiguas: ambiguous,
  diferenciasNombre: differences, imagenesAlmacenadas: 0,
  discrepanciasBanlist: mismatches, errores: errors,
};
const manifest = { version: sha256.slice(0, 12), sha256, imported: new Date().toISOString(), sourceDate: git(src, 'log', '-1', '--format=%cI'), sourceCommit, limitCommit, banlist: official.date, cards: cards.length, ygjson: `${yc.meta.version} (${yc.meta.date})` };
mkdirSync('public/data', { recursive: true });
const prev = existsSync('public/data/manifest.json') ? json('public/data/manifest.json') : null;
writeFileSync('public/data/catalog.json', body);
writeFileSync('public/data/manifest.json', JSON.stringify(manifest, null, 1));
const log = existsSync('data/importaciones.json') ? json('data/importaciones.json') : [];
if (prev?.sha256 !== sha256) log.push(manifest);
writeFileSync('data/importaciones.json', JSON.stringify(log, null, 1));
writeFileSync('data/informe-cobertura.json', JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, discrepanciasBanlist: mismatches.slice(0, 30), errores: errors.slice(0, 15), version: manifest.version, MB: (body.length / 1e6).toFixed(1) }, null, 1));
