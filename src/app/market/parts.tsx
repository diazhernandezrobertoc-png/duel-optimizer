import React, { useEffect, useMemo, useState } from 'react';
import type { Card } from '../../core/types';
import { displayName, fold, cardmarketUrl } from '../../core/cards';
import { Img } from '../Extra';
import { KINDS, type Kind } from '../session';
import { ProfileForm } from '../community/Community';
import { CONDITION, EDITION, LANG, art, cents, euro, fmt, get, post, rarity, type Offer, type Print, type PrintInfo, type Trader } from './api';

export const Marks = ({ marks }: { marks: string | null }) => <>{marks?.split(',').map((k) => <span className="tag verified" key={k}>✓ {KINDS[k as Kind] ?? k}</span>)}</>;
/** Foto de la carta, del producto o, si no hay, su categoría. */
export const Pic = ({ o }: { o: { card: number; name: string; image?: number | null; category?: string } }) => (o.card ? <Img id={o.card} name={o.name} /> : <span className="art prod">{o.image ? <img src={`api/c/files/${o.image}`} alt={o.name} loading="lazy" /> : o.category}</span>);
export const ShopMark = ({ o }: { o: { shopName?: string | null; founder?: number | null } }) => (o.shopName ? <span className="tag verified">✓ Tienda{o.founder ? ' ★' : ''}</span> : null);
export const Specs = ({ p, edition, condition }: { p: PrintInfo; edition?: string; condition?: number }) => p.category ? <span className="specs"><em>{p.category}</em></span> : <span className="specs"><em>{rarity(p.rarity)}</em><span>{p.code || 'sin código'} · {LANG[p.lang] ?? p.lang}{edition ? ' · ' + EDITION[edition] : ''}</span><span>{p.setName}</span>{p.art && <span>{p.art}</span>}{condition ? <i className={'cond c' + condition}>{CONDITION[condition]}</i> : null}</span>;
export const Condition = ({ value, onChange }: { value: number; onChange: (n: number) => void }) => <div className="conds" role="group" aria-label="Estado de conservación">{[1, 2, 3, 4].map((n) => <button type="button" key={n} className={value === n ? 'on' : ''} aria-pressed={value === n} onClick={() => onChange(n)}>{CONDITION[n]}</button>)}</div>;
export function Stepper({ value, max, onChange, label }: { value: number; max: number; onChange: (n: number) => void; label: string }) {
  const [t, setT] = useState(String(value)); useEffect(() => setT(String(value)), [value]);
  const set = () => { const n = Math.min(max, Math.max(1, parseInt(t, 10) || value)); setT(String(n)); if (n !== value) onChange(n); };
  if (max > 999) return <div className="stepper"><button type="button" aria-label={'Menos ' + label} disabled={value <= 1} onClick={() => onChange(value - 1)}>−</button><input inputMode="numeric" aria-label={label} value={t} onChange={(e) => setT(e.target.value.replace(/\D/g, '').slice(0, 4))} onBlur={set} /><button type="button" aria-label={'Más ' + label} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button></div>;
  return <div className="stepper"><button type="button" aria-label={'Menos ' + label} disabled={value <= 1} onClick={() => onChange(value - 1)}>−</button><output aria-label={label}>{value}</output><button type="button" aria-label={'Más ' + label} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button></div>;
}
export const Money = ({ label, value, onChange }: { label: string; value: string; onChange: (s: string) => void }) => <label>{label}<span className="money"><input inputMode="decimal" aria-label={label} placeholder="0,00" value={value} onChange={(e) => onChange(e.target.value)} /><b>€</b></span></label>;

/** Tarjeta de un anuncio. */
export const OfferTile = ({ o, open }: { o: Offer; open: () => void }) => <button className="offer" onClick={open}><Pic o={o} />
  <b className="price">{euro(o.price)}</b><strong>{o.name}</strong><Specs p={o} edition={o.edition} condition={o.card ? o.condition : undefined} /><small>{o.qty} disp. · {o.shopName ?? o.username}</small><ShopMark o={o} /></button>;

