// El Worker contra SQLite real (mismo dialecto que D1). Anthropic y las fuentes externas se sustituyen por dobles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import worker from '../server/worker.js';

const db = new DatabaseSync(':memory:');
for (const f of ['schema', 'community', 'market', 'tiendas', 'comunidad2', 'seguridad', 'retos']) db.exec(readFileSync(`server/${f}.sql`, 'utf8'));
const DB = { prepare: (sql: string) => { let a: any[] = []; const s: any = {
  bind: (...x: any[]) => { a = x.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v)); return s; },
  first: async () => db.prepare(sql).get(...a) ?? null, all: async () => ({ results: db.prepare(sql).all(...a) }), run: async () => db.prepare(sql).run(...a) }; return s; } };
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const env: any = { DB, SRC_BASE: 'https://src.test', OWNER_CODE_HASH: sha('CODIGO-DUENO') };
let imageFetches = 0, anthropic: any;
globalThis.fetch = (async (u: any, init?: any) => {
  if (String(u).includes('ygoprodeck')) { imageFetches++; return new Response(new Uint8Array([1, 2, 3])); }
  if (String(u).includes('anthropic')) { anthropic = init; return new Response(JSON.stringify({ content: [{ type: 'text', text: 'hola' }], stop_reason: 'end_turn' })); }
  return new Response('x'); }) as any;
const call = async (path: string, method = 'GET', body?: any, cookie?: string, origin = 'https://app.test') => {
  const r = await worker.fetch(new Request('https://app.test' + path, { method, body: body && JSON.stringify(body), headers: { ...(cookie ? { cookie } : {}), ...(method === 'GET' ? {} : { origin }) } }), env);
  return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], setCookie: r.headers.get('set-cookie'), r, json: () => r.json() as Promise<any> };
};
const pass = (s: string) => sha(s);
const register = (email: string, extra = {}) => call('/api/register', 'POST', { email, password: pass(email), ...extra });
const login = (email: string) => call('/api/login', 'POST', { email, password: pass(email) });
let dueno = '', ana = '', admin = '', anaId = '', duenoId = '', adminId = '';
const act = (cookie: string, id: string, body: any) => call('/api/admin/users/' + id, 'POST', body, cookie);
const me = async (c: string) => (await (await call('/api/me', 'GET', undefined, c)).json()).user;

