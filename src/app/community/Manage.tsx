// Pantallas de gestión de una comunidad. El servidor vuelve a comprobar cada permiso.
import { Duelist } from '../Games';
import React, { useEffect, useState } from 'react';
import { KINDS, type Kind } from '../session';
import { day } from '../session';
import { P, PERMS, call, upload, time, type Server, type Channel, type Role, type Member } from './api';
import { Modal, Avatar } from './ui';

const VIS = { request: 'Con solicitud: aparece en la lista y tú aceptas', public: 'Abierta: aparece en la lista y entra cualquiera', invite: 'Oculta: solo con invitación', private: 'Privada: solo añades tú' };
const Visibility = ({ value, set }: { value: string; set: (v: string) => void }) =>
  <label>Acceso<select value={value} onChange={(e) => set(e.target.value)}>{Object.entries(VIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>;
const Image = ({ label, set, max }: { label: string; set: (id: number) => void; max: number }) =>
  <label>{label}<input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const id = await upload(f, max); if (id) set(id); } }} /></label>;

export function ServerForm({ server, done, close }: { server?: Server; done: (id?: number) => void; close: () => void }) {
  const [f, set] = useState({ name: server?.name ?? '', description: server?.description ?? '', visibility: server?.visibility ?? 'request', maxMembers: server?.maxMembers ?? 200, uploads: server?.uploads ?? true, icon: server?.icon ?? undefined, banner: server?.banner ?? undefined });
  const save = async () => {
    if (server) { if (await call(`servers/${server.id}`, f)) done(server.id); return; }
    const r = await call<{ id: number }>('servers', f);
    if (r) { if (f.icon || f.banner) await call(`servers/${r.id}`, f); done(r.id); }
  };
  return <Modal title={server ? 'Ajustes de la comunidad' : 'Crear comunidad'} close={close}>
    <label>Nombre<input value={f.name} maxLength={60} onChange={(e) => set({ ...f, name: e.target.value })} /></label>
    <label>Descripción<textarea value={f.description} maxLength={300} onChange={(e) => set({ ...f, description: e.target.value })} /></label>
    <Visibility value={f.visibility} set={(v) => set({ ...f, visibility: v as any })} />
    <Image label="Icono" max={256} set={(icon) => set((x) => ({ ...x, icon }))} />
    <Image label="Imagen de portada" max={900} set={(banner) => set((x) => ({ ...x, banner }))} />
    {server && <><label>Máximo de miembros<input type="number" min={2} max={1000} value={f.maxMembers} onChange={(e) => set({ ...f, maxMembers: +e.target.value })} /></label>
      <label className="check"><input type="checkbox" checked={f.uploads} onChange={(e) => set({ ...f, uploads: e.target.checked })} /> Permitir archivos e imágenes</label></>}
    <button className="gold wide" disabled={!f.name.trim()} onClick={save}>{server ? 'Guardar' : 'Crear comunidad'}</button>
    {server?.owner && <button className="danger wide" onClick={async () => { if (prompt(`Se borrarán canales y mensajes. Escribe «${server.name}» para eliminarla.`) === server.name && await call(`servers/${server.id}/delete`, {})) done(); }}>Eliminar comunidad</button>}
  </Modal>;
}

