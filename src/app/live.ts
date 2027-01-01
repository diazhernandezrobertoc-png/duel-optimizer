// Conexión en tiempo real de toda la app. El servidor solo dice «hay algo nuevo en…»; los datos se piden después con los permisos de cada uno.
import { useEffect, useRef } from 'react';
export interface Signal { t: string; [k: string]: unknown }
let ws: WebSocket | undefined, users = 0, retry: any, ping: any, wait = 2000;
const emit = (m: Signal) => dispatchEvent(new CustomEvent('duel-live', { detail: m }));
function connect() {
  ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/c/ws');
  ws.onopen = () => { wait = 2000; emit({ t: 'open' }); }; // al volver la conexión, cada pantalla recupera lo que se perdió
  ws.onmessage = (e) => { if (e.data !== 'pong') try { emit(JSON.parse(e.data)); } catch { /* mensaje ajeno */ } };
  ws.onclose = () => { if (users) { retry = setTimeout(connect, wait + Math.random() * 1000); wait = Math.min(wait * 2, 60000); } };
}
/** La abre la app una sola vez, con la sesión iniciada. */
export function useLiveConnection() {
  useEffect(() => { users++; connect(); ping = setInterval(() => ws?.readyState === 1 && ws.send('ping'), 30000);
    const back = () => { if (!document.hidden && ws?.readyState === 3) { clearTimeout(retry); connect(); } }; document.addEventListener('visibilitychange', back); addEventListener('online', back);
    return () => { users--; clearTimeout(retry); clearInterval(ping); document.removeEventListener('visibilitychange', back); removeEventListener('online', back); ws?.close(); }; }, []);
}
/** Vuelve a cargar cuando cambia alguno de los temas. Junta varios avisos seguidos en una sola petición. */
export function useLive(topics: string[], load: () => void) {
  const ref = useRef(load); ref.current = load; const key = topics.join();
  useEffect(() => { let t: any; const f = (e: Event) => { const m = (e as CustomEvent<Signal>).detail; if (m.t !== 'open' && !topics.includes(m.t === 'changed' ? String(m.k) : m.t)) return; clearTimeout(t); t = setTimeout(() => !document.hidden && ref.current(), 250 + Math.random() * 500); };
    const v = () => !document.hidden && ref.current(); addEventListener('duel-live', f); document.addEventListener('visibilitychange', v); return () => { clearTimeout(t); removeEventListener('duel-live', f); document.removeEventListener('visibilitychange', v); }; }, [key]);
}
