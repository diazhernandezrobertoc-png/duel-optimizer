// Lectura de CSV y Excel (.xlsx) y reconocimiento de impresiones. Todo ocurre en el dispositivo; el servidor vuelve a validar cada fila.
import type { Card } from './types';
import { displayName, fold } from './cards';
export const MAX_ROWS = 1000, MAX_FILE = 5e6, MAX_XML = 3e7;
export type Field = 'code' | 'name' | 'set' | 'rarity' | 'lang' | 'condition' | 'edition' | 'qty' | 'price';
export const FIELDS: Record<Field, string> = { code: 'Código', name: 'Nombre', set: 'Expansión', rarity: 'Rareza', lang: 'Idioma', condition: 'Estado', edition: 'Edición', qty: 'Cantidad', price: 'Precio' };
export type Columns = Partial<Record<Field, number>>;
export interface Choice { print: string; card: number; name: string; code: string; rarity: string; lang: string; setName: string }
export interface Line { row: number; raw: string; choice?: Choice; options: Choice[]; condition: number; edition: string; qty: number; price: number | null; problem: '' | 'print' | 'qty' | 'price' | 'same'; notes: string[] }

/* ---------- archivos ---------- */
export function csv(text: string): string[][] {
  text = text.replace(/^\ufeff/, ''); const first = text.slice(0, text.search(/\r|\n/) + 1 || undefined).replace(/"[^"]*"/g, ''), sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  const end = () => { row.push(cell.trim()); cell = ''; if (row.some(Boolean)) rows.push(row); row = []; if (rows.length > MAX_ROWS + 1) throw new Error(`El archivo tiene más de ${MAX_ROWS} filas. Divídelo en varios.`); };
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (c === sep) { row.push(cell.trim()); cell = ''; } else if (c === '\n' || c === '\r') { if (cell || row.length) end(); } else cell += c; }
  if (cell || row.length) end(); return rows;
}
const plain = (s: string) => s.replace(/<[^>]*>/g, '').replace(/&(?:lt|gt|quot|apos|amp|#x[0-9a-f]{1,6}|#\d{1,7});/gi, (m) => { const k = m.slice(1, -1).toLowerCase(), n = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[k]; if (n) return n; const v = k[1] === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1)); return v > 0 && v <= 0x10ffff ? String.fromCodePoint(v) : ''; });
const attr = (s: string, k: string) => s.match(new RegExp(`(?:^|\\s)${k}="([^"]*)"`))?.[1];
/** Un .xlsx es un ZIP con XML dentro. Se leen solo los textos y números: ni fórmulas ni macros. */
export async function xlsx(buf: ArrayBuffer): Promise<string[][]> {
  const d = new DataView(buf), bad = () => { throw new Error('Ese archivo de Excel está dañado o no es un .xlsx.'); }; let e = buf.byteLength - 22; while (e >= 0 && e > buf.byteLength - 66000 && d.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0 || d.getUint32(e, true) !== 0x06054b50) return bad();
  const files = new Map<string, { at: number; size: number; how: number }>(), n = d.getUint16(e + 10, true); let p = d.getUint32(e + 16, true); if (n > 2000) bad();
  for (let i = 0; i < n; i++) { if (p + 46 > buf.byteLength || d.getUint32(p, true) !== 0x02014b50) bad(); const nl = d.getUint16(p + 28, true); files.set(new TextDecoder().decode(new Uint8Array(buf, p + 46, nl)), { how: d.getUint16(p + 10, true), size: d.getUint32(p + 20, true), at: d.getUint32(p + 42, true) }); p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true); }
  let total = 0;
  const open = async (name: string) => { const f = files.get(name); if (!f) return ''; if (f.at + 30 > buf.byteLength || d.getUint32(f.at, true) !== 0x04034b50) bad(); const s = f.at + 30 + d.getUint16(f.at + 26, true) + d.getUint16(f.at + 28, true), data = new Uint8Array(buf, s, f.size); if (f.how === 0) { total += data.length; return new TextDecoder().decode(data); } if (f.how !== 8) bad();
    const r = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), t = new TextDecoder(); let out = '';
    for (;;) { const x = await r.read(); if (x.done) return out + t.decode(); total += x.value.length; if (total > MAX_XML) { r.cancel().catch(() => {}); throw new Error('El Excel ocupa demasiado al abrirlo. Guárdalo como CSV.'); } out += t.decode(x.value, { stream: true }); } };
  const book = await open('xl/workbook.xml'), sheet = book.match(/<(?:\w+:)?sheet\s([^>]*)>/)?.[1], rid = sheet && attr(sheet, 'r:id'), rel = (await open('xl/_rels/workbook.xml.rels')).match(/<Relationship\s[^>]*>/g)?.find((x) => attr(x.slice(13), 'Id') === rid), target = rel && attr(rel.slice(13), 'Target');
  const xml = (await open(target ? (target.startsWith('/') ? target.slice(1) : 'xl/' + target) : 'xl/worksheets/sheet1.xml')).replace(/<(\/?)x:/g, '<$1'); if (!xml) bad();
  const shared = ((await open('xl/sharedStrings.xml')).replace(/<(\/?)x:/g, '<$1').match(/<si>[\s\S]*?<\/si>/g) ?? []).map((s) => (s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').match(/<t(?:\s[^>]*)?>[\s\S]*?<\/t>/g) ?? []).map(plain).join(''));
  const rows: string[][] = [];
  for (const m of xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) { const row: string[] = [];
    for (const c of m[1].matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) { const ref = attr(c[1] ?? '', 'r')?.match(/^[A-Z]{1,3}/)?.[0], col = ref ? [...ref].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : row.length, kind = attr(c[1] ?? '', 't'), body = c[2] ?? '', v = body.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1]; if (col > 60) continue;
      row[col] = (kind === 's' ? shared[Number(v)] ?? '' : kind === 'inlineStr' ? (body.match(/<t(?:\s[^>]*)?>[\s\S]*?<\/t>/g) ?? []).map(plain).join('') : kind === 'e' || v === undefined ? '' : (kind && kind !== 'n') || !/^-?\d*\.\d+(E[+-]?\d+)?$/i.test(v) ? plain(v) : Number(v).toFixed(2)).trim(); }
    const full = Array.from(row, (x) => x ?? ''); if (full.some(Boolean)) rows.push(full); if (rows.length > MAX_ROWS + 1) throw new Error(`El archivo tiene más de ${MAX_ROWS} filas. Divídelo en varios.`); }
  return rows;
}
export async function read(name: string, buf: ArrayBuffer): Promise<string[][]> {
  if (buf.byteLength > MAX_FILE) throw new Error('El archivo supera los 5 MB.'); const b = new Uint8Array(buf);
  if (b[0] === 0x50 && b[1] === 0x4b) return xlsx(buf); if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error('Es un Excel antiguo (.xls). Guárdalo como .xlsx o .csv.');
  let t: string; try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('windows-1252').decode(buf); } if (t.includes('\0')) throw new Error('Ese archivo no es un CSV ni un Excel.'); return csv(t);
}

