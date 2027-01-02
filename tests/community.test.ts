// Comunidad: varias cuentas reales contra el Worker, comprobando permisos y comunicación.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from '../server/worker.js';
import { P } from '../server/community.js';
import { d1 } from './d1';

const { db, DB, stats } = d1();
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const signals: any[] = [];
const HUB = { idFromName: () => 1, get: () => ({ fetch: async (u: any, init?: any) => { const url = String(u.url ?? u); if (url.endsWith('/online')) return new Response('[]'); signals.push(JSON.parse(init.body)); return new Response('ok'); } }) };
const env: any = { DB, HUB, SRC_BASE: 'https://src.test', OWNER_CODE_HASH: sha('CODIGO') };

let peak = 0;
const raw = async (path: string, cookie = '', init: RequestInit = {}) => {
  stats.queries = 0;
  const r = await worker.fetch(new Request('https://app.test' + path, { ...init, headers: { cookie, origin: 'https://app.test', ...(init.headers ?? {}) } }), env);
  peak = Math.max(peak, stats.queries);
  assert.ok(stats.queries <= 50, `${path}: ${stats.queries} consultas (máximo 50)`);
  return r;
};
const api = async (cookie: string, path: string, body?: any) => {
  const r = await raw(path, cookie, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json() as any) };
};
const users: Record<string, { c: string; id: string }> = {};
async function account(name: string, extra: any = {}, approve = true) {
  db.exec('delete from limits');
  const r = await raw('/api/register', '', { method: 'POST', body: JSON.stringify({ email: name + '@a.com', password: sha(name), ...extra }) });
  const c = r.headers.get('set-cookie')!.split(';')[0];
  const id = (await api(c, '/api/me')).user.id;
  users[name] = { c, id };
  // El registro es libre; para probar una cuenta sin acceso, el propietario la deja pendiente.
  if (!approve) await api(users.dueno.c, '/api/admin/users/' + id, { action: 'pending' });
}
const u = (n: string) => users[n].c;
const state = (n: string) => api(u(n), '/api/c/state');
let sid = 0, code = '';
const server = async (n: string) => (await state(n)).servers.find((s: any) => s.id === sid);
const channel = async (n: string, name: string) => (await server(n)).channels.find((c: any) => c.name === name);
const role = async (name: string) => (await server('dueno')).roles.find((r: any) => r.name === name);
const say = async (n: string, key: string, text: string, extra = {}) => { db.prepare('update c_messages set ts = ts - 61000').run(); return api(u(n), `/api/c/channels/${key}/messages`, { text, ...extra }); };
const read = (n: string, key: string) => api(u(n), `/api/c/channels/${key}/messages`);

test('perfiles: nombre obligatorio y único, sin correos', async () => {
  await account('dueno', { code: 'CODIGO' });
  for (const n of ['admin', 'mod', 'ana', 'invi', 'fuera']) await account(n);
  await account('pendiente', {}, false);
  assert.equal((await api(u('pendiente'), '/api/c/state')).status, 403);
  assert.equal((await api('', '/api/c/state')).status, 401);
  assert.equal((await api(u('ana'), '/api/c/servers/1/join', {})).status, 409, 'sin perfil no se participa');
  for (const n of ['dueno', 'admin', 'mod', 'ana', 'invi', 'fuera']) assert.equal((await api(u(n), '/api/c/profile', { username: n })).status, 200, n);
  assert.equal((await api(u('fuera'), '/api/c/profile', { username: 'ANA' })).status, 409);
  assert.equal((await api(u('fuera'), '/api/c/profile', { username: 'a b' })).status, 400);
});

