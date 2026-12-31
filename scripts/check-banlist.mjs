// Falla si Konami enlaza una lista distinta de la importada.
import { readFileSync } from 'node:fs';
const have = JSON.parse(readFileSync('data/oficial/banlist-tcg.json', 'utf8')).date;
const html = await (await fetch('https://www.yugioh-card.com/en/limited/')).text();
const latest = [...html.matchAll(/list_(\d{4}-\d\d-\d\d)/g)].map((m) => m[1]).sort().at(-1);
if (latest !== have) { console.error(`Hay que importar la lista oficial: publicada ${latest ?? 'no detectada'}, importada ${have}.`); process.exit(1); }
console.log('Banlist al día:', have);
