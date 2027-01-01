import React, { useEffect, useMemo, useState } from 'react';
import type { Card, Deck } from '../core/types';
import { displayName } from '../core/cards';
import * as D from '../core/deck';
import { draw } from '../core/prob';
import { linesFor, namesIn, playable, type Line } from '../core/playbook';
import { bestPlay, fromHand, stops, type Play } from '../core/play';
import { kind } from '../core/cards';
import { Img, pct } from './Extra';

/* Consejos de cuándo usar las cartas de mano más comunes yendo segundo. */
const TRAPS: Record<string, string> = {
  'Mulcharmy Fuwalos': 'Úsala en su Draw Phase, antes de tener cartas en tu campo: robas cuando invoque desde el Deck o Extra Deck.',
  'Ash Blossom & Joyous Spring': 'Guárdala para su búsqueda o envío desde el Deck más importante.',
  'Effect Veiler': 'En su Main Phase, sobre el monstruo cuyo efecto sea clave.',
  'Infinite Impermanence': 'Niega a su monstruo clave cuando use el efecto.',
  'Ghost Ogre & Snow Rabbit': 'Cuando active un efecto de monstruo o carta continua que quieras destruir.',
  'Droll & Lock Bird': 'Después de que añada una carta del Deck a la mano, fuera de la Draw Phase.',
  'Nibiru, the Primal Being': 'Después de su quinta invocación del turno.',
  'Dominus Impulse': 'Contra efectos que invocan monstruos. Ojo: después te limita algunos efectos.',
  'Dominus Purge': 'Contra efectos que buscan cartas. Ojo: después te limita algunos efectos.',
  'Forbidden Droplet': 'En tu turno, para negar sus monstruos antes de empezar tu jugada.',
  'Dark Ruler No More': 'En tu turno, antes de empezar: niega los efectos de sus monstruos.',
  "Harpie's Feather Duster": 'En tu turno, primero: limpia sus Magias y Trampas antes de tu jugada.',
  'Lightning Storm': 'En tu turno, antes de poner nada boca arriba.',
  'Evenly Matched': 'Al final de tu Battle Phase si controlas menos cartas que el rival.',
  'Mystical Space Typhoon': 'Guárdala para su carta Continua o de Campo más molesta.',
  'Typhoon': 'Destruye su Magia o Trampa más molesta.',
};

/** Una ruta que enseñar: publicada por alguien o calculada leyendo las cartas. */
interface Route { id: string; title: string; steps: { text: string; ids: number[]; quote?: string }[]; end?: string; note?: string; source?: string; line?: Line }

