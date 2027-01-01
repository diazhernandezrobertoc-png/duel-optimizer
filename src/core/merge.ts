// Junta los datos de dos dispositivos sin perder ninguno.
export type Data = Record<string, any[]>;
const emptyDeck = (d: any) => d.name === 'Mazo nuevo' && !d.main?.length && !d.extra?.length && !d.side?.length;
export const isBlank = (d: Data) => Object.entries(d).every(([k, v]) => !v?.length || (k === 'decks' && v.every(emptyDeck)));

/** Une por identificador. En los mazos gana el más reciente; en lo demás, lo de este dispositivo. */
export function merge(local: Data, cloud: Data): Data {
  const out: Data = {};
  for (const k of new Set([...Object.keys(local), ...Object.keys(cloud)])) {
    const all = new Map<string, any>();
    for (const x of cloud[k] ?? []) all.set(String(x.id && k !== 'coleccion' && k !== 'compra' ? x.id : x.key), x);
    const mine = (local[k] ?? []).map((x) => {
      const id = String(x.id && k !== 'coleccion' && k !== 'compra' ? x.id : x.key), other = all.get(id);
      all.delete(id);
      return k === 'decks' && other && (other.updated ?? 0) > (x.updated ?? 0) ? other : x;
    });
    let list = [...mine, ...all.values()];
    if (k === 'decks' && list.some((d) => !emptyDeck(d))) list = list.filter((d) => !emptyDeck(d));
    out[k] = list;
  }
  return out;
}
