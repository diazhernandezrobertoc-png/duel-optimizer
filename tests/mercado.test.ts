// Mercado con los ocho tipos de cuenta, sobre SQLite real y el catálogo real de impresiones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import worker from '../server/worker.js';
import { d1 } from './d1';
const { db, DB, stats } = d1(), sha = (s: string) => createHash('sha256').update(s).digest('hex'), env: any = { PACE: 1e9, DB, SRC_BASE: 'https://src', OWNER_CODE_HASH: sha('C') };
globalThis.fetch = (async (u: any) => { const f = 'public' + new URL(String(u)).pathname; return existsSync(f) ? new Response(readFileSync(f)) : new Response('', { status: 404 }); }) as any;
let most = 0;
const call = async (path: string, c?: string, body?: any, origin = 'https://a.test') => { stats.queries = 0; const r = await worker.fetch(new Request('https://a.test' + path, { method: body ? 'POST' : 'GET', redirect: 'manual', body: body && JSON.stringify(body), headers: { ...(c ? { cookie: c } : {}), ...(body ? { origin } : {}) } }), env); most = Math.max(most, stats.queries); return { s: r.status, c: r.headers.get('set-cookie')?.split(';')[0], h: r.headers, j: await r.json().catch(() => null) as any }; };
type U = { c: string; id: string; n: string };
const reg = async (n: string, x = {}): Promise<U> => { db.exec('delete from limits'); const r = await call('/api/register', undefined, { email: n + '@a.es', password: sha(n), ...x }); return { c: r.c!, id: r.j.user.id, n }; };
const ready = async (u: U) => { await call('/api/c/profile', u.c, { username: u.n, dms: 'none' }); await call('/api/m/accept', u.c, {}); };
const val = (sql: string, ...a: any[]) => Object.values(db.prepare(sql).get(...a) as any)[0];
const DM = 46986414;
let dueno: U, admin: U, ana: U, beto: U, carla: U, juez: U, tienda: U, item = 0, ad = 0, prints: any[] = [];
const op = (u: U, id: number, body: any) => call('/api/m/orders/' + id, u.c, body), rev = (id: number) => val('select rev from m_orders where id = ?', id);
const buy = (u: U, listing: number, qty: number, x = {}) => call('/api/m/orders', u.c, { listing, qty, seen: val('select price from m_listings where id = ?', listing), ...x });
const stock = (id: number) => ({ ...(db.prepare('select qty, held, status from m_listings where id = ?').get(id) as any) });