test('propietario: solo con el código, una vez; nadie se hace administrador', async () => {
  assert.equal((await register('x@a.com', { code: 'otro' })).status, 403);
  const o = await register('dueno@a.com', { code: 'CODIGO-DUENO' });
  assert.equal(o.status, 200); assert.match(o.setCookie!, /HttpOnly; Secure; SameSite=Strict/);
  dueno = o.cookie!; const u = await me(dueno); duenoId = u.id;
  assert.equal(u.role, 'owner'); assert.equal(u.state, 'active');
  assert.equal((await register('y@a.com', { code: 'CODIGO-DUENO' })).status, 403);
  const t = await register('truco@a.com', { role: 'owner', status: 'active' });
  assert.equal((await me(t.cookie!)).role, 'user'); assert.equal((await me(t.cookie!)).state, 'active');
  assert.ok(!db.prepare('select hash from users').all().some((r: any) => r.hash === pass('dueno@a.com')));
});
test('registro libre: entra al momento como usuario normal', async () => {
  const a = await register('ana@a.com'); ana = a.cookie!; const u = await me(ana); anaId = u.id;
  assert.equal(u.state, 'active'); assert.equal(u.role, 'user'); assert.equal(u.expires, null);
  assert.equal((await call('/data/catalog.json', 'GET', undefined, ana)).status, 200);
  for (const p of ['/api/claude', '/api/admin/users']) assert.equal((await call(p, 'GET', undefined, ana)).status, 403, p);
  assert.equal((await call('/data/catalog.json')).status, 401);
  assert.equal((await register('ana@a.com')).status, 409);
});
test('cuenta que el propietario deja pendiente: entra, pero sin acceso', async () => {
  await act(dueno, anaId, { action: 'pending' });
  assert.equal((await me(ana)).state, 'pending');
  for (const p of ['/api/sync', '/data/catalog.json', '/img/1.jpg']) assert.equal((await call(p, 'GET', undefined, ana)).status, 403, p);
  assert.equal((await (await call('/api/me', 'GET', undefined, dueno)).json()).pending, 1);
});
test('con la comprobación contra robots activa, sin superarla no se crea la cuenta', async () => {
  env.TURNSTILE_SECRET = 'secreto'; env.TURNSTILE_SITEKEY = 'clave-publica';
  const old = globalThis.fetch;
  globalThis.fetch = (async (u: any, i?: any) => String(u).includes('siteverify') ? new Response(JSON.stringify({ success: i.body.get('response') === 'bueno' })) : old(u, i)) as any;
  assert.equal((await register('robot@a.com')).status, 403);
  assert.equal((await register('robot@a.com', { captcha: 'malo' })).status, 403);
  assert.equal((await register('persona@a.com', { captcha: 'bueno' })).status, 200);
  const cfg = await (await call('/api/config')).json();
  assert.deepEqual(cfg, { turnstile: 'clave-publica', registro: true, titular: '', contacto: '' });
  globalThis.fetch = old; delete env.TURNSTILE_SECRET; delete env.TURNSTILE_SITEKEY;
});
test('sin permiso no se puede administrar ni activarse', async () => {
  assert.equal((await act(ana, anaId, { action: 'approve', months: 12 })).status, 403);
  assert.equal((await act(ana, anaId, { action: 'role', role: 'admin' })).status, 403);
  assert.equal((await call('/api/admin/users/' + anaId, 'POST', { action: 'approve', days: 30 }, dueno, 'https://fitlab.test')).status, 403);
});
test('aprobación por 30 días, caducidad, renovación y suspensión', async () => {
  assert.equal((await act(dueno, anaId, { action: 'approve', days: 30 })).status, 200);
  let u = await me(ana); assert.equal(u.state, 'active'); assert.ok(Math.abs(u.expires - Date.now() - 30 * 864e5) < 5000);
  assert.equal((await call('/data/catalog.json', 'GET', undefined, ana)).status, 200);
  db.prepare('update users set expires = ? where id = ?').run(Date.now() - 1000, anaId);
  assert.equal((await me(ana)).state, 'expired');
  assert.equal((await login('ana@a.com')).status, 200);
  assert.equal((await call('/api/sync', 'GET', undefined, ana)).status, 403);
  assert.equal((await call('/data/catalog.json', 'GET', undefined, ana)).status, 403);
  await act(dueno, anaId, { action: 'extend', months: 3 });
  u = await me(ana); assert.equal(u.state, 'active'); assert.ok(u.expires > Date.now() + 85 * 864e5);
  await act(dueno, anaId, { action: 'suspend' });
  assert.equal((await me(ana)).state, 'suspended'); assert.equal((await call('/api/sync', 'GET', undefined, ana)).status, 403);
  await act(dueno, anaId, { action: 'reactivate' }); assert.equal((await me(ana)).state, 'active');
  await act(dueno, anaId, { action: 'dates', activated: '2099-01-01', expires: '2099-12-31' }); assert.equal((await me(ana)).state, 'scheduled');
  assert.equal((await act(dueno, anaId, { action: 'extend', until: '2000-01-01' })).status, 400);
  await act(dueno, anaId, { action: 'dates', activated: '2020-01-01', expires: '2099-12-31' });
});
test('sincronización privada por usuario', async () => {
  assert.equal((await (await call('/api/sync', 'PUT', { version: 0, data: { x: 1 } }, ana)).json()).version, 1);
  assert.equal((await call('/api/sync', 'PUT', { version: 0, data: {} }, ana)).status, 409);
  assert.equal((await (await call('/api/sync', 'GET', undefined, dueno)).json()).data, null);
});
test('un administrador no toca al propietario ni roles; el bloqueo cierra la sesión', async () => {
  const a = await register('jefe@a.com'); admin = a.cookie!; adminId = (await me(admin)).id;
  await act(dueno, adminId, { action: 'approve', months: 12 }); await act(dueno, adminId, { action: 'role', role: 'admin' });
  assert.equal((await call('/api/admin/users', 'GET', undefined, admin)).status, 200);
  for (const action of ['suspend', 'block', 'password', 'notes', 'role']) assert.equal((await act(admin, duenoId, { action, role: 'user', key: pass('z') })).status, 403, action);
  assert.equal((await act(dueno, duenoId, { action: 'block' })).status, 403);
  assert.equal((await act(admin, adminId, { action: 'extend', months: 12 })).status, 403);
  assert.equal((await act(admin, anaId, { action: 'role', role: 'admin' })).status, 403);
  assert.equal((await call('/api/claude', 'GET', undefined, admin)).status, 403);
  assert.equal((await call('/api/admin/settings', 'GET', undefined, admin)).status, 403);
  await act(admin, anaId, { action: 'block' });
  assert.equal((await call('/api/me', 'GET', undefined, ana)).status, 401);
  assert.equal((await login('ana@a.com')).status, 403);
  assert.equal((await act(admin, anaId, { action: 'reactivate' })).status, 403);
});
test('Claude: solo propietario, clave en el servidor', async () => {
  assert.equal((await call('/api/claude', 'POST', { messages: [] })).status, 401);
  assert.equal((await call('/api/claude', 'POST', { messages: [{ role: 'user', content: 'x' }] }, dueno)).status, 503);
  env.ANTHROPIC_API_KEY = 'clave-secreta';
  const r = await call('/api/claude', 'POST', { messages: [{ role: 'user', content: 'x' }], system: 'otro' }, dueno);
  const text = await r.r.text(); assert.match(text, /hola/); assert.ok(!text.includes('clave-secreta'));
  assert.equal(anthropic.headers['x-api-key'], 'clave-secreta'); assert.ok(!anthropic.body.includes('otro"'));
});
test('registro cerrado, cierre de sesión, imágenes y rutas', async () => {
  await call('/api/admin/settings', 'POST', { registro: false, contacto: 'escríbeme' }, dueno);
  assert.equal((await register('tarde@a.com')).status, 403);
  await call('/img/46986414.jpg', 'GET', undefined, dueno); const r = await call('/img/46986414.jpg', 'GET', undefined, dueno);
  assert.equal(imageFetches, 1); assert.deepEqual([...new Uint8Array(await r.r.arrayBuffer())], [1, 2, 3]);
  assert.equal((await call('/a/b/c')).status, 404);
  assert.equal((await call('/')).r.headers.get('content-type'), 'text/html; charset=utf-8');
  await call('/api/logout', 'POST', {}, dueno); assert.equal((await call('/api/me', 'GET', undefined, dueno)).status, 401);
});

