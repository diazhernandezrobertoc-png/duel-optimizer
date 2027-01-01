import type { Card, Deck } from '../core/types';
const open = () => new Promise<IDBDatabase>((ok, ko) => {
  const r = indexedDB.open('duel-optimizer', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
});
// Datos personales separados por cuenta. La primera cuenta que entra en el dispositivo conserva lo que ya había.
const PERSONAL = ['decks', 'coleccion', 'compra', 'combos', 'meta', 'nube'];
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
export async function put(key: string, value: unknown) {
  const db = await open();
  return new Promise<void>((ok, ko) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(value, full(key)); t.oncomplete = () => ok(); t.onerror = () => ko(t.error); });
}
export interface Stored { manifest: Manifest; file: any }
export interface Manifest { version: string; sha256: string; imported: string; sourceDate: string; banlist: string; cards: number; ygjson?: string }
export interface Item { key: string; id: number; code?: string; rarity?: string; lang: string; edition: string; product?: number; qty: number; done: boolean }
