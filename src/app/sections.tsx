import React from 'react';

/* Las áreas de la plataforma, compartidas por la portada y el panel de inicio.
   `ready: false` = todavía no existe: se presenta como "En preparación" y no abre ninguna pantalla. */
export type SectionId = 'deck' | 'opt' | 'combo' | 'arena' | 'rules' | 'community' | 'market' | 'tournaments';
export interface Section { id: SectionId; name: string; short: string; long: string[]; ready: boolean }

export const SECTIONS: Section[] = [
  { id: 'deck', name: 'Creador de Mazos', ready: true, short: 'Monta Main, Extra y Side con cartas TCG, sus relaciones y su legalidad.',
    long: ['Catálogo de cartas TCG con la banlist sincronizada', 'Cartas relacionadas y análisis de consistencia', 'Main Deck, Extra Deck y Side Deck, con importación y exportación YDK'] },
  { id: 'opt', name: 'AI Optimizer', ready: true, short: 'Qué añadir y qué quitar de tu mazo, según listas publicadas e interacciones entre cartas.',
    long: ['Recomendaciones sobre tu propio mazo', 'Basadas en listas publicadas de torneos cuando las hay', 'Crea un mazo a partir de las cartas que elijas'] },
  { id: 'combo', name: 'Combo Lab', ready: true, short: 'Estudia secuencias de jugadas y practica tu apertura mano a mano.',
    long: ['Guarda y repasa tus líneas', 'Duelo de práctica guiado, yendo primero o segundo', 'Probabilidad de abrir tus jugadas'] },
  { id: 'arena', name: 'DUEL ARENA', ready: true, short: 'Puntos de vida, dado, moneda, temporizador, turnos y fases para duelos presenciales.',
    long: ['Calculadora de puntos de vida con historial y deshacer', 'Dado, moneda, temporizador y contadores', 'Turnos y fases, y duelos guardados'] },
  { id: 'rules', name: 'Reglas y Jueces', ready: true, short: 'Busca una regla o pregunta a un juez verificado sin que sepa quién eres.',
    long: ['Reglas resumidas con la página del documento oficial', 'Consultas con las cartas y el momento exacto de la jugada', 'Respuestas con veredicto, explicación y fundamentos'] },
  { id: 'community', name: 'Comunidad', ready: true, short: 'Servidores, canales, mensajes y mazos compartidos entre duelistas.',
    long: ['Perfiles de duelista y mensajes privados', 'Servidores con canales', 'Comparte tus mazos en las conversaciones'] },
  { id: 'market', name: 'Mercado', ready: true, short: 'Compra y vende cartas entre duelistas, con la versión exacta de cada una.',
    long: ['Tu colección privada, con rareza, edición y estado de cada copia', 'Anuncios, ofertas y contraofertas con su conversación', 'Cartas relacionadas que están a la venta', 'El pago y la entrega los acordáis vosotros: la app no cobra'] },
  { id: 'tournaments', name: 'Torneos', ready: true, short: 'Inscríbete, mira tu mesa y sigue la clasificación de torneos presenciales.',
    long: ['Creados por organizadores verificados y por DUEL OPTIMIZER', 'Rondas suizas o eliminatoria, con emparejamiento automático', 'Resultados confirmados por los dos jugadores'] },
];

/* Una pequeña escena propia para cada área. Sin arte de cartas ni imágenes de terceros. */
const card = (x: number, y: number, r: number, k = '') => <g transform={`translate(${x} ${y}) rotate(${r})`} className={k}><rect x="-17" y="-25" width="34" height="50" rx="4" /><rect x="-12" y="-19" width="24" height="24" rx="2" className="in" /><path d="M-12 11h24M-12 17h16" /></g>;
const SCENE: Record<SectionId, React.ReactNode> = {
  deck: <>{card(70, 55, -18, 'dim')}{card(130, 55, 18, 'dim')}{card(100, 50, 0)}</>,
  opt: <><path d="M30 78l34-22 28 12 40-38 36 8" className="line" />{[[30, 78], [64, 56], [92, 68], [132, 30], [168, 38]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="4" className="dot" />)}<path d="M132 8l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" className="fill" /></>,
  combo: <><path d="M52 50h30M118 50c14 0 10-24 26-24M118 50c14 0 10 24 26 24" className="line" />{card(34, 50, 0)}{card(100, 50, 0)}<circle cx="156" cy="26" r="10" className="dot" /><circle cx="156" cy="74" r="10" className="violet" /></>,
  arena: <><text x="48" y="59" className="lp">8000</text><text x="153" y="59" className="lp dim">8000</text><path d="M100 22v56" className="line" /><rect x="88" y="38" width="24" height="24" rx="5" className="die" /><circle cx="95" cy="45" r="2.2" className="fill" /><circle cx="100" cy="50" r="2.2" className="fill" /><circle cx="105" cy="55" r="2.2" className="fill" /></>,
  rules: <><path d="M100 18v64M76 82h48M62 30h76" className="line" /><path d="M62 30l-16 30h32zM138 30l-16 30h32z" /><circle cx="100" cy="20" r="5" className="fill" /></>,
  community: <><circle cx="100" cy="50" r="38" className="orbit" />{[[100, 36, 12], [66, 64, 10], [134, 64, 10]].map(([x, y, r]) => <g key={x}><circle cx={x} cy={y} r={r} className="die" /><circle cx={x} cy={y - 3} r={r / 3.2} className="fill" /><path d={`M${x - r / 2} ${y + r / 2}q${r / 2} -${r / 2} ${r} 0`} className="line" /></g>)}</>,
  market: <>{card(62, 52, -10, 'dim')}{card(92, 50, 4)}<path d="M122 34h30l14 16-14 16h-30z" className="die" /><circle cx="154" cy="50" r="3" className="fill" /><text x="137" y="56" className="lp">€</text></>,
  tournaments: <><path d="M82 20h36v20a18 18 0 0 1-36 0zM82 26H68c0 14 6 20 16 20M118 26h14c0 14-6 20-16 20M100 58v14M84 80h32M90 72h20" /><path d="M100 28l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z" className="fill" /></>,
};
export const Scene = ({ id }: { id: SectionId }) => <svg className="scene" viewBox="0 0 200 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">{SCENE[id]}</svg>;
export const Lock = ({ size = 16 }: { size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2.5" /><path d="M8 11V7a4 4 0 0 1 8 0v4M12 15v2" /></svg>;
