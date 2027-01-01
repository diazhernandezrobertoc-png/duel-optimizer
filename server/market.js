// Mercado de DUEL OPTIMIZER. Precios, existencias y permisos se deciden aquí; el cliente solo muestra.
import { deal } from './community.js';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (status, error) => { throw Object.assign(new Error(error), { status }); };
const q = (env, sql, ...a) => env.DB.prepare(sql).bind(...a);
const one = (env, sql, ...a) => q(env, sql, ...a).first();
const run = (env, sql, ...a) => q(env, sql, ...a).run();
const many = async (env, sql, ...a) => (await q(env, sql, ...a).all()).results;
const clean = (s, n) => String(s ?? '').trim().slice(0, n);
const parse = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
const DAY = 86400000, WAIT = 3 * DAY, HOLD = 14 * DAY, SHARDS = 512;
export const CONDITIONS = ['', 'Mal', 'Regular', 'Bien', 'Perfecto'];
const EDITIONS = ['', 'first', 'unlimited', 'limited'];
const euro = (c) => (c / 100).toFixed(2).replace('.', ',') + ' €';
/** Lo que un anuncio tiene comprometido de una carta de la colección. */
const USED = "(select coalesce(sum(case when status in ('active', 'paused') then qty + held else held end), 0) from m_listings where item_id = ";
/** Anuncios que el público puede ver: activos, con unidades y de alguien con la cuenta y la venta en vigor. */
const OPEN = "l.status = 'active' and l.qty > 0 and (u.role = 'owner' or (u.status = 'active' and (u.expires is null or u.expires > ?))) and l.user_id not in (select user_id from m_bans)";
const FROM = 'from m_listings l join users u on u.id = l.user_id join c_profiles p on p.user_id = l.user_id';
const SHOW = "l.id, l.card_id as card, l.print_id as print, l.edition, l.condition, l.price, l.qty, l.comment, l.featured, l.name, l.name_en as nameEn, l.code, l.set_name as setName, l.rarity, l.lang, l.art, l.created, l.user_id as seller, p.username, p.avatar, (select group_concat(kind) from badges b where b.user_id = l.user_id and b.status = 'verified') as marks";

/* ---------- catálogo comercial ---------- */
async function shard(env, card) {
  const r = await fetch(`${env.SRC_BASE}/data/p-${card % SHARDS}.json`, { cf: { cacheEverything: true, cacheTtl: 3600 } });
  return r.ok ? r.json() : fail(502, 'El catálogo de impresiones no responde. Inténtalo otra vez.');
}
/** Impresiones de varias cartas: las del archivo más lo añadido o corregido por la administración. */
async function printsOf(env, cards, all = false) {
  const out = new Map(), parts = new Map();
  for (const c of cards) parts.set(c % SHARDS, null);
  await Promise.all([...parts.keys()].map(async (k) => parts.set(k, await shard(env, k))));
  const extra = await many(env, 'select * from m_prints where card_id in (select value from json_each(?))', JSON.stringify(cards));
  for (const id of cards) {
    const s = parts.get(id % SHARDS), c = s.cards[id];
    if (!c) { out.set(id, null); continue; }
    const list = c.p.map(([pid, lang, code, setName, rarity, cm, low]) => ({ id: pid, lang, code, setName, rarity, cm, art: '', finish: '', product: '', status: low ? 'sin confirmar' : 'importada', trust: low ? 'baja' : 'media', source: s.source, sourceId: '', checked: Date.parse(s.checked), notes: '' }));
    for (const x of extra.filter((e) => e.card_id === id)) {
      const row = { id: x.id, lang: x.lang, code: x.code, setName: x.set_name, rarity: x.rarity, art: x.art, finish: x.finish, product: x.product, status: x.status, trust: x.trust, source: x.source, sourceId: x.source_id, checked: x.checked, notes: x.notes, merged: x.merged_into ?? undefined, cm: list.find((p) => p.id === x.id)?.cm ?? [] };
      const i = list.findIndex((p) => p.id === x.id); if (i < 0) list.push(row); else list[i] = row;
    }
    out.set(id, { name: c.es ?? c.n, nameEn: c.n, archetypes: c.a, prints: all ? list : list.filter((p) => p.status !== 'fusionada' && p.status !== 'descartada') });
  }
  return out;
}
const cardOf = (print) => { const m = /^(\d{1,10})-[0-9a-z]{1,16}$/.exec(String(print)); return m ? Number(m[1]) : null; };
const infoOf = (c, p) => ({ name: c.name, nameEn: c.nameEn, code: p.code, setName: p.setName, rarity: p.rarity, lang: p.lang, art: p.art });

/* ---------- personas ---------- */
async function seller(env, me) {
  const [profile, ban, ok] = await Promise.all([one(env, 'select username from c_profiles where user_id = ?', me.id), one(env, 'select reason from m_bans where user_id = ?', me.id), one(env, 'select v from settings where k = ?', 'mercado:' + me.id)]);
  return { username: profile?.username ?? null, banned: ban?.reason ?? null, accepted: !!ok };
}
async function trader(env, me) {
  const s = await seller(env, me);
  if (s.banned) fail(403, 'No puedes operar en el Mercado: ' + s.banned);
  if (!s.username) fail(409, 'Crea primero tu perfil de duelista.');
  if (!s.accepted) fail(409, 'Acepta primero las normas del Mercado.');
  return s;
}
const tooMany = (ok) => { if (!ok) fail(429, 'Has llegado al límite de hoy. Prueba mañana.'); };

