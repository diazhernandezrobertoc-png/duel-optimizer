// El Worker contra SQLite real (mismo dialecto que D1). La IA se sustituye por un doble.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../server/worker.js';

const db = new DatabaseSync(':memory:');
db.exec(readFileSync('server/schema.sql', 'utf8'));
const DB = { prepare: (sql: string) => { let a: any[] = []; const s: any = {
  bind: (...x: any[]) => { a = x.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v)); return s; },
  first: async () => db.prepare(sql).get(...a) ?? null, run: async () => db.prepare(sql).run(...a) }; return s; } };
const env: any = { DB, SRC_BASE: 'https://src.test', AI: { run: async () => ({ response: 'ok [{"add":1}] fin' }) } };
let imageFetches = 0;
globalThis.fetch = (async (u: any) => { if (String(u).includes('ygoprodeck')) { imageFetches++; return new Response(new Uint8Array([1, 2, 3])); } return new Response('x'); }) as any;
const call = (path: string, method = 'GET', body?: any, token?: string) =>
  worker.fetch(new Request('https://app.test' + path, { method, body: body && JSON.stringify(body), headers: token ? { authorization: 'Bearer ' + token } : {} }), env);

test('cuentas, aislamiento y sincronización con conflicto', async () => {
  const cred = { user: 'Ana', password: 'contrasena1' };
  const a = await (await call('/api/register', 'POST', cred)).json() as any;
  assert.ok(a.token);
  assert.equal((await call('/api/register', 'POST', cred)).status, 409);
  assert.equal((await call('/api/login', 'POST', { ...cred, password: 'mala-clave' })).status, 401);
  assert.equal((await call('/api/sync')).status, 401);
  assert.equal(((await (await call('/api/sync', 'PUT', { version: 0, data: { x: 1 } }, a.token)).json()) as any).version, 1);
  assert.equal((await call('/api/sync', 'PUT', { version: 0, data: {} }, a.token)).status, 409);
  const b = await (await call('/api/register', 'POST', { user: 'luis', password: 'contrasena2' })).json() as any;
  assert.equal(((await (await call('/api/sync', 'GET', undefined, b.token)).json()) as any).data, null);
  assert.ok(!db.prepare('select hash from users').all().some((r: any) => r.hash.includes('contrasena')));
});
test('imagen: se descarga una vez y luego sale de la base de datos', async () => {
  await call('/img/46986414.jpg'); const r = await call('/img/46986414.jpg');
  assert.equal(imageFetches, 1); assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [1, 2, 3]);
});
test('IA exige sesión; archivos no permiten salir de la carpeta', async () => {
  assert.equal((await call('/api/ai', 'POST', {})).status, 401);
  const a = await (await call('/api/login', 'POST', { user: 'ana', password: 'contrasena1' })).json() as any;
  assert.deepEqual(((await (await call('/api/ai', 'POST', { goal: 'x' }, a.token)).json()) as any).changes, [{ add: 1 }]);
  assert.equal((await call('/a/b/c')).status, 404);
  assert.equal((await call('/')).headers.get('content-type'), 'text/html; charset=utf-8');
});
