// Mercado: escaparate, ficha de cada versión, mi colección, operaciones y vendedores.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Card, Deck } from '../../core/types';
import { displayName } from '../../core/cards';
import { relations, GROUPS, type Group } from '../../core/relations';
import { suggestRoles } from '../../core/analyze';
import type { Item as Buy } from '../db';
import { Img } from '../Extra';
import { Avatar } from '../community/ui';
import { day } from '../session';
import { ART, CONDITION, EDITION, LANG, art, cents, euro, get, post, rarity, type Offer, type Trader } from './api';
import { Marks, Money, OfferTile, Pic, Setup, ShopMark, Specs, Stepper, references } from './parts';
import { Mine, AddToCollection } from './Mine';
import { Orders, OrderView } from './Orders';
import { useLive } from '../live';
import { AddToCart, Cart, Pack } from './Cart';
import { Founder, Join, Panel, Showcase } from './Shop';

export type View = { v: 'home' } | { v: 'search'; f: Filters } | { v: 'card'; card: number; print?: string } | { v: 'seller'; name: string } | { v: 'mine' } | { v: 'orders' } | { v: 'order'; id: number } | { v: 'cart' } | { v: 'pack'; ids: number[] } | { v: 'ad'; id: number } | { v: 'shop'; name: string } | { v: 'join' } | { v: 'panel' };
type Filters = Partial<Record<'q' | 'archetype' | 'code' | 'set' | 'rarity' | 'art' | 'lang' | 'edition' | 'condition' | 'min' | 'max' | 'qty' | 'seller' | 'sort' | 'kind' | 'shop' | 'category', string>>;
interface Props { start?: View; cards: Card[]; byId: Map<number, Card>; deck: Deck; onBuy: (l: Omit<Buy, 'key' | 'done'>[]) => void; explore: (c: Card) => void; chat: (room: string) => void; back: React.MutableRefObject<(() => boolean) | undefined> }
const Grid = ({ list, go }: { list: Offer[]; go: (v: View) => void }) => <div className="offers">{list.map((o) => <OfferTile key={o.id} o={o} open={() => go(o.card ? { v: 'card', card: o.card, print: o.print } : { v: 'ad', id: o.id })} />)}</div>;

export function useTrader() { const [t, set] = useState<Trader>({ username: null, banned: null, accepted: false, waiting: 0, cart: 0, store: null }); const reload = () => get<Trader>('me').then((r) => r.ok && set(r.ok)); useEffect(() => { reload(); }, []); return [t, reload] as const; }

export function Market({ start, cards, byId, deck, onBuy, explore, chat, back }: Props) {
  const [stack, setStack] = useState<View[]>([start ?? { v: 'home' }]), [trader, reload] = useTrader(), v = stack.at(-1)!;
  const go = (n: View) => { setStack((s) => [...s, n].slice(-30)); scrollTo(0, 0); }, tab = (n: View) => { setStack([{ v: 'home' }, ...(n.v === 'home' ? [] : [n])]); scrollTo(0, 0); };
  // La flecha de arriba retrocede primero dentro del Mercado.
  back.current = () => { if (stack.length < 2) return false; setStack(stack.slice(0, -1)); scrollTo(0, 0); return true; };
  useEffect(() => () => { back.current = undefined; }, []); useEffect(() => { reload(); }, [v]); useLive(['note'], reload);
  return <div className="market"><div className={'mtabs' + (trader.store === 'verified' ? ' five' : '')}>{([['home', 'Comprar'], ['cart', 'Carrito'], ['mine', 'Mi colección'], ['orders', 'Operaciones'], ...(trader.store === 'verified' ? [['panel', 'Tienda']] : [])] as ['home' | 'cart' | 'mine' | 'orders' | 'panel', string][]).map(([k, l]) => <button key={k} className={(v.v === k || (k === 'orders' && ['order', 'pack'].includes(v.v)) || (k === 'home' && ['search', 'card', 'seller', 'ad', 'shop', 'join'].includes(v.v))) ? 'on' : ''} onClick={() => tab({ v: k })}>{l}{k === 'orders' && trader.waiting > 0 && <em>{trader.waiting}</em>}{k === 'cart' && trader.cart > 0 && <em>{trader.cart}</em>}</button>)}</div>
    {v.v === 'home' && <Front go={go} trader={trader} />}
    {v.v === 'search' && <Search key={JSON.stringify(v.f)} start={v.f} go={go} keep={(f) => setStack((s) => [...s.slice(0, -1), { v: 'search', f }])} />}
    {v.v === 'card' && <Product key={v.card + (v.print ?? '')} card={v.card} print={v.print} go={go} trader={trader} reload={reload} cards={cards} byId={byId} explore={explore} />}
    {v.v === 'seller' && <Seller key={v.name} name={v.name} go={go} />}
    {v.v === 'mine' && <Mine cards={cards} byId={byId} deck={deck} onBuy={onBuy} trader={trader} reloadTrader={reload} />}
    {v.v === 'orders' && <>{(!trader.username || !trader.accepted) && <Setup trader={trader} reload={reload} />}<Orders open={(id) => go({ v: 'order', id })} pack={(ids) => go({ v: 'pack', ids })} /></>}
    {v.v === 'cart' && <Cart trader={trader} reload={reload} go={go} />}{v.v === 'pack' && <Pack key={v.ids.join()} ids={v.ids} go={go} chat={chat} />}{v.v === 'ad' && <Ad key={v.id} id={v.id} go={go} trader={trader} reload={reload} />}
    {v.v === 'shop' && <Showcase key={v.name} name={v.name} go={go} />}{v.v === 'join' && <Join go={go} reload={reload} />}{v.v === 'panel' && <Panel cards={cards} trader={trader} reload={reload} go={go} />}
    {v.v === 'order' && <OrderView id={v.id} chat={chat} seller={(name) => go({ v: 'seller', name })} />}</div>;
}

