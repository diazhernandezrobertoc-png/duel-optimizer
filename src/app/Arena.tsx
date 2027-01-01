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
function beep(ctx?: AudioContext) {
  if (!ctx) return;
  for (let i = 0; i < 3; i++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.value = 0.2; o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + i * 0.4); o.stop(ctx.currentTime + i * 0.4 + 0.25); }
}

export function Arena() {
  const [a, setA] = useState<A.Arena>(), [amount, setAmount] = useState(''), [name, setName] = useState(''), [die, setDie] = useState(''), [now, setNow] = useState(Date.now());
  const [duels, setDuels] = useStored<A.Duel[]>('duelos', []);
  const audio = useRef<AudioContext>(undefined), rang = useRef(true);
  useAwake();
  // La partida en curso se recupera al volver.
  useEffect(() => { get<A.Arena>('arena').then((x) => setA(x ?? A.newArena())).catch(() => setA(A.newArena())); }, []);
  useEffect(() => { if (a) put('arena', a).catch(() => {}); }, [a]);
  useEffect(() => { if (!a?.timer.end) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [a?.timer.end]);
  const left = a ? A.remaining(a.timer, now) : 0;
  useEffect(() => { if (a?.timer.end && left > 0) rang.current = false; else if (a && left === 0 && !rang.current) { rang.current = true; beep(audio.current); } }, [left, a?.timer.end]);
  if (!a) return <p className="mute">Cargando…</p>;

  const act = (f: (x: A.Arena) => A.Arena) => setA((x) => f(x!));
  const apply = (p: 0 | 1, f: typeof A.damage, n: number) => { act((x) => f(x, p, n)); setAmount(''); };
  const dead = a.lp[0] === 0 || a.lp[1] === 0;
  const winner = a.lp[0] === a.lp[1] ? 'Empate' : a.names[a.lp[0] > a.lp[1] ? 0 : 1];
  const restart = () => setA((x) => ({ ...A.newArena(x!.names, x!.timer.total / 60000) }));
  const save = () => {
    setDuels([{ id: crypto.randomUUID(), ts: Date.now(), names: a.names, lp: a.lp, turns: a.turn }, ...duels].slice(0, 100));
    restart();
  };
  const custom = Number(amount);
  return <div className="arena">
    <h2>DUEL ARENA</h2>
    <div className="duelists">{([0, 1] as const).map((p) => <section key={p} className={'duelist' + (a.active === p ? ' turn' : '')} aria-label={'Jugador ' + (p + 1)}>
      <input aria-label={'Nombre del jugador ' + (p + 1)} value={a.names[p]} maxLength={20} onChange={(e) => { const names = [...a.names] as [string, string]; names[p] = e.target.value; setA({ ...a, names }); }} />
      <output className="lpbig">{a.lp[p]}</output>
      <div className="quick">{[100, 500, 1000].map((n) => <button key={n} onClick={() => apply(p, A.damage, n)}>−{n}</button>)}</div>
      <div className="quick two"><button className="danger" disabled={!(custom > 0)} onClick={() => apply(p, A.damage, custom)}>Daño</button><button disabled={!(custom > 0)} onClick={() => apply(p, A.heal, custom)}>Recupera</button></div>
      <button className="wide" onClick={() => act((x) => A.halve(x, p))}>Mitad</button>
    </section>)}</div>
    <input className="amount" inputMode="numeric" aria-label="Cantidad" placeholder="Otra cantidad de LP" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 6))} />
    {dead && <div className="notice"><b>{winner === 'Empate' ? 'Empate: ambos a 0 LP.' : `Gana ${winner}.`}</b><div className="row wrap"><button className="gold" onClick={save}>Guardar resultado y empezar otro</button></div></div>}
    <div className="row wrap"><button disabled={!a.past.length} onClick={() => act(A.undo)}>↶ Deshacer</button>
      <button onClick={save}>Terminar y guardar</button>
      <button onClick={() => confirm('¿Reiniciar el duelo sin guardarlo?') && restart()}>Reiniciar</button></div>

    <section className="panel"><h3>Turno {a.turn} · {a.names[a.active]}</h3>
      <div className="phases">{A.PHASES.map(([n, d], i) => <button key={n} className={i === a.phase ? 'on' : ''} aria-pressed={i === a.phase} onClick={() => act((x) => A.setPhase(x, i))}><b>{n}</b><small>{d}</small></button>)}</div>
      {a.turn === 1 && <p className="mute">Primer turno del duelo: quien empieza no roba ni tiene Battle Phase.</p>}
      <div className="row wrap"><button className="gold" onClick={() => act(A.nextPhase)}>Siguiente fase</button><button onClick={() => act(A.endTurn)}>Terminar turno</button></div></section>

    <section className="panel"><h3>Dado y moneda</h3>
      <output className="diebig" aria-live="polite">{die || '—'}</output>
      <div className="row wrap"><button onClick={() => setDie('🎲 ' + A.roll(6))}>Tirar dado</button><button onClick={() => setDie(A.roll(2) === 1 ? 'Cara' : 'Cruz')}>Lanzar moneda</button></div></section>

    <section className="panel"><h3>Temporizador</h3>
      <output className={'clock' + (left === 0 ? ' warn' : '')}>{A.clock(left)}</output>
      <div className="row wrap">
        {a.timer.end && left > 0 ? <button className="gold" onClick={() => setA({ ...a, timer: A.pauseTimer(a.timer, Date.now()) })}>Pausar</button>
          : <button className="gold" disabled={left === 0} onClick={() => { audio.current ??= new AudioContext(); audio.current.resume(); setA({ ...a, timer: A.startTimer(a.timer, Date.now()) }); }}>Empezar</button>}
        <button onClick={() => setA({ ...a, timer: { total: a.timer.total, left: a.timer.total, end: null } })}>Reponer</button>
        <label className="minutes">Minutos<input type="number" min={1} max={180} value={a.timer.total / 60000} onChange={(e) => { const ms = Math.min(180, Math.max(1, Math.round(Number(e.target.value)) || 1)) * 60000; setA({ ...a, timer: { total: ms, left: ms, end: null } }); }} /></label></div></section>

    <section className="panel"><h3>Contadores</h3>
      {a.counters.map((c) => <div className="mrow" key={c.id}><span className="grow">{c.name}</span><button aria-label={'Restar a ' + c.name} onClick={() => act((x) => A.bumpCounter(x, c.id, -1))}>−</button><b>{c.n}</b><button aria-label={'Sumar a ' + c.name} onClick={() => act((x) => A.bumpCounter(x, c.id, 1))}>+</button><button aria-label={'Quitar ' + c.name} onClick={() => act((x) => A.dropCounter(x, c.id))}>✕</button></div>)}
      <div className="row"><input aria-label="Nombre del contador" placeholder="Carta o efecto" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} /><button onClick={() => { act((x) => A.addCounter(x, crypto.randomUUID(), name)); setName(''); }}>Añadir</button></div></section>

    <details className="panel"><summary>Historial de este duelo</summary>{a.log.filter(Boolean).reverse().map((t, i) => <p className="event" key={i}>{t}</p>)}{!a.log.some(Boolean) && <p className="mute">Todavía no hay movimientos.</p>}</details>
    <details className="panel"><summary>Duelos guardados ({duels.length})</summary>{duels.map((d) => <div className="mrow" key={d.id}><span className="grow">{d.names[0]} {d.lp[0]} — {d.lp[1]} {d.names[1]}<small> {day(d.ts)} · {d.turns} turnos</small></span><button aria-label="Borrar duelo" onClick={() => confirm('¿Borrar este duelo?') && setDuels(duels.filter((x) => x.id !== d.id))}>✕</button></div>)}</details>
  </div>;
}
