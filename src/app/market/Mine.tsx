import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Card, Deck, Owned } from '../../core/types';
import { displayName, fold } from '../../core/cards';
import { get as local, put, type Item as Buy } from '../db';
import { Img } from '../Extra';
import { CONDITION, EDITION, cents, euro, fmt, get, post, type Item, type Print, type Trader } from './api';
import { CardSearch, Condition, Money, PrintList, Setup, Specs, Stepper } from './parts';

const OLD: Record<string, number> = { MT: 4, NM: 4, EX: 3, GD: 3, LP: 2, PL: 2, PO: 1, Perfecto: 4, Bien: 3, Regular: 2, Mal: 1 };
type Mirror = Owned & { m?: 1 };
/** La copia del dispositivo sirve para «cartas que tengo» y «faltan para el mazo», también sin conexión. */
async function mirror(items: Item[]) {
  const now = (await local<Mirror[]>('coleccion')) ?? [], kept = new Set(((await local<Mirror[]>('coleccion_antigua')) ?? []).map((x) => x.key)), old = now.filter((x) => !x.m && !kept.has(x.key));
  await put('coleccion', [...old, ...items.map((i) => ({ m: 1, key: 'm' + i.id, id: i.card, code: i.code, rarity: i.rarity, lang: i.lang, condition: CONDITION[i.condition], qty: i.qty, wanted: 0 }))]);
  return old;
}