/* ---------- colección personal ---------- */
async function collection(env, me) {
  const rows = await many(env, `select c.id, c.print_id as print, c.card_id as card, c.edition, c.condition, c.qty, c.cost, c.notes, c.info, c.updated,
    l.id as lid, l.price, l.qty as forSale, l.held, l.status, l.comment, l.condition as lcond, ${USED}c.id) as used
    from m_collection c left join m_listings l on l.id = (select max(id) from m_listings x where x.item_id = c.id and x.status in ('active', 'paused', 'blocked')) where c.user_id = ? and c.qty > 0 order by c.updated desc, c.id desc`, me.id);
  return json({ items: rows.map(({ info, lid, price, forSale, held, status, comment, lcond, ...r }) => ({ ...r, ...parse(info, {}), listing: lid ? { id: lid, price, qty: forSale, held, status, comment, condition: lcond } : null })) });
}
async function addItems(env, me, list) {
  if (!Array.isArray(list) || !list.length || list.length > 15) fail(400, 'Entre 1 y 15 cartas cada vez.');
  const wanted = list.map((x) => ({ print: String(x.print), card: cardOf(x.print), edition: EDITIONS.includes(x.edition ?? '') ? x.edition ?? '' : null, condition: int(x.condition, 1, 4), qty: int(x.qty, 1, 999), cost: x.cost == null ? null : int(x.cost, 0, 100000000), notes: clean(x.notes, 300) }));
  if (wanted.some((x) => !x.card || x.edition === null || !x.condition || !x.qty || (x.cost === null && list[wanted.indexOf(x)].cost != null))) fail(400, 'Datos de carta no válidos.');
  if ((await one(env, 'select count(*) as n from m_collection where user_id = ?', me.id)).n + wanted.length > 10000) fail(409, 'Tu colección ha llegado al máximo de 10.000 fichas.');
  const cards = await printsOf(env, [...new Set(wanted.map((x) => x.card))]), now = Date.now(), rows = [];
  for (const x of wanted) { const c = cards.get(x.card), p = c?.prints.find((y) => y.id === x.print); if (!p) fail(404, 'Esa impresión no está en el catálogo.'); rows.push([x, JSON.stringify(infoOf(c, p))]); }
  await env.DB.batch(rows.map(([x, info]) => q(env, 'insert into m_collection(user_id, print_id, card_id, edition, condition, qty, cost, notes, info, created, updated) values(?,?,?,?,?,?,?,?,?,?,?) on conflict(user_id, print_id, edition, condition) do update set qty = min(999, m_collection.qty + excluded.qty), cost = coalesce(excluded.cost, m_collection.cost), info = excluded.info, updated = excluded.updated',
    me.id, x.print, x.card, x.edition, x.condition, x.qty, x.cost, x.notes, info, now, now)));
  return json({ ok: true });
}
async function editItem(env, me, id, b) {
  const old = await one(env, 'select * from m_collection where id = ? and user_id = ?', id, me.id);
  if (!old) fail(404, 'Esa carta no está en tu colección.');
  if (b.remove) {
    const r = await env.DB.batch([
      q(env, `update m_listings set status = 'removed', updated = ? where item_id = ? and status in ('active', 'paused') and not exists(select 1 from m_listings x where x.item_id = ? and (x.held > 0 or x.status = 'blocked'))`, Date.now(), id, id),
      q(env, `delete from m_collection where id = ? and user_id = ? and ${USED}?) = 0 returning id`, id, me.id, id)]);
    if (!r[1].results.length) fail(409, 'Tiene unidades reservadas en una operación. Termínala o cancélala antes.');
    await dropRequests(env, "item_id = ? and status = 'removed'", id);
    return json({ ok: true });
  }
  const qty = b.qty === undefined ? old.qty : int(b.qty, 1, 999), condition = b.condition === undefined ? old.condition : int(b.condition, 1, 4), cost = b.cost === undefined ? old.cost : b.cost === null ? null : int(b.cost, 0, 100000000), edition = b.edition === undefined ? old.edition : b.edition;
  if (!qty || !condition || !EDITIONS.includes(edition) || (cost === null && b.cost != null)) fail(400, 'Datos no válidos.');
  let r;
  try { r = await one(env, `update m_collection set qty = ?, condition = ?, edition = ?, cost = ?, notes = ?, updated = ? where id = ? and user_id = ? and ? >= ${USED}?) returning id`, qty, condition, edition, cost, b.notes === undefined ? old.notes : clean(b.notes, 300), Date.now(), id, me.id, qty, id); }
  catch (e) { if (/UNIQUE/i.test(e.message)) fail(409, 'Ya tienes otra ficha igual con ese estado y edición: suma las copias allí.'); throw e; }
  if (!r) fail(409, 'No puedes bajar de las unidades que tienes a la venta o reservadas.');
  return json({ ok: true });
}

