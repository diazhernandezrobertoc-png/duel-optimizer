// Comunidad de DUEL OPTIMIZER. Todos los permisos se deciden aquí; el cliente solo muestra.
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (status, error) => { throw Object.assign(new Error(error), { status }); };
const q = (env, sql, ...a) => env.DB.prepare(sql).bind(...a);
const one = (env, sql, ...a) => q(env, sql, ...a).first();
const run = (env, sql, ...a) => q(env, sql, ...a).run();
const many = async (env, sql, ...a) => (await q(env, sql, ...a).all()).results;
const insert = async (env, sql, ...a) => (await one(env, sql + ' returning id', ...a)).id;
// El plan gratuito admite 50 consultas por petición: lo repetitivo va en un lote (cuenta como una).
const batch = (env, list) => (list.length ? env.DB.batch(list) : []);
const IN = 'in (select value from json_each(?))';
const J = JSON.stringify;
const clean = (s, n) => String(s ?? '').trim().slice(0, n);
const parse = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const code = () => [...crypto.getRandomValues(new Uint8Array(10))].map((x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');

export const P = { VIEW: 1, SEND: 2, REACT: 4, ATTACH: 8, MENTION: 16, MESSAGES: 32, TIMEOUT: 64, KICK: 128, BAN: 256, CHANNELS: 512, ROLES: 1024, SERVER: 2048, INVITE: 4096, AUDIT: 8192, REPORTS: 16384 };
const ALL = 32767, VIS = ['public', 'request', 'private', 'invite'];
const BASIC = P.VIEW | P.SEND | P.REACT | P.ATTACH;
const ROLES = [['Administrador', '#e8c15a', 30, ALL & ~P.SERVER, 'admin'], ['Moderador', '#4ade80', 20, BASIC | P.MENTION | P.MESSAGES | P.TIMEOUT | P.KICK | P.AUDIT | P.REPORTS, 'mod'],
  ['Miembro', '#a8a2b3', 10, BASIC, 'member'], ['Invitado', '#7c7a85', 0, 0, 'guest']];
const TEMPLATE = [['General', [['bienvenida', 'text', 1], ['anuncios', 'announcement', 1], ['general', 'text', 0], ['presentaciones', 'text', 0], ['dudas', 'text', 0]]],
  ['Yu-Gi-Oh! TCG', [['construcción-de-mazos'], ['estrategias-y-combos'], ['novedades'], ['torneos'], ['compra-y-venta']]], ['Comunidad', [['off-topic'], ['sugerencias'], ['ayuda']]]];

const audit = (env, server, actor, action, detail = '') => run(env, 'insert into c_audit(server_id, ts, actor, action, detail) values(?,?,?,?,?)', server, Date.now(), actor, action, String(detail).slice(0, 300));

/** Situación de una persona en una comunidad. Sin pertenecer a ella no hay permisos. */
async function ctxOf(env, sid, me) {
  const server = await one(env, 'select * from c_servers where id = ?', sid);
  if (!server) fail(404, 'No existe.');
  const member = await one(env, 'select * from c_members where server_id = ? and user_id = ?', sid, me.id);
  const owner = server.owner_id === me.id || me.role === 'owner';
  if (!member && !owner) fail(403, 'No perteneces a esta comunidad.');
  const roles = await many(env, 'select r.* from c_member_roles m join c_roles r on r.id = m.role_id where m.server_id = ? and m.user_id = ?', sid, me.id);
  return { server, member, owner, roles, ...rights(server, me.id, owner, roles) };
}
function rights(server, uid, owner, roles) {
  const top = owner || server.owner_id === uid;
  return { owner: top, perms: top ? ALL : roles.reduce((a, r) => a | r.perms, 0), rank: top ? 1e9 : Math.max(-1, ...roles.map((r) => r.pos)) };
}
/** Permisos efectivos en un canal: los ajustes del canal mandan sobre el rol; permitir gana a denegar. */
export function channelPerms(ctx, ch, overrides, now = Date.now()) {
  let p = ctx.perms;
  if (!ctx.owner) {
    const mine = overrides.filter((o) => o.channel_id === ch.id && ctx.roles.some((r) => r.id === o.role_id));
    const allow = mine.reduce((a, o) => a | o.allow, 0), deny = mine.reduce((a, o) => a | o.deny, 0);
    p = (p & ~deny) | allow;
    if (!(p & P.VIEW)) return 0;
    if (ch.type === 'announcement' && !(p & P.MESSAGES)) p &= ~P.SEND;
    if ((ctx.member?.muted_until ?? 0) > now) p &= ~(P.SEND | P.REACT | P.ATTACH);
  }
  if (ch.archived) p &= ~(P.SEND | P.REACT | P.ATTACH);
  return p;
}
const overridesOf = (env, sid) => many(env, 'select o.* from c_overrides o join c_channels c on c.id = o.channel_id where c.server_id = ?', sid);

/** Miembros de una comunidad con sus roles. */
async function roster(env, sid) {
  const server = await one(env, 'select * from c_servers where id = ?', sid);
  const members = await many(env, 'select m.user_id, m.muted_until, p.username, p.avatar, p.bio, p.presence, u.role as app_role from c_members m join users u on u.id = m.user_id left join c_profiles p on p.user_id = m.user_id where m.server_id = ?', sid);
  const marks = await many(env, "select b.user_id, b.kind from badges b join c_members m on m.user_id = b.user_id where m.server_id = ? and b.status = 'verified'", sid);
  const links = await many(env, 'select m.user_id, r.* from c_member_roles m join c_roles r on r.id = m.role_id where m.server_id = ?', sid);
  return { server, members: members.map((m) => { const roles = links.filter((l) => l.user_id === m.user_id).sort((a, b) => b.pos - a.pos); return { ...m, member: m, marks: marks.filter((x) => x.user_id === m.user_id).map((x) => x.kind), roles, ...rights(server, m.user_id, m.app_role === 'owner', roles) }; }) };
}
async function viewers(env, channel) {
  const { members } = await roster(env, channel.server_id), ov = await overridesOf(env, channel.server_id);
  return members.filter((m) => channelPerms(m, channel, ov) & P.VIEW);
}

/** Resuelve "c12" (canal) o "d3" (privado) y comprueba el acceso. */
async function room(env, key, me) {
  const id = Number(key.slice(1));
  if (key[0] === 'd') {
    const dm = await one(env, 'select * from c_dms where id = ?', id);
    if (!dm || (dm.a !== me.id && dm.b !== me.id)) fail(403, 'Sin acceso.');
    const other = dm.a === me.id ? dm.b : dm.a;
    const blocked = await one(env, 'select 1 as x from c_blocks where (user_id = ? and blocked = ?) or (user_id = ? and blocked = ?)', me.id, other, other, me.id);
    return { key, dm, other, perms: blocked ? P.VIEW : BASIC, users: [me.id, other] };
  }
  const ch = await one(env, 'select * from c_channels where id = ?', id);
  if (!ch) fail(404, 'No existe.');
  const ctx = await ctxOf(env, ch.server_id, me), perms = channelPerms(ctx, ch, await overridesOf(env, ch.server_id));
  if (!(perms & P.VIEW)) fail(403, 'No puedes ver este canal.');
  return { key, ch, ctx, perms, users: (await viewers(env, ch)).map((m) => m.user_id) };
}

const hub = (env) => env.HUB?.get(env.HUB.idFromName('main'));
export async function signal(env, users, msg) {
  const h = hub(env);
  if (h && users.length) await h.fetch('https://hub/send', { method: 'POST', body: JSON.stringify({ users, msg }) }).catch(() => {});
}
async function online(env) {
  const h = hub(env);
  if (!h) return new Set();
  return new Set(await h.fetch('https://hub/online').then((r) => r.json()).catch(() => []));
}

/** Crea avisos para varias personas respetando sus preferencias, silencios y bloqueos. */
async function notifyAll(env, items, from, place) {
  if (!items.length) return;
  const ids = J(items.map((i) => i.uid));
  const profiles = await many(env, `select user_id, notify from c_profiles where user_id ${IN}`, ids);
  const blockers = new Set((await many(env, `select user_id from c_blocks where blocked = ? and user_id ${IN}`, from, ids)).map((b) => b.user_id));
  const prefs = await many(env, `select * from c_prefs where scope in (?, ?) and user_id ${IN}`, place.channel ?? '', 's' + place.server, ids);
  const rows = items.filter((i) => {
    if (blockers.has(i.uid) || parse(profiles.find((p) => p.user_id === i.uid)?.notify, {})[i.kind] === false) return false;
    const mine = prefs.filter((p) => p.user_id === i.uid), pref = mine.find((p) => p.scope === place.channel) ?? mine[0];
    return !(mine.some((p) => p.muted) || pref?.level === 'none');
  }).map((i) => ({ u: i.uid, k: i.kind, t: i.text.slice(0, 200) }));
  if (rows.length) await run(env, "insert into c_notifs(user_id, ts, kind, server_id, channel, message_id, text, seen) select json_extract(value,'$.u'), ?, json_extract(value,'$.k'), ?, ?, ?, json_extract(value,'$.t'), 0 from json_each(?)",
    Date.now(), place.server ?? null, place.channel ?? null, place.message ?? null, J(rows));
}

/** Quién puede aceptar a gente: los mismos que pueden crear invitaciones. */
const admitters = async (env, sid) => (await roster(env, sid)).members.filter((m) => m.perms & P.INVITE).map((m) => m.user_id);
async function addMember(env, sid, uid, kind = 'member') {
  const s = await one(env, 'select * from c_servers where id = ?', sid);
  if (await one(env, 'select 1 as x from c_bans where server_id = ? and user_id = ?', sid, uid)) fail(403, 'Estás vetado en esta comunidad.');
  if (await one(env, 'select 1 as x from c_members where server_id = ? and user_id = ?', sid, uid)) return false;
  if ((await one(env, 'select count(*) as n from c_members where server_id = ?', sid)).n >= s.max_members) fail(409, 'La comunidad está llena.');
  await batch(env, [q(env, 'insert into c_members(server_id, user_id, joined, muted_until) values(?,?,?,0)', sid, uid, Date.now()), q(env, 'delete from c_requests where server_id = ? and user_id = ?', sid, uid)]);
  const role = await one(env, 'select id from c_roles where server_id = ? and kind = ?', sid, kind);
  await run(env, 'insert into c_member_roles(server_id, user_id, role_id) values(?,?,?)', sid, uid, role.id);
  await signal(env, (await roster(env, sid)).members.map((m) => m.user_id), { t: 'server', server: sid });
  return true;
}
async function removeMember(env, sid, uid) {
  await run(env, 'delete from c_members where server_id = ? and user_id = ?', sid, uid);
  await run(env, 'delete from c_member_roles where server_id = ? and user_id = ?', sid, uid);
  await signal(env, [uid, ...(await roster(env, sid)).members.map((m) => m.user_id)], { t: 'server', server: sid });
}

async function state(env, me) {
  const profile = await one(env, 'select * from c_profiles where user_id = ?', me.id);
  if (!profile) return json({ me: me.id, profile: null, canCreate: me.role === 'owner', servers: [], dms: [], blocked: [], unread: 0 });
  const mine = await many(env, me.role === 'owner' ? 'select s.* from c_servers s where ? is not null order by s.id' : 'select s.* from c_servers s join c_members m on m.server_id = s.id and m.user_id = ? order by s.id', me.id);
  const sids = J(mine.map((s) => s.id));
  const members = await many(env, `select * from c_members where user_id = ? and server_id ${IN}`, me.id, sids);
  const myRoles = await many(env, `select r.* from c_member_roles m join c_roles r on r.id = m.role_id where m.user_id = ? and m.server_id ${IN}`, me.id, sids);
  const allRoles = await many(env, `select id, server_id, name, color, pos, perms, kind from c_roles where server_id ${IN} order by pos desc, id`, sids);
  const cats = await many(env, `select id, server_id, name, pos from c_categories where server_id ${IN} order by pos, id`, sids);
  const chans = await many(env, `select * from c_channels where server_id ${IN} order by pos, id`, sids);
  const ov = await many(env, `select o.* from c_overrides o join c_channels c on c.id = o.channel_id where c.server_id ${IN}`, sids);
  const prefs = await many(env, 'select scope, muted, level from c_prefs where user_id = ?', me.id);
  const built = mine.map((s) => {
    const member = members.find((m) => m.server_id === s.id), owner = s.owner_id === me.id || me.role === 'owner', roles = myRoles.filter((r) => r.server_id === s.id);
    const ctx = { server: s, member, owner, roles, ...rights(s, me.id, owner, roles) };
    return { s, ctx, channels: chans.filter((c) => c.server_id === s.id).map((c) => ({ c, perms: channelPerms(ctx, c, ov) })).filter((x) => x.perms & P.VIEW) };
  });
  const dmRows = await many(env, 'select id from c_dms where a = ? or b = ?', me.id, me.id);
  const keys = [...built.flatMap((x) => x.channels.map((y) => 'c' + y.c.id)), ...dmRows.map((d) => 'd' + d.id)];
  const unread = new Set((await many(env, 'select k.value as channel from json_each(?) k where exists(select 1 from c_messages m where m.channel = k.value and m.id > coalesce((select last_id from c_reads r where r.user_id = ? and r.channel = k.value), 0) and m.deleted = 0 and m.author <> ?)', J(keys), me.id, me.id)).map((x) => x.channel));
  const asked = await many(env, `select server_id, count(*) as n from c_requests where status = 'pending' and server_id ${IN} group by server_id`, J(built.filter((x) => x.ctx.perms & P.INVITE).map((x) => x.s.id)));
  const strip = ({ server_id, ...x }) => x;
  const servers = built.map(({ s, ctx, channels }) => ({ id: s.id, name: s.name, description: s.description, visibility: s.visibility, icon: s.icon, banner: s.banner, maxMembers: s.max_members, uploads: !!s.uploads, perms: ctx.perms, rank: ctx.rank, owner: ctx.owner, mutedUntil: ctx.member?.muted_until ?? 0, requests: asked.find((a) => a.server_id === s.id)?.n ?? 0,
    categories: cats.filter((c) => c.server_id === s.id).map(strip), roles: allRoles.filter((r) => r.server_id === s.id).map(strip),
    channels: channels.map(({ c, perms }) => ({ id: 'c' + c.id, category: c.category_id, name: c.name, topic: c.topic, type: c.type, pos: c.pos, archived: !!c.archived, slowmode: c.slowmode, perms, unread: unread.has('c' + c.id),
      overrides: ctx.perms & P.CHANNELS ? ov.filter((o) => o.channel_id === c.id) : [] })) }));
  const dms = await many(env, 'select d.id, p.user_id, p.username, p.avatar from c_dms d join c_profiles p on p.user_id = case when d.a = ? then d.b else d.a end where d.a = ? or d.b = ?', me.id, me.id, me.id);
  return json({
    me: me.id, canCreate: me.role === 'owner',
    profile: { username: profile.username, bio: profile.bio, avatar: profile.avatar, dms: profile.dms, presence: !!profile.presence, notify: parse(profile.notify, {}) },
    servers, prefs, dms: dms.map((d) => ({ id: 'd' + d.id, user: d.user_id, username: d.username, avatar: d.avatar, unread: unread.has('d' + d.id) })),
    blocked: (await many(env, 'select blocked from c_blocks where user_id = ?', me.id)).map((b) => b.blocked),
    unread: (await one(env, 'select count(*) as n from c_notifs where user_id = ? and seen = 0', me.id)).n,
  });
}

async function listMessages(env, me, r, url) {
  const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
  const pinned = url.searchParams.get('pinned') ? ' and m.pinned = 1' : '';
  const rows = await many(env, `select m.*, p.username, p.avatar, f.name as fname, f.type as ftype, f.size as fsize, x.text as rtext, x.deleted as rdeleted, xp.username as ruser
    from c_messages m left join c_profiles p on p.user_id = m.author left join c_files f on f.id = m.file_id left join c_messages x on x.id = m.reply_to left join c_profiles xp on xp.user_id = x.author
    where m.channel = ? and m.deleted = 0 and m.id < ?${pinned} order by m.id desc limit 50`, r.key, before);
  const min = rows.length ? rows[rows.length - 1].id : 0, max = rows.length ? rows[0].id : 0;
  const reactions = await many(env, 'select a.message_id, a.emoji, count(*) as n, max(a.user_id = ?) as mine from c_reactions a join c_messages m on m.id = a.message_id where m.channel = ? and m.id between ? and ? group by a.message_id, a.emoji', me.id, r.key, min, max);
  return json({ perms: r.perms, messages: rows.reverse().map((m) => ({ id: m.id, author: m.author, username: m.username, avatar: m.avatar, text: m.text, ts: m.ts, edited: m.edited, pinned: !!m.pinned,
    reply: m.reply_to ? { id: m.reply_to, username: m.ruser, text: m.rdeleted ? '(mensaje borrado)' : String(m.rtext ?? '').slice(0, 120) } : null,
    file: m.file_id ? { id: m.file_id, name: m.fname, type: m.ftype, size: m.fsize } : null, share: parse(m.share, null),
    reactions: reactions.filter((x) => x.message_id === m.id).map((x) => ({ emoji: x.emoji, n: x.n, mine: !!x.mine })) })) });
}

function checkShare(s) {
  if (!s) return null;
  const ids = (a, n) => (Array.isArray(a) ? a.filter(Number.isInteger).slice(0, n) : []);
  if (s.kind === 'deck') return JSON.stringify({ kind: 'deck', name: clean(s.name, 80), main: ids(s.main, 60), extra: ids(s.extra, 15), side: ids(s.side, 15) });
  if (s.kind === 'combo') return JSON.stringify({ kind: 'combo', name: clean(s.name, 80), steps: (Array.isArray(s.steps) ? s.steps : []).slice(0, 40).map((x) => clean(x, 200)) });
  fail(400, 'Contenido no válido.');
}

async function send(env, me, r, body) {
  if (!(r.perms & P.SEND)) fail(403, 'No puedes escribir aquí.');
  const text = clean(body.text, 2000), share = checkShare(body.share), now = Date.now();
  if (!text && !share && !body.file) fail(400, 'El mensaje está vacío.');
  if ((await one(env, 'select count(*) as n from c_messages where author = ? and ts > ?', me.id, now - 60000)).n >= 15) fail(429, 'Vas demasiado rápido. Espera un momento.');
  if (text && await one(env, 'select 1 as x from c_messages where author = ? and channel = ? and text = ? and ts > ?', me.id, r.key, text, now - 10000)) fail(429, 'Ya has enviado ese mensaje.');
  const staff = r.ctx && r.perms & P.MESSAGES;
  if (r.ch?.slowmode && !staff && await one(env, 'select 1 as x from c_messages where author = ? and channel = ? and ts > ?', me.id, r.key, now - r.ch.slowmode * 1000)) fail(429, `Modo lento: un mensaje cada ${r.ch.slowmode} s.`);
  let file = null;
  if (body.file) {
    if (!(r.perms & P.ATTACH) || (r.ctx && !r.ctx.server.uploads)) fail(403, 'Aquí no se pueden adjuntar archivos.');
    file = await one(env, "select id from c_files where id = ? and owner = ? and place = ''", Number(body.file), me.id);
    if (!file) fail(400, 'Archivo no válido.');
    await run(env, 'update c_files set place = ? where id = ?', r.key, file.id);
  }
  const reply = body.reply ? await one(env, 'select id, author from c_messages where id = ? and channel = ? and deleted = 0', Number(body.reply), r.key) : null;
  const id = await insert(env, 'insert into c_messages(channel, author, text, reply_to, ts, edited, deleted, pinned, file_id, share) values(?,?,?,?,?,0,0,0,?,?)', r.key, me.id, text, reply?.id ?? null, now, file?.id ?? null, share);
  await run(env, 'insert into c_reads(user_id, channel, last_id) values(?,?,?) on conflict(user_id, channel) do update set last_id = excluded.last_id', me.id, r.key, id);

  // Avisos: menciones, respuestas, privados y canales seguidos.
  const author = (await one(env, 'select username from c_profiles where user_id = ?', me.id)).username;
  const place = { server: r.ch?.server_id, channel: r.key, message: id }, done = new Set([me.id]), out = [];
  const tell = (uid, kind, what) => { if (!done.has(uid)) { done.add(uid); out.push({ uid, kind, text: `${author} ${what}: ${text || '(adjunto)'}` }); } };
  if (r.dm) tell(r.other, 'dm', 'te ha escrito');
  else {
    const members = await viewers(env, r.ch), lower = text.toLowerCase();
    const mentioned = (name) => new RegExp('(^|\\s)@' + name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}_])', 'u').test(lower);
    if (reply) tell(reply.author, 'mention', 'te ha respondido');
    for (const m of members) if (m.username && mentioned(m.username)) tell(m.user_id, 'mention', 'te ha mencionado');
    if (r.perms & P.MENTION) {
      const roles = await many(env, 'select name from c_roles where server_id = ?', r.ch.server_id);
      const hit = roles.filter((x) => mentioned(x.name)).map((x) => x.name);
      for (const m of members) if (mentioned('todos') || m.roles.some((x) => hit.includes(x.name))) tell(m.user_id, 'role', 'ha mencionado tu rol');
    }
    if (r.ch.type === 'announcement') for (const m of members) tell(m.user_id, 'announce', `en #${r.ch.name}`);
    for (const x of await many(env, "select user_id from c_prefs where scope = ? and level = 'all'", r.key)) if (members.some((m) => m.user_id === x.user_id)) tell(x.user_id, 'channel', `en #${r.ch.name}`);
  }
  await notifyAll(env, out, me.id, place);
  await signal(env, r.users, { t: 'message', channel: r.key, from: me.id });
  return json({ id });
}