test('solo el propietario crea comunidades; se entra por invitación', async () => {
  assert.equal((await api(u('ana'), '/api/c/servers', { name: 'x' })).status, 403);
  sid = (await api(u('dueno'), '/api/c/servers', { name: 'Duelistas', description: 'TCG', visibility: 'invite' })).id;
  const s = await server('dueno');
  assert.equal(s.channels.length, 13); assert.equal(s.categories.length, 3); assert.equal(s.roles.length, 4);
  assert.equal((await state('ana')).servers.length, 0);
  assert.equal((await api(u('ana'), `/api/c/servers/${sid}/members`)).status, 403);
  assert.equal((await api(u('ana'), `/api/c/servers/${sid}/join`, {})).status, 403, 'no es pública');
  code = (await api(u('dueno'), `/api/c/servers/${sid}/invites`, { days: 7 })).invites[0].code;
  for (const n of ['admin', 'mod', 'ana', 'fuera']) assert.equal((await api(u(n), '/api/c/join', { code })).id, sid);
  assert.equal((await api(u('ana'), `/api/c/servers/${sid}/invites`, {})).status, 403);
  const guest = (await api(u('dueno'), `/api/c/servers/${sid}/invites`, { guest: true, uses: 1 })).invites.find((i: any) => i.guest).code;
  assert.equal((await api(u('invi'), '/api/c/join', { code: guest })).id, sid);
  assert.deepEqual((await server('invi')).channels.map((c: any) => c.name), ['bienvenida', 'anuncios']);
  for (const [n, r] of [['admin', 'Administrador'], ['mod', 'Moderador']]) assert.equal((await api(u('dueno'), `/api/c/servers/${sid}/members`, { action: 'roles', user: users[n].id, roles: [(await role(r)).id] })).status, 200);
});

test('mensajes entre cuentas: respuesta, reacción, menciones y no leídos', async () => {
  const g = (await channel('ana', 'general')).id;
  signals.length = 0;
  const first = await say('ana', g, 'Hola @mod, ¿jugamos?');
  assert.equal(first.status, 200);
  assert.ok(signals.at(-1).users.includes(users.mod.id) && !signals.at(-1).users.includes(users.invi.id), 'la señal solo llega a quien ve el canal');
  assert.equal((await read('mod', g)).messages[0].text, 'Hola @mod, ¿jugamos?');
  assert.equal((await channel('mod', 'general')).unread, true);
  await api(u('mod'), `/api/c/channels/${g}/read`, {});
  assert.equal((await channel('mod', 'general')).unread, false);
  assert.equal((await say('mod', g, 'Vale', { reply: first.id })).status, 200);
  const notes = (await api(u('ana'), '/api/c/notifications')).items;
  assert.match(notes[0].text, /mod te ha respondido/);
  await api(u('mod'), `/api/c/messages/${first.id}`, { action: 'react', emoji: '👍' });
  await api(u('ana'), `/api/c/messages/${first.id}`, { action: 'react', emoji: '👍' });
  const m = (await read('ana', g)).messages;
  assert.deepEqual(m[0].reactions, [{ emoji: '👍', n: 2, mine: true }]); assert.equal(m[1].reply.username, 'ana');
  assert.equal((await api(u('ana'), `/api/c/messages/${first.id}`, { action: 'react', emoji: 'hola' })).status, 400);
  assert.equal((await api(u('ana'), `/api/c/channels/${g}/typing`, {})).status, 200);
  assert.equal(signals.at(-1).msg.name, 'ana'); assert.ok(!signals.at(-1).users.includes(users.ana.id));
  assert.equal((await api(u('ana'), `/api/c/search?channel=${g}&q=jugamos`)).results.length, 1);
  assert.ok(!JSON.stringify([await state('ana'), await api(u('ana'), `/api/c/servers/${sid}/members`), m]).includes('@a.com'), 'nunca salen correos');
});