/* ---------- anuncios ---------- */
function terms(b) {
  const price = int(b.price, 1, 10000000), qty = int(b.qty, 1, 999), condition = int(b.condition, 1, 4);
  if (!price) fail(400, 'Escribe un precio válido.');
  if (!qty) fail(400, 'Escribe cuántas copias vendes.');
  if (!condition) fail(400, 'Elige el estado: Mal, Regular, Bien o Perfecto.');
  return { price, qty, condition, comment: clean(b.comment, 300) };
}
/** Las solicitudes sin responder de un anuncio que se retira quedan canceladas. */
const dropRequests = (env, where, ...a) => run(env, `update m_orders set status = 'cancelled', rev = rev + 1, updated = ${Date.now()} where status = 'pending' and listing_id in (select id from m_listings where ${where})`, ...a);
async function publish(env, me, b, tools) {
  await trader(env, me); const t = terms(b), id = int(b.item, 1, 1e12);
  const item = id && await one(env, 'select * from m_collection where id = ? and user_id = ?', id, me.id);
  if (!item) fail(404, 'Esa carta no está en tu colección.');
  tooMany(await tools.allow(env, 'm-anuncio:' + me.id, 200));
  if (await one(env, "select 1 as x from m_listings where item_id = ? and status in ('active', 'paused', 'blocked')", id)) fail(409, 'Esta carta ya tiene un anuncio: cámbialo en vez de crear otro.');
  const c = (await printsOf(env, [item.card_id])).get(item.card_id), p = c?.prints.find((x) => x.id === item.print_id), i = p ? infoOf(c, p) : parse(item.info, {}), now = Date.now();
  // Se comprueba y se guarda a la vez: dos pulsaciones seguidas no pueden vender de más.
  const row = await one(env, `insert into m_listings(item_id, user_id, print_id, card_id, edition, condition, price, qty, held, comment, status, name, name_en, search, archetypes, code, set_name, rarity, lang, art, created, updated)
    select c.id, c.user_id, c.print_id, c.card_id, c.edition, ?, ?, ?, 0, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? from m_collection c
    where c.id = ? and c.user_id = ? and c.qty - ${USED}c.id) >= ? and not exists(select 1 from m_listings x where x.item_id = c.id and x.status in ('active', 'paused', 'blocked')) returning id`,
    t.condition, t.price, t.qty, t.comment, i.name, i.nameEn, fold([i.name, i.nameEn, i.code, i.setName].join(' ')), fold((c?.archetypes ?? []).join('|')), i.code, i.setName, i.rarity, i.lang, i.art ?? '', now, now, id, me.id, t.qty);
  if (!row) fail(409, 'No tienes tantas copias libres de esa carta.');
  return json({ id: row.id });
}
async function editListing(env, me, id, b) {
  const l = await one(env, 'select * from m_listings where id = ? and user_id = ?', id, me.id);
  if (!l || l.status === 'removed' || l.status === 'sold') fail(404, 'Ese anuncio ya no existe.');
  if (l.status === 'blocked') fail(403, 'La administración ha retirado este anuncio.');
  if (b.action === 'remove' || b.action === 'pause') {
    await run(env, "update m_listings set status = ?, updated = ? where id = ? and user_id = ? and status in ('active', 'paused')", b.action === 'remove' ? 'removed' : 'paused', Date.now(), id, me.id);
    if (b.action === 'remove') await dropRequests(env, "id = ? and status = 'removed'", id);
    return json({ ok: true });
  }
  await trader(env, me);
  if (b.action === 'resume') { await run(env, "update m_listings set status = 'active', updated = ? where id = ? and user_id = ? and status = 'paused'", Date.now(), id, me.id); return json({ ok: true }); }
  const t = terms(b);
  const r = await one(env, `update m_listings set price = ?, qty = ?, condition = ?, comment = ?, updated = ? where id = ? and user_id = ? and status in ('active', 'paused')
    and (select c.qty from m_collection c where c.id = m_listings.item_id) + m_listings.qty - (select sum(case when x.status in ('active', 'paused') then x.qty + x.held else x.held end) from m_listings x where x.item_id = m_listings.item_id) >= ? returning id`,
    t.price, t.qty, t.condition, t.comment, Date.now(), id, me.id, t.qty);
  if (!r) fail(409, 'No tienes tantas copias libres de esa carta.');
  return json({ ok: true });
}
const SORT = { new: 'l.created desc, l.id desc', cheap: 'l.price, l.id', dear: 'l.price desc, l.id', name: 'l.name, l.price, l.id' };
async function search(env, p) {
  const where = [OPEN], a = [Date.now()], get = (k) => clean(p.get(k), 80), like = (s) => '%' + fold(s).replace(/[\\%_]/g, '\\$&') + '%';
  for (const w of get('q').split(/\s+/).filter(Boolean).slice(0, 6)) { where.push("l.search like ? escape '\\'"); a.push(like(w)); }
  if (get('archetype')) { where.push("l.archetypes like ? escape '\\'"); a.push(like(get('archetype'))); }
  if (get('code')) { where.push("l.code like ? escape '\\'"); a.push(get('code').replace(/[\\%_]/g, '\\$&') + '%'); }
  for (const [k, col] of [['set', 'l.set_name'], ['rarity', 'l.rarity'], ['lang', 'l.lang'], ['print', 'l.print_id']]) if (get(k)) { where.push(col + ' = ?'); a.push(get(k)); }
  if (get('art')) { where.push('l.art = ?'); a.push(get('art') === 'none' ? '' : get('art')); }
  if (get('edition')) { where.push('l.edition = ?'); a.push(get('edition')); }
  if (get('seller')) { where.push('lower(p.username) = lower(?)'); a.push(get('seller')); }
  for (const [k, sql] of [['card', 'l.card_id = ?'], ['condition', 'l.condition >= ?'], ['min', 'l.price >= ?'], ['max', 'l.price <= ?'], ['qty', 'l.qty >= ?']]) { const v = Number(get(k)); if (get(k) && Number.isFinite(v)) { where.push(sql); a.push(Math.round(v)); } }
  if (get('featured')) where.push('l.featured = 1');
  const page = int(Number(get('page')), 0, 500) ?? 0;
  const rows = await many(env, `select ${SHOW} ${FROM} where ${where.join(' and ')} order by ${SORT[get('sort')] ?? SORT.new} limit 25 offset ${page * 24}`, ...a);
  return json({ items: rows.slice(0, 24), more: rows.length > 24 });
}
async function home(env, me) {
  await expire(env); const now = Date.now();
  const list = (extra, order, n) => many(env, `select ${SHOW} ${FROM} where ${OPEN} ${extra} order by ${order} limit ${n}`, now);
  const [featured, latest, popular, sellers] = await Promise.all([list('and l.featured = 1', 'l.updated desc', 8), list('', SORT.new, 12),
    many(env, `select l.card_id as card, max(l.name) as name, count(*) as n, min(l.price) as price ${FROM} where ${OPEN} group by l.card_id order by n desc, price limit 8`, now),
    many(env, `select p.username, p.avatar, count(*) as n, (select group_concat(kind) from badges b where b.user_id = p.user_id and b.status = 'verified') as marks ${FROM} where ${OPEN} group by p.user_id order by n desc limit 8`, now)]);
  return json({ featured, latest, popular, sellers });
}
async function showcase(env, name) {
  const p = await one(env, "select p.user_id, p.username, p.bio, p.avatar, u.created, (select group_concat(kind) from badges b where b.user_id = p.user_id and b.status = 'verified') as marks, (select count(*) from m_orders o where o.seller = p.user_id and o.status = 'completed') as sales from c_profiles p join users u on u.id = p.user_id where lower(p.username) = lower(?)", name);
  if (!p) fail(404, 'No hay nadie con ese nombre.');
  return json({ id: p.user_id, username: p.username, bio: p.bio, avatar: p.avatar, marks: p.marks, sales: p.sales, since: p.created });
}

