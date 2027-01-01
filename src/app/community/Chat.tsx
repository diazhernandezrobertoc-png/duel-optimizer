import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Card, Combo, Deck } from '../../core/types';
import { displayName } from '../../core/cards';
import { P, call, upload, time, type Message, type Server, type Member, type Share } from './api';
import { Avatar, Icon, Modal } from './ui';

export interface Room { id: string; title: string; topic: string; announcement: boolean; perms: number }
export interface Extras { byId: Map<number, Card>; decks: Deck[]; combos: Combo[]; openShared: (s: Extract<Share, { kind: 'deck' }>) => void }
type Props = Extras & { room: Room; server?: Server; members: Member[]; me: string; tick: number; typing: string[]; pref: { muted: number; level: string } | undefined; focus: number; profile: (id: string) => void; read: () => void; reload: () => void; toNav: () => void; toMembers: () => void };

const EMOJIS = ['👍', '❤️', '😂', '🔥', '👏', '🎉', '🤔', '😮', '😢', '🃏', '🏆', '✅'];
const cardName = (byId: Map<number, Card>, id: number) => { const c = byId.get(id); return c ? displayName(c) : 'Carta ' + id; };

function Shared({ share, byId, openShared }: { share: Share } & Pick<Extras, 'byId' | 'openShared'>) {
  const [open, setOpen] = useState(false);
  if (share.kind === 'combo') return <div className="share"><small>Combo compartido · sin verificar</small><b>{share.name}</b><ol>{(open ? share.steps : share.steps.slice(0, 3)).map((s, i) => <li key={i}>{s}</li>)}</ol>
    {share.steps.length > 3 && <button onClick={() => setOpen(!open)}>{open ? 'Ver menos' : `Ver los ${share.steps.length} pasos`}</button>}</div>;
  const count = (ids: number[]) => [...ids.reduce((m, id) => m.set(id, (m.get(id) ?? 0) + 1), new Map<number, number>())];
  return <div className="share">
    <div className="sharetop">{share.main[0] && <img src={`img/${share.main[0]}.jpg`} alt="" onError={(e) => (e.currentTarget.style.display = 'none')} />}
      <div><small>Mazo compartido</small><b>{share.name}</b><small>Main {share.main.length} · Extra {share.extra.length} · Side {share.side.length}</small></div></div>
    {open && (['main', 'extra', 'side'] as const).map((z) => share[z].length > 0 && <p key={z}><b>{z.toUpperCase()}</b><br />{count(share[z]).map(([id, n]) => <span key={id}>{n}× {cardName(byId, id)}<br /></span>)}</p>)}
    <div className="mrow"><button className="gold" onClick={() => openShared(share)}>Abrir en constructor</button><button onClick={() => setOpen(!open)}>{open ? 'Ocultar lista' : 'Ver lista'}</button></div>
  </div>;
}

const Text = ({ text }: { text: string }) => <>{text.split(/(https?:\/\/[^\s]+|@[\p{L}\p{N}_.]+)/u).map((p, i) => i % 2 === 0 ? p : p.startsWith('@') ? <mark key={i}>{p}</mark> : <a key={i} className="inline" href={p} target="_blank" rel="noopener noreferrer">{p}</a>)}</>;

