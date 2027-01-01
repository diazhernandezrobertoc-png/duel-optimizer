import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import worker from '../server/worker.js';
import { d1 } from './d1';
import { unpack } from '../src/core/cards';
import * as D from '../src/core/deck';
import { merge, isBlank } from '../src/core/merge';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const cards = unpack(JSON.parse(readFileSync('public/data/catalog.json', 'utf8')));
const byId = new Map(cards.map((c) => [c.id, c]));
const card = (n: string) => cards.find((c) => c.name === n)!;

test('las cartas con el mismo nombre comparten el máximo de copias', () => {
  let d = D.emptyDeck();
  for (const n of ['Harpie Lady', 'Harpie Lady 1', 'Cyber Harpie Lady', 'Harpie Lady 2']) d = D.add(d, card(n));
  assert.equal(d.main.length, 3);
  assert.match(D.addError(d, card('Harpie Lady 3'), 'main')!, /Máximo 3/);
  const forced = { ...d, main: [...d.main, card('Harpie Lady 3').id] };
  assert.equal(D.validate(forced, byId).filter((x) => x.includes('igual nombre')).length, 1);
  assert.equal(D.add(D.emptyDeck(), card('Harpie Lady Sisters')).main.length, 1);
});

test('al juntar dos dispositivos no se pierde nada', () => {
  const deck = (id: string, updated: number, name = id) => ({ id, name, updated, main: [1], extra: [], side: [] });
  const out = merge({ decks: [deck('a', 5), deck('b', 1, 'vieja')], coleccion: [{ key: 'k', id: 1, qty: 2 }] },
    { decks: [deck('b', 9, 'nueva'), deck('c', 1)], coleccion: [{ key: 'k', id: 1, qty: 1 }, { key: 'j', id: 1, qty: 1 }] });
  assert.deepEqual(out.decks.map((d) => d.name), ['a', 'nueva', 'c']);
  assert.deepEqual(out.coleccion.map((x) => [x.key, x.qty]), [['k', 2], ['j', 1]]);
  assert.ok(isBlank({ decks: [{ name: 'Mazo nuevo', main: [], extra: [], side: [] }], combos: [] }));
});

function app() {
  const { db, DB } = d1(), img = d1(), closed: string[] = [];
  const HUB = { idFromName: () => 1, get: () => ({ fetch: async (u: string, i: any) => { if (u.endsWith('/close')) closed.push(...JSON.parse(i.body).users); return new Response('[]'); } }) };
  const env: any = { DB, IMG: img.DB, HUB, OWNER_CODE_HASH: sha('C') };
  const call = async (path: string, body?: any, cookie?: string, method = body ? 'POST' : 'GET') => {
    const r = await worker.fetch(new Request('https://x.test' + path, { method, body: body && JSON.stringify(body), headers: { origin: 'https://x.test', ...(cookie ? { cookie } : {}) } }), env);
    return { s: r.status, r, cookie: r.headers.get('set-cookie')?.split(';')[0], j: (await r.clone().json().catch(() => ({}))) as any };
  };
  return { db, img: img.db, call, closed, env };
}

test('recuperación con código de un solo uso', async () => {
  const { call } = app();
  const o = await call('/api/register', { email: 'o@x.es', password: sha('a'), code: 'C' });
  assert.equal((await call('/api/recovery', { password: sha('mal') }, o.cookie)).s, 403);
  const { code } = (await call('/api/recovery', { password: sha('a') }, o.cookie)).j;
  assert.match(code, /^([a-z2-9]{5}-){3}[a-z2-9]{5}$/);
  assert.equal((await call('/api/me', undefined, o.cookie)).j.recovery, true);
  assert.equal((await call('/api/recover', { email: 'o@x.es', code: 'otro', password: sha('b') })).s, 401);
  const r = await call('/api/recover', { email: 'o@x.es', code: code.toUpperCase(), password: sha('b') });
  assert.equal(r.s, 200);
  assert.equal((await call('/api/me', undefined, o.cookie)).s, 401, 'las sesiones anteriores se cierran');
  assert.equal((await call('/api/login', { email: 'o@x.es', password: sha('b') })).s, 200);
  assert.equal((await call('/api/recover', { email: 'o@x.es', code, password: sha('c') })).s, 401, 'no sirve dos veces');
});

test('la nube no se pisa, las imágenes van aparte, hay cabeceras y al suspender se corta', async () => {
  const { db, img, call, closed } = app();
  const o = await call('/api/register', { email: 'o@x.es', password: sha('a'), code: 'C' });
  const put = (version: number, data: any) => call('/api/sync', { version, data }, o.cookie, 'PUT');
  assert.equal((await put(0, { n: 1 })).j.version, 1);
  assert.equal((await put(0, { n: 2 })).s, 409);
  assert.equal((await put(1, { n: 3 })).j.version, 2);
  assert.equal((await put(1, { n: 4 })).s, 409);
  assert.equal((await put(2, { n: 'x'.repeat(2000000) })).s, 413);

  db.prepare('insert into images(id, body) values(?,?)').run(7, new Uint8Array([9]));
  const i = await call('/img/7.jpg', undefined, o.cookie);
  assert.equal(i.s, 200);
  assert.equal((img.prepare('select count(*) as n from images').get() as any).n, 1, 'se traslada a la base de imágenes');
  assert.equal((db.prepare('select count(*) as n from images').get() as any).n, 0);
  assert.match(i.r.headers.get('content-security-policy')!, /frame-ancestors 'none'/);
  assert.match(i.r.headers.get('strict-transport-security')!, /max-age/);

  const u = await call('/api/register', { email: 'u@x.es', password: sha('u') });
  const id = (await call('/api/admin/users', undefined, o.cookie)).j.users.find((x: any) => x.email === 'u@x.es').id;
  await call('/api/admin/users/' + id, { action: 'approve', days: 30 }, o.cookie);
  await call('/api/admin/users/' + id, { action: 'suspend' }, o.cookie);
  assert.deepEqual(closed, [id]);
  assert.equal((await call('/api/sync', undefined, u.cookie)).s, 403);
});
