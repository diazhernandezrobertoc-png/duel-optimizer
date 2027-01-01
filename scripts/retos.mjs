// Cartas para «Adivina la carta»: monstruos conocidos (12 impresiones o más) con todos los datos y nombre español.
import { readFileSync, writeFileSync } from 'node:fs';
const c = JSON.parse(readFileSync('public/data/catalog.json', 'utf8')).cards.filter((x) => !['spell', 'trap'].includes(x.frame) && x.id < 9e8 && x.nameEs && x.esStatus !== 'pendiente' && x.atk != null && x.attribute && x.race && x.sets.length >= 12);
writeFileSync('public/data/retos.json', JSON.stringify(c.map((x) => [x.id, x.nameEs, x.frame, x.attribute, x.race.trim(), x.link ?? x.level ?? 0, x.atk, x.def ?? -1, x.archetypes]))); console.log(c.length, 'cartas para el reto');
