import React, { useEffect, useMemo, useState } from 'react';
import type { Card, Deck, Owned, Combo, Step, Result, Role } from '../core/types';
import { displayName, search } from '../core/cards';
import * as D from '../core/deck';
import { analyze, searchLinks, suggestRoles, ROLES } from '../core/analyze';
import { mathSuggestions } from '../core/optimize';
import { advise, type Advice } from '../core/advisor';
import { get, put, wipe, type Item } from './db';
import { syncNow, syncState } from './sync';
import { buildDeck } from '../core/builder';
import { req, stretch, day, left, ROLE, KINDS, BADGE_STATE, type Me, type Greeting, type Kind } from './session';
import { GREETING } from './Home';
import { logout } from './Auth';

export const pct = (x: number) => (x * 100).toFixed(1) + ' %';
const uid = () => crypto.randomUUID();
export function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, set] = useState<T>(initial);
  useEffect(() => {
    const load = () => { get<T>(key).then((x) => x !== undefined && set(x)).catch(() => {}); };
    load(); window.addEventListener('duel-datos', load);
    return () => window.removeEventListener('duel-datos', load);
  }, [key]);
  return [v, (x: T) => { set(x); put(key, x).catch(() => alert('No se pudo guardar.')); }];
}
export function Tabs<T extends string>({ items, value, onChange }: { items: [T, string][]; value: T; onChange: (v: T) => void }) {
  return <div className="chips">{items.map(([k, l]) => <button key={k} className={k === value ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>)}</div>;
}
export function Picker({ cards, onPick, label }: { cards: Card[]; onPick: (c: Card) => void; label: string }) {
  const [q, setQ] = useState('');
  const found = q.length > 1 ? search(cards, { q }, 8) : [];
  return <><input placeholder={label} value={q} onChange={(e) => setQ(e.target.value)} />
    {found.map((c) => <button key={c.id} className="hit" onClick={() => { onPick(c); setQ(''); }}>{displayName(c)}</button>)}</>;
}
const Bars = ({ data }: { data: Record<string, number> }) => {
  const max = Math.max(1, ...Object.values(data));
  return <>{Object.entries(data).sort().map(([k, v]) => <div className="bar" key={k}><span>{k}</span><i style={{ width: `${(v / max) * 55}%` }} /><b>{v}</b></div>)}</>;
};

export function useMeta(): Result[] {
  const [mine] = useStored<Result[]>('meta', []), [base, setBase] = useState<Result[]>([]);
  useEffect(() => { fetch('data/meta.json').then((r) => (r.ok ? r.json() : [])).then(setBase).catch(() => {}); }, []);
  return useMemo(() => [...base, ...mine.filter((r) => r.main.length)], [base, mine]);
}
export const Img = ({ id, name }: { id: number; name: string }) => {
  const [bad, setBad] = useState(false);
  return bad ? <span className="art ph">{name}</span> : <img className="art" loading="lazy" alt={name} src={`img/${id}.jpg`} onError={() => setBad(true)} />;
};

type P = { deck: Deck; byId: Map<number, Card>; update: (d: Deck) => void };
const nameOf = (byId: Map<number, Card>, id: number) => { const c = byId.get(id); return c ? displayName(c) : String(id); };

export function Analyzer({ deck, byId, update }: P) {
  const a = useMemo(() => analyze(deck, byId), [deck, byId]);
  const suggest = () => {
    const roles = { ...deck.roles };
    for (const id of new Set(deck.main)) { const c = byId.get(id); if (c && !roles[id]?.length) roles[id] = suggestRoles(c) as Role[]; }
    update({ ...deck, roles });
  };
  if (deck.main.length < 8) return <p>Añade al menos 8 cartas al Main Deck.</p>;
  return <>
    <div className="panel"><h3>Funciones</h3><p><small>{a.unmarked.length} cartas sin función. La sugerencia se basa en patrones del texto: revísala en «Manos».</small></p>
      <button className="gold" onClick={suggest}>Sugerir funciones</button></div>
    <div className="panel"><h3>Puntuaciones</h3>{a.scores.map((s) => <div key={s.name}><div className="bar"><span>{s.name}</span><i style={{ width: `${s.value * 55}%` }} /><b>{pct(s.value)}</b></div><small>{s.formula}</small></div>)}
      <p><small>Probabilidades exactas según las funciones marcadas. No miden el nivel del rival ni la calidad de las jugadas.</small></p></div>
    <div className="panel"><h3>Distribución</h3><Bars data={a.kinds} /><h3>Curva de niveles</h3><Bars data={a.levels} /><h3>Extra Deck</h3><Bars data={a.extra} /></div>
    <div className="panel"><h3>Posibles cartas situacionales</h3>{a.situational.length ? a.situational.map((c) => <p key={c.id}>{displayName(c)}</p>) : <p>Ninguna detectada.</p>}
      <p><small>Cartas cuyo texto empieza con «If you control…».</small></p></div>
  </>;
}

export function Combos({ deck, byId, cards }: P & { cards: Card[] }) {
  const links = useMemo(() => searchLinks(deck, byId), [deck, byId]);
  const [combos, setCombos] = useStored<Combo[]>('combos', []);
  const save = (c: Combo) => setCombos(combos.map((x) => (x.id === c.id ? c : x)));
  return <>
    <div className="panel"><h3>Búsquedas posibles en este mazo</h3><p><small>Detectadas en el texto de cada carta. Comprueba costes y condiciones: no son combos verificados.</small></p>
      {!links.length && <p>Ninguna detectada.</p>}
      {links.map((l, i) => <p key={i}><b>{displayName(l.from)}</b> → {displayName(l.to)}<br /><small>«{l.text}»</small></p>)}</div>
    <h3>Mis combos</h3>
    <button className="gold" onClick={() => setCombos([{ id: uid(), name: 'Combo nuevo', pieces: [], steps: [], board: '' }, ...combos])}>Nuevo combo</button>
    {combos.map((c) => <div className="panel" key={c.id}>
      <input aria-label="Nombre del combo" value={c.name} onChange={(e) => save({ ...c, name: e.target.value })} />
      <span className="tag">Anotado por ti · sin verificar</span>
      {c.steps.map((s, i) => <div className="step" key={i}><b>{i + 1}. {nameOf(byId, s.card)}</b>
        {([['action', 'Acción'], ['zone', 'Zona de destino'], ['needs', 'Requisitos'], ['result', 'Resultado']] as [keyof Step, string][]).map(([k, l]) =>
          <input key={k} placeholder={l} value={s[k] as string} onChange={(e) => save({ ...c, steps: c.steps.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} />)}
        <button onClick={() => save({ ...c, steps: c.steps.filter((_, j) => j !== i) })}>Quitar paso</button></div>)}
      <Picker cards={cards} label="Añadir paso: busca la carta" onPick={(x) => save({ ...c, pieces: [...new Set([...c.pieces, x.id])], steps: [...c.steps, { card: x.id, action: '', zone: '', needs: '', result: '' }] })} />
      <input placeholder="Campo final y secuencia si te interrumpen" value={c.board} onChange={(e) => save({ ...c, board: e.target.value })} />
      <button className="warn" onClick={() => confirm('¿Borrar combo?') && setCombos(combos.filter((x) => x.id !== c.id))}>Borrar</button>
    </div>)}
  </>;
}

/** Los arquetipos más repetidos del mazo (o sus dos primeras cartas) para buscar fuera. */
function uniqueArch(deck: Deck, byId: Map<number, Card>) {
  const n = new Map<string, number>();
  for (const id of deck.main) for (const a of byId.get(id)?.archetypes ?? []) n.set(a, (n.get(a) ?? 0) + 1);
  const top = [...n].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([a]) => a);
  return top.length ? top : deck.main.slice(0, 2).map((id) => byId.get(id)?.name ?? '').filter(Boolean);
}

export function Optimizer({ deck, byId, update, cards }: P & { cards: Card[] }) {
  const meta = useMeta();
  const a = useMemo(() => (deck.main.length >= 5 ? advise(deck, byId, cards, meta) : undefined), [deck, byId, cards, meta]);
  const math = useMemo(() => mathSuggestions(deck, byId), [deck, byId]);
  const [msg, setMsg] = useState('');
  const add = (x: Advice) => { const c = byId.get(x.id)!; let d = deck; for (let i = 0; i < x.qty; i++) d = D.add(d, c);
    if (d === deck) return setMsg(D.addError(deck, c, D.zoneFor(c)) ?? ''); update(d); setMsg(`Añadida: ${displayName(c)}`); };
  const drop = (x: Advice) => { let d = deck; for (let i = 0; i < x.qty; i++) d = D.remove(d, x.id, 'main'); update(d); setMsg(''); };
  if (!a) return <p>Añade al menos 5 cartas al Main Deck.</p>;
  const row = (x: Advice, kind: 'add' | 'drop') => <div className={'advice ' + kind} key={kind + x.id}><Img id={x.id} name={nameOf(byId, x.id)} />
    <div><b>{kind === 'add' ? '+' : '−'}{x.qty} {nameOf(byId, x.id)}</b><small>{x.reason}</small>
      <button className={kind === 'add' ? 'gold' : ''} onClick={() => (kind === 'add' ? add(x) : drop(x))}>{kind === 'add' ? 'Añadir' : 'Quitar'}</button></div></div>;
  const m = a.matched[0];
  return <>
    <div className="banner">{m ? <><small>Comparado con el meta</small><h3>{m.archetype}</h3><p>{a.matched.length} lista(s) del {m.tournament} · {m.date}</p>
      {a.matched.map((r) => <a key={r.id} href={r.source} target="_blank" rel="noreferrer">{r.place}</a>)}</>
      : <><small>Sin lista parecida en el meta</small><h3>Por interacciones</h3><p>Tu motor no aparece en las {meta.length} listas disponibles. Los consejos salen del texto y el arquetipo de tus cartas, y de las genéricas que sí se juegan.</p></>}</div>
    {msg && <p className="notice">{msg}</p>}
    <h2>Conviene añadir</h2>{a.adds.length ? a.adds.map((x) => row(x, 'add')) : <p>Tu mazo ya lleva lo que juegan las listas comparadas.</p>}
    <h2>Candidatas a salir</h2>{a.removes.length ? a.removes.map((x) => row(x, 'drop')) : <p>No recomiendo quitar ninguna carta: todas tienen una interacción o función detectada.</p>}
    {!!math.length && <div className="panel"><h3>Probabilidades</h3>{math.map((x) => <p key={x.id}>Otra copia de <b>{nameOf(byId, x.id)}</b>: abrir starter pasa de {pct(x.before)} a {pct(x.swap)}.</p>)}</div>}
    <div className="panel"><h3>Buscar este mazo en internet</h3>
      {uniqueArch(deck, byId).map((q) => <p key={q}><a href={`https://duckduckgo.com/?q=${encodeURIComponent(`Yu-Gi-Oh TCG ${q} meta decklist`)}`} target="_blank" rel="noreferrer">Listas actuales de {q}</a></p>)}</div>
    <p><small>Consejos calculados a partir de listas publicadas y del texto de las cartas. No sustituyen probar el mazo.</small></p>
  </>;
}

export function AutoDeck({ cards, byId, onCreate }: { cards: Card[]; byId: Map<number, Card>; onCreate: (d: Deck) => void }) {
  const meta = useMeta(), [seeds, setSeeds] = useState<Card[]>([]), [out, setOut] = useState<ReturnType<typeof buildDeck>>();
  return <details className="panel"><summary>✨ Crear un mazo a partir de cartas</summary>
    <Picker cards={cards} label="Elige hasta 4 cartas…" onPick={(c) => { setOut(undefined); if (seeds.length < 4 && !seeds.some((s) => s.id === c.id)) setSeeds([...seeds, c]); }} />
    <div className="chips">{seeds.map((s) => <button key={s.id} onClick={() => { setOut(undefined); setSeeds(seeds.filter((x) => x.id !== s.id)); }}>{displayName(s)} ✕</button>)}</div>
    <button className="gold" disabled={!seeds.length} onClick={() => setOut(buildDeck(seeds, cards, meta))}>Montar mazo</button>
    {out && <><p><b>Main {out.deck.main.length} · Extra {out.deck.extra.length}</b> · {out.real ? `lista real: ${out.real.archetype}, ${out.real.place} ${out.real.tournament}` : `${out.engine} cartas del motor`}</p>
      {out.deck.main.length < 40 && <p className="warn">No hay suficientes cartas relacionadas: complétalo a mano hasta 40.</p>}
      <button className="gold" onClick={() => { onCreate(out.deck); setOut(undefined); setSeeds([]); }}>Guardar como mazo nuevo</button>
      {out.picks.map((p) => <div className="advice" key={p.zone + p.id}><Img id={p.id} name={nameOf(byId, p.id)} /><div><b>{p.qty}× {nameOf(byId, p.id)}</b> <span className="tag">{p.zone.toUpperCase()}</span><small>{p.reason}</small></div></div>)}</>}
    <p><small>Si tus cartas están en una lista real del meta, se copia esa lista; si no, es un borrador basado en las interacciones. Después puedes revisar consejos en «Analizar → Consejos».</small></p>
  </details>;
}

export function Collection({ deck, byId, cards, onBuy }: { deck: Deck; byId: Map<number, Card>; cards: Card[]; onBuy: (l: Omit<Item, 'key' | 'done'>[]) => void }) {
  const [owned, setOwned] = useStored<Owned[]>('coleccion', []);
  const add = (c: Card) => { const s = c.sets.find((x) => x.lang === 'es') ?? c.sets[0]; push({ id: c.id, code: s?.code ?? '', rarity: s?.rarity ?? '', lang: s?.lang ?? 'es', condition: 'NM', qty: 1, wanted: 0 }); };
  const push = (o: Omit<Owned, 'key'>) => { const key = [o.id, o.code, o.rarity, o.lang, o.condition].join('|'), i = owned.findIndex((x) => x.key === key);
    setOwned(i < 0 ? [{ ...o, key }, ...owned] : owned.map((x, j) => (j === i ? { ...x, qty: x.qty + o.qty } : x))); };
  const patch = (key: string, p: Partial<Owned>) => setOwned(owned.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const need = new Map<number, number>(); for (const id of [...deck.main, ...deck.extra, ...deck.side]) need.set(id, (need.get(id) ?? 0) + 1);
  const missing = [...need].map(([id, n]) => ({ id, qty: n - owned.filter((o) => o.id === id).reduce((s, o) => s + o.qty, 0) })).filter((x) => x.qty > 0);
  const csv = () => ['id;codigo;rareza;idioma;estado;cantidad;deseadas;nombre', ...owned.map((o) => [o.id, o.code, o.rarity, o.lang, o.condition, o.qty, o.wanted, nameOf(byId, o.id)].join(';'))].join('\n');
  async function load(f: File) {
    const next = new Map(owned.map((o) => [o.key, o])); let bad = 0;
    for (const l of (await f.text()).split(/\r?\n/).slice(1).filter(Boolean)) {
      const [id, code, rarity, lang, condition, qty, wanted] = l.split(';');
      if (!byId.has(+id) || !(+qty >= 0)) { bad++; continue; }
      const key = [+id, code, rarity, lang, condition].join('|');
      next.set(key, { key, id: +id, code, rarity, lang, condition, qty: Math.trunc(+qty), wanted: Math.trunc(+wanted) || 0 });
    }
    setOwned([...next.values()]); if (bad) alert(`${bad} líneas omitidas.`);
  }
  return <>
    <Picker cards={cards} label="Añadir carta a mi colección…" onPick={add} />
    <div className="row wrap"><button disabled={!owned.length} onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv()])); a.download = 'coleccion.csv'; a.click(); }}>Exportar</button>
      <label className="btn">Importar<input type="file" hidden accept=".csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = ''; }} /></label></div>
    <div className="panel"><h3>Faltan para «{deck.name}»: {missing.reduce((s, x) => s + x.qty, 0)}</h3>
      {missing.map((m) => <p key={m.id}>{m.qty}× {nameOf(byId, m.id)}</p>)}
      {!!missing.length && <button className="gold" onClick={() => onBuy(missing.map((m) => ({ ...m, lang: 'es', edition: 'Cualquier edición' })))}>Pasar a la lista de compra</button>}</div>
    {!owned.length && <p>Tu colección está vacía.</p>}
    {owned.map((o) => { const c = byId.get(o.id); return <div className="panel" key={o.key}><b>{o.qty}× {nameOf(byId, o.id)}</b>
      <select aria-label="Impresión" value={[o.code, o.rarity, o.lang].join('~')} onChange={(e) => { const [code, rarity, lang] = e.target.value.split('~'); patch(o.key, { code, rarity, lang }); }}>
        {c?.sets.map((s, i) => <option key={i} value={[s.code, s.rarity, s.lang].join('~')}>{s.lang.toUpperCase()} · {s.code} · {s.rarity}</option>)}</select>
      <select aria-label="Conservación" value={o.condition} onChange={(e) => patch(o.key, { condition: e.target.value })}>{['MT', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO'].map((x) => <option key={x}>{x}</option>)}</select>
      <div className="row"><button onClick={() => patch(o.key, { qty: Math.max(0, o.qty - 1) })}>−</button><button onClick={() => patch(o.key, { qty: o.qty + 1 })}>+</button>
        <button className={o.wanted ? 'on' : ''} onClick={() => patch(o.key, { wanted: o.wanted ? 0 : 1 })}>La quiero comprar</button>
        <button className="warn" onClick={() => setOwned(owned.filter((x) => x.key !== o.key))}>Quitar</button></div></div>; })}
  </>;
}

export function Meta({ byId }: { byId: Map<number, Card> }) {
  const [list, setList] = useStored<Result[]>('meta', []), all = useMeta(), base = all.filter((r) => r.player);
  const [f, setF] = useState({ tournament: '', date: '', place: '', archetype: '', source: '' });
  const [deckFile, setDeckFile] = useState<Deck>(), [msg, setMsg] = useState('');
  const [a, setA] = useState(''), [b, setB] = useState('');
  const count = list.reduce<Record<string, number>>((m, r) => ({ ...m, [r.archetype]: (m[r.archetype] ?? 0) + 1 }), {});
  const usage = (z: 'main' | 'side') => { const m = new Map<number, number>(); for (const r of list) for (const id of new Set(r[z])) m.set(id, (m.get(id) ?? 0) + 1); return [...m].sort((x, y) => y[1] - x[1]).slice(0, 15); };
  const diff = () => { const x = list.find((r) => r.id === a), y = list.find((r) => r.id === b); if (!x || !y) return null;
    const ids = new Set([...x.main, ...y.main]); return [...ids].map((id) => [id, x.main.filter((i) => i === id).length, y.main.filter((i) => i === id).length]).filter((r) => r[1] !== r[2]); };
  return <>
    <div className="panel"><h3>Registrar un resultado</h3><p><small>La app incluye el Top 8 del YCS Bolonia 2026. No se actualiza sola: puedes añadir más resultados con su enlace.</small></p>
      {(['tournament', 'date', 'place', 'archetype', 'source'] as const).map((k) => <input key={k} type={k === 'date' ? 'date' : 'text'} aria-label={k} placeholder={{ tournament: 'Torneo', date: 'Fecha', place: 'Puesto', archetype: 'Arquetipo', source: 'Enlace a la fuente (https://…)' }[k]} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />)}
      <label className="btn">Lista YDK (opcional)<input type="file" hidden accept=".ydk" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setDeckFile(D.fromYdk(await file.text(), byId).deck); e.target.value = ''; }} /></label>
      {deckFile && <small> {deckFile.main.length} + {deckFile.extra.length} + {deckFile.side.length} cartas</small>}
      <button className="gold" onClick={() => { if (!f.tournament || !f.date || !f.archetype || !/^https:\/\/\S+$/.test(f.source)) return setMsg('Faltan torneo, fecha, arquetipo o un enlace https válido.');
        setList([{ ...f, id: uid(), main: deckFile?.main ?? [], extra: deckFile?.extra ?? [], side: deckFile?.side ?? [] }, ...list]); setDeckFile(undefined); setMsg('Guardado.'); }}>Guardar</button>{msg && <p>{msg}</p>}</div>
    {base.map((r) => <div className="advice" key={r.id}><Img id={r.main.find((id) => byId.get(id)?.archetypes.length) ?? r.main[0]} name={r.archetype} /><div><b>{r.place} · {r.archetype}</b><small>{r.player} · {r.tournament} · {r.date}</small><a href={r.source} target="_blank" rel="noreferrer">Ver lista</a></div></div>)}
    {!list.length ? <p>No has registrado resultados propios.</p> : <>
      <div className="panel"><h3>Frecuencia ({list.length} resultados)</h3><Bars data={count} /></div>
      <div className="panel"><h3>Cartas más usadas</h3>{usage('main').map(([id, n]) => <p key={id}>{nameOf(byId, id)}: {n} listas</p>)}<h3>Side Deck habitual</h3>{usage('side').map(([id, n]) => <p key={id}>{nameOf(byId, id)}: {n} listas</p>)}</div>
      <div className="panel"><h3>Comparar dos listas</h3>{[[a, setA], [b, setB]].map(([v, s]: any, i) => <select key={i} value={v} onChange={(e) => s(e.target.value)}><option value="">Elige lista {i + 1}</option>{list.filter((r) => r.main.length).map((r) => <option key={r.id} value={r.id}>{r.archetype} · {r.tournament} · {r.date}</option>)}</select>)}
        {diff()?.map(([id, x, y]) => <p key={id}>{nameOf(byId, id)}: {x} → {y}</p>)}</div>
      {list.map((r) => <div className="panel" key={r.id}><b>{r.archetype}</b> · {r.place}<p><small>{r.tournament} · {r.date}</small></p><div className="row"><a href={r.source} target="_blank" rel="noreferrer">Fuente</a><button className="warn" onClick={() => setList(list.filter((x) => x.id !== r.id))}>Borrar</button></div></div>)}
    </>}
  </>;
}