export function Sell({ item, trader, reload, done, shop }: { shop?: boolean; item: Item; trader: Trader; reload: () => void; done: () => void }) {
  const l = item.listing, free = item.qty - item.used + (l?.qty ?? 0);
  const [price, setPrice] = useState(l ? fmt(l.price) : ''), [qty, setQty] = useState(l?.qty || 1), [cond, setCond] = useState(l?.condition ?? item.condition), [comment, setComment] = useState(l?.comment ?? ''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  if (!trader.username || !trader.accepted || trader.banned) return <Setup trader={trader} reload={reload} />;
  const save = async () => { const c = cents(price); if (!(c > 0)) return setMsg('Escribe un precio, por ejemplo 3,50.'); setBusy(true);
    const r = await post(l ? 'listings/' + l.id : shop ? 'shop/publish' : 'listings', { item: item.id, price: c, qty, condition: cond, comment }); setBusy(false); if (r.ok) done(); else setMsg(r.error); };
  return <div className="sellbox"><Money label="Precio por unidad" value={price} onChange={setPrice} />
    <div className="line2"><span>Cantidad a la venta<small>Tienes {item.qty}; libres {free}</small></span><Stepper label="cantidad a la venta" value={qty} max={Math.max(1, free)} onChange={setQty} /></div>
    {item.card > 0 && <><span className="lbl">Estado</span><Condition value={cond} onChange={setCond} /></>}
    <label>Comentario (opcional)<textarea maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
    {msg && <p role="alert" className="warn">{msg}</p>}<button className="gold big" disabled={busy || free < 1} onClick={save}>{l ? 'Guardar anuncio' : 'Publicar anuncio'}</button></div>;
}

export function AddCard({ card, done, close, shop }: { shop?: boolean; card: Card; done: (m: string) => void; close: () => void }) {
  const [p, setP] = useState<Print>(), [edition, setEdition] = useState(''), [cond, setCond] = useState(4), [qty, setQty] = useState(1), [cost, setCost] = useState(''), [notes, setNotes] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => { const c = cost.trim() ? cents(cost) : null; if (Number.isNaN(c)) return setMsg('El precio de compra no es válido.'); setBusy(true);
    const r = await post(shop ? 'shop/stock' : 'collection', { add: [{ print: p!.id, edition, condition: cond, qty, cost: c, notes }] }); setBusy(false); if (r.ok) done(`Añadida: ${qty} × ${displayName(card)}.`); else setMsg(r.error); };
  return <section className="panel"><div className="sheethead"><button className="backbtn" aria-label="Cancelar" onClick={close}>‹</button><h3>{displayName(card)}</h3></div>
    {!p ? <><p className="mute">Elige la versión exacta que tienes.</p><PrintList card={card.id} onPick={setP} /></> : <>
      <div className="line2"><Specs p={{ ...p, name: '', nameEn: '' }} /><button onClick={() => setP(undefined)}>Cambiar</button></div>
      <div className="line2"><span>Cantidad</span><Stepper label="cantidad" value={qty} max={shop ? 9999 : 999} onChange={setQty} /></div>
      <span className="lbl">Estado</span><Condition value={cond} onChange={setCond} />
      <label>Edición<select value={edition} onChange={(e) => setEdition(e.target.value)}>{Object.entries(EDITION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <details><summary>Precio de compra y notas privadas</summary><Money label="Lo que te costó cada una (opcional)" value={cost} onChange={setCost} /><label>Notas (solo las ves tú)<textarea maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} /></label></details>
      {msg && <p role="alert" className="warn">{msg}</p>}<button className="gold big" disabled={busy} onClick={save}>{shop ? 'Añadir al inventario' : 'Añadir a mi colección'}</button></>}</section>;
}

/** Botón para apuntar una carta desde su propia ficha, sin ir a la colección. */
export function AddToCollection({ card }: { card: Card }) {
  const [open, setOpen] = useState(false), [msg, setMsg] = useState(''), [have, setHave] = useState(0), box = useRef<HTMLDivElement>(null);
  const count = async () => setHave(((await local<Mirror[]>('coleccion')) ?? []).filter((x) => x.id === card.id).reduce((s, x) => s + x.qty, 0));
  useEffect(() => { count().catch(() => {}); }, [card.id]);
  useEffect(() => { if (open) box.current?.scrollIntoView({ block: 'start' }); }, [open]);
  const done = async (m: string) => { setOpen(false); setMsg(m); const r = await get<{ items: Item[] }>('collection'); if (r.ok) await mirror(r.ok.items); await count(); dispatchEvent(new Event('duel-coleccion')); };
  return <div ref={box} className="tocol">{open ? <AddCard card={card} close={() => setOpen(false)} done={done} /> : <button className="gold big" onClick={() => { setMsg(''); setOpen(true); }}>+ Añadir a mi colección</button>}
    {msg && <p role="status" className="notice ok">{msg}</p>}{!open && have > 0 && <p className="mute">Tienes {have} en tu colección.</p>}</div>;
}

export function Row({ i, trader, reload, say, shop }: { shop?: boolean; i: Item; trader: Trader; reload: () => void; say: (m: string) => void }) {
  const [open, setOpen] = useState<'' | 'sell' | 'edit'>(''), [cond, setCond] = useState(i.condition), [edition, setEdition] = useState(i.edition), [cost, setCost] = useState(fmt(i.cost)), [notes, setNotes] = useState(i.notes), l = i.listing;
  const edit = async (b: object, m?: string) => { const r = await post((shop ? 'shop/stock/' : 'collection/') + i.id, b); say(r.ok ? m ?? '' : r.error); reload(); };
  const ad = async (action: string) => { const r = await post('listings/' + l!.id, { action }); say(r.ok ? '' : r.error); reload(); };
  return <div className="version"><div className="line2"><Specs p={i} edition={i.edition} condition={i.card ? i.condition : undefined} />{shop && i.qty > 0 ? <Stepper label="unidades" value={i.qty} max={9999} onChange={(n) => edit({ qty: n })} /> : <div className="stepper"><button aria-label="Una menos" disabled={i.qty <= 1} onClick={() => edit({ qty: i.qty - 1 })}>−</button><output aria-label="Copias">{i.qty}</output><button aria-label="Una más" disabled={i.qty >= 999} onClick={() => edit({ qty: i.qty + 1 })}>+</button></div>}</div>
    {l && <p className="adline"><b>{l.status === 'blocked' ? 'Retirado por la administración' : l.status === 'paused' ? 'En pausa' : l.qty ? 'A la venta' : 'Todo reservado'}</b> · {l.qty} a {euro(l.price)}{l.held ? ` · ${l.held} reservada(s)` : ''} · {i.qty - i.used} {shop ? 'sin publicar' : 'para ti'}</p>}
    {!l && !!i.used && <p className="adline">{i.used} reservada(s) en una operación</p>}
    <div className="row wrap">{(!l || l.status !== 'blocked') && <button className={l ? '' : 'gold'} aria-expanded={open === 'sell'} onClick={() => setOpen(open === 'sell' ? '' : 'sell')}>{l ? 'Cambiar anuncio' : 'Poner a la venta'}</button>}
      {l && l.status === 'active' && <button onClick={() => ad('pause')}>Pausar</button>}{l && l.status === 'paused' && <button onClick={() => ad('resume')}>Reanudar</button>}{l && l.status !== 'blocked' && <button className="danger" onClick={() => confirm(shop ? '¿Retirar este anuncio? Sigue en tu inventario.' : '¿Quitar este anuncio? La carta sigue en tu colección.') && ad('remove')}>Quitar anuncio</button>}
      <button onClick={() => setOpen(open === 'edit' ? '' : 'edit')}>Editar</button></div>
    {open === 'sell' && <Sell shop={shop} item={i} trader={trader} reload={reload} done={() => { setOpen(''); say(l ? 'Anuncio guardado.' : 'Anuncio publicado.'); reload(); }} />}
    {open === 'edit' && <div className="sellbox">{i.card > 0 && <><span className="lbl">Estado</span><Condition value={cond} onChange={setCond} /><label>Edición<select value={edition} onChange={(e) => setEdition(e.target.value)}>{Object.entries(EDITION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></>}
      <Money label="Lo que te costó cada una" value={cost} onChange={setCost} /><label>Notas privadas<textarea maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      <div className="row wrap"><button className="gold" onClick={() => { const c = cost.trim() ? cents(cost) : null; if (Number.isNaN(c)) return say('El precio no es válido.'); edit({ condition: cond, edition, cost: c, notes }, 'Guardado.'); setOpen(''); }}>Guardar</button><button className="danger" onClick={() => confirm(shop ? '¿Retirar todas las unidades del inventario?' : '¿Quitar esta versión de tu colección?') && edit({ remove: true }, shop ? 'Retirada del inventario.' : 'Quitada de tu colección.')}>{shop ? 'Retirar del inventario' : 'Quitar de mi colección'}</button></div></div>}</div>;
}

export function Mine({ cards, byId, deck, onBuy, trader, reloadTrader }: { cards: Card[]; byId: Map<number, Card>; deck: Deck; onBuy: (l: Omit<Buy, 'key' | 'done'>[]) => void; trader: Trader; reloadTrader: () => void }) {
  const [items, setItems] = useState<Item[]>(), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [adding, setAdding] = useState<Card>(), [old, setOld] = useState<Mirror[]>([]), [offline, setOffline] = useState<Mirror[]>([]), [busy, setBusy] = useState(''), [q, setQ] = useState(''), [only, setOnly] = useState<'all' | 'sale'>('all'), [n, setN] = useState(30);
  const load = async () => { const r = await get<{ items: Item[] }>('collection'); if (!r.ok) { setErr(r.error); setOffline((await local<Mirror[]>('coleccion')) ?? []); return; } setErr(''); setItems(r.ok.items); setOld(await mirror(r.ok.items)); };
  useEffect(() => { load(); const f = () => { load(); }; addEventListener('online', f); addEventListener('duel-coleccion', f); return () => { removeEventListener('online', f); removeEventListener('duel-coleccion', f); }; }, []);
  const again = () => { load(); reloadTrader(); };
  /** Pasa fichas antiguas o de un CSV a la colección nueva, buscando su impresión exacta. */
  const bring = async (list: Mirror[], keep: boolean) => {
    const good = list.filter((x) => x.qty > 0), lost: Mirror[] = [], add: { body: object; from: Mirror }[] = [], ids = [...new Set(good.map((x) => x.id))];
    for (let k = 0; k < ids.length; k++) { setBusy(`Buscando versiones: ${k + 1} de ${ids.length}`); const r = await get<{ prints: Print[] }>('prints/' + ids[k]);
      if (!r.ok && r.error.includes('conexión')) { setBusy(''); return setMsg('Se ha cortado la conexión. No se ha cambiado nada.'); }
      for (const x of good.filter((y) => y.id === ids[k])) { const p = r.ok?.prints.find((y) => y.code === x.code && y.rarity === x.rarity && y.lang === x.lang); if (p) add.push({ from: x, body: { print: p.id, edition: '', condition: OLD[x.condition] ?? 3, qty: Math.min(999, Math.trunc(x.qty)) } }); else lost.push(x); } }
    // Cada ficha pasada se archiva al momento: si se corta a medias, al repetir no se duplica nada.
    const archive = async (l: Mirror[]) => { if (!keep || !l.length) return; const ks = new Set(l.map((x) => x.key)); await put('coleccion_antigua', [...((await local<Mirror[]>('coleccion_antigua')) ?? []), ...l]); await put('coleccion', ((await local<Mirror[]>('coleccion')) ?? []).filter((x) => x.m || !ks.has(x.key))); };
    for (let k = 0; k < add.length; k += 15) { setBusy(`Guardando: ${k} de ${add.length}`); const part = add.slice(k, k + 15), r = await post('collection', { add: part.map((x) => x.body) }); if (!r.ok) { setBusy(''); load(); return setMsg(`Se han pasado ${k} de ${add.length} fichas y luego ha fallado: ${r.error}`); } await archive(part.map((x) => x.from)); }
    await archive(list.filter((x) => lost.includes(x) || !(x.qty > 0)));
    setBusy(''); setMsg(`${add.length} ficha(s) añadidas.${lost.length ? ` Sin versión exacta en el catálogo: ${lost.map((x) => displayName(byId.get(x.id)!) || x.id).slice(0, 8).join(', ')}.` : ''}`); load();
  };
  const csv = async (f: File) => { const list: Mirror[] = []; for (const l of (await f.text()).replace(/^\ufeff/, '').split(/\r?\n/).slice(1).filter(Boolean)) { const [id, code, rar, lang, condition, qty] = l.split(';'); if (byId.has(+id) && +qty > 0) list.push({ key: l, id: +id, code, rarity: rar, lang, condition, qty: +qty, wanted: 0 }); } if (!list.length) return setMsg('Ese archivo no tiene fichas válidas.'); bring(list, false); };
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + ['id;codigo;rareza;idioma;estado;cantidad;nombre', ...items!.map((i) => [i.card, i.code, i.rarity, i.lang, CONDITION[i.condition], i.qty, i.name].join(';'))].join('\n')])); a.download = 'coleccion.csv'; a.click(); };
  const have = (id: number) => (items ? items.filter((i) => i.card === id) : offline.filter((i) => i.id === id)).reduce((s, x) => s + x.qty, 0);
  const need = new Map<number, number>(); for (const id of [...deck.main, ...deck.extra, ...deck.side]) need.set(id, (need.get(id) ?? 0) + 1);
  const missing = [...need].map(([id, k]) => ({ id, qty: k - have(id) })).filter((x) => x.qty > 0);
  const groups = useMemo(() => { const t = fold(q.trim()), m = new Map<number, Item[]>(); for (const i of items ?? []) if ((only === 'all' || i.listing) && (!t || fold([i.name, i.nameEn, i.code, i.setName, ...(byId.get(i.card)?.archetypes ?? [])].join(' ')).includes(t))) m.set(i.card, [...(m.get(i.card) ?? []), i]); return [...m]; }, [items, q, only]);
  const total = (items ?? []).reduce((s, i) => s + i.qty, 0);
  return <>
    {!!old.length && <section className="panel"><h3>Tu colección anterior</h3><p>Hay {old.length} ficha(s) del sistema antiguo. Al pasarlas, MT y NM serán «Perfecto»; EX y GD, «Bien»; LP y PL, «Regular»; PO, «Mal». Se guarda una copia de las originales.</p><button className="gold" disabled={!!busy} onClick={() => bring(old, true)}>{busy || 'Pasarlas ahora'}</button></section>}
    {msg && <button className="notice" onClick={() => setMsg('')}>{msg} ✕</button>}{busy && !old.length && <p className="notice">{busy}</p>}
    {adding ? <AddCard key={adding.id} card={adding} close={() => setAdding(undefined)} done={(m) => { setAdding(undefined); setMsg(m); load(); }} /> : <section className="panel"><h3>Añadir una carta</h3><CardSearch cards={cards} onPick={setAdding} /></section>}
    {err && <p className="notice">{err} {offline.length ? `Según la copia de este dispositivo tienes ${offline.reduce((s, x) => s + x.qty, 0)} cartas.` : ''}</p>}
    {items && <><h2>Mi colección <small>{total}</small></h2><p className="mute">Privada: nadie más la ve. Solo es público lo que pongas a la venta.</p>
      {items.length > 0 && <div className="row"><input type="search" aria-label="Buscar en mi colección" placeholder="Buscar en mi colección" value={q} onChange={(e) => setQ(e.target.value)} /><button className={only === 'sale' ? 'on' : ''} aria-pressed={only === 'sale'} onClick={() => setOnly(only === 'sale' ? 'all' : 'sale')}>A la venta</button></div>}
      {!items.length && <p>Todavía no has añadido cartas.</p>}
      {groups.slice(0, n).map(([id, list]) => <article className="owned" key={id}><Img id={id} name={list[0].name} /><div><h3>{list[0].name}</h3>{list.map((i) => <Row key={i.id + '-' + i.listing?.id + i.condition + i.edition} i={i} trader={trader} reload={again} say={setMsg} />)}</div></article>)}
      {groups.length > n && <button className="wide" onClick={() => setN(n + 30)}>Ver más</button>}
      <details className="panel"><summary>Faltan para «{deck.name}»: {missing.reduce((s, x) => s + x.qty, 0)}</summary>{missing.map((m) => <p key={m.id}>{m.qty}× {byId.has(m.id) ? displayName(byId.get(m.id)!) : m.id}</p>)}{!!missing.length && <button className="gold" onClick={() => onBuy(missing.map((m) => ({ ...m, lang: 'es', edition: 'Cualquier edición' })))}>Pasar a la lista de compra</button>}</details>
      <div className="row wrap"><button disabled={!items.length} onClick={save}>Exportar</button><label className="btn">Importar<input type="file" hidden accept=".csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) csv(f); }} /></label></div></>}
  </>;
}