/* ---------- compras y ofertas ---------- */
/** Libera lo reservado que nadie ha confirmado y cierra las solicitudes sin respuesta. */
async function expire(env) {
  const now = Date.now(), due = "status = 'agreed' and seller_done = 0 and buyer_done = 0 and expires < ?";
  if (!(await one(env, "select 1 as x from m_orders where status in ('pending', 'agreed') and expires < ? and seller_done = 0 and buyer_done = 0 limit 1", now))) return;
  const sum = `(select coalesce(sum(o.qty), 0) from m_orders o where o.listing_id = m_listings.id and ${due})`;
  await env.DB.batch([
    q(env, `update m_listings set qty = qty + ${sum}, held = held - ${sum} where id in (select listing_id from m_orders where ${due})`, now, now, now),
    q(env, `update m_orders set status = 'expired', rev = rev + 1, updated = ? where (${due}) or (status = 'pending' and expires < ?)`, now, now, now)]);
}
const ORDER = `select o.*, b.username as buyerName, b.avatar as buyerAvatar, s.username as sellerName, s.avatar as sellerAvatar,
  (select 'd' || d.id from c_dms d where d.a = min(o.buyer, o.seller) and d.b = max(o.buyer, o.seller)) as chat from m_orders o left join c_profiles b on b.user_id = o.buyer left join c_profiles s on s.user_id = o.seller`;
const view = (o, me) => ({ id: o.id, listing: o.listing_id, kind: o.kind, qty: o.qty, price: o.price, total: o.qty * o.price, status: o.status, rev: o.rev, mine: o.buyer === me.id ? 'buyer' : 'seller', myTurn: o.status === 'pending' && o.turn === me.id, sellerDone: !!o.seller_done, buyerDone: !!o.buyer_done,
  other: o.buyer === me.id ? o.sellerName : o.buyerName, chat: o.chat, created: o.created, updated: o.updated, expires: o.expires, ...parse(o.info, {}) });