const Bar = ({ value, onGo }: { value?: string; onGo: (q: string) => void }) => { const [q, setQ] = useState(value ?? ''); return <form className="mbar" role="search" onSubmit={(e) => { e.preventDefault(); onGo(q); }}><input type="search" aria-label="Buscar en el Mercado" placeholder="Carta, código o expansión" value={q} onChange={(e) => setQ(e.target.value)} /><button className="gold">Buscar</button></form>; };

function Front({ go, trader }: { go: (v: View) => void; trader: Trader }) {
  const [d, setD] = useState<{ featured: Offer[]; latest: Offer[]; popular: { card: number; name: string; n: number; price: number }[]; sellers: { username: string; avatar: number | null; n: number; marks: string | null }[]; products: Offer[]; shops: { username: string; name: string; logo: number | null; founder: number; city: string }[] }>(), [err, setErr] = useState('');
  const load = () => get<any>('home').then((r) => (r.ok ? setD(r.ok) : setErr(r.error))); useEffect(() => { load(); }, []); useLive(['market'], load);
  return <><section className="mhero"><small>Mercado</small><h2>Cartas entre duelistas</h2><Bar onGo={(q) => go({ v: 'search', f: q.trim() ? { q } : {} })} />
      <div className="chips">{([['Todo', {}], ['Más baratas', { sort: 'cheap' }], ['Starlight', { rarity: 'Starlight Rare' }], ['Quarter Century', { rarity: 'Quarter Century Secret Rare' }], ['Arte extendido', { art: 'Arte extendido' }], ['En español', { lang: 'es' }], ['De tiendas', { shop: '1' }], ['Producto sellado', { kind: 'product' }]] as [string, Filters][]).map(([l, f]) => <button key={l} onClick={() => go({ v: 'search', f })}>{l}</button>)}</div></section>
    {err && <p className="notice">{err}</p>}{!d && !err && <p className="mute">Cargando…</p>}
    {d && !d.latest.length && !d.products.length && <section className="panel empty"><h3>Todavía no hay anuncios</h3><p>Sé la primera persona en vender: añade tus cartas a «Mi colección» y pulsa «Poner a la venta».</p><button className="gold" onClick={() => go({ v: 'mine' })}>Ir a mi colección</button></section>}
    {d && <>{!!d.featured.length && <><h2>Destacados</h2><Grid list={d.featured} go={go} /></>}
      {!!d.latest.length && <><h2>Últimos anuncios</h2><Grid list={d.latest} go={go} /><button className="wide" onClick={() => go({ v: 'search', f: {} })}>Ver todos</button></>}
      {!!d.products.length && <><h2>Productos de tiendas</h2><Grid list={d.products} go={go} /></>}
      {!!d.shops.length && <><h2>Tiendas</h2><div className="sellers">{d.shops.map((s) => <button key={s.username} onClick={() => go({ v: 'shop', name: s.username })}>{s.logo ? <img className="shoplogo" src={`api/c/files/${s.logo}`} alt="" /> : <span className="shoplogo">{s.name.slice(0, 2).toUpperCase()}</span>}<b>{s.name}</b>{s.city && <small>{s.city}</small>}{s.founder ? <Founder /> : <span className="tag verified">✓ Verificada</span>}</button>)}</div></>}
      {d.popular.some((p) => p.n > 1) && <><h2>Con más ofertas</h2>{d.popular.map((p) => <button className="orderrow" key={p.card} onClick={() => go({ v: 'card', card: p.card })}><Img id={p.card} name={p.name} /><span><b>{p.name}</b><small>{p.n} anuncio(s)</small></span><strong>desde {euro(p.price)}</strong></button>)}</>}
      {!!d.sellers.length && <><h2>Vendedores</h2><div className="sellers">{d.sellers.map((s) => <button key={s.username} onClick={() => go({ v: 'seller', name: s.username })}><Avatar name={s.username} file={s.avatar} size={44} /><b>{s.username}</b><small>{s.n} anuncio(s)</small><Marks marks={s.marks} /></button>)}</div></>}</>}
    {trader.store !== 'verified' && <button className="selljoin" onClick={() => go({ v: 'join' })}><b>Vender como tienda</b><small>{trader.store === 'pending' ? 'Solicitud en revisión' : trader.store === 'info' ? 'Falta información en tu solicitud' : 'Alta gratuita para tiendas de Yu-Gi-Oh!'}</small></button>}<Setup2 trader={trader} /></>;
}
const Setup2 = ({ trader }: { trader: Trader }) => (trader.banned ? <p className="notice">No puedes operar en el Mercado. Motivo: {trader.banned}</p> : <p className="mute">La app pone en contacto a las personas. No cobra, no envía ni garantiza las cartas.</p>);

