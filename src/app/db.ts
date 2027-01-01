import type { Card, Deck } from '../core/types';
const open = () => new Promise<IDBDatabase>((ok, ko) => {
  const r = indexedDB.open('duel-optimizer', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
});
// Datos personales separados por cuenta. La primera cuenta que entra en el dispositivo conserva lo que ya había.
export const SYNCED = ['decks', 'coleccion', 'coleccion_antigua', 'compra', 'combos', 'meta', 'duelos'];
// «nube» es la versión guardada y «sucio» cuenta los cambios sin subir.
const PERSONAL = [...SYNCED, 'arena', 'nube', 'sucio', 'legalidad'];
let changed = () => {};
export const onChange = (f: () => void) => { changed = f; };
let prefix = '';
export async function setUser(id: string) {
  prefix = '';
  let first = await get<string>('primera_cuenta');
  if (!first) await put('primera_cuenta', (first = id));
  if (first !== id) prefix = id + ':';
}
const full = (key: string) => (PERSONAL.includes(key) ? prefix + key : key);
export async function get<T>(key: string): Promise<T | undefined> {
  const db = await open();
  return new Promise((ok, ko) => { const r = db.transaction('kv').objectStore('kv').get(full(key)); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
}
/** Guarda y, si cambia algo que va a la nube, lo marca para subir. */
export async function put(key: string, value: unknown) {
  if (SYNCED.includes(key) && JSON.stringify(await get(key)) !== JSON.stringify(value)) {
    await write(key, value);
    await write('sucio', ((await get<number>('sucio')) ?? 0) + 1);
    changed();
  } else await write(key, value);
}
/** Guarda sin marcar cambios (datos que vienen de la nube). */
export async function write(key: string, value: unknown) {
  const db = await open();
  return new Promise<void>((ok, ko) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(value, full(key)); t.oncomplete = () => ok(); t.onerror = () => ko(t.error); });
}
/** Borra de este dispositivo los datos de la cuenta abierta. */
export async function wipe() {
  const db = await open();
  return new Promise<void>((ok, ko) => { const t = db.transaction('kv', 'readwrite'), s = t.objectStore('kv'); for (const k of PERSONAL) s.delete(full(k)); t.oncomplete = () => ok(); t.onerror = () => ko(t.error); });
}
export interface Stored { manifest: Manifest; file: any }
export interface Manifest { version: string; sha256: string; imported: string; sourceDate: string; banlist: string; cards: number; ygjson?: string }
export interface Item { key: string; id: number; code?: string; rarity?: string; lang: string; edition: string; product?: number; qty: number; done: boolean }
