import React, { useEffect, useMemo, useState } from 'react';
import type { Card, Deck } from '../core/types';
import { displayName } from '../core/cards';
import * as D from '../core/deck';
import { draw, monteCarlo } from '../core/prob';
import { LINES, linesFor, namesIn, playable, type Line } from '../core/playbook';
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

export function Duel({ deck, byId, cards, update }: { deck: Deck; byId: Map<number, Card>; cards: Card[]; update: (d: Deck) => void }) {
  const [turn, setTurn] = useState<1 | 2>(1), [hand, setHand] = useState<number[]>([]);
  const [pick, setPick] = useState<string>(), [step, setStep] = useState(0), [all, setAll] = useState(false);
  const byName = useMemo(() => new Map(cards.map((c) => [c.name, c])), [cards]);
  const lines = useMemo(() => linesFor(deck, byId), [deck, byId]).filter((l) => turn === 2 || !l.second);
  const size = turn === 1 ? 5 : 6;
  const reset = (h: number[]) => { setHand(h); setPick(undefined); setStep(0); setAll(false); };
  useEffect(() => reset([]), [deck.id, turn]);
  const odds = useMemo(() => (deck.main.length >= 40 && lines.length ? monteCarlo(deck.main, size, 4000, (h) => lines.some((l) => playable(l, h, byId))) : undefined), [deck.main.join(), lines.map((l) => l.id).join(), size]);

  // Cambia los nombres ingleses por los españoles del catálogo.
  const say = (l: Line, text: string) => {
    let out = text.replace(/[{}]/g, '');
    const names = namesIn(l).sort((a, b) => b.length - a.length);
    names.forEach((n, i) => { out = out.split(n).join(`\u0000${i}\u0000`); });
    return out.replace(/\u0000(\d+)\u0000/g, (_, i) => { const c = byName.get(names[+i]); return c ? displayName(c) : names[+i]; });
  };
  const thumbs = (names: string[]) => <div className="thumbs">{names.map((n) => byName.get(n)).filter(Boolean).map((c) => <Img key={c!.id} id={c!.id} name={displayName(c!)} />)}</div>;

  const ready = hand.length ? lines.filter((l) => playable(l, hand, byId)).sort((a, b) => Number(!!b.second) - Number(!!a.second)) : [];
  const line = ready.find((l) => l.id === pick) ?? ready[0];
  const missing = (l: Line) => namesIn(l).map((n) => byName.get(n)).filter((c): c is Card => !!c && D.copies(deck, c.id) === 0);
  const addMissing = (l: Line) => { let d = deck; for (const c of missing(l)) d = D.add(d, c); update(d); };
  // Reparte una mano que incluya las cartas de inicio, para practicar la jugada.
  const ideal = (l: Line) => {
    const rest = [...deck.main], h: number[] = [];
    for (const n of l.start) { const i = rest.findIndex((id) => byId.get(id)?.name === n); if (i >= 0) h.push(...rest.splice(i, 1)); }
    if (l.spellTrap) for (let k = 0; k < l.other; k++) { const i = rest.findIndex((id) => ['spell', 'trap'].includes(byId.get(id)!.frame)); if (i >= 0) h.push(...rest.splice(i, 1)); }
    reset([...h, ...draw(rest, size - h.length)]); setPick(l.id);
  };
  const traps = hand.map((id) => byId.get(id)!).filter((c, i, a) => c && TRAPS[c.name] && a.findIndex((x) => x.id === c.id) === i);
  const steps = line?.steps ?? [], current = steps[step] ?? '';

  return <>
    <div className="banner"><small>Duelo de práctica</small><h3>¿Primero o segundo?</h3>
      <div className="turns">
        <button className={turn === 1 ? 'gold' : ''} onClick={() => setTurn(1)}>Voy primero<small>Robo 5</small></button>
        <button className={turn === 2 ? 'gold' : ''} onClick={() => setTurn(2)}>Voy segundo<small>Robo 6</small></button>
      </div></div>
    {deck.main.length < size ? <p className="panel">Añade al menos {size} cartas al Main Deck.</p>
      : <button className="gold big" onClick={() => reset(draw(deck.main, size))}>{hand.length ? 'Repartir otra mano' : 'Repartir mano'}</button>}
    {odds !== undefined && <p><small>Una jugada comprobada sale en aproximadamente el {pct(odds)} de las manos.</small></p>}
    {!!hand.length && <>
      <h2>Tu mano</h2>
      <div className="hand">{hand.map((id, i) => <Img key={i + '-' + id} id={id} name={byId.get(id) ? displayName(byId.get(id)!) : String(id)} />)}</div>
      {turn === 2 && <div className="panel"><h3>Antes y al empezar tu turno</h3>
        {traps.length ? traps.map((c) => <p key={c.id}><b>{displayName(c)}</b>: {TRAPS[c.name]}</p>) : <p>No has robado ninguna trampa de mano ni rompecampos conocido: primero deja que juegue y mira qué puede parar tu jugada.</p>}</div>}
      {line ? <>
        {ready.length > 1 && <div className="chips">{ready.map((l) => <button key={l.id} className={l.id === line.id ? 'on' : ''} onClick={() => { setPick(l.id); setStep(0); }}>{l.title}</button>)}</div>}
        <div className="panel play"><small>{line.deck} · {line.title}</small>
          {turn === 2 && !line.second && <p className="warn">Esta jugada está publicada para ir primero: yendo segundo, usa antes lo de arriba y comprueba qué tiene el rival.</p>}
          {!!missing(line).length && <><p className="warn">A tu mazo le faltan para completarla: {missing(line).map(displayName).join(', ')}.</p><button onClick={() => addMissing(line)}>Añadir las que faltan</button></>}
          {all ? <ol className="steps">{steps.map((s, i) => <li key={i}>{say(line, s)}</li>)}</ol>
            : <><div className="progress"><i style={{ width: `${((step + 1) / steps.length) * 100}%` }} /></div>
              <h3>Paso {step + 1} de {steps.length}</h3><p className="step">{say(line, current)}</p>
              {thumbs(namesIn(line).filter((n) => current.includes(n)))}
              <div className="row"><button disabled={!step} onClick={() => setStep(step - 1)}>Atrás</button>
                <button className="gold" disabled={step === steps.length - 1} onClick={() => setStep(step + 1)}>Siguiente</button></div></>}
          <button className="link" onClick={() => setAll(!all)}>{all ? 'Ver paso a paso' : 'Ver todos los pasos'}</button>
          {(all || step === steps.length - 1) && <div className="end"><b>Campo final</b><p>{say(line, line.end)}</p></div>}
          {line.note && <p><small>{line.note}</small></p>}
          <p><small>Si el rival te interrumpe, la jugada puede cambiar. <a href={line.source} target="_blank" rel="noreferrer">Fuente de la jugada</a></small></p>
        </div></>
        : <div className="panel"><h3>Con esta mano no hay jugada comprobada</h3>
          {lines.length ? <><p>Para practicarla necesitas:</p>{lines.map((l) => <p key={l.id}><button onClick={() => ideal(l)}>{l.title}: dame esas cartas</button></p>)}</>
            : <p>No tengo una jugada publicada para este mazo. No me la invento.</p>}</div>}
    </>}
    {!lines.length && <div className="panel"><h3>Mazos con jugada guiada</h3><p>{[...new Set(LINES.map((l) => l.deck))].join(', ')}. Crea uno desde «Crear un mazo a partir de cartas» y vuelve aquí.</p></div>}
  </>;
}