test('saludo personalizable: propio de cada cuenta y con límite de longitud', async () => {
  const o = (await login('dueno@a.com')).cookie!;
  assert.equal((await call('/api/greeting', 'POST', { name: 'Fuera' })).status, 401);
  assert.equal((await call('/api/greeting', 'POST', { top: 'Hola', name: 'x'.repeat(99), text: '' }, o)).status, 200);
  const g = (await (await call('/api/me', 'GET', undefined, o)).json()).greeting;
  assert.equal(g.top, 'Hola'); assert.equal(g.name.length, 30); assert.equal(g.text, '');
});

test('novedades: lo publicado es público; borradores, programadas y retiradas no', async () => {
  dueno = (await login('dueno@a.com')).cookie!;
  const news = (body: any, c = dueno) => call('/api/admin/news', 'POST', body, c);
  const publicas = async () => (await (await call('/api/news')).json()).news.map((n: any) => n.title);
  assert.equal((await news({ title: 'x' }, '')).status, 401);
  db.exec('delete from limits'); await call('/api/admin/settings', 'POST', { registro: true }, dueno); const alta = await register('lector@a.com'); const lector = alta.cookie!; assert.equal(alta.status, 200, JSON.stringify(await alta.json()));
  assert.equal((await news({ title: 'x' }, lector)).status, 403);
  assert.equal((await news({ title: 'Publicada', text: 't', category: 'Torneos' })).status, 200);
  const jpg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 1, 2]).toString('base64');
  assert.equal((await news({ title: 'Borrador', draft: true, upload: jpg })).status, 200);
  assert.equal((await news({ title: 'Programada', publish_at: Date.now() + 864e5 })).status, 200);
  assert.equal((await news({ title: 'Retirada', publish_at: Date.now() - 2 * 864e5, retire_at: Date.now() - 864e5 })).status, 200);
  assert.equal((await news({ title: 'Fijada', pinned: true, publish_at: Date.now() - 3 * 864e5 })).status, 200);
  assert.deepEqual(await publicas(), ['Fijada', 'Publicada']);
  const all = (await (await call('/api/admin/news', 'GET', undefined, dueno)).json()).news;
  const draft = all.find((n: any) => n.title === 'Borrador');
  const img = `/media/${draft.image}.jpg`;
  assert.equal((await call(img)).status, 404, 'la imagen de un borrador no es pública');
  assert.equal((await call(img, 'GET', undefined, dueno)).status, 200);
  assert.equal((await news({ id: draft.id, title: 'Ya publicada' })).status, 200);
  assert.equal((await call(img)).status, 200);
  assert.deepEqual(await publicas(), ['Fijada', 'Ya publicada', 'Publicada']);
  assert.equal((await news({ title: 'mala', link: 'javascript:alert(1)' })).status, 400);
  assert.equal((await news({ title: 'mala', upload: 'data:image/jpeg;base64,AAAA' })).status, 400);
  assert.equal((await news({ remove: draft.id })).status, 200);
  assert.equal((await call(img, 'GET', undefined, dueno)).status, 404, 'al borrar se borra la imagen');
});