test('editar, borrar y fijar según quién seas', async () => {
  const g = (await channel('ana', 'general')).id;
  const id = (await say('ana', g, 'texto original')).id;
  assert.equal((await api(u('fuera'), `/api/c/messages/${id}`, { action: 'edit', text: 'x' })).status, 403);
  assert.equal((await api(u('mod'), `/api/c/messages/${id}`, { action: 'edit', text: 'x' })).status, 403, 'ni el moderador edita lo ajeno');
  assert.equal((await api(u('ana'), `/api/c/messages/${id}`, { action: 'edit', text: 'texto nuevo' })).status, 200);
  assert.equal((await api(u('ana'), `/api/c/messages/${id}`, { action: 'pin', on: true })).status, 403);
  assert.equal((await api(u('fuera'), `/api/c/messages/${id}`, { action: 'delete' })).status, 403);
  assert.equal((await api(u('mod'), `/api/c/messages/${id}`, { action: 'pin', on: true })).status, 200);
  assert.equal((await api(u('ana'), `/api/c/channels/${g}/messages?pinned=1`)).messages.length, 1);
  assert.equal((await api(u('mod'), `/api/c/messages/${id}`, { action: 'delete' })).status, 200);
  assert.ok(!(await read('ana', g)).messages.some((m: any) => m.id === id));
  const boss = (await say('dueno', g, 'soy el propietario')).id;
  for (const n of ['mod', 'admin']) assert.equal((await api(u(n), `/api/c/messages/${boss}`, { action: 'delete' })).status, 403, n);
});

test('canales de anuncios, privados y cerrados a la escritura', async () => {
  const a = (await channel('ana', 'anuncios')).id;
  assert.equal((await say('ana', a, 'hola')).status, 403);
  assert.equal((await say('dueno', a, 'Torneo el sábado')).status, 200);
  assert.match((await api(u('ana'), '/api/c/notifications')).items[0].text, /anuncios/);
  assert.equal((await api(u('ana'), `/api/c/servers/${sid}/channels`, { name: 'mio' })).status, 403);
  const member = (await role('Miembro')).id, mod = (await role('Moderador')).id;
  await api(u('dueno'), `/api/c/servers/${sid}/channels`, { name: 'Sala Staff', overrides: [{ role: member, view: -1 }, { role: mod, view: 1 }] });
  const staff = (await channel('dueno', 'sala-staff')).id;
  assert.equal(await channel('ana', 'sala-staff'), undefined);
  assert.equal((await read('ana', staff)).status, 403);
  assert.equal((await say('ana', staff, 'x')).status, 403);
  assert.equal((await api(u('ana'), `/api/c/search?channel=${staff}&q=to`)).status, 403);
  signals.length = 0;
  assert.equal((await say('mod', staff, 'secreto')).status, 200);
  assert.ok(!signals.at(-1).users.includes(users.ana.id));
  const g = (await channel('ana', 'general')).id;
  assert.equal((await api(u('ana'), `/api/c/search?channel=${g}&q=secreto`)).results.length, 0, 'la búsqueda no muestra canales ocultos');
  await api(u('dueno'), `/api/c/servers/${sid}/channels`, { id: Number(g.slice(1)), overrides: [{ role: member, send: -1 }] });
  assert.equal((await say('ana', g, 'x')).status, 403);
  await api(u('dueno'), `/api/c/servers/${sid}/channels`, { id: Number(g.slice(1)), overrides: [{ role: member }], archived: true });
  assert.equal((await say('dueno', g, 'x')).status, 403, 'archivado: nadie escribe');
  await api(u('dueno'), `/api/c/servers/${sid}/channels`, { id: Number(g.slice(1)), archived: false });
  assert.equal((await say('ana', g, 'vuelvo')).status, 200);
});

test('jerarquía: nadie toca al propietario ni se da más poder', async () => {
  const path = `/api/c/servers/${sid}/members`, admin = (await role('Administrador')).id, member = (await role('Miembro')).id;
  for (const n of ['admin', 'mod']) for (const action of ['kick', 'ban', 'timeout', 'roles']) assert.equal((await api(u(n), path, { action, user: users.dueno.id, minutes: 5, roles: [] })).status, 403, n + action);
  assert.equal((await api(u('mod'), path, { action: 'kick', user: users.admin.id })).status, 403);
  assert.equal((await api(u('mod'), path, { action: 'roles', user: users.ana.id, roles: [admin] })).status, 403);
  assert.equal((await api(u('admin'), path, { action: 'roles', user: users.ana.id, roles: [admin] })).status, 403, 'no asigna un rango igual al suyo');
  assert.equal((await api(u('admin'), path, { action: 'roles', user: users.admin.id, roles: [admin] })).status, 403);
  const roles = `/api/c/servers/${sid}/roles`;
  assert.equal((await api(u('admin'), roles, { name: 'Dios', perms: P.SERVER | P.VIEW })).status, 403, 'no concede lo que no tiene');
  assert.equal((await api(u('admin'), roles, { id: admin, perms: 32767 })).status, 403);
  assert.equal((await api(u('admin'), roles, { name: 'Juez', color: '#ff0000', perms: P.VIEW | P.SEND, pos: 999 })).status, 200);
  assert.ok((await role('Juez')).pos < 30);
  assert.equal((await api(u('admin'), path, { action: 'roles', user: users.ana.id, roles: [member, (await role('Juez')).id] })).status, 200);
  assert.equal((await api(u('admin'), `/api/c/servers/${sid}/delete`, {})).status, 403);
  assert.equal((await api(u('admin'), `/api/c/servers/${sid}`, { name: 'Robada' })).status, 403);
  assert.equal((await api(u('dueno'), `/api/c/servers/${sid}/leave`, {})).status, 403);
});