const FIELDS: [keyof Greeting, string, number][] = [['top', 'Saludo', 30], ['name', 'Cómo quieres que te llame', 30], ['text', 'Mensaje', 140]];
function GreetingForm({ me, reload }: { me: Me; reload: () => void }) {
  const [form, setForm] = useState<Greeting>(me.greeting ?? {}), [msg, setMsg] = useState('');
  const fallback: Greeting = { ...GREETING, name: me.user.email.split('@')[0] };
  const save = async (g: Greeting) => {
    const r = await req('api/greeting', 'POST', g);
    if (r.status !== 200) return setMsg(r.j.error);
    setForm(g); setMsg('Saludo guardado.'); reload();
  };
  return <form className="panel" onSubmit={(e) => { e.preventDefault(); save(form); }}>
    <h3>Tu saludo en el inicio</h3>
    {FIELDS.map(([k, label, max]) => <label key={k}>{label}<input maxLength={max} placeholder={fallback[k]} value={form[k] ?? ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>)}
    <div className="row wrap"><button className="gold">Guardar saludo</button><button type="button" onClick={() => save({})}>Restablecer</button></div>
    {msg && <p role="status">{msg}</p>}
  </form>;
}

function Badges({ me, reload }: { me: Me; reload: () => void }) {
  const [kind, setKind] = useState<Kind | ''>(''), [about, setAbout] = useState(''), [msg, setMsg] = useState('');
  const send = async (body: object, ok: string) => { const r = await req('api/badges', 'POST', body); setMsg(r.status === 200 ? ok : r.j.error); if (r.status === 200) { setKind(''); setAbout(''); reload(); } };
  const mine = me.badges ?? [], free = (Object.keys(KINDS) as Kind[]).filter((k) => !mine.some((b) => b.kind === k && (b.status === 'pending' || b.status === 'verified')));
  return <div className="panel"><h3>Modalidades verificadas</h3><p className="mute">Puedes tener varias con esta misma cuenta. Se revisan a mano.</p>
    {mine.map((b) => <div className="mrow" key={b.kind}><span className="grow"><b>{KINDS[b.kind]}</b> <span className={'tag b-' + b.status}>{BADGE_STATE[b.status]}</span>{b.reason && <small><br />{b.reason}</small>}</span>
      {b.status === 'pending' && <button onClick={() => send({ kind: b.kind, cancel: true }, 'Solicitud retirada.')}>Retirar</button>}</div>)}
    {!!free.length && <><select aria-label="Modalidad" value={kind} onChange={(e) => setKind(e.target.value as Kind)}><option value="">Solicitar una modalidad…</option>{free.map((k) => <option key={k} value={k}>{KINDS[k]}</option>)}</select>
      {kind && <><textarea aria-label="Cómo se puede comprobar" maxLength={600} placeholder="Cómo se puede comprobar: nivel de juez, web de la tienda, canal… No escribas números de documentos." value={about} onChange={(e) => setAbout(e.target.value)} />
        <button className="gold" disabled={about.trim().length < 20} onClick={() => send({ kind, about }, 'Solicitud enviada.')}>Enviar solicitud</button></>}</>}
    {msg && <p role="status">{msg}</p>}</div>;
}
function DeleteAccount({ me }: { me: Me }) {
  const [pass, setPass] = useState(''), [msg, setMsg] = useState('');
  const go = async () => {
    if (!confirm('¿Borrar tu cuenta para siempre? No se puede deshacer.')) return;
    const r = await req('api/account/delete', 'POST', { password: await stretch(me.user.email, pass) });
    if (r.status !== 200) return setMsg(r.j.error);
    await wipe().catch(() => {}); await logout();
  };
  return <details className="panel"><summary>Borrar mi cuenta</summary><p>Se borran tu perfil, mazos, colección, combos, duelos, archivos y conversaciones privadas, también para la otra persona. Tus mensajes en comunidades quedan vacíos. Exporta antes lo que quieras conservar.</p>
    <input type="password" autoComplete="current-password" aria-label="Contraseña para borrar la cuenta" placeholder="Tu contraseña" value={pass} onChange={(e) => setPass(e.target.value)} />
    <button className="danger" disabled={pass.length < 8} onClick={go}>Borrar mi cuenta</button>{msg && <p role="alert" className="warn">{msg}</p>}</details>;
}

export function Account({ me, reload }: { me: Me; reload: () => void }) {
  const u = me.user;
  const [msg, setMsg] = useState(''), [old, setOld] = useState(''), [next, setNext] = useState('');
  const [cloud, setCloud] = useState(syncState()), [pass, setPass] = useState(''), [code, setCode] = useState('');
  useEffect(() => { const f = () => setCloud(syncState()); window.addEventListener('duel-estado', f); syncNow(); return () => window.removeEventListener('duel-estado', f); }, []);
  const recovery = async () => {
    const r = await req('api/recovery', 'POST', { password: await stretch(u.email, pass) });
    if (r.status !== 200) return setMsg(r.j.error);
    setPass(''); setCode(r.j.code); setMsg(''); reload();
  };
  const change = async () => {
    if (next.length < 8) return setMsg('La contraseña nueva necesita al menos 8 caracteres.');
    const r = await req('api/password', 'POST', { old: await stretch(u.email, old), next: await stretch(u.email, next) });
    if (r.status !== 200) return setMsg(r.j.error);
    setOld(''); setNext(''); setMsg('Contraseña cambiada.');
  };
  return <><div className="panel"><h2>Mi perfil</h2><p><b>{u.email}</b> <span className="tag">{ROLE[u.role]}</span></p>
    <p>{u.role === 'owner' || !u.expires ? 'Acceso permanente.' : `Acceso hasta el ${day(u.expires)} (${left(u.expires)}).`}</p>
    <p role="status">{{ guardado: '☁️ Todo guardado en la nube.', pendiente: '☁️ Guardando…', 'sin conexión': '☁️ Sin conexión: se guardará al volver.', error: '⚠️ No se ha podido guardar en la nube. ' + cloud.detail }[cloud.state]}</p>
    <p className="mute">Mazos, colección, compra y combos se guardan solos.</p>
    <div className="row wrap"><button onClick={() => syncNow()}>Sincronizar ahora</button><button onClick={logout}>Cerrar sesión</button></div></div>
    <div className="panel"><h3>Código de recuperación</h3>
      <p>{me.recovery ? 'Ya tienes un código. Si creas otro, el anterior deja de valer.' : '⚠️ Aún no tienes código. Sin él no podrás recuperar tu contraseña por tu cuenta.'}</p>
      {code ? <><p className="code">{code}</p><p className="mute">Apúntalo ahora en un lugar seguro. No se volverá a mostrar y sirve una sola vez.</p><button onClick={() => setCode('')}>Ya lo he guardado</button></>
        : <><input type="password" autoComplete="current-password" placeholder="Tu contraseña actual" value={pass} onChange={(e) => setPass(e.target.value)} /><button className="gold" disabled={pass.length < 8} onClick={recovery}>Crear código</button></>}</div>
    <Badges me={me} reload={reload} />
    <GreetingForm me={me} reload={reload} />
    <details className="panel"><summary>Cambiar contraseña</summary>
      <input type="password" placeholder="Contraseña actual" value={old} onChange={(e) => setOld(e.target.value)} />
      <input type="password" placeholder="Contraseña nueva" value={next} onChange={(e) => setNext(e.target.value)} />
      <button onClick={change}>Cambiar</button></details>
    {u.role !== 'owner' && <DeleteAccount me={me} />}
    {msg && <p className="notice">{msg}</p>}</>;
}
