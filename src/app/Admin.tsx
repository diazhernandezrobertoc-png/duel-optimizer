import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Card, Deck } from '../core/types';
import { search, displayName } from '../core/cards';
import { req, stretch, day, left, STATE, ROLE, KINDS, BADGE_STATE, type Me, type User, type Badge } from './session';
import { Tabs } from './Extra';
import { NewsAdmin } from './News';
import { MarketAdmin } from './market/MarketAdmin';
import { ShopAdmin } from './market/ShopAdmin';
import { DataAdmin } from './DataAdmin';
import { StatusAdmin } from './StatusAdmin';
import { JudgeAdmin } from './JudgeAdmin';
import { WallAdmin } from './Wall';

const DURATIONS: [string, Record<string, unknown>][] = [['30 días', { days: 30 }], ['3 meses', { months: 3 }], ['6 meses', { months: 6 }], ['1 año', { months: 12 }]];
const soon = (u: User) => u.state === 'active' && !!u.expires && u.expires - Date.now() < 7 * 864e5;
const FILTERS: [string, string, (u: User) => boolean][] = [
  ['pending', 'Pendientes', (u) => u.state === 'pending'], ['active', 'Activos', (u) => u.state === 'active'], ['soon', 'Por caducar', soon], ['expired', 'Caducados', (u) => u.state === 'expired'],
  ['suspended', 'Suspendidos', (u) => u.state === 'suspended'], ['other', 'Otros', (u) => ['rejected', 'blocked', 'scheduled'].includes(u.state)], ['all', 'Todos', () => true]];
const iso = (ms: number | null) => (ms ? new Date(ms).toISOString().slice(0, 10) : '');