test('moderación: silencio, expulsión, veto, denuncias y registro', async () => {
  const path = `/api/c/servers/${sid}/members`, g = (await channel('ana', 'general')).id;
  assert.equal((await api(u('mod'), path, { action: 'timeout', user: users.fuera.id, minutes: 10 })).status, 200);
  assert.equal((await say('fuera', g, 'spam')).status, 403);
  await api(u('mod'), path, { action: 'timeout', user: users.fuera.id, minutes: 0 });
  const bad = (await say('fuera', g, 'spam')).id;
  assert.equal((await api(u('ana'), `/api/c/messages/${bad}`, { action: 'report', reason: 'spam' })).status, 200);
  assert.equal((await api(u('ana'), `/api/c/servers/${sid}/reports`)).status, 403);
  assert.equal((await api(u('mod'), `/api/c/servers/${sid}/reports`)).reports[0].author, 'fuera');
  assert.equal((await api(u('mod'), path, { action: 'ban', user: users.fuera.id })).status, 403, 'el moderador no veta');
  assert.equal((await api(u('mod'), path, { action: 'kick', user: users.fuera.id })).status, 200);
  assert.equal((await read('fuera', g)).status, 403);
  await api(u('fuera'), '/api/c/join', { code });
  assert.equal((await api(u('admin'), path, { action: 'ban', user: users.fuera.id })).status, 200);
  assert.equal((await api(u('fuera'), '/api/c/join', { code })).status, 403);
  await api(u('admin'), `/api/c/servers/${sid}/invites`, { revoke: code });
  await account('tarde'); await api(u('tarde'), '/api/c/profile', { username: 'tarde' });
  assert.equal((await api(u('tarde'), '/api/c/join', { code })).status, 404, 'invitación revocada');
  const log = (await api(u('dueno'), `/api/c/servers/${sid}/audit`)).entries.map((e: any) => e.actor + ':' + e.action);
  for (const x of ['mod:silenciar', 'mod:expulsar', 'admin:vetar', 'mod:borrar mensaje']) assert.ok(log.includes(x), x);
});

test('límite de velocidad y modo lento', async () => {
  const g = (await channel('ana', 'general')).id;
  db.prepare('delete from c_messages where author = ?').run(users.ana.id);
  let last = 200;
  for (let i = 0; i < 16; i++) last = (await api(u('ana'), `/api/c/channels/${g}/messages`, { text: 'm' + i })).status;
  assert.equal(last, 429);
  await api(u('dueno'), `/api/c/servers/${sid}/channels`, { id: Number(g.slice(1)), slowmode: 30 });
  assert.equal((await say('ana', g, 'uno')).status, 200);
  assert.equal((await api(u('ana'), `/api/c/channels/${g}/messages`, { text: 'dos' })).status, 429);
  await api(u('dueno'), `/api/c/servers/${sid}/channels`, { id: Number(g.slice(1)), slowmode: 0 });
});

