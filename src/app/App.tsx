import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Card, Deck, Zone, Role, Combo } from '../core/types';
import { unpack, search, kind, displayName, cardmarketUrl, productUrl, ES_STATUS, type Filters } from '../core/cards';
import * as D from '../core/deck';
import { relations, sections, GROUPS, STRENGTH, type Group } from '../core/relations';
import { atLeast, draw, monteCarlo } from '../core/prob';
import { Duel } from './Duel';
import { Gate } from './Auth';
import { Community } from './community/Community';
import { Home, type Dest } from './Home';
import { Admin } from './Admin';
import { Arena } from './Arena';
import { Rules } from './Rules';
import { Tournaments } from './Tournaments';
import { Wall } from './Wall';
import { Games } from './Games';
import { useLive, useLiveConnection } from './live';
import { Market, useTrader, type View as MarketView } from './market/Market';
import { Mine, AddToCollection } from './market/Mine';
import { Footer } from './Pages';
import { req, type Me } from './session';
import { useStored, Tabs, Analyzer, Combos, Optimizer, Meta, Account, AutoDeck } from './Extra';
import { get, put, type Stored, type Manifest, type Item } from './db';

interface Catalog { manifest: Manifest; cards: Card[]; history: { date: string; name: string; from: string; to: string }[]; banlist: { date: string; source: string; mismatches: string[]; checked?: number; ok?: boolean; error?: string } }
interface Ban { date: string; source: string; checked: number; ok: boolean; error: string; limits: Record<number, number> }
/** La lista oficial que comprueba el servidor cada hora manda sobre la que venía dentro del catálogo. */
const open = (s: Stored, ban?: Ban | null): Catalog => {
  const cards = unpack(s.file); if (!ban || ban.date < s.file.banlist.date) return { manifest: s.manifest, cards, history: s.file.history, banlist: s.file.banlist };
  for (const c of cards) c.ban = (['Forbidden', 'Limited', 'Semi-Limited'] as const)[ban.limits[c.konamiId ?? -1]] ?? 'Unlimited';
  return { manifest: s.manifest, cards, history: s.file.history, banlist: { ...s.file.banlist, date: ban.date, source: ban.source, checked: ban.checked, ok: ban.ok, error: ban.error } };
};
const latestBan = async () => { const b: Ban | null = await fetch('data/ban.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null); if (b?.limits) await put('lista', b); return b ?? (await get<Ban>('lista')) ?? null; };
async function downloadCatalog(): Promise<Stored> {
  const get2 = async (u: string) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r; };
  const manifest: Manifest = await (await get2('data/manifest.json')).json();
  const bytes = await (await get2('data/catalog.json')).arrayBuffer();
  if (crypto.subtle) {
    const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (hex !== manifest.sha256) throw new Error('El archivo descargado no coincide con su huella.');
  }
  return { manifest, file: JSON.parse(new TextDecoder().decode(bytes)) };
}

const BAN = { Forbidden: 'Prohibida', Limited: 'Limitada a 1', 'Semi-Limited': 'Semilimitada a 2', Unlimited: 'Sin restricción' };
const ls = { get: (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} } };
const download = (name: string, text: string) => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text])); a.download = name; a.click();
};

function Art({ c }: { c: Card }) {
  const [bad, setBad] = useState(false);
  return !bad
    ? <img className="art" loading="lazy" alt={displayName(c)} src={`img/${c.id}.jpg`} onError={() => setBad(true)} />
    : <div className={`art ph ${c.frame.split('_')[0]}`}><span>{displayName(c)}</span></div>;
}

/** Legalidad en el Constructor: prohibida, máximo una o máximo dos. No se usa en el Mercado ni en la colección. */
const BanMark = ({ c, over }: { c: Card; over?: boolean }) => (c.ban === 'Unlimited' && !over ? null : <span className={'banmark ' + c.ban.toLowerCase() + (over ? ' over' : '')} role="img" aria-label={BAN[c.ban] + (over ? '. Sobran copias' : '')}>{c.ban === 'Forbidden' ? <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></svg> : D.limitOf(c)}</span>);

type Tab = 'home' | 'deck' | 'rel' | 'ana' | 'col' | 'more' | 'admin' | 'community' | 'arena' | 'market' | 'rules' | 'tournaments' | 'feed' | 'games';
const ICONS: Record<string, string> = { back: 'M15 5l-7 7 7 7', home: 'M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6', deck: 'M4 4h11v16H4zM17 6h3v12h-3', rel: 'M7 7a2.5 2.5 0 1 0 .1 0M17 17a2.5 2.5 0 1 0 .1 0M17 7a2.5 2.5 0 1 0 .1 0M9 9l6 6M9.5 7h5', ana: 'M4 20V10M10 20V4M16 20v-7M22 20H2', col: 'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4', more: 'M5 12h.1M12 12h.1M19 12h.1' };
const Icon = ({ k }: { k: string }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[k]} /></svg>;

function Tile({ c, deck, onAdd, onInfo, extra, children }: { c: Card; deck: Deck; onAdd: () => void; onInfo: () => void; extra?: React.ReactNode; children?: React.ReactNode }) {
  const n = D.copies(deck, c.id);
  return <article className="tile">
    <button className="artbtn" onClick={onInfo} aria-label={'Ver ' + displayName(c)}><Art c={c} /><BanMark c={c} /></button>
    <div className="info">
      <h3>{displayName(c)}</h3>
      <small>{c.nameEs ? c.name : 'Nombre español: pendiente de verificación'}{c.esStatus === 'oficial' && ' · ✓ oficial'}{c.nameEs && c.esStatus === 'pendiente' && ' · nombre pendiente'}</small>
      <small className={c.ban !== 'Unlimited' ? 'warn' : ''}>{BAN[c.ban]} · En el mazo: {n}</small>
      {children}
      <div className="row">
        <button className="gold" disabled={!!D.addError(deck, c, D.zoneFor(c))} onClick={onAdd}>+ Añadir</button>
        {extra}
      </div>
    </div>
  </article>;
}

