// Convierte una copia descargada en SQL: node scripts/restaurar.mjs copia.json > restaurar.sql
// Se carga siempre en una base NUEVA con las tablas ya creadas (server/*.sql). Nunca encima de la de producción.
import { readFileSync, readdirSync } from 'node:fs';
const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`), c = JSON.parse(readFileSync(process.argv[2], 'utf8')); if (c.app !== 'duel-optimizer') throw new Error('No es una copia de DUEL OPTIMIZER.');
// Los disparadores anotan movimientos y contadores: se quitan durante la carga porque la copia ya los trae.
const triggers = readdirSync('server').filter((f) => f.endsWith('.sql')).flatMap((f) => readFileSync('server/' + f, 'utf8').split('\n').filter((l) => l.startsWith('create trigger')));
for (const t of triggers) console.log(`drop trigger if exists ${t.match(/if not exists (\w+)/)[1]};`);
const order = Object.keys(c.tables); for (const t of order) { console.log(`delete from ${t};`); for (const r of c.tables[t]) { const k = Object.keys(r); console.log(`insert into ${t}(${k.join(', ')}) values(${k.map((x) => lit(r[x])).join(', ')});`); } }
for (const t of triggers) console.log(t);
