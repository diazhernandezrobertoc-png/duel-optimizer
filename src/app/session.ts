export type State = 'active' | 'pending' | 'rejected' | 'suspended' | 'blocked' | 'expired' | 'scheduled';
export interface User { id: string; email: string; role: 'owner' | 'admin' | 'user'; status: string; state: State; created: number | null; activated: number | null; expires: number | null; notes?: string }
export interface News { id: number; ts: number; title: string; body: string; category: string; link: string; image: number | null; pinned: number }
export interface Greeting { top?: string; name?: string; text?: string }
export interface Badge { kind: Kind; status: 'pending' | 'verified' | 'rejected' | 'revoked' | 'info' | 'suspended'; about: string; created: number; decided: number | null; reason: string }
export type Kind = 'judge' | 'store' | 'creator' | 'organizer';
export const KINDS: Record<Kind, string> = { judge: 'Juez', store: 'Tienda', creator: 'Creador de contenido', organizer: 'Organizador de torneos' };
export const BADGE_STATE = { pending: 'En revisión', verified: 'Verificada', rejected: 'Rechazada', revoked: 'Retirada', info: 'Falta información', suspended: 'Suspendida' };
export interface Me { badges?: Badge[]; recovery?: boolean; greeting?: Greeting; user: User; contact: string; pending: number; notifications: { id: number; ts: number; text: string; seen: number }[]; news: News[] }

let asking: Promise<boolean> | undefined;
/** Las acciones de administración piden la contraseña si hace rato que no se escribe. */
function askPassword(email: string): Promise<boolean> {
  return asking ??= new Promise<boolean>((done) => {
    const d = document.createElement('dialog'); d.className = 'confirmpass'; d.innerHTML = '<form method="dialog"><h3>Confirma que eres tú</h3><p>Escribe tu contraseña para hacer cambios de administración. Vale durante 30 minutos.</p><input type="password" autocomplete="current-password" aria-label="Tu contraseña" required><p class="warn" role="alert"></p><div class="duo"><button type="button">Cancelar</button><button class="gold" type="submit">Confirmar</button></div></form>';
    const end = (v: boolean) => { d.remove(); asking = undefined; done(v); }, input = d.querySelector('input')!, warn = d.querySelector('.warn')!;
    d.querySelector('button')!.onclick = () => end(false); d.oncancel = () => end(false);
    d.querySelector('form')!.onsubmit = async (e) => { e.preventDefault(); warn.textContent = 'Comprobando…'; const r = await req('api/confirm', 'POST', { password: await stretch(email, input.value) }); if (r.status === 200) end(true); else { warn.textContent = r.j.error; input.value = ''; } };
    document.body.append(d); d.showModal(); input.focus();
  });
}
export async function req(path: string, method = 'GET', body?: unknown): Promise<{ status: number; j: any }> {
  try {
    const r = await fetch(path, { method, credentials: 'same-origin', cache: 'no-store', body: body ? JSON.stringify(body) : undefined, headers: body ? { 'content-type': 'application/json' } : {} });
    const j = await r.json().catch(() => ({ error: 'Respuesta no válida del servidor.' }));
    if (r.status === 428 && j.confirm && await askPassword(j.confirm)) return req(path, method, body);
    return { status: r.status, j };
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
