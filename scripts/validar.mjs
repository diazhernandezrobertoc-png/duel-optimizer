// Compara los datos recién generados con los publicados y decide si se pueden publicar.
// node scripts/validar.mjs <carpeta anterior> <archivo de estado> [texto de error de la lista]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const [old, out, warnFile] = process.argv.slice(2), json = (p) => JSON.parse(readFileSync(p, 'utf8')), warn = warnFile && existsSync(warnFile) ? readFileSync(warnFile, 'utf8').trim() : '';
const next = json('public/data/catalog.json'), man = json('public/data/manifest.json'), prints = json('data/informe-impresiones.json').impresiones, prev = existsSync(old + '/data/catalog.json') ? json(old + '/data/catalog.json') : null, state = existsSync(old + '/estado.json') ? json(old + '/estado.json') : null;
const errors = [], key = (c) => c.konamiId ?? c.id, diff = { nuevas: [], retiradas: [], cambiadas: [], legalidad: [] };
if (next.cards.length < 13000) errors.push(`solo ${next.cards.length} cartas`);
if (new Set(next.cards.map((c) => c.id)).size !== next.cards.length) errors.push('identificadores repetidos');
if (next.cards.some((c) => !c.name || !Number.isInteger(c.id) || !c.sets.length)) errors.push('cartas incompletas');
if (next.banlist.mismatches.filter((m) => !m.startsWith('Nombre')).length > 3) errors.push('la lista oficial no cuadra con el catálogo: ' + next.banlist.mismatches.slice(0, 5).join('; '));
if (next.cards.filter((c) => c.ban === 'Forbidden').length < 50) errors.push('faltan cartas prohibidas');
if (prev) {
  const a = new Map(prev.cards.map((c) => [key(c), c])), b = new Map(next.cards.map((c) => [key(c), c])), es = (c) => c.nameEs ?? c.name, count = (f) => f.cards.reduce((n, c) => n + c.sets.length, 0);
  for (const [k, c] of b) { const o = a.get(k); if (!o) diff.nuevas.push(es(c)); else { if (o.ban !== c.ban) diff.legalidad.push(`${es(c)}: ${o.ban} → ${c.ban}`); if (['name', 'nameEs', 'desc', 'textEs', 'type', 'attribute', 'atk', 'def', 'level'].some((x) => o[x] !== c[x])) diff.cambiadas.push(es(c)); } }
  for (const [k, c] of a) if (!b.has(k)) diff.retiradas.push(es(c));
  if (diff.retiradas.length > 15) errors.push(`desaparecen ${diff.retiradas.length} cartas`); if (count(next) < count(prev) * 0.98) errors.push('desaparecen demasiadas impresiones'); if (diff.cambiadas.length > 4000) errors.push(`${diff.cambiadas.length} cartas cambiadas de golpe`);
  if (next.banlist.date < prev.banlist.date) errors.push('lista de prohibidas más antigua que la publicada');
}
const cut = Object.fromEntries(Object.entries(diff).map(([k, v]) => [k, { n: v.length, lista: v.slice(0, 40) }])), same = state?.sha256 === man.sha256 && prev;
const base = { revisado: new Date().toISOString(), aviso: warn };
if (errors.length) { writeFileSync(out, JSON.stringify({ ...(state ?? {}), ...base, error: errors.join('. ') }, null, 1)); console.error('NO SE PUBLICA:', errors); process.exit(2); }
writeFileSync(out, JSON.stringify(same ? { ...state, ...base, error: '' } : { ...base, error: '', version: man.version, sha256: man.sha256, generado: man.imported, cartas: next.cards.length, impresiones: prints, lista: next.banlist.date, fuente: man.sourceDate, cambios: cut, commit: '' }, null, 1));
console.log(same ? 'SIN CAMBIOS' : 'PUBLICAR', JSON.stringify(Object.fromEntries(Object.entries(diff).map(([k, v]) => [k, v.length])))); if (!same) writeFileSync(out + '.nuevo', '1');
