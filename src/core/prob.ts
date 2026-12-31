/** Probabilidad hipergeométrica exacta de ver al menos `min` de `k` copias al robar `n` de `N`. */
export function atLeast(N: number, k: number, n: number, min = 1): number {
  if (n > N || k > N) return 0;
  const C = (a: number, b: number) => { if (b < 0 || b > a) return 0; let r = 1; for (let i = 1; i <= b; i++) r = (r * (a - b + i)) / i; return r; };
  let p = 0;
  for (let i = 0; i < min; i++) p += (C(k, i) * C(N - k, n - i)) / C(N, n);
  return Math.max(0, Math.min(1, 1 - p));
}
export function draw<T>(deck: T[], n: number, rnd = Math.random): T[] {
  const a = deck.slice(), m = Math.min(n, a.length);
  for (let i = 0; i < m; i++) { const j = i + Math.floor(rnd() * (a.length - i)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, m);
}
export function monteCarlo<T>(deck: T[], n: number, runs: number, test: (h: T[]) => boolean, rnd = Math.random) {
  let hits = 0;
  for (let i = 0; i < runs; i++) if (test(draw(deck, n, rnd))) hits++;
  return hits / runs;
}