type Tri = -1 | 0 | 1;
export function ChannelForm({ server, channel, done, close }: { server: Server; channel?: Channel; done: () => void; close: () => void }) {
  const tri = (bit: number, role: number): Tri => { const o = channel?.overrides.find((x) => x.role_id === role); return !o ? 0 : o.allow & bit ? 1 : o.deny & bit ? -1 : 0; };
  const roles = server.roles.filter((r) => server.owner || r.pos < server.rank);
  const [f, set] = useState({ name: channel?.name ?? '', topic: channel?.topic ?? '', category: channel?.category ?? server.categories[0]?.id ?? 0, type: channel?.type ?? 'text', slowmode: channel?.slowmode ?? 0, archived: channel?.archived ?? false });
  const [ov, setOv] = useState(() => roles.map((r) => ({ role: r.id, view: tri(P.VIEW, r.id), send: tri(P.SEND, r.id) })));
  const id = channel ? Number(channel.id.slice(1)) : undefined;
  const save = async () => { if (await call(`servers/${server.id}/channels`, { ...f, id, overrides: ov })) done(); };
  const Pick = ({ i, k }: { i: number; k: 'view' | 'send' }) => <select aria-label={(k === 'view' ? 'Ver: ' : 'Escribir: ') + roles[i].name} value={ov[i][k]} onChange={(e) => setOv(ov.map((x, j) => (j === i ? { ...x, [k]: +e.target.value as Tri } : x)))}>
    <option value={0}>{k === 'view' ? 'Ver' : 'Escribir'}: según rol</option><option value={1}>{k === 'view' ? 'Ver' : 'Escribir'}: sí</option><option value={-1}>{k === 'view' ? 'Ver' : 'Escribir'}: no</option></select>;
  return <Modal title={channel ? 'Editar canal' : 'Nuevo canal'} close={close}>
    <label>Nombre<input value={f.name} maxLength={40} onChange={(e) => set({ ...f, name: e.target.value })} /></label>
    <label>Tema<input value={f.topic} maxLength={200} onChange={(e) => set({ ...f, topic: e.target.value })} /></label>
    <label>Categoría<select value={f.category ?? 0} onChange={(e) => set({ ...f, category: +e.target.value })}><option value={0}>Sin categoría</option>{server.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Tipo<select value={f.type} onChange={(e) => set({ ...f, type: e.target.value as any })}><option value="text">Conversación</option><option value="announcement">Anuncios (solo escriben moderadores)</option></select></label>
    <label>Modo lento<select value={f.slowmode} onChange={(e) => set({ ...f, slowmode: +e.target.value })}>{[0, 5, 10, 30, 60, 300].map((s) => <option key={s} value={s}>{s ? `1 mensaje cada ${s} s` : 'Desactivado'}</option>)}</select></label>
    {channel && <label className="check"><input type="checkbox" checked={f.archived} onChange={(e) => set({ ...f, archived: e.target.checked })} /> Archivado (se lee, pero nadie escribe)</label>}
    <h4>Permisos por rol</h4>
    {roles.map((r, i) => <div className="perm" key={r.id}><b style={{ color: r.color }}>{r.name}</b><Pick i={i} k="view" /><Pick i={i} k="send" /></div>)}
    <button className="gold wide" disabled={!f.name.trim()} onClick={save}>Guardar canal</button>
    {channel && <button className="danger wide" onClick={async () => { if (confirm(`¿Eliminar #${channel.name} y todos sus mensajes?`) && await call(`servers/${server.id}/channels`, { id, remove: true })) done(); }}>Eliminar canal</button>}
  </Modal>;
}

function Channels({ server, reload, edit }: { server: Server; reload: () => void; edit: (c?: Channel) => void }) {
  const [name, setName] = useState('');
  const cat = async (body: any) => { if (await call(`servers/${server.id}/categories`, body)) reload(); };
  // Mover intercambia la posición con el vecino y renumera la categoría.
  const move = async (list: Channel[], i: number, d: number) => {
    const next = [...list]; [next[i], next[i + d]] = [next[i + d], next[i]];
    const base = Math.min(...list.map((c) => c.pos));
    for (const [j, c] of next.entries()) if (c.pos !== base + j) await call(`servers/${server.id}/channels`, { id: +c.id.slice(1), pos: base + j });
    reload();
  };
  return <>
    <button className="gold wide" onClick={() => edit()}>Nuevo canal</button>
    {[...server.categories, { id: 0, name: 'Sin categoría', pos: 1e9 }].map((g) => {
      const list = server.channels.filter((c) => (c.category ?? 0) === g.id);
      if (!g.id && !list.length) return null;
      return <div key={g.id}><h4>{g.name}{g.id > 0 && <span><button onClick={() => { const n = prompt('Nombre de la categoría', g.name); if (n) cat({ id: g.id, name: n, pos: g.pos }); }}>Renombrar</button>
        <button onClick={() => confirm('Los canales pasan a «Sin categoría». ¿Continuar?') && cat({ id: g.id, remove: true })}>Quitar</button></span>}</h4>
        {list.map((c, i) => <div className="mrow" key={c.id}><span className="grow">#{c.name}{c.archived && ' (archivado)'}</span>
          <button aria-label={'Subir ' + c.name} disabled={!i} onClick={() => move(list, i, -1)}>↑</button><button aria-label={'Bajar ' + c.name} disabled={i === list.length - 1} onClick={() => move(list, i, 1)}>↓</button><button onClick={() => edit(c)}>Editar</button></div>)}
      </div>; })}
    <div className="mrow"><input placeholder="Nueva categoría" value={name} onChange={(e) => setName(e.target.value)} /><button disabled={!name.trim()} onClick={() => { cat({ name }); setName(''); }}>Crear</button></div>
  </>;
}

function Roles({ server, reload }: { server: Server; reload: () => void }) {
  const [e, setE] = useState<Partial<Role> | null>(null);
  const send = async (body: any) => { if (await call(`servers/${server.id}/roles`, body)) { setE(null); reload(); } };
  if (e) return <>
    <label>Nombre<input value={e.name ?? ''} maxLength={30} onChange={(x) => setE({ ...e, name: x.target.value })} /></label>
    <label>Color<input type="color" value={e.color ?? '#a8a2b3'} onChange={(x) => setE({ ...e, color: x.target.value })} /></label>
    <label>Posición en la jerarquía (más alto manda más)<input type="number" min={0} max={100} value={e.pos ?? 11} onChange={(x) => setE({ ...e, pos: +x.target.value })} /></label>
    {PERMS.map(([bit, l]) => <label className="check" key={bit}><input type="checkbox" checked={!!((e.perms ?? 0) & bit)} disabled={!server.owner && !(server.perms & bit)} onChange={() => setE({ ...e, perms: (e.perms ?? 0) ^ bit })} /> {l}</label>)}
    <button className="gold wide" onClick={() => send(e)}>Guardar rol</button>
    {e.id && !e.kind && <button className="danger wide" onClick={() => confirm('¿Eliminar el rol?') && send({ id: e.id, remove: true })}>Eliminar rol</button>}
    <button className="wide" onClick={() => setE(null)}>Volver</button></>;
  return <><p className="mute">El propietario siempre tiene todos los permisos y nadie puede quitárselos.</p>
    <button className="gold wide" onClick={() => setE({ perms: P.VIEW | P.SEND | P.REACT | P.ATTACH, pos: 11 })}>Nuevo rol</button>
    {server.roles.map((r) => <div className="mrow" key={r.id}><b className="grow" style={{ color: r.color }}>{r.name}</b>{(server.owner || r.pos < server.rank) && <button onClick={() => setE(r)}>Editar</button>}</div>)}</>;
}

function Invites({ server }: { server: Server }) {
  const [list, setList] = useState<any[]>([]), [days, setDays] = useState(7), [uses, setUses] = useState(0), [guest, setGuest] = useState(false), [name, setName] = useState(''), [ok, setOk] = useState('');
  const path = `servers/${server.id}/invites`, take = (r: any) => r && setList(r.invites);
  useEffect(() => { call(path).then(take); }, [server.id]);
  const link = (c: string) => `${location.origin}/?invite=${c}`;
  const share = async (c: string) => { try { if (navigator.share) await navigator.share({ title: server.name, url: link(c) }); else { await navigator.clipboard.writeText(link(c)); setOk('Enlace copiado.'); } } catch { /* cancelado */ } };
  return <>
    {server.perms & P.SERVER ? <div className="mrow"><input placeholder="Añadir por nombre de usuario" value={name} onChange={(e) => setName(e.target.value)} />
      <button disabled={!name.trim()} onClick={async () => { if (await call(`servers/${server.id}/members`, { action: 'add', username: name })) { setOk(name + ' añadido.'); setName(''); } }}>Añadir</button></div> : null}
    {server.visibility === 'private' ? <p className="mute">Es privada: solo se entra si la añades por su nombre.</p> : <>
      <label>Caduca en<select value={days} onChange={(e) => setDays(+e.target.value)}>{[1, 7, 30].map((d) => <option key={d} value={d}>{d} día(s)</option>)}</select></label>
      <label>Usos<select value={uses} onChange={(e) => setUses(+e.target.value)}>{[0, 1, 10, 50].map((d) => <option key={d} value={d}>{d || 'Sin límite'}</option>)}</select></label>
      <label className="check"><input type="checkbox" checked={guest} onChange={(e) => setGuest(e.target.checked)} /> Entrar como Invitado (acceso limitado)</label>
      <button className="gold wide" onClick={() => call(path, { days, uses, guest }).then(take)}>Crear enlace de invitación</button>
      {list.map((i) => <div className="panel" key={i.code}><code>{link(i.code)}</code><small>Caduca el {day(i.expires)} · {i.uses}{i.max_uses ? '/' + i.max_uses : ''} usos{i.guest ? ' · invitado' : ''}</small>
        <div className="mrow"><button onClick={() => share(i.code)}>Compartir</button><button className="danger" onClick={() => call(path, { revoke: i.code }).then(take)}>Revocar</button></div></div>)}
      <p className="mute">Quien reciba el enlace necesita una cuenta de DUEL OPTIMIZER aprobada.</p></>}
    {ok && <p>{ok}</p>}
  </>;
}

function Reports({ server }: { server: Server }) {
  const [list, setList] = useState<any[] | null>(null);
  const path = `servers/${server.id}/reports`, load = () => call(path).then((r) => r && setList(r.reports));
  useEffect(() => { load(); }, [server.id]);
  return <>{list && !list.length && <p className="mute">No hay denuncias pendientes.</p>}
    {list?.map((r) => <div className="panel" key={r.id}><small>{time(r.ts)} · de {r.reporter}</small><p><b>{r.author}</b>: {r.text}</p><p className="mute">Motivo: {r.reason || 'sin indicar'}</p>
      <div className="mrow"><button className="danger" onClick={async () => { await call(`messages/${r.message_id}`, { action: 'delete' }); await call(path, { id: r.id }); load(); }}>Borrar mensaje</button>
        <button onClick={async () => { await call(path, { id: r.id, status: 'dismissed' }); load(); }}>Descartar</button></div></div>)}</>;
}

function Audit({ server }: { server: Server }) {
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => { call(`servers/${server.id}/audit`).then((r) => r && setList(r.entries)); }, [server.id]);
  return <>{list?.map((e, i) => <div className="event" key={i}><small>{time(e.ts)}</small><p><b>{e.actor}</b> · {e.action}{e.detail ? ' · ' + e.detail : ''}</p></div>)}</>;
}

