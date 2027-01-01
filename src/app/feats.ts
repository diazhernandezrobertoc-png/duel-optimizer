// Nombres y dibujos de los logros. Quién los consigue lo decide el servidor.
export const FEATS: Record<string, [string, string, string]> = {
  mazo: ['Primer mazo', 'Guarda un mazo de 40 cartas o más', '🂠'], coleccion50: ['Carpeta llena', 'Ten 50 cartas en tu colección', '📚'], starlight: ['Cazador de Starlight', 'Ten una Starlight Rare en tu colección', '✨'], cuarto: ['Cuarto de siglo', 'Ten una Quarter Century Secret Rare', '🏅'],
  carta1: ['Primera identidad', 'Adivina la carta del día', '🔎'], ojo: ['Ojo de águila', 'Adivínala en 3 intentos o menos, sin pistas', '🦅'], enciclopedia: ['Enciclopedia viviente', 'Adivina 30 cartas', '📖'],
  pleno: ['Sin fisuras', 'Acierta las 3 preguntas de un día', '🎯'], cadenas: ['Maestro de cadenas', 'Acierta 50 preguntas de reglas', '⛓️'], dias7: ['Siete días de duelo', 'Juega 7 días, seguidos o no', '📅'], dias30: ['Un mes de duelo', 'Juega 30 días, seguidos o no', '🌙'], dias100: ['Cien días de duelo', 'Juega 100 días, seguidos o no', '☀️'],
  torneo1: ['Primera mesa', 'Termina un torneo', '🎴'], top: ['Mesa de finalistas', 'Queda entre los 4 primeros de un torneo', '🥉'], campeon: ['Campeón', 'Gana un torneo', '🏆'], invicto: ['Invicto en suizo', 'Gana todas tus rondas suizas, 3 o más', '🛡️'],
  mazopublico: ['Mazo a la vista', 'Publica un mazo', '📣'], culto: ['Mazo de culto', 'Consigue 10 me gusta en un mazo', '🔥'], trato1: ['Primer trato', 'Completa una compra o venta', '🤝'], trato10: ['De confianza', 'Completa 10 tratos con personas o meses distintos', '💎'], juez1: ['Primer veredicto', 'Responde una consulta como juez', '⚖️'], juez10: ['Voz de la mesa', '10 respuestas de juez valoradas como útiles', '📜'],
};
const TITLES: [number, string][] = [[40, 'Leyenda'], [30, 'Gran maestro'], [20, 'Maestro'], [15, 'Veterano'], [10, 'Táctico'], [6, 'Estratega'], [3, 'Duelista'], [1, 'Aprendiz']];
export const titleOf = (level: number) => TITLES.find(([n]) => level >= n)![1];
