// Catálogo comercial de impresiones, aparte del catálogo del Creador de Mazos. Se reparte en 512 archivos pequeños
// para que el servidor compruebe una impresión leyendo solo su trozo. No crea combinaciones: copia las documentadas.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const cat = JSON.parse(readFileSync('public/data/catalog.json', 'utf8')), man = JSON.parse(readFileSync('public/data/manifest.json', 'utf8'));
export const SHARDS = 512;
const hash = (s) => { let h = 2166136261; for (const c of Buffer.from(s)) { h ^= c; h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); };
const shards = Array.from({ length: SHARDS }, () => ({})), ids = new Set(), rarities = {}; let n = 0, same = 0, weak = 0;
for (const c of cat.cards) {
  const p = [], seen = new Set();
  for (const [lang, code, si, ri, cm] of c.sets) {
    const set = cat.setNames[si], rarity = cat.rarities[ri], key = [lang, code, rarity, set].join('|');
    if (seen.has(key)) { same++; continue; } seen.add(key);
    const id = `${c.id}-${hash(key)}`; if (ids.has(id)) throw new Error('Identificador repetido: ' + id + ' ' + key); ids.add(id);
    // Código sin cerrar o rareza sin dato: la fuente no lo da por definitivo.
    const low = !code || code.includes('?') || rarity === 'sin dato' ? 1 : 0; weak += low; n++; rarities[rarity] = (rarities[rarity] ?? 0) + 1;
    p.push([id, lang, code ?? '', set, rarity, cm ?? [], low]);
  }
  shards[c.id % SHARDS][c.id] = { n: c.name, es: c.nameEs ?? null, a: c.archetypes, p };
}
rmSync('public/data/prints', { recursive: true, force: true }); mkdirSync('public/data', { recursive: true });
shards.forEach((cards, i) => writeFileSync(`public/data/p-${i}.json`, JSON.stringify({ source: 'yaml-yugi + YGJSON', checked: man.sourceDate.slice(0, 10), cards })));
writeFileSync('data/informe-impresiones.json', JSON.stringify({ impresiones: n, repetidasUnidas: same, sinConfirmar: weak, fuente: 'yaml-yugi ' + man.sourceCommit.slice(0, 10) + ' + YGJSON ' + man.ygjson, fecha: man.sourceDate, ilustracionDocumentada: 0, rarezas: rarities }, null, 1));
console.log({ n, same, weak });