const label = (o) => { const i = parse(o.info, {}); return `${o.qty} × ${i.name} (${[i.code, i.rarity].filter(Boolean).join(', ')})`; };
const step = (env, order, me, action, o, text = '') => q(env, 'insert into m_steps(order_id, ts, actor, action, price, qty, text) values(?,?,?,?,?,?,?)', order, Date.now(), me.id, action, o.price, o.qty, clean(text, 300));
/** Aviso a la otra parte y mensaje en la conversación privada que ya existe en la comunidad. */
async function tell(env, me, other, text, note, tools) {
  await tools.notify(env, other, `Mercado: ${text}`);
  return deal(env, me, other, `🛒 ${text}${note ? `\n«${clean(note, 300)}»` : ''}`).catch(() => null);
}
async function order(env, me, b, tools) {
  await trader(env, me); await expire(env);
  const l = await one(env, `select l.*, p.username ${FROM} where l.id = ? and ${OPEN}`, int(b.listing, 1, 1e12), Date.now());
  if (!l) fail(404, 'Ese anuncio ya no está disponible.');
  if (l.user_id === me.id) fail(403, 'No puedes comprarte a ti mismo.');
  if (await one(env, 'select 1 as x from c_blocks where (user_id = ? and blocked = ?) or (user_id = ? and blocked = ?)', me.id, l.user_id, l.user_id, me.id)) fail(403, 'No puedes operar con esta persona.');
  const qty = int(b.qty, 1, 999), offer = b.offer !== undefined, price = offer ? int(b.offer, 1, 10000000) : l.price;
  if (!qty || qty > l.qty) fail(409, `Solo quedan ${l.qty} disponibles.`);
  if (!price) fail(400, 'Escribe un precio válido.');
  // Si el vendedor cambió el precio mientras se miraba, se avisa en vez de comprar a otro importe.
  if (!offer && b.seen !== l.price) fail(409, `El precio ha cambiado: ahora es ${euro(l.price)}.`);
  if (await one(env, "select 1 as x from m_orders where listing_id = ? and buyer = ? and status = 'pending'", l.id, me.id)) fail(409, 'Ya tienes una solicitud abierta para este anuncio.');
  tooMany(await tools.allow(env, 'm-orden:' + me.id, 40));
  const info = JSON.stringify({ card: l.card_id, print: l.print_id, name: l.name, nameEn: l.name_en, code: l.code, setName: l.set_name, rarity: l.rarity, lang: l.lang, art: l.art, edition: l.edition, condition: l.condition }), now = Date.now();
  const o = { qty, price, info }, id = (await one(env, "insert into m_orders(listing_id, buyer, seller, kind, qty, price, status, turn, info, created, updated, expires) values(?,?,?,?,?,?,'pending',?,?,?,?,?) returning id", l.id, me.id, l.user_id, offer ? 'offer' : 'buy', qty, price, l.user_id, info, now, now, now + WAIT)).id;
  await step(env, id, me, offer ? 'offer' : 'buy', o, b.message).run();
  await tell(env, me, l.user_id, `${offer ? 'Oferta' : 'Solicitud de compra'} nº ${id}: ${label(o)} a ${euro(price)} cada una, ${euro(price * qty)} en total.`, b.message, tools);
  return json({ id });
}
async function act(env, me, id, b, tools) {
  await expire(env);
  const o = await one(env, 'select * from m_orders where id = ? and (buyer = ? or seller = ?)', id, me.id, me.id);
  if (!o) fail(404, 'Esa operación no existe.');
  const isSeller = o.seller === me.id, other = isSeller ? o.buyer : o.seller, now = Date.now(), stale = () => fail(409, 'La operación ha cambiado. Actualízala y vuelve a mirar.');
  if (b.rev !== o.rev) stale();
  const same = 'id = ? and rev = ? and status = ?', go = (a) => tell(env, me, other, a, b.text, tools), name = `la operación nº ${id} (${label(o)})`;
  if (b.action === 'accept' || b.action === 'reject' || b.action === 'counter') {
    if (o.status !== 'pending' || o.turn !== me.id) fail(403, 'Ahora no te toca responder a ti.');
    if (b.action === 'reject') {
      const r = await one(env, `update m_orders set status = 'rejected', rev = rev + 1, updated = ? where ${same} returning id`, now, id, o.rev, 'pending'); if (!r) stale();
      await step(env, id, me, 'reject', o, b.text).run(); await go(`Rechazada ${name}.`); return json({ ok: true });
    }
    await trader(env, me);
    if (b.action === 'counter') {
      const price = int(b.price, 1, 10000000), qty = int(b.qty, 1, 999), l = await one(env, 'select qty, status from m_listings where id = ?', o.listing_id);
      if (!price || !qty) fail(400, 'Escribe un precio y una cantidad válidos.');
      if (l?.status !== 'active' || qty > l.qty) fail(409, 'No hay tantas unidades disponibles.');
      if ((await one(env, 'select count(*) as n from m_steps where order_id = ?', id)).n >= 30) fail(409, 'Esta negociación es demasiado larga: empieza otra.');
      const r = await one(env, `update m_orders set kind = 'offer', price = ?, qty = ?, turn = ?, expires = ?, rev = rev + 1, updated = ? where ${same} returning id`, price, qty, other, now + WAIT, now, id, o.rev, 'pending'); if (!r) stale();
      await step(env, id, me, 'counter', { price, qty }, b.text).run(); await go(`Contraoferta en ${name}: ${qty} a ${euro(price)} cada una, ${euro(price * qty)} en total.`); return json({ ok: true });
    }
    // Aceptar: reservar y cerrar el trato ocurre todo junto o no ocurre.
    const live = "exists(select 1 from m_orders where id = ? and rev = ? and status = 'pending') and status = 'active' and user_id not in (select user_id from m_bans)";
    let r;
    try {
      r = await env.DB.batch([q(env, `update m_listings set qty = qty - ?, held = held + ?, updated = ? where id = ? and ${live}`, o.qty, o.qty, now, o.listing_id, id, o.rev),
        q(env, `update m_orders set status = 'agreed', expires = ?, rev = rev + 1, updated = ? where ${same} and exists(select 1 from m_listings where id = ? and status = 'active' and user_id not in (select user_id from m_bans)) returning id`, now + HOLD, now, id, o.rev, 'pending', o.listing_id)]);
    } catch (e) { if (/CHECK/i.test(e.message)) fail(409, 'Ya no quedan unidades suficientes.'); throw e; }
    if (!r[1].results.length) fail(409, 'El anuncio ya no está activo o la operación ha cambiado.');
    await step(env, id, me, 'accept', o, b.text).run(); await go(`Aceptada ${name} por ${euro(o.price * o.qty)}. Acordad por aquí el pago y la entrega: la app no cobra ni envía.`); return json({ ok: true });
  }
  if (b.action === 'cancel') {
    if (o.status === 'agreed' && (o.seller_done || o.buyer_done)) fail(409, 'Una de las partes ya ha confirmado la entrega. Si hay un problema, denúncialo.');
    if (o.status === 'agreed') { if (!clean(b.text, 300)) fail(400, 'Escribe el motivo de la cancelación.'); if (!(await release(env, o, 'cancelled', now))) stale(); }
    else if (!(await one(env, `update m_orders set status = 'cancelled', rev = rev + 1, updated = ? where ${same} returning id`, now, id, o.rev, 'pending'))) stale();
    await step(env, id, me, 'cancel', o, b.text).run(); await go(`Cancelada ${name}.`); return json({ ok: true });
  }
  if (b.action === 'done') {
    if (o.status !== 'agreed') fail(409, 'Solo se confirma una operación acordada.');
    const mine = isSeller ? 'seller_done' : 'buyer_done'; if (o[mine]) fail(409, 'Ya lo habías confirmado.');
    const r = await env.DB.batch([q(env, `update m_orders set ${mine} = 1, rev = rev + 1, updated = ? where ${same} returning id`, now, id, o.rev, 'agreed'), ...closing(env, o, now)]);
    if (!r[0].results.length) stale();
    const closed = r.at(-1).results.length > 0;
    await step(env, id, me, 'done', o, b.text).run(); await go(closed ? `Completada ${name}. Las dos partes lo han confirmado.` : `${isSeller ? 'El vendedor confirma que ha entregado' : 'El comprador confirma que ha recibido'} ${name}.`); return json({ ok: true, closed });
  }
  fail(400, 'Acción desconocida.');
}
/** Cierra la venta cuando han confirmado los dos: baja la reserva y las copias del vendedor. */
const closing = (env, o, now) => { const both = "exists(select 1 from m_orders where id = ? and status = 'agreed' and seller_done = 1 and buyer_done = 1)"; return [
  q(env, `update m_collection set qty = qty - ?, updated = ? where id = (select item_id from m_listings where id = ?) and ${both}`, o.qty, now, o.listing_id, o.id),
  q(env, `update m_listings set held = held - ?, status = case when qty = 0 and held = ? and status in ('active', 'paused') then 'sold' else status end, updated = ? where id = ? and ${both}`, o.qty, o.qty, now, o.listing_id, o.id),
  q(env, "update m_orders set status = 'completed', updated = ? where id = ? and status = 'agreed' and seller_done = 1 and buyer_done = 1 returning id", now, o.id)]; };