function Search({ start, go, keep }: { start: Filters; go: (v: View) => void; keep: (f: Filters) => void }) {
  const [list, setList] = useState<Offer[]>(), [more, setMore] = useState(false), [page, setPage] = useState(0), [err, setErr] = useState(''), [facets, setFacets] = useState<Record<'rarity' | 'lang' | 'set' | 'art', { v: string; n: number }[]>>(), [f, setF] = useState(start), [min, setMin] = useState(start.min ? String(+start.min / 100).replace('.', ',') : ''), [max, setMax] = useState(start.max ? String(+start.max / 100).replace('.', ',') : '');
  const load = async (k: number) => { const r = await get<{ items: Offer[]; more: boolean }>('listings?' + new URLSearchParams({ ...Object.fromEntries(Object.entries(start).filter(([, x]) => x)), page: String(k) })); if (!r.ok) return setErr(r.error); setErr(''); setPage(k); setMore(r.ok.more); setList((l) => (k ? [...(l ?? []), ...r.ok!.items.filter((x) => !l?.some((y) => y.id === x.id))] : r.ok!.items)); };
  useEffect(() => { load(0); get<any>('facets').then((r) => r.ok && setFacets(r.ok)); }, []);
  const set = (k: keyof Filters, x: string) => setF({ ...f, [k]: x || undefined }), n = Object.entries(start).filter(([k, x]) => x && !['q', 'sort'].includes(k)).length;
  const sel = (k: keyof Filters, l: string, opts: [string, string][]) => <label>{l}<select value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)}><option value="">Cualquiera</option>{opts.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label>;
  const text = (k: keyof Filters, l: string) => <label>{l}<input value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} /></label>, money = (s: string) => { const c = cents(s); return s.trim() && c >= 0 ? String(c) : undefined; };
  return <><Bar value={start.q} onGo={(q) => keep({ ...start, q })} />
    <details className="panel mfilters"><summary>Filtros{n ? ` (${n})` : ''}</summary><div className="filters">{sel('kind', 'Qué buscas', [['card', 'Cartas'], ['product', 'Producto sellado']])}{sel('shop', 'Quién vende', [['1', 'Tiendas'], ['0', 'Particulares']])}{text('archetype', 'Arquetipo (inglés)')}{text('code', 'Código')}{text('seller', 'Vendedor')}
      {sel('set', 'Expansión', (facets?.set ?? []).map((x) => [x.v, `${x.v} (${x.n})`]))}{sel('rarity', 'Rareza', (facets?.rarity ?? []).map((x) => [x.v, `${rarity(x.v)} (${x.n})`]))}{sel('art', 'Ilustración', (facets?.art ?? []).map((x) => [x.v || 'none', `${art(x.v)} (${x.n})`]))}
      {sel('lang', 'Idioma', (facets?.lang ?? []).map((x) => [x.v, `${LANG[x.v] ?? x.v} (${x.n})`]))}{sel('edition', 'Edición', Object.entries(EDITION).filter(([k]) => k) as [string, string][])}{sel('condition', 'Estado mínimo', [1, 2, 3, 4].map((x) => [String(x), CONDITION[x]]))}{sel('qty', 'Copias mínimas', [['2', '2'], ['3', '3']])}
      <Money label="Precio mínimo" value={min} onChange={setMin} /><Money label="Precio máximo" value={max} onChange={setMax} /></div>
      <div className="duo"><button onClick={() => keep({ q: start.q })}>Quitar filtros</button><button className="gold" onClick={() => keep({ ...f, q: start.q, min: money(min), max: money(max) })}>Aplicar</button></div></details>
    <label className="sort">Ordenar<select aria-label="Ordenar" value={start.sort ?? 'new'} onChange={(e) => keep({ ...start, sort: e.target.value })}><option value="new">Más recientes</option><option value="cheap">Más baratas</option><option value="dear">Más caras</option><option value="name">Por nombre</option></select></label>
    {err && <p className="notice">{err}</p>}{!list && !err && <p className="mute">Buscando…</p>}{list && !list.length && <p>No hay anuncios con esa búsqueda.</p>}{list && <Grid list={list} go={go} />}{more && <button className="wide" onClick={() => load(page + 1)}>Ver más</button>}</>;
}