test('catálogo: cada impresión tiene su identificador y solo combinaciones documentadas', () => {
  const cat = JSON.parse(readFileSync('public/data/catalog.json', 'utf8')), ids = new Set<string>(), real = new Set<string>(); let n = 0;
  for (const c of cat.cards) for (const [l, code, s, r] of c.sets) real.add([c.id, l, code, cat.setNames[s], cat.rarities[r]].join('|'));
  for (const f of readdirSync('public/data').filter((x) => x.startsWith('p-'))) for (const [id, c] of Object.entries(JSON.parse(readFileSync('public/data/' + f, 'utf8')).cards) as any) for (const p of c.p) { n++; ids.add(p[0]); assert.ok(real.has([id, p[1], p[2], p[3], p[4]].join('|'))); }
  assert.equal(ids.size, n); assert.equal(n, real.size);
});
test('preparación de cuentas', async () => {
  dueno = await reg('dueno', { code: 'C' }); admin = await reg('admin'); ana = await reg('ana'); beto = await reg('beto'); carla = await reg('carla'); juez = await reg('juez'); tienda = await reg('tienda');
  await call('/api/admin/users/' + admin.id, dueno.c, { action: 'role', role: 'admin' });
  const about = 'Se puede comprobar preguntando en mi local'; for (const [u, k] of [[juez, 'judge'], [tienda, 'store'], [tienda, 'organizer']] as [U, string][]) { await call('/api/badges', u.c, { kind: k, about }); await call('/api/admin/badges', dueno.c, { user: u.id, kind: k, action: 'verify' }); }
  const r = await call('/api/m/prints/' + DM, ana.c); prints = r.j.prints; assert.equal(r.j.name, 'Mago Oscuro'); assert.ok(prints.length > 50 && prints.every((p) => p.source && p.checked && p.status && p.trust));
});
test('visitante: no ve anuncios ni impresiones; /market lleva a la app', async () => {
  for (const p of ['home', 'listings', 'facets', 'collection', 'orders', 'prints/' + DM, 'seller/ana']) assert.equal((await call('/api/m/' + p)).s, 401, p);
  assert.equal((await call('/data/p-1.json')).s, 401); assert.equal((await call('/api/m/orders', undefined, { listing: 1 })).s, 401);
  const r = await call('/market'); assert.equal(r.s, 302); assert.equal(r.h.get('location'), '/#/mercado');
});
test('colección: privada, con cada versión por separado y datos comprobados', async () => {
  const [a, b] = [prints[0], prints.find((p) => p.rarity !== prints[0].rarity)];
  assert.equal((await call('/api/m/collection', ana.c, { add: [{ print: a.id, edition: 'first', condition: 4, qty: 5, cost: 300, notes: 'de mi primo' }, { print: b.id, condition: 2, qty: 1 }] })).s, 200);
  for (const bad of [{ print: DM + '-zzzz' }, { print: 'x' }, { qty: 0 }, { qty: -3 }, { qty: 1.5 }, { condition: 5 }, { condition: 'NM' }, { edition: 'rara' }]) assert.ok((await call('/api/m/collection', ana.c, { add: [{ print: a.id, condition: 4, qty: 1, ...bad }] })).s >= 400, JSON.stringify(bad));
  const mine = (await call('/api/m/collection', ana.c)).j.items; assert.equal(mine.length, 2); item = mine.find((x: any) => x.qty === 5).id;
  assert.equal((await call('/api/m/collection', beto.c)).j.items.length, 0);
  assert.equal((await call('/api/m/collection/' + item, beto.c, { qty: 1 })).s, 404); assert.equal((await call('/api/m/collection/' + item, beto.c, { remove: true })).s, 404); assert.equal((await call('/api/m/collection/' + item, dueno.c, { qty: 1 })).s, 404);
});
test('publicar: exige perfil y normas, no deja vender de más y conserva el resto', async () => {
  const sell = (u: U, x = {}) => call('/api/m/listings', u.c, { item, price: 350, qty: 3, condition: 3, comment: 'Mazo de torneo', ...x });
  assert.equal((await sell(ana)).s, 409); for (const u of [dueno, admin, ana, beto, carla, juez, tienda]) await ready(u);
  for (const bad of [{ qty: 6 }, { qty: 0 }, { qty: -1 }, { price: 0 }, { price: -5 }, { price: 1.5 }, { condition: 0 }, { condition: 9 }]) assert.ok((await sell(ana, bad)).s >= 400, JSON.stringify(bad));
  assert.equal((await sell(beto)).s, 404, 'no se publica la carta de otro');
  const two = await Promise.all([sell(ana), sell(ana)]); assert.deepEqual(two.map((x) => x.s).sort(), [200, 409]); ad = two.find((x) => x.s === 200)!.j.id;
  const it = (await call('/api/m/collection', ana.c)).j.items.find((x: any) => x.id === item); assert.equal(it.qty, 5); assert.equal(it.listing.qty, 3); assert.equal(it.qty - it.used, 2);
  assert.equal((await call('/api/m/collection/' + item, ana.c, { qty: 2 })).s, 409, 'no baja de lo que está a la venta');
  assert.equal((await call('/api/m/listings/' + ad, beto.c, { price: 1, qty: 3, condition: 3 })).s, 404); assert.equal((await call('/api/m/listings/' + ad, beto.c, { action: 'remove' })).s, 404);
  assert.equal((await call('/api/m/listings/' + ad, ana.c, { price: 400, qty: 6, condition: 3 })).s, 409); assert.equal((await call('/api/m/listings/' + ad, ana.c, { price: 400, qty: 3, condition: 3, comment: 'x' })).s, 200);
});
test('buscador y filtros con datos reales; nada privado en lo público', async () => {
  const f = async (q: string) => (await call('/api/m/listings?' + q, beto.c)).j.items.length;
  assert.equal(await f('q=mago+oscúro'), 1); assert.equal(await f('q=dark magician'), 1); assert.equal(await f('q=kuriboh'), 0); assert.equal(await f('archetype=dark magician'), 1); assert.equal(await f('q=%25'), 0);
  assert.equal(await f('rarity=' + encodeURIComponent(prints[0].rarity)), 1); assert.equal(await f('rarity=Ghost Rare'), 0); assert.equal(await f('code=' + prints[0].code), 1); assert.equal(await f('condition=4'), 0); assert.equal(await f('condition=3'), 1); assert.equal(await f('min=500'), 0); assert.equal(await f('max=400'), 1); assert.equal(await f('qty=4'), 0); assert.equal(await f('seller=ANA'), 1); assert.equal(await f('edition=first'), 1); assert.equal(await f('art=none'), 1); assert.equal(await f("seller=' or 1=1 --"), 0);
  const all = JSON.stringify([(await call('/api/m/listings', beto.c)).j, (await call('/api/m/home', beto.c)).j, (await call('/api/m/seller/ana', beto.c)).j]); for (const secret of ['de mi primo', '@a.es', 'cost']) assert.ok(!all.includes(secret), secret);
  assert.equal((await call('/api/m/for-sale', beto.c, { cards: [DM, 1, 2] })).j.items.length, 1); assert.equal((await call('/api/m/home', beto.c)).j.popular[0].name, 'Mago Oscuro');
});
let o1 = 0;
test('comprar: el precio es el del servidor y dos personas no se llevan la misma unidad', async () => {
  assert.equal((await buy(ana, ad, 1)).s, 403); assert.equal((await buy(beto, ad, 4)).s, 409); assert.equal((await buy(beto, ad, 1, { seen: 1 })).s, 409); assert.equal((await buy(beto, ad, -1)).s, 409);
  const a = await buy(beto, ad, 2, { price: 1, total: 1, message: '¿Quedamos el sábado?' }), b = await buy(carla, ad, 2); assert.equal(a.s, 200); assert.equal(b.s, 200); o1 = a.j.id;
  assert.equal(val('select price from m_orders where id = ?', o1), 400); assert.deepEqual(stock(ad), { qty: 3, held: 0, status: 'active' });
  for (const u of [beto, carla, dueno]) assert.ok([403, 404].includes((await op(u, o1, { action: 'accept', rev: rev(o1) })).s), u.n);
  const r = await Promise.all([op(ana, o1, { action: 'accept', rev: rev(o1) }), op(ana, b.j.id, { action: 'accept', rev: rev(b.j.id) })]);
  assert.deepEqual(r.map((x) => x.s).sort(), [200, 409]); assert.deepEqual(stock(ad), { qty: 1, held: 2, status: 'active' });
  if (r[0].s !== 200) [o1] = [b.j.id];
});
test('mensajes, avisos y privacidad de la operación', async () => {
  const buyer = val('select buyer from m_orders where id = ?', o1) === beto.id ? beto : carla, other = buyer === beto ? carla : beto;
  const d = (await call('/api/m/orders/' + o1, ana.c)).j; assert.ok(d.order.chat); const msgs = (await call(`/api/c/channels/${d.order.chat}/messages`, buyer.c)).j; assert.ok(JSON.stringify(msgs).includes('Solicitud de compra'));
  assert.equal((await call('/api/m/orders/' + o1, other.c)).s, 404); assert.equal((await call(`/api/c/channels/${d.order.chat}/messages`, other.c)).s, 403); assert.equal((await call(`/api/c/channels/${d.order.chat}/messages`, dueno.c)).s, 403);
  assert.ok((await call('/api/me', buyer.c)).j.notifications.some((n: any) => n.text.startsWith('Mercado: Aceptada')));
});
test('completar: hacen falta las dos partes y baja la colección del vendedor', async () => {
  const buyer = val('select buyer from m_orders where id = ?', o1) === beto.id ? beto : carla;
  assert.equal((await op(buyer, o1, { action: 'done', rev: rev(o1) })).j.closed, false); assert.equal((await op(buyer, o1, { action: 'done', rev: rev(o1) })).s, 409); assert.equal((await op(ana, o1, { action: 'cancel', rev: rev(o1), text: 'no' })).s, 409);
  assert.equal((await op(ana, o1, { action: 'done', rev: rev(o1) })).j.closed, true); assert.equal(val('select qty from m_collection where id = ?', item), 3); assert.deepEqual(stock(ad), { qty: 1, held: 0, status: 'active' });
  assert.equal((await op(ana, o1, { action: 'done', rev: rev(o1) })).s, 409); assert.equal(val('select qty from m_collection where id = ?', item), 3);
});
test('ofertas: contraoferta por turnos, aceptar lo que se ve y cancelar devuelve las unidades', async () => {
  for (const x of db.prepare("select id, buyer from m_orders where status = 'pending'").all() as any[]) await op([beto, carla].find((u) => u.id === x.buyer)!, x.id, { action: 'cancel', rev: rev(x.id) });
  const id = (await buy(juez, ad, 1, { offer: 250, message: 'Soy juez del local' })).j.id, seen = rev(id);
  assert.equal((await op(juez, id, { action: 'accept', rev: seen })).s, 403, 'nadie acepta su propia oferta');
  assert.equal((await op(ana, id, { action: 'counter', rev: seen, price: 300, qty: 1 })).s, 200); assert.equal((await op(ana, id, { action: 'accept', rev: rev(id) })).s, 403);
  assert.equal((await op(juez, id, { action: 'accept', rev: seen })).s, 409, 'no se acepta una versión antigua'); assert.equal((await op(juez, id, { action: 'accept', rev: rev(id) })).s, 200);
  assert.equal(val('select price from m_orders where id = ?', id), 300); assert.deepEqual(stock(ad), { qty: 0, held: 1, status: 'active' }); assert.equal((await call('/api/m/listings', beto.c)).j.items.length, 0);
  assert.equal((await call('/api/m/collection/' + item, ana.c, { remove: true })).s, 409); assert.equal((await op(juez, id, { action: 'cancel', rev: rev(id) })).s, 400); assert.equal((await op(juez, id, { action: 'cancel', rev: rev(id), text: 'No puedo ir' })).s, 200); assert.deepEqual(stock(ad), { qty: 1, held: 0, status: 'active' });
});
test('las reservas caducan y vuelven a estar a la venta', async () => {
  const id = (await buy(tienda, ad, 1)).j.id; await op(ana, id, { action: 'accept', rev: rev(id) }); assert.equal(stock(ad).held, 1);
  db.prepare('update m_orders set expires = 1 where id = ?').run(id); await call('/api/m/home', beto.c); assert.deepEqual(stock(ad), { qty: 1, held: 0, status: 'active' }); assert.equal(val('select status from m_orders where id = ?', id), 'expired');
  await call('/api/m/home', beto.c); assert.deepEqual(stock(ad), { qty: 1, held: 0, status: 'active' });
});
test('bloqueos y cuentas suspendidas', async () => {
  await call('/api/c/block', ana.c, { user: carla.id, on: true }); assert.equal((await buy(carla, ad, 1)).s, 403); await call('/api/c/block', ana.c, { user: carla.id, on: false });
  await call('/api/admin/users/' + ana.id, dueno.c, { action: 'suspend' }); assert.equal((await call('/api/m/listings', beto.c)).j.items.length, 0); assert.equal((await buy(beto, ad, 1)).s, 404); assert.equal((await call('/api/m/collection', ana.c)).s, 403); await call('/api/admin/users/' + ana.id, dueno.c, { action: 'reactivate' });
});
test('administración: solo quien corresponde, con motivo y registro', async () => {
  for (const u of [ana, beto, juez, tienda]) for (const p of ['summary', 'listings', 'reports', 'sellers', 'orders', 'prints/' + DM]) assert.equal((await call('/api/admin/market/' + p, u.c)).s, 403, u.n + p);
  for (const p of ['summary', 'listings', 'reports', 'sellers', 'orders', 'prints/' + DM]) for (const u of [admin, dueno]) assert.equal((await call('/api/admin/market/' + p, u.c)).s, 200, u.n + p);
  assert.equal((await call('/api/m/reports', beto.c, { listing: ad, reason: 'corto' })).s, 400); assert.equal((await call('/api/m/reports', beto.c, { listing: ad, reason: 'La foto no corresponde' })).s, 200); const rep = (await call('/api/admin/market/reports', admin.c)).j.items[0].id;
  assert.equal((await call('/api/admin/market/listings/' + ad, admin.c, { action: 'block' })).s, 400); assert.equal((await call('/api/admin/market/listings/' + ad, admin.c, { action: 'block', reason: 'Datos falsos' })).s, 200);
  assert.equal((await call('/api/m/listings', beto.c)).j.items.length, 0); assert.equal((await call('/api/m/listings/' + ad, ana.c, { action: 'resume' })).s, 403); assert.equal((await call('/api/m/listings', ana.c, { item, price: 1, qty: 1, condition: 3 })).s, 409);
  assert.equal((await call('/api/admin/market/listings/' + ad, admin.c, { action: 'restore' })).s, 200); assert.equal((await call('/api/m/listings/' + ad, ana.c, { action: 'resume' })).s, 200);
  assert.equal((await call('/api/admin/market/listings/' + ad, admin.c, { action: 'feature', on: true })).s, 403); assert.equal((await call('/api/admin/market/listings/' + ad, dueno.c, { action: 'feature', on: true })).s, 200); assert.equal((await call('/api/m/home', beto.c)).j.featured.length, 1);
  assert.equal((await call('/api/admin/market/reports', admin.c, { id: rep, reason: 'Revisado' })).s, 200);
  assert.equal((await call('/api/admin/market/sellers', admin.c, { user: dueno.id, on: true, reason: 'x' })).s, 403); assert.equal((await call('/api/admin/market/sellers', admin.c, { user: ana.id, on: true, reason: 'Denuncias repetidas' })).s, 200); assert.equal((await call('/api/m/listings', beto.c)).j.items.length, 0); assert.equal((await call('/api/m/listings/' + ad, ana.c, { action: 'resume' })).s, 403);
  await call('/api/admin/market/sellers', admin.c, { user: ana.id, on: false, reason: 'Aclarado' }); assert.equal((await call('/api/m/listings', beto.c)).j.items.length, 1);
  const ev = (await call('/api/admin/activity', dueno.c)).j.events; assert.ok(ev.some((e: any) => e.action === 'mercado: vendedor' && e.reason === 'Denuncias repetidas' && e.target === 'ana@a.es'));
  assert.ok(!JSON.stringify((await call('/api/admin/market/orders', dueno.c)).j).includes('Quedamos'));
});
test('catálogo administrado: añadir, corregir y fusionar exige fuente y ser propietario', async () => {
  const base = { card: DM, lang: 'es', code: 'PRUEBA-001', setName: 'Expansión de prueba', rarity: 'Starlight Rare', art: 'Arte extendido', status: 'verificada', trust: 'alta', source: 'https://www.db.yugioh-card.com' };
  assert.equal((await call('/api/admin/market/prints', admin.c, base)).s, 403); assert.equal((await call('/api/admin/market/prints', dueno.c, { ...base, source: '' })).s, 400);
  const id = (await call('/api/admin/market/prints', dueno.c, base)).j.id; assert.equal((await call('/api/admin/market/prints', dueno.c, base)).s, 409); assert.equal((await call('/api/m/collection', beto.c, { add: [{ print: id, condition: 4, qty: 1 }] })).s, 200);
  const bit = (await call('/api/m/collection', beto.c)).j.items[0]; assert.equal(bit.art, 'Arte extendido'); await call('/api/m/listings', beto.c, { item: bit.id, price: 9900, qty: 1, condition: 4 }); assert.equal((await call('/api/m/listings?art=Arte+extendido', ana.c)).j.items.length, 1);
  assert.equal((await call('/api/admin/market/prints', dueno.c, { ...base, id, status: 'fusionada', merged: id })).s, 400); assert.equal((await call('/api/admin/market/prints', dueno.c, { ...base, id, status: 'fusionada', merged: prints[0].id })).s, 200);
  assert.ok(!(await call('/api/m/prints/' + DM, ana.c)).j.prints.some((p: any) => p.id === id)); assert.equal((await call('/api/m/collection', beto.c)).j.items[0].code, prints[0].code); assert.equal((await call('/api/m/listings?print=' + prints[0].id, carla.c)).j.items.length, 2);
});
test('borrar la cuenta libera reservas y no deja datos en el Mercado', async () => {
  const id = (await buy(carla, ad, 1, { message: 'texto privado' })).j.id; await op(ana, id, { action: 'accept', rev: rev(id) }); assert.equal(stock(ad).held, 1);
  assert.equal((await call('/api/account/delete', carla.c, { password: sha('carla') })).s, 200); assert.deepEqual(stock(ad), { qty: 1, held: 0, status: 'active' });
  for (const [t, c] of [['m_collection', 'user_id'], ['m_listings', 'user_id'], ['m_orders', 'buyer'], ['m_orders', 'seller'], ['m_steps', 'actor']]) assert.equal(val(`select count(*) from ${t} where ${c} = ?`, carla.id), 0, t); assert.equal(val("select count(*) from m_steps where text = 'texto privado'"), 0);
});
test('existencias: nunca negativas ni por encima de lo que se tiene, con miles de acciones al azar', async () => {
  let seed = 11; const rnd = (n: number) => (seed = (seed * 16807) % 2147483647) % n; db.exec('delete from limits');
  for (let i = 0; i < 2000; i++) { db.exec('delete from limits; update c_messages set ts = 0'); const u = [beto, juez, tienda][rnd(3)], o = db.prepare("select * from m_orders where listing_id = ? and status in ('pending','agreed') order by random() limit 1").get(ad) as any;
    if (!o || rnd(4) === 0) await buy(u, ad, 1 + rnd(3), rnd(2) ? { offer: 100 + rnd(500) } : {}); else { const pid = [o.buyer, o.seller][rnd(2)], who = [ana, beto, juez, tienda].find((x) => x.id === pid)!; await op(who, o.id, { action: ['accept', 'reject', 'counter', 'cancel', 'done', 'done'][rnd(6)], rev: o.rev, price: 200, qty: 1 + rnd(2), text: 'motivo' }); }
    if (rnd(5) === 0) await call('/api/m/listings/' + ad, ana.c, { price: 300, qty: 1 + rnd(4), condition: 3 }); if (rnd(9) === 0) await call('/api/m/collection', ana.c, { add: [{ print: prints[0].id, edition: 'first', condition: 4, qty: 2 }] });
    const l = stock(ad), have = val('select qty from m_collection where id = ?', item) as number, agreed = val("select coalesce(sum(qty), 0) from m_orders where listing_id = ? and status = 'agreed'", ad);
    assert.ok(l.qty >= 0 && l.held === agreed && l.qty + l.held <= have, `paso ${i}: ${JSON.stringify({ l, have, agreed })}`); if (l.status === 'sold') { db.prepare("update m_listings set status = 'active' where id = ?").run(ad); } }
  assert.ok((val("select count(*) from m_orders where status = 'completed'") as number) > 5); console.log('máximo de consultas en una petición del Mercado:', most); assert.ok(most <= 45);
});
