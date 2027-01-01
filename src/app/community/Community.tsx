// Comunidad con el aspecto de un chat por servidores. Datos y permisos vienen siempre del servidor.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { P, call, upload, time, type State, type Member, type Profile, type Channel } from './api';
import { Avatar, Icon, Modal } from './ui';
import { Chat, type Extras, type Room } from './Chat';
import { ServerForm, ChannelForm, ServerMenu, MemberCard } from './Manage';

const remember = (v: string) => { try { localStorage.setItem('duel-room', v); } catch { /* opcional */ } };
const recall = () => { try { return localStorage.getItem('duel-room') ?? ''; } catch { return ''; } };

export function Community({ exit, market, room: wanted, ...extras }: Extras & { exit: () => void; room?: string; market: (seller?: string) => void }) {
  const [state, setState] = useState<State | null>(null), [error, setError] = useState('');
  const [view, setView] = useState<number | 'dm'>(0), [current, setCurrent] = useState(recall), [pane, setPane] = useState<'nav' | 'chat' | 'members'>('nav');
  const [members, setMembers] = useState<Member[]>([]), [tick, setTick] = useState(0), [typing, setTyping] = useState<Record<string, number>>({}), [live, setLive] = useState(false), [focus, setFocus] = useState(0);
  const [modal, setModal] = useState<'' | 'add' | 'create' | 'menu' | 'settings' | 'profile' | 'alerts' | 'newdm' | 'requests'>(''), [channelForm, setChannelForm] = useState<{ c?: Channel } | null>(null), [card, setCard] = useState<string>(''), [folded, setFolded] = useState<number[]>([]);
  const ref = useRef({ current: '', view: 0 as number | 'dm' });
  ref.current = { current, view };

  const reload = useCallback(async () => {
    const r = await call<State>('state', undefined, true);
    if (r) { setState(r); setError(''); } else setError('No se puede conectar con la comunidad.');
    return r;
  }, []);
  const server = typeof view === 'number' ? state?.servers.find((s) => s.id === view) : undefined;
  const loadMembers = useCallback(async () => { const v = ref.current.view; if (typeof v !== 'number' || !v) return setMembers([]); const r = await call(`servers/${v}/members`, undefined, true); if (r) setMembers(r.members); }, []);

  const go = (id: string, s = state) => {
    const owner = s?.servers.find((x) => x.channels.some((c) => c.id === id));
    setView(owner ? owner.id : 'dm'); setCurrent(id); setPane('chat'); setFocus(0); remember(id);
  };
  const open = (sid: number, s = state) => {
    setView(sid); setPane('nav');
    const first = s?.servers.find((x) => x.id === sid)?.channels[0];
    if (first && matchMedia('(min-width:820px)').matches) { setCurrent(first.id); remember(first.id); }
  };

  // Arranque: último canal visitado e invitación pendiente.
  const start = async () => {
    let s = await reload();
    if (!s?.profile) return;
    const invite = localStorage.getItem('duel-invite');
    if (invite) { localStorage.removeItem('duel-invite'); const j = await call<{ id: number }>('join', { code: invite }); s = await reload(); if (j && s) return open(j.id, s); }
    if (wanted && s.dms.some((d) => d.id === wanted)) return go(wanted, s);
    const last = recall(), owner = s.servers.find((x) => x.channels.some((c) => c.id === last));
    if (owner) { setView(owner.id); setCurrent(last); } else if (s.dms.some((d) => d.id === last)) { setView('dm'); setCurrent(last); } else if (s.servers[0]) open(s.servers[0].id, s); else if (s.dms.length) setView('dm'); else setView(0);
  };
  useEffect(() => { start(); }, []);
  useEffect(() => { loadMembers(); }, [view]);

  // Tiempo real: el servidor solo avisa de que hay novedades; los datos se piden con permisos.
  useEffect(() => {
    let ws: WebSocket, stop = false, retry: any, soon: any;
    const refresh = () => { clearTimeout(soon); soon = setTimeout(() => { reload(); loadMembers(); setTick((t) => t + 1); }, 300); };
    const connect = () => {
      ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/c/ws');
      ws.onopen = () => { setLive(true); refresh(); };
      ws.onclose = () => { setLive(false); if (!stop) retry = setTimeout(connect, 5000); };
      ws.onmessage = (e) => {
        if (e.data === 'pong') return;
        const m = JSON.parse(e.data);
        if (m.t === 'typing') { if (m.channel === ref.current.current) setTyping((x) => ({ ...x, [m.name]: Date.now() + 4000 })); return; }
        if (m.t === 'message' && m.channel === ref.current.current) { setTick((t) => t + 1); setTyping({}); } else refresh();
      };
    };
    connect();
    const ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 30000);
    const clean = setInterval(() => setTyping((x) => { const now = Date.now(), k = Object.entries(x).filter(([, t]) => t > now); return k.length === Object.keys(x).length ? x : Object.fromEntries(k); }), 1000);
    return () => { stop = true; ws.close(); clearInterval(ping); clearInterval(clean); clearTimeout(retry); clearTimeout(soon); };
  }, []);
  // Si no hay conexión en tiempo real, se consulta cada pocos segundos.
  useEffect(() => { if (live) return; const t = setInterval(() => { if (!document.hidden) { setTick((x) => x + 1); reload(); } }, 6000); return () => clearInterval(t); }, [live]);

  const dm = async (user: { user?: string; username?: string }) => { const r = await call<{ id: string }>('dms', user); if (r) { const s = await reload(); setCard(''); setModal(''); setMembers([]); go(r.id, s ?? state); setView('dm'); } };

  const joined = async (id: number) => { const s = await reload(); setModal(''); if (s) open(id, s); };
  if (!state) return <div className="comm center"><button className="backbtn corner" aria-label="Volver" onClick={exit}>‹</button><p>{error || 'Cargando comunidad…'}</p></div>;
  if (!state.profile) return <div className="comm"><div className="setup"><button className="backbtn" aria-label="Volver a Duel Optimizer" onClick={exit}>‹</button><h2>Tu perfil de la comunidad</h2><p className="mute">Los demás solo verán tu nombre, foto y descripción. Tu correo no se muestra a nadie.</p>
    <ProfileForm done={start} /></div></div>;

  const channel = server?.channels.find((c) => c.id === current);
  const other = state.dms.find((d) => d.id === current);
  const room: Room | null = channel ? { id: channel.id, title: channel.name, topic: channel.topic, announcement: channel.type === 'announcement', perms: channel.perms }
    : view === 'dm' && other ? { id: other.id, title: other.username, topic: 'Mensaje privado', announcement: false, perms: P.VIEW | P.SEND | P.REACT | P.ATTACH } : null;
  const pref = (scope: string) => state.prefs.find((p) => p.scope === scope);
  const person = members.find((m) => m.id === card) ?? (other && other.user === card ? { id: other.user, username: other.username, avatar: other.avatar, bio: '', owner: false, rank: 0, roles: [], online: false, mutedUntil: 0 } : undefined);
  const dmUnread = state.dms.filter((d) => d.unread).length;
  const groups = server ? [...server.roles.map((r) => ({ name: r.name, list: members.filter((m) => m.online && server.roles.find((x) => m.roles.includes(x.id))?.id === r.id) })),
    { name: 'Conectados', list: members.filter((m) => m.online && !server.roles.some((x) => m.roles.includes(x.id))) }, { name: 'Desconectados', list: members.filter((m) => !m.online) }].filter((g) => g.list.length) : [];

  return <div className={`comm pane-${pane}`}>
    <nav className="rail" aria-label="Comunidades">
      <button className="srv backsrv" aria-label="Volver a Duel Optimizer" onClick={exit}>‹</button>
      <button className={'srv' + (view === 'dm' ? ' on' : '')} aria-label="Mensajes privados" onClick={() => { setView('dm'); setPane('nav'); }}><Icon n="mail" />{dmUnread > 0 && <em>{dmUnread}</em>}</button>
      <button className="srv" aria-label="Mercado" title="Mercado" onClick={() => market()}>🏷️</button>
      <hr />
      {state.servers.map((s) => <button key={s.id} className={'srv' + (view === s.id ? ' on' : '')} aria-label={s.name} title={s.name} onClick={() => open(s.id)}>
        {s.icon ? <img src={`api/c/files/${s.icon}`} alt="" /> : <b>{s.name.slice(0, 2).toUpperCase()}</b>}{s.channels.some((c) => c.unread) && !pref('s' + s.id)?.muted && <i />}</button>)}
      <button className="srv add" aria-label="Buscar comunidades" title="Buscar comunidades" onClick={() => setModal('add')}><Icon n="plus" /></button>
    </nav>

    <aside className="chans">
      {view === 'dm' ? <><header><b>Mensajes privados</b><button className="icon" aria-label="Nuevo mensaje privado" onClick={() => setModal('newdm')}><Icon n="plus" /></button></header>
        <div className="scroll">{!state.dms.length && <p className="mute">Aún no tienes conversaciones privadas.</p>}
          {state.dms.map((d) => <button key={d.id} className={'chan' + (current === d.id ? ' on' : '') + (d.unread ? ' unread' : '')} onClick={() => go(d.id)}><Avatar name={d.username} file={d.avatar} size={30} />{d.username}{d.unread && <i />}</button>)}</div></>
        : server ? <>{server.banner && <img className="banner-img" src={`api/c/files/${server.banner}`} alt="" />}
          <header><b>{server.name}</b><button className="icon" aria-label="Menú de la comunidad" onClick={() => setModal('menu')}><Icon n="gear" />{server.requests > 0 && <em>{server.requests}</em>}</button></header>{server.requests > 0 && <button className="gold wide" onClick={() => setModal('requests')}>{server.requests === 1 ? 'Una persona quiere entrar' : `${server.requests} personas quieren entrar`}</button>}
          <div className="scroll">{[{ id: 0, name: '' }, ...server.categories].map((g) => {
            const list = server.channels.filter((c) => (c.category ?? 0) === g.id);
            if (!list.length) return null;
            return <div key={g.id}>{g.name && <button className="cat" onClick={() => setFolded(folded.includes(g.id) ? folded.filter((x) => x !== g.id) : [...folded, g.id])}>{folded.includes(g.id) ? '▸' : '▾'} {g.name}</button>}
              {list.filter((c) => !folded.includes(g.id) || c.unread || c.id === current).map((c) => <button key={c.id} className={'chan' + (current === c.id ? ' on' : '') + (c.unread && !pref(c.id)?.muted ? ' unread' : '') + (c.archived ? ' archived' : '')} onClick={() => go(c.id)}>
                <span>{c.type === 'announcement' ? <Icon n="megaphone" s={16} /> : c.perms & P.SEND ? '#' : <Icon n="lock" s={15} />}</span>{c.name}{c.unread && !pref(c.id)?.muted && <i />}</button>)}</div>; })}</div></>
        : <><header><b>Comunidad</b></header><div className="scroll"><p className="mute">{state.canCreate ? 'Crea tu primera comunidad con el botón +.' : 'Todavía no estás en ninguna comunidad. Elige una y únete.'}</p>{!state.canCreate && <Join joined={joined} tick={tick} />}</div></>}
      <footer><button className="plain me" onClick={() => setModal('profile')}><Avatar name={state.profile.username} file={state.profile.avatar} size={34} online={live} /><span><b>{state.profile.username}</b><small>{live ? 'En línea' : 'Conectando…'}</small></span></button>
        <button className="icon" aria-label="Avisos de la comunidad" onClick={() => setModal('alerts')}><Icon n="bell" />{state.unread > 0 && <em>{state.unread > 9 ? '9+' : state.unread}</em>}</button></footer>
    </aside>

    {room ? <Chat key={room.id} {...extras} room={room} server={view === 'dm' ? undefined : server} members={members} me={state.me} tick={tick} typing={Object.keys(typing)} pref={pref(room.id)} focus={focus}
      profile={setCard} read={reload} reload={reload} toNav={() => setPane('nav')} toMembers={() => setPane(pane === 'members' ? 'chat' : 'members')} />
      : <section className="chat empty"><button className="only-m" onClick={() => setPane('nav')}>Ver canales</button><p className="mute">Elige un canal o una conversación.</p></section>}

    {server && <aside className="people"><header><button className="icon only-m" aria-label="Cerrar miembros" onClick={() => setPane('chat')}>‹</button><b>Miembros · {members.length}</b></header>
      <div className="scroll">{groups.map((g) => <div key={g.name}><small className="cat">{g.name} — {g.list.length}</small>
        {g.list.map((m) => <button key={m.id} className={'chan' + (m.online ? '' : ' off')} onClick={() => setCard(m.id)}><Avatar name={m.username} file={m.avatar} size={32} online={m.online} />
          <span style={{ color: server.roles.find((r) => m.roles.includes(r.id) && r.kind !== 'member')?.color }}>{m.username}</span>{m.owner && ' 👑'}</button>)}</div>)}</div></aside>}

    {modal === 'add' && <AddModal canCreate={state.canCreate} create={() => setModal('create')} close={() => setModal('')} joined={joined} tick={tick} />}
    {modal === 'create' && <ServerForm close={() => setModal('')} done={async (id) => { const s = await reload(); setModal(''); if (s && id) open(id, s); }} />}
    {(modal === 'menu' || modal === 'requests') && server && <ServerMenu start={modal === 'requests' ? 'Solicitudes' : ''} server={server} muted={!!pref('s' + server.id)?.muted} reload={reload} close={() => setModal('')} settings={() => setModal('settings')} editChannel={(c) => setChannelForm({ c })} left={async () => { setModal(''); await reload(); setView('dm'); setCurrent(''); }} />}
    {modal === 'settings' && server && <ServerForm server={server} close={() => setModal('')} done={async (id) => { setModal(''); await reload(); if (!id) { setView('dm'); setCurrent(''); } }} />}
    {channelForm && server && <ChannelForm server={server} channel={channelForm.c} close={() => setChannelForm(null)} done={() => { setChannelForm(null); reload(); }} />}
    {modal === 'profile' && <Modal title="Mi perfil y privacidad" close={() => setModal('')}><ProfileForm profile={state.profile} done={() => { reload(); setModal(''); }} />
      {state.blocked.length > 0 && <><h4>Personas bloqueadas</h4>{state.blocked.map((id) => <div className="mrow" key={id}><span className="grow">{state.dms.find((d) => d.user === id)?.username ?? members.find((m) => m.id === id)?.username ?? 'Usuario'}</span><button onClick={async () => { await call('block', { user: id, on: false }); reload(); }}>Desbloquear</button></div>)}</>}</Modal>}
    {modal === 'alerts' && <Alerts close={() => { setModal(''); reload(); }} pick={async (channel, sid) => { setModal(''); const s = await reload(); if (channel) go(channel, s ?? state); else if (sid && s) open(sid, s); }} />}
    {modal === 'newdm' && <NewDm close={() => setModal('')} send={(username) => dm({ username })} />}
    {card && person && <MemberCard member={person} server={view === 'dm' ? undefined : server} me={state.me} blocked={state.blocked.includes(person.id)} reload={() => { reload(); loadMembers(); }} close={() => setCard('')} sales={() => market(person.username)} dm={() => dm({ user: person.id })} />}
  </div>;
}