/** Devuelve al anuncio lo reservado. */
async function release(env, o, status, now) {
  const r = await env.DB.batch([q(env, "update m_listings set qty = qty + ?, held = held - ?, updated = ? where id = ? and exists(select 1 from m_orders where id = ? and rev = ? and status = 'agreed')", o.qty, o.qty, now, o.listing_id, o.id, o.rev),
    q(env, "update m_orders set status = ?, rev = rev + 1, updated = ? where id = ? and rev = ? and status = 'agreed' returning id", status, now, o.id, o.rev)]);
  return r[1].results.length > 0;
}

/* ---------- rutas ---------- */
async function route(request, env, me, url, tools) {
  const path = url.pathname.slice('/api/m/'.length), post = request.method === 'POST', b = post ? parse((await request.text()).slice(0, 60000), {}) : {};
  let m;
  if (!post) {
    if (path === 'me') return json({ ...(await seller(env, me)), waiting: (await one(env, "select count(*) as n from m_orders where status = 'pending' and turn = ?", me.id)).n });
    if (path === 'home') return home(env, me);
    if (path === 'listings') return search(env, url.searchParams);
    if (path === 'facets') { const now = Date.now(), list = (c) => many(env, `select ${c} as v, count(*) as n ${FROM} where ${OPEN} group by v order by n desc limit 300`, now); const [rarity, lang, set, art] = await Promise.all([list('l.rarity'), list('l.lang'), list('l.set_name'), list('l.art')]); return json({ rarity, lang, set, art }); }
    if (path === 'collection') return collection(env, me);
    if (path === 'orders') { await expire(env); return json({ orders: (await many(env, ORDER + ' where o.buyer = ? or o.seller = ? order by o.updated desc limit 200', me.id, me.id)).map((o) => view(o, me)) }); }
    if ((m = path.match(/^orders\/(\d+)$/))) { const o = await one(env, ORDER + ' where o.id = ? and (o.buyer = ? or o.seller = ?)', Number(m[1]), me.id, me.id); if (!o) fail(404, 'Esa operación no existe.');
      return json({ order: view(o, me), steps: (await many(env, 'select ts, actor, action, price, qty, text from m_steps where order_id = ? order by id', o.id)).map(({ actor, ...s }) => ({ ...s, mine: actor === me.id })) }); }
    if ((m = path.match(/^prints\/(\d{1,10})$/))) { const c = (await printsOf(env, [Number(m[1])])).get(Number(m[1])); return c ? json(c) : fail(404, 'Esa carta no está en el catálogo.'); }
    if ((m = path.match(/^seller\/(.{1,60})$/))) return showcase(env, decodeURIComponent(m[1]));
  } else {
    if (path === 'accept') { await run(env, 'insert into settings(k, v) values(?,?) on conflict(k) do nothing', 'mercado:' + me.id, String(Date.now())); return json({ ok: true }); }
    if (path === 'collection') return addItems(env, me, b.add);
    if ((m = path.match(/^collection\/(\d+)$/))) return editItem(env, me, Number(m[1]), b);
    if (path === 'listings') return publish(env, me, b, tools);
    if ((m = path.match(/^listings\/(\d+)$/))) return editListing(env, me, Number(m[1]), b);
    if (path === 'orders') return order(env, me, b, tools);
    if ((m = path.match(/^orders\/(\d+)$/))) return act(env, me, Number(m[1]), b, tools);
    if (path === 'for-sale') {
      const ids = (Array.isArray(b.cards) ? b.cards : []).filter(Number.isInteger).slice(0, 1500);
      return json({ items: await many(env, `select ${SHOW} ${FROM} where ${OPEN} and l.card_id in (select value from json_each(?)) order by l.price, l.id limit 200`, Date.now(), JSON.stringify(ids)) });
    }
    if (path === 'reports') {
      const l = await one(env, 'select id, user_id from m_listings where id = ?', int(b.listing, 1, 1e12)), reason = clean(b.reason, 500);
      if (!l) fail(404, 'Ese anuncio ya no existe.'); if (l.user_id === me.id) fail(400, 'Es tu propio anuncio.'); if (reason.length < 10) fail(400, 'Explica qué ocurre (10 caracteres como mínimo).');
      if (await one(env, "select 1 as x from m_reports where listing_id = ? and reporter = ? and status = 'open'", l.id, me.id)) fail(409, 'Ya lo has denunciado: lo estamos revisando.');
      tooMany(await tools.allow(env, 'm-denuncia:' + me.id, 10));
      await run(env, "insert into m_reports(listing_id, seller, reporter, reason, ts, status) values(?,?,?,?,?,'open')", l.id, l.user_id, me.id, reason, Date.now()); return json({ ok: true });
    }
  }
  fail(404, 'No existe.');
}