function UserCard({ u, me, reload }: { u: User; me: User; reload: () => void }) {
  const [until, setUntil] = useState(''), [from, setFrom] = useState(iso(u.activated)), [end, setEnd] = useState(iso(u.expires)), [notes, setNotes] = useState(u.notes ?? ''), [msg, setMsg] = useState('');
  const locked = u.role === 'owner' || u.id === me.id || (u.role === 'admin' && me.role !== 'owner') || (u.state === 'blocked' && me.role !== 'owner');
  const act = async (body: Record<string, unknown>, ask?: string) => {
    if (ask) { const reason = prompt(ask + '\n\nMotivo (queda en el registro):', ''); if (reason === null) return; body = { ...body, reason }; }
    const r = await req('api/admin/users/' + u.id, 'POST', body);
    setMsg(r.status === 200 ? 'Guardado.' : r.j.error); if (r.status === 200) reload();
  };
  const temporary = async () => {
    const pw = [...crypto.getRandomValues(new Uint8Array(10))].map((x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
    if (!confirm(`¿Poner una contraseña temporal a ${u.email}? Se cerrarán sus sesiones.`)) return;
    const r = await req('api/admin/users/' + u.id, 'POST', { action: 'password', key: await stretch(u.email, pw) });
    setMsg(r.status === 200 ? `Contraseña temporal (cópiala ahora): ${pw}` : r.j.error);
  };
  const fresh = u.status === 'pending' || u.status === 'rejected';
  return <details className="panel user"><summary><span>{u.email}</span> <span className={'tag s-' + u.state}>{STATE[u.state]}</span></summary>
    <p className="mute">{ROLE[u.role]} · Registro {day(u.created)}<br />Activación {day(u.activated)} · Caducidad {day(u.expires)}<br />Tiempo restante: {u.role === 'owner' || (u.state === 'active' && !u.expires) ? 'permanente' : left(u.expires)}
      {u.activated && u.expires ? ` · Duración ${Math.round((u.expires - u.activated) / 864e5)} días` : ''}</p>
    {locked ? <p className="mute">{u.role === 'owner' ? 'Cuenta propietaria protegida.' : 'No puedes modificar esta cuenta.'}</p> : <>
      <h3>{fresh ? 'Aprobar durante' : 'Ampliar'}</h3>
      <div className="row wrap">{DURATIONS.map(([l, d]) => <button key={l} className="gold" onClick={() => act({ action: fresh ? 'approve' : 'extend', ...d })}>{l}</button>)}</div>
      <div className="row"><input type="date" aria-label="Hasta" value={until} onChange={(e) => setUntil(e.target.value)} /><button disabled={!until} onClick={() => act({ action: fresh ? 'approve' : 'extend', until })}>Hasta esa fecha</button></div>
      <h3>Fechas exactas</h3>
      <label>Activación<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label>Caducidad<input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      <button disabled={!from || !end} onClick={() => act(fresh ? { action: 'approve', from, until: end } : { action: 'dates', activated: from, expires: end })}>Guardar fechas</button>
      <h3>Estado</h3>
      <div className="row wrap">
        {u.status === 'pending' && <button onClick={() => act({ action: 'reject' }, '¿Rechazar esta solicitud?')}>Rechazar</button>}
        {u.status === 'rejected' && <button onClick={() => act({ action: 'pending' })}>Volver a pendiente</button>}
        {u.status === 'active' && <button onClick={() => act({ action: 'suspend' }, '¿Suspender el acceso?')}>Suspender</button>}
        {(u.status === 'suspended' || u.status === 'blocked') && <button onClick={() => act({ action: 'reactivate' })}>Reactivar</button>}
        {u.status !== 'blocked' && <button className="danger" onClick={() => act({ action: 'block' }, `¿Bloquear definitivamente ${u.email}? Solo el propietario podrá deshacerlo.`)}>Bloquear</button>}
        {me.role === 'owner' && <button onClick={temporary}>Contraseña temporal</button>}
        {me.role === 'owner' && <button onClick={() => act({ action: 'role', role: u.role === 'admin' ? 'user' : 'admin' }, u.role === 'admin' ? '¿Quitarle el rol de administrador?' : '¿Hacerlo administrador? Podrá aprobar y suspender usuarios.')}>{u.role === 'admin' ? 'Quitar administrador' : 'Hacer administrador'}</button>}
      </div>
      <h3>Notas privadas</h3><textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      <button onClick={() => act({ action: 'notes', notes })}>Guardar notas</button></>}
    {msg && <p className="notice">{msg}</p>}</details>;
}

/** Solicitudes de juez, tienda, creador y organizador. */
function Requests() {
  const [list, setList] = useState<(Badge & { user: string; email: string })[]>(), [msg, setMsg] = useState('');
  const load = async () => { const r = await req('api/admin/badges'); if (r.status === 200) setList(r.j.badges); else setMsg(r.j.error); };
  useEffect(() => { load(); }, []);
  const act = async (b: { user: string; kind: string }, action: string, ask?: string) => {
    let reason = ''; if (ask) { const t = prompt(ask, ''); if (t === null) return; reason = t; }
    const r = await req('api/admin/badges', 'POST', { user: b.user, kind: b.kind, action, reason }); setMsg(r.status === 200 ? 'Guardado.' : r.j.error); load();
  };
  return <>{msg && <p className="notice">{msg}</p>}{list && !list.length && <p className="mute">No hay solicitudes.</p>}
    {list?.map((b) => <div className="panel" key={b.user + b.kind}><b>{KINDS[b.kind]}</b> <span className={'tag b-' + b.status}>{BADGE_STATE[b.status]}</span><p className="mute">{b.email} · {day(b.created)}</p><p>{b.about}</p>{b.reason && <p className="mute">Motivo: {b.reason}</p>}
      <div className="row wrap">{b.status === 'pending' && <><button className="gold" onClick={() => confirm('¿Has comprobado que es cierto?') && act(b, 'verify')}>Verificar</button><button onClick={() => act(b, 'reject', 'Motivo del rechazo (la persona lo verá):')}>Rechazar</button></>}
        {b.status === 'verified' && <button className="danger" onClick={() => act(b, 'revoke', 'Motivo para retirarla (la persona lo verá):')}>Retirar</button>}</div></div>)}</>;
}

type Section = 'market' | 'shops' | 'datos' | 'judges' | 'wall' | 'status' | 'badges' | 'users' | 'stats' | 'news' | 'config' | 'claude';
export function Admin({ me, cards, deck, reload }: { me: Me; cards: Card[]; deck: Deck; reload: () => void }) {
  const owner = me.user.role === 'owner';
  const [section, setSection] = useState<Section>('users'), [users, setUsers] = useState<User[]>([]), [filter, setFilter] = useState('all'), [q, setQ] = useState(''), [msg, setMsg] = useState('');
  const [activity, setActivity] = useState<any>(), [cfg, setCfg] = useState<{ registro: boolean; contacto: string; titular: string }>();
  const load = async () => { const r = await req('api/admin/users'); if (r.status === 200) setUsers(r.j.users); else setMsg(r.j.error); reload(); };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (section === 'stats') req('api/admin/activity').then((r) => r.status === 200 && setActivity(r.j));
    if (section === 'config' && owner) req('api/admin/settings').then((r) => r.status === 200 && setCfg(r.j));
  }, [section]);
  const test = FILTERS.find((f) => f[0] === filter)![2];
  const shown = users.filter((u) => (q ? u.email.includes(q.toLowerCase()) : test(u)));
  const items: [Section, string][] = [['users', 'Usuarios'], ['market', 'Mercado'], ['wall', 'Publicaciones'], ...(owner ? [['shops', 'Tiendas'], ['judges', 'Jueces'], ['badges', 'Solicitudes']] as [Section, string][] : []), ['stats', 'Actividad'], ['news', 'Novedades'], ...(owner ? [['datos', 'Datos del juego'], ['status', 'Estado'], ['config', 'Ajustes'], ['claude', 'Claude IA']] as [Section, string][] : [])];
  return <>
    <div className="banner"><small>Privado</small><h3>{owner ? 'Panel de propietario' : 'Panel de administración'}</h3></div>
    <Tabs items={items} value={section} onChange={(s) => { setSection(s); setMsg(''); }} />
    {msg && <p className="notice">{msg}</p>}
    {section === 'users' && <>
      <div className="stats">{FILTERS.slice(0, 5).map(([k, l, f]) => <button key={k} onClick={() => { setFilter(k); setQ(''); }} className={filter === k && !q ? 'sel' : ''}><b>{users.filter(f).length}</b><small>{l}</small></button>)}</div>
      <input placeholder="Buscar por correo…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips">{FILTERS.slice(5).map(([k, l]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => { setFilter(k); setQ(''); }}>{l}</button>)}<button onClick={load}>Actualizar</button></div>
      {shown.length ? shown.map((u) => <UserCard key={u.id + u.status + u.expires} u={u} me={me.user} reload={load} />) : <p className="mute">No hay usuarios en esta lista.</p>}</>}
    {section === 'market' && <MarketAdmin owner={owner} cards={cards} />}
    {section === 'wall' && <WallAdmin />}
    {section === 'judges' && owner && <JudgeAdmin />}
    {section === 'status' && owner && <StatusAdmin />}
    {section === 'datos' && owner && <DataAdmin />}
    {section === 'shops' && owner && <ShopAdmin />}
    {section === 'badges' && owner && <Requests />}
    {section === 'stats' && activity && <>
      <div className="stats"><button><b>{users.length}</b><small>Cuentas</small></button><button><b>{users.filter((u) => (u.created ?? 0) > Date.now() - 7 * 864e5).length}</b><small>Nuevas (7 días)</small></button><button><b>{activity.sessions}</b><small>Con sesión</small></button><button><b>{activity.saves}</b><small>Con nube</small></button></div>
      <h2>Actividad</h2>{activity.events.map((e: any, i: number) => <p className="event" key={i}><small>{new Date(e.ts).toLocaleString('es-ES')}</small><br />{e.actor} · {e.action}{e.target && e.target !== e.actor ? ' → ' + e.target : ''}{e.detail ? ` (${e.detail})` : ''}{e.prev ? ` · antes: ${e.prev}` : ''}{e.reason ? ` · motivo: ${e.reason}` : ''}</p>)}</>}
    {section === 'news' && <NewsAdmin reload={reload} />}
    {section === 'config' && cfg && <div className="panel"><h3>Ajustes generales</h3>
      <label><input type="checkbox" checked={cfg.registro} onChange={(e) => setCfg({ ...cfg, registro: e.target.checked })} /> Permitir nuevos registros</label>
      <label>Titular de la plataforma (aparece en las páginas legales)<input value={cfg.titular} maxLength={120} onChange={(e) => setCfg({ ...cfg, titular: e.target.value })} /></label>
      <label>Contacto público (correo o enlace)<input value={cfg.contacto} maxLength={200} onChange={(e) => setCfg({ ...cfg, contacto: e.target.value })} /></label>
      <button className="gold" onClick={async () => { const r = await req('api/admin/settings', 'POST', cfg); setMsg(r.status === 200 ? 'Ajustes guardados.' : r.j.error); }}>Guardar</button></div>}
    {section === 'claude' && owner && <Claude cards={cards} deck={deck} />}
  </>;
}

