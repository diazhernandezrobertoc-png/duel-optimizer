import React, { useEffect, useRef, useState } from 'react';
import * as A from '../core/arena';
import { get, put } from './db';
import { useStored } from './Extra';
import { day } from './session';

/** La pantalla no se apaga mientras se está en la arena (si el navegador lo permite). */
function useAwake() {
  useEffect(() => {
    let lock: any, gone = false;
    const ask = () => { if (document.visibilityState === 'visible') (navigator as any).wakeLock?.request('screen').then((l: any) => (gone ? l.release() : (lock = l))).catch(() => {}); };
    ask(); document.addEventListener('visibilitychange', ask);
    return () => { gone = true; document.removeEventListener('visibilitychange', ask); lock?.release().catch(() => {}); };
  }, []);
}
function useMedia(q: string) {
  const [v, set] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]);
  return v;
}
/** El marcador baja o sube contando, no de golpe. */
function useCount(target: number) {
  const [v, set] = useState(target), from = useRef(target);
  useEffect(() => {
    const a = from.current, t0 = performance.now();
    if (a === target || matchMedia('(prefers-reduced-motion: reduce)').matches) { from.current = target; set(target); return; }
    let id = requestAnimationFrame(function step(t) {
      const k = Math.min(1, Math.max(0, (t - t0) / 600)), x = Math.round(a + (target - a) * k);
      from.current = x; set(x);
      if (k < 1) id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [target]);
  return v;
}
function beep(ctx?: AudioContext) {
  if (!ctx) return;
  for (let i = 0; i < 3; i++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.value = 0.2; o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + i * 0.4); o.stop(ctx.currentTime + i * 0.4 + 0.25); }
}

function Duelist({ p, name, lp, selected, turn, delta, onSelect }: { p: number; name: string; lp: number; selected: boolean; turn: boolean; delta?: { n: number; k: number }; onSelect: () => void }) {
  const shown = useCount(lp);
  return <button className={`du p${p}${selected ? ' sel' : ''}${lp === 0 ? ' out' : ''}`} aria-label={'Jugador ' + (p + 1)} aria-pressed={selected} onClick={onSelect}>
    <span className="nm">{turn && <i title="Su turno">◆</i>}{name}</span>
    <output className="lpbig">{shown}</output>
    <span className="life"><i style={{ width: Math.min(100, (lp / A.START_LP) * 100) + '%' }} /></span>
    {delta && <em key={delta.k} className={delta.n < 0 ? 'down' : 'up'}>{delta.n > 0 ? '+' : '−'}{Math.abs(delta.n)}</em>}
  </button>;
}

const MAX_DIGITS = 6;
type Panel = 'dice' | 'timer' | 'log' | 'turn' | 'menu';
const ls = { get: () => { try { return localStorage.getItem('duel-arena-giro') === '1'; } catch { return false; } }, set: (v: boolean) => { try { localStorage.setItem('duel-arena-giro', v ? '1' : '0'); } catch {} } };

export function Arena({ exit }: { exit: () => void }) {
  const [a, setA] = useState<A.Arena>(), [amount, setAmount] = useState(''), [sel, setSel] = useState<0 | 1>(1), [panel, setPanel] = useState<Panel>();
  const [turned, setTurned] = useState(ls.get), [name, setName] = useState(''), [die, setDie] = useState(''), [rolling, setRolling] = useState(false), [now, setNow] = useState(Date.now()), [delta, setDelta] = useState<{ p: number; n: number; k: number }>();
  const [duels, setDuels] = useStored<A.Duel[]>('duelos', []);
  const audio = useRef<AudioContext>(undefined), rang = useRef(true), root = useRef<HTMLDivElement>(null);
  const portrait = useMedia('(orientation: portrait)');
  // «Girada» tumba la arena aunque el móvil tenga el giro bloqueado.
  const rot = turned && portrait, wide = rot || !portrait;
  useAwake();
  useEffect(() => {
    document.documentElement.classList.add('in-arena');
    return () => { document.documentElement.classList.remove('in-arena'); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  }, []);
  // La partida en curso se recupera al volver.
  useEffect(() => { get<A.Arena>('arena').then((x) => setA(x ?? A.newArena())).catch(() => setA(A.newArena())); }, []);
  useEffect(() => { if (a) put('arena', a).catch(() => {}); }, [a]);
  useEffect(() => { if (!a?.timer.end) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [a?.timer.end]);
  const left = a ? A.remaining(a.timer, now) : 0;
  useEffect(() => { if (a?.timer.end && left > 0) rang.current = false; else if (a && left === 0 && !rang.current) { rang.current = true; beep(audio.current); } }, [left, a?.timer.end]);
  if (!a) return <div className="ar" />;

  const act = (f: (x: A.Arena) => A.Arena) => setA((x) => f(x!));
  const flash = (p: number, n: number) => setDelta({ p, n, k: Date.now() });
  const type = (d: string) => setAmount((x) => (x + d).replace(/^0+/, '').slice(0, MAX_DIGITS));
  const apply = (sign: 1 | -1) => {
    const n = Number(amount); if (!(n > 0)) return;
    const next = (sign < 0 ? A.damage : A.heal)(a, sel, n);
    if (next !== a) flash(sel, next.lp[sel] - a.lp[sel]);
    setA(next); setAmount('');
  };
  const half = () => { const next = A.halve(a, sel); if (next !== a) flash(sel, next.lp[sel] - a.lp[sel]); setA(next); setAmount(''); };
  const undo = () => { setDelta(undefined); act(A.undo); };
  const dead = a.lp[0] === 0 || a.lp[1] === 0;
  const winner = a.lp[0] === a.lp[1] ? '' : a.names[a.lp[0] > a.lp[1] ? 0 : 1];
  const restart = () => { setA((x) => ({ ...A.newArena(x!.names, x!.timer.total / 60000) })); setAmount(''); setDelta(undefined); setPanel(undefined); setSel(1); };
  const save = () => { setDuels([{ id: crypto.randomUUID(), ts: Date.now(), names: a.names, lp: a.lp, turns: a.turn }, ...duels].slice(0, 100)); restart(); };
  const throwIt = (f: () => string) => { setRolling(true); setDie(f()); setTimeout(() => setRolling(false), 450); };
  const turnIt = () => {
    const v = !turned; setTurned(v); ls.set(v);
    // Donde el navegador lo permite (Android y ordenador) se quitan además sus barras. En iPhone no existe.
    if (v) root.current?.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  const preview = (s: 1 | -1) => Math.max(0, a.lp[sel] + s * Number(amount));
  const title: Record<Panel, string> = { dice: 'Dado y moneda', timer: 'Temporizador', log: 'Historial', turn: `Turno ${a.turn} · ${a.names[a.active]}`, menu: 'Opciones del duelo' };

  return <div ref={root} className={`ar${rot ? ' rot' : ''}${wide ? ' wide' : ''}`} role="application" aria-label="DUEL ARENA">
    <div className="stage">
      <div className="arbar">
        <button className="backbtn" aria-label="Salir de la arena" onClick={exit}>‹</button>
        <button className="turnbtn" onClick={() => setPanel('turn')}>Turno {a.turn} · {A.PHASES[a.phase][0]}</button>
        <button aria-pressed={turned} onClick={turnIt}>⟳ {turned ? 'Vertical' : 'Girar'}</button>
      </div>
      {([0, 1] as const).map((p) => <Duelist key={p} p={p} name={a.names[p]} lp={a.lp[p]} selected={sel === p} turn={a.active === p} delta={delta?.p === p ? delta : undefined} onSelect={() => setSel(p)} />)}
      <div className="entry" aria-live="polite">
        <output aria-label="Cantidad marcada">{amount || '0'}</output>
        <small>{amount ? `${a.names[sel]}: ${a.lp[sel]} → ${preview(-1)} (−) · ${preview(1)} (+)` : `Marca la cantidad para ${a.names[sel]}`}</small>
      </div>
      <div className="pad">
        {['7', '8', '9'].map((d) => <button key={d} onClick={() => type(d)}>{d}</button>)}<button className="aux" aria-label="Borrar última cifra" onClick={() => setAmount((x) => x.slice(0, -1))}>⌫</button>
        {['4', '5', '6'].map((d) => <button key={d} onClick={() => type(d)}>{d}</button>)}<button className="aux" aria-label="Borrar todo" onClick={() => setAmount('')}>C</button>
        {['1', '2', '3'].map((d) => <button key={d} onClick={() => type(d)}>{d}</button>)}<button className="aux" aria-label="Mitad" onClick={half}>½</button>
        {['0', '00', '000'].map((d) => <button key={d} onClick={() => type(d)}>{d}</button>)}<button className="aux" aria-label="Deshacer" disabled={!a.past.length} onClick={undo}>↶</button>
        <button className="minus" aria-label="Restar" disabled={!amount} onClick={() => apply(-1)}>−</button>
        <button className="plus" aria-label="Sumar" disabled={!amount} onClick={() => apply(1)}>+</button>
      </div>
      <div className="artools">
        <button onClick={() => setPanel('dice')}><span>🎲</span>Dado</button>
        <button onClick={() => setPanel('timer')}><span>⏱</span>{a.timer.end || a.timer.left !== a.timer.total ? A.clock(left) : 'Tiempo'}</button>
        <button onClick={() => setPanel('log')}><span>☰</span>Historial</button>
        <button onClick={() => setPanel('menu')}><span>⚙</span>Opciones</button>
      </div>

      {dead && !panel && <div className="arsheet"><div role="dialog" aria-label="Fin del duelo">
        <h2>{winner ? `Gana ${winner}` : 'Empate'}</h2>
        <button className="gold big" onClick={save}>Guardar y nuevo duelo</button><button className="wide" onClick={restart}>Nuevo duelo sin guardar</button><button className="wide" onClick={undo}>↶ Deshacer el último cambio</button>
      </div></div>}

      {panel && <div className="arsheet" onClick={() => setPanel(undefined)}><div role="dialog" aria-label={title[panel]} onClick={(e) => e.stopPropagation()}>
        <div className="sheethead"><button className="backbtn" aria-label="Cerrar" onClick={() => setPanel(undefined)}>‹</button><h3>{title[panel]}</h3></div>
        {panel === 'dice' && <><output className={'diebig' + (rolling ? ' rolling' : '')} aria-live="polite">{die || '—'}</output>
          <div className="duo"><button className="gold" onClick={() => throwIt(() => '⚀⚁⚂⚃⚄⚅'[A.roll(6) - 1])}>Tirar dado</button><button className="gold" onClick={() => throwIt(() => (A.roll(2) === 1 ? 'Cara' : 'Cruz'))}>Lanzar moneda</button></div></>}
        {panel === 'timer' && <><output className={'clock' + (left === 0 ? ' warn' : '')}>{A.clock(left)}</output>
          <div className="duo">{a.timer.end && left > 0 ? <button className="gold" onClick={() => setA({ ...a, timer: A.pauseTimer(a.timer, Date.now()) })}>Pausar</button>
            : <button className="gold" disabled={left === 0} onClick={() => { audio.current ??= new AudioContext(); audio.current.resume(); setA({ ...a, timer: A.startTimer(a.timer, Date.now()) }); }}>Empezar</button>}
            <button onClick={() => setA({ ...a, timer: { total: a.timer.total, left: a.timer.total, end: null } })}>Reponer</button></div>
          <label className="minutes">Minutos<input type="number" min={1} max={180} value={a.timer.total / 60000} onChange={(e) => { const ms = Math.min(180, Math.max(1, Math.round(Number(e.target.value)) || 1)) * 60000; setA({ ...a, timer: { total: ms, left: ms, end: null } }); }} /></label></>}
        {panel === 'turn' && <><div className="phases">{A.PHASES.map(([n, d], i) => <button key={n} className={i === a.phase ? 'on' : ''} aria-pressed={i === a.phase} onClick={() => act((x) => A.setPhase(x, i))}><b>{n}</b><small>{d}</small></button>)}</div>
          {a.turn === 1 && <p className="mute">Primer turno del duelo: quien empieza no roba ni tiene Battle Phase.</p>}
          <div className="duo"><button className="gold" onClick={() => act(A.nextPhase)}>Siguiente fase</button><button onClick={() => act(A.endTurn)}>Terminar turno</button></div></>}
        {panel === 'log' && <>{a.log.filter(Boolean).reverse().map((t, i) => <p className="event" key={i}>{t}</p>)}{!a.log.some(Boolean) && <p className="mute">Todavía no hay movimientos.</p>}
          <h3>Duelos guardados ({duels.length})</h3>{duels.map((d) => <div className="mrow" key={d.id}><span className="grow">{d.names[0]} {d.lp[0]} — {d.lp[1]} {d.names[1]}<small> {day(d.ts)} · {d.turns} turnos</small></span><button aria-label="Borrar duelo" onClick={() => confirm('¿Borrar este duelo?') && setDuels(duels.filter((x) => x.id !== d.id))}>✕</button></div>)}</>}
        {panel === 'menu' && <>
          <div className="duo">{([0, 1] as const).map((p) => <label key={p}>Jugador {p + 1}<input aria-label={'Nombre del jugador ' + (p + 1)} value={a.names[p]} maxLength={20} onChange={(e) => { const names = [...a.names] as [string, string]; names[p] = e.target.value; setA({ ...a, names }); }} /></label>)}</div>
          <div className="duo"><button className="gold" onClick={save}>Terminar y guardar</button><button onClick={() => confirm('¿Reiniciar el duelo sin guardarlo?') && restart()}>Reiniciar</button></div>
          <h3>Contadores</h3>
          {a.counters.map((c) => <div className="mrow" key={c.id}><span className="grow">{c.name}</span><button aria-label={'Restar a ' + c.name} onClick={() => act((x) => A.bumpCounter(x, c.id, -1))}>−</button><b>{c.n}</b><button aria-label={'Sumar a ' + c.name} onClick={() => act((x) => A.bumpCounter(x, c.id, 1))}>+</button><button aria-label={'Quitar ' + c.name} onClick={() => act((x) => A.dropCounter(x, c.id))}>✕</button></div>)}
          <div className="row"><input aria-label="Nombre del contador" placeholder="Carta o efecto" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} /><button onClick={() => { act((x) => A.addCounter(x, crypto.randomUUID(), name)); setName(''); }}>Añadir</button></div></>}
      </div></div>}
    </div>
  </div>;
}