test('mensajes privados, privacidad y bloqueos', async () => {
  assert.equal((await api(u('tarde'), '/api/c/dms', { username: 'ana' })).status, 403, 'sin comunidad en común');
  const dm = (await api(u('ana'), '/api/c/dms', { user: users.mod.id })).id;
  assert.equal((await say('ana', dm, 'en privado')).status, 200);
  assert.equal((await state('mod')).dms[0].unread, true);
  for (const n of ['admin', 'dueno']) assert.equal((await read(n, dm)).status, 403, n + ' no lee privados ajenos');
  await api(u('mod'), '/api/c/block', { user: users.ana.id, on: true });
  assert.equal((await say('ana', dm, 'otra')).status, 403);
  await api(u('mod'), '/api/c/block', { user: users.ana.id, on: false });
  assert.equal((await say('ana', dm, 'otra')).status, 200);
  await api(u('mod'), '/api/c/prefs', { scope: dm, muted: true });
  await api(u('mod'), '/api/c/notifications', {});
  { const l = async (n: string) => (await api(u(n), '/api/c/notifications')).items.map((x: any) => x.id), mine = await l('ana'), other = (await l('mod')).length; if (mine.length) { await api(u('mod'), '/api/c/notifications', { id: mine[0] }); assert.equal((await l('ana')).length, mine.length); const keep = db.prepare('select * from c_notifs where id = ?').get(mine[0]) as any; await api(u('ana'), '/api/c/notifications', { id: mine[0] }); assert.equal((await l('ana')).length, mine.length - 1); db.prepare('insert into c_notifs(id, user_id, ts, kind, server_id, channel, message_id, text, seen) values(?,?,?,?,?,?,?,?,?)').run(keep.id, keep.user_id, keep.ts, keep.kind, keep.server_id, keep.channel, keep.message_id, keep.text, keep.seen); } assert.equal((await l('mod')).length, other); }
  await say('ana', dm, 'silenciado');
  assert.equal((await state('mod')).unread, 0);
});

test('archivos con permisos y mazos compartidos', async () => {
  const staff = (await channel('dueno', 'sala-staff')).id, g = (await channel('ana', 'general')).id;
  const up = async (n: string, type: string, bytes = 10) => (await raw(`/api/c/files?name=a.png&type=${type}`, u(n), { method: 'POST', body: new Uint8Array(bytes) })).json() as Promise<any>;
  const f = (await up('mod', 'image/png')).id;
  assert.equal((await raw('/api/c/files/' + f, u('ana'))).status, 403, 'aún sin publicar es privado');
  assert.equal((await say('ana', g, '', { file: f })).status, 400, 'no se adjunta lo ajeno');
  assert.equal((await say('mod', staff, '', { file: f })).status, 200);
  assert.equal((await raw('/api/c/files/' + f, u('ana'))).status, 403);
  const ok = await raw('/api/c/files/' + f, u('mod'));
  assert.equal(ok.headers.get('content-type'), 'image/png');
  const html = (await up('ana', 'text/html')).id;
  await say('ana', g, '', { file: html });
  const got = await raw('/api/c/files/' + html, u('mod'));
  assert.equal(got.headers.get('content-type'), 'application/octet-stream'); assert.match(got.headers.get('content-disposition')!, /^attachment/);
  assert.equal((await up('ana', 'image/png', 1600000)).error.length > 0, true);
  const deck = { kind: 'deck', name: 'Blue-Eyes', main: [89631139, 'x', 89631139], extra: [], side: [], extraField: '<script>' };
  await say('ana', g, '', { share: deck });
  const shared = (await read('mod', g)).messages.at(-1).share;
  assert.deepEqual(shared.main, [89631139, 89631139]); assert.equal(shared.extraField, undefined);
});