/* ---------- columnas y valores ---------- */
const HEADS: Record<Field, string[]> = { code: ['codigo', 'code', 'set code', 'card code', 'numero', 'number', 'ref', 'referencia', 'sku'], name: ['nombre', 'name', 'carta', 'card', 'card name', 'producto', 'product', 'articulo'], set: ['expansion', 'set', 'set name', 'coleccion', 'edition name'], rarity: ['rareza', 'rarity'], lang: ['idioma', 'language', 'lang'], condition: ['estado', 'condition', 'cond', 'conservacion'], edition: ['edicion', 'edition', 'printing', 'first edition'], qty: ['cantidad', 'qty', 'quantity', 'unidades', 'stock', 'copias', 'amount', 'count', 'cant'], price: ['precio', 'price', 'pvp', 'importe', 'precio unidad', 'precio venta', 'unit price', 'precio unitario'] };
const head = (s: string) => fold(s).replace(/[^a-z0-9]+/g, ' ').trim();
export function columns(first: string[]): Columns { const h = first.map(head), out: Columns = {}, used = new Set<number>(); for (const exact of [true, false]) for (const f of Object.keys(HEADS) as Field[]) { if (out[f] !== undefined) continue; const i = h.findIndex((x, k) => !used.has(k) && x && HEADS[f].some((w) => (exact ? x === w : x.split(' ').includes(w)))); if (i >= 0) { out[f] = i; used.add(i); } } return out; }
/** Céntimos, o NaN si no se entiende. «1.234» es dudoso (¿mil o uno?) y no se adivina. */
export function money(s: string): number { const t = s.replace(/[\s€\u00a0]|eur(os?)?/gi, ''); let m: RegExpMatchArray | null; if (/^\d{1,6}([.,]\d{1,2})?$/.test(t)) return Math.round(Number(t.replace(',', '.')) * 100); if ((m = t.match(/^(\d{1,3}(?:([.,])\d{3})+)([.,])(\d{1,2})$/)) && m[2] !== m[3]) return Math.round(Number(m[1].replace(/[.,]/g, '') + '.' + m[4]) * 100); return NaN; }
const whole = (s: string) => (/^\d{1,4}([.,]0+)?$/.test(s.trim()) ? parseInt(s, 10) : NaN);
const COND: Record<string, number> = { perfecto: 4, mint: 4, mt: 4, m: 4, 'near mint': 4, nm: 4, nueva: 4, bien: 3, excellent: 3, excelente: 3, ex: 3, good: 3, gd: 3, regular: 2, 'light played': 2, 'lightly played': 2, lp: 2, played: 2, pl: 2, mal: 1, poor: 1, po: 1, damaged: 1 };
const LANGS: Record<string, string> = { es: 'es', sp: 'es', espanol: 'es', spanish: 'es', castellano: 'es', en: 'en', ingles: 'en', english: 'en', fr: 'fr', frances: 'fr', french: 'fr', de: 'de', aleman: 'de', german: 'de', it: 'it', italiano: 'it', italian: 'it', pt: 'pt', portugues: 'pt', portuguese: 'pt', ja: 'ja', jp: 'ja', japones: 'ja', japanese: 'ja', ko: 'ko', kr: 'ko', coreano: 'ko', korean: 'ko' };
const EDIT: Record<string, string> = { '1': 'first', '1a': 'first', '1a edicion': 'first', 'primera edicion': 'first', primera: 'first', first: 'first', 'first edition': 'first', '1st': 'first', '1st edition': 'first', unlimited: 'unlimited', ilimitada: 'unlimited', limited: 'limited', limitada: 'limited' };
const RARE: Record<string, string> = { comun: 'common', rara: 'rare', 'super rara': 'super rare', 'ultra rara': 'ultra rare', 'secret rara': 'secret rare', secreta: 'secret rare', 'rara secreta': 'secret rare', 'ultimate rara': 'ultimate rare', starlight: 'starlight rare', 'quarter century': 'quarter century secret rare', qcsr: 'quarter century secret rare', 'quarter century rare': 'quarter century secret rare', 'collectors rare': "collector's rare", "collector s rare": "collector's rare", 'prismatic secret': 'prismatic secret rare', 'super': 'super rare', 'ultra': 'ultra rare', secret: 'secret rare', ultimate: 'ultimate rare', ghost: 'ghost rare' };
const rare = (s: string) => { const k = fold(s).trim(); return RARE[k] ?? k; };