export function Duel({ deck, byId, cards, update, onInfo }: { deck: Deck; byId: Map<number, Card>; cards: Card[]; update: (d: Deck) => void; onInfo: (c: Card) => void }) {
  const [turn, setTurn] = useState<1 | 2>(1), [hand, setHand] = useState<number[]>([]);
  const [pick, setPick] = useState<string>(), [step, setStep] = useState(0), [all, setAll] = useState(false);
  const [play, setPlay] = useState<Play>(), [openers, setOpeners] = useState<number[]>(), [trial, setTrial] = useState<{ n: number; of: number } | 'run'>();
  const byName = useMemo(() => new Map(cards.map((c) => [c.name, c])), [cards]);
  const lines = useMemo(() => linesFor(deck, byId), [deck, byId]).filter((l) => turn === 2 || !l.second);
  const size = turn === 1 ? 5 : 6, second = turn === 2;
  const nm = (id: number) => { const c = byId.get(id); return c ? displayName(c) : String(id); };
  const reset = (h: number[]) => { setHand(h); setPick(undefined); setStep(0); setAll(false); setPlay(undefined); setOpeners(undefined); };
  useEffect(() => { reset([]); setTrial(undefined); }, [deck.id, turn, deck.main.join(), deck.extra.join()]);
  const key = hand.join();
  // Se calcula después de pintar la mano, para que la pantalla no se quede parada.
  useEffect(() => {
    if (!hand.length) return; let gone = false;
    const t = setTimeout(() => {
      const p = bestPlay(hand, deck.main, deck.extra, byId, { second }); if (gone) return; setPlay(p);
      if (!p.field.length) setOpeners([...new Set(deck.main)].filter((id) => !hand.includes(id)).map((id) => ({ id, p: bestPlay([id], deck.main, deck.extra, byId, { width: 12, depth: 10 }) })).filter((x) => x.p.field.length && x.p.steps.length > 1).sort((a, b) => b.p.score - a.p.score).slice(0, 4).map((x) => x.id));
    }, 40);
    return () => { gone = true; clearTimeout(t); };
  }, [key]);
  const test = () => { setTrial('run'); setTimeout(() => { const of = 40; let n = 0; for (let i = 0; i < of; i++) { const h = draw(deck.main, size); if (lines.some((l) => playable(l, h, byId)) || bestPlay(h, deck.main, deck.extra, byId, { second, width: 14, depth: 10 }).field.length) n++; } setTrial({ n, of }); }, 40); };

  // Cambia los nombres ingleses por los españoles del catálogo.
  const say = (l: Line, text: string) => {
    let out = text.replace(/[{}]/g, '');
    const names = namesIn(l).sort((a, b) => b.length - a.length);
    names.forEach((n, i) => { out = out.split(n).join(`\u0000${i}\u0000`); });
    return out.replace(/\u0000(\d+)\u0000/g, (_, i) => { const c = byName.get(names[+i]); return c ? displayName(c) : names[+i]; });
  };
  const ready = hand.length ? lines.filter((l) => playable(l, hand, byId)).sort((a, b) => Number(!!b.second) - Number(!!a.second)) : [];
  const routes: Route[] = ready.map((l) => ({ id: l.id, line: l, title: l.title, note: l.note, source: l.source, end: say(l, l.end),
    steps: l.steps.map((s) => ({ text: say(l, s), ids: namesIn(l).filter((n) => s.includes(n)).map((n) => byName.get(n)?.id).filter((x): x is number => !!x) })) }));
  if (play?.steps.length) routes.push({ id: 'calc', title: 'Calculada con tu mano', steps: play.steps.map((s) => ({ text: s.es, ids: s.ids, quote: s.text })) });
  const route = routes.find((r) => r.id === pick) ?? routes[0], cur = route?.steps[Math.min(step, route.steps.length - 1)];
  const last = !!route && (all || step >= route.steps.length - 1);
  const missing = (l: Line) => namesIn(l).map((n) => byName.get(n)).filter((c): c is Card => !!c && D.copies(deck, c.id) === 0);
  const addMissing = (l: Line) => { let d = deck; for (const c of missing(l)) d = D.add(d, c); update(d); };
  // Reparte una mano que incluya las cartas de inicio, para practicar la jugada.
  const ideal = (l: Line) => {
    const rest = [...deck.main], h: number[] = [];
    for (const n of l.start) { const i = rest.findIndex((id) => byId.get(id)?.name === n); if (i >= 0) h.push(...rest.splice(i, 1)); }
    if (l.spellTrap) for (let k = 0; k < l.other; k++) { const i = rest.findIndex((id) => ['spell', 'trap'].includes(byId.get(id)!.frame)); if (i >= 0) h.push(...rest.splice(i, 1)); }
    reset([...h, ...draw(rest, size - h.length)]); setPick(l.id);
  };
  const canStop = (c: Card) => { const s = stops(c).es; return s.length ? s.join(', ') : ''; };
  /** Para qué sirve cada carta de la mano en esta jugada. */
  const role = (c: Card) => {
    const at = route ? route.steps.findIndex((s) => s.ids.includes(c.id)) : -1;
    if (TRAPS[c.name]) return TRAPS[c.name];
    if (fromHand(c)) return 'Guárdala en la mano: se usa en el turno del rival.';
    if (at >= 0) return `Se usa en el paso ${at + 1}.`;
    if (kind(c) === 'trap') return canStop(c) ? `Colócala boca abajo: en el turno del rival puede ${canStop(c)}.` : 'Colócala boca abajo si te conviene.';
    return 'No hace falta en esta jugada: guárdala para después o para pagar descartes.';
  };
  const thumb = (id: number, i: number) => { const c = byId.get(id); return <button className="artbtn" key={i + '-' + id} aria-label={'Ver ' + nm(id)} onClick={() => c && onInfo(c)}><Img id={id} name={nm(id)} /></button>; };
  const atk = play?.field.reduce((n, id) => n + (byId.get(id)?.atk ?? 0), 0) ?? 0;

  return <>
    <div className="banner"><small>Duelo de práctica</small><h3>¿Primero o segundo?</h3>
      <div className="turns">
        <button className={turn === 1 ? 'gold' : ''} onClick={() => setTurn(1)}>Voy primero<small>Robo 5</small></button>
        <button className={turn === 2 ? 'gold' : ''} onClick={() => setTurn(2)}>Voy segundo<small>Robo 6</small></button>
      </div></div>
    {deck.main.length < size ? <p className="panel">Añade al menos {size} cartas al Main Deck.</p>
      : <button className="gold big" onClick={() => reset(draw(deck.main, size))}>{hand.length ? 'Repartir otra mano' : 'Repartir mano'}</button>}
    {!!hand.length && <>
      <h2>Tu mano</h2>
      <div className="hand">{hand.map(thumb)}</div>
      {second && <div className="panel"><h3>Antes y al empezar tu turno</h3>
        {(() => { const t = hand.map((id) => byId.get(id)!).filter((c, i, a) => c && (TRAPS[c.name] || fromHand(c)) && a.findIndex((x) => x.id === c.id) === i);
          return t.length ? t.map((c) => <p key={c.id}><b>{displayName(c)}</b>: {role(c)}</p>) : <p>No has robado nada que frene al rival desde la mano: deja que juegue y mira qué puede parar tu jugada.</p>; })()}</div>}
      {!play && <p className="panel" role="status">Leyendo tus cartas y buscando la mejor jugada…</p>}
      {routes.length > 1 && <div className="chips">{routes.map((r) => <button key={r.id} className={r.id === route!.id ? 'on' : ''} onClick={() => { setPick(r.id); setStep(0); }}>{r.title}</button>)}</div>}
      {play && route && cur && <div className="panel play"><small>{route.line ? `${route.line.deck} · ${route.title} · jugada publicada` : route.title}</small>
        {route.line && second && !route.line.second && <p className="warn">Esta jugada está publicada para ir primero: yendo segundo, usa antes lo de arriba y comprueba qué tiene el rival.</p>}
        {route.line && !!missing(route.line).length && <><p className="warn">A tu mazo le faltan para completarla: {missing(route.line).map(displayName).join(', ')}.</p><button onClick={() => addMissing(route.line!)}>Añadir las que faltan</button></>}
        {all ? <ol className="steps">{route.steps.map((s, i) => <li key={i}>{s.text}</li>)}</ol>
          : <><div className="progress"><i style={{ width: `${((step + 1) / route.steps.length) * 100}%` }} /></div>
            <h3>Paso {step + 1} de {route.steps.length}</h3><p className="step">{cur.text}</p>
            <div className="thumbs">{cur.ids.map(thumb)}</div>
            {cur.quote && <details key={step}><summary>Frase de la carta (inglés)</summary><p><small>{cur.quote}</small></p></details>}
            <div className="row"><button disabled={!step} onClick={() => setStep(step - 1)}>Atrás</button>
              <button className="gold" disabled={step >= route.steps.length - 1} onClick={() => setStep(step + 1)}>Siguiente</button></div></>}
        <button className="link" onClick={() => setAll(!all)}>{all ? 'Ver paso a paso' : 'Ver todos los pasos'}</button>
        {last && (route.line ? <div className="end"><b>Campo final</b><p>{route.end}</p></div>
          : <div className="end"><b>Cómo queda tu campo</b><div className="thumbs">{[...play.field, ...play.back].map(thumb)}</div>
            {[...new Set([...play.field, ...play.back])].map((id) => { const s = canStop(byId.get(id)!); return s ? <p key={id}><b>{nm(id)}</b>: puede {s}.</p> : null; })}
            {second ? <p>Entra en la Battle Phase con {atk} ATK en total y ataca si el rival no puede responder.</p> : !play.stops && <p>Este campo no frena al rival. Con esta mano no he encontrado nada mejor.</p>}
            <p>Te quedan {play.hand.length} carta(s) en la mano.</p></div>)}
        {route.note && <p><small>{route.note}</small></p>}
        <p><small>{route.line ? <>Si el rival te interrumpe, la jugada puede cambiar. <a href={route.source} target="_blank" rel="noreferrer">Fuente de la jugada</a></>
          : 'La app ha leído tus cartas y ha probado muchas secuencias. No tiene en cuenta al rival ni usa efectos que no entiende del todo, y puede equivocarse: confirma los textos.'}</small></p>
      </div>}
      {play && !play.field.length && !ready.length && <div className="panel"><h3>Esta mano no arranca</h3>
        <p>No he encontrado ninguna forma de poner monstruos con ella{play.steps.length ? ': solo lo de arriba' : ''}.</p>
        {openers?.length ? <><p>Cartas de tu mazo que sí la harían arrancar:</p><div className="thumbs">{openers.map(thumb)}</div><p><small>{openers.map(nm).join(', ')}.</small></p></> : openers ? <p>Tampoco he encontrado en tu mazo una carta que arranque por sí sola con los efectos que entiendo. Revisa «Consejos».</p> : null}</div>}
      {play && <div className="panel"><h3>Para qué sirve cada carta</h3>{[...new Set(hand)].map((id) => <p key={id}><b>{nm(id)}</b>: {role(byId.get(id)!)}</p>)}</div>}
      {!!lines.length && !ready.length && <div className="panel"><h3>Practicar una jugada publicada</h3>{lines.map((l) => <p key={l.id}><button onClick={() => ideal(l)}>{l.title}: dame esas cartas</button></p>)}</div>}
    </>}
    {deck.main.length >= size && <div className="panel"><h3>¿Cada cuánto arranca tu mazo?</h3>
      {trial && trial !== 'run' ? <p>Con {trial.n} de {trial.of} manos de prueba has podido poner algo en el campo.</p> : <p>Reparto 40 manos al azar e intento jugarlas.</p>}
      <button disabled={trial === 'run'} onClick={test}>{trial === 'run' ? 'Probando…' : trial ? 'Probar otra vez' : 'Probar 40 manos'}</button></div>}
  </>;
}
