export type Zone = 'main' | 'extra' | 'side';
export type Ban = 'Forbidden' | 'Limited' | 'Semi-Limited' | 'Unlimited';
export interface Card {
  id: number; altIds: number[]; konamiId?: number;
  name: string; nameEs?: string; esSource?: string; textEs?: string;
  esStatus: 'oficial' | 'secundaria' | 'pendiente'; materials?: string; metacard?: number;
  desc: string; type: string; frame: string; race: string; attribute?: string;
  level?: number; link?: number; atk?: number; def?: number; archetypes: string[];
  ban: Ban; tcg: boolean;
  /** Cartas que cuentan como el mismo nombre (incluida ella) para el máximo de copias. */
  same?: number[];
  sets: { lang: string; code: string; name: string; rarity: string; cm: [string, number][] }[];
}
export interface Deck { updated?: number;
  id: string; name: string; updated: number;
  main: number[]; extra: number[]; side: number[];
  roles: Record<number, Role[]>;
}
export type Role = 'starter' | 'extender' | 'handtrap' | 'interrupt' | 'breaker' | 'recovery';
export interface Owned { key: string; id: number; code: string; rarity: string; lang: string; condition: string; qty: number; wanted: number }
export interface Step { card: number; action: string; zone: string; needs: string; result: string }
export interface Combo { id: string; name: string; pieces: number[]; steps: Step[]; board: string }
export interface Result { id: string; tournament: string; date: string; place: string; archetype: string; source: string; player?: string; main: number[]; extra: number[]; side: number[] }