function Bans({ server }: { server: Server }) {
  const [list, setList] = useState<any[] | null>(null);
  const load = () => call(`servers/${server.id}/members`).then((r) => r && setList(r.bans));
  useEffect(() => { load(); }, [server.id]);
  return <>{list && !list.length && <p className="mute">Nadie está vetado.</p>}{list?.map((b) => <div className="mrow" key={b.id}><span className="grow">{b.username}</span><button onClick={async () => { await call(`servers/${server.id}/members`, { action: 'unban', user: b.id }); load(); }}>Quitar veto</button></div>)}</>;
}

function Requests({ server, reload }: { server: Server; reload: () => void }) {
  const [list, setList] = useState<{ id: string; username: string; avatar: number | null; bio: string; text: string; ts: number }[]>(), [busy, setBusy] = useState('');
  useEffect(() => { call(`servers/${server.id}/requests`).then((r) => setList(r?.requests ?? [])); }, [server.requests]);
  const act = async (user: string, accept: boolean) => { setBusy(user); const r = await call(`servers/${server.id}/requests`, { user, accept }); setBusy(''); if (r) setList(r.requests); reload(); };
  return <>{list && !list.length && <p className="mute">No hay solicitudes pendientes.</p>}{list?.map((r) => <div className="ask" key={r.id}><div className="mrow"><Avatar name={r.username} file={r.avatar} size={40} /><span className="grow"><b>{r.username}</b><small>{time(r.ts)}</small></span></div>{(r.text || r.bio) && <p>{r.text || r.bio}</p>}<div className="duo"><button disabled={!!busy} onClick={() => act(r.id, false)}>Rechazar</button><button className="gold" disabled={!!busy} onClick={() => act(r.id, true)}>Aceptar</button></div></div>)}</>;
}
export function ServerMenu({ server, muted, reload, close, left, editChannel, settings, start = '' }: { start?: string; server: Server; muted: boolean; reload: () => void; close: () => void; left: () => void; editChannel: (c?: Channel) => void; settings: () => void }) {
  const tabs = ([['Solicitudes', P.INVITE, Requests], ['Invitar', P.INVITE, Invites], ['Canales', P.CHANNELS, Channels], ['Roles', P.ROLES, Roles], ['Denuncias', P.REPORTS, Reports], ['Vetos', P.BAN, Bans], ['Registro', P.AUDIT, Audit]] as [string, number, any][]).filter((t) => server.perms & t[1]);
  const [tab, setTab] = useState(start);
  const View = tabs.find((t) => t[0] === tab)?.[2];
  return <Modal title={tab ? `${server.name} · ${tab}` : server.name} close={close}>
    {View ? <><button onClick={() => setTab('')}>‹ Volver</button><View server={server} reload={reload} edit={editChannel} /></> : <>
      {server.description && <p className="mute">{server.description}</p>}
      {tabs.map(([t]) => <button className="wide" key={t} onClick={() => setTab(t)}>{t}{t === 'Solicitudes' && server.requests > 0 && <em className="count">{server.requests}</em>}</button>)}
      {server.perms & P.SERVER && ['invite', 'private'].includes(server.visibility) ? <div className="notice"><b>Esta comunidad está oculta</b><br />Nadie puede encontrarla ni pedir entrar.<button className="gold wide" onClick={async () => { if (await call(`servers/${server.id}`, { visibility: 'request' })) reload(); }}>Permitir solicitudes</button></div> : null}
      {server.perms & P.SERVER ? <button className="wide" onClick={settings}>Ajustes de la comunidad</button> : null}
      <button className="wide" onClick={async () => { await call('prefs', { scope: 's' + server.id, muted: !muted }); reload(); }}>{muted ? 'Dejar de silenciar' : 'Silenciar comunidad'}</button>
      {!server.owner && <button className="danger wide" onClick={async () => { if (confirm('¿Salir de la comunidad?') && await call(`servers/${server.id}/leave`, {})) left(); }}>Salir de la comunidad</button>}
    </>}
  </Modal>;
}

