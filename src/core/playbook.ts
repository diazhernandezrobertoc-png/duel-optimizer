import type { Card, Deck } from './types';

/* Jugadas publicadas por terceros, resumidas en español. Los nombres entre {llaves} son nombres ingleses del
 * catálogo: la pantalla los cambia por el nombre español. No añadir pasos sin una fuente. */
export interface Line {
  id: string; deck: string; title: string;
  /** cartas elegidas en el constructor que activan esta jugada */
  seed: string[];
  /** cartas necesarias en la mano */
  start: string[];
  /** cartas adicionales necesarias en la mano */
  other: number;
  /** la carta adicional debe ser Magia o Trampa */
  spellTrap?: boolean;
  /** jugada pensada para ir segundo */
  second?: boolean;
  steps: string[]; end: string; note?: string; source: string;
}
const lab = 'https://ygolab.net/', nl = 'https://nickllages.github.io/angelechy-guide/';

export const LINES: Line[] = [
  { id: 'ang-opo', deck: 'Angelechy', title: "Oposición + una Magia o Trampa", seed: ['Angelechy Opposition', 'Angelechy Problem'], start: ['Angelechy Opposition'], other: 1, spellTrap: true,
    source: lab + 'practice/angelechy', note: "El punto débil es la búsqueda del paso 2: ahí suele doler la Flor de Ceniza.",
    end: "Black-Winged Assault Dragon, Destrier, Bastion y Shatranga colocados, Problem en la Zona de Campo y Opening to e4 boca abajo.",
    steps: [
      "Activa {Angelechy Opposition}: pon {Angelechy Seneschal} en el campo del rival y coloca {Angelechy Destrier} en tu zona de Magias y Trampas.",
      "Efecto de {Angelechy Destrier}: busca {Angelechy Problem}. Efecto de {Angelechy Seneschal}: invoca {Angelechy Bastion} desde tu Extra Deck.",
      "Activa {Angelechy Problem}.",
      "Efecto de {Angelechy Problem}: descarta tu otra Magia o Trampa, invoca {Angelechy Enlisted} y coloca {Angelechy Castellan}.",
      "Efecto de {Angelechy Castellan}: manda {Angelechy Verdict} del Deck al Cementerio.",
      "Invoca por Sincronía {Black-Winged Assault Dragon} con {Angelechy Enlisted} y {Angelechy Bastion}.",
      "Destierra {Angelechy Verdict} del Cementerio: manda {Angelechy Castellan} al Cementerio y coloca {Angelechy Bastion}.",
      "Efecto de {Angelechy Bastion}: coloca {Angelechy Shatranga}.",
      "Efecto de {Angelechy Shatranga}: busca {Angelechy Opening to e4}.",
      "Destierra {Angelechy Opposition} del Cementerio para barajar {Angelechy Castellan} y {Angelechy Verdict} de vuelta.",
      "Si descartaste {Angelechy Disturbance}, destiérrala del Cementerio y busca {Angelechy Brilliant Move}.",
      "Coloca boca abajo {Angelechy Opening to e4} y termina el turno.",
    ] },
  { id: 'ang-pro', deck: 'Angelechy', title: "Problema + una Magia o Trampa", seed: ['Angelechy Opposition', 'Angelechy Problem'], start: ['Angelechy Problem'], other: 1, spellTrap: true, source: nl,
    end: "Black-Winged Assault Dragon y las piezas Angelechy colocadas, con Opening to e4 boca abajo.",
    steps: [
      "Activa {Angelechy Problem} descartando tu otra Magia o Trampa: invoca {Angelechy Enlisted} y coloca {Angelechy Destrier}.",
      "Efecto de {Angelechy Destrier}: busca {Angelechy Opposition}.",
      "Activa {Angelechy Opposition}: pon {Angelechy Seneschal} en el campo rival, junto a la columna de Enlisted, y coloca {Angelechy Castellan}, que manda {Angelechy Verdict} al Cementerio. Con el efecto de Seneschal invoca {Angelechy Bastion}.",
      "Efecto de {Angelechy Verdict} en el Cementerio: manda {Angelechy Problem} y coloca el segundo {Angelechy Bastion}, que coloca {Angelechy Shatranga}, que busca {Angelechy Opening to e4}.",
      "{Angelechy Enlisted} apunta a {Angelechy Seneschal}; después invoca {Black-Winged Assault Dragon} con Enlisted y Bastion.",
      "Coloca boca abajo {Angelechy Opening to e4}.",
    ] },
  { id: 'ang-e4', deck: 'Angelechy', title: "Ir segundo con Apertura a e4", seed: ['Angelechy Opening to e4', 'Angelechy Problem'], start: ['Angelechy Opening to e4'], other: 0, second: true, source: nl,
    end: "Campo Angelechy montado en el turno del rival, con Destrier, Shatranga y Endgame Problem.",
    steps: [
      "Si tienes {Mulcharmy Fuwalos} y conoces su mazo, úsala en su Draw Phase, mientras no controlas cartas.",
      "En su Standby Phase activa {Angelechy Opening to e4} desde la mano: coloca {Angelechy Problem} desde el Deck, invoca {Angelechy Enlisted} y coloca {Angelechy Castellan}, que manda {Angelechy Verdict} al Cementerio.",
      "Efecto de {Angelechy Verdict}: manda {Angelechy Enlisted} y coloca {Angelechy Bastion}, que coloca {Angelechy Shatranga}, que busca tu segunda {Angelechy Opening to e4}.",
      "Activa la segunda {Angelechy Opening to e4}: coloca {Angelechy Endgame Problem}, invoca {Angelechy Enlisted} y coloca {Angelechy Destrier}, que busca {Angelechy Opposition}. Endgame Problem roba 1.",
      "En su Main Phase: {Ash Blossom & Joyous Spring} a una búsqueda, {Ghost Ogre & Snow Rabbit} a un efecto de monstruo y {Dominus Impulse} en último lugar.",
    ] },
  { id: 'dm', deck: 'Mago Oscuro', title: "Cortina Mágica Oscura + 2 cartas", seed: ['Dark Magician', 'Dark Magical Curtain', 'Dark Magician Girl'], start: ['Dark Magical Curtain'], other: 2, source: lab + 'practice/dark-magician-rolad',
    end: "Selene, I:P Masquerena, Skull Archfiend, Magician of Dark Chaos - Black Chaos, Clear Wing y Number 90; boca abajo The Gaze of Timaeus y Mind Shuffle.",
    steps: [
      "Activa {Dark Magical Curtain}: invoca {Dark Magician} desde el Deck y busca {Soul Servant}.",
      "Activa {Soul Servant} para poner {Dark Magician Girl the Magician's Apprentice} arriba del Deck; destierra Soul Servant del Cementerio para robarla.",
      "Invoca {Dark Magician Girl the Magician's Apprentice} descartando una de tus cartas sobrantes; busca {Shining Sarcophagus}.",
      "Activa {Shining Sarcophagus} y busca {Gandora-G the Dragon of Destruction}.",
      "Invoca {Dark Magician of Destruction} desterrando a la Aprendiz; busca {Magician's Rod}.",
      "Invoca {Gandora-G the Dragon of Destruction} desde la mano.",
      "Xyz: {Number 90: Galaxy-Eyes Photon Lord} con Dark Magician of Destruction y Gandora-G.",
      "Invocación Normal de {Magician's Rod}; busca {The Gaze of Timaeus}.",
      "Link: {Cyberse Contract Witch} con Rod y Dark Magician. Manda Shining Sarcophagus al Cementerio y busca {Illusion of Chaos}.",
      "Revela {Illusion of Chaos}: busca {Dark Magician, the Pharaoh's Servant} y pon tu carta sobrante arriba del Deck.",
      "Invoca Pharaoh's Servant revelando The Gaze of Timaeus y coloca {Chaos Form} desde el Deck.",
      "Activa {The Gaze of Timaeus} sobre Dark Magician del Cementerio para invocar por Fusión {Master of Chaos}, que recupera Magician's Rod.",
      "Invoca {Magistus Chorozo} mandando Master of Chaos y Pharaoh's Servant al Cementerio. Sincronía: {Clear Wing Synchro Dragon} con Chorozo y Rod.",
      "Activa {Chaos Form}: Ritual de Illusion of Chaos desterrando Pharaoh's Servant del Cementerio.",
      "Efecto de Contract Witch: revive Master of Chaos.",
      "Link: {Selene, Queen of the Master Magicians} con Contract Witch e Illusion of Chaos. Quita 3 Contadores de Conjuro y revive Chorozo en Defensa.",
      "Sincronía: {Crimson Dragon} con Chorozo y Master of Chaos; devuélvelo al Extra Deck para invocar {Crimson Blade Dragon}, que busca {Black Chaos}.",
      "Descarta Black Chaos para colocar {Mind Shuffle}; con Mind Shuffle busca {Skull Archfiend of Chaos} y descártalo.",
      "Skull Archfiend en el Cementerio manda {Light and Darkness Ritual} y busca {Magician of Dark Chaos - Black Chaos}; con el Ritual en el Cementerio recupéralo junto a Black Chaos.",
      "Invoca Black Chaos barajando Illusion of Chaos. Link: {I:P Masquerena} con Black Chaos y Crimson Blade Dragon.",
      "Ritual de Magician of Dark Chaos desterrando Master of Chaos; recupera The Gaze of Timaeus.",
      "Con Skull Archfiend en el Cementerio, pon Master of Chaos, el Ritual y Soul Servant al fondo del Deck e invócalo.",
      "Coloca boca abajo The Gaze of Timaeus y termina.",
    ] },
  { id: 'maliss', deck: 'Maliss', title: "Maliss Subterránea + 1 carta para descartar", seed: ['Maliss in Underground', 'Maliss <P> White Rabbit', 'Maliss <P> Dormouse'], start: ['Maliss in Underground'], other: 1, source: lab + 'practice/maliss',
    end: "Linguriboh, Allied Code Talker @Ignister, Red Ransom y Hearts Crypter, con Maliss <C> MTP-07 boca abajo.",
    steps: [
      "Activa {Maliss in Underground} y destierra {Maliss <P> Dormouse} del Deck. Paga 300 LP y se invoca.",
      "Dormouse destierra {Maliss <P> White Rabbit} del Deck; paga 300 LP, se invoca y coloca {Maliss <C> MTP-07}.",
      "Link: {Cyberse Contract Witch} con Dormouse y White Rabbit. Manda Maliss in Underground al Cementerio y busca {Cyberse Code Magician}.",
      "Link: {Cyberse Wicckid} con Contract Witch y Code Magician. Code Magician manda {Dotscaper}, que se invoca apuntado por Wicckid; Wicckid destierra White Rabbit y busca {Backup @Ignister}.",
      "Invoca Backup @Ignister: busca {Wizard @Ignister} y descarta 1 carta.",
      "Activa Wizard @Ignister: invócalo junto con Dormouse del Cementerio en Defensa.",
      "Link: {Maliss <Q> Red Ransom} con Wicckid y Dormouse; busca {Maliss in the Mirror}.",
      "Coloca boca abajo Maliss in the Mirror.",
      "Link: {Maliss <Q> Hearts Crypter} con Red Ransom, Dotscaper y Backup @Ignister.",
      "Hearts Crypter: baraja White Rabbit y destierra Mirror; Mirror destierra Red Ransom y busca {Maliss <P> March Hare}. Red Ransom paga 900 LP, vuelve y destierra {Maliss <P> Chessy Cat}, que paga 300 LP y se invoca.",
      "Chessy Cat: destierra March Hare de la mano y roba 2. March Hare paga 300 LP y vuelve a la mano.",
      "Link: {Allied Code Talker @Ignister} con Hearts Crypter, Wizard @Ignister y Chessy Cat.",
      "March Hare: destierra Hearts Crypter del Cementerio e invócala; Hearts Crypter paga 900 LP y vuelve con el doble de ATK.",
      "Link: {Linguriboh} con March Hare y termina el turno.",
    ] },
  { id: 'elf', deck: 'Elfnote Ars Magna', title: "Elfnota Lucina", seed: ['Elfnote Lucina', 'Elfnote Power Patron'], start: ['Elfnote Lucina'], other: 0, source: lab + 'practice/elfnote-ars-magna',
    end: "Mediclius, Adamancipator Risen - Dragite, Theorealized Medius, I:P Masquerena y Number 90, con Citrinitas y Rhapsodia.",
    steps: [
      "Invoca {Elfnote Lucina} a la zona central; busca {Elfnote Power Patron}.",
      "Invocación Normal de Elfnote Power Patron. Sincronía: {Elfnote Seraphim Strelitzia}. Patron busca {Elfnote Fortuna}. Guarda el efecto de revivir de Strelitzia.",
      "Invoca Elfnote Fortuna al centro; coloca boca arriba {Elfnotes: Rhapsodia of Madness} desde el Deck.",
      "Link: {Purification Power Patron} con Strelitzia y Fortuna; busca {Theorealized Medius}. Invócalo y busca {Theorealize Past Lull}.",
      "Activa Past Lull e invoca {Medius the Pure} del Deck; busca {Vidolium the Unstable Power Patron of Unity}.",
      "Link: {Haggard Lizardose} con Purification Power Patron y Medius. Haggard destierra a Purification y Theorealized Medius busca {Ars Magna the Finite and the Infinite}.",
      "Destierra Finite para buscar {Ars Magna the Corruption and the Purification}; destiérrala para buscar {Ars Magna \"Citrinitas\"}; con Citrinitas busca {Ars Magna the Division and the Union}. Destierra esta para recuperar Corruption and Purification.",
      "Link: {Mediclius the Extraordinary Power Patron} en la zona extra izquierda con Haggard y Corruption and Purification; Finite y Division and Union vuelven del destierro.",
      "Division and Union destierra Corruption and Purification del Cementerio y roba. Xyz: {Number 90: Galaxy-Eyes Photon Lord} con Finite y Division and Union.",
      "Pon Vidolium en la Zona de Péndulo: se destruye, revive Power Patron y busca {Junoldo the Shadespirit Power Patron}. Coloca Junoldo en Péndulo y guarda su robo.",
      "Rhapsodia manda Corruption and Purification y revive Fortuna al centro. Sube su Nivel a 9 con Patron e invoca {Elfnote June Pride}.",
      "June Pride vuelve al Extra Deck para invocar {Elfnote Regina} y Strelitzia; Regina trae una segunda Lucina.",
      "Link: {I:P Masquerena} con Regina y Lucina.",
      "Strelitzia revive Patron sin bajar Nivel. Junoldo se destruye, robas 2, descartas 1 y añades Regina.",
      "Sincronía: {Adamancipator Risen - Dragite} con Strelitzia y Patron. Coloca tus trampas.",
    ] },
  { id: 'art', deck: 'Artmage Ars Magna', title: "Medius el Puro", seed: ['Medius the Pure', 'Artmage Power Patron'], start: ['Medius the Pure'], other: 0, source: lab + 'practice/artmage-ars-magna',
    end: "Mediclius, Gustav Rocket, Number 38, S:P Little Knight, Artmage Diactorus y Litera, con Citrinitas, Acropolis e Impasto boca abajo.",
    steps: [
      "Invocación Normal de {Medius the Pure}: invoca {Nervedo the Shadebeast Power Patron} del Deck.",
      "Link: {Purification Power Patron} con Medius y Nervedo; Nervedo invoca {Jupredo the Shademachine Power Patron}.",
      "Link: {Beyond the Pendulum} con Purification y Jupredo. Jupredo busca {Prohibited Power Patron Portal - Terminus}; Beyond busca {Junoldo the Shadespirit Power Patron}.",
      "Activa Terminus: manda {Artmage Power Patron} al Cementerio y busca {Vidolium the Unstable Power Patron of Unity}.",
      "Coloca Junoldo (izquierda) y Vidolium (derecha) en las Zonas de Péndulo.",
      "Péndulo: Jupredo y Nervedo desde el Extra Deck. Xyz: {Superdreadnought Rail Cannon Gustav Max}.",
      "Vidolium se destruye y revive Artmage Power Patron; busca {Theorealized Medius}.",
      "Invoca Theorealized Medius y busca {Theorealize Past Lull}.",
      "Efecto de Medius el Puro en el Cementerio: devuelve Beyond the Pendulum al Extra Deck y se invoca.",
      "Artmage Power Patron fusiona {Artmage Diactorus} con él mismo y Medius.",
      "Patron busca {Artmage Academic Arcane Arts Acropolis}; Theorealized Medius busca {Ars Magna the Finite and the Infinite}.",
      "Destierra Finite y busca {Ars Magna the Corruption and the Purification}.",
      "Invoca {Artmage Non-Finito} descartando Past Lull y Sacrificando a Diactorus: coloca {Artmage Impasto -Recapture-}. Finite se invoca desde el destierro.",
      "Destierra Corruption and Purification, busca {Ars Magna \"Citrinitas\"} y con ella {Ars Magna the Division and the Union}.",
      "Destierra Division and Union para recuperar Corruption and Purification.",
      "Link: {Mediclius the Extraordinary Power Patron} con Non-Finito, Corruption and Purification y Theorealized Medius.",
      "Junoldo destruye a Mediclius para robar 2 y descartar 1; Division and Union se invoca y Terminus vuelve con Junoldo.",
      "Activa Acropolis: descarta Terminus y busca {Artmage Graflare}. Invócala, coloca {Artmage Varnish -Alteration-} y busca {Artmage Pact -Awakening-}.",
      "Acropolis otra vez: descarta Awakening y busca {Artmage Litera}; Litera recupera Alteration.",
      "Acropolis por tercera vez: descarta Alteration y busca {Artmage Finmel}.",
      "Division and Union destierra Corruption and Purification y roba 1. Xyz: {Number 38: Hope Harbinger Dragon Titanic Galaxy}.",
      "Invoca Finmel y roba 1. Link: {S:P Little Knight} con Graflare y Finmel.",
      "Destierra Past Lull del Cementerio y revive Diactorus.",
      "Xyz: {Superdreadnought Rail Cannon Gustav Rocket} sobre Gustav Max descartando 1. Termina el turno.",
    ] },
  { id: 'rt', deck: 'Radiant Typhoon', title: "Krosea + Manifestación", seed: ['Radiant Typhoon Krosea', 'Radiant Typhoon Manifestation'], start: ['Radiant Typhoon Krosea', 'Radiant Typhoon Manifestation'], other: 0, source: lab + 'decks/radiant-typhoon',
    end: "Marine Eidolon, Totem Bird, Chant boca abajo, Mandate y dos Mystical Space Typhoon en la mano.",
    steps: [
      "Activa {Radiant Typhoon Manifestation} y manda {Radiant Typhoon Varuroon, the Vibrant Vortex} al Cementerio.",
      "{Radiant Typhoon Krosea} se invoca desde la mano; busca {Radiant Typhoon Chant} y {Mystical Space Typhoon}.",
      "Activa Chant: busca {Radiant Typhoon Eldam} y manda Mystical Space Typhoon al Cementerio.",
      "Activa Mystical Space Typhoon destruyendo tu Chant; coloca Chant desde el Cementerio.",
      "Vibrant Vortex se invoca desde el Cementerio; invoca Eldam.",
      "Eldam busca {Radiant Typhoon Swen}; invócala y busca {Radiant Typhoon Vision}.",
      "Xyz: {Totem Bird} con Eldam y Swen.",
      "Link: {Radiant Typhoon Varuroon, the Marine Eidolon} con Vibrant Vortex y Krosea.",
      "Marine Eidolon manda Vision al Cementerio y recupera Mystical Space Typhoon.",
      "Activa Vision y añade Mystical Space Typhoon.",
      "Marine Eidolon coloca boca arriba {Radiant Typhoon Mandate}.",
    ] },
  { id: 'be', deck: 'Ojos Azules', title: "Doncella de Blanco (jugada básica)", seed: ['Blue-Eyes White Dragon', 'Maiden of White'], start: ['Maiden of White'], other: 0, source: lab + 'practice/blue-eyes',
    note: "Es la jugada gratuita publicada que encontré para Ojos Azules: es básica, no el campo máximo.",
    end: "Blue-Eyes Spirit Dragon y True Light.",
    steps: [
      "Manda {Maiden of White} de la mano al Cementerio y coloca {True Light} boca arriba.",
      "Con True Light coloca {Roar of the Blue-Eyed Dragons} desde el Deck.",
      "Activa Roar e invoca {Blue-Eyes White Dragon} del Deck en Defensa.",
      "Eso activa a la Doncella en el Cementerio y la revive.",
      "Sincronía: {Blue-Eyes Spirit Dragon} con la Doncella y el Dragón Blanco.",
    ] },
];

/** Cartas que la jugada necesita tener en el mazo. */
export const namesIn = (l: Line) => [...new Set([...l.start, ...l.steps.flatMap((s) => [...s.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]))])];

/** ¿Se puede hacer la jugada con esta mano? */
export function playable(l: Line, hand: number[], byId: Map<number, Card>) {
  const rest = hand.map((i) => byId.get(i)!).filter(Boolean);
  for (const n of l.start) {
    const i = rest.findIndex((c) => c.name === n);
    if (i < 0) return false;
    rest.splice(i, 1);
  }
  return (l.spellTrap ? rest.filter((c) => c.frame === 'spell' || c.frame === 'trap') : rest).length >= l.other;
}

/** Jugadas aplicables a un mazo: lleva una carta de inicio o dos de las que la identifican. */
export function linesFor(deck: Deck, byId: Map<number, Card>) {
  const mine = new Set([...deck.main, ...deck.extra].map((i) => byId.get(i)?.name));
  return LINES.filter((l) => l.start.some((n) => mine.has(n)) || l.seed.filter((n) => mine.has(n)).length >= 2);
}
