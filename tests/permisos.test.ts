// Permisos de administración, modalidades y borrado de cuenta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../server/worker.js';
import { d1 } from './d1';
const { db, DB } = d1(), sha = (s: string) => createHash('sha256').update(s).digest('hex'), env: any = { DB, SRC_BASE: 'https://s', OWNER_CODE_HASH: sha('C') };
const call = async (path: string, c?: string, body?: any) => { const r = await worker.fetch(new Request('https://a.test' + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { ...(c ? { cookie: c } : {}), ...(body ? { origin: 'https://a.test' } : {}) } }), env); return { s: r.status, c: r.headers.get('set-cookie')?.split(';')[0], j: await r.json().catch(() => null) as any }; };
const reg = async (n: string, x = {}) => { const r = await call('/api/register', undefined, { email: n + '@a.es', password: sha(n), ...x }); return { c: r.c!, id: r.j.user.id as string }; };
const n = (sql: string, ...a: any[]) => (db.prepare(sql).get(...a) as any).n;
let o: any, a: any, u: any, v: any;
test('un administrador no puede cambiar contraseñas; el propietario sí, con aviso y motivo', async () => {
  o = await reg('o', { code: 'C' }); a = await reg('a'); u = await reg('u'); v = await reg('v');
  await call('/api/admin/users/' + a.id, o.c, { action: 'role', role: 'admin', reason: 'ayuda' });
  assert.equal((await call('/api/admin/users/' + u.id, a.c, { action: 'password', key: sha('x') })).s, 403);
  assert.equal((await call('/api/login', undefined, { email: 'u@a.es', password: sha('u') })).s, 200);
  assert.equal((await call('/api/admin/users/' + u.id, a.c, { action: 'suspend', reason: 'prueba' })).s, 200); await call('/api/admin/users/' + u.id, a.c, { action: 'reactivate' });
  const e = (await call('/api/admin/activity', o.c)).j.events; assert.ok(e.some((x: any) => x.action === 'role' && x.prev === 'user' && x.detail === 'admin' && x.reason === 'ayuda')); assert.ok(e.some((x: any) => x.action === 'suspend' && x.prev === 'active' && x.reason === 'prueba'));
  assert.equal((await call('/api/admin/users/' + v.id, o.c, { action: 'password', key: sha('v') })).s, 200); v.c = (await call('/api/login', undefined, { email: 'v@a.es', password: sha('v') })).c;
  assert.ok((await call('/api/me', v.c)).j.notifications[0].text.includes('contraseña temporal'));
});
test('avisos: se borran de uno en uno o todos, y solo los propios', async () => {
  const add = (x: any, t: string) => (db.prepare('insert into notifications(user_id, ts, text, seen) values(?, 1, ?, 0) returning id').get(x.id, t) as any).id as number, mine = (x: any) => (db.prepare('select id from notifications where user_id = ? order by id').all(x.id) as any[]).map((r) => r.id); db.prepare('delete from notifications').run();
  const [u1, v1, u2, u3] = [add(u, '1'), add(v, '2'), add(u, '3'), add(u, '4')], del = (c: any, b: any) => call('/api/notifications/delete', c, b);
  assert.equal((await del(undefined, { id: u1 })).s, 401); for (const b of [{}, { id: 'x' }, { id: -1 }, { upto: 0 }, { id: 1.5 }]) assert.equal((await del(u.c, b)).s, 400);
  await del(v.c, { id: u1 }); assert.deepEqual(mine(u), [u1, u2, u3], 'no se borra lo ajeno'); await del(u.c, { id: u1 }); assert.deepEqual(mine(u), [u2, u3]); await del(u.c, { upto: u2 }); assert.deepEqual(mine(u), [u3], 'lo que llegue después se conserva'); assert.deepEqual(mine(v), [v1]);
});
test('modalidades: se piden, solo las concede el propietario y no dan permisos de administración', async () => {
  const about = 'Soy juez de nivel 1, se puede comprobar en mi tienda';
  for (const kind of ['admin', 'owner', 'toString', '']) assert.equal((await call('/api/badges', u.c, { kind, about })).s, 400);
  assert.equal((await call('/api/badges', u.c, { kind: 'judge', about, status: 'verified' })).s, 200); assert.equal((await call('/api/me', u.c)).j.badges[0].status, 'pending');
  assert.equal((await call('/api/badges', u.c, { kind: 'judge', about })).s, 409); assert.equal((await call('/api/badges', u.c, { kind: 'store', about })).s, 400, 'las tiendas tienen su propia solicitud'); assert.equal((await call('/api/badges', u.c, { kind: 'creator', about })).s, 200);
  for (const c of [u.c, a.c]) { assert.equal((await call('/api/admin/badges', c, { user: u.id, kind: 'judge', action: 'verify' })).s, 403); assert.equal((await call('/api/admin/badges', c)).s, 403); }
  assert.equal((await call('/api/admin/badges', o.c)).j.badges.length, 2);
  assert.equal((await call('/api/admin/badges', o.c, { user: u.id, kind: 'judge', action: 'verify' })).s, 200); assert.equal((await call('/api/admin/badges', o.c, { user: u.id, kind: 'creator', action: 'reject' })).s, 400);
  assert.equal((await call('/api/admin/badges', o.c, { user: u.id, kind: 'creator', action: 'reject', reason: 'Falta la web' })).s, 200);
  const me = (await call('/api/me', u.c)).j; assert.equal(me.user.role, 'user'); assert.deepEqual(me.badges.map((b: any) => [b.kind, b.status]).sort(), [['creator', 'rejected'], ['judge', 'verified']]);
  assert.equal((await call('/api/admin/users', u.c)).s, 403); assert.equal((await call('/api/badges', u.c, { kind: 'creator', about })).s, 200);
  assert.equal((await call('/api/admin/badges', o.c, { user: u.id, kind: 'judge', action: 'revoke', reason: 'Caducada' })).s, 200);
});
test('borrar la cuenta: solo la propia, con contraseña, y no queda nada personal', async () => {
  for (const x of [o, u, v]) await call('/api/c/profile', x.c, { username: 'perfil_' + x.id.slice(0, 5), dms: 'all' });
  const sid = (await call('/api/c/servers', o.c, { name: 'Club', visibility: 'public' })).j.id; for (const x of [u, v]) assert.equal((await call(`/api/c/servers/${sid}/join`, x.c, {})).s, 200);
  const ch = (await call('/api/c/state', u.c)).j.servers[0].channels.find((c: any) => c.perms & 2)?.id ?? (await call('/api/c/state', u.c)).j.servers[0].channels[0].id, dm = (await call('/api/c/dms', u.c, { user: v.id })).j.id;
  const sent = [await call(`/api/c/channels/${ch}/messages`, u.c, { text: 'hola canal' }), await call(`/api/c/channels/${dm}/messages`, u.c, { text: 'hola privado' }), await call(`/api/c/channels/${dm}/messages`, v.c, { text: 'respuesta' }), await call(`/api/c/channels/${ch}/messages`, v.c, { text: 'sigo aquí' })];
  assert.ok(n("select count(*) n from c_messages where author = ?", u.id) >= 1, JSON.stringify(sent));
  assert.equal((await call('/api/account/delete', o.c, { password: sha('o') })).s, 403); assert.equal((await call('/api/account/delete', u.c, { password: sha('mal') })).s, 403); assert.equal((await call('/api/account/delete', undefined, { password: sha('u') })).s, 401);
  const before = n('select count(*) n from users'); assert.equal((await call('/api/account/delete', u.c, { password: sha('u'), id: v.id })).s, 200); assert.equal(n('select count(*) n from users'), before - 1);
  assert.equal((await call('/api/me', u.c)).s, 401); assert.equal((await call('/api/login', undefined, { email: 'u@a.es', password: sha('u') })).s, 401);
  for (const t of ['c_profiles', 'c_members', 'c_member_roles', 'saves', 'notifications', 'badges', 'sessions', 'c_reads']) assert.equal(n(`select count(*) n from ${t} where user_id = ?`, u.id), 0, t);
  assert.equal(n("select count(*) n from events where actor = 'u@a.es' or target = 'u@a.es'"), 0); assert.equal(n("select count(*) n from c_messages where text like 'hola%'"), 0); assert.equal(n("select count(*) n from c_messages where text = 'sigo aquí'"), 1);
  assert.equal((await call('/api/c/state', v.c)).j.dms.length, 0); assert.equal((await call(`/api/c/channels/${ch}/messages`, v.c)).s, 200);
});
test('la migración solo añade y conserva lo que había', () => {
  const m = new DatabaseSync(':memory:'); m.exec("create table events (id integer primary key autoincrement, ts integer not null, actor text, target text, action text, detail text); insert into events(ts, actor) values(1, 'x')");
  m.exec(readFileSync('server/migracion-modalidades.sql', 'utf8')); assert.deepEqual({ ...m.prepare('select actor, prev, reason from events').get() }, { actor: 'x', prev: null, reason: null });
});