async function messageAction(env, me, id, body) {
  const m = await one(env, 'select * from c_messages where id = ? and deleted = 0', id);
  if (!m) fail(404, 'No existe.');
  const r = await room(env, m.channel, me), mine = m.author === me.id, staff = !!(r.ctx && r.perms & P.MESSAGES);
  const a = body.action;
  if (a === 'edit') {
    if (!mine || !(r.perms & P.SEND)) fail(403, 'Solo puedes editar tus mensajes.');
    const text = clean(body.text, 2000);
    if (!text) fail(400, 'El mensaje está vacío.');
    await run(env, 'update c_messages set text = ?, edited = ? where id = ?', text, Date.now(), id);
  } else if (a === 'delete') {
    if (!mine && !staff) fail(403, 'No puedes borrar este mensaje.');
    if (!mine) {
      const target = (await roster(env, r.ch.server_id)).members.find((x) => x.user_id === m.author);
      if (target && target.rank >= r.ctx.rank) fail(403, 'No puedes borrar mensajes de un rango igual o superior.');
      await audit(env, r.ch.server_id, me.id, 'borrar mensaje', m.text);
    }
    await run(env, 'update c_messages set deleted = 1, pinned = 0 where id = ?', id);
  } else if (a === 'pin') {
    if (!r.dm && !staff) fail(403, 'No puedes fijar mensajes.');
    await run(env, 'update c_messages set pinned = ? where id = ?', body.on ? 1 : 0, id);
    if (r.ch) await audit(env, r.ch.server_id, me.id, body.on ? 'fijar mensaje' : 'desfijar mensaje', m.text);
  } else if (a === 'react') {
    if (!(r.perms & P.REACT)) fail(403, 'No puedes reaccionar aquí.');
    const emoji = String(body.emoji ?? '');
    if (!emoji || emoji.length > 8 || !/\p{Extended_Pictographic}/u.test(emoji)) fail(400, 'Reacción no válida.');
    if (await one(env, 'select 1 as x from c_reactions where message_id = ? and user_id = ? and emoji = ?', id, me.id, emoji)) await run(env, 'delete from c_reactions where message_id = ? and user_id = ? and emoji = ?', id, me.id, emoji);
    else if ((await one(env, 'select count(distinct emoji) as n from c_reactions where message_id = ?', id)).n < 20) await run(env, 'insert into c_reactions(message_id, user_id, emoji) values(?,?,?)', id, me.id, emoji);
  } else if (a === 'report') {
    if (!r.ch) fail(400, 'En privados, bloquea a la persona.');
    if (await one(env, "select 1 as x from c_reports where message_id = ? and reporter = ? and status = 'open'", id, me.id)) return json({ ok: true });
    await run(env, "insert into c_reports(server_id, message_id, channel, author, text, reporter, reason, ts, status) values(?,?,?,?,?,?,?,?,'open')", r.ch.server_id, id, m.channel, m.author, m.text.slice(0, 300), me.id, clean(body.reason, 300), Date.now());
    return json({ ok: true });
  } else fail(400, 'Acción desconocida.');
  await signal(env, r.users, { t: 'message', channel: m.channel });
  return json({ ok: true });
}

