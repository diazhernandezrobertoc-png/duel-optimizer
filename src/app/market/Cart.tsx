// Carrito: artículos de varios vendedores. Se envía un pedido por vendedor y el servidor lo crea entero o no lo crea.
import React, { useEffect, useState } from 'react';
import { ORDER_STATE, euro, get, post, rarity, type Offer, type Order, type Trader } from './api';
import { Pic, ShopMark, Setup, Specs, Stepper } from './parts';
import { useLive } from '../live';
import type { View } from './Market';
interface Line extends Offer { want: number; seen: number; gone: boolean }

export function AddToCart({ o, qty = 1, reload }: { o: Offer; qty?: number; reload: () => void }) {
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  return <><button className="gold" disabled={busy} onClick={async () => { setBusy(true); const r = await post<{ qty: number }>('cart', { listing: o.id, qty, add: true }); setBusy(false); setMsg(r.ok ? `En el carrito: ${r.ok.qty}.` : r.error); if (r.ok) reload(); }}>Añadir al carrito</button>{msg && <small role="status" className="cartmsg">{msg}</small>}</>;
}

export function Cart({ trader, reload, go }: { trader: Trader; reload: () => void; go: (v: View) => void }) {
  const [list, setList] = useState<Line[]>(), [err, setErr] = useState(''), [notes, setNotes] = useState<Record<string, string>>({}), [busy, setBusy] = useState('');
  const load = async () => { const r = await get<{ items: Line[] }>('cart'); if (r.ok) setList(r.ok.items); else setErr(r.error); };
  useEffect(() => { load(); }, []); useLive(['market'], load);
  const set = async (l: Line, qty: number) => { setBusy('x'); const r = await post('cart', { listing: l.id, qty }); setErr(r.ok ? '' : r.error); await load(); reload(); setBusy(''); };
  if (!list) return <p className={err ? 'notice' : 'mute'}>{err || 'Cargando…'}</p>;
  const gone = list.filter((l) => l.gone), sellers = new Map<string, Line[]>(); for (const l of list) if (!l.gone) sellers.set(l.username, [...(sellers.get(l.username) ?? []), l]);
  const sum = (x: Line[]) => x.reduce((n, l) => n + l.want * l.price, 0), units = list.filter((l) => !l.gone).reduce((n, l) => n + l.want, 0);
  const send = async (name: string, lines: Line[]) => {
    const part = lines.slice(0, 30); if (!confirm(`¿Enviar el pedido a ${name}? Son ${part.length} artículo(s) por ${euro(sum(part))}. Aquí no se paga nada.`)) return;
    setBusy(name); setErr(''); const r = await post<{ ids: number[] }>('orders', { lines: part.map((l) => ({ listing: l.id, qty: l.want, seen: l.price })), message: notes[name] ?? '' }); setBusy('');
    if (!r.ok) { setErr(r.error); return load(); } reload(); go(r.ok.ids.length > 1 ? { v: 'pack', ids: r.ok.ids } : { v: 'order', id: r.ok.ids[0] });
  };
  return <><h2>Carrito {units > 0 && <small>{units}</small>}</h2>{err && <p role="alert" className="notice">{err}</p>}
    {!list.length && <section className="panel empty"><h3>Tu carrito está vacío</h3><p>Añade cartas y productos de uno o varios vendedores.</p><button className="gold" onClick={() => go({ v: 'search', f: {} })}>Ver anuncios</button></section>}
    {!!list.length && (!trader.username || !trader.accepted || trader.banned) && <Setup trader={trader} reload={reload} />}
    {[...sellers].map(([name, lines]) => { const moved = lines.some((l) => l.seen !== l.price), short = lines.some((l) => l.want > l.qty); return <section className="panel cart" key={name}><div className="line2"><button className="link" onClick={() => go(lines[0].shop ? { v: 'shop', name } : { v: 'seller', name })}>{lines[0].shopName ?? name}</button><ShopMark o={lines[0]} /></div>
      {lines.map((l) => <article key={l.id}><button className="picbtn" aria-label={'Ver ' + l.name} onClick={() => go(l.card ? { v: 'card', card: l.card, print: l.print } : { v: 'ad', id: l.id })}><Pic o={l} /></button><div><b>{l.name}</b><Specs p={l} edition={l.edition} condition={l.card ? l.condition : undefined} />
        {l.seen !== l.price && <p className="warn">El precio ha cambiado: antes {euro(l.seen)}, ahora {euro(l.price)}. <button onClick={() => set(l, Math.min(l.want, l.qty))}>Vale</button></p>}{l.want > l.qty && <p className="warn">{l.qty ? `Solo quedan ${l.qty}.` : 'Ahora no quedan unidades.'}{l.qty > 0 && <> <button onClick={() => set(l, l.qty)}>Poner {l.qty}</button></>}</p>}
        <div className="line2"><Stepper label={'copias de ' + l.name} value={l.want} max={l.qty} onChange={(n) => set(l, n)} /><strong>{euro(l.price * l.want)}</strong><button className="danger" aria-label={'Quitar ' + l.name} disabled={!!busy} onClick={() => set(l, 0)}>Quitar</button></div></div></article>)}
      {lines.length > 30 && <p className="mute">Cada pedido lleva hasta 30 artículos. El resto se queda para el siguiente.</p>}
      <label>Mensaje para {lines[0].shopName ?? name} (opcional)<textarea maxLength={300} value={notes[name] ?? ''} onChange={(e) => setNotes({ ...notes, [name]: e.target.value })} /></label>
      <button className="gold big" disabled={!!busy || moved || short || !trader.accepted || !trader.username || !!trader.banned} onClick={() => send(name, lines)}>{busy === name ? 'Enviando…' : `Enviar pedido · ${euro(sum(lines.slice(0, 30)))}`}</button></section>; })}
    {!!gone.length && <section className="panel cart"><h3>Ya no están disponibles</h3>{gone.map((l) => <div className="line2" key={l.id}><span>{l.name}</span><button onClick={() => set(l, 0)}>Quitar</button></div>)}</section>}
    {sellers.size > 1 && <p className="bigtotal">Total de {sellers.size} pedidos: <b>{euro(sum(list.filter((l) => !l.gone)))}</b></p>}
    {!!list.length && <p className="mute">El carrito no reserva las cartas: se reservan cuando el vendedor acepta el pedido. La app no cobra ni envía; el pago y la entrega se acuerdan con cada vendedor.</p>}</>;
}

