// Avisos que se pueden borrar: con la ✕, deslizando a un lado o todos a la vez. Y secciones desplegables de Inicio.
import React, { useRef, useState } from 'react';
export interface Note { id: number; ts: number; text: string; seen: number }
const FAR = 90;
function Swipe({ remove, children }: { remove: () => void; children: React.ReactNode }) {
  const [dx, setDx] = useState(0), [gone, setGone] = useState(false), from = useRef<{ x: number; y: number; on: boolean } | null>(null), moved = useRef(false), out = (side: number) => { setGone(true); setDx(side * 500); setTimeout(remove, 180); };
  return <div className={'swipe' + (dx ? ' moving' : '') + (Math.abs(dx) > FAR ? ' far' : '')}><span aria-hidden="true" style={{ textAlign: dx < 0 ? 'right' : 'left' }}>{dx ? 'Borrar' : ''}</span>
    <div className={from.current?.on ? 'drag' : ''} style={dx ? { transform: `translateX(${dx}px)` } : undefined}
      onPointerDown={(e) => { if (!gone && e.button === 0) { from.current = { x: e.clientX, y: e.clientY, on: false }; moved.current = false; } }}
      onPointerMove={(e) => { const f = from.current; if (!f) return; const x = e.clientX - f.x, y = e.clientY - f.y; if (!f.on) { if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) { from.current = null; return; } if (Math.abs(x) < 10) return; f.on = true; moved.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ya soltado */ } } setDx(x); }}
      onPointerUp={() => { const on = from.current?.on; from.current = null; if (on) Math.abs(dx) > FAR ? out(Math.sign(dx)) : setDx(0); }} onPointerCancel={() => { from.current = null; setDx(0); }}
      onClickCapture={(e) => { if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; } }}>{children}</div></div>;
}
/** `erase` recibe { id } para uno o { upto } para todos los que se están viendo y los anteriores. */
export function NoteList<T extends Note>({ items, erase, when, pick }: { items: T[]; erase: (b: { id: number } | { upto: number }) => Promise<boolean>; when: (ts: number) => string; pick?: (n: T) => void }) {
  const [hidden, setHidden] = useState<number[]>([]), [all, setAll] = useState(false), [sure, setSure] = useState(false), [err, setErr] = useState(''), list = items.filter((n) => !hidden.includes(n.id));
  const run = async (ids: number[], b: { id: number } | { upto: number }) => { setErr(''); setHidden((h) => [...h, ...ids]); if (!(await erase(b))) { setHidden((h) => h.filter((x) => !ids.includes(x))); setErr('No se ha podido borrar. Comprueba la conexión.'); } };
  if (!list.length) return <p className="mute">No tienes notificaciones.</p>;
  return <>{err && <p className="notice" role="alert">{err}</p>}<p className="mute">Desliza un aviso a un lado o toca la ✕ para borrarlo.</p>
    {list.slice(0, all ? undefined : 6).map((n) => <Swipe key={n.id} remove={() => run([n.id], { id: n.id })}><div className={'note' + (n.seen ? '' : ' unread')}>{pick ? <button className="notetext" onClick={() => pick(n)}><small>{when(n.ts)}</small>{n.text}</button> : <div className="notetext"><small>{when(n.ts)}</small>{n.text}</div>}<button className="notex" aria-label={`Borrar aviso: ${n.text.slice(0, 60)}`} onClick={() => run([n.id], { id: n.id })}>✕</button></div></Swipe>)}
    {!all && list.length > 6 && <button className="wide" onClick={() => setAll(true)}>Ver todas ({list.length})</button>}
    {sure ? <div className="duo"><button onClick={() => setSure(false)}>Cancelar</button><button className="danger" onClick={() => { setSure(false); run(list.map((n) => n.id), { upto: Math.max(...list.map((n) => n.id)) }); }}>Sí, borrar todas</button></div> : <button className="wide" onClick={() => setSure(true)}>Borrar todas</button>}</>;
}
const KEY = 'inicio-abiertas', load = (): string[] => { try { const l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
/** Qué secciones deja abiertas cada persona, recordado en su móvil. */
export function useFolds() { const [open, setOpen] = useState(load), set = (id: string, on: boolean) => setOpen((o) => { const n = on ? [...new Set([...o, id])] : o.filter((x) => x !== id); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* sin almacenamiento */ } return n; }); return { open, set }; }
export function Fold({ id, title, count, folds, children }: { id: string; title: string; count?: number; folds: ReturnType<typeof useFolds>; children: React.ReactNode }) {
  const on = folds.open.includes(id); return <section className={'fold' + (on ? ' on' : '')} id={id}><h2><button aria-expanded={on} aria-controls={id + '-c'} onClick={() => folds.set(id, !on)}><span>{title}</span>{!!count && <em className="count">{count}</em>}<i aria-hidden="true">▾</i></button></h2>{on && <div id={id + '-c'}>{children}</div>}</section>;
}