/** Lo que falta para poder comprar o vender: perfil central y normas. */
export function Setup({ trader, reload }: { trader: Trader; reload: () => void }) {
  const [msg, setMsg] = useState('');
  if (trader.banned) return <p className="notice">No puedes operar en el Mercado. Motivo: {trader.banned}</p>;
  if (trader.username && trader.accepted) return null;
  return <section className="panel setup2"><h3>Antes de comprar o vender</h3>
    {!trader.username ? <><p className="mute">Elige tu nombre de duelista. Es el mismo perfil de la comunidad.</p><ProfileForm done={reload} /></>
      : <><ul><li>La app pone en contacto a las personas: <b>no cobra, no guarda dinero, no envía ni garantiza las cartas</b>.</li><li>Publica solo cartas auténticas que tengas, con su versión y estado reales.</li><li>Si eres menor de 18 años, necesitas el permiso de tu padre, madre o tutor para comprar o vender.</li><li>Si vendes como tienda o negocio, cumple tus obligaciones legales y fiscales.</li><li>No envíes claves ni datos de tarjetas por el chat. Si quedáis en persona, hacedlo en un sitio público.</li></ul>
        <button className="gold big" onClick={async () => { const r = await post('accept', {}); if (r.ok) reload(); else setMsg(r.error); }}>Lo acepto</button></>}
    {msg && <p role="alert" className="warn">{msg}</p>}</section>;
}

/** Busca por nombre, código, expansión o arquetipo. */
export function CardSearch({ cards, onPick }: { cards: Card[]; onPick: (c: Card) => void }) {
  const [q, setQ] = useState('');
  const found = useMemo(() => {
    const t = fold(q.trim()); if (t.length < 3) return [];
    const a: Card[] = [], b: Card[] = [];
    for (const c of cards) { if (fold(c.name).includes(t) || fold(c.nameEs ?? '').includes(t)) a.push(c); else if (b.length < 30 && (c.archetypes.some((x) => fold(x) === t) || c.sets.some((s) => fold(s.code ?? '').startsWith(t) || fold(s.name ?? '').includes(t)))) b.push(c); }
    return [...a.sort((x, y) => Number(fold(displayName(y)) === t) - Number(fold(displayName(x)) === t) || displayName(x).length - displayName(y).length), ...b].slice(0, 12);
  }, [q, cards]);
  return <><input type="search" aria-label="Buscar carta para tu colección" placeholder="Nombre, código, expansión o arquetipo" value={q} onChange={(e) => setQ(e.target.value)} />
    {found.map((c) => <button key={c.id} className="hit pickcard" onClick={() => { onPick(c); setQ(''); }}><Img id={c.id} name={displayName(c)} /><span><b>{displayName(c)}</b><small>{c.name}</small></span></button>)}</>;
}

/** Todas las versiones documentadas de una carta, con filtros. */
export function PrintList({ card, pick, onPick, own }: { card: number; pick?: string; onPick: (p: Print, info: PrintInfo) => void; own?: (p: Print) => React.ReactNode }) {
  const [data, setData] = useState<{ name: string; nameEn: string; prints: Print[] }>(), [err, setErr] = useState(''), [lang, setLang] = useState(''), [rar, setRar] = useState(''), [n, setN] = useState(12);
  useEffect(() => { get<any>('prints/' + card).then((r) => { if (!r.ok) return setErr(r.error); setData(r.ok); setLang(r.ok.prints.some((p: Print) => p.lang === 'es') ? 'es' : ''); }); }, [card]);
  if (err) return <p className="warn">{err}</p>; if (!data) return <p className="mute">Buscando versiones…</p>;
  const all = data.prints.filter((p) => !lang || p.lang === lang), rars = [...new Set(all.map((p) => p.rarity))].sort(), list = all.filter((p) => !rar || p.rarity === rar);
  return <div className="prints"><div className="filters"><select aria-label="Idioma" value={lang} onChange={(e) => { setLang(e.target.value); setRar(''); }}><option value="">Todos los idiomas</option>{[...new Set(data.prints.map((p) => p.lang))].map((l) => <option key={l} value={l}>{LANG[l] ?? l}</option>)}</select>
    <select aria-label="Rareza" value={rar} onChange={(e) => setRar(e.target.value)}><option value="">Todas las rarezas</option>{rars.map((r) => <option key={r} value={r}>{rarity(r)}</option>)}</select></div>
    {list.slice(0, n).map((p) => <button key={p.id} className={'printrow' + (pick === p.id ? ' on' : '')} aria-pressed={pick === p.id} onClick={() => onPick(p, { ...p, name: data.name, nameEn: data.nameEn })}><Specs p={{ ...p, name: '', nameEn: '' }} /><small>{art(p.art)}{p.status === 'verificada' ? ' · ✓ verificada' : p.trust === 'baja' ? ' · dato sin confirmar' : ''}</small>{own?.(p)}</button>)}
    {!list.length && <p className="mute">No hay versiones documentadas con esos filtros.</p>}{list.length > n && <button className="wide" onClick={() => setN(n + 20)}>Ver más versiones ({list.length - n})</button>}</div>;
}
export const references = (name: string) => cardmarketUrl(name);
export { cents, euro, fmt };