export function Chat({ room, server, members, me, tick, typing, pref, focus, byId, decks, combos, openShared, profile, read, reload, toNav, toMembers }: Props) {
  const [list, setList] = useState<Message[] | null>(null), [older, setOlder] = useState(false), [perms, setPerms] = useState(room.perms);
  const [text, setText] = useState(''), [reply, setReply] = useState<Message | null>(null), [editing, setEditing] = useState<Message | null>(null);
  const [sel, setSel] = useState<Message | null>(null), [attach, setAttach] = useState(false), [panel, setPanel] = useState<'' | 'search' | 'pins' | 'pref'>(''), [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null), stick = useRef(true), lastTyping = useRef(0), input = useRef<HTMLTextAreaElement>(null);
  const url = `channels/${room.id}/messages`;

  // Al llegar algo nuevo se piden los mensajes otra vez: el servidor decide qué se puede ver.
  const load = useCallback(async () => {
    const r = await call<{ messages: Message[]; perms: number }>(url, undefined, true);
    if (!r) return;
    setPerms(r.perms);
    setList((old) => {
      const min = r.messages[0]?.id ?? Infinity;
      if (!old) setOlder(r.messages.length === 50);
      const next = [...(old ?? []).filter((m) => m.id < min && r.messages.length === 50), ...r.messages];
      if (!old || next.at(-1)?.id !== old.at(-1)?.id) call(`channels/${room.id}/read`, {}, true).then(read);
      return next;
    });
  }, [url]);
  useEffect(() => { load(); }, [load, tick]);
  useLayoutEffect(() => { if (box.current && stick.current) box.current.scrollTop = box.current.scrollHeight; }, [list, typing.length]);
  useEffect(() => { if (focus && list) document.getElementById('m' + focus)?.scrollIntoView({ block: 'center' }); }, [focus, !!list]);
  const more = async () => { const r = await call<{ messages: Message[] }>(`${url}?before=${list![0].id}`); if (r) { stick.current = false; setOlder(r.messages.length === 50); setList([...r.messages, ...list!]); } };

  const send = async (extra: { file?: number; share?: Share } = {}) => {
    if (busy || (!text.trim() && !extra.file && !extra.share)) return;
    setBusy(true);
    const ok = editing ? await call(`messages/${editing.id}`, { action: 'edit', text }) : await call(url, { text, reply: reply?.id, ...extra });
    setBusy(false);
    if (ok) { setText(''); setReply(null); setEditing(null); setAttach(false); stick.current = true; load(); }
  };
  const onText = (v: string) => { setText(v); if (v && Date.now() - lastTyping.current > 3000) { lastTyping.current = Date.now(); call(`channels/${room.id}/typing`, {}, true); } };
  const at = text.match(/(^|\s)@([\p{L}\p{N}_.]*)$/u);
  const mentions = at && server ? [...members.map((m) => m.username), ...(perms & P.MENTION ? [...server.roles.map((r) => r.name), 'todos'] : [])].filter((n) => n && !n.includes(' ') && n.toLowerCase().startsWith(at[2].toLowerCase())).slice(0, 5) : [];
  const act = async (m: Message, body: any) => { setSel(null); if (await call(`messages/${m.id}`, body)) load(); };
  const color = (id: string) => server?.roles.find((r) => members.find((m) => m.id === id)?.roles.includes(r.id) && r.kind !== 'member')?.color;
  const staff = !!server && !!(perms & P.MESSAGES), canSend = !!(perms & P.SEND), canAttach = !!(perms & P.ATTACH) && (!server || server.uploads);

  return <section className="chat">
    <header><button className="icon only-m" aria-label="Canales" onClick={toNav}><span className="chev">‹</span></button>
      <div className="ctitle"><b>{server ? '#' : '@'}{room.title}</b>{room.topic && <small>{room.topic}</small>}</div>
      <button className="icon" aria-label="Buscar" onClick={() => setPanel('search')}><Icon n="search" /></button>
      <button className="icon" aria-label="Fijados" onClick={() => setPanel('pins')}><Icon n="pin" /></button>
      <button className={'icon' + (pref?.muted ? ' off' : '')} aria-label="Avisos del canal" onClick={() => setPanel('pref')}><Icon n="bell" /></button>
      {server && <button className="icon" aria-label="Miembros" onClick={toMembers}><Icon n="users" /></button>}
    </header>
    <div className="msgs" ref={box} onScroll={(e) => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 80; }}>
      {older && <button className="older" onClick={more}>Cargar mensajes anteriores</button>}
      {list && !older && <div className="start"><h3>{server ? '#' : '@'}{room.title}</h3><p className="mute">{list.length ? 'Aquí empieza la conversación.' : 'Todavía no hay mensajes.'}</p></div>}
      {list?.map((m, i) => { const head = m.reply || !list[i - 1] || list[i - 1].author !== m.author || m.ts - list[i - 1].ts > 300000;
        return <article key={m.id} id={'m' + m.id} className={(head ? 'head' : '') + (focus === m.id ? ' focus' : '')}>
          {m.reply && <div className="quote">↱ <b>{m.reply.username}</b> {m.reply.text}</div>}
          <div className="mline">{head ? <button className="plain" aria-label={'Perfil de ' + m.username} onClick={() => profile(m.author)}><Avatar name={m.username} file={m.avatar} /></button> : <span className="gap" />}
            <div className="body">{head && <div><b style={{ color: color(m.author) }}>{m.username}</b> <small>{time(m.ts)}</small></div>}
              {m.text && <p><Text text={m.text} />{m.edited ? <small> (editado)</small> : null}</p>}
              {m.file && (m.file.type.startsWith('image/') ? <a className="plain" href={`api/c/files/${m.file.id}`} target="_blank" rel="noreferrer"><img className="photo" src={`api/c/files/${m.file.id}`} alt={m.file.name} /></a> : <a href={`api/c/files/${m.file.id}`} download={m.file.name}>📎 {m.file.name} · {Math.ceil(m.file.size / 1024)} KB</a>)}
              {m.share && <Shared share={m.share} byId={byId} openShared={openShared} />}
              {m.reactions.length > 0 && <div className="reacts">{m.reactions.map((r) => <button key={r.emoji} className={r.mine ? 'mine' : ''} onClick={() => act(m, { action: 'react', emoji: r.emoji })}>{r.emoji} {r.n}</button>)}</div>}
            </div>
            <button className="more" aria-label={'Opciones del mensaje de ' + m.username} onClick={() => setSel(m)}>⋯</button>
          </div>
        </article>; })}
    </div>
    <div className="typing">{typing.length ? `${typing.join(', ')} ${typing.length > 1 ? 'están' : 'está'} escribiendo…` : ''}</div>
    {!canSend ? <div className="composer locked"><Icon n="lock" /> {server?.mutedUntil && server.mutedUntil > Date.now() ? `Estás silenciado hasta ${time(server.mutedUntil)}.` : 'No puedes escribir en este canal.'}</div> : <div className="composer">
      {(reply || editing) && <div className="replybar"><span>{editing ? 'Editando tu mensaje' : `Respondiendo a ${reply!.username}`}</span><button className="icon" aria-label="Cancelar" onClick={() => { if (editing) setText(''); setReply(null); setEditing(null); }}><Icon n="x" s={16} /></button></div>}
      {mentions.length > 0 && <div className="suggest">{mentions.map((n) => <button key={n} onClick={() => { setText(text.slice(0, text.length - at![2].length) + n + ' '); input.current?.focus(); }}>@{n}</button>)}</div>}
      <div className="cline"><button className="icon" aria-label="Adjuntar o compartir" onClick={() => setAttach(true)}><Icon n="plus" /></button>
        <textarea ref={input} rows={1} maxLength={2000} placeholder={`Mensaje en ${server ? '#' : '@'}${room.title}`} value={text} onChange={(e) => onText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer:fine)').matches) { e.preventDefault(); send(); } }} />
        <button className="icon gold" aria-label="Enviar" disabled={busy || !text.trim()} onClick={() => send()}><Icon n="send" /></button></div>
    </div>}

    {attach && <Modal title="Adjuntar o compartir" close={() => setAttach(false)}>
      {canAttach && <label className="filebtn">Imagen o archivo (máx. 1,5 MB)<input type="file" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const id = await upload(f); if (id) send({ file: id }); } }} /></label>}
      <h4>Mis mazos</h4>{decks.filter((d) => d.main.length || d.extra.length).map((d) => <button className="wide" key={d.id} onClick={() => send({ share: { kind: 'deck', name: d.name, main: d.main, extra: d.extra, side: d.side } })}>{d.name} · {d.main.length} cartas</button>)}
      {!decks.some((d) => d.main.length) && <p className="mute">Aún no tienes mazos con cartas.</p>}
      <h4>Mis combos</h4>{combos.filter((c) => c.steps.length).map((c) => <button className="wide" key={c.id} onClick={() => send({ share: { kind: 'combo', name: c.name, steps: c.steps.map((s) => [cardName(byId, s.card), s.action, s.result].filter(Boolean).join(' · ')) } })}>{c.name}</button>)}
      {!combos.some((c) => c.steps.length) && <p className="mute">Aún no tienes combos guardados.</p>}
    </Modal>}

    {sel && <Modal title="Mensaje" close={() => setSel(null)}>
      <p className="mute">{sel.username}: {sel.text.slice(0, 100)}</p>
      {perms & P.REACT ? <div className="emojis">{EMOJIS.map((e) => <button key={e} aria-label={'Reaccionar ' + e} onClick={() => act(sel, { action: 'react', emoji: e })}>{e}</button>)}</div> : null}
      {canSend && <button className="wide" onClick={() => { setReply(sel); setEditing(null); setSel(null); input.current?.focus(); }}>Responder</button>}
      {sel.author === me && canSend && <button className="wide" onClick={() => { setEditing(sel); setReply(null); setText(sel.text); setSel(null); }}>Editar</button>}
      {sel.text && <button className="wide" onClick={() => { navigator.clipboard?.writeText(sel.text); setSel(null); }}>Copiar texto</button>}
      {(!server || staff) && <button className="wide" onClick={() => act(sel, { action: 'pin', on: !sel.pinned })}>{sel.pinned ? 'Desfijar' : 'Fijar'}</button>}
      {(sel.author === me || staff) && <button className="danger wide" onClick={() => confirm('¿Borrar el mensaje?') && act(sel, { action: 'delete' })}>Borrar</button>}
      {server && sel.author !== me && <button className="danger wide" onClick={async () => { const reason = prompt('¿Por qué lo denuncias?'); if (reason !== null && await call(`messages/${sel.id}`, { action: 'report', reason })) { setSel(null); alert('Denuncia enviada a los moderadores.'); } }}>Denunciar</button>}
    </Modal>}

    {panel === 'search' && <Find room={room} close={() => setPanel('')} />}
    {panel === 'pins' && <Pins url={url} close={() => setPanel('')} />}
    {panel === 'pref' && <Modal title="Avisos de este canal" close={() => setPanel('')}>
      {([[0, 'mentions', 'Solo menciones y respuestas'], [0, 'all', 'Todos los mensajes nuevos'], [1, 'mentions', 'Silenciar']] as [number, string, string][]).map(([muted, level, l]) =>
        <button key={l} className={'wide' + ((pref?.muted ?? 0) === muted && (muted || (pref?.level ?? 'mentions') === level) ? ' on' : '')} onClick={async () => { await call('prefs', { scope: room.id, muted: !!muted, level }); reload(); setPanel(''); }}>{l}</button>)}
    </Modal>}
  </section>;
}