test('solicitar entrar: se encuentra, se pide, la aceptan o no, y solo quien puede', async () => {
  const id = (await api(u('dueno'), '/api/c/servers', { name: 'Con solicitud', visibility: 'request' })).id, R = `/api/c/servers/${id}/requests`, A = `/api/c/servers/${id}/request`, find = async (n: string) => (await api(u(n), '/api/c/explore')).servers.find((s: any) => s.id === id), count = async () => (await state('dueno')).servers.find((s: any) => s.id === id).requests;
  assert.equal((await find('tarde')).visibility, 'request'); assert.equal((await find('tarde')).members, 1);
  assert.equal((await api(u('tarde'), `/api/c/servers/${id}/join`, {})).status, 403, 'no se salta la solicitud');
  assert.equal((await api(u('tarde'), A, { text: 'Juego en Telde' })).status, 200); assert.equal((await api(u('tarde'), A, {})).status, 409); assert.equal((await find('tarde')).asked, 'pending'); assert.equal(await count(), 1);
  assert.match((db.prepare("select text from c_notifs where user_id = ? and kind = 'request'").get(users.dueno.id) as any).text, /pide entrar en Con solicitud/);
  assert.equal((await api(u('tarde'), R)).status, 403); assert.equal((await api(u('tarde'), R, { user: users.tarde.id, accept: true })).status, 403, 'nadie se acepta a sí mismo'); assert.equal((await api(u('pendiente'), A, {})).status, 403);
  await api(u('tarde'), A, { cancel: true }); assert.equal(await count(), 0); await api(u('tarde'), A, {});
  assert.equal((await api(u('dueno'), R, { user: users.tarde.id, accept: false })).requests.length, 0); assert.equal((await api(u('tarde'), A, {})).status, 409, 'rechazada: espera 7 días');
  db.prepare('update c_requests set ts = ts - 8 * 86400000').run(); assert.equal((await api(u('tarde'), A, {})).status, 200); assert.equal((await api(u('dueno'), R, { user: users.tarde.id, accept: true })).status, 200);
  const mine = (await state('tarde')).servers.find((s: any) => s.id === id); assert.ok(mine); assert.equal(mine.requests, 0); assert.equal((await api(u('tarde'), R)).status, 403, 'un miembro normal no ve las solicitudes'); assert.equal((await api(u('dueno'), R, { user: users.tarde.id, accept: true })).status, 409);
  await api(u('dueno'), `/api/c/servers/${id}/members`, { user: users.tarde.id, action: 'ban' }); assert.equal((await api(u('tarde'), A, {})).status, 403); assert.equal(await find('tarde'), undefined, 'un vetado no la ve');
  const hidden = (await api(u('dueno'), '/api/c/servers', { name: 'Oculta', visibility: 'invite' })).id; assert.equal((await api(u('ana'), `/api/c/servers/${hidden}/request`, {})).status, 403); assert.ok(!(await api(u('ana'), '/api/c/explore')).servers.some((s: any) => s.id === hidden));
  await api(u('invi'), A, {}); for (const s of [id, hidden]) assert.equal((await api(u('dueno'), `/api/c/servers/${s}/delete`, {})).status, 200); assert.equal((db.prepare('select count(*) as n from c_requests').get() as any).n, 0);
});

test('pública, privada, origen del tiempo real y borrado completo', async () => {
  const pub = (await api(u('dueno'), '/api/c/servers', { name: 'Abierta', visibility: 'public' })).id;
  assert.equal((await api(u('tarde'), '/api/c/explore')).servers[0].id, pub);
  assert.equal((await api(u('tarde'), `/api/c/servers/${pub}/join`, {})).id, pub);
  await api(u('dueno'), `/api/c/servers/${pub}`, { visibility: 'private' });
  assert.equal((await api(u('dueno'), `/api/c/servers/${pub}/invites`, {})).status, 409);
  assert.equal((await api(u('dueno'), `/api/c/servers/${pub}/members`, { action: 'add', username: 'invi' })).status, 200);
  assert.ok((await state('invi')).servers.some((s: any) => s.id === pub));
  assert.equal((await raw('/api/c/ws', u('ana'), { headers: { upgrade: 'websocket', origin: 'https://fitlab.test' } })).status, 403);
  assert.equal((await api(u('dueno'), `/api/c/servers/${sid}/delete`, {})).status, 200);
  assert.equal((db.prepare('select count(*) as n from c_channels where server_id = ?').get(sid) as any).n, 0);
  assert.equal((db.prepare("select count(*) as n from c_messages where channel like 'c%'").get() as any).n, 0);
  console.log('máximo de consultas en una petición:', peak);
});
