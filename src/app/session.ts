export type State = 'active' | 'pending' | 'rejected' | 'suspended' | 'blocked' | 'expired' | 'scheduled';
export interface User { id: string; email: string; role: 'owner' | 'admin' | 'user'; status: string; state: State; created: number | null; activated: number | null; expires: number | null; notes?: string }
export interface News { id: number; ts: number; title: string; body: string; category: string; link: string; image: number | null; pinned: number }
export interface Greeting { top?: string; name?: string; text?: string }
export interface Badge { kind: Kind; status: 'pending' | 'verified' | 'rejected' | 'revoked' | 'info' | 'suspended'; about: string; created: number; decided: number | null; reason: string }
export type Kind = 'judge' | 'store' | 'creator' | 'organizer';
export const KINDS: Record<Kind, string> = { judge: 'Juez', store: 'Tienda', creator: 'Creador de contenido', organizer: 'Organizador de torneos' };
export const BADGE_STATE = { pending: 'En revisión', verified: 'Verificada', rejected: 'Rechazada', revoked: 'Retirada', info: 'Falta información', suspended: 'Suspendida' };
export interface Me { badges?: Badge[]; recovery?: boolean; greeting?: Greeting; user: User; contact: string; pending: number; notifications: { id: number; ts: number; text: string; seen: number }[]; news: News[] }

export async function req(path: string, method = 'GET', body?: unknown): Promise<{ status: number; j: any }> {
  try {
    const r = await fetch(path, { method, credentials: 'same-origin', cache: 'no-store', body: body ? JSON.stringify(body) : undefined, headers: body ? { 'content-type': 'application/json' } : {} });
    return { status: r.status, j: await r.json().catch(() => ({ error: 'Respuesta no válida del servidor.' })) };
  } catch { return { status: 0, j: { error: 'Sin conexión con el servidor.' } }; }
}
/** La contraseña no sale del dispositivo: se envía una clave derivada. */
export async function stretch(email: string, password: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('duel-optimizer:' + email.trim().toLowerCase()), iterations: 210000 }, key, 256);
  return [...new Uint8Array(bits)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export const day = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }) : '—');
export const left = (ms: number | null) => { if (!ms) return '—'; const d = Math.ceil((ms - Date.now()) / 864e5); return d > 1 ? `${d} días` : d === 1 ? '1 día' : 'caducado'; };
export const STATE: Record<State, string> = { active: 'Activo', pending: 'Pendiente', rejected: 'Rechazado', suspended: 'Suspendido', blocked: 'Bloqueado', expired: 'Caducado', scheduled: 'Programado' };
export const ROLE = { owner: 'Propietario', admin: 'Administrador', user: 'Usuario' };
