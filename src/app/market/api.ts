import { req } from '../session';
export interface PrintInfo { name: string; nameEn: string; code: string; setName: string; rarity: string; lang: string; art: string; image?: number | null; category?: string; shopName?: string | null }
export interface Print extends Omit<PrintInfo, 'name' | 'nameEn' | 'image' | 'category' | 'shopName'> { id: string; cm: [string, number][]; finish: string; product: string; status: string; trust: string; source: string; sourceId: string; checked: number; notes: string; merged?: string }
export interface Offer extends PrintInfo { id: number; card: number; print: string; edition: string; condition: number; price: number; qty: number; comment: string; featured: number; created: number; seller: string; username: string; avatar: number | null; marks: string | null; shop: number; founder?: number | null }
export interface Item extends PrintInfo { id: number; print: string; card: number; edition: string; condition: number; qty: number; cost: number | null; notes: string; used: number; listing: { id: number; price: number; qty: number; held: number; status: string; comment: string; condition: number } | null }
export interface Order extends PrintInfo { id: number; listing: number; kind: 'buy' | 'offer'; card: number; print: string; edition: string; condition: number; qty: number; price: number; total: number; status: string; rev: number; grp: string; shop: number; mine: 'buyer' | 'seller'; myTurn: boolean; sellerDone: boolean; buyerDone: boolean; other: string | null; chat: string | null; created: number; updated: number; expires: number }
export interface Trader { username: string | null; banned: string | null; accepted: boolean; waiting: number; cart: number; store: string | null }

export const CONDITION = ['', 'Mal', 'Regular', 'Bien', 'Perfecto'];
export const EDITION: Record<string, string> = { '': 'Sin indicar', first: '1ª edición', unlimited: 'Ilimitada', limited: 'Limitada' };
export const LANG: Record<string, string> = { es: 'Español', en: 'Inglés', fr: 'Francés', de: 'Alemán', it: 'Italiano', pt: 'Portugués', ja: 'Japonés', ko: 'Coreano' };
const RARITY: Record<string, string> = { Common: 'Común', Rare: 'Rara', 'Super Rare': 'Super Rara', 'Ultra Rare': 'Ultra Rara', 'Secret Rare': 'Secret Rara', 'Ultimate Rare': 'Ultimate Rara', 'sin dato': 'Rareza sin dato' };
export const rarity = (r: string) => RARITY[r] ?? r;
export const ART = ['Original', 'Arte alternativo', 'Arte extendido', 'Promocional'];
export const art = (a: string) => a || 'Ilustración sin documentar';
export const ORDER_STATE: Record<string, string> = { pending: 'Sin responder', agreed: 'Acordada', completed: 'Completada', rejected: 'Rechazada', cancelled: 'Cancelada', expired: 'Caducada' };
export const STEP: Record<string, string> = { buy: 'Solicitud de compra', offer: 'Oferta', counter: 'Contraoferta', accept: 'Aceptada', reject: 'Rechazada', cancel: 'Cancelada', done: 'Entrega confirmada', admin: 'Resuelta por la administración' };
export const euro = (c: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(c / 100);
/** «3,50» → 350 céntimos. */
export const cents = (s: string) => { const m = s.trim().replace(/\s|€/g, '').replace(',', '.').match(/^\d{1,6}(?:\.\d{1,2})?$/); return m ? Math.round(Number(m[0]) * 100) : NaN; };
export const fmt = (c: number | null) => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','));

export async function get<T>(path: string): Promise<{ ok: T | null; error: string }> { const r = await req('api/m/' + path); return r.status === 200 ? { ok: r.j as T, error: '' } : { ok: null, error: r.j.error ?? 'No se pudo cargar.' }; }
export async function post<T = { ok: true }>(path: string, body: unknown): Promise<{ ok: T | null; error: string }> { const r = await req('api/m/' + path, 'POST', body); return r.status === 200 ? { ok: r.j as T, error: '' } : { ok: null, error: r.j.error ?? 'No se pudo guardar.' }; }
