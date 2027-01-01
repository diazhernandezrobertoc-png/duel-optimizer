// Carrito y entorno de tiendas sobre SQLite real y el catálogo real de impresiones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import worker from '../server/worker.js';
import { d1 } from './d1';
const { db, DB, stats } = d1(), sha = (s: string) => createHash('sha256').update(s).digest('hex'), env: any = { DB, SRC_BASE: 'https://src', OWNER_CODE_HASH: sha('C') };
globalThis.fetch = (async (u: any) => { const f = 'public' + new URL(String(u)).pathname; return existsSync(f) ? new Response(readFileSync(f)) : new Response('', { status: 404 }); }) as any;
let most = 0;
const call = async (path: string, c?: string, body?: any) => { stats.queries = 0; const r = await worker.fetch(new Request('https://a.test' + path, { method: body ? 'POST' : 'GET', redirect: 'manual', body: body && JSON.stringify(body), headers: { ...(c ? { cookie: c } : {}), ...(body ? { origin: 'https://a.test' } : {}) } }), env); most = Math.max(most, stats.queries); return { s: r.status, c: r.headers.get('set-cookie')?.split(';')[0], h: r.headers, j: await r.json().catch(() => null) as any }; };
type U = { c: string; id: string; n: string };
const reg = async (n: string, x = {}): Promise<U> => { db.exec('delete from limits'); const r = await call('/api/register', undefined, { email: n + '@a.es', password: sha(n), ...x }), u = { c: r.c!, id: r.j.user.id, n }; await call('/api/c/profile', u.c, { username: n, dms: 'none' }); await call('/api/m/accept', u.c, {}); return u; };
const val = (sql: string, ...a: any[]) => Object.values((db.prepare(sql).get(...a) as any) ?? { x: undefined })[0] as any, shop = (u: U, p: string, b?: any) => call('/api/m/shop/' + p, u.c, b), adm = (u: U, b?: any) => call('/api/admin/shops', u.c, b);
const note = (u: U) => val('select text from notifications where user_id = ? order by id desc limit 1', u.id);
let o: U, admin: U, t1: U, t2: U, ana: U, beto: U, prints: any[], other: any[], ads: Record<string, number> = {};
const FORM = { name: 'Cartas del Puerto', legal: 'Ana Pérez Gil', tax: '12345678z', email: 'hola@tienda.es', phone: '+34 600 000 000', city: 'Las Palmas', address: 'Calle Mayor 1', about: 'Cartas sueltas y producto sellado desde 2010', accept: true };
const sellCard = async (u: U, print: string, qty: number, price: number) => { await call('/api/m/collection', u.c, { add: [{ print, condition: 4, qty }] }); const id = val('select id from m_collection where user_id = ? and print_id = ?', u.id, print); const r = await call('/api/m/listings', u.c, { item: id, price, qty, condition: 4 }); assert.equal(r.s, 200, JSON.stringify(r.j)); return r.j.id as number; };
const price = (id: number) => val('select price from m_listings where id = ?', id), stock = (id: number) => { const r = db.prepare('select qty, held, status from m_listings where id = ?').get(id) as any; return [r.qty, r.held, r.status]; };
const lines = (...x: [number, number][]) => x.map(([listing, qty]) => ({ listing, qty, seen: price(listing) })), revs = (ids: number[]) => ids.map((id) => ({ id, rev: val('select rev from m_orders where id = ?', id) }));
const act = (u: U, ids: number[], b: any) => call('/api/m/orders/act', u.c, { lines: revs(ids), ...b });