async function serverAction(env, me, sid, what, method, body) {
  const ctx = await ctxOf(env, sid, me);
  const need = (p) => { if (!(ctx.perms & p)) fail(403, 'No tienes permiso.'); };
  const changed = async () => signal(env, (await roster(env, sid)).members.map((m) => m.user_id), { t: 'server', server: sid });

  if (what === 'members' && method === 'GET') {
    const on = await online(env), { members } = await roster(env, sid), staff = ctx.perms & (P.TIMEOUT | P.KICK | P.BAN | P.ROLES);
    return json({ members: members.map((m) => ({ id: m.user_id, username: m.username, avatar: m.avatar, bio: m.bio, owner: m.owner, rank: m.rank, roles: m.roles.map((r) => r.id), marks: m.marks, online: !!m.presence && on.has(m.user_id), mutedUntil: staff ? m.muted_until : 0 })),
      bans: ctx.perms & P.BAN ? await many(env, 'select b.user_id as id, p.username, b.reason from c_bans b left join c_profiles p on p.user_id = b.user_id where b.server_id = ?', sid) : [] });
  }
  if (what === 'leave') {
    if (ctx.server.owner_id === me.id) fail(403, 'Eres el propietario de la comunidad.');
    await removeMember(env, sid, me.id);
    return json({ ok: true });
  }
  if (what === 'audit') { need(P.AUDIT); return json({ entries: await many(env, 'select a.ts, p.username as actor, a.action, a.detail from c_audit a left join c_profiles p on p.user_id = a.actor where a.server_id = ? order by a.id desc limit 100', sid) }); }
  if (what === 'reports') {
    need(P.REPORTS);
    if (method === 'POST') { await run(env, 'update c_reports set status = ? where id = ? and server_id = ?', body.status === 'dismissed' ? 'dismissed' : 'resolved', Number(body.id), sid); await audit(env, sid, me.id, 'denuncia ' + (body.status === 'dismissed' ? 'descartada' : 'resuelta'), body.id); return json({ ok: true }); }
    return json({ reports: await many(env, "select r.id, r.message_id, r.channel, r.text, r.reason, r.ts, a.username as author, b.username as reporter from c_reports r left join c_profiles a on a.user_id = r.author left join c_profiles b on b.user_id = r.reporter where r.server_id = ? and r.status = 'open' order by r.id desc limit 50", sid) });
  }
  if (what === 'invites') {
    need(P.INVITE);
    if (method === 'POST') {
      if (body.revoke) { await run(env, 'update c_invites set revoked = 1 where code = ? and server_id = ?', String(body.revoke), sid); await audit(env, sid, me.id, 'revocar invitación', body.revoke); }
      else {
        if (ctx.server.visibility === 'private') fail(409, 'Una comunidad privada no usa invitaciones: añade a la persona por su nombre.');
        const c = code(), days = Math.min(30, Math.max(1, Number(body.days) || 7)), uses = Math.min(1000, Math.max(0, Number(body.uses) || 0));
        await run(env, 'insert into c_invites(code, server_id, created_by, expires, max_uses, uses, revoked, guest) values(?,?,?,?,?,0,0,?)', c, sid, me.id, Date.now() + days * 864e5, uses, body.guest ? 1 : 0);
        await audit(env, sid, me.id, 'crear invitación', `${days} días`);
      }
    }
    return json({ invites: await many(env, 'select code, expires, max_uses, uses, guest from c_invites where server_id = ? and revoked = 0 and expires > ? order by expires desc', sid, Date.now()) });
  }
  if (what === 'requests') {
    need(P.INVITE);
    if (method === 'POST') {
      const uid = String(body.user), r = await one(env, "select 1 as x from c_requests where server_id = ? and user_id = ? and status = 'pending'", sid, uid);
      if (!r) fail(409, 'Esa solicitud ya no está pendiente.');
      if (body.accept) await addMember(env, sid, uid);
      else { await run(env, "update c_requests set status = 'rejected', ts = ? where server_id = ? and user_id = ?", Date.now(), sid, uid); await changed(); }
      await notifyAll(env, [{ uid, kind: 'invite', text: body.accept ? `Te han aceptado en ${ctx.server.name}. Ya puedes entrar.` : `Tu solicitud para ${ctx.server.name} no se ha aceptado.` }], me.id, { server: body.accept ? sid : null });
      await signal(env, [uid], { t: 'server', server: sid });
      await audit(env, sid, me.id, body.accept ? 'aceptar solicitud' : 'rechazar solicitud', (await one(env, 'select username from c_profiles where user_id = ?', uid))?.username);
    }
    return json({ requests: await many(env, "select r.user_id as id, r.text, r.ts, p.username, p.avatar, p.bio from c_requests r join c_profiles p on p.user_id = r.user_id where r.server_id = ? and r.status = 'pending' order by r.ts limit 100", sid) });
  }
  if (method !== 'POST') fail(405, 'No permitido.');

  if (what === '') {
    need(P.SERVER);
    const s = ctx.server, vis = VIS.includes(body.visibility) ? body.visibility : s.visibility;
    for (const f of [body.icon, body.banner]) if (f) await run(env, "update c_files set place = 'public' where id = ? and owner = ? and place = '' and type like 'image/%'", Number(f), me.id);
    await run(env, 'update c_servers set name = ?, description = ?, visibility = ?, icon = ?, banner = ?, max_members = ?, uploads = ? where id = ?', clean(body.name, 60) || s.name, body.description === undefined ? s.description : clean(body.description, 300), vis,
      body.icon ?? s.icon, body.banner ?? s.banner, Math.min(1000, Math.max(2, Number(body.maxMembers) || s.max_members)), body.uploads === undefined ? s.uploads : body.uploads ? 1 : 0, sid);
    await audit(env, sid, me.id, 'editar comunidad');
  } else if (what === 'delete') {
    if (!ctx.owner) fail(403, 'Solo el propietario puede eliminar la comunidad.');
    const users = (await roster(env, sid)).members.map((m) => m.user_id);
    const chans = "(select 'c' || id from c_channels where server_id = ?)";
    await batch(env, [`delete from c_reactions where message_id in (select id from c_messages where channel in ${chans})`, `delete from c_files where place in ${chans}`, `delete from c_messages where channel in ${chans}`, `delete from c_reads where channel in ${chans}`,
      'delete from c_overrides where channel_id in (select id from c_channels where server_id = ?)',
      ...['c_channels', 'c_categories', 'c_roles', 'c_members', 'c_member_roles', 'c_bans', 'c_invites', 'c_requests', 'c_reports', 'c_audit', 'c_notifs'].map((t) => `delete from ${t} where server_id = ?`), 'delete from c_servers where id = ?'].map((sql) => q(env, sql, sid)));
    await signal(env, users, { t: 'server', server: sid });
    return json({ ok: true });
  } else if (what === 'categories') {
    need(P.CHANNELS);
    if (body.remove) {
      await run(env, 'update c_channels set category_id = null where category_id = ? and server_id = ?', Number(body.id), sid);
      await run(env, 'delete from c_categories where id = ? and server_id = ?', Number(body.id), sid);
    } else if (body.id) await run(env, 'update c_categories set name = ?, pos = ? where id = ? and server_id = ?', clean(body.name, 40), Number(body.pos) || 0, Number(body.id), sid);
    else if (clean(body.name, 40)) await run(env, 'insert into c_categories(server_id, name, pos) values(?,?,?)', sid, clean(body.name, 40), Number(body.pos) || 100);
    await audit(env, sid, me.id, 'categorías', body.name ?? '');
  } else if (what === 'channels') {
    need(P.CHANNELS);
    let id = Number(body.id) || 0;
    const old = id ? await one(env, 'select * from c_channels where id = ? and server_id = ?', id, sid) : null;
    if (id && !old) fail(404, 'No existe.');
    // No se puede tocar un canal que no se ve.
    if (old && !(channelPerms(ctx, old, await overridesOf(env, sid)) & P.VIEW)) fail(403, 'No puedes ver este canal.');
    if (body.remove) {
      if (!old) fail(404, 'No existe.');
      await batch(env, [...['delete from c_reactions where message_id in (select id from c_messages where channel = ?)', 'delete from c_files where place = ?', 'delete from c_messages where channel = ?'].map((sql) => q(env, sql, 'c' + id)),
        q(env, 'delete from c_overrides where channel_id = ?', id), q(env, 'delete from c_channels where id = ?', id)]);
    } else {
      const name = clean(body.name ?? old?.name, 40).toLowerCase().replace(/\s+/g, '-');
      if (!name) fail(400, 'Falta el nombre.');
      let cat = body.category === undefined ? old?.category_id ?? null : Number(body.category) || null;
      if (cat && !(await one(env, 'select 1 as x from c_categories where id = ? and server_id = ?', cat, sid))) cat = null;
      const v = [name, clean(body.topic ?? old?.topic, 200), cat, ['text', 'announcement'].includes(body.type) ? body.type : old?.type ?? 'text', Number(body.pos ?? old?.pos ?? 100), (body.archived ?? old?.archived) ? 1 : 0, Math.min(3600, Math.max(0, Number(body.slowmode ?? old?.slowmode) || 0))];
      if (old) await run(env, 'update c_channels set name = ?, topic = ?, category_id = ?, type = ?, pos = ?, archived = ?, slowmode = ? where id = ?', ...v, id);
      else id = await insert(env, 'insert into c_channels(name, topic, category_id, type, pos, archived, slowmode, server_id) values(?,?,?,?,?,?,?,?)', ...v, sid);
      if (Array.isArray(body.overrides)) {
        const roles = await many(env, 'select * from c_roles where server_id = ?', sid), list = [];
        for (const o of body.overrides.slice(0, 40)) {
          const role = roles.find((x) => x.id === Number(o.role));
          if (!role || (!ctx.owner && role.pos >= ctx.rank)) continue;
          const bit = (x, b) => [x === 1 ? b : 0, x === -1 ? b : 0];
          const [va, vd] = bit(o.view, P.VIEW), [sa, sd] = bit(o.send, P.SEND);
          list.push(q(env, 'delete from c_overrides where channel_id = ? and role_id = ?', id, role.id));
          if (va | vd | sa | sd) list.push(q(env, 'insert into c_overrides(channel_id, role_id, allow, deny) values(?,?,?,?)', id, role.id, va | sa, vd | sd));
        }
        await batch(env, list);
      }
    }
    await audit(env, sid, me.id, body.remove ? 'eliminar canal' : old ? 'editar canal' : 'crear canal', body.name ?? old?.name);
  } else if (what === 'roles') {
    need(P.ROLES);
    const old = body.id ? await one(env, 'select * from c_roles where id = ? and server_id = ?', Number(body.id), sid) : null;
    if (body.id && !old) fail(404, 'No existe.');
    if (old && !ctx.owner && old.pos >= ctx.rank) fail(403, 'No puedes modificar un rol igual o superior al tuyo.');
    if (body.remove) {
      if (old.kind) fail(403, 'Los roles iniciales no se pueden eliminar.');
      await batch(env, ['delete from c_member_roles where role_id = ?', 'delete from c_overrides where role_id = ?', 'delete from c_roles where id = ?'].map((sql) => q(env, sql, old.id)));
    } else {
      const perms = Number(body.perms ?? old?.perms ?? BASIC) & ALL;
      // Nadie concede permisos que no tiene.
      if (!ctx.owner && perms & ~(ctx.perms | (old?.perms ?? 0))) fail(403, 'No puedes conceder permisos que no tienes.');
      let pos = Math.max(0, Number(body.pos ?? old?.pos ?? 11));
      if (!ctx.owner) pos = Math.min(pos, ctx.rank - 1);
      const name = clean(body.name ?? old?.name, 30), color = /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : old?.color ?? '#a8a2b3';
      if (!name) fail(400, 'Falta el nombre.');
      if (old) await run(env, 'update c_roles set name = ?, color = ?, perms = ?, pos = ? where id = ?', name, color, perms, pos, old.id);
      else await run(env, 'insert into c_roles(server_id, name, color, pos, perms) values(?,?,?,?,?)', sid, name, color, pos, perms);
    }
    await audit(env, sid, me.id, 'roles', body.name ?? old?.name);
  } else if (what === 'members') {
    const a = body.action;
    if (a === 'add') {
      need(P.SERVER);
      const p = await one(env, 'select user_id from c_profiles where lower(username) = lower(?)', clean(body.username, 30));
      if (!p) fail(404, 'No hay nadie con ese nombre de usuario.');
      if (await addMember(env, sid, p.user_id)) await notifyAll(env, [{ uid: p.user_id, kind: 'invite', text: `Te han añadido a ${ctx.server.name}.` }], me.id, { server: sid });
      await audit(env, sid, me.id, 'añadir miembro', body.username);
      return json({ ok: true });
    }
    if (a === 'unban') { need(P.BAN); await run(env, 'delete from c_bans where server_id = ? and user_id = ?', sid, String(body.user)); await audit(env, sid, me.id, 'quitar veto'); return json({ ok: true }); }
    const t = (await roster(env, sid)).members.find((x) => x.user_id === body.user);
    if (!t) fail(404, 'Esa persona no está en la comunidad.');
    if (t.owner) fail(403, 'Nadie puede actuar sobre el propietario.');
    if (t.user_id === me.id) fail(403, 'No puedes aplicártelo a ti.');
    if (!ctx.owner && t.rank >= ctx.rank) fail(403, 'Tiene un rango igual o superior al tuyo.');
    if (a === 'roles') {
      need(P.ROLES);
      const all = await many(env, 'select * from c_roles where server_id = ?', sid);
      const wanted = all.filter((r) => (body.roles ?? []).includes(r.id));
      // Solo se quitan o ponen roles por debajo del propio.
      const keep = t.roles.filter((r) => !ctx.owner && r.pos >= ctx.rank);
      if (!ctx.owner && wanted.some((r) => r.pos >= ctx.rank && !keep.some((k) => k.id === r.id))) fail(403, 'No puedes asignar un rol igual o superior al tuyo.');
      const next = [...new Set([...keep, ...wanted].map((r) => r.id))];
      await batch(env, [q(env, 'delete from c_member_roles where server_id = ? and user_id = ?', sid, t.user_id), ...next.map((r) => q(env, 'insert into c_member_roles(server_id, user_id, role_id) values(?,?,?)', sid, t.user_id, r))]);
    } else if (a === 'timeout') {
      need(P.TIMEOUT);
      const mins = Math.min(40320, Math.max(0, Number(body.minutes) || 0));
      await run(env, 'update c_members set muted_until = ? where server_id = ? and user_id = ?', mins ? Date.now() + mins * 60000 : 0, sid, t.user_id);
    } else if (a === 'kick') { need(P.KICK); await removeMember(env, sid, t.user_id); }
    else if (a === 'ban') {
      need(P.BAN);
      await run(env, 'delete from c_requests where server_id = ? and user_id = ?', sid, t.user_id);
      await run(env, 'insert or replace into c_bans(server_id, user_id, ts, reason) values(?,?,?,?)', sid, t.user_id, Date.now(), clean(body.reason, 200));
      await removeMember(env, sid, t.user_id);
    } else fail(400, 'Acción desconocida.');
    await audit(env, sid, me.id, { roles: 'cambiar roles', timeout: 'silenciar', kick: 'expulsar', ban: 'vetar' }[a], `${t.username}${a === 'timeout' ? ` (${body.minutes} min)` : ''}`);
  } else fail(404, 'No existe.');
  await changed();
  return json({ ok: true });
}