interface Found { id: number; name: string; description: string; icon: number | null; visibility: string; members: number; asked: string | null }
/** Comunidades que se pueden encontrar: las abiertas y las que piden solicitud. */
function Explore({ joined, tick }: { joined: (id: number) => void; tick: number }) {
  const [list, setList] = useState<Found[]>(), [ask, setAsk] = useState(0), [text, setText] = useState(''), [busy, setBusy] = useState(false);
  const load = () => call<{ servers: Found[] }>('explore', undefined, true).then((r) => r && setList(r.servers)); useEffect(() => { load(); }, [tick]);
  const act = async (path: string, body: object) => { setBusy(true); const r = await call<any>(path, body); setBusy(false); if (r?.id) joined(r.id); else if (r) { setAsk(0); setText(''); load(); } };
  return <><h4>Comunidades</h4>{list && !list.length && <p className="mute">Ahora no hay más comunidades en la lista. Si te han pasado una invitación, escríbela arriba.</p>}
    {list?.map((s) => <div className="ask" key={s.id}><div className="mrow"><Avatar name={s.name} file={s.icon} size={40} /><span className="grow"><b>{s.name}</b><small>{s.members} miembro(s){s.visibility === 'request' ? ' · entrada con solicitud' : ''}</small></span></div>{s.description && <p>{s.description}</p>}
      {s.visibility === 'public' ? <button className="gold wide" disabled={busy} onClick={() => act(`servers/${s.id}/join`, {})}>Unirme</button>
        : s.asked === 'pending' ? <><p role="status"><b>Solicitud enviada.</b> Te avisaremos cuando respondan.</p><button className="wide" disabled={busy} onClick={() => act(`servers/${s.id}/request`, { cancel: true })}>Retirar solicitud</button></>
        : ask === s.id ? <><label>Preséntate (opcional)<textarea maxLength={300} value={text} placeholder="Quién eres, dónde juegas…" onChange={(e) => setText(e.target.value)} /></label><div className="duo"><button onClick={() => setAsk(0)}>Volver</button><button className="gold" disabled={busy} onClick={() => act(`servers/${s.id}/request`, { text })}>Enviar solicitud</button></div></>
        : <button className="gold wide" onClick={() => { setAsk(s.id); setText(''); }}>Solicitar entrar</button>}</div>)}</>;
}
function Join({ joined, tick }: { joined: (id: number) => void; tick: number }) {
  const [code, setCode] = useState(''), join = async () => { const r = await call<{ id: number }>('join', { code: code.split('invite=').pop()!.trim() }); if (r) joined(r.id); };
  return <><h4>Tengo una invitación</h4><div className="mrow"><input aria-label="Invitación" placeholder="Código o enlace" value={code} onChange={(e) => setCode(e.target.value)} /><button disabled={!code.trim()} onClick={join}>Entrar</button></div><Explore joined={joined} tick={tick} /></>;
}
function AddModal({ canCreate, create, close, joined, tick }: { canCreate: boolean; create: () => void; close: () => void; joined: (id: number) => void; tick: number }) {
  return <Modal title="Buscar comunidades" close={close}>{canCreate && <button className="gold wide" onClick={create}>Crear una comunidad</button>}<Join joined={joined} tick={tick} /></Modal>;
}