function Seller({ name, go }: { name: string; go: (v: View) => void }) {
  const [s, setS] = useState<{ username: string; bio: string; avatar: number | null; marks: string | null; sales: number; since: number }>(), [list, setList] = useState<Offer[]>([]), [more, setMore] = useState(false), [page, setPage] = useState(0), [err, setErr] = useState('');
  const load = async (k: number) => { const r = await get<{ items: Offer[]; more: boolean }>(`listings?seller=${encodeURIComponent(name)}&page=${k}`); if (r.ok) { setList((l) => (k ? [...l, ...r.ok!.items] : r.ok!.items)); setMore(r.ok.more); setPage(k); } };
  useEffect(() => { get<any>('seller/' + encodeURIComponent(name)).then((r) => (r.ok ? setS(r.ok) : setErr(r.error))); load(0); }, []);
  if (err) return <p className="notice">{err}</p>; if (!s) return <p className="mute">Cargando…</p>;
  return <><section className="panel sellerhead"><Avatar name={s.username} file={s.avatar} size={64} /><div><h3>{s.username}</h3><Marks marks={s.marks} /><p>{s.bio}</p><small>{s.sales} venta(s) completada(s) · desde {day(s.since)}</small></div></section>
    <h2>Cartas en venta</h2>{list.length ? <Grid list={list} go={go} /> : <p>Ahora no tiene anuncios.</p>}{more && <button className="wide" onClick={() => load(page + 1)}>Ver más</button>}</>;
}

