import { req } from '../session';

export const P = { VIEW: 1, SEND: 2, REACT: 4, ATTACH: 8, MENTION: 16, MESSAGES: 32, TIMEOUT: 64, KICK: 128, BAN: 256, CHANNELS: 512, ROLES: 1024, SERVER: 2048, INVITE: 4096, AUDIT: 8192, REPORTS: 16384 };
export const PERMS: [number, string][] = [[P.VIEW, 'Ver canales'], [P.SEND, 'Escribir'], [P.REACT, 'Reaccionar'], [P.ATTACH, 'Adjuntar archivos'], [P.MENTION, 'Mencionar roles y @todos'], [P.MESSAGES, 'Moderar mensajes (borrar y fijar)'],
  [P.TIMEOUT, 'Silenciar personas'], [P.KICK, 'Expulsar'], [P.BAN, 'Vetar'], [P.CHANNELS, 'Gestionar canales'], [P.ROLES, 'Gestionar roles'], [P.SERVER, 'Gestionar la comunidad'], [P.INVITE, 'Invitar y aceptar solicitudes'], [P.AUDIT, 'Ver registro de moderación'], [P.REPORTS, 'Revisar denuncias']];

export interface Role { id: number; name: string; color: string; pos: number; perms: number; kind: string | null }
export interface Channel { id: string; category: number | null; name: string; topic: string; type: 'text' | 'announcement'; pos: number; archived: boolean; slowmode: number; perms: number; unread: boolean; overrides: { role_id: number; allow: number; deny: number }[] }
export interface Server { id: number; name: string; description: string; visibility: 'public' | 'request' | 'private' | 'invite'; requests: number; icon: number | null; banner: number | null; maxMembers: number; uploads: boolean; perms: number; rank: number; owner: boolean; mutedUntil: number; categories: { id: number; name: string; pos: number }[]; channels: Channel[]; roles: Role[] }
export interface Profile { username: string; bio: string; avatar: number | null; dms: 'all' | 'shared' | 'none'; presence: boolean; notify: Record<string, boolean> }
export interface State { me: string; canCreate: boolean; profile: Profile | null; servers: Server[]; dms: { id: string; user: string; username: string; avatar: number | null; unread: boolean }[]; prefs: { scope: string; muted: number; level: string }[]; blocked: string[]; unread: number }
export interface Member { id: string; username: string; avatar: number | null; bio: string; owner: boolean; rank: number; roles: number[]; online: boolean; mutedUntil: number; marks?: string[] }
export type Share = { kind: 'deck'; name: string; main: number[]; extra: number[]; side: number[] } | { kind: 'combo'; name: string; steps: string[] };
export interface Message { id: number; author: string; username: string; avatar: number | null; text: string; ts: number; edited: number; pinned: boolean; reply: { id: number; username: string; text: string } | null; file: { id: number; name: string; type: string; size: number } | null; share: Share | null; reactions: { emoji: string; n: number; mine: boolean }[] }

/** Llamada a la comunidad; si falla, avisa con el motivo y devuelve null. */
export async function call<T = any>(path: string, body?: unknown, quiet = false): Promise<T | null> {
  const r = await req('api/c/' + path, body === undefined ? 'GET' : 'POST', body);
  if (r.status === 200) return r.j as T;
  if (!quiet) alert(r.j.error ?? 'No se pudo completar.');
  return null;
}

/** Reduce las fotos en el dispositivo para que quepan en el almacenamiento gratuito. */
export async function upload(file: File, max = 1280): Promise<number | null> {
  let blob: Blob = file, type = file.type;
  if (type.startsWith('image/') && !(type === 'image/gif' && file.size < 1e6)) {
    try {
      const img = await createImageBitmap(file), k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      blob = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.82)); type = 'image/jpeg';
    } catch { alert('No se pudo leer la imagen.'); return null; }
  }
  if (blob.size > 1.5e6) { alert('El archivo debe ocupar como máximo 1,5 MB.'); return null; }
  try {
    const r = await fetch(`api/c/files?name=${encodeURIComponent(file.name)}&type=${encodeURIComponent(type)}`, { method: 'POST', body: blob });
    const j = await r.json();
    if (r.ok) return j.id;
    alert(j.error);
  } catch { alert('Sin conexión con el servidor.'); }
  return null;
}
export const time = (ts: number) => { const d = new Date(ts), today = new Date().toDateString() === d.toDateString(); return (today ? '' : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) + ' · ') + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }); };
