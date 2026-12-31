import React, { useEffect, useMemo, useState } from 'react';
import type { Card, Deck, Owned, Combo, Step, Result, Role } from '../core/types';
import { displayName, search } from '../core/cards';
import * as D from '../core/deck';
import { analyze, searchLinks, suggestRoles, ROLES } from '../core/analyze';
import { candidates, validateChanges, applyChange, mathSuggestions, type Change } from '../core/optimize';
import { get, put, type Item } from './db';
import { buildDeck } from '../core/builder';

export const pct = (x: number) => (x * 100).toFixed(1) + ' %';
const uid = () => crypto.randomUUID();
export function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, set] = useState<T>(initial);
  useEffect(() => { get<T>(key).then((x) => x !== undefined && set(x)).catch(() => {}); }, [key]);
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

export function Optimizer({ deck, byId, update, cards }: P & { cards: Card[] }) {
  const [goal, setGoal] = useState('Mejora la consistencia'), [only, setOnly] = useState(false), [keep, setKeep] = useState<number[]>([]);
  const [changes, setChanges] = useState<Change[]>([]), [state, setState] = useState('');
  const [owned] = useStored<Owned[]>('coleccion', []), [session] = useStored<{ token: string } | null>('sesion', null);
  const math = useMemo(() => mathSuggestions(deck, byId), [deck, byId]);
  useEffect(() => { setChanges([]); setState(''); }, [deck.id]);
  async function ask() {
    setState('Analizando…'); setChanges([]);
    const have = only ? new Set(owned.filter((o) => o.qty > 0).map((o) => o.id)) : undefined;
    const pool = candidates(deck, byId, cards, have);
    if (!pool.length) return setState('No hay candidatas relacionadas' + (only ? ' en tu colección.' : '.'));
    const line = (c: Card) => `${c.id} | ${c.name} | ${c.desc.slice(0, 220)}`;
    const list = [...new Set(deck.main)].map((i) => `${deck.main.filter((x) => x === i).length}x ${byId.get(i) ? line(byId.get(i)!) : i}${keep.includes(i) ? ' [CONSERVAR]' : ''}`).join('\n');
    try {
      const r = await fetch('/api/ai', { method: 'POST', headers: { authorization: 'Bearer ' + session?.token }, body: JSON.stringify({ goal, deck: list, pool: pool.map(line).join('\n') }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      const valid = validateChanges(j.changes, deck, byId, pool, keep);
      setChanges(valid); setState(valid.length ? '' : 'La IA no propuso ningún cambio válido.');
    } catch (e) { setState('No se pudo consultar la IA: ' + (e as Error).message); }
  }
  return <>
    <div className="panel"><h3>Cálculo exacto</h3>
      {!math.length && <p><small>Necesita 40 cartas en el Main y algún starter marcado.</small></p>}
      {math.map((m) => <p key={m.id}>Otra copia de <b>{nameOf(byId, m.id)}</b>: abrir starter pasa de {pct(m.before)} a {pct(m.swap)} si sustituye una carta, o a {pct(m.grow)} si amplía el mazo.</p>)}</div>
    <div className="panel"><h3>Asistente con IA</h3>
      <select value={goal} onChange={(e) => setGoal(e.target.value)}>{['Haz este mazo más competitivo', 'Mejora la consistencia', 'Optimiza el primer turno', 'Mejora el segundo turno', 'Reduce cartas muertas', 'Refuerza contra interrupciones', 'Mejora la recuperación', 'Añade protección'].map((g) => <option key={g}>{g}</option>)}</select>
      <label><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Solo con mi colección</label>
      <details><summary>Cartas que quiero conservar ({keep.length})</summary>{[...new Set(deck.main)].map((i) => <label className="line" key={i}><input type="checkbox" checked={keep.includes(i)} onChange={(e) => setKeep(e.target.checked ? [...keep, i] : keep.filter((x) => x !== i))} /> {nameOf(byId, i)}</label>)}</details>
      {session ? <button className="gold" disabled={deck.main.length < 10} onClick={ask}>Pedir propuestas</button> : <p>Inicia sesión en «Más → Cuenta» para usar la IA.</p>}
      {state && <p>{state}</p>}
      <p><small>Las explicaciones las redacta una IA y pueden equivocarse. Solo puede proponer cartas reales y legales; nada cambia sin que aceptes.</small></p></div>
    {changes.map((c, i) => <div className="panel" key={i}>
      <p><b>{c.remove === null ? 'Añadir' : `Quitar ${c.qty}× ${nameOf(byId, c.remove)} y añadir`} {c.qty}× {nameOf(byId, c.add)}</b></p>
      <p>Motivo: {c.reason}<br />Sinergia: {c.synergy}<br />Ventajas: {c.pros}<br />Inconvenientes: {c.cons}<br />Efecto en la consistencia: {c.effect}</p>
      <div className="row"><button className="gold" onClick={() => { const ok = validateChanges([c], deck, byId, cards, keep); if (ok.length) { update(applyChange(deck, ok[0])); setChanges(changes.filter((_, j) => j !== i)); } else setState('Ese cambio ya no es posible.'); }}>Aceptar</button>
        <button onClick={() => setChanges(changes.filter((_, j) => j !== i))}>Rechazar</button></div></div>)}
  </>;
}

export function AutoDeck({ cards, byId, onCreate }: { cards: Card[]; byId: Map<number, Card>; onCreate: (d: Deck) => void }) {
  const [seeds, setSeeds] = useState<Card[]>([]), [out, setOut] = useState<ReturnType<typeof buildDeck>>();
  return <details className="panel"><summary>✨ Crear un mazo a partir de cartas</summary>
    <Picker cards={cards} label="Elige hasta 4 cartas…" onPick={(c) => { setOut(undefined); if (seeds.length < 4 && !seeds.some((s) => s.id === c.id)) setSeeds([...seeds, c]); }} />
    <div className="chips">{seeds.map((s) => <button key={s.id} onClick={() => { setOut(undefined); setSeeds(seeds.filter((x) => x.id !== s.id)); }}>{displayName(s)} ✕</button>)}</div>
    <button className="gold" disabled={!seeds.length} onClick={async () => setOut(buildDeck(seeds, cards, (await get<Result[]>('meta')) ?? []))}>Montar mazo</button>
    {out && <><p><b>Main {out.deck.main.length} · Extra {out.deck.extra.length}</b> · {out.engine} cartas del motor</p>
      {out.deck.main.length < 40 && <p className="warn">No hay suficientes cartas relacionadas: complétalo a mano hasta 40.</p>}
      <button className="gold" onClick={() => { onCreate(out.deck); setOut(undefined); setSeeds([]); }}>Guardar como mazo nuevo</button>
      {out.picks.map((p) => <p key={p.id}><b>{p.qty}× {nameOf(byId, p.id)}</b> <span className="tag">{p.zone.toUpperCase()}</span><br /><small>{p.reason}</small></p>)}</>}
    <p><small>Es un borrador legal basado en el texto de las cartas, no un mazo probado en torneo. Después puedes pedir mejoras a la IA en «Analizar → Optimizador».</small></p>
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
  const [list, setList] = useStored<Result[]>('meta', []);
  const [f, setF] = useState({ tournament: '', date: '', place: '', archetype: '', source: '' });
  const [deckFile, setDeckFile] = useState<Deck>(), [msg, setMsg] = useState('');
  const [a, setA] = useState(''), [b, setB] = useState('');
  const count = list.reduce<Record<string, number>>((m, r) => ({ ...m, [r.archetype]: (m[r.archetype] ?? 0) + 1 }), {});
  const usage = (z: 'main' | 'side') => { const m = new Map<number, number>(); for (const r of list) for (const id of new Set(r[z])) m.set(id, (m.get(id) ?? 0) + 1); return [...m].sort((x, y) => y[1] - x[1]).slice(0, 15); };
  const diff = () => { const x = list.find((r) => r.id === a), y = list.find((r) => r.id === b); if (!x || !y) return null;
    const ids = new Set([...x.main, ...y.main]); return [...ids].map((id) => [id, x.main.filter((i) => i === id).length, y.main.filter((i) => i === id).length]).filter((r) => r[1] !== r[2]); };
  return <>
    <div className="panel"><h3>Registrar un resultado</h3><p><small>No hay una fuente autorizada y automática de resultados. Solo aparece lo que registres, con su enlace de origen.</small></p>
      {(['tournament', 'date', 'place', 'archetype', 'source'] as const).map((k) => <input key={k} type={k === 'date' ? 'date' : 'text'} aria-label={k} placeholder={{ tournament: 'Torneo', date: 'Fecha', place: 'Puesto', archetype: 'Arquetipo', source: 'Enlace a la fuente (https://…)' }[k]} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />)}
      <label className="btn">Lista YDK (opcional)<input type="file" hidden accept=".ydk" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setDeckFile(D.fromYdk(await file.text(), byId).deck); e.target.value = ''; }} /></label>
      {deckFile && <small> {deckFile.main.length} + {deckFile.extra.length} + {deckFile.side.length} cartas</small>}
      <button className="gold" onClick={() => { if (!f.tournament || !f.date || !f.archetype || !/^https:\/\/\S+$/.test(f.source)) return setMsg('Faltan torneo, fecha, arquetipo o un enlace https válido.');
        setList([{ ...f, id: uid(), main: deckFile?.main ?? [], extra: deckFile?.extra ?? [], side: deckFile?.side ?? [] }, ...list]); setDeckFile(undefined); setMsg('Guardado.'); }}>Guardar</button>{msg && <p>{msg}</p>}</div>
    {!list.length ? <p>No hay datos de torneos todavía.</p> : <>
      <div className="panel"><h3>Frecuencia ({list.length} resultados)</h3><Bars data={count} /></div>
      <div className="panel"><h3>Cartas más usadas</h3>{usage('main').map(([id, n]) => <p key={id}>{nameOf(byId, id)}: {n} listas</p>)}<h3>Side Deck habitual</h3>{usage('side').map(([id, n]) => <p key={id}>{nameOf(byId, id)}: {n} listas</p>)}</div>
      <div className="panel"><h3>Comparar dos listas</h3>{[[a, setA], [b, setB]].map(([v, s]: any, i) => <select key={i} value={v} onChange={(e) => s(e.target.value)}><option value="">Elige lista {i + 1}</option>{list.filter((r) => r.main.length).map((r) => <option key={r.id} value={r.id}>{r.archetype} · {r.tournament} · {r.date}</option>)}</select>)}
        {diff()?.map(([id, x, y]) => <p key={id}>{nameOf(byId, id)}: {x} → {y}</p>)}</div>
      {list.map((r) => <div className="panel" key={r.id}><b>{r.archetype}</b> · {r.place}<p><small>{r.tournament} · {r.date}</small></p><div className="row"><a href={r.source} target="_blank" rel="noreferrer">Fuente</a><button className="warn" onClick={() => setList(list.filter((x) => x.id !== r.id))}>Borrar</button></div></div>)}
    </>}
  </>;
}

async function stretch(user: string, password: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('duel-optimizer:' + user.toLowerCase()), iterations: 210000 }, key, 256);
  return [...new Uint8Array(bits)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const KEYS = ['decks', 'coleccion', 'compra', 'combos', 'meta'];
export function Account() {
  const [s, setS] = useStored<{ token: string; user: string; version: number } | null>('sesion', null);
  const [user, setUser] = useState(''), [password, setPassword] = useState(''), [msg, setMsg] = useState('');
  const req = async (path: string, method: string, body?: unknown, token?: string) => {
    const r = await fetch(path, { method, body: body ? JSON.stringify(body) : undefined, headers: token ? { authorization: 'Bearer ' + token } : {} });
    return { status: r.status, j: await r.json().catch(() => ({ error: 'Sin conexión con el servidor.' })) };
  };
  const enter = async (path: string) => { try { if (password.length < 8) return setMsg('La contraseña necesita al menos 8 caracteres.'); const { status, j } = await req(path, 'POST', { user, password: await stretch(user, password) }); if (status !== 200) return setMsg(j.error); setS({ token: j.token, user: j.user, version: -1 }); setPassword(''); setMsg(''); } catch { setMsg('Sin conexión.'); } };
  const upload = async (force: boolean) => {
    const data: Record<string, unknown> = {}; for (const k of KEYS) data[k] = (await get(k)) ?? [];
    let version = s!.version;
    if (force) version = (await req('/api/sync', 'GET', undefined, s!.token)).j.version;
    const { status, j } = await req('/api/sync', 'PUT', { version: Math.max(0, version), data }, s!.token);
    if (status === 409) return confirm('La nube tiene cambios de otro dispositivo. ¿Sustituirlos por los de este?') ? upload(true) : setMsg('No se ha subido nada.');
    if (status !== 200) return setMsg(j.error);
    setS({ ...s!, version: j.version }); setMsg('Datos guardados en la nube.');
  };
  const download = async () => {
    const { status, j } = await req('/api/sync', 'GET', undefined, s!.token);
    if (status !== 200) return setMsg(j.error);
    if (!j.data) return setMsg('Todavía no hay datos en la nube.');
    if (!confirm('Se sustituirán los datos de este dispositivo por los de la nube.')) return;
    for (const k of KEYS) if (Array.isArray(j.data[k])) await put(k, j.data[k]);
    await put('sesion', { ...s!, version: j.version }); location.reload();
  };
  return <div className="panel"><h2>Cuenta</h2>
    {s ? <><p>Sesión de <b>{s.user}</b></p><div className="row wrap"><button className="gold" onClick={() => upload(false)}>Subir a la nube</button><button onClick={download}>Bajar de la nube</button><button onClick={() => setS(null)}>Cerrar sesión</button></div></>
      : <><input placeholder="Usuario" autoCapitalize="none" value={user} onChange={(e) => setUser(e.target.value)} /><input type="password" placeholder="Contraseña (mínimo 8)" value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="row"><button className="gold" onClick={() => enter('/api/login')}>Entrar</button><button onClick={() => enter('/api/register')}>Crear cuenta</button></div>
        <p><small>No hay recuperación de contraseña: guárdala bien.</small></p></>}
    {msg && <p>{msg}</p>}</div>;
}