function Find({ room, close }: { room: Room; close: () => void }) {
  const [q, setQ] = useState(''), [found, setFound] = useState<any[] | null>(null);
  return <Modal title="Buscar mensajes" close={close}>
    <form className="mrow" onSubmit={async (e) => { e.preventDefault(); const r = await call(`search?channel=${room.id}&q=${encodeURIComponent(q)}`); if (r) setFound(r.results); }}><input autoFocus placeholder="Palabra o frase" value={q} onChange={(e) => setQ(e.target.value)} /><button>Buscar</button></form>
    {found && !found.length && <p className="mute">Sin resultados.</p>}
    {found?.map((m) => <div className="event" key={m.id}><small>{m.username} · {time(m.ts)}</small><p>{m.text}</p></div>)}
  </Modal>;
}
function Pins({ url, close }: { url: string; close: () => void }) {
  const [list, setList] = useState<Message[] | null>(null);
  useEffect(() => { call(url + '?pinned=1').then((r) => r && setList(r.messages)); }, []);
  return <Modal title="Mensajes fijados" close={close}>{list && !list.length && <p className="mute">No hay mensajes fijados.</p>}{list?.map((m) => <div className="event" key={m.id}><small>{m.username} · {time(m.ts)}</small><p>{m.text || m.share?.name || m.file?.name}</p></div>)}</Modal>;
}