async function createServer(env, me, body) {
  if (me.role !== 'owner') fail(403, 'Solo el propietario de DUEL OPTIMIZER crea comunidades.');
  const name = clean(body.name, 60);
  if (!name) fail(400, 'Falta el nombre.');
  const vis = VIS.includes(body.visibility) ? body.visibility : 'invite';
  const sid = await insert(env, 'insert into c_servers(name, description, visibility, owner_id, created, max_members, uploads) values(?,?,?,?,?,200,1)', name, clean(body.description, 300), vis, me.id, Date.now());
  const ids = (res) => res.map((r) => r.results[0].id);
  const roleIds = ids(await batch(env, ROLES.map(([n, color, pos, perms, kind]) => q(env, 'insert into c_roles(server_id, name, color, pos, perms, kind) values(?,?,?,?,?,?) returning id', sid, n, color, pos, perms, kind))));
  const guest = roleIds[3];
  const catIds = ids(await batch(env, TEMPLATE.map(([cat], i) => q(env, 'insert into c_categories(server_id, name, pos) values(?,?,?) returning id', sid, cat, i))));
  let pos = 0;
  const flat = TEMPLATE.flatMap(([, channels], i) => channels.map(([ch, type = 'text', open = 0]) => ({ cat: catIds[i], ch, type, open, pos: pos++ })));
  const chIds = ids(await batch(env, flat.map((c) => q(env, 'insert into c_channels(server_id, category_id, name, topic, type, pos, archived, slowmode) values(?,?,?,?,?,?,0,0) returning id', sid, c.cat, c.ch, '', c.type, c.pos))));
  await batch(env, flat.map((c, i) => c.open && q(env, 'insert into c_overrides(channel_id, role_id, allow, deny) values(?,?,?,0)', chIds[i], guest, P.VIEW)).filter(Boolean));
  await addMember(env, sid, me.id, 'admin');
  await audit(env, sid, me.id, 'crear comunidad', name);
  return json({ id: sid });
}

