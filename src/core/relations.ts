import type { Card, Zone } from './types';
import { isExtra, kind, isToken } from './cards';
import { zoneFor } from './deck';

export type Group = 'direct' | 'archetype' | 'synergy' | 'extra' | 'protection' | 'generic';
export const GROUPS: Record<Group, string> = {
  direct: 'Soporte directo', archetype: 'Mismo arquetipo', synergy: 'Sinergias',
  extra: 'Extra Deck compatible', protection: 'Protección', generic: 'Genéricas',
};
export type Evidence = 'texto' | 'arquetipo' | 'mecánica' | 'heurística';
export interface Relation { card: Card; group: Group; evidence: Evidence; confidence: 'alta' | 'media' | 'baja'; reason: string; zone: Zone }
const CONFIDENCE = { texto: 'alta', arquetipo: 'alta', 'mecánica': 'media', 'heurística': 'baja' } as const;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "X" monster / "X" card se refiere al arquetipo X, no a la carta llamada X. */
const asArchetype = (name: string) => new RegExp(`"${esc(name)}"(?: (?:Ritual|Fusion|Synchro|Xyz|Link|Pendulum|Normal|Effect))? (?:monsters?|cards?|Spells?|Traps?)\\b`, 'g');
export const treatedAs = (c: Card) => [...c.desc.matchAll(/name is (?:always )?treated as "([^"]+)"/g)].map((m) => m[1]);

const quoted = (s: string) => [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const sentences = (s: string) => s.split(/(?<=[.;])\s+|\n+/);
const materials = (c: Card) => (isExtra(c) ? c.materials ?? c.desc.split(/\r?\n/).find((l) => !l.startsWith('(')) ?? '' : '');

/** Clasifica una mención literal del nombre según la frase que la contiene. */
export function directReason(other: Card, name: string, isSeries = false): string | null {
  const q = `"${name}"`;
  const text = isSeries ? other.desc.replace(asArchetype(name), '') : other.desc;
  if (!text.includes(q)) return null;
  if (materials(other).includes(q)) return `La usa como material: «${materials(other)}»`;
  const hits = sentences(text).filter((s) => s.includes(q));
  const s = hits.find((h) => !new RegExp(`except[^.;:]*${esc(q)}`, 'i').test(h));
  if (!s) return null; // solo aparece como exclusión
  const verb = /Special Summon|Fusion Summon|Ritual Summon/i.test(s) ? 'Puede intervenir en su invocación'
    : /to your hand/i.test(s) && /GY|Graveyard|banish/i.test(s) ? 'Puede recuperarla'
    : /to your hand/i.test(s) ? 'Puede buscarla o añadirla'
    : /If you control|while you control|Requires|Must/i.test(s) ? 'La requiere o la tiene como condición'
    : 'La menciona por su nombre';
  return `${verb}. Texto (inglés): «${s.trim()}»`;
}

/** Solo acepta materiales genéricos que se pueden comprobar entero; si hay otra condición, devuelve null. */
export function genericMaterial(extra: Card, c: Card): string | null {
  if (kind(c) !== 'monster' || isExtra(c) || c.level == null) return null;
  const m = materials(extra).trim();
  const x = m.match(/^(\d+) Level (\d+)(?: ([A-Z]+))? monsters$/);
  if (extra.frame.startsWith('xyz') && x && Number(x[2]) === c.level && (!x[3] || x[3] === c.attribute))
    return `Rango ${x[2]}: «${m}». ${c.name} es de Nivel ${c.level} y cumple como uno de los materiales.`;
  const s = m.match(/^1 Tuner \+ 1\+ non-Tuner monsters$/);
  if (extra.frame.startsWith('synchro') && s && extra.level! > c.level)
    return `Sincronía genérica de Nivel ${extra.level}; ${c.name} puede aportar ${c.level} niveles.`;
  return null;
}

const protects = /(cannot be destroyed|negate the activation|cannot be targeted)/i;
const handtrap = /discard this card|send this card from your hand/i;

export function relations(src: Card, all: Card[]): Relation[] {
  const out: Relation[] = [];
  const srcNames = new Set(quoted(src.desc));
  const names = [src.name, ...treatedAs(src)];
  const isSeries = src.archetypes.includes(src.name);
  const race = src.race && kind(src) === 'monster' ? new RegExp(`\\b${src.race}(?:-Type)? monsters?\\b`) : null;
  for (const c of all) {
    if (c.id === src.id || !c.tcg || isToken(c)) continue;
    const push = (group: Group, evidence: Evidence, reason: string) =>
      out.push({ card: c, group, evidence, confidence: CONFIDENCE[evidence], reason, zone: zoneFor(c) });
    const d = directReason(c, src.name, isSeries);
    if (d) { push('direct', 'texto', d); continue; }
    if (srcNames.has(c.name) && directReason(src, c.name, c.archetypes.includes(c.name))) { push('direct', 'texto', `${src.name} la menciona en su texto.`); continue; }
    const alias = treatedAs(c).find((n) => names.includes(n));
    if (alias) { push('direct', 'texto', `Su nombre se trata como «${alias}».`); continue; }
    const shared = src.archetypes.find((a) => c.archetypes.includes(a));
    if (shared) {
      const p = protects.test(c.desc);
      push(p ? 'protection' : 'archetype', 'arquetipo', `Pertenece al arquetipo «${shared}».` + (p ? ' Su texto incluye protección o negación; revisa a qué se aplica.' : ''));
      continue;
    }
    const mentioned = src.archetypes.find((a) => c.desc.includes(`"${a}"`) && !new RegExp(`except[^.;:]*"${esc(a)}"`, 'i').test(c.desc));
    if (mentioned) { push('synergy', 'texto', `Su texto menciona el arquetipo «${mentioned}».`); continue; }
    const g = genericMaterial(c, src);
    if (g) { push('extra', 'mecánica', g); continue; }
    if (race && race.test(c.desc)) {
      push('synergy', 'mecánica', `Su texto habla de monstruos de tipo ${src.race}. Comprueba las condiciones: no es soporte específico.`);
      continue;
    }
    if (kind(c) === 'monster' && handtrap.test(c.desc))
      push('generic', 'heurística', 'Posible handtrap (se puede usar descartándola o desde la mano). No es específica de esta carta.');
  }
  return out;
}