/* ---------- administración ---------- */
const STATUS = ['verificada', 'importada', 'sin confirmar', 'fusionada', 'descartada'];
async function admin(request, env, me, url, tools) {
  const path = url.pathname.slice('/api/admin/market/'.length), post = request.method === 'POST', b = post ? parse((await request.text()).slice(0, 60000), {}) : {}, reason = clean(b.reason, 300), now = Date.now();
  const need = () => { if (!reason) fail(400, 'Escribe el motivo.'); }, owner = () => { if (me.role !== 'owner') fail(403, 'Solo el propietario.'); };
  let m;
  if (path === 'summary') {
    const n = async (sql) => (await one(env, sql)).n;
    const [orders, listings, collections, reports, top] = await Promise.all([many(env, 'select status, count(*) as n, coalesce(sum(qty * price), 0) as total from m_orders group by status'), many(env, 'select status, count(*) as n, sum(qty) as units from m_listings group by status'), n('select count(distinct user_id) as n from m_collection where qty > 0'), n("select count(*) as n from m_reports where status = 'open'"),
      many(env, "select json_extract(info, '$.name') as name, sum(qty) as n from m_orders where status = 'completed' group by name order by n desc limit 10")]);
    return json({ orders, listings, collections, reports, top });
  }
  if (path === 'listings') { const s = '%' + fold(url.searchParams.get('q') ?? '').replace(/[\\%_]/g, '\\$&') + '%';
    return json({ items: await many(env, `select ${SHOW}, l.status, l.held, u.name as email ${FROM} where (l.search like ? escape '\\' or lower(p.username) like ? escape '\\') order by l.id desc limit 100`, s, s) }); }
  if ((m = path.match(/^listings\/(\d+)$/)) && post) {
    const id = Number(m[1]), l = await one(env, 'select * from m_listings where id = ?', id); if (!l) fail(404, 'No existe.');
    if (l.user_id === me.id && b.action !== 'feature') fail(403, 'Es tu propio anuncio: gestiónalo desde tu colección.');
    if (b.action === 'feature') { owner(); await run(env, 'update m_listings set featured = ? where id = ?', b.on ? 1 : 0, id); }
    else if (b.action === 'block') { need(); const r = await one(env, "update m_listings set status = 'blocked', featured = 0, updated = ? where id = ? and status in ('active', 'paused') returning id", now, id); if (!r) fail(409, 'Ese anuncio ya no está activo.'); await dropRequests(env, "id = ? and status = 'blocked'", id); await tools.notify(env, l.user_id, `Hemos retirado tu anuncio de «${l.name}». Motivo: ${reason}`); }
    else if (b.action === 'restore') { const free = `((select c.qty from m_collection c where c.id = m_listings.item_id) - ${USED}m_listings.item_id))`, r = await one(env, `update m_listings set status = 'paused', qty = min(qty, ${free}), updated = ? where id = ? and status = 'blocked' and ${free} > 0 returning id`, now, id); if (!r) fail(409, 'No está retirado o ya no tiene copias libres.'); await tools.notify(env, l.user_id, `Tu anuncio de «${l.name}» vuelve a estar disponible, en pausa.`); }
    else fail(400, 'Acción desconocida.');
    await tools.log(env, me.name, await mail(env, l.user_id), 'mercado: anuncio', `${b.action} nº ${id}${b.action === 'feature' ? (b.on ? ' sí' : ' no') : ''}`, l.status, reason); return json({ ok: true });
  }
  if (path === 'reports') {
    if (!post) return json({ items: await many(env, "select r.id, r.listing_id as listing, r.reason, r.ts, r.status, r.result, l.name, l.code, l.status as state, s.username as seller, r.seller as sellerId, p.username as reporter from m_reports r left join m_listings l on l.id = r.listing_id left join c_profiles s on s.user_id = r.seller left join c_profiles p on p.user_id = r.reporter order by r.status = 'open' desc, r.id desc limit 200") });
    need(); const r = await one(env, "update m_reports set status = 'closed', result = ? where id = ? and status = 'open' and seller <> ? returning reporter", reason, int(b.id, 1, 1e12), me.id); if (!r) fail(409, 'Esa denuncia ya está cerrada o es sobre ti.');
    await tools.notify(env, r.reporter, `Hemos revisado tu denuncia del Mercado: ${reason}`); await tools.log(env, me.name, '', 'mercado: denuncia', `cerrada nº ${b.id}`, 'open', reason); return json({ ok: true });
  }
  if (path === 'sellers') {
    if (!post) return json({ items: await many(env, "select u.id, u.name as email, u.role, p.username, b.reason as banned, (select count(*) from m_listings l where l.user_id = u.id and l.status = 'active') as listings, (select count(*) from m_orders o where o.seller = u.id and o.status = 'completed') as sales, (select count(*) from m_reports r where r.seller = u.id) as reports from users u join c_profiles p on p.user_id = u.id left join m_bans b on b.user_id = u.id where b.user_id is not null or exists(select 1 from m_listings l where l.user_id = u.id) order by reports desc, listings desc limit 300") });
    const u = await one(env, 'select id, name, role from users where id = ?', String(b.user)); if (!u) fail(404, 'No existe.');
    if (u.id === me.id || u.role === 'owner' || (u.role === 'admin' && me.role !== 'owner')) fail(403, 'No puedes actuar sobre esta cuenta.');
    need();
    if (b.on) { await run(env, 'insert into m_bans(user_id, reason, ts, by_user) values(?,?,?,?) on conflict(user_id) do update set reason = excluded.reason', u.id, reason, now, me.id); await dropRequests(env, 'user_id = ?', u.id); } else await run(env, 'delete from m_bans where user_id = ?', u.id);
    await tools.notify(env, u.id, b.on ? `No puedes vender ni comprar en el Mercado. Motivo: ${reason}` : 'Ya puedes volver a usar el Mercado.'); await tools.log(env, me.name, u.name, 'mercado: vendedor', b.on ? 'suspendido' : 'reactivado', '', reason); return json({ ok: true });
  }
  if (path === 'orders') return json({ items: (await many(env, ORDER + ' order by o.updated desc limit 200')).map((o) => ({ ...view(o, { id: o.buyer }), chat: undefined, buyer: o.buyerName, seller: o.sellerName })) });
  if ((m = path.match(/^orders\/(\d+)$/)) && post) {
    owner(); need(); const o = await one(env, 'select * from m_orders where id = ?', Number(m[1])); if (!o) fail(404, 'No existe.');
    if (o.buyer === me.id || o.seller === me.id) fail(403, 'Participas en esta operación.'); if (o.status !== 'agreed') fail(409, 'Solo se resuelven operaciones acordadas.');
    if (b.action === 'complete') { const r = await env.DB.batch([q(env, "update m_orders set seller_done = 1, buyer_done = 1, rev = rev + 1 where id = ? and rev = ? and status = 'agreed' returning id", o.id, o.rev), ...closing(env, o, now)]); if (!r[0].results.length) fail(409, 'Ha cambiado. Actualiza.'); }
    else if (b.action === 'cancel') { if (!(await release(env, o, 'cancelled', now))) fail(409, 'Ha cambiado. Actualiza.'); } else fail(400, 'Acción desconocida.');
    await step(env, o.id, me, 'admin', o, reason).run(); for (const u of [o.buyer, o.seller]) if (u) await tools.notify(env, u, `La administración ha ${b.action === 'complete' ? 'completado' : 'cancelado'} la operación nº ${o.id}. Motivo: ${reason}`);
    await tools.log(env, me.name, '', 'mercado: operación', `${b.action} nº ${o.id}`, o.status, reason); return json({ ok: true });
  }
  if ((m = path.match(/^prints\/(\d{1,10})$/))) { const c = (await printsOf(env, [Number(m[1])], true)).get(Number(m[1])); return c ? json(c) : fail(404, 'Esa carta no está en el catálogo.'); }
  if (path === 'prints' && post) {
    owner(); const card = int(b.card, 1, 9999999999), c = card && (await printsOf(env, [card], true)).get(card); if (!c) fail(404, 'Esa carta no está en el catálogo.');
    const old = b.id ? c.prints.find((p) => p.id === b.id) : null; if (b.id && !old) fail(404, 'Esa impresión no existe.');
    const v = { lang: clean(b.lang, 5), code: clean(b.code, 20).toUpperCase(), set: clean(b.setName, 120), rarity: clean(b.rarity, 60), art: clean(b.art, 40), finish: clean(b.finish, 40), product: clean(b.product, 120), status: b.status, trust: b.trust, source: clean(b.source, 300), sourceId: clean(b.sourceId, 80), notes: clean(b.notes, 500) };
    if (!/^[a-z]{2}$/.test(v.lang) || !v.code || !v.set || !v.rarity) fail(400, 'Faltan idioma, código, expansión o rareza.');
    if (v.source.length < 4) fail(400, 'Indica la fuente donde lo has comprobado.'); if (!STATUS.includes(v.status) || !['alta', 'media', 'baja'].includes(v.trust)) fail(400, 'Estado o confianza no válidos.');
    const twin = c.prints.find((p) => p.id !== b.id && !['fusionada', 'descartada'].includes(p.status) && p.lang === v.lang && p.code === v.code && p.rarity === v.rarity && p.setName === v.set && (p.art ?? '') === v.art && (p.finish ?? '') === v.finish); if (twin && v.status !== 'fusionada' && v.status !== 'descartada') fail(409, 'Ya existe una impresión igual.');
    const into = v.status === 'fusionada' ? c.prints.find((p) => p.id === b.merged && p.id !== b.id && !['fusionada', 'descartada'].includes(p.status)) : null; if (v.status === 'fusionada' && !into) fail(400, 'Elige con qué impresión se fusiona.');
    const id = b.id ?? `${card}-x${[...crypto.getRandomValues(new Uint8Array(6))].map((x) => (x % 36).toString(36)).join('')}`;
    await run(env, 'insert or replace into m_prints(id, card_id, lang, code, set_name, rarity, art, finish, product, status, trust, source, source_id, checked, notes, merged_into, by_user) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', id, card, v.lang, v.code, v.set, v.rarity, v.art, v.finish, v.product, v.status, v.trust, v.source, v.sourceId, now, v.notes, into?.id ?? null, me.id);
    // Lo que la gente ya tenía apuntado se corrige con la ficha. En una fusión, los anuncios pasan a la buena.
    const good = into ?? { code: v.code, setName: v.set, rarity: v.rarity, lang: v.lang, art: v.art }, info = infoOf(c, good);
    await env.DB.batch([q(env, 'update m_collection set info = ? where print_id = ?', JSON.stringify(info), id), q(env, 'update m_listings set print_id = ?, code = ?, set_name = ?, rarity = ?, lang = ?, art = ?, search = ? where print_id = ?', into?.id ?? id, good.code, good.setName, good.rarity, good.lang, good.art ?? '', fold([c.name, c.nameEn, good.code, good.setName].join(' ')), id),
      ...(into ? [q(env, 'update or ignore m_collection set print_id = ? where print_id = ?', into.id, id)] : [])]);
    await tools.log(env, me.name, '', 'mercado: catálogo', `${c.name} ${v.code} (${v.rarity}): ${v.status}`, old ? `${old.code} (${old.rarity}): ${old.status}` : 'nueva', v.source.slice(0, 300)); return json({ id });
  }
  fail(404, 'No existe.');
}