const IMAGE = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
async function upload(env, me, request, url) {
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > 1500000) fail(413, 'El archivo debe ocupar como máximo 1,5 MB.');
  const day = Date.now() - 864e5;
  const used = await one(env, 'select count(*) as n, coalesce(sum(size), 0) as total, coalesce(sum(ts > ?), 0) as today from c_files where owner = ?', day, me.id);
  if (used.today >= 30 || used.total + bytes.byteLength > 40000000) fail(429, 'Has llegado al límite de archivos.');
  if ((await one(env, 'select coalesce(sum(size), 0) as total from c_files')).total > 300000000) fail(507, 'El almacenamiento de la comunidad está lleno.');
  const type = String(url.searchParams.get('type') ?? '').toLowerCase();
  const id = await insert(env, "insert into c_files(owner, name, type, size, place, ts, body) values(?,?,?,?,'',?,?)", me.id, clean(url.searchParams.get('name'), 100) || 'archivo', IMAGE.includes(type) ? type : 'application/octet-stream', bytes.byteLength, Date.now(), bytes);
  return json({ id });
}
async function download(env, me, id) {
  const f = await one(env, 'select * from c_files where id = ?', id);
  if (!f) fail(404, 'No existe.');
  if (f.place === '') { if (f.owner !== me.id) fail(403, 'Sin acceso.'); }
  else if (f.place !== 'public') await room(env, f.place, me);
  const image = IMAGE.includes(f.type);
  return new Response(new Uint8Array(f.body), { headers: { 'content-type': image ? f.type : 'application/octet-stream', 'content-disposition': `${image ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'private, max-age=3600' } });
}

/** Mensaje de una operación del Mercado en la conversación privada de las dos personas. */
export async function deal(env, me, other, text) {
  const [a, b] = [me.id, other].sort();
  await run(env, 'insert or ignore into c_dms(a, b) values(?,?)', a, b);
  const key = 'd' + (await one(env, 'select id from c_dms where a = ? and b = ?', a, b)).id;
  await send(env, me, await room(env, key, me), { text });
  return key;
}

async function route(request, env, me, url) {
  const path = url.pathname.slice('/api/c/'.length), method = request.method;
  if (path === 'ws') {
    // Solo la propia app puede abrir la conexión en tiempo real.
    if (request.headers.get('upgrade') !== 'websocket' || request.headers.get('origin') !== url.origin) fail(403, 'No permitido.');
    const h = hub(env);
    if (!h) fail(503, 'Sin tiempo real.');
    return h.fetch(new Request('https://hub/ws?user=' + me.id, request));
  }
  if (path === 'files' && method === 'POST') return upload(env, me, request, url);
  const body = method === 'POST' ? parse((await request.text()).slice(0, 100000), {}) : {};
  if (path === 'state') return state(env, me);
  if (path === 'unread') return json({ unread: (await one(env, 'select count(*) as n from c_notifs where user_id = ? and seen = 0', me.id)).n });
  if (path === 'profile' && method === 'POST') {
    const name = clean(body.username, 20);
    if (!/^[\p{L}\p{N}_.]{3,20}$/u.test(name) || /^todos$/i.test(name)) fail(400, 'El nombre de usuario: 3 a 20 letras, números, punto o guion bajo.');
    if (await one(env, 'select 1 as x from c_profiles where lower(username) = lower(?) and user_id <> ?', name, me.id)) fail(409, 'Ese nombre ya está cogido.');
    if (body.avatar) await run(env, "update c_files set place = 'public' where id = ? and owner = ? and place = '' and type like 'image/%'", Number(body.avatar), me.id);
    const old = await one(env, 'select * from c_profiles where user_id = ?', me.id);
    await run(env, 'insert or replace into c_profiles(user_id, username, bio, avatar, dms, presence, notify) values(?,?,?,?,?,?,?)', me.id, name, clean(body.bio, 200), Number(body.avatar) || old?.avatar || null,
      ['all', 'shared', 'none'].includes(body.dms) ? body.dms : 'shared', body.presence === false ? 0 : 1, JSON.stringify(body.notify ?? {}).slice(0, 500));
    return json({ ok: true });
  }
  // Las imágenes públicas (tiendas, productos, avatares) se ven sin haber creado el perfil.
  const pic = method === 'GET' && path.match(/^files\/(\d+)$/); if (pic && (await one(env, "select 1 as x from c_files where id = ? and place = 'public'", Number(pic[1])))) return download(env, me, Number(pic[1]));
  if (!(await one(env, 'select 1 as x from c_profiles where user_id = ?', me.id))) fail(409, 'Crea primero tu perfil.');

  let m;
  if ((m = path.match(/^files\/(\d+)$/))) return download(env, me, Number(m[1]));
  if (path === 'explore') return json({ servers: await many(env, "select id, name, description, icon, visibility, (select count(*) from c_members m where m.server_id = s.id) as members, (select status from c_requests r where r.server_id = s.id and r.user_id = ?) as asked from c_servers s where visibility in ('public', 'request') and not exists(select 1 from c_members m where m.server_id = s.id and m.user_id = ?) and not exists(select 1 from c_bans b where b.server_id = s.id and b.user_id = ?) order by members desc, id limit 100", me.id, me.id, me.id) });
  if (path === 'servers' && method === 'POST') return createServer(env, me, body);
  if ((m = path.match(/^servers\/(\d+)\/join$/)) && method === 'POST') {
    const s = await one(env, 'select * from c_servers where id = ?', Number(m[1]));
    if (s?.visibility !== 'public') fail(403, 'Esta comunidad no es pública.');
    await addMember(env, s.id, me.id);
    return json({ id: s.id });
  }
  if ((m = path.match(/^servers\/(\d+)\/request$/)) && method === 'POST') {
    const sid = Number(m[1]), s = await one(env, 'select * from c_servers where id = ?', sid);
    if (body.cancel) { await run(env, "delete from c_requests where server_id = ? and user_id = ? and status = 'pending'", sid, me.id); if (s) await signal(env, await admitters(env, sid), { t: 'server', server: sid }); return json({ ok: true }); }
    if (s?.visibility !== 'request' || await one(env, 'select 1 as x from c_bans where server_id = ? and user_id = ?', sid, me.id)) fail(403, 'Esta comunidad no admite solicitudes.');
    if (await one(env, 'select 1 as x from c_members where server_id = ? and user_id = ?', sid, me.id)) fail(409, 'Ya estás dentro.');
    const old = await one(env, 'select status, ts from c_requests where server_id = ? and user_id = ?', sid, me.id), now = Date.now();
    if (old?.status === 'pending') fail(409, 'Ya has enviado la solicitud. Falta que la acepten.');
    if (old && now - old.ts < 7 * 864e5) fail(409, 'No se aceptó tu solicitud. Puedes volver a pedirlo pasados 7 días.');
    if ((await one(env, "select count(*) as n from c_requests where user_id = ? and status = 'pending'", me.id)).n >= 10) fail(409, 'Tienes demasiadas solicitudes pendientes. Espera a que respondan alguna.');
    await run(env, "insert into c_requests(server_id, user_id, text, status, ts) values(?,?,?,'pending',?) on conflict(server_id, user_id) do update set text = excluded.text, status = 'pending', ts = excluded.ts", sid, me.id, clean(body.text, 300), now);
    const staff = await admitters(env, sid), name = (await one(env, 'select username from c_profiles where user_id = ?', me.id)).username;
    await notifyAll(env, staff.map((uid) => ({ uid, kind: 'request', text: `${name} pide entrar en ${s.name}.` })), me.id, { server: sid });
    await signal(env, staff, { t: 'server', server: sid });
    return json({ ok: true });
  }
  if (path === 'join' && method === 'POST') {
    const inv = await one(env, 'select * from c_invites where code = ?', clean(body.code, 20).toLowerCase());
    const s = inv && await one(env, 'select * from c_servers where id = ?', inv.server_id);
    if (!s || inv.revoked || inv.expires < Date.now() || (inv.max_uses && inv.uses >= inv.max_uses) || s.visibility === 'private') fail(404, 'La invitación no es válida o ha caducado.');
    if (await addMember(env, s.id, me.id, inv.guest ? 'guest' : 'member')) await run(env, 'update c_invites set uses = uses + 1 where code = ?', inv.code);
    return json({ id: s.id });
  }
  if ((m = path.match(/^servers\/(\d+)(?:\/(\w+))?$/))) return serverAction(env, me, Number(m[1]), m[2] ?? '', method, body);
  if ((m = path.match(/^channels\/([cd]\d+)\/(messages|typing|read)$/))) {
    const r = await room(env, m[1], me);
    if (m[2] === 'messages') return method === 'POST' ? send(env, me, r, body) : listMessages(env, me, r, url);
    if (m[2] === 'typing') {
      if (r.perms & P.SEND) await signal(env, r.users.filter((u) => u !== me.id), { t: 'typing', channel: r.key, name: (await one(env, 'select username from c_profiles where user_id = ?', me.id)).username });
      return json({ ok: true });
    }
    const last = (await one(env, 'select coalesce(max(id), 0) as n from c_messages where channel = ?', r.key)).n;
    await run(env, 'insert into c_reads(user_id, channel, last_id) values(?,?,?) on conflict(user_id, channel) do update set last_id = excluded.last_id', me.id, r.key, last);
    await run(env, 'update c_notifs set seen = 1 where user_id = ? and channel = ?', me.id, r.key);
    return json({ ok: true });
  }
  if ((m = path.match(/^messages\/(\d+)$/)) && method === 'POST') return messageAction(env, me, Number(m[1]), body);
  if (path === 'search') {
    const text = clean(url.searchParams.get('q'), 60), key = url.searchParams.get('channel') ?? '';
    if (text.length < 2) return json({ results: [] });
    const r = await room(env, key, me);
    const like = '%' + text.replace(/[\\%_]/g, '\\$&') + '%';
    let keys = [r.key];
    if (r.ch) { const ov = await overridesOf(env, r.ch.server_id); keys = (await many(env, 'select * from c_channels where server_id = ?', r.ch.server_id)).filter((c) => channelPerms(r.ctx, c, ov) & P.VIEW).map((c) => 'c' + c.id); }
    return json({ results: await many(env, `select m.id, m.channel, m.text, m.ts, p.username from c_messages m left join c_profiles p on p.user_id = m.author where m.channel ${IN} and m.deleted = 0 and m.text like ? escape '\\' order by m.id desc limit 30`, J(keys), like) });
  }
  if (path === 'dms' && method === 'POST') {
    const p = body.user ? await one(env, 'select * from c_profiles where user_id = ?', String(body.user)) : await one(env, 'select * from c_profiles where lower(username) = lower(?)', clean(body.username, 20));
    if (!p || p.user_id === me.id) fail(404, 'No hay nadie con ese nombre.');
    const [a, b] = [me.id, p.user_id].sort();
    const old = await one(env, 'select id from c_dms where a = ? and b = ?', a, b);
    if (old) return json({ id: 'd' + old.id });
    const shared = await one(env, 'select 1 as x from c_members x join c_members y on x.server_id = y.server_id where x.user_id = ? and y.user_id = ?', me.id, p.user_id);
    if (p.dms === 'none' || (p.dms === 'shared' && !shared) || await one(env, 'select 1 as x from c_blocks where (user_id = ? and blocked = ?) or (user_id = ? and blocked = ?)', me.id, p.user_id, p.user_id, me.id)) fail(403, 'Esta persona no admite tus mensajes privados.');
    const id = await insert(env, 'insert into c_dms(a, b) values(?,?)', a, b);
    await signal(env, [a, b], { t: 'server' });
    return json({ id: 'd' + id });
  }
  if (path === 'block' && method === 'POST') {
    if (body.on) await run(env, 'insert or ignore into c_blocks(user_id, blocked) values(?,?)', me.id, String(body.user));
    else await run(env, 'delete from c_blocks where user_id = ? and blocked = ?', me.id, String(body.user));
    return json({ ok: true });
  }
  if (path === 'prefs' && method === 'POST') {
    const scope = String(body.scope ?? '');
    if (!/^[cds]\d+$/.test(scope)) fail(400, 'No válido.');
    await run(env, 'insert or replace into c_prefs(user_id, scope, muted, level) values(?,?,?,?)', me.id, scope, body.muted ? 1 : 0, ['all', 'mentions', 'none'].includes(body.level) ? body.level : 'mentions');
    return json({ ok: true });
  }
  if (path === 'notifications') {
    if (method === 'POST' && (body.id || body.upto)) { await (body.id ? run(env, 'delete from c_notifs where user_id = ? and id = ?', me.id, Number(body.id)) : run(env, 'delete from c_notifs where user_id = ? and id <= ?', me.id, Number(body.upto))); return json({ ok: true }); }
    if (method === 'POST') { await run(env, 'update c_notifs set seen = 1 where user_id = ?', me.id); return json({ ok: true }); }
    return json({ items: await many(env, 'select id, ts, kind, server_id as server, channel, text, seen from c_notifs where user_id = ? order by id desc limit 40', me.id) });
  }
  fail(404, 'No existe.');
}

export async function community(request, env, me) {
  try { return await route(request, env, me, new URL(request.url)); }
  catch (e) { if (e.status) return json({ error: e.message }, e.status); throw e; }
}

/** Reparte señales en tiempo real. No guarda ni ve mensajes: cada cliente los pide con sus permisos. */
export class Hub {
  constructor(state) {
    this.state = state;
    // El latido se contesta sin despertar el objeto, para no gastar cuota.
    if (typeof WebSocketRequestResponsePair !== 'undefined') state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  send(users, msg) { const text = JSON.stringify(msg); const all = users === '*' ? this.state.getWebSockets() : users.flatMap((u) => this.state.getWebSockets(u)); for (const ws of all) try { ws.send(text); } catch {} }
  online() { return [...new Set(this.state.getWebSockets().map((ws) => this.state.getTags(ws)[0]))]; }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/send') { const { users, msg } = await request.json(); this.send(users, msg); return new Response('ok'); }
    if (url.pathname === '/close') { const { users } = await request.json(); for (const u of users) for (const ws of this.state.getWebSockets(u)) try { ws.close(1008, 'sin acceso'); } catch {} return new Response('ok'); }
    if (url.pathname === '/online') return new Response(JSON.stringify(this.online()));
    const user = url.searchParams.get('user'), pair = new WebSocketPair();
    const first = !this.state.getWebSockets(user).length;
    if (this.state.getWebSockets(user).length > 5) return new Response('Demasiadas conexiones', { status: 429 });
    this.state.acceptWebSocket(pair[1], [user]);
    if (first) this.send(this.online(), { t: 'presence' });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  webSocketMessage(ws, message) { if (message === 'ping') ws.send('pong'); }
  webSocketClose(ws) { try { ws.close(); } catch {} this.send(this.online(), { t: 'presence' }); }
  webSocketError(ws) { this.webSocketClose(ws); }
}