/** Un enlace de invitación se recuerda hasta que la cuenta pueda entrar. */
const invited = () => { try { return !!localStorage.getItem('duel-invite'); } catch { return false; } };
try { const code = new URLSearchParams(location.search).get('invite'); if (code) { localStorage.setItem('duel-invite', code); history.replaceState(null, '', location.pathname); } } catch { /* sin almacenamiento */ }
/** Los fallos de la pantalla llegan a Administración > Estado, sin datos de la persona. */
const sent = new Set<string>();
const tell = (m: string, at: string) => { if (!m || sent.has(m) || sent.size > 5 || /ResizeObserver|Script error/.test(m)) return; sent.add(m); req('api/error', 'POST', { msg: m, at }); };
addEventListener('error', (e) => tell(e.message, `app.js:${e.lineno}:${e.colno}`)); addEventListener('unhandledrejection', (e) => tell(String(e.reason?.message ?? e.reason), 'promesa'));

/** Entrada directa al Mercado, a la página de tiendas o a la solicitud que se empezó antes de registrarse. */
const wantsShop = () => { try { return location.hash === '#/tiendas' || sessionStorage.getItem('do_tienda') === '1'; } catch { return location.hash === '#/tiendas'; } };
const toMarket = () => /^#\/(mercado|market)$/.test(location.hash) || wantsShop();
function Social(props: Omit<React.ComponentProps<typeof Community>, 'combos'>) {
  const [combos] = useStored<Combo[]>('combos', []);
  return <Community {...props} combos={combos} />;
}