/* ---------- reconocimiento ---------- */
const utf = new TextEncoder(), fnv = (s: string) => { let h = 2166136261; for (const c of utf.encode(s)) { h ^= c; h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); };
/** Mismo identificador que usa el servidor: sale de idioma, código, rareza y expansión. */
export const printId = (card: number, lang: string, code: string, rarity: string, set: string) => `${card}-${fnv([lang, code, rarity, set].join('|'))}`;
const choices = (c: Card): Choice[] => { const m = new Map<string, Choice>(); for (const s of c.sets) { const print = printId(c.id, s.lang, s.code, s.rarity, s.name); m.set(print, { print, card: c.id, name: displayName(c), code: s.code ?? '', rarity: s.rarity, lang: s.lang, setName: s.name }); } return [...m.values()]; };
export function indexer(cards: Card[]) {
  const code = new Map<string, Card[]>(), name = new Map<string, Card[]>(), put = (m: Map<string, Card[]>, k: string, c: Card) => { const l = m.get(k); if (!l) m.set(k, [c]); else if (!l.includes(c)) l.push(c); };
  for (const c of cards) { for (const s of c.sets) if (s.code) put(code, s.code.toUpperCase(), c); put(name, fold(c.name), c); if (c.nameEs) put(name, fold(c.nameEs), c); } return { code, name };
}
export function recognise(rows: string[][], col: Columns, ix: ReturnType<typeof indexer>, by: { condition: number; price: boolean }, from = 2): Line[] {
  const lines = rows.map((r, k) => { const at = (f: Field) => (col[f] === undefined ? '' : (r[col[f]!] ?? '').slice(0, 200)), notes: string[] = [], code = at('code').toUpperCase().replace(/\s+/g, ''), name = fold(at('name')).trim(), lang = at('lang') ? LANGS[fold(at('lang')).trim()] : undefined, rarity = at('rarity') ? rare(at('rarity')) : '', set = fold(at('set')).trim();
    let cards = code ? ix.code.get(code) ?? [] : ix.name.get(name) ?? []; if (code && name && cards.length && !cards.some((c) => fold(c.name) === name || fold(c.nameEs ?? '') === name)) notes.push('el nombre no coincide con el código'); if (code && cards.length > 1 && name) { const only = cards.filter((c) => fold(c.name) === name || fold(c.nameEs ?? '') === name); if (only.length) cards = only; }
    const all = cards.flatMap(choices).filter((c) => !code || c.code.toUpperCase() === code); let options = all;
    const narrow = (on: boolean, what: string, f: (c: Choice) => boolean) => { if (!on) return; const x = options.filter(f); if (x.length) options = x; else if (options.length) notes.push(what); };
    if (at('lang') && !lang) notes.push('idioma no reconocido'); narrow(!!lang, 'no consta en ese idioma', (c) => c.lang === lang); narrow(!!rarity, 'no consta con esa rareza', (c) => fold(c.rarity) === rarity); narrow(!!set && !code, 'no consta en esa expansión', (c) => fold(c.setName) === set);
    const mism = notes.length > 0, cond = at('condition') ? COND[fold(at('condition')).trim()] : undefined; if (at('condition') && !cond) notes.push('estado no reconocido'); const ed = at('edition') ? EDIT[fold(at('edition')).replace(/[ªº]/g, 'a').trim()] : ''; if (ed === undefined) notes.push('edición no reconocida');
    const qty = at('qty') ? whole(at('qty')) : NaN, price = at('price') ? money(at('price')) : null, l: Line = { row: from + k, raw: [at('code'), at('name'), at('rarity')].filter(Boolean).join(' · ') || r.filter(Boolean).slice(0, 3).join(' · ').slice(0, 120), choice: options.length === 1 && !mism ? options[0] : undefined, options: options.slice(0, 80), condition: cond ?? by.condition, edition: ed ?? '', qty, price, problem: '', notes }; return l; });
  return check(lines, by.price);
}
/** Recalcula los problemas: sin versión, cantidad, precio o repetida. */
export function check(lines: Line[], price: boolean): Line[] { const seen = new Set<string>(); return lines.map((l) => { const k = l.choice && [l.choice.print, l.edition, l.condition].join('|'), problem: Line['problem'] = !l.choice ? 'print' : !(Number.isInteger(l.qty) && l.qty > 0 && l.qty <= 9999) ? 'qty' : Number.isNaN(l.price) || (price && l.price === null) || (l.price !== null && !(l.price >= 1 && l.price <= 1e7)) ? 'price' : seen.has(k!) ? 'same' : ''; if (!problem) seen.add(k!); return { ...l, problem }; }); }
/** Junta las repetidas que solo cambian en la cantidad; si el precio es otro, se deja para revisar. */
export function joinSame(lines: Line[], price: boolean): Line[] { const first = new Map<string, number>(), out: Line[] = []; for (const l of lines) { const k = l.choice ? [l.choice.print, l.edition, l.condition].join('|') : '', i = first.get(k); if (k && i !== undefined && l.problem === 'same' && out[i].price === l.price && Number.isInteger(l.qty)) { out[i] = { ...out[i], qty: out[i].qty + l.qty, notes: [...out[i].notes, `unida con la fila ${l.row}`] }; continue; } if (k && i === undefined && !l.problem) first.set(k, out.length); out.push(l); } return check(out, price); }
/** Una hoja de cálculo no debe ejecutar nada al abrir lo que exportamos. */
export const safeCell = (s: unknown) => { const t = String(s ?? ''); return '"' + (/^[=+\-@\t\r]/.test(t) ? "'" : '') + t.replace(/"/g, '""') + '"'; };
