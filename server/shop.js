// Entorno de tiendas: alta, panel, inventario propio, productos, importación, escaparate y administración.
import { json, fail, q, one, run, many, clean, parse, fold, int, stockOf, EDITIONS, USED, FROM, SHOW, OPEN, CONDITIONS, printsOf, cardOf, infoOf, trader, tooMany, addItems, editItem, publish, dropRequests } from './market.js';
const IDS = '(select value from json_each(?))', DAY = 86400000, MOST = 9999;
/** s = s_shops, u = users. La verificación vive en badges: una sola verdad para toda la app. */
export const VERIFIED = "(u.role = 'owner' or (u.status = 'active' and exists(select 1 from badges b where b.user_id = s.user_id and b.kind = 'store' and b.status = 'verified')))";
export const CATEGORIES = ['Sobres', 'Cajas de sobres', 'Mazos', 'Latas y colecciones', 'Accesorios', 'Otros'];
const LIMIT = { file: 1000, day: 2000, all: 3000, part: 25 };
const TERMS = 'El alta es gratuita y la comisión es del 0 % durante la fase de lanzamiento. La app no cobra ni envía: el pago y la entrega se acuerdan entre la tienda y quien compra. La tienda debe describir bien lo que vende y cumplir sus obligaciones legales y fiscales. DUEL OPTIMIZER puede suspender una tienda indicando el motivo. Cualquier cambio de condiciones se comunicará antes de aplicarse.';
const FOUNDERS = 'Las primeras tiendas aprobadas pueden entrar en el programa: llevan insignia de fundadora, prueban antes las herramientas nuevas y pueden aparecer en campañas de lanzamiento. Si algún día hay tarifas, sus condiciones se comunicarán con transparencia. No se promete ninguna tarifa futura.';
const setting = async (env, k, d) => (await one(env, 'select v from settings where k = ?', k))?.v ?? d;
/** Datos públicos del programa, sin iniciar sesión. */
export async function program(env) {
  const rows = new Map((await many(env, "select k, v from settings where k like 'tiendas:%'")).map((x) => [x.k.slice(8), x.v]));
  return { open: rows.get('abierto') !== '0', founders: rows.get('fundadoras') !== '0', terms: rows.get('condiciones') || TERMS, foundersText: rows.get('programa') || FOUNDERS, commission: 0, categories: CATEGORIES };
}
const statusOf = async (env, me) => (me.role === 'owner' ? { status: 'verified', reason: '' } : await one(env, "select status, reason from badges where user_id = ? and kind = 'store'", me.id));
/** Acceso profesional: tienda verificada o propietario. Se comprueba en cada petición. */
export async function pro(env, me) {
  if ((await statusOf(env, me))?.status !== 'verified') fail(403, 'Hace falta una cuenta de tienda aprobada.');
  let s = await one(env, 'select * from s_shops where user_id = ?', me.id);
  if (!s && me.role === 'owner') { const now = Date.now(); await run(env, 'insert or ignore into s_shops(user_id, name, created, updated) values(?,?,?,?)', me.id, 'DUEL OPTIMIZER', now, now); s = await one(env, 'select * from s_shops where user_id = ?', me.id); }
  return s ?? fail(403, 'Falta la ficha de la tienda.');
}
const web = (v) => { const s = clean(v, 300); if (s && !/^https:\/\/[^\s"'<>]+$/i.test(s)) fail(400, 'Los enlaces deben empezar por https://'); return s; };
const links = (v) => JSON.stringify((Array.isArray(v) ? v : []).slice(0, 5).map(web).filter(Boolean));
async function picture(env, me, id, old) {
  if (id === undefined) return old; if (!id) return null; if (id === old) return old;
  const f = await one(env, "update c_files set place = 'public' where id = ? and owner = ? and (place = '' or place = 'public') and type like 'image/%' returning id", int(id, 1, 1e12), me.id);
  return f ? f.id : fail(400, 'Esa imagen no es válida.');
}

/* ---------- alta ---------- */
async function apply(env, me, b, tools) {
  if (me.role === 'owner') fail(409, 'Tu cuenta ya tiene acceso al panel de tienda.');
  const now = Date.now(), old = await statusOf(env, me), p = await program(env);
  if (old?.status === 'verified') fail(409, 'Tu tienda ya está aprobada.'); if (old?.status === 'suspended') fail(403, 'Tu tienda está suspendida: ' + old.reason); if (old?.status === 'pending') fail(409, 'Tu solicitud ya está en revisión.');
  if (!p.open && old?.status !== 'info') fail(403, 'Ahora no se admiten solicitudes de tiendas.');
  if (!(await one(env, 'select 1 as x from c_profiles where user_id = ?', me.id))) fail(409, 'Crea primero tu perfil de duelista.');
  const v = { name: clean(b.name, 60), legal: clean(b.legal, 120), tax: clean(b.tax, 20).toUpperCase(), email: clean(b.email, 120), phone: clean(b.phone, 30), city: clean(b.city, 80), address: clean(b.address, 200), web: web(b.web), about: clean(b.about, 1000) };
  if (v.name.length < 2 || v.legal.length < 3 || v.tax.length < 5 || v.city.length < 2 || v.address.length < 5) fail(400, 'Faltan el nombre comercial, el titular, el NIF o CIF, la población o la dirección.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) fail(400, 'El correo comercial no es válido.'); if (!/^[+\d][\d\s().-]{6,}$/.test(v.phone)) fail(400, 'El teléfono comercial no es válido.'); if (v.about.length < 20) fail(400, 'Cuéntanos en al menos 20 caracteres qué vende la tienda.');
  if (b.accept !== true) fail(400, 'Acepta las condiciones para tiendas.');
  tooMany(await tools.allow(env, 'tienda:' + me.id, 8));
  await env.DB.batch([
    q(env, 'insert into s_shops(user_id, name, legal_name, tax_id, email, phone, city, address, web, about, accepted, created, updated) values(?,?,?,?,?,?,?,?,?,?,?,?,?) on conflict(user_id) do update set name = excluded.name, legal_name = excluded.legal_name, tax_id = excluded.tax_id, email = excluded.email, phone = excluded.phone, city = excluded.city, address = excluded.address, web = excluded.web, about = excluded.about, accepted = excluded.accepted, updated = excluded.updated', me.id, v.name, v.legal, v.tax, v.email, v.phone, v.city, v.address, v.web, v.about, now, now, now),
    q(env, "insert into badges(user_id, kind, status, about, created) values(?,'store','pending',?,?) on conflict(user_id, kind) do update set status = 'pending', about = excluded.about, created = excluded.created, decided = null, decided_by = null, reason = '' where badges.status in ('info', 'rejected', 'revoked')", me.id, v.name, now)]);
  const boss = await one(env, "select id from users where role = 'owner'"); if (boss) await tools.notify(env, boss.id, `La tienda «${v.name}» pide una cuenta profesional. Está en Administración > Tiendas.`);
  await tools.log(env, me.name, me.name, 'tienda', 'solicitada', old?.status ?? ''); return json({ ok: true });
}
async function mine(env, me) {
  const st = await statusOf(env, me), s = await one(env, 'select * from s_shops where user_id = ?', me.id);
  return json({ status: st?.status ?? null, reason: st?.reason ?? '', owner: me.role === 'owner', organizer: me.role === 'owner' || !!(await one(env, "select 1 as x from badges where user_id = ? and kind = 'organizer' and status = 'verified'", me.id)), username: (await one(env, 'select username from c_profiles where user_id = ?', me.id))?.username ?? null,
    shop: s ? { name: s.name, legal: s.legal_name, tax: s.tax_id, email: s.email, phone: s.phone, city: s.city, address: s.address, showAddress: !!s.show_address, web: s.web, social: parse(s.social, []), hours: s.hours, about: s.about, commercial: s.commercial, logo: s.logo, banner: s.banner, founder: !!s.founder } : null });
}
async function save(env, me, b, s) {
  const name = clean(b.name, 60); if (name.length < 2) fail(400, 'Escribe el nombre de la tienda.');
  await run(env, 'update s_shops set name = ?, city = ?, address = ?, show_address = ?, web = ?, social = ?, hours = ?, about = ?, commercial = ?, logo = ?, banner = ?, accepted = case when accepted = 0 then ? else accepted end, updated = ? where user_id = ?', name, clean(b.city, 80), clean(b.address, 200), b.showAddress ? 1 : 0, web(b.web), links(b.social), clean(b.hours, 400), clean(b.about, 1000), clean(b.commercial, 1000), await picture(env, me, b.logo, s.logo), await picture(env, me, b.banner, s.banner), Date.now(), Date.now(), me.id);
  return json({ ok: true });
}

/* ---------- escaparate público ---------- */
const PUBLIC = 'from s_shops s join users u on u.id = s.user_id join c_profiles p on p.user_id = s.user_id where s.accepted > 0 and ' + VERIFIED;
async function page(env, name) {
  const s = await one(env, `select s.*, p.username ${PUBLIC} and lower(p.username) = lower(?)`, name); if (!s) fail(404, 'Esa tienda no está disponible.');
  const [events, n] = await Promise.all([many(env, "select id, title, starts, place, text, url from s_events where user_id = ? and status = 'active' and starts > ? order by starts limit 20", s.user_id, Date.now() - DAY), one(env, `select count(*) as n, coalesce(sum(l.card_id = 0), 0) as products ${FROM} where l.user_id = ? and l.shop = 1 and ${OPEN}`, s.user_id, Date.now())]);
  return json({ id: s.user_id, username: s.username, name: s.name, city: s.city, address: s.show_address ? s.address : '', web: s.web, social: parse(s.social, []), hours: s.hours, about: s.about, commercial: s.commercial, logo: s.logo, banner: s.banner, founder: !!s.founder, since: s.created, cards: n.n - n.products, products: n.products, events });
}
/** Visitas reales: una por persona y día, sin contar las propias. No se guarda quién ha mirado. */
async function seen(env, me, b, tools) {
  const ref = b.kind === 'ad' ? int(b.ref, 1, 1e12) : 0, row = b.kind === 'ad' ? await one(env, 'select user_id from m_listings where id = ? and shop = 1', ref) : await one(env, 'select s.user_id from s_shops s join c_profiles p on p.user_id = s.user_id where lower(p.username) = lower(?)', clean(b.shop, 30));
  if (!row || ref === null || row.user_id === me.id || !(await tools.allow(env, 'visitas:' + me.id, 200)) || !(await tools.allow(env, `visita:${me.id}:${row.user_id}:${ref}`, 1))) return json({ ok: true });
  await run(env, 'insert into s_views(user_id, day, kind, ref, n) values(?,?,?,?,1) on conflict(user_id, day, kind, ref) do update set n = n + 1', row.user_id, Math.floor(Date.now() / DAY), b.kind === 'ad' ? 'ad' : 'shop', ref); return json({ ok: true });
}

/* ---------- panel ---------- */
const LIVE = "l.id = (select max(x.id) from m_listings x where x.item_id = c.id and x.status in ('active', 'paused', 'blocked'))";
async function summary(env, me) {
  const key = stockOf(me.id), since = Math.floor(Date.now() / DAY) - 29;
  const [stock, ads, orders, sold, gone, views, moves, top] = await Promise.all([
    one(env, 'select count(*) as refs, coalesce(sum(qty), 0) as units from m_collection where user_id = ? and qty > 0', key),
    one(env, "select coalesce(sum(status = 'active' and qty > 0), 0) as active, coalesce(sum(status = 'paused'), 0) as paused, coalesce(sum(status = 'sold' or (status = 'active' and qty = 0)), 0) as empty, coalesce(sum(case when status = 'active' then qty else 0 end), 0) as published, coalesce(sum(held), 0) as held from m_listings where user_id = ? and shop = 1", me.id),
    many(env, "select status, kind, turn = ? as mine, count(*) as n, sum(qty * price) as total from m_orders where seller = ? and shop = 1 group by 1, 2, 3", me.id, me.id),
    one(env, "select coalesce(sum(qty), 0) as n from m_orders where seller = ? and shop = 1 and status = 'completed'", me.id), one(env, "select -coalesce(sum(qty), 0) as n from s_moves where user_id = ? and kind = 'retirada'", me.id),
    many(env, 'select kind, sum(n) as n from s_views where user_id = ? and day >= ? group by kind', me.id, since), many(env, 'select ts, kind, qty, note, name from s_moves where user_id = ? order by id desc limit 8', me.id),
    many(env, "select l.id, l.name, l.price, l.qty, sum(v.n) as views, (select count(*) from m_orders o where o.listing_id = l.id) as orders from s_views v join m_listings l on l.id = v.ref where v.user_id = ? and v.kind = 'ad' and v.day >= ? group by l.id order by views desc limit 8", me.id, since)]);
  const n = (f) => orders.filter(f).reduce((s, o) => s + o.n, 0);
  return json({ refs: stock.refs, units: stock.units, ...ads, free: stock.units - ads.held - ads.published, sold: sold.n, gone: gone.n, requests: n((o) => o.status === 'pending' && o.kind === 'buy'), offers: n((o) => o.status === 'pending' && o.kind === 'offer'), waiting: n((o) => o.status === 'pending' && o.mine), agreed: n((o) => o.status === 'agreed'), completed: n((o) => o.status === 'completed'),
    views: views.find((v) => v.kind === 'shop')?.n ?? 0, adViews: views.find((v) => v.kind === 'ad')?.n ?? 0, moves, top });
}
async function stock(env, me, p) {
  const where = ['c.user_id = ?'], a = [stockOf(me.id)], get = (k) => clean(p.get(k), 80), st = get('state'), page = int(Number(get('page')), 0, 500) ?? 0;
  for (const w of fold(get('q')).split(/\s+/).filter(Boolean).slice(0, 6)) { where.push("instr(coalesce(json_extract(c.info, '$.s'), lower(c.info)), ?) > 0"); a.push(w); }
  for (const k of ['rarity', 'lang']) if (get(k)) { where.push(`json_extract(c.info, '$.${k}') = ?`); a.push(get(k)); }
  if (get('condition')) { where.push('c.condition = ?'); a.push(Number(get('condition'))); }
  where.push({ active: "l.status = 'active' and l.qty > 0", paused: "l.status = 'paused'", empty: "(c.qty = 0 or (l.status = 'active' and l.qty = 0))", none: 'l.id is null and c.qty > 0', held: `${USED}c.id) > coalesce(l.qty, 0)`, product: 'c.card_id = 0 and c.qty > 0' }[st] ?? 'c.qty > 0');
  const rows = await many(env, `select c.id, c.print_id as print, c.card_id as card, c.edition, c.condition, c.qty, c.cost, c.notes, c.info, l.id as lid, l.price, l.qty as forSale, l.held, l.status, l.comment, l.condition as lcond, ${USED}c.id) as used from m_collection c left join m_listings l on ${LIVE} where ${where.join(' and ')} order by c.updated desc, c.id desc limit 31 offset ${page * 30}`, ...a);
  return json({ more: rows.length > 30, items: rows.slice(0, 30).map(({ info, lid, price, forSale, held, status, comment, lcond, ...r }) => { const { s, ...i } = parse(info, {}); return { ...r, ...i, listing: lid ? { id: lid, price, qty: forSale, held, status, comment, condition: lcond } : null }; }) });
}
/** Cuadre: las copias deben salir de los movimientos y las reservas de las operaciones acordadas. */
async function check(env, me) {
  const key = stockOf(me.id);
  const [a, b, c, n] = await Promise.all([
    many(env, "select c.id, json_extract(c.info, '$.name') as name, c.qty as now, (select coalesce(sum(qty), 0) from s_moves m where m.item_id = c.id and m.kind in ('alta', 'venta', 'retirada')) as expected from m_collection c where c.user_id = ? and c.qty <> (select coalesce(sum(qty), 0) from s_moves m where m.item_id = c.id and m.kind in ('alta', 'venta', 'retirada')) limit 50", key),
    many(env, "select l.id, l.name, l.held as now, (select coalesce(sum(qty), 0) from m_orders o where o.listing_id = l.id and o.status = 'agreed') as expected from m_listings l where l.user_id = ? and l.shop = 1 and l.held <> (select coalesce(sum(qty), 0) from m_orders o where o.listing_id = l.id and o.status = 'agreed') limit 50", me.id),
    many(env, `select c.id, json_extract(c.info, '$.name') as name, ${USED}c.id) as now, c.qty as expected from m_collection c where c.user_id = ? and ${USED}c.id) > c.qty limit 50`, key), one(env, 'select count(*) as n from m_collection where user_id = ?', key)]);
  return json({ checked: n.n, problems: [...a.map((x) => ({ ...x, what: 'copias' })), ...b.map((x) => ({ ...x, what: 'reservas' })), ...c.map((x) => ({ ...x, what: 'publicadas de más' }))] });
}
async function product(env, me, b, tools) {
  await trader(env, me); const name = clean(b.name, 100), category = CATEGORIES.includes(b.category) ? b.category : null, qty = int(b.qty, 1, MOST), price = int(b.price, 1, 10000000), now = Date.now();
  if (name.length < 3 || !category) fail(400, 'Faltan el nombre o la categoría.'); if (!qty || !price) fail(400, 'Escribe un precio y una cantidad válidos.');
  const image = await picture(env, me, b.image || 0, null), print = 'prod-' + [...crypto.getRandomValues(new Uint8Array(8))].map((x) => (x % 36).toString(36)).join('');
  const info = { s: fold(name + ' ' + category), name, nameEn: '', code: '', setName: category, rarity: '', lang: clean(b.lang, 2) || 'es', art: '', image, category };
  const item = await one(env, 'insert into m_collection(user_id, print_id, card_id, edition, condition, qty, info, created, updated) values(?,?,0,?,4,?,?,?,?) returning id', stockOf(me.id), print, '', qty, JSON.stringify(info), now, now);
  return publish(env, me, { item: item.id, price, qty, condition: 4, comment: b.comment }, tools, stockOf(me.id));
}

/* ---------- importación ---------- */
async function startImport(env, me, b) {
  await trader(env, me); const total = int(b.total, 1, LIMIT.file), hash = /^[0-9a-f]{64}$/.test(b.hash ?? '') ? b.hash : null, rule = ['add', 'skip', 'replace'].includes(b.rule) ? b.rule : null, now = Date.now(), today = Math.floor(now / DAY) * DAY;
  if (!total) fail(400, `Cada importación admite hasta ${LIMIT.file} filas.`); if (!hash || !rule) fail(400, 'Datos no válidos.');
  const old = await one(env, 'select id, created from s_imports where user_id = ? and hash = ? and next > 0 order by id desc limit 1', me.id, hash);
  if (old && b.again !== true) return json({ repeated: old.created, error: 'Ese archivo ya se importó.' }, 409);
  const used = await one(env, 'select coalesce(sum(case when user_id = ? then total else 0 end), 0) as mine, coalesce(sum(total), 0) as everyone from s_imports where created >= ?', me.id, today);
  if (used.mine + total > LIMIT.day) fail(429, `Hoy puedes importar ${Math.max(0, LIMIT.day - used.mine)} filas más. Sigue mañana con el resto.`); if (used.everyone + total > LIMIT.all) fail(429, 'Hoy se ha llegado al límite de importación de toda la plataforma. Prueba mañana.');
  return json({ id: (await one(env, 'insert into s_imports(user_id, hash, name, rule, publish, total, created, updated) values(?,?,?,?,?,?,?,?) returning id', me.id, hash, clean(b.name, 100), rule, b.publish ? 1 : 0, total, now, now)).id });
}
async function importPart(env, me, id, b) {
  await trader(env, me); const im = await one(env, 'select * from s_imports where id = ? and user_id = ?', id, me.id); if (!im) fail(404, 'Esa importación no existe.');
  const n = int(b.n, 0, 1000); if (n === null || n !== im.next) return json({ next: im.next, ok: im.ok, failed: im.failed });
  const rows = Array.isArray(b.rows) ? b.rows : []; if (!rows.length || rows.length > LIMIT.part || n * LIMIT.part + rows.length > im.total + LIMIT.part) fail(400, 'Lote no válido.');
  const key = stockOf(me.id), now = Date.now(), errors = [], good = [], keys = new Set(), no = (x, why) => errors.push({ row: int(x?.row, 0, 1e6) ?? 0, why });
  for (const x of rows) { const r = { row: x?.row, print: String(x?.print), card: cardOf(x?.print), edition: x?.edition ?? '', condition: int(x?.condition, 1, 4), qty: int(x?.qty, 1, MOST), price: x?.price == null ? null : int(x.price, 1, 10000000) }, k = [r.print, r.edition, r.condition].join('|');
    if (!r.card) no(x, 'versión sin identificar'); else if (!EDITIONS.includes(r.edition) || !r.condition) no(x, 'estado o edición no válidos'); else if (!r.qty) no(x, 'cantidad no válida'); else if (r.price === null && (x.price != null || im.publish)) no(x, 'precio no válido'); else if (keys.has(k)) no(x, 'repetida'); else { keys.add(k); good.push(r); } }
  const cards = good.length ? await printsOf(env, [...new Set(good.map((x) => x.card))]) : new Map();
  const have = new Map((await many(env, `select c.id, c.print_id, c.edition, c.condition, c.qty, l.id as lid, l.status, l.qty as lqty, ${USED}c.id) as used from m_collection c left join m_listings l on ${LIVE} where c.user_id = ? and c.print_id in ${IDS}`, key, JSON.stringify(good.map((x) => x.print)))).map((x) => [[x.print_id, x.edition, x.condition].join('|'), x]));
  const put = [], fix = [], fresh = []; let skipped = 0;
  for (const r of good) {
    const c = cards.get(r.card), p = c?.prints.find((x) => x.id === r.print), h = have.get([r.print, r.edition, r.condition].join('|')); if (!p) { no(r, 'esa versión no está en el catálogo'); continue; }
    if (h?.qty > 0 && im.rule === 'skip') { skipped++; continue; }
    const held = h ? h.used - (h.lid && h.status !== 'blocked' ? h.lqty : 0) : 0, total = im.rule === 'replace' ? r.qty : (h?.qty ?? 0) + r.qty;
    if (total > MOST) { no(r, `más de ${MOST} copias`); continue; } if (total < held) { no(r, `hay ${held} reservadas`); continue; }
    const i = infoOf(c, p); put.push({ p: r.print, c: r.card, e: r.edition, k: r.condition, q: total, i });
    if (h?.lid) { if (h.status === 'blocked') continue; if (im.rule === 'replace') fix.push({ id: h.lid, q: im.publish ? total - held : Math.min(h.lqty, total - held), p: im.publish ? r.price : null }); else if (im.publish) fix.push({ id: h.lid, q: h.lqty + r.qty, p: null }); }
    else if (im.publish) fresh.push({ p: r.print, e: r.edition, k: r.condition, q: Math.min(total - held, im.rule === 'replace' ? total : r.qty), m: r.price, i, a: fold(c.archetypes.join('|')) });
  }
  const J = (x) => JSON.stringify(x), g = (k) => `json_extract(j.value, '$.${k}')`;
  try {
    await env.DB.batch([q(env, 'insert into s_parts(import_id, n) values(?,?)', id, n),
      q(env, `insert into m_collection(user_id, print_id, card_id, edition, condition, qty, info, created, updated) select ?, ${g('p')}, ${g('c')}, ${g('e')}, ${g('k')}, ${g('q')}, ${g('i')}, ?, ? from json_each(?) j where true on conflict(user_id, print_id, edition, condition) do update set qty = excluded.qty, info = excluded.info, updated = excluded.updated`, key, now, now, J(put)),
      q(env, "update m_listings set qty = (select json_extract(j.value, '$.q') from json_each(?) j where json_extract(j.value, '$.id') = m_listings.id), price = coalesce((select json_extract(j.value, '$.p') from json_each(?) j where json_extract(j.value, '$.id') = m_listings.id), price), updated = ? where user_id = ? and id in (select json_extract(j.value, '$.id') from json_each(?) j)", J(fix), J(fix), now, me.id, J(fix)),
      q(env, `insert into m_listings(item_id, user_id, print_id, card_id, edition, condition, price, qty, held, comment, status, name, name_en, search, archetypes, code, set_name, rarity, lang, art, created, updated, shop)
        select c.id, ?, c.print_id, c.card_id, c.edition, c.condition, ${g('m')}, ${g('q')}, 0, '', 'active', ${g('i.name')}, ${g('i.nameEn')}, ${g('i.s')}, ${g('a')}, ${g('i.code')}, ${g('i.setName')}, ${g('i.rarity')}, ${g('i.lang')}, ${g('i.art')}, ?, ?, 1
        from json_each(?) j join m_collection c on c.user_id = ? and c.print_id = ${g('p')} and c.edition = ${g('e')} and c.condition = ${g('k')} where c.qty - ${USED}c.id) >= ${g('q')} and ${g('q')} > 0 and not exists(select 1 from m_listings x where x.item_id = c.id and x.status in ('active', 'paused', 'blocked'))`, me.id, now, now, J(fresh), key),
      q(env, 'update s_imports set next = next + 1, ok = ok + ?, failed = failed + ?, log = substr(log || ?, 1, 20000), updated = ? where id = ?', put.length, errors.length, errors.map((e) => `Fila ${e.row}: ${e.why}\n`).join('') + (skipped ? `${skipped} ya existentes sin cambiar\n` : ''), now, id)]);
  } catch (e) { if (!/UNIQUE|PRIMARY/i.test(e.message)) throw e; const s = await one(env, 'select next, ok, failed from s_imports where id = ?', id); return json(s); }
  return json({ next: n + 1, ok: im.ok + put.length, failed: im.failed + errors.length, skipped, errors });
}

/* ---------- eventos ---------- */
async function event(env, me, b) {
  if (b.remove) { await run(env, "update s_events set status = 'removed' where id = ? and user_id = ?", int(b.remove, 1, 1e12), me.id); return json({ ok: true }); }
  if (me.role !== 'owner' && !(await one(env, "select 1 as x from badges where user_id = ? and kind = 'organizer' and status = 'verified'", me.id))) fail(403, 'Hace falta la modalidad verificada de organizador de torneos.');
  const title = clean(b.title, 100), starts = int(b.starts, Date.now(), Date.now() + 400 * DAY); if (title.length < 4 || !starts) fail(400, 'Escribe un título y una fecha futura.');
  if ((await one(env, "select count(*) as n from s_events where user_id = ? and status = 'active' and starts > ?", me.id, Date.now())).n >= 30) fail(409, 'Máximo 30 eventos futuros.');
  await run(env, 'insert into s_events(user_id, title, starts, place, text, url, created) values(?,?,?,?,?,?,?)', me.id, title, starts, clean(b.place, 150), clean(b.text, 600), web(b.url), Date.now()); return json({ ok: true });
}

export async function shopRoute(path, post, b, env, me, url, tools) {
  let m;
  if (path === 'mine' && !post) return mine(env, me);
  if (path === 'apply' && post) return apply(env, me, b, tools);
  if (path === 'seen' && post) return seen(env, me, b, tools);
  if (path === 'list' && !post) return json({ shops: await many(env, `select s.name, s.logo, s.founder, s.city, p.username ${PUBLIC} order by s.founder desc, s.name limit 200`) });
  if ((m = path.match(/^page\/(.{1,60})$/)) && !post) return page(env, decodeURIComponent(m[1]));
  const s = await pro(env, me), key = stockOf(me.id);
  if (!post) {
    if (path === 'summary') return summary(env, me); if (path === 'stock') return stock(env, me, url.searchParams); if (path === 'check') return check(env, me);
    if (path === 'moves') { const item = int(Number(url.searchParams.get('item')), 1, 1e12), pg = int(Number(url.searchParams.get('page')), 0, 500) ?? 0, rows = await many(env, `select id, ts, kind, qty, note, name from s_moves where user_id = ? ${item ? 'and item_id = ' + item : ''} order by id desc limit 51 offset ${pg * 50}`, me.id); return json({ moves: rows.slice(0, 50), more: rows.length > 50 }); }
    if (path === 'imports') return json({ limits: LIMIT, imports: await many(env, 'select id, name, rule, publish, total, next, ok, failed, log, created from s_imports where user_id = ? order by id desc limit 30', me.id) });
    if (path === 'events') return json({ events: await many(env, "select id, title, starts, place, text, url from s_events where user_id = ? and status = 'active' order by starts desc limit 60", me.id) });
  } else {
    if (path === 'stock') return addItems(env, key, b.add, MOST); if ((m = path.match(/^stock\/(\d+)$/))) return editItem(env, key, Number(m[1]), b, MOST);
    if (path === 'publish') return publish(env, me, b, tools, key); if (path === 'products') return product(env, me, b, tools); if (path === 'profile') return save(env, me, b, s); if (path === 'events') return event(env, me, b);
    if (path === 'import') return startImport(env, me, b); if ((m = path.match(/^import\/(\d+)$/))) return importPart(env, me, Number(m[1]), b);
  }
  fail(404, 'No existe.');
}

/* ---------- administración (solo propietario) ---------- */
export async function shopAdmin(request, env, me, tools, config) {
  try {
    const post = request.method === 'POST', b = post ? parse((await request.text()).slice(0, 20000), {}) : {}, now = Date.now();
    if (config) {
      if (post) { for (const [k, v] of [['abierto', b.open ? '1' : '0'], ['fundadoras', b.founders ? '1' : '0'], ['condiciones', clean(b.terms, 3000)], ['programa', clean(b.foundersText, 2000)]]) await run(env, 'insert into settings(k, v) values(?,?) on conflict(k) do update set v = excluded.v', 'tiendas:' + k, v); await tools.log(env, me.name, '', 'tienda', 'condiciones del programa'); }
      return json({ ...(await program(env)), plans: await many(env, 'select * from s_plans') });
    }
    if (!post) return json({ shops: (await many(env, "select s.*, u.name as login, p.username, b.status, b.reason, b.created as asked, b.decided, (select count(*) from m_listings l where l.user_id = s.user_id and l.shop = 1 and l.status = 'active') as ads, (select count(*) from m_orders o where o.seller = s.user_id and o.shop = 1 and o.status = 'completed') as sales, (select coalesce(sum(qty * price), 0) from m_orders o where o.seller = s.user_id and o.shop = 1 and o.status = 'completed') as total, (select count(*) from m_reports r where r.seller = s.user_id and r.status = 'open') as reports from s_shops s join users u on u.id = s.user_id left join c_profiles p on p.user_id = s.user_id join badges b on b.user_id = s.user_id and b.kind = 'store' order by b.status = 'pending' desc, b.created desc limit 300")) });
    const u = await one(env, 'select u.id, u.name, b.status, s.name as shop, s.founder from users u join s_shops s on s.user_id = u.id join badges b on b.user_id = u.id and b.kind = ? where u.id = ?', 'store', String(b.user)), reason = clean(b.reason, 500); if (!u) fail(404, 'Esa tienda no existe.');
    if (b.action === 'founder') { if (b.on && u.status !== 'verified') fail(409, 'Solo las tiendas aprobadas entran en el programa.'); await run(env, 'update s_shops set founder = ?, updated = ? where user_id = ?', b.on ? 1 : 0, now, u.id); await tools.notify(env, u.id, b.on ? `«${u.shop}» ya forma parte de las Tiendas Fundadoras.` : `«${u.shop}» ya no forma parte de las Tiendas Fundadoras.`); await tools.log(env, me.name, u.name, 'tienda', b.on ? 'fundadora: sí' : 'fundadora: no', u.founder ? 'sí' : 'no', reason); return json({ ok: true }); }
    const [to, from, text] = { approve: ['verified', ['pending', 'info', 'rejected'], 'aprobada. Ya tienes el Panel de tienda en el Mercado'], info: ['info', ['pending'], 'necesita más información'], reject: ['rejected', ['pending', 'info'], 'rechazada'], suspend: ['suspended', ['verified'], 'suspendida'], reactivate: ['verified', ['suspended'], 'reactivada'] }[b.action] ?? fail(400, 'Acción desconocida.');
    if (to !== 'verified' && !reason) fail(400, 'Escribe el motivo: la tienda lo verá.');
    if (!(await one(env, `update badges set status = ?, decided = ?, decided_by = ?, reason = ? where user_id = ? and kind = 'store' and status in ${IDS} returning status`, to, now, me.id, to === 'verified' ? '' : reason, u.id, JSON.stringify(from)))) fail(409, 'Esa tienda ya ha cambiado de estado. Actualiza la lista.');
    if (to === 'suspended') await dropRequests(env, 'user_id = ? and shop = 1', u.id);
    await tools.notify(env, u.id, `Tu tienda «${u.shop}» ha sido ${text}.${to === 'verified' ? '' : ' Motivo: ' + reason}`.replace('ha sido necesita', 'necesita')); await tools.log(env, me.name, u.name, 'tienda', to, u.status, reason); return json({ ok: true });
  } catch (e) { if (e.status) return json({ error: e.message }, e.status); throw e; }
}
