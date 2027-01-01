// Guardado automático en la nube. Nunca se descarta un cambio local sin subir: si hay cambios en los dos lados, se juntan.
import { get, write, onChange, SYNCED } from './db';
import { req } from './session';
import { merge, isBlank, type Data } from '../core/merge';

export type SyncState = 'guardado' | 'pendiente' | 'sin conexión' | 'error';
let state: SyncState = 'pendiente', detail = '';
export const syncState = () => ({ state, detail });
const report = (s: SyncState, d = '') => { state = s; detail = d; window.dispatchEvent(new Event('duel-estado')); };

const read = async () => { const d: Data = {}; for (const k of SYNCED) d[k] = (await get<any[]>(k)) ?? []; return d; };
const store = async (d: Data) => { for (const k of SYNCED) if (Array.isArray(d[k])) await write(k, d[k]); };

async function run(): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const flag = await get<number>('sucio'), local = await read(), version = (await get<number>('nube')) ?? 0;
    const remote = await req('api/sync');
    if (remote.status !== 200) return report(remote.status === 0 ? 'sin conexión' : 'error', remote.j.error);
    const { version: cloud, data } = remote.j as { version: number; data: Data | null };
    const blank = isBlank(local);
    // Sin marca (datos de antes de esta función) todo lo local cuenta como pendiente.
    const dirty = blank && !version ? false : flag === undefined ? !blank : flag > 0;
    // Si se ha editado algo mientras se consultaba la nube, se vuelve a empezar.
    if ((await get<number>('sucio')) !== flag) continue;
    let upload: Data | undefined, base = version, pulled = false;
    if (cloud !== version) {
      base = cloud;
      if (data && !dirty) { await store(data); await write('nube', cloud); await write('sucio', 0); pulled = true; }
      else if (data) { upload = merge(local, data); pulled = JSON.stringify(upload) !== JSON.stringify(local); if (pulled) await store(upload); }
      else if (!blank) upload = local;
    } else if (dirty) upload = local;
    if (pulled) window.dispatchEvent(new Event('duel-datos'));
    if (!upload) return report('guardado');
    const r = await req('api/sync', 'PUT', { version: base, data: upload });
    if (r.status === 409) continue;
    if (r.status !== 200) return report(r.status === 0 ? 'sin conexión' : 'error', r.j.error);
    await write('nube', r.j.version);
    if ((await get<number>('sucio')) === flag) { await write('sucio', 0); return report('guardado'); }
    // Hubo cambios durante la subida: otra vuelta.
  }
  report('pendiente');
}

let queue: Promise<void> = Promise.resolve(), timer: ReturnType<typeof setTimeout> | undefined;
export const syncNow = () => { clearTimeout(timer); return (queue = queue.then(run).catch(() => report('error'))); };

let on = false;
/** Activa el guardado automático de la cuenta que ha entrado. */
export function startSync() {
  if (on) return;
  on = true;
  onChange(() => { report('pendiente'); clearTimeout(timer); timer = setTimeout(syncNow, 1500); });
  window.addEventListener('online', syncNow);
  document.addEventListener('visibilitychange', () => syncNow());
}