/** Pedido de varios artículos: se responde entero, o cada artículo por separado. */
export function Pack({ ids, go, chat }: { ids: number[]; go: (v: View) => void; chat: (room: string) => void }) {
  const [list, setList] = useState<Order[]>(), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const load = async () => { const r = await get<{ orders: Order[] }>('orders?ids=' + ids.join(',')); if (r.ok) setList(r.ok.orders); else setMsg(r.error); };
  useEffect(() => { load(); const f = () => !document.hidden && load(); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []); useLive(['note'], load);
  if (!list) return <p className="mute">{msg || 'Cargando…'}</p>; if (!list.length) return <p>Ese pedido ya no existe.</p>;
  const buyer = list[0].mine === 'buyer', turn = list.filter((o) => o.myTurn), agreed = list.filter((o) => o.status === 'agreed'), open = agreed.filter((o) => !(buyer ? o.buyerDone : o.sellerDone)), free = agreed.filter((o) => !o.buyerDone && !o.sellerDone), mineOut = list.filter((o) => o.status === 'pending' && !o.myTurn), sum = (l: Order[]) => l.reduce((n, o) => n + o.total, 0), live = list.filter((o) => ['pending', 'agreed', 'completed'].includes(o.status));
  const act = async (l: Order[], action: string, ok: string, text = '') => { setBusy(true); const r = await post('orders/act', { lines: l.map((o) => ({ id: o.id, rev: o.rev })), action, text }); setBusy(false); setMsg(r.ok ? ok : r.error); load(); };
  return <><section className="panel"><small>Pedido de {list.length} artículos · {buyer ? 'compras a' : 'vendes a'} </small><b>{list[0].shopName ?? list[0].other ?? 'cuenta eliminada'}</b>{list[0].shopName && !buyer && <small> · {list[0].other}</small>}<p className="bigtotal">Total <b>{euro(sum(live))}</b></p>{msg && <p role="status" className="notice">{msg}</p>}
      {!!turn.length && <><p>Te toca responder a {turn.length} artículo(s).</p><div className="duo"><button className="gold" disabled={busy} onClick={() => confirm(`¿Aceptar ${turn.length} artículo(s) por ${euro(sum(turn))}? Quedarán reservados.`) && act(turn, 'accept', 'Aceptado: las unidades quedan reservadas.')}>Aceptar todo</button><button className="danger" disabled={busy} onClick={() => confirm('¿Rechazar el pedido?') && act(turn, 'reject', 'Rechazado.')}>Rechazar todo</button></div><p className="mute">Para cambiar un precio o una cantidad, abre ese artículo.</p></>}
      {!!mineOut.length && <><p>Esperando la respuesta de la otra persona.</p><button className="danger wide" disabled={busy} onClick={() => confirm('¿Retirar lo que está sin responder?') && act(mineOut, 'cancel', 'Retirado.')}>Retirar</button></>}
      {!!agreed.length && <p>Reservado. Acordad el pago y la entrega por el chat: la app no cobra ni envía.{open.length < agreed.length ? ' Ya has confirmado tu parte.' : ''}</p>}
      {!!open.length && <button className="gold big" disabled={busy} onClick={() => confirm(buyer ? '¿Lo has recibido todo y está bien?' : '¿Lo has entregado todo y cobrado?') && act(open, 'done', 'Confirmado.')}>{buyer ? 'He recibido todo' : 'He entregado todo'}</button>}
      {!!free.length && <button className="danger wide" disabled={busy} onClick={() => { const t = prompt('Motivo de la cancelación (lo verá la otra persona):'); if (t?.trim()) act(free, 'cancel', 'Cancelado.', t); }}>Cancelar pedido</button>}
      {list.find((o) => o.chat) && <button className="wide" onClick={() => chat(list.find((o) => o.chat)!.chat!)}>💬 Abrir conversación</button>}</section>
    {list.map((o) => <button key={o.id} className="orderrow" onClick={() => go({ v: 'order', id: o.id })}><Pic o={o} /><span><b>{o.qty} × {o.name}</b><small>{[o.code, o.rarity && rarity(o.rarity)].filter(Boolean).join(' · ') || o.category}</small><small>{ORDER_STATE[o.status]} · nº {o.id}</small></span><strong>{euro(o.total)}</strong></button>)}</>;
}