/* Las herramientas de consulta se ejecutan aquí, con los permisos de la sesión del propietario. */
function Claude({ cards, deck }: { cards: Card[]; deck: Deck }) {
  const [ready, setReady] = useState<boolean>(), [log, setLog] = useState<{ who: string; text: string }[]>([]), [input, setInput] = useState(''), [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<{ user: User; body: Record<string, unknown> }>();
  const history = useRef<any[]>([]), byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  useEffect(() => { req('api/claude').then((r) => setReady(!!r.j.configured)); }, []);
  const say = (who: string, text: string) => setLog((l) => [...l, { who, text }]);
  const card = (c: Card) => ({ nombre: displayName(c), ingles: c.name, banlist: c.ban, texto: c.desc });
  const users = async () => ((await req('api/admin/users')).j.users ?? []) as User[];
  const tool = async (name: string, a: any): Promise<unknown> => {
    if (name === 'buscar_cartas') return search(cards, { q: String(a.q) }, 8).map(card);
    if (name === 'ver_mazo') return { nombre: deck.name, ...Object.fromEntries((['main', 'extra', 'side'] as const).map((z) => [z, [...new Set(deck[z])].map((id) => ({ copias: deck[z].filter((x) => x === id).length, nombre: byId.get(id)?.name, banlist: byId.get(id)?.ban }))])) };
    if (name === 'listar_usuarios') return (await users()).map((u) => ({ email: u.email, rol: u.role, estado: u.state, caduca: iso(u.expires) }));
    if (name === 'proponer_cambio') {
      const user = (await users()).find((u) => u.email === String(a.email).toLowerCase());
      if (!user) return 'No existe ese usuario.';
      const { email, ...body } = a;
      setProposal({ user, body });
      return 'Propuesta mostrada al propietario. No se ha cambiado nada: queda pendiente de que la confirme.';
    }
    return 'Herramienta desconocida.';
  };
  const send = async () => {
    const q = input.trim(); if (!q || busy) return;
    setInput(''); setBusy(true); say('Tú', q);
    const start = history.current.length;
    history.current.push({ role: 'user', content: q });
    for (let turn = 0; turn < 6; turn++) {
      const r = await req('api/claude', 'POST', { messages: history.current });
      if (r.status !== 200) { say('Aviso', r.j.error); history.current.length = start; break; }
      history.current.push({ role: 'assistant', content: r.j.content });
      for (const b of r.j.content) if (b.type === 'text' && b.text) say('Claude', b.text);
      const calls = r.j.content.filter((b: any) => b.type === 'tool_use');
      if (!calls.length) break;
      const results = [];
      for (const c of calls) results.push({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(await tool(c.name, c.input)) });
      history.current.push({ role: 'user', content: results });
    }
    setBusy(false);
  };
  const confirmIt = async () => {
    const p = proposal!; setProposal(undefined);
    const r = await req('api/admin/users/' + p.user.id, 'POST', p.body);
    say('Aviso', r.status === 200 ? 'Cambio aplicado.' : r.j.error);
  };
  return <div className="claude"><h2>Claude IA · Asistente de administración</h2>
    {ready === false && <div className="panel"><h3>Falta conectarlo</h3><p>La sección está lista, pero necesita tu clave de la API de Anthropic guardada en el servidor. La API se paga aparte, por uso.</p></div>}
    <div className="chat">{log.map((m, i) => <div key={i} className={'msg ' + (m.who === 'Tú' ? 'mine' : '')}><small>{m.who}</small><p className="text">{m.text}</p></div>)}{busy && <p className="mute">Claude está pensando…</p>}</div>
    {proposal && <div className="panel"><h3>Confirma el cambio</h3><p>{String(proposal.body.action)} · {proposal.user.email} {JSON.stringify({ ...proposal.body, action: undefined })}</p><div className="row"><button className="gold" onClick={confirmIt}>Confirmar</button><button onClick={() => setProposal(undefined)}>Descartar</button></div></div>}
    <textarea placeholder="Escribe tu consulta…" value={input} onChange={(e) => setInput(e.target.value)} />
    <div className="row"><button className="gold" disabled={!ready || busy || !input.trim()} onClick={send}>Enviar</button><button onClick={() => { history.current = []; setLog([]); }}>Nueva conversación</button></div>
    <p className="mute">Lo que consultes (mazo, cartas y correos de usuarios si los pides) se envía a Anthropic. Los cambios solo se hacen cuando tú los confirmas.</p>
  </div>;
}