test('cuentas', async () => {
  o = await reg('dueno', { code: 'C' }); admin = await reg('admin'); t1 = await reg('tuna'); t2 = await reg('tdos'); ana = await reg('ana'); beto = await reg('beto');
  await call('/api/admin/users/' + admin.id, o.c, { action: 'role', role: 'admin' });
  prints = (await call('/api/m/prints/46986414', ana.c)).j.prints; other = (await call('/api/m/prints/89631139', ana.c)).j.prints;
  ads.a1 = await sellCard(ana, prints[0].id, 5, 300); ads.a2 = await sellCard(ana, prints[1].id, 2, 1000); ads.a3 = await sellCard(ana, other[0].id, 1, 50); ads.b1 = await sellCard(beto, other[1].id, 3, 200);
});
test('carrito: varios productos de varios vendedores, con cantidades y precios reales', async () => {
  const add = (u: U, listing: number, qty: number, x = {}) => call('/api/m/cart', u.c, { listing, qty, add: true, ...x });
  assert.equal((await call('/api/m/cart')).s, 401);
  for (const [id, q] of [[ads.a1, 2], [ads.a2, 1], [ads.a3, 1], [ads.b1, 2]]) assert.equal((await add(t1, id, q)).s, 200);
  assert.equal((await add(t1, ads.a1, 1)).j.qty, 3); assert.equal((await add(t1, ads.a1, 3)).s, 409, 'no más de lo que hay'); assert.equal((await add(t1, 99999, 1)).s, 404); assert.equal((await add(ana, ads.a1, 1)).s, 403);
  for (const bad of [-1, 1.5, '2', null]) assert.ok((await call('/api/m/cart', t1.c, { listing: ads.a1, qty: bad })).s >= 400);
  const c = (await call('/api/m/cart', t1.c)).j.items; assert.equal(c.length, 4); assert.deepEqual(c.map((x: any) => [x.username, x.want, x.price]), [['ana', 3, 300], ['ana', 1, 1000], ['ana', 1, 50], ['beto', 2, 200]]); assert.ok(!JSON.stringify(c).includes('@a.es'));
  assert.equal((await call('/api/m/cart', t2.c)).j.items.length, 0); assert.equal((await call('/api/m/me', t1.c)).j.cart, 4); assert.deepEqual(stock(ads.a1), [5, 0, 'active'], 'el carrito no reserva');
});
let pack: number[] = [];
test('pedido del carrito: un vendedor cada vez, todo o nada, y avisa si cambió el precio', async () => {
  const send = (u: U, l: any[], x = {}) => call('/api/m/orders', u.c, { lines: l, ...x }), count = () => val('select count(*) from m_orders');
  assert.equal((await send(t1, lines([ads.a1, 1], [ads.b1, 1]))).s, 400); assert.equal((await send(t1, [...lines([ads.a1, 1]), ...lines([ads.a1, 1])])).s, 400); assert.equal((await send(t1, [])).s, 400);
  assert.equal((await send(t1, [...lines([ads.a1, 3]), { listing: ads.a2, qty: 1, seen: 1 }])).s, 409); assert.equal((await send(t1, lines([ads.a1, 3], [ads.a3, 2]))).s, 409); assert.equal(count(), 0);
  const r = await send(t1, lines([ads.a1, 3], [ads.a2, 1], [ads.a3, 1]), { message: 'Todo junto' }); assert.equal(r.s, 200, JSON.stringify(r.j)); pack = r.j.ids; assert.equal(pack.length, 3);
  assert.equal(val('select count(distinct grp) from m_orders'), 1); assert.equal((await call('/api/m/cart', t1.c)).j.items.length, 1, 'queda lo del otro vendedor'); assert.ok(note(ana).includes('Pedido de 3 artículos') && note(ana).includes('19,50'));
  assert.equal(val("select count(*) from c_messages where text like '%Pedido de 3 artículos%'"), 1); assert.equal((await send(t1, lines([ads.a1, 1]))).s, 409, 'ya hay una solicitud abierta');
  const two = await Promise.all([send(t2, lines([ads.a1, 1], [ads.a2, 1])), send(t2, lines([ads.a1, 1], [ads.a2, 1]))]); assert.deepEqual(two.map((x) => x.s).sort(), [200, 409]); assert.equal(count(), 5);
});
test('el vendedor acepta el pedido entero o nada; el siguiente ya no cabe', async () => {
  assert.equal((await act(t1, pack, { action: 'accept' })).s, 403); assert.equal((await act(beto, pack, { action: 'accept' })).s, 404); assert.equal((await act(ana, pack, { action: 'counter', price: 1, qty: 1 })).s, 400);
  const late = (db.prepare('select id from m_orders where buyer = ?').all(t2.id) as any[]).map((x) => x.id); await call('/api/m/listings/' + ads.a2, ana.c, { price: 1000, qty: 1, condition: 4 });
  const all = [pack, late]; assert.equal((await act(ana, [pack[0], late[0]], { action: 'accept' })).s, 409, 'no se mezclan compradores');
  assert.deepEqual((await Promise.all(all.map((x) => act(ana, x, { action: 'accept' })))).map((x) => x.s).sort(), [200, 409]);
  const done = [val('select status from m_orders where id = ?', pack[0]), val('select status from m_orders where id = ?', late[0])]; assert.deepEqual(done.sort(), ['agreed', 'pending']);
  assert.equal(val('select count(distinct status) from m_orders where buyer = ?', t1.id), 1); assert.equal(val('select min(qty) from m_listings') >= 0, true);
  const won = val('select status from m_orders where id = ?', pack[0]) === 'agreed' ? { u: t1, ids: pack } : { u: t2, ids: late }, ok = await call('/api/m/orders/act', won.u.c, { lines: won.ids.map((id) => ({ id, rev: 1 })), action: 'done' }); assert.equal(ok.s, 409, 'con una versión antigua no');
  assert.equal((await act(won.u, won.ids, { action: 'done' })).s, 200); const end = await act(ana, won.ids, { action: 'done' }); assert.equal(end.j.closed, true); assert.equal((await act(ana, won.ids, { action: 'done' })).s, 409);
  for (const id of won.ids) assert.equal(val('select status from m_orders where id = ?', id), 'completed'); assert.equal(val('select sum(held) from m_listings'), 0);
  assert.equal(val('select count(*) from m_listings l join m_collection c on c.id = l.item_id where c.qty < l.qty + l.held'), 0);
});
test('carrito: anuncio retirado y cambio de precio a la vista', async () => {
  await call('/api/m/cart', t2.c, { listing: ads.b1, qty: 2 }); await call('/api/m/listings/' + ads.b1, beto.c, { price: 250, qty: 3, condition: 4 }); let c = (await call('/api/m/cart', t2.c)).j.items[0]; assert.deepEqual([c.seen, c.price, c.gone], [200, 250, false]);
  await call('/api/m/listings/' + ads.b1, beto.c, { action: 'pause' }); c = (await call('/api/m/cart', t2.c)).j.items[0]; assert.equal(c.gone, true); assert.ok(c.name); await call('/api/m/listings/' + ads.b1, beto.c, { action: 'resume' });
  assert.equal((await call('/api/m/cart', t2.c, { listing: ads.b1, qty: 0 })).s, 200); assert.equal((await call('/api/m/cart', t2.c)).j.items.length, 0);
});
test('alta de tienda: pública la información, privados los datos, y solo decide el propietario', async () => {
  const p = await call('/api/tiendas'); assert.equal(p.s, 200); assert.equal(p.j.commission, 0); assert.ok(p.j.open && p.j.terms);
  for (const path of ['summary', 'stock', 'moves', 'check', 'imports', 'events']) for (const u of [ana, admin, t1]) assert.equal((await shop(u, path)).s, 403, path);
  for (const [path, b] of [['stock', { add: [] }], ['products', {}], ['publish', {}], ['profile', {}], ['import', {}], ['events', {}]] as any) assert.equal((await shop(ana, path, b)).s, 403, path);
  for (const bad of [{ accept: false }, { tax: '' }, { email: 'x' }, { phone: 'a' }, { web: 'javascript:alert(1)' }, { name: '' }, { about: 'corto' }]) assert.equal((await shop(t1, 'apply', { ...FORM, ...bad })).s, 400, JSON.stringify(bad));
  assert.equal((await shop(t1, 'apply', { ...FORM, status: 'verified' })).s, 200); assert.equal((await shop(t1, 'apply', FORM)).s, 409); assert.equal((await shop(t1, 'mine')).j.status, 'pending'); assert.equal((await shop(t1, 'summary')).s, 403); assert.ok(note(o).includes('Cartas del Puerto'));
  for (const u of [admin, t1, ana]) { assert.equal((await adm(u)).s, 403); assert.equal((await adm(u, { user: t1.id, action: 'approve' })).s, 403); assert.equal((await call('/api/admin/shops/config', u.c, {})).s, 403); }
  assert.equal((await call('/api/admin/badges', o.c, { user: t1.id, kind: 'store', action: 'verify' })).s, 400, 'solo por su sección');
  assert.equal((await adm(o)).j.shops[0].tax_id, '12345678Z'); assert.equal((await adm(o, { user: t1.id, action: 'info' })).s, 400); assert.equal((await adm(o, { user: t1.id, action: 'info', reason: 'Falta el CIF' })).s, 200); assert.ok(note(t1).includes('necesita más información. Motivo: Falta el CIF'));
  assert.equal((await shop(t1, 'apply', FORM)).s, 200, 'puede completar y reenviar'); assert.equal((await adm(o, { user: t1.id, action: 'approve' })).s, 200); assert.equal((await adm(o, { user: t1.id, action: 'approve' })).s, 409); assert.equal((await shop(t1, 'summary')).s, 200);
  await shop(t2, 'apply', { ...FORM, name: 'Dragón Azul' }); assert.equal((await adm(o, { user: t2.id, action: 'founder', on: true })).s, 409); await adm(o, { user: t2.id, action: 'approve' }); assert.equal((await shop(o, 'summary')).s, 200, 'el fundador entra siempre');
  const pub = await shop(ana, 'page/tuna'); assert.equal(pub.s, 200); for (const x of ['12345678', 'Ana Pérez', '600 000', 'hola@tienda', 'Calle Mayor']) assert.ok(!JSON.stringify([pub.j, (await shop(ana, 'list')).j, (await call('/api/m/home', ana.c)).j]).includes(x), x);
  assert.ok((await call('/api/admin/activity', o.c)).j.events.some((e: any) => e.action === 'tienda' && e.detail === 'verified')); assert.equal(val("select role from users where id = ?", t1.id), 'user');
});
let item = 0, ad = 0;
test('inventario de tienda: separado de la colección privada y de las otras tiendas', async () => {
  await call('/api/m/collection', t1.c, { add: [{ print: prints[0].id, condition: 4, qty: 2 }] });
  assert.equal((await shop(t1, 'stock', { add: [{ print: prints[0].id, condition: 4, qty: 1500 }] })).s, 200); item = val('select id from m_collection where user_id = ?', t1.id + '#t');
  assert.equal((await call('/api/m/collection', t1.c)).j.items.length, 1); assert.equal((await shop(t1, 'stock')).j.items[0].qty, 1500); assert.equal((await shop(t2, 'stock')).j.items.length, 0);
  for (const [u, p] of [[t2, 'shop/stock/'], [o, 'shop/stock/'], [t1, 'collection/']] as [U, string][]) assert.equal((await call('/api/m/' + p + item, u.c, { qty: 1 })).s, 404); assert.equal((await shop(t2, 'publish', { item, price: 100, qty: 1, condition: 4 })).s, 404); assert.equal((await call('/api/m/listings', t1.c, { item, price: 100, qty: 1, condition: 4 })).s, 404);
  assert.equal((await shop(t1, 'publish', { item, price: 100, qty: 1501, condition: 4 })).s, 409); ad = (await shop(t1, 'publish', { item, price: 100, qty: 10, condition: 4 })).j.id; assert.ok(ad);
  const l = (await call('/api/m/listings?shop=1', ana.c)).j.items; assert.equal(l.length, 1); assert.equal(l[0].shopName, 'Cartas del Puerto'); assert.equal((await call('/api/m/listings/' + ad, ana.c)).j.id, ad); assert.equal((await call('/api/m/listings/' + ad, t2.c, { action: 'remove' })).s, 404);
  for (const [q, n] of [['q=mago', 1], ['q=kuriboh', 0], ['state=active', 1], ['state=paused', 0], ['state=none', 0], ['rarity=' + encodeURIComponent(prints[0].rarity), 1], ['condition=3', 0], ['lang=' + prints[0].lang, 1]] as [string, number][]) assert.equal((await shop(t1, 'stock?' + q)).j.items.length, n, q);
});
test('producto sellado: solo tiendas, con su propia ficha', async () => {
  const P = { name: 'Caja de prueba', category: 'Cajas de sobres', price: 6000, qty: 4 }; for (const bad of [{ category: 'Coches' }, { name: '' }, { qty: 0 }, { price: -1 }, { image: 999 }]) assert.equal((await shop(t1, 'products', { ...P, ...bad })).s, 400, JSON.stringify(bad));
  const r = await shop(t1, 'products', P); assert.equal(r.s, 200, JSON.stringify(r.j)); const l = (await call('/api/m/listings/' + r.j.id, ana.c)).j; assert.equal(l.card, 0); assert.equal(l.category, 'Cajas de sobres');
  const home = (await call('/api/m/home', ana.c)).j; assert.equal(home.products.length, 1); assert.ok(home.popular.every((x: any) => x.card > 0)); assert.equal(home.shops.length, 2); assert.equal((await call('/api/m/listings?kind=product', ana.c)).j.items.length, 1);
  await call('/api/m/cart', ana.c, { listing: r.j.id, qty: 1 }); await call('/api/m/cart', ana.c, { listing: ad, qty: 4 }); const s = await call('/api/m/orders', ana.c, { lines: lines([r.j.id, 1], [ad, 4]) }); assert.equal(s.s, 200, JSON.stringify(s.j));
  assert.equal(val('select count(*) from m_orders where shop = 1 and channel = ? and fee = 0', 'tienda'), 2); assert.equal((await act(t1, s.j.ids, { action: 'accept' })).s, 200); assert.deepEqual(stock(ad), [6, 4, 'active']);
  assert.equal((await shop(t1, 'stock/' + item, { qty: 9 })).s, 409, 'no baja de lo publicado y reservado'); await act(ana, s.j.ids, { action: 'done' }); await act(t1, s.j.ids, { action: 'done' });
  const sum = (await shop(t1, 'summary')).j; assert.deepEqual([sum.units, sum.sold, sum.held, sum.published, sum.gone, sum.completed], [1499, 5, 0, 9, 0, 2]); assert.equal(sum.free, 1490); assert.equal(val("select -sum(qty) from s_moves where kind = 'venta'"), 5);
  await shop(t1, 'stock/' + item, { qty: 1000 }); assert.equal((await shop(t1, 'summary')).j.gone, 496); const k = (await shop(t1, 'check')).j; assert.deepEqual(k.problems, []); assert.equal(k.checked, 2);
  db.prepare('update m_listings set held = 3 where id = ?').run(ad); assert.ok((await shop(t1, 'check')).j.problems.some((x: any) => x.what === 'reservas')); db.prepare('update m_listings set held = 0 where id = ?').run(ad);
});
test('visitas: una por persona y día, sin contar las propias', async () => {
  for (const u of [ana, ana, beto, t1]) { await shop(u, 'seen', { kind: 'shop', shop: 'tuna' }); await shop(u, 'seen', { kind: 'ad', ref: ad }); } const s = (await shop(t1, 'summary')).j; assert.deepEqual([s.views, s.adViews], [2, 2]); assert.equal(s.top[0].views, 2); assert.equal((await shop(t2, 'summary')).j.views, 0);
});
const row = (p: any, x = {}) => ({ row: 2, print: p.id, condition: 4, qty: 2, price: 150, ...x }), start = (u: U, h: string, total: number, x = {}) => shop(u, 'import', { hash: sha(h), name: 'stock.csv', total, rule: 'add', publish: true, ...x });
test('importación: valida cada fila, publica, no repite lotes ni archivos', async () => {
  for (const bad of [{ total: 1001 }, { total: 0 }, { rule: 'todo' }, { hash: 'x' }]) assert.equal((await start(t2, 'f1', 5, bad)).s, 400);
  const id = (await start(t2, 'f1', 30)).j.id, rows = [row(prints[0]), row(prints[1], { qty: 3, price: 275 }), row(prints[0]), row(prints[2], { qty: 0 }), row(prints[2], { price: null }), row({ id: '46986414-zzz' }), row({ id: "x' or 1=1" }), row(prints[3], { condition: 9 })];
  assert.equal((await shop(t1, 'import/' + id, { n: 0, rows })).s, 404); assert.equal((await shop(t2, 'import/' + id, { n: 0, rows: Array(26).fill(rows[0]) })).s, 400);
  const r = await shop(t2, 'import/' + id, { n: 0, rows }); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.deepEqual([r.j.ok, r.j.failed, r.j.next], [2, 6, 1]); assert.deepEqual(r.j.errors.map((e: any) => e.why), ['repetida', 'cantidad no válida', 'precio no válido', 'versión sin identificar', 'estado o edición no válidos', 'esa versión no está en el catálogo'].sort((a, b) => r.j.errors.findIndex((e: any) => e.why === a) - r.j.errors.findIndex((e: any) => e.why === b)));
  const again = await shop(t2, 'import/' + id, { n: 0, rows }); assert.equal(again.j.next, 1); assert.equal((await shop(t2, 'summary')).j.units, 5, 'reenviar el lote no duplica'); assert.equal((await call('/api/m/listings?seller=tdos', ana.c)).j.items.length, 2);
  const rep = await start(t2, 'f1', 30); assert.equal(rep.s, 409); assert.ok(rep.j.repeated); assert.equal((await start(t1, 'f1', 30)).s, 200, 'otra tienda sí puede'); assert.ok((await shop(t2, 'imports')).j.imports[0].log.includes('Fila 2'));
});
test('importación: reglas para lo que ya existe y nunca por debajo de lo reservado', async () => {
  const run = async (h: string, rule: string, rows: any[], x = {}) => { const s = await start(t2, h, rows.length, { rule, ...x }); return shop(t2, 'import/' + s.j.id, { n: 0, rows }); }, ad2 = val('select id from m_listings where user_id = ? and print_id = ?', t2.id, prints[1].id);
  const q = () => (db.prepare('select qty from m_collection where user_id = ? and print_id = ?').get(t2.id + '#t', prints[1].id) as any).qty;
  assert.equal((await run('s', 'skip', [row(prints[1], { qty: 9, price: 1 })])).j.skipped, 1); assert.deepEqual([q(), price(ad2)], [3, 275]);
  await run('a', 'add', [row(prints[1], { qty: 4, price: 1 })]); assert.deepEqual([q(), price(ad2), stock(ad2)[0]], [7, 275, 7], 'sumar no cambia el precio');
  const ord = await call('/api/m/orders', beto.c, { lines: lines([ad2, 5]) }); await act(t2, ord.j.ids, { action: 'accept' }); const low = await run('r', 'replace', [row(prints[1], { qty: 4, price: 90 })]); assert.equal(low.j.failed, 1); assert.equal(q(), 7);
  await run('r2', 'replace', [row(prints[1], { qty: 6, price: 90 })]); assert.deepEqual([q(), price(ad2), ...stock(ad2)], [6, 90, 1, 5, 'active']); assert.ok(val("select count(*) from s_moves where kind = 'precio' and note = '275>90'") === 1); assert.deepEqual((await shop(t2, 'check')).j.problems, []);
  await run('n', 'replace', [row(prints[4], { price: null })], { publish: false }); assert.equal(val('select count(*) from m_listings where print_id = ? and user_id = ?', prints[4].id, t2.id), 0);
  db.prepare('update s_imports set total = 1990 where id = (select max(id) from s_imports where user_id = ?)').run(t2.id); assert.equal((await start(t2, 'mucho', 20)).s, 429);
});
test('eventos: hace falta ser también organizador', async () => {
  const E = { title: 'Torneo local', starts: Date.now() + 5 * 86400000, place: 'En la tienda' }; assert.equal((await shop(t1, 'events', E)).s, 403); await call('/api/badges', t1.c, { kind: 'organizer', about: 'Organizo torneos cada sábado en mi local' }); await call('/api/admin/badges', o.c, { user: t1.id, kind: 'organizer', action: 'verify' });
  assert.equal((await shop(t1, 'events', { ...E, starts: 5 })).s, 400); assert.equal((await shop(t1, 'events', { ...E, url: 'http://x' })).s, 400); assert.equal((await shop(t1, 'events', E)).s, 200); const ev = (await shop(ana, 'page/tuna')).j.events; assert.equal(ev.length, 1); await shop(t2, 'events', { remove: ev[0].id }); assert.equal((await shop(ana, 'page/tuna')).j.events.length, 1);
});
test('suspender una tienda la retira de todo al momento; reactivarla lo devuelve', async () => {
  const pend = await call('/api/m/orders', beto.c, { lines: lines([ad, 1]) }); assert.equal(pend.s, 200); assert.equal((await adm(o, { user: t1.id, action: 'founder', on: true })).s, 200); assert.equal((await shop(ana, 'page/tuna')).j.founder, true);
  assert.equal((await adm(o, { user: t1.id, action: 'suspend', reason: 'Incidencia abierta' })).s, 200); assert.equal((await shop(t1, 'summary')).s, 403); assert.equal((await shop(ana, 'page/tuna')).s, 404); assert.equal((await call('/api/m/listings/' + ad, ana.c)).s, 404); assert.equal((await call('/api/m/listings?seller=tuna', ana.c)).j.items.length, 0); assert.equal(val('select status from m_orders where id = ?', pend.j.id), 'cancelled');
  assert.equal((await shop(t1, 'apply', FORM)).s, 403); assert.equal((await call('/api/m/listings/' + ad, t1.c, { price: 1, qty: 1, condition: 4 })).s, 403); assert.equal((await adm(o, { user: t1.id, action: 'reactivate' })).s, 200); assert.equal((await call('/api/m/listings/' + ad, ana.c)).s, 200);
  await call('/api/admin/shops/config', o.c, { open: false, founders: true, terms: '', foundersText: '' }); assert.equal((await shop(ana, 'apply', FORM)).s, 403); assert.equal((await call('/api/tiendas')).j.open, false);
  assert.throws(() => db.exec("update s_plans set active = 1 where kind = 'tienda'"), 'las comisiones no se pueden activar');
});
test('borrar la cuenta de tienda no deja datos comerciales', async () => {
  const ord = val('select status from m_orders where seller = ? and status = ?', t2.id, 'agreed'); assert.equal(ord, 'agreed'); let r = await call('/api/account/delete', t2.c, { password: sha('tdos') });
  if (r.s !== 200) { const ids = (db.prepare("select id from m_orders where seller = ? and status = 'agreed'").all(t2.id) as any[]).map((x) => x.id); assert.equal((await act(t2, ids, { action: 'cancel', text: 'Cierro' })).s, 200); r = await call('/api/account/delete', t2.c, { password: sha('tdos') }); }
  assert.equal(r.s, 200, JSON.stringify(r.j)); for (const t of ['m_cart', 's_shops', 's_moves', 's_views', 's_imports', 's_events', 'm_listings', 'm_collection']) assert.equal(val(`select count(*) from ${t} where user_id like ?`, t2.id + '%'), 0, t); assert.equal((await shop(t1, 'summary')).s, 200);
});
test('consultas por petición muy por debajo del límite gratuito', () => { console.log('# máximo de consultas en una petición de tiendas:', most); assert.ok(most <= 40); });