/** Ficha de una versión concreta: solo ofertas de esa impresión exacta. */
function Product({ card, print, go, trader, reload, cards, byId, explore }: { card: number; print?: string; go: (v: View) => void; trader: Trader; reload: () => void; cards: Card[]; byId: Map<number, Card>; explore: (c: Card) => void }) {
  const [all, setAll] = useState<Offer[]>(), [err, setErr] = useState(''), [rel, setRel] = useState(false), c = byId.get(card);
  const load = () => post<{ items: Offer[] }>('for-sale', { cards: [card] }).then((r) => (r.ok ? setAll(r.ok.items) : setErr(r.error)));
  useEffect(() => { load(); }, []); useLive(['market'], load);
  // Una visita por anuncio de tienda que se ve en la ficha; el servidor la cuenta una vez al día.
  useEffect(() => { const list = (all ?? []).filter((x) => x.print === (print ?? all![0]?.print)); for (const o of list.filter((x) => x.shop && x.username !== trader.username).slice(0, 4)) post('shop/seen', { kind: 'ad', ref: o.id }); }, [all]);
  const versions = useMemo(() => { const m = new Map<string, Offer[]>(); for (const o of all ?? []) m.set(o.print, [...(m.get(o.print) ?? []), o]); return m; }, [all]);
  const cur = print ?? [...versions.keys()][0], list = versions.get(cur ?? '') ?? [], name = c ? displayName(c) : list[0]?.name ?? '';
  return <><section className="panel product"><Img id={card} name={name} /><div><h3>{name}</h3>{c && <small>{c.name}</small>}{list[0] && <><Specs p={list[0]} /><small>{art(list[0].art)}</small><p className="bigtotal">desde <b>{euro(Math.min(...list.map((o) => o.price)))}</b></p></>}<a href={references(c?.name ?? name)} target="_blank" rel="noreferrer">Ver referencia en Cardmarket</a></div></section>
    {err && <p className="notice">{err}</p>}{!all && !err && <p className="mute">Cargando ofertas…</p>}
    {versions.size > 1 && <><h2>Otras versiones a la venta</h2><div className="chips">{[...versions].map(([id, l]) => <button key={id} className={id === cur ? 'on' : ''} onClick={() => id !== cur && go({ v: 'card', card, print: id })}>{rarity(l[0].rarity)} · {l[0].code} ({l.length})</button>)}</div></>}
    {all && <h2>Ofertas de esta versión <small>{list.length}</small></h2>}{all && !list.length && <p>Ya no hay ofertas de esta versión.</p>}
    {list.map((o) => <Bid key={o.id} o={o} go={go} trader={trader} reload={reload} load={load} />)}
    {c && <AddToCollection card={c} />}
    {c && !rel && <button className="wide relbtn" onClick={() => setRel(true)}>Buscar cartas relacionadas a la venta</button>}{c && rel && <RelatedSale src={c} cards={cards} go={go} explore={explore} />}</>;
}
/** Una oferta: quién vende, estado, precio y las formas de comprar. */
function Bid({ o, go, trader, reload, load }: { o: Offer; go: (v: View) => void; trader: Trader; reload: () => void; load: () => void }) {
  const [buying, setBuying] = useState(false);
  return <article className="panel bid"><div className="line2"><button className="who3" onClick={() => go(o.shop ? { v: 'shop', name: o.username } : { v: 'seller', name: o.username })}><Avatar name={o.shopName ?? o.username} file={o.shop ? null : o.avatar} size={34} /><span><b>{o.shopName ?? o.username}</b>{o.shop ? <ShopMark o={o} /> : <Marks marks={o.marks} />}</span></button><b className="price">{euro(o.price)}</b></div>
    <p>{o.card > 0 && <><i className={'cond c' + o.condition}>{CONDITION[o.condition]}</i> </>}{EDITION[o.edition] !== 'Sin indicar' ? EDITION[o.edition] + ' · ' : ''}{o.qty} disponible(s)</p>{o.comment && <p className="mute">«{o.comment}»</p>}
    {trader.username === o.username ? <p className="mute">Es tu anuncio.</p> : buying ? <BuyBox o={o} trader={trader} reload={reload} done={(id) => go({ v: 'order', id })} close={() => { setBuying(false); load(); }} /> : <div className="row wrap"><AddToCart o={o} reload={reload} /><button onClick={() => setBuying(true)}>Comprar u ofertar</button><Report listing={o.id} /></div>}</article>;
}
/** Ficha de un producto sellado o accesorio de una tienda. */
function Ad({ id, go, trader, reload }: { id: number; go: (v: View) => void; trader: Trader; reload: () => void }) {
  const [o, setO] = useState<Offer>(), [err, setErr] = useState(''), load = () => get<Offer>('listings/' + id).then((r) => (r.ok ? setO(r.ok) : setErr(r.error)));
  useEffect(() => { load(); post('shop/seen', { kind: 'ad', ref: id }); }, []); useLive(['market'], load);
  if (err) return <p className="notice">{err}</p>; if (!o) return <p className="mute">Cargando…</p>;
  return <><section className="panel product prodpage"><Pic o={o} /><div><h3>{o.name}</h3><Specs p={o} /><p className="bigtotal"><b>{euro(o.price)}</b></p></div></section><Bid o={o} go={go} trader={trader} reload={reload} load={load} /></>;
}
function Report({ listing }: { listing: number }) { const [msg, setMsg] = useState(''); return msg ? <small role="status">{msg}</small> : <button onClick={async () => { const reason = prompt('¿Qué ocurre con este anuncio?'); if (!reason) return; const r = await post('reports', { listing, reason }); setMsg(r.ok ? 'Denuncia enviada. La revisará la administración.' : r.error); }}>Denunciar</button>; }

