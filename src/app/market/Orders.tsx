import React, { useEffect, useState } from 'react';
import { Img } from '../Extra';
import { ORDER_STATE, STEP, cents, euro, fmt, get, post, type Order } from './api';
import { Money, Specs, Stepper } from './parts';
const when = (ts: number) => new Date(ts).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function Orders({ open }: { open: (id: number) => void }) {
  const [list, setList] = useState<Order[]>(), [err, setErr] = useState(''), [who, setWho] = useState<'all' | 'buyer' | 'seller'>('all');
  useEffect(() => { get<{ orders: Order[] }>('orders').then((r) => (r.ok ? setList(r.ok.orders) : setErr(r.error))); }, []);
  if (err) return <p className="notice">{err}</p>; if (!list) return <p className="mute">Cargando…</p>;
  const shown = list.filter((o) => who === 'all' || o.mine === who), part = (t: string, f: (o: Order) => boolean) => { const l = shown.filter(f); return l.length ? <section><h2>{t} <small>{l.length}</small></h2>{l.map((o) => <button key={o.id} className="orderrow" onClick={() => open(o.id)}><Img id={o.card} name={o.name} /><span><b>{o.qty} × {o.name}</b><small>{o.mine === 'buyer' ? 'Compras a' : 'Vendes a'} {o.other ?? 'cuenta eliminada'} · nº {o.id}</small><small>{ORDER_STATE[o.status]}{o.myTurn ? ' · te toca responder' : ''}</small></span><strong>{euro(o.total)}</strong></button>)}</section> : null; };
  return <><div className="chips">{([['all', 'Todo'], ['buyer', 'Compras'], ['seller', 'Ventas']] as const).map(([k, l]) => <button key={k} className={who === k ? 'on' : ''} onClick={() => setWho(k)}>{l}</button>)}</div>
    {!shown.length && <p>No hay operaciones todavía.</p>}
    {part('Te toca responder', (o) => o.myTurn)}{part('Esperando respuesta', (o) => o.status === 'pending' && !o.myTurn)}{part('Acordadas', (o) => o.status === 'agreed')}{part('Historial', (o) => !['pending', 'agreed'].includes(o.status))}</>;
}

export function OrderView({ id, chat, seller }: { id: number; chat: (room: string) => void; seller: (name: string) => void }) {
  const [d, setD] = useState<{ order: Order; steps: { ts: number; action: string; price: number; qty: number; text: string; mine: boolean }[] }>(), [msg, setMsg] = useState(''), [mode, setMode] = useState<'' | 'counter' | 'cancel'>(''), [price, setPrice] = useState(''), [qty, setQty] = useState(1), [text, setText] = useState(''), [busy, setBusy] = useState(false);
  const load = async () => { const r = await get<any>('orders/' + id); if (!r.ok) return setMsg(r.error); setD(r.ok); setPrice(fmt(r.ok.order.price)); setQty(r.ok.order.qty); };
  useEffect(() => { load(); const f = () => !document.hidden && load(); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [id]);
  if (!d) return <p className="mute">{msg || 'Cargando…'}</p>;
  const o = d.order, me = o.mine === 'buyer', done = me ? o.buyerDone : o.sellerDone, theirs = me ? o.sellerDone : o.buyerDone;
  const act = async (b: object, ok: string) => { setBusy(true); const r = await post('orders/' + id, { rev: o.rev, text, ...b }); setBusy(false); setMsg(r.ok ? ok : r.error); if (r.ok) { setMode(''); setText(''); } load(); };
  return <><section className="panel orderhead"><Img id={o.card} name={o.name} /><div><small>Operación nº {o.id} · {me ? 'compras a' : 'vendes a'} </small><button className="link" disabled={!o.other} onClick={() => o.other && seller(o.other)}>{o.other ?? 'cuenta eliminada'}</button><h3>{o.name}</h3><Specs p={o} edition={o.edition} condition={o.condition} /></div></section>
    <section className="panel"><span className={'tag o-' + o.status}>{ORDER_STATE[o.status]}</span><p className="bigtotal">{o.qty} × {euro(o.price)} = <b>{euro(o.total)}</b></p>
      {o.status === 'pending' && <p>{o.myTurn ? 'Te toca responder.' : 'Esperando la respuesta de la otra persona.'} Caduca el {when(o.expires)}.</p>}
      {o.status === 'agreed' && <p>Las unidades están reservadas{o.sellerDone || o.buyerDone ? '' : ` hasta el ${when(o.expires)}`}. Acordad el pago y la entrega por el chat: la app no cobra ni envía. {done ? 'Ya has confirmado. ' : ''}{theirs ? 'La otra persona ya ha confirmado.' : ''}</p>}
      {msg && <p role="status" className="notice">{msg}</p>}
      {o.status === 'pending' && o.myTurn && !mode && <div className="duo"><button className="gold" disabled={busy} onClick={() => confirm(`¿Aceptar ${o.qty} × ${euro(o.price)} = ${euro(o.total)}?`) && act({ action: 'accept' }, 'Aceptada: las unidades quedan reservadas.')}>Aceptar</button><button onClick={() => setMode('counter')}>Contraoferta</button><button className="danger" disabled={busy} onClick={() => act({ action: 'reject' }, 'Rechazada.')}>Rechazar</button></div>}
      {mode === 'counter' && <div className="sellbox"><Money label="Tu precio por unidad" value={price} onChange={setPrice} /><div className="line2"><span>Cantidad</span><Stepper label="cantidad" value={qty} max={999} onChange={setQty} /></div><label>Mensaje<textarea maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></label><div className="duo"><button onClick={() => setMode('')}>Volver</button><button className="gold" disabled={busy || !(cents(price) > 0)} onClick={() => act({ action: 'counter', price: cents(price), qty }, 'Contraoferta enviada.')}>Enviar {cents(price) > 0 ? euro(cents(price) * qty) : ''}</button></div></div>}
      {o.status === 'agreed' && !done && <button className="gold big" disabled={busy} onClick={() => confirm(me ? '¿Ya tienes las cartas y está todo bien?' : '¿Ya has entregado las cartas y cobrado?') && act({ action: 'done' }, 'Confirmado.')}>{me ? 'He recibido las cartas' : 'He entregado las cartas'}</button>}
      {((o.status === 'pending' && !o.myTurn) || (o.status === 'agreed' && !o.sellerDone && !o.buyerDone)) && mode !== 'cancel' && <button className="danger wide" onClick={() => (o.status === 'pending' ? confirm('¿Retirar tu propuesta?') && act({ action: 'cancel' }, 'Retirada.') : setMode('cancel'))}>{o.status === 'pending' ? 'Retirar' : 'Cancelar operación'}</button>}
      {mode === 'cancel' && <div className="sellbox"><label>Motivo de la cancelación<textarea maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></label><div className="duo"><button onClick={() => setMode('')}>Volver</button><button className="danger" disabled={busy || !text.trim()} onClick={() => act({ action: 'cancel' }, 'Operación cancelada.')}>Cancelar operación</button></div></div>}
      {o.chat && <button className="wide" onClick={() => chat(o.chat!)}>💬 Abrir conversación</button>}</section>
    <h2>Historial</h2>{d.steps.map((s, k) => <p className="event" key={k}><small>{when(s.ts)} · {s.action === 'admin' ? 'administración' : s.mine ? 'tú' : o.other ?? 'la otra persona'}</small><br /><b>{STEP[s.action]}</b>{['buy', 'offer', 'counter'].includes(s.action) ? ` · ${s.qty} × ${euro(s.price)}` : ''}{s.text && <><br />«{s.text}»</>}</p>)}</>;
}