/** Lo que hay que borrar del Mercado cuando alguien elimina su cuenta. Las ventas cerradas quedan sin nombre. */
export const forget = (id, now = Date.now()) => [
  ["update m_listings set qty = qty + (select coalesce(sum(o.qty), 0) from m_orders o where o.listing_id = m_listings.id and o.buyer = ? and o.status = 'agreed'), held = held - (select coalesce(sum(o.qty), 0) from m_orders o where o.listing_id = m_listings.id and o.buyer = ? and o.status = 'agreed') where id in (select listing_id from m_orders where buyer = ? and status = 'agreed')", id, id, id],
  ["update m_orders set status = 'cancelled', rev = rev + 1, updated = ? where status in ('pending', 'agreed') and (buyer = ? or seller = ?)", now, id, id],
  ["update m_steps set text = '', actor = '' where actor = ?", id], ["update m_orders set buyer = '' where buyer = ?", id], ["update m_orders set seller = '' where seller = ?", id], ["update m_reports set reporter = '' where reporter = ?", id],
  ['delete from m_listings where user_id = ?', id], ['delete from m_collection where user_id = ?', id], ['delete from m_bans where user_id = ?', id], ['delete from settings where k = ?', 'mercado:' + id]];

export async function market(request, env, me, tools, staff = false) {
  try { const url = new URL(request.url); return await (staff ? admin : route)(request, env, me, url, tools); }
  catch (e) { if (e.status) return json({ error: e.message }, e.status); throw e; }
}
const mail = async (env, id) => (await one(env, 'select name from users where id = ?', id))?.name ?? '';
