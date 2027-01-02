import React, { useEffect, useState } from 'react';
import type { Deck } from '../core/types';
import { day, left, type Me } from './session';
import { SECTIONS, Scene, type SectionId } from './sections';
import { NewsCard } from './News';
import { Today } from './Games';
import { Fold, NoteList, useFolds } from './Notes';

export type Dest = 'deck' | 'score' | 'hand' | 'play' | 'opt' | 'combo' | 'arena' | 'meta' | 'col' | 'community' | 'admin' | 'account' | 'market' | 'rules' | 'tournaments' | 'feed' | 'games';
const MORE: [Dest, string, string, string][] = [
  ['feed', 'Publicaciones y mazos', 'Lo que comparten otros duelistas.', 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5'],
  ['play', 'Duelo de práctica', 'Practica tu apertura paso a paso.', 'M7 5l12 7-12 7z'],
  ['score', 'Analizador de mazos', 'Consistencia y puntos débiles.', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
  ['hand', 'Simulador de manos', 'Probabilidades y manos de prueba.', 'M7 3h10v18H7zM3 6l2 13M21 6l-2 13'],
  ['meta', 'Meta Analyzer', 'Listas publicadas de torneos.', 'M8 4h8v5a4 4 0 0 1-8 0zM12 13v4M8 20h8M4 5h4M16 5h4'],
  ['col', 'Colección personal', 'Lo que tienes y lo que te falta.', 'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4'],
];
const Svg = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

export const GREETING = { top: 'Bienvenido', text: 'Construye, analiza y practica tus mazos de Yu-Gi-Oh! TCG.' };

export function Home({ me, decks, go, openDeck, read, erase, bell, ring, unreadChat }: { ring: boolean; erase: (b: object) => Promise<boolean>; bell: React.MutableRefObject<(() => void) | undefined>; me: Me; decks: Deck[]; go: (d: Dest) => void; openDeck: (id: string) => void; read: () => void; unreadChat: number }) {
  const u = me.user, staff = u.role !== 'user';
  const [soon, setSoon] = useState<SectionId>();
  const folds = useFolds(), show = () => { folds.set('notificaciones', true); setTimeout(() => document.getElementById('notificaciones')?.scrollIntoView({ block: 'start' }), 60); };
  // La campana de arriba abre este desplegable, también si se pulsa desde otra pantalla.
  useEffect(() => { bell.current = show; if (ring) show(); return () => { bell.current = undefined; }; }, []);
  const recent = [...decks].sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0)).slice(0, 4);
  const unread = me.notifications.filter((n) => !n.seen).length;
  // Actividad real de la cuenta: los mazos que se han ido guardando.
  const activity = decks.filter((d) => d.updated).sort((a, b) => b.updated! - a.updated!).slice(0, 5).map((d) => ({ ts: d.updated!, text: `Guardaste «${d.name}» (${d.main.length + d.extra.length + d.side.length} cartas)` }));
  const pending = SECTIONS.find((s) => s.id === soon);
  return <div className="home">
    <section className="welcome"><small>{me.greeting?.top || GREETING.top}</small><h2 className="who">{me.greeting?.name || u.email.split('@')[0]}</h2>
      <p>{me.greeting?.text || GREETING.text}</p>
      <div className="row wrap"><button className="gold" onClick={() => go('deck')}>Abrir constructor</button><button onClick={() => go('play')}>Duelo de práctica</button>
        {staff && <button onClick={() => go('admin')}>Administración{me.pending ? ` · ${me.pending} pendiente(s)` : ''}</button>}</div>
      {u.role !== 'owner' && !!u.expires && <p className="mute">Acceso hasta el {day(u.expires)} · {left(u.expires)}</p>}</section>
    <Today go={() => go('games')} />
    <h2>Herramientas</h2>
    <div className="blocks compact">{SECTIONS.map((s) => <button key={s.id} className={'block b-' + s.id + (s.ready ? '' : ' off')} onClick={() => (s.ready ? go(s.id as Dest) : setSoon(soon === s.id ? undefined : s.id))}>
      <span className="art2"><Scene id={s.id} /></span><b>{s.name}</b><em>{s.ready ? 'Abrir →' : 'En preparación'}</em></button>)}</div>
    {pending && <div className="notice"><b>{pending.name}</b><br />{pending.short} Todavía no está disponible.</div>}
    <div className="tools">{MORE.map(([k, t, d, icon]) => <button key={k} className="tool" onClick={() => go(k)}><span><Svg d={icon} /></span><b>{t}</b><small>{d}</small></button>)}</div>
    <div className="folds">
      <Fold id="notificaciones" title="Notificaciones" count={unread + me.pending} folds={folds}>{!!me.pending && <button className="wide gold" onClick={() => go('admin')}>{me.pending} pendiente(s) en Administración</button>}<NoteList items={me.notifications} when={day} erase={erase} />{!!unread && <button className="wide" onClick={read}>Marcar como leídas</button>}</Fold>
      <Fold id="mazos" title="Últimos mazos" folds={folds}>{recent.map((d) => <button key={d.id} className="recent" onClick={() => openDeck(d.id)}><b>{d.name}</b><small>Main {d.main.length} · Extra {d.extra.length} · Side {d.side.length}{d.updated ? ` · ${day(d.updated)}` : ''}</small></button>)}</Fold>
      <Fold id="actividad" title="Actividad reciente" folds={folds}>{activity.map((a, i) => <p className="event" key={i}><small>{day(a.ts)}</small><br />{a.text}</p>)}{!activity.length && <p className="mute">Aquí verás tus últimos cambios.</p>}</Fold>
      <Fold id="comunidad" title="Comunidad" count={unreadChat} folds={folds}><p className="mute">{unreadChat ? `Tienes ${unreadChat} aviso(s) sin leer.` : 'Habla con otros duelistas y comparte tus mazos.'}</p><button className="wide" onClick={() => go('feed')}>Publicaciones y mazos</button><button className="wide" onClick={() => go('community')}>Servidores y mensajes</button></Fold>
      <Fold id="novedades" title="Novedades" folds={folds}>{me.news.length ? <div className="newsgrid">{me.news.slice(0, 4).map((n) => <NewsCard key={n.id} n={n} />)}</div> : <p className="mute">No hay novedades publicadas.</p>}</Fold>
    </div>
  </div>;
}