function BuyBox({ o, trader, reload, done, close }: { o: Offer; trader: Trader; reload: () => void; done: (id: number) => void; close: () => void }) {
  const [qty, setQty] = useState(1), [mode, setMode] = useState<'buy' | 'offer'>('buy'), [price, setPrice] = useState(''), [message, setMessage] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), unit = mode === 'buy' ? o.price : cents(price);
  if (!trader.username || !trader.accepted || trader.banned) return <Setup trader={trader} reload={reload} />;
  const send = async () => { setBusy(true); const r = await post<{ id: number }>('orders', { listing: o.id, qty, seen: o.price, message, ...(mode === 'offer' ? { offer: unit } : {}) }); setBusy(false); if (r.ok) done(r.ok.id); else setMsg(r.error); };
  return <div className="sellbox"><div className="chips"><button className={mode === 'buy' ? 'on' : ''} onClick={() => setMode('buy')}>Comprar a {euro(o.price)}</button><button className={mode === 'offer' ? 'on' : ''} onClick={() => setMode('offer')}>Hacer oferta</button></div>
    {mode === 'offer' && <Money label="Tu precio por unidad" value={price} onChange={setPrice} />}<div className="line2"><span>Cantidad<small>{o.qty} disponible(s)</small></span><Stepper label="cantidad" value={qty} max={o.qty} onChange={setQty} /></div>
    <label>Mensaje (opcional)<textarea maxLength={300} placeholder="Cómo prefieres la entrega…" value={message} onChange={(e) => setMessage(e.target.value)} /></label>
    {msg && <p role="alert" className="warn">{msg}</p>}<p className="mute">Esto envía una solicitud. No pagas nada aquí: el vendedor tiene que aceptarla.</p>
    <div className="duo"><button onClick={close}>Volver</button><button className="gold" disabled={busy || !(unit > 0)} onClick={send}>{mode === 'buy' ? 'Solicitar' : 'Ofrecer'} {unit > 0 ? euro(unit * qty) : ''}</button></div></div>;
}

/** Relación estratégica (sale del texto de las cartas) cruzada con lo que hay a la venta. */
function RelatedSale({ src, cards, go, explore }: { src: Card; cards: Card[]; go: (v: View) => void; explore: (c: Card) => void }) {
  const [offers, setOffers] = useState<Offer[]>(), [pick, setPick] = useState<string>('all'), box = useRef<HTMLDivElement>(null);
  const list = useMemo(() => relations(src, cards), [src]), by = useMemo(() => new Map(list.map((r) => [r.card.id, r])), [list]);
  useEffect(() => { box.current?.scrollIntoView({ behavior: 'smooth' }); post<{ items: Offer[] }>('for-sale', { cards: list.map((r) => r.card.id) }).then((r) => setOffers(r.ok?.items ?? [])); }, [list]);
  const roles = (o: Offer) => suggestRoles(by.get(o.card)!.card), fits = (o: Offer, k: string) => k === 'all' || (k === 'starter' || k === 'extender' ? roles(o).includes(k) : !!by.get(o.card)!.groups[k as Group]);
  const kinds: [string, string][] = [['starter', 'Iniciadores'], ['extender', 'Extensores'], ...(Object.entries(GROUPS) as [string, string][])], shown = (offers ?? []).filter((o) => fits(o, pick));
  return <div ref={box}><h2>Relacionadas a la venta</h2>{!offers ? <p className="mute">Buscando…</p> : <>{offers.length ? <div className="chips"><button className={pick === 'all' ? 'on' : ''} onClick={() => setPick('all')}>Todas ({offers.length})</button>{kinds.map(([k, l]) => [k, l, offers.filter((o) => fits(o, k)).length] as const).filter((x) => x[2]).map(([k, l, n]) => <button key={k} className={pick === k ? 'on' : ''} onClick={() => setPick(k)}>{l} ({n})</button>)}</div> : <p>Ninguna de sus {list.length} cartas relacionadas está a la venta ahora.</p>}
    <Grid list={shown} go={go} /><button className="wide" onClick={() => explore(src)}>Ver todas las relacionadas, estén o no a la venta</button></>}</div>;
}
export { ART };