const NOTIFY: [string, string][] = [['mention', 'Me mencionan o responden'], ['role', 'Mencionan mi rol'], ['dm', 'Mensajes privados'], ['channel', 'Canales que sigo'], ['announce', 'Anuncios importantes'], ['invite', 'Me añaden o aceptan en una comunidad'], ['request', 'Alguien pide entrar en una comunidad que gestiono']];
export function ProfileForm({ profile, done }: { profile?: Profile; done: () => void }) {
  const [f, set] = useState<Profile>(profile ?? { username: '', bio: '', avatar: null, dms: 'shared', presence: true, notify: {} });
  return <>
    <div className="who-card"><Avatar name={f.username} file={f.avatar} size={72} /></div>
    <label>Foto de perfil<input type="file" accept="image/*" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { const id = await upload(file, 256); if (id) set((x) => ({ ...x, avatar: id })); } }} /></label>
    <label>Nombre de usuario<input value={f.username} maxLength={20} autoCapitalize="none" placeholder="3 a 20 letras o números" onChange={(e) => set({ ...f, username: e.target.value.trim() })} /></label>
    <label>Descripción<textarea value={f.bio} maxLength={200} onChange={(e) => set({ ...f, bio: e.target.value })} /></label>
    <label>Quién puede escribirme en privado<select value={f.dms} onChange={(e) => set({ ...f, dms: e.target.value as any })}><option value="shared">Personas con las que comparto comunidad</option><option value="all">Cualquiera</option><option value="none">Nadie</option></select></label>
    <label className="check"><input type="checkbox" checked={f.presence} onChange={(e) => set({ ...f, presence: e.target.checked })} /> Mostrar cuándo estoy conectado</label>
    <h4>Avisarme cuando…</h4>{NOTIFY.map(([k, l]) => <label className="check" key={k}><input type="checkbox" checked={f.notify[k] !== false} onChange={(e) => set({ ...f, notify: { ...f.notify, [k]: e.target.checked } })} /> {l}</label>)}
    <button className="gold wide" disabled={f.username.length < 3} onClick={async () => { if (await call('profile', f)) done(); }}>Guardar perfil</button>
  </>;
}

