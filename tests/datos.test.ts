// Actualización automática: lista oficial, catálogo, fallos, vuelta atrás y avisos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import worker from '../server/worker.js';
import { compare, readOfficial } from '../server/banlist.js';
import { overLimit } from '../src/core/deck';
import { d1 } from './d1';
const { db, DB } = d1(), sha = (s: string) => createHash('sha256').update(s).digest('hex'), SRC = 'https://raw.githubusercontent.com/x/y/aaaa/dist', env: any = { DB, SRC_BASE: SRC, OWNER_CODE_HASH: sha('C') };
const list = (from: string, a: number, b: number, c: number, x = {}) => ({ from, to: ' ', ...Object.fromEntries([a, b, c].map((n, k) => [k, Array.from({ length: n }, (_, i) => ({ nameeng: `C ${k}-${i}`, namespa: `Carta&#x27;${k}-${i}`, cid: String(k * 1000 + i + 1) }))])), ...x });
let official: any = list('19/10/2026', 60, 30, 5), estado: any = null, manifest: any = null, down = false;
globalThis.fetch = (async (u: any) => { u = String(u); const j = (d: any) => (d && !down ? new Response(JSON.stringify(d)) : new Response('', { status: 503 })); return u.includes('yugioh-card.com') ? j(official) : u.includes('/datos/estado.json') ? j(estado) : u.endsWith('/data/manifest.json') ? j(manifest) : u.endsWith('/data/p-0.json') ? j({ cards: {}, u }) : j({ u }); }) as any;
const call = async (path: string, c?: string, body?: any) => { const r = await worker.fetch(new Request('https://a.test' + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { ...(c ? { cookie: c } : {}), ...(body ? { origin: 'https://a.test' } : {}) } }), env); return { s: r.status, c: r.headers.get('set-cookie')?.split(';')[0], j: await r.json().catch(() => null) as any }; };
const at = (d: string) => Date.parse(d + 'T10:23:00Z'), tick = (d: string) => worker.scheduled({ scheduledTime: at(d) }, env), ban = async () => (await call('/data/ban.json', u)).j, notes = (t: string) => (db.prepare('select count(*) n from notifications where text like ?').get('%' + t + '%') as any).n;
let o = '', u = '';
test('lista oficial: se valida entera y nada se supone', () => {
  const r = readOfficial(official); assert.equal(r.date, '2026-10-19'); assert.equal(r.limits[1], 0); assert.equal(r.limits[1001], 1); assert.equal(r.limits[2001], 2); assert.equal(r.names[1][1], "Carta'0-0");
  for (const bad of [null, {}, { ...official, from: '' }, { ...official, from: '31/02/2026' }, { ...official, 1: undefined }, list('19/10/2026', 3, 30, 5), { ...official, 0: [...official[0], { nameeng: 'x', cid: '' }] }, { ...official, 2: [{ nameeng: 'x', cid: '1' }] }]) assert.throws(() => readOfficial(bad));
  assert.ok(compare(r, { ...r, date: '2026-01-01' }).error); assert.equal(compare(r, { ...r, limits: { ...r.limits, 1: 1 } }).changes.length, 1); assert.ok(compare(r, readOfficial(list('20/10/2026', 300, 300, 5))).error);
});
test('el reloj adopta la lista y el catálogo sin que nadie entre', async () => {
  o = (await call('/api/register', undefined, { email: 'o@a.es', password: sha('o'), code: 'C' })).c!; u = (await call('/api/register', undefined, { email: 'u@a.es', password: sha('u') })).c!; assert.equal((await call('/data/ban.json')).s, 401); assert.equal((await call('/data/catalog.json', u)).j.u, SRC + '/data/catalog.json');
  manifest = { sha256: sha('v1'), cards: 14000 }; estado = { revisado: '2026-10-20T05:00:00Z', error: '', version: 'v1', sha256: sha('v1'), commit: 'a'.repeat(40), cartas: 14000, impresiones: 9, lista: '2026-10-19', cambios: {} };
  await tick('2026-10-20'); assert.equal((await ban()).date, '2026-10-19'); assert.equal((await call('/data/catalog.json', u)).j.u, `https://raw.githubusercontent.com/x/y/${'a'.repeat(40)}/data/catalog.json`); assert.equal(notes('lista TCG'), 0, 'la primera vez no avisa');
});
test('lista nueva con fecha futura: avisa, espera y se aplica sola ese día', async () => {
  official = list('01/12/2026', 61, 30, 5); await tick('2026-11-20'); assert.equal((await ban()).date, '2026-10-19'); assert.equal(notes('Entra en vigor el 01/12/2026'), 2); await tick('2026-11-21'); assert.equal(notes('Entra en vigor el 01/12/2026'), 2, 'no repite el aviso');
  down = true; await tick('2026-12-01'); const b = await ban(); assert.equal(b.date, '2026-12-01', 'aunque la web oficial esté caída'); assert.equal(b.ok, false); assert.equal(b.limits[61], 0); assert.equal(notes('Ya está en vigor'), 2); down = false; await tick('2026-12-02'); assert.equal((await ban()).ok, true); assert.equal(notes('Ya está en vigor'), 2);
});
test('datos defectuosos: se conserva lo último válido y se avisa si dura', async () => {
  official = list('02/12/2026', 2, 1, 0); estado = { ...estado, sha256: sha('v2'), commit: 'b'.repeat(40), revisado: '2026-12-03T05:00:00Z' }; await tick('2026-12-03'); let d = (await call('/api/admin/datos', o)).j; assert.equal(d.list.date, '2026-12-01'); assert.ok(d.state.lista.error.includes('tamaño')); assert.ok(d.state.catalogo.error.includes('incompleta')); assert.equal(d.version.version, 'v1');
  for (let i = 0; i < 24; i++) await tick('2026-12-03'); assert.ok([1, 2].includes(notes('llevan un día fallando'))); estado.error = 'solo 3 cartas'; estado.sha256 = sha('v1'); await tick('2026-12-03'); assert.ok((await call('/api/admin/datos', o)).j.state.catalogo.error.includes('solo 3 cartas')); estado.error = ''; await tick('2026-12-20'); assert.ok((await call('/api/admin/datos', o)).j.state.catalogo.error.includes('dos días'));
});
test('panel: solo el propietario; volver atrás pausa y reanudar sigue', async () => {
  official = list('01/12/2026', 61, 30, 5); manifest = { sha256: sha('v2'), cards: 14001 }; estado = { ...estado, version: 'v2', sha256: sha('v2'), commit: 'c'.repeat(40), cartas: 14001, revisado: '2026-12-21T05:00:00Z', cambios: { nuevas: { n: 1, lista: ['X'] } } }; await tick('2026-12-21');
  assert.equal((await call('/api/admin/datos', u)).s, 403); assert.equal((await call('/api/admin/datos', u, { action: 'sync' })).s, 403); let d = (await call('/api/admin/datos', o)).j; assert.equal(d.version.version, 'v2'); assert.equal(d.history.length, 2); assert.equal(d.state.catalogo.error, '');
  assert.equal((await call('/api/admin/datos', o, { action: 'use', version: 'x' })).s, 404); d = (await call('/api/admin/datos', o, { action: 'use', version: sha('v1') })).j; assert.equal(d.version.version, 'v1'); await tick('2026-12-21'); assert.equal((await call('/api/admin/datos', o)).j.version.version, 'v1', 'queda fija'); await call('/api/admin/datos', o, { action: 'resume' }); await tick('2026-12-21'); assert.equal((await call('/api/admin/datos', o)).j.version.version, 'v2');
});
test('mazos: se sabe qué carta incumple y por qué', () => {
  const c = (id: number, ban: string) => ({ id, name: 'N' + id, ban, desc: '', frame: 'effect', tcg: true }) as any, by = new Map([[1, c(1, 'Forbidden')], [2, c(2, 'Limited')], [3, c(3, 'Semi-Limited')], [4, c(4, 'Unlimited')]]); assert.deepEqual(overLimit({ main: [1, 2, 3, 3, 4, 4, 4], extra: [], side: [2, 3] } as any, by), ['N1 está prohibida', 'N2: 2 copias, permitidas 1', 'N3: 3 copias, permitidas 2']);
});
test('el flujo diario publica solo tras validar', () => { const y = readFileSync('.github/workflows/datos.yml', 'utf8'); assert.ok(y.indexOf('validar.mjs') < y.indexOf('git push')); assert.ok(/schedule/.test(y)); });