/** La misma colección que usa el Mercado. */
function MyCards({ open, ...p }: { open: () => void } & Omit<React.ComponentProps<typeof Mine>, 'trader' | 'reloadTrader'>) { const [trader, reload] = useTrader(); return <><button className="wide" onClick={open}>Abrir el Mercado</button><Mine {...p} trader={trader} reloadTrader={reload} /></>; }
function App({ me, reload }: { me: Me; reload: () => void }) {
  const [cat, setCat] = useState<Catalog>();
  const [decks, setDecks] = useState<Deck[]>([]);
  const [cur, setCur] = useState('');
  const [tab, setTabNow] = useState<Tab>(toMarket() ? 'market' : invited() ? 'community' : 'home');
  const [shop, setShop] = useState<MarketView | undefined>(() => (wantsShop() ? { v: 'join' } : undefined)), [room, setRoom] = useState(''), inner = useRef<() => boolean>(undefined);
  const [toPost, setToPost] = useState<string>();
  const bell = useRef<(() => void) | undefined>(undefined), ring = useRef(false);
  useLiveConnection(); useLive(['note'], () => reload());
  const trail = useRef<{ tab: Tab; src?: Card; y: number }[]>([]);
  const [social, setSocial] = useState(0);
  useEffect(() => { if (tab !== 'community') { const f = () => req('api/c/unread').then((r) => r.status === 200 && setSocial(r.j.unread)); f(); const t = setInterval(f, 60000); return () => clearInterval(t); } }, [tab]);
  const [ana, setAna] = useState<'play' | 'score' | 'hand' | 'combo' | 'opt'>('play');
  const [col, setCol] = useState<'mine' | 'buy'>('mine');
  const [more, setMore] = useState<'meta' | 'account' | 'set'>('account');
  const [status, setStatus] = useState('Cargando…');
  const [items, setItems] = useState<Item[]>([]);
  const [alerts, setAlerts] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [info, setInfo] = useState<Card>();
  const [src, setSrc] = useState<Card>();
  useEffect(() => { if (/^#\/(mercado|market|tiendas)$/.test(location.hash)) history.replaceState(null, '', location.pathname); }, []);
  const ready = useRef(false);
  // Recuerda por dónde se ha pasado para que la flecha de arriba vuelva justo ahí.
  const remember = () => { trail.current = [...trail.current, { tab, src, y: window.scrollY }].slice(-30); };
  const setTab = (t: Tab) => { if (t === tab) return; if (t === 'home') trail.current = []; else remember(); if (t !== 'community') setRoom(''); setTabNow(t); window.scrollTo(0, 0); };
  const openMarket = (v?: MarketView) => { setShop(v); setTab('market'); };
  const back = () => { if (['market', 'rules', 'tournaments', 'feed', 'games'].includes(tab) && inner.current?.()) return; const last = trail.current.pop(); setTabNow(last?.tab ?? 'home'); if (last?.src) setSrc(last.src); setTimeout(() => window.scrollTo(0, last?.y ?? 0), 30); };

  const byId = useMemo(() => new Map((cat?.cards ?? []).map((c) => [c.id, c])), [cat]);
  // Al cambiar los datos: pasa los números provisionales al definitivo y avisa de los mazos que dejan de ser legales.
  useEffect(() => { if (!cat || !decks.length) return; (async () => {
    const alias = new Map<number, number>(); for (const c of cat.cards) for (const a of c.altIds) if (a >= 900000000 && !byId.has(a)) alias.set(a, c.id);
    const fix = (l: number[]) => l.map((id) => alias.get(id) ?? id); if (alias.size && decks.some((d) => [...d.main, ...d.extra, ...d.side].some((id) => alias.has(id)))) return setDecks(decks.map((d) => ({ ...d, main: fix(d.main), extra: fix(d.extra), side: fix(d.side) })));
    const bad = Object.fromEntries(decks.map((d) => [d.id, D.overLimit(d, byId)])), seen = await get<{ date: string; bad: Record<string, string[]> }>('legalidad');
    if (seen && seen.date !== cat.banlist.date) setAlerts(decks.flatMap((d) => { const extra = bad[d.id].filter((x) => !(seen.bad[d.id] ?? []).includes(x)); return extra.length ? [`«${d.name}»: ${extra.join('; ')}.`] : []; }));
    await put('legalidad', { date: cat.banlist.date, bad });
  })(); }, [cat, decks]);
  const deck = decks.find((d) => d.id === cur) ?? decks[0];

  useEffect(() => { (async () => {
    try {
      let list = (await get<Deck[]>('decks')) ?? [];
      const shared = (location.hash.startsWith('#mazo=') ? location.hash : ls.get('duel-mazo')).match(/^#mazo=(.+)$/);
      ls.set('duel-mazo', '');
      if (shared) {
        try { const d = D.decodeShare(shared[1]); list = [d, ...list]; setMsg('Mazo compartido importado como copia.'); }
        catch { setMsg('El enlace compartido no es válido.'); }
        history.replaceState(null, '', location.pathname);
      }
      if (!list.length) list = [D.emptyDeck()];
      setDecks(list); setCur(list[0].id); ready.current = true;
      setItems((await get<Item[]>('compra')) ?? []);
      const stored = await get<Stored>('catalogo');
      if (!stored) return void sync();
      setCat(open(stored, await get<Ban>('lista'))); setStatus('');
      const old = await get<Ban>('lista'), ban = await latestBan(); if (ban && (ban.date !== old?.date || ban.checked !== old?.checked)) setCat(open(stored, ban));
      const latest: Manifest | null = await fetch('data/manifest.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (latest && latest.version !== stored.manifest.version) sync(true); // en segundo plano, sin interrumpir
    } catch { setStatus('No se puede usar el almacenamiento del navegador (¿modo privado?).'); }
  })(); }, []);
  // Llegan datos de otro dispositivo: se vuelven a leer.
  useEffect(() => {
    const f = async () => {
      if (!ready.current) return;
      const list = await get<Deck[]>('decks'); if (list?.length) setDecks(list);
      setItems((await get<Item[]>('compra')) ?? []);
    };
    window.addEventListener('duel-datos', f); return () => window.removeEventListener('duel-datos', f);
  }, []);
  useEffect(() => { if (ready.current) put('decks', decks).catch(() => setMsg('No se pudo guardar el mazo.')); }, [decks]);
  useEffect(() => { if (ready.current) put('compra', items).catch(() => setMsg('No se pudo guardar la lista de compra.')); }, [items]);

  async function sync(quiet = false) {
    if (!quiet) setStatus('Descargando catálogo…');
    try {
      const next = await downloadCatalog(), prev = await get<Stored>('catalogo');
      if (prev && prev.manifest.version !== next.manifest.version) await put('catalogo_anterior', prev);
      await put('catalogo', next); setCat(open(next, await latestBan())); setStatus('');
    } catch (e) { if (quiet) return; setStatus(''); setMsg('No se pudo cargar el catálogo: ' + (e as Error).message); }
  }
  async function rollback() {
    const prev = await get<Stored>('catalogo_anterior'), now = await get<Stored>('catalogo');
    if (!prev || !now) return setMsg('No hay ninguna versión anterior guardada.');
    await put('catalogo', prev); await put('catalogo_anterior', now); setCat(open(prev, await get<Ban>('lista'))); setMsg(`Restaurada la versión ${prev.manifest.version}.`);
  }
  const buy = (list: Omit<Item, 'key' | 'done'>[]) => {
    setItems((all) => {
      const next = [...all];
      for (const x of list) {
        const key = [x.id, x.code, x.rarity, x.lang, x.edition, x.product].join('|'), i = next.findIndex((y) => y.key === key);
        if (i < 0) next.push({ ...x, key, done: false }); else next[i] = { ...next[i], qty: next[i].qty + x.qty };
      }
      return next;
    });
    setMsg('Añadido a la lista de compra.');
  };

  if (!deck) return <p className="center">{status}</p>;
  const update = (d: Deck) => setDecks((all) => all.map((x) => (x.id === d.id ? { ...d, updated: Date.now() } : x)));
  const go = (d: Dest) => {
    if (d === 'rules' || d === 'tournaments' || d === 'feed' || d === 'games') { setToPost(undefined); setTab(d); }
    else if (d === 'deck' || d === 'col' || d === 'community' || d === 'admin' || d === 'arena') setTab(d); else if (d === 'market') openMarket();
    else if (d === 'meta' || d === 'account') { setTab('more'); setMore(d); }
    else { setTab('ana'); setAna(d); }
    window.scrollTo(0, 0);
  };
  const openNotes = () => { if (bell.current) return bell.current(); ring.current = true; setTab('home'); setTimeout(() => { ring.current = false; }, 500); };
  const erase = async (b: object) => { const r = await req('api/notifications/delete', 'POST', b); if (r.status === 200) reload(); return r.status === 200; };
  const read = async () => { await req('api/notifications/read', 'POST', {}); reload(); };
  const unread = me.notifications.filter((n) => !n.seen).length + me.pending;
  const addCard = (c: Card, zone?: Zone) => {
    const z = zone ?? D.zoneFor(c), e = D.addError(deck, c, z);
    if (e) setMsg(e); else { update(D.add(deck, c, z)); setMsg(`Añadida: ${displayName(c)} (${z})`); }
  };
  const explore = (c: Card) => { remember(); setSrc(c); setInfo(undefined); setTabNow('rel'); window.scrollTo(0, 0); };
  const common = { deck, onInfo: setInfo, onAdd: addCard };

  return <>
    <header>{tab !== 'home' && <button className="backbtn" aria-label="Volver" onClick={back}><Icon k="back" /></button>}<button className="brand" onClick={() => setTab('home')} aria-label="Inicio"><img src="brand-logo-s.png" alt="DUEL OPTIMIZER" width="128" height="42" /></button>
      <div className="hbtns"><button aria-label="Comunidad" onClick={() => go('community')}>👥{!!social && <em>{social > 9 ? '9+' : social}</em>}</button>
        <button aria-label="Notificaciones" onClick={openNotes}>🔔{!!unread && <em>{unread}</em>}</button>
        <button aria-label="Mi perfil" className="avatar" onClick={() => go('account')}>{me.user.email[0].toUpperCase()}</button></div>
      {tab !== 'home' && tab !== 'admin' && tab !== 'community' && tab !== 'arena' && !['market', 'rules', 'tournaments', 'feed', 'games'].includes(tab) && <><select aria-label="Mazo" value={deck.id} onChange={(e) => setCur(e.target.value)}>
        {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      <div className="counts">{(['main', 'extra', 'side'] as Zone[]).map((z) => <span key={z}>{z.toUpperCase()} <b>{deck[z].length}</b>/{D.MAX[z]}</span>)}</div></>}
    </header>
    <main>
      {status && <p className="notice">{status}</p>}
      {msg && <button className="notice" onClick={() => setMsg('')}>{msg} ✕</button>}
      {!cat && !status && <section className="panel"><h2>Catálogo no disponible</h2><button className="gold" onClick={() => sync()}>Reintentar</button></section>}
      {!!alerts.length && <section className="notice legal" role="status"><b>La lista TCG ha cambiado y afecta a tus mazos</b>{alerts.map((a) => <p key={a}>{a}</p>)}<button onClick={() => setAlerts([])}>Entendido</button></section>}
      {tab === 'home' && <Home me={me} decks={decks} go={go} read={read} erase={erase} bell={bell} ring={ring.current} openDeck={(id) => { setCur(id); setTab('deck'); }} unreadChat={social} />}
      {tab === 'home' && <Footer />}
      {tab === 'community' && <Social byId={byId} decks={decks} exit={back} room={room} market={(name) => openMarket(name ? { v: 'seller', name } : undefined)} openShared={(s) => {
        const known = (ids: number[]) => ids.filter((id) => byId.has(id));
        const d = { ...D.emptyDeck(), name: s.name || 'Mazo compartido', main: known(s.main), extra: known(s.extra), side: known(s.side), updated: Date.now() };
        setDecks((all) => [d, ...all]); setCur(d.id); setTab('deck'); setMsg(`Copiado «${d.name}» a tus mazos.`);
      }} />}
      {tab === 'admin' && me.user.role !== 'user' && <Admin me={me} cards={cat?.cards ?? []} deck={deck} reload={reload} />}
      {tab === 'deck' && <Builder {...common} ban={cat?.banlist} publish={() => { setToPost(deck.id); setTab('feed'); }} cards={cat?.cards ?? []} byId={byId} update={update} explore={explore}
        create={(d) => { setDecks([{ ...d, updated: Date.now() }, ...decks]); setCur(d.id); }}
        del={() => { if (confirm(`¿Borrar «${deck.name}»?`)) { const rest = decks.filter((d) => d.id !== deck.id); const next = rest.length ? rest : [D.emptyDeck()]; setDecks(next); setCur(next[0].id); } }} setMsg={setMsg} />}
      {tab === 'rel' && <Related {...common} src={src} cards={cat?.cards ?? []} explore={explore}
        addMany={(list) => { let d = deck; for (const c of list) d = D.add(d, c); update(d); const n = d.main.length + d.extra.length - deck.main.length - deck.extra.length; setMsg(`Añadidas ${n} de ${list.length}.`); }} />}
      {tab === 'market' && cat && <Market key={JSON.stringify(shop)} start={shop} back={inner} cards={cat.cards} byId={byId} deck={deck} onBuy={buy} explore={explore} chat={(id) => { setRoom(id); setTab('community'); }} />}
      {tab === 'rules' && cat && <Rules me={me} reload={reload} cards={cat.cards} byId={byId} back={inner} />}
      {tab === 'games' && cat && <Games byId={byId} open={setInfo} rules={() => setTab('rules')} back={inner} />}
      {tab === 'tournaments' && cat && <Tournaments me={me} reload={reload} decks={decks} byId={byId} owner={me.user.role === 'owner'} back={inner} />}
      {tab === 'feed' && cat && <Wall decks={decks} cards={cat.cards} byId={byId} back={inner} publish={toPost} copy={(s) => { const d = { ...D.emptyDeck(), name: (s.name || 'Mazo') + ' (copia)', main: s.main.filter((x) => byId.has(x)), extra: s.extra.filter((x) => byId.has(x)), side: s.side.filter((x) => byId.has(x)) }; setDecks((all) => [d, ...all]); setCur(d.id); setTab('deck'); setMsg(`Copiado «${d.name}» a tus mazos.`); }} />}
      {tab === 'arena' && <Arena exit={back} />}
      {tab === 'ana' && <><Tabs items={[['play', 'Jugar'], ['score', 'Análisis'], ['hand', 'Manos'], ['combo', 'Combos'], ['opt', 'Consejos']]} value={ana} onChange={setAna} />
        {ana === 'play' && <Duel deck={deck} byId={byId} update={update} cards={cat?.cards ?? []} onInfo={setInfo} />}
        {ana === 'score' && <Analyzer deck={deck} byId={byId} update={update} />}
        {ana === 'hand' && <Hands deck={deck} byId={byId} update={update} />}
        {ana === 'combo' && <Combos deck={deck} byId={byId} update={update} cards={cat?.cards ?? []} />}
        {ana === 'opt' && <Optimizer deck={deck} byId={byId} update={update} cards={cat?.cards ?? []} />}</>}
      {tab === 'col' && <><Tabs items={[['mine', 'Mi colección'], ['buy', 'Lista de compra']]} value={col} onChange={setCol} />
        {col === 'mine' && cat && <MyCards deck={deck} byId={byId} cards={cat.cards} onBuy={buy} open={() => openMarket()} />}
        {col === 'buy' && <Shopping items={items} setItems={setItems} byId={byId} deck={deck} buy={buy} />}</>}
      {tab === 'more' && <><Tabs items={[['account', 'Cuenta'], ['meta', 'Meta'], ['set', 'Ajustes']]} value={more} onChange={setMore} />
        {more === 'account' && <Account me={me} reload={reload} />}
        {more === 'meta' && <Meta byId={byId} />}
        {more === 'set' && <Settings cat={cat} sync={sync} rollback={rollback} />}</>}
    </main>
    <nav>{([['home', 'Inicio'], ['deck', 'Mazo'], ['rel', 'Relacionadas'], ['ana', 'Analizar'], ['col', 'Colección'], ['more', 'Más']] as const).map(([k, l]) =>
      <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Icon k={k} />{l}</button>)}</nav>
    {info && <div className="modal" onClick={() => setInfo(undefined)}><div className="panel sheet" role="dialog" aria-label={displayName(info)} onClick={(e) => e.stopPropagation()}>
      <div className="sheetback"><button className="backbtn" aria-label="Cerrar" onClick={() => setInfo(undefined)}><Icon k="back" /></button></div>
      <div className="hero" style={{ backgroundImage: `url(img/${info.id}.jpg)` }}><Art c={info} /></div>
      <h2>{displayName(info)}</h2>
      <AddToCollection key={'c' + info.id} card={info} />
      <p><small>{info.type} · {info.race} {info.attribute} {info.level != null && `· Nivel/Rango ${info.level}`} {info.link && `· Link ${info.link}`} {info.atk != null && `· ATK ${info.atk}`} {info.def != null && `· DEF ${info.def}`}</small></p>
      <p><small>{info.archetypes.length ? 'Arquetipo (en inglés): ' + info.archetypes.join(', ') : 'Sin arquetipo'} · {BAN[info.ban]} (TCG {cat?.banlist.date})</small></p>
      <p><small>Nombre español: {ES_STATUS[info.esStatus]} · {info.name}</small></p>
      <p className="text">{info.textEs ?? info.desc}</p>
      {!info.textEs && <p><small>Texto español pendiente; se muestra en inglés.</small></p>}
      <div className="row wrap">
        <button className="gold" onClick={() => explore(info)}>Cartas relacionadas</button>
        <button onClick={() => addCard(info, 'side')}>Al Side</button>
        <a href={cardmarketUrl(info.name)} target="_blank" rel="noreferrer">Cardmarket</a>
        {info.konamiId && <a href={info.esSource ?? `https://www.db.yugioh-card.com/yugiohdb/card_search.action?ope=2&cid=${info.konamiId}&request_locale=es`} target="_blank" rel="noreferrer">Konami</a>}
      </div>
      {info.altIds.some((id) => id < 900000000) && <div className="cards">{info.altIds.filter((id) => id < 900000000).map((id) => <img key={id} className="art" loading="lazy" alt="Ilustración alternativa" src={`img/${id}.jpg`} onError={(e) => e.currentTarget.remove()} />)}</div>}
      <Prints key={info.id} card={info} buy={buy} />
    </div></div>}
  </>;
}

const EDITIONS = ['Cualquier edición', '1ª edición', 'Ilimitada', 'Limitada'];
const CM_ED: Record<string, string> = { first: '1ª edición', unlimited: 'Ilimitada', limited: 'Limitada' };
function Prints({ card, buy }: { card: Card; buy: (l: Omit<Item, 'key' | 'done'>[]) => void }) {
  const [lang, setLang] = useState(card.sets.some((s) => s.lang === 'es') ? 'es' : 'en'), [edition, setEdition] = useState(EDITIONS[0]);
  const list = card.sets.filter((s) => s.lang === lang);
  return <details><summary>Ediciones ({card.sets.length})</summary>
    <div className="filters"><select aria-label="Idioma" value={lang} onChange={(e) => setLang(e.target.value)}><option value="es">Español</option><option value="en">Inglés</option></select>
      <select aria-label="Edición" value={edition} onChange={(e) => setEdition(e.target.value)}>{EDITIONS.map((x) => <option key={x}>{x}</option>)}</select></div>
    {!list.length && <p><small>No consta ninguna impresión en este idioma.</small></p>}
    {list.map((s, i) => { const match = s.cm.find(([e]) => edition === EDITIONS[0] || CM_ED[e] === edition); return <div className="row print" key={i}>
      <small>{s.code} · {s.name} · {s.rarity}{match ? ` · producto ${match[1]} (${CM_ED[match[0]]})` : ' · producto pendiente'}</small>
      {match && <a href={productUrl(match[1])} target="_blank" rel="noreferrer">Ver</a>}
      <button onClick={() => buy([{ id: card.id, code: s.code, rarity: s.rarity, lang, edition, product: match?.[1], qty: 1 }])}>Comprar</button></div>; })}
    <p><small>Identificadores de YGJSON (CC BY 4.0). Comprueba en Cardmarket que el producto, el idioma y la edición son los que quieres.</small></p>
  </details>;
}

function Shopping({ items, setItems, byId, deck, buy }: { items: Item[]; setItems: (x: Item[]) => void; byId: Map<number, Card>; deck: Deck; buy: (l: Omit<Item, 'key' | 'done'>[]) => void }) {
  const name = (id: number) => { const c = byId.get(id); return c ? displayName(c) : String(id); };
  const patch = (key: string, p: Partial<Item>) => setItems(items.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const addDeck = () => { const n = new Map<number, number>(); for (const id of [...deck.main, ...deck.extra, ...deck.side]) n.set(id, (n.get(id) ?? 0) + 1);
    buy([...n].map(([id, qty]) => ({ id, qty, lang: 'es', edition: EDITIONS[0] }))); };
  const csv = () => ['cantidad;nombre;codigo;rareza;idioma;edicion;comprada', ...items.map((x) => [x.qty, name(x.id), x.code ?? '', x.rarity ?? '', x.lang, x.edition, x.done ? 'sí' : 'no'].join(';'))].join('\n');
  return <>
    <h2>Lista de compra</h2>
    <div className="row wrap"><button className="gold" onClick={addDeck}>Añadir el mazo actual</button>
      <button disabled={!items.length} onClick={() => download('compra.csv', '\ufeff' + csv())}>Exportar CSV</button></div>
    <p><small>Sin precios: no hay acceso autorizado a la API de Cardmarket. Compruébalos en cada enlace.</small></p>
    {!items.length && <p>La lista está vacía.</p>}
    {items.map((x) => <div className="panel" key={x.key}>
      <label><input type="checkbox" checked={x.done} onChange={(e) => patch(x.key, { done: e.target.checked })} /> <b>{x.qty}× {name(x.id)}</b></label>
      <p><small>{x.code ?? 'Cualquier set'}{x.rarity && ` · ${x.rarity}`} · {x.lang.toUpperCase()} · {x.edition}</small></p>
      <div className="row"><button onClick={() => patch(x.key, { qty: Math.max(1, x.qty - 1) })}>−</button><button onClick={() => patch(x.key, { qty: x.qty + 1 })}>+</button>
        {x.product && <a href={productUrl(x.product)} target="_blank" rel="noreferrer">Producto</a>}
        <a href={cardmarketUrl(byId.get(x.id)?.name ?? '')} target="_blank" rel="noreferrer">Buscar</a>
        <button className="warn" onClick={() => setItems(items.filter((y) => y.key !== x.key))}>Quitar</button></div>
    </div>)}
  </>;
}

type Common = { deck: Deck; onAdd: (c: Card, z?: Zone) => void; onInfo: (c: Card) => void };

function Builder({ deck, onAdd, onInfo, cards, byId, update, explore, create, del, setMsg, ban, publish }: Common & { publish: () => void; ban?: Catalog['banlist']; cards: Card[]; byId: Map<number, Card>; update: (d: Deck) => void; explore: (c: Card) => void; create: (d: Deck) => void; del: () => void; setMsg: (s: string) => void }) {
  const [f, setF] = useState<Filters>({});
  const active = Object.values(f).some((v) => v !== undefined && v !== '');
  const [mine, setMine] = useState<Set<number>>();
  const results = useMemo(() => (mine ? search(cards.filter((c) => mine.has(c.id)), f, 40) : active ? search(cards, f, 40) : []), [cards, f, mine]);
  const set = (k: keyof Filters, v: any) => setF({ ...f, [k]: v === '' ? undefined : v });
  const text = (k: keyof Filters, ph: string, num = false) => <input placeholder={ph} inputMode={num ? 'numeric' : 'search'} value={(f[k] as any) ?? ''}
    onChange={(e) => set(k, num ? (e.target.value === '' || isNaN(+e.target.value) ? '' : +e.target.value) : e.target.value)} />;
  const sel = (k: keyof Filters, label: string, opts: [string, string][]) => <select value={(f[k] as any) ?? ''} onChange={(e) => set(k, e.target.value)}>
    <option value="">{label}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  const problems = cards.length ? D.validate(deck, byId) : [];

  return <>
    <AutoDeck cards={cards} byId={byId} onCreate={(d) => { create(d); setMsg(`Creado «${d.name}».`); }} />
    {text('q', 'Buscar carta por nombre…')}
    <details><summary>Filtros</summary><div className="filters">
      {text('effect', 'Texto del efecto (inglés)')}{text('archetype', 'Arquetipo')}{text('race', 'Tipo (p. ej. Dragon)')}
      {sel('kind', 'Monstruo/Mágica/Trampa', [['monster', 'Monstruos'], ['spell', 'Mágicas'], ['trap', 'Trampas']])}
      {sel('frame', 'Invocación', [['fusion', 'Fusión'], ['synchro', 'Sincronía'], ['xyz', 'Xyz'], ['link', 'Enlace'], ['ritual', 'Ritual'], ['pendulum', 'Péndulo']])}
      {sel('attribute', 'Atributo', ['DARK', 'LIGHT', 'EARTH', 'WATER', 'FIRE', 'WIND', 'DIVINE'].map((a) => [a, a]))}
      {text('level', 'Nivel / Rango', true)}{text('atkMin', 'ATK mínimo', true)}{text('defMin', 'DEF mínima', true)}
    </div></details>
    <label className="line"><input type="checkbox" checked={!!mine} onChange={async (e) => setMine(e.target.checked ? new Set(((await get<{ id: number; qty: number }[]>('coleccion')) ?? []).filter((o) => o.qty > 0).map((o) => o.id)) : undefined)} /> Mostrar solamente cartas que tengo</label>
    {(active || mine) && (results.length ? <div className="gallery">{results.map((c) => <figure key={c.id}>
      <button className="artbtn" aria-label={'Ver ' + displayName(c)} onClick={() => onInfo(c)}><Art c={c} />{D.copies(deck, c.id) > 0 && <em>{D.copies(deck, c.id)}</em>}<BanMark c={c} /></button>
      <figcaption>{displayName(c)}</figcaption>
      <div className="row"><button className="gold" aria-label={'Añadir ' + displayName(c)} disabled={!!D.addError(deck, c, D.zoneFor(c))} onClick={() => onAdd(c)}>+</button><button aria-label={'Relacionadas con ' + displayName(c)} onClick={() => explore(c)}><Icon k="rel" /></button></div>
    </figure>)}</div> : <p>Sin resultados.</p>)}

    <input aria-label="Nombre del mazo" value={deck.name} maxLength={80} onChange={(e) => update({ ...deck, name: e.target.value, updated: Date.now() })} />
    <div className="row wrap">
      <button onClick={() => create(D.emptyDeck())}>Nuevo</button>
      <button onClick={() => create({ ...structuredClone(deck), id: crypto.randomUUID(), name: deck.name + ' (copia)' })}>Duplicar</button>
      <button onClick={() => download(`${deck.name.replace(/[^\p{L}\d _-]/gu, '') || 'mazo'}.ydk`, D.toYdk(deck))}>Exportar YDK</button>
      <label className="btn">Importar YDK<input type="file" hidden accept=".ydk,.txt" onChange={async (e) => {
        const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
        if (!cards.length) return setMsg('Descarga primero el catálogo.');
        const r = D.fromYdk(await file.text(), byId, file.name.replace(/\.\w+$/, '')); create(r.deck);
        if (r.unknown.length) setMsg(`IDs no reconocidos y omitidos: ${r.unknown.join(', ')}`);
      }} /></label>
      <button onClick={async () => { const url = location.origin + location.pathname + '#mazo=' + D.encodeShare(deck);
        try { await navigator.clipboard.writeText(url); setMsg('Enlace copiado. Quien lo abra recibe una copia.'); } catch { prompt('Copia el enlace', url); } }}>Compartir</button>
      <button disabled={deck.main.length < 40} title={deck.main.length < 40 ? 'Hacen falta 40 cartas en el Main Deck' : ''} onClick={publish}>Publicar</button>
      <button className="warn" onClick={del}>Borrar</button>
    </div>
    {!!cards.length && <div className={problems.length ? 'notice' : 'notice ok'}>{problems.length ? problems.map((p) => <div key={p}>{p}</div>) : 'Cumple los tamaños y los límites.'}<small className="listused">{ban && `Lista TCG Europa en vigor desde el ${ban.date.split('-').reverse().join('/')}.${ban.ok === false ? ' Ahora no se puede comprobar si hay otra más nueva.' : ''}`}</small></div>}
    {!!deck.main.length && <div className="mix" aria-label="Composición del Main Deck">{(['monster', 'spell', 'trap'] as const).map((k) => { const n = deck.main.filter((id) => byId.get(id) && kind(byId.get(id)!) === k).length; return n ? <span key={k} className={k} style={{ flex: n }}>{n} {{ monster: 'monstruos', spell: 'mágicas', trap: 'trampas' }[k]}</span> : null; })}</div>}
    {(['main', 'extra', 'side'] as Zone[]).map((z) => <section key={z}><h2>{z.toUpperCase()} DECK <small>{deck[z].length}</small></h2>
      {!deck[z].length && <p><small>Vacío.</small></p>}
      <div className="cards">{[...new Set(deck[z])].map((id) => { const c = byId.get(id); const n = deck[z].filter((x) => x === id).length;
        return <div key={id} className="mini">
          <button className="artbtn" onClick={() => c && onInfo(c)}>{c ? <><Art c={c} /><BanMark c={c} over={D.named(deck, c) > D.limitOf(c)} /></> : <div className="art ph">{id}</div>}</button>
          <div className="row"><button aria-label="Quitar" onClick={() => update(D.remove(deck, id, z))}>−</button><b>{n}</b>
            <button aria-label="Añadir" disabled={!c || !!D.addError(deck, c, z)} onClick={() => c && onAdd(c, z)}>+</button></div>
        </div>; })}</div></section>)}
  </>;
}

function Related({ deck, onAdd, onInfo, src, cards, explore, addMany }: Common & { src?: Card; cards: Card[]; explore: (c: Card) => void; addMany: (c: Card[]) => void }) {
  const list = useMemo(() => (src ? relations(src, cards) : []), [src, cards]);
  const [group, setGroup] = useState<Group | 'all'>('all');
  const [picked, setPicked] = useState<number[]>([]);
  const [open, setOpen] = useState<Record<string, number>>({});
  useEffect(() => { setPicked([]); setGroup('all'); setOpen({}); }, [list]);
  const shown = useMemo(() => (src ? sections(group === 'all' ? list.filter((r) => r.strength !== 'generic' || r.same) : list.filter((r) => r.groups[group]), src, cards) : []), [list, group]);
  if (!src) return <section className="panel"><h2>Cartas relacionadas</h2><p>Busca una carta en el Constructor y pulsa «Relacionadas».</p></section>;
  const count = (g: Group) => list.filter((r) => r.groups[g]).length, total = list.filter((r) => r.strength !== 'generic' || r.same).length;
  const pick = (g: Group | 'all') => { setGroup(g); setOpen({}); };
  return <>
    <h2>Relacionadas con {displayName(src)}</h2>
    <div className="chips"><button className={group === 'all' ? 'on' : ''} onClick={() => pick('all')}>Todo lo suyo ({total})</button>
      {(Object.keys(GROUPS) as Group[]).filter(count).map((g) => <button key={g} className={g === group ? 'on' : ''} onClick={() => pick(g)}>{GROUPS[g]} ({count(g)})</button>)}</div>
    {!!picked.length && <button className="gold sticky" onClick={() => { addMany(cards.filter((c) => picked.includes(c.id))); setPicked([]); }}>Añadir seleccionadas ({picked.length})</button>}
    {shown.map((s, i) => { const n = open[s.title] ?? (i === 0 ? 20 : 0); return <section className="family" key={group + s.title}>
      <button className="famhead" aria-expanded={n > 0} onClick={() => setOpen({ ...open, [s.title]: n ? 0 : 20 })}><b>{s.title}</b><span>{s.items.length}</span><i>{n ? '▾' : '▸'}</i></button>
      {n > 0 && <><div className="grid">{s.items.slice(0, n).map((r) => <Tile key={r.card.id} c={r.card} deck={deck} onAdd={() => onAdd(r.card)} onInfo={() => onInfo(r.card)}
        extra={<><button onClick={() => explore(r.card)}>Explorar</button>
          <label className="pick"><input type="checkbox" checked={picked.includes(r.card.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.card.id] : picked.filter((x) => x !== r.card.id))} />Sel.</label></>}>
        <p><span className="tag">{r.same ? STRENGTH.series : STRENGTH[r.strength]}</span> <span className="tag">{r.zone.toUpperCase()}</span></p>
        <Why list={Object.entries(r.groups).filter(([g], _, a) => g !== 'archetype' || a.length === 1).map(([, t]) => t!)} /></Tile>)}</div>
        {s.items.length > n && <button className="wide" onClick={() => setOpen({ ...open, [s.title]: n + 20 })}>Ver más de {s.title}</button>}</>}
    </section>; })}
    {!shown.length && <p>Sin resultados en esta categoría.</p>}
    <p><small>La app lee el texto oficial en inglés de cada carta para ver qué hace con las demás. No lo ha revisado un juez.</small></p>
  </>;
}
/** Motivo corto y, si se quiere, la frase exacta de la carta. */
function Why({ list }: { list: string[] }) {
  const parts = list.map((t) => { const m = t.match(/^(.*?)(?:: «([\s\S]+)»)$/); return m ? { a: m[1], b: m[2] } : { a: t, b: '' }; }), quotes = [...new Set(parts.map((p) => p.b).filter(Boolean))];
  return <><ul className="why">{parts.map((p) => <li key={p.a}>{p.a}</li>)}</ul>{!!quotes.length && <details><summary>Frase de la carta (inglés)</summary>{quotes.map((q) => <p key={q}><small>{q}</small></p>)}</details>}</>;
}


import { ROLES } from '../core/analyze';
function Hands({ deck, byId, update }: { deck: Deck; byId: Map<number, Card>; update: (d: Deck) => void }) {
  const [size, setSize] = useState(5), [runs, setRuns] = useState(10000), [hand, setHand] = useState<number[]>([]);
  const [want, setWant] = useState<number[]>([]), [avoid, setAvoid] = useState<number[]>([]), [mc, setMc] = useState<{ combo: number; none: number; clean: number }>();
  const ids = [...new Set(deck.main)], has = (id: number, r: Role) => deck.roles[id]?.includes(r) ?? false;
  const count = (r: Role) => deck.main.filter((id) => has(id, r)).length;
  const N = deck.main.length, pct = (x: number) => (x * 100).toFixed(1) + ' %';
  useEffect(() => { setMc(undefined); setHand([]); }, [deck, size, runs, want, avoid]);
  if (N < size) return <section className="panel"><h2>Simulador de manos</h2><p>Añade al menos {size} cartas al Main Deck.</p></section>;
  const toggle = (id: number, r: Role) => { const cur = deck.roles[id] ?? []; update({ ...deck, roles: { ...deck.roles, [id]: cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r] } }); };
  const flip = (l: number[], set: (x: number[]) => void, id: number) => set(l.includes(id) ? l.filter((x) => x !== id) : [...l, id]);
  return <>
    <h2>Simulador de manos</h2>
    <div className="filters">
      <label>Cartas en mano<select value={size} onChange={(e) => setSize(+e.target.value)}><option value={5}>5 (voy primero)</option><option value={6}>6 (voy segundo, robando 1)</option><option value={4}>4</option><option value={7}>7</option></select></label>
      <label>Simulaciones<select value={runs} onChange={(e) => setRuns(+e.target.value)}>{[1000, 10000, 100000].map((n) => <option key={n}>{n}</option>)}</select></label>
    </div>
    <div className="panel"><h3>Exacto (hipergeométrica)</h3>
      {ROLES.map(([r, l]) => <p key={r}>Al menos 1 {l.toLowerCase()}: <b>{count(r) ? pct(atLeast(N, count(r), size)) : 'sin cartas marcadas'}</b></p>)}
      <button className="gold" onClick={() => setMc({
        combo: want.length ? monteCarlo(deck.main, size, runs, (h) => want.every((id) => h.includes(id)) && !avoid.some((id) => h.includes(id))) : NaN,
        none: monteCarlo(deck.main, size, runs, (h) => !h.some((id) => has(id, 'starter'))),
        clean: monteCarlo(deck.main, size, runs, (h) => !avoid.some((id) => h.includes(id))) })}>Simular</button>
      {mc && <><h3>Monte Carlo ({runs} manos, aproximado)</h3>
        <p>Sin ningún starter: <b>{count('starter') ? pct(mc.none) : 'marca tus starters'}</b></p>
        <p>Buscadas juntas y sin las evitadas: <b>{isNaN(mc.combo) ? 'marca cartas en «Busco»' : pct(mc.combo)}</b></p>
        <p>Sin las evitadas: <b>{pct(mc.clean)}</b></p></>}
    </div>
    <button onClick={() => setHand(draw(deck.main, size))}>Robar una mano</button>
    <div className="cards">{hand.map((id, i) => <div className="mini" key={i}>{byId.get(id) ? <Art c={byId.get(id)!} /> : id}</div>)}</div>
    <h3>Marca tus cartas</h3>
    {ids.map((id) => <div className="panel" key={id}><b>{byId.get(id) ? displayName(byId.get(id)!) : id}</b><div className="chips">
      {ROLES.map(([r, l]) => <button key={r} className={has(id, r) ? 'on' : ''} onClick={() => toggle(id, r)}>{l}</button>)}
      <button className={want.includes(id) ? 'on' : ''} onClick={() => flip(want, setWant, id)}>Busco</button>
      <button className={avoid.includes(id) ? 'on' : ''} onClick={() => flip(avoid, setAvoid, id)}>Evito</button></div></div>)}
  </>;
}

function Settings({ cat, sync, rollback }: { cat?: Catalog; sync: () => void; rollback: () => void }) {
  return <>
    <section className="panel"><h2>Catálogo y legalidad</h2>
      {cat && <><p>{cat.cards.length} cartas · versión {cat.manifest.version}</p>
        <p><small>Datos de yaml-yugi del {new Date(cat.manifest.sourceDate).toLocaleDateString('es-ES')}, importados el {new Date(cat.manifest.imported).toLocaleDateString('es-ES')}.</small></p>
        <p><small>Lista TCG Europa en vigor desde {cat.banlist.date.split('-').reverse().join('/')}, de la <a href={cat.banlist.source} target="_blank" rel="noreferrer">web oficial de Konami</a>.{cat.banlist.checked ? ` Última comprobación: ${new Date(cat.banlist.checked).toLocaleString('es-ES')}.` : ''}</small></p>{cat.banlist.ok === false && <p className="warn">Hay un problema al comprobar la lista. Se usa la última válida.</p>}<p className="mute">Las cartas, las impresiones y la lista se actualizan solas.</p></>}
      <p><small>Cardmarket, ilustraciones y contraste de nombres: <a href="https://github.com/ArthurG-data/ygjson" target="_blank" rel="noreferrer">YGJSON</a> {cat?.manifest.ygjson}, datos bajo CC BY 4.0, adaptados. Proyecto no afiliado a Konami.</small></p>
      <div className="row wrap"><button className="gold" onClick={() => sync()}>Actualizar</button><button onClick={rollback}>Versión anterior</button></div>
      <details><summary>Historial de cambios</summary>{cat?.history.slice(0, 80).map((h, i) => <p key={i}><small>{h.date} · {h.name}: {h.from} → {h.to}</small></p>)}</details>
    </section>
    <section className="panel"><h2>Instalar en el móvil</h2>
      <p><b>iPhone:</b> abre la web en Safari, pulsa Compartir y «Añadir a pantalla de inicio».</p>
      <p><b>Android:</b> abre la web en Chrome, menú ⋮ e «Instalar aplicación».</p></section>
  </>;
}

createRoot(document.getElementById('root')!).render(<Gate>{(me, reload) => <App me={me} reload={reload} />}</Gate>);
if ('serviceWorker' in navigator) {
  // Con la app abierta se sigue usando la versión anterior: se avisa para que la persona la cambie cuando quiera.
  const had = !!navigator.serviceWorker.controller; let told = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || told) return; told = true; const b = document.createElement('button'); b.className = 'update'; b.textContent = 'Hay una versión nueva. Toca para actualizar'; b.onclick = () => location.reload(); document.body.append(b); });
  navigator.serviceWorker.register('sw.js').then((r) => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
}