function Alerts({ close, pick }: { close: () => void; pick: (channel: string | null, server: number | null) => void }) {
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => { call('notifications').then((r) => r && setList(r.items)); }, []);
  return <Modal title="Avisos" close={close}>
    {list?.some((n) => !n.seen) && <button className="wide" onClick={async () => { await call('notifications', {}); setList(list.map((n) => ({ ...n, seen: 1 }))); }}>Marcar todo como leído</button>}
    {list && !list.length && <p className="mute">No tienes avisos.</p>}
    {list?.map((n) => <button key={n.id} className={'recent' + (n.seen ? '' : ' unread')} onClick={() => pick(n.channel, n.server)}><small>{time(n.ts)}</small>{n.text}</button>)}
    <p className="mute">Los avisos se ven dentro de la aplicación; todavía no llegan como notificación del teléfono.</p>
  </Modal>;
}
function NewDm({ close, send }: { close: () => void; send: (name: string) => void }) {
  const [name, setName] = useState('');
  return <Modal title="Nuevo mensaje privado" close={close}><div className="mrow"><input autoFocus autoCapitalize="none" placeholder="Nombre de usuario" value={name} onChange={(e) => setName(e.target.value)} /><button disabled={name.length < 3} onClick={() => send(name)}>Abrir</button></div></Modal>;
}
