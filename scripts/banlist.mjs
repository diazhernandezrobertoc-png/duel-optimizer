// Descarga la lista oficial europea y la deja en data/oficial/banlist-tcg.json. Si falla, conserva la última válida.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { OFFICIAL, PAGE, compare, readOfficial } from '../server/banlist.js';
const file = 'data/oficial/banlist-tcg.json', prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
let error = '';
try {
  const r = await fetch(OFFICIAL, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error('HTTP ' + r.status);
  const next = readOfficial(await r.json()), d = compare(prev?.limits ? prev : null, next); if (d.error) throw new Error(d.error);
  const today = new Date().toISOString().slice(0, 10); if (next.date > today) throw new Error(`la lista del ${next.date} todavía no está en vigor`);
  writeFileSync(file, JSON.stringify({ region: 'TCG Europa', format: 'Avanzado', source: PAGE, retrieved: today, ...next }, null, 1));
} catch (e) { error = 'Lista oficial: ' + e.message; console.error(error); }
writeFileSync(process.argv[2] ?? '/tmp/banlist-error.txt', error);