export function MemberCard({ member, server, me, blocked, reload, close, dm, sales }: { member: Member; server?: Server; me: string; blocked: boolean; reload: () => void; close: () => void; dm: () => void; sales: () => void }) {
  const [roles, setRoles] = useState(member.roles), [prog, setProg] = useState(false);
  const act = async (body: any) => { if (server && await call(`servers/${server.id}/members`, { user: member.id, ...body })) { reload(); close(); } };
  const over = server && member.id !== me && !member.owner && (server.owner || member.rank < server.rank);
  return <Modal title="Perfil" close={close}>
    <div className="who-card"><Avatar name={member.username} file={member.avatar} size={72} online={member.online} /><h3>{member.username}</h3>
      {member.owner && <span className="tag">Propietario</span>}{member.marks?.map((k) => <span className="tag verified" key={k}>✓ {KINDS[k as Kind]}</span>)}
      <div>{server?.roles.filter((r) => member.roles.includes(r.id)).map((r) => <span className="tag" key={r.id} style={{ color: r.color, borderColor: r.color }}>{r.name}</span>)}</div>
      <p>{member.bio || <span className="mute">Sin descripción.</span>}</p></div>
    {prog ? <Duelist name={member.username} /> : <button className="wide" onClick={() => setProg(true)}>Nivel y logros</button>}
    <button className="wide" onClick={sales}>Cartas en venta</button>
    {member.id !== me && <><button className="gold wide" onClick={dm}>Enviar mensaje privado</button>
      <button className="wide" onClick={async () => { await call('block', { user: member.id, on: !blocked }); reload(); close(); }}>{blocked ? 'Desbloquear' : 'Bloquear'}</button></>}
    {over && server.perms & P.ROLES ? <><h4>Roles</h4>{server.roles.filter((r) => server.owner || r.pos < server.rank).map((r) => <label className="check" key={r.id}><input type="checkbox" checked={roles.includes(r.id)} onChange={() => setRoles(roles.includes(r.id) ? roles.filter((x) => x !== r.id) : [...roles, r.id])} /> <span style={{ color: r.color }}>{r.name}</span></label>)}
      <button className="wide" onClick={() => act({ action: 'roles', roles })}>Guardar roles</button></> : null}
    {over && server.perms & P.TIMEOUT ? <label>Silenciar{member.mutedUntil > Date.now() ? ` (hasta ${time(member.mutedUntil)})` : ''}<select value="" onChange={(e) => e.target.value !== '' && act({ action: 'timeout', minutes: +e.target.value })}>
      <option value="">Elige…</option><option value={10}>10 minutos</option><option value={60}>1 hora</option><option value={1440}>1 día</option><option value={10080}>1 semana</option><option value={0}>Quitar silencio</option></select></label> : null}
    {over && server.perms & P.KICK ? <button className="danger wide" onClick={() => confirm(`¿Expulsar a ${member.username}?`) && act({ action: 'kick' })}>Expulsar</button> : null}
    {over && server.perms & P.BAN ? <button className="danger wide" onClick={() => confirm(`¿Vetar a ${member.username}? No podrá volver.`) && act({ action: 'ban' })}>Vetar</button> : null}
  </Modal>;
}
