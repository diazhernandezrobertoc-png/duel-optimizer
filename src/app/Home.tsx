import React, { useState } from 'react';
import type { Deck } from '../core/types';
import { day, left, req, type Me, type Greeting } from './session';

export type Dest = 'deck' | 'score' | 'hand' | 'play' | 'opt' | 'combo' | 'meta' | 'col' | 'community' | 'admin' | 'account';
const TOOLS: [Dest, string, string, string][] = [
  ['deck', 'Constructor de mazos', 'Busca cartas y monta Main, Extra y Side.', 'M4 4h11v16H4zM17 6h3v12h-3'],
  ['score', 'Analizador de mazos', 'Consistencia, funciones y puntos débiles.', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
  ['hand', 'Simulador de manos', 'Probabilidades y manos de prueba.', 'M7 3h10v18H7zM3 6l2 13M21 6l-2 13'],
  ['opt', 'AI Optimizer', 'Qué añadir y quitar según el meta.', 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z'],
  ['combo', 'Combo Lab', 'Guarda y repasa tus líneas.', 'M6 6h.1M18 12h.1M6 18h.1M8 7l8 4M16 13l-8 4'],
  ['meta', 'Meta Analyzer', 'Listas publicadas de torneos.', 'M8 4h8v5a4 4 0 0 1-8 0zM12 13v4M8 20h8M4 5h4M16 5h4'],
  ['col', 'Colección personal', 'Lo que tienes y lo que te falta.', 'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4'],
  ['community', 'Comunidad', 'Servidores, canales y mensajes.', 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-6 12-6 12 0M16 11a3 3 0 1 0 0-6M17 14c3 0 5 2 5 6'],
];
const Svg = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

const DEFAULT = { top: 'Bienvenido', text: 'Construye, analiza y practica tus mazos de Yu-Gi-Oh! TCG.' };
const FIELDS: [keyof Greeting, string, number][] = [['top', 'Saludo', 30], ['name', 'Cómo quieres que te llame', 30], ['text', 'Mensaje', 140]];

function Welcome({ me, reload, children }: { me: Me; reload: () => void; children: React.ReactNode }) {
  const saved = me.greeting ?? {}, [form, setForm] = useState<Greeting | null>(null), [msg, setMsg] = useState('');
  const fallback: Greeting = { ...DEFAULT, name: me.user.email.split('@')[0] };
  const show = (k: keyof Greeting) => saved[k] || fallback[k];
  const save = async (g: Greeting) => {
    const r = await req('api/greeting', 'POST', g);
    if (r.status !== 200) return setMsg(r.j.error);
    setForm(null); setMsg(''); reload();
  };
  return <section className="welcome"><small>{show('top')}</small><h2 className="who">{show('name')}</h2>
    <p>{show('text')}</p>
    {form ? <form onSubmit={(e) => { e.preventDefault(); save(form); }}>
      {FIELDS.map(([k, label, max]) => <label key={k}>{label}<input maxLength={max} placeholder={fallback[k]} value={form[k] ?? ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>)}
      {msg && <p className="warn" role="alert">{msg}</p>}
      <div className="row wrap"><button className="gold">Guardar saludo</button><button type="button" onClick={() => save({})}>Restablecer</button><button type="button" onClick={() => setForm(null)}>Cancelar</button></div>
    </form> : <><button className="link" onClick={() => setForm(saved)}>✎ Personalizar saludo</button>{children}</>}
  </section>;
}

export function Home({ me, decks, go, openDeck, read, reload }: { me: Me; decks: Deck[]; go: (d: Dest) => void; openDeck: (id: string) => void; read: () => void; reload: () => void }) {
  const u = me.user, staff = u.role !== 'user';
  const recent = [...decks].sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0)).slice(0, 4);
  const unread = me.notifications.filter((n) => !n.seen).length;
  return <div className="home">
    <Welcome me={me} reload={reload}>
      <div className="row wrap"><button className="gold" onClick={() => go('deck')}>Abrir constructor</button><button onClick={() => go('play')}>Duelo de práctica</button>
        {staff && <button onClick={() => go('admin')}>Administración{me.pending ? ` · ${me.pending} pendiente(s)` : ''}</button>}</div>
      {u.role !== 'owner' && <p className="mute">Acceso hasta el {day(u.expires)} · {left(u.expires)}</p>}</Welcome>
    <h2>Herramientas</h2>
    <div className="tools">{TOOLS.map(([k, t, d, icon]) => <button key={k} className="tool" onClick={() => go(k)}><span><Svg d={icon} /></span><b>{t}</b><small>{d}</small></button>)}</div>
    <div className="cols">
      <section><h2>Mazos recientes</h2>{recent.map((d) => <button key={d.id} className="recent" onClick={() => openDeck(d.id)}><b>{d.name}</b><small>Main {d.main.length} · Extra {d.extra.length} · Side {d.side.length}{d.updated ? ` · ${day(d.updated)}` : ''}</small></button>)}</section>
      <section><h2>Novedades</h2>{me.news.length ? me.news.slice(0, 4).map((n) => <div className="panel" key={n.id}><small>{day(n.ts)}</small><h3>{n.title}</h3><p>{n.body}</p></div>) : <p className="mute">No hay novedades publicadas.</p>}</section>
      <section id="notificaciones"><h2>Notificaciones</h2>{me.notifications.length ? <>{me.notifications.slice(0, 6).map((n) => <div className={'panel' + (n.seen ? '' : ' unread')} key={n.id}><small>{day(n.ts)}</small><p>{n.text}</p></div>)}{!!unread && <button onClick={read}>Marcar como leídas</button>}</> : <p className="mute">No tienes notificaciones.</p>}</section>
      <section><h2>Comunidad</h2><p className="mute">Habla con otros duelistas y comparte tus mazos.</p><button className="wide" onClick={() => go('community')}>Entrar en la comunidad</button></section>
    </div>
  </div>;
}
