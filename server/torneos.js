// Torneos: los crean organizadores verificados y la administración. El servidor empareja, valida resultados y calcula la clasificación.
import { safe, json, fail, q, one, run, many, clean, parse, int, tooMany } from './market.js';
import { bracket, cutFor, nextBracket, pairSwiss, roundsFor, standings } from './emparejar.js';
const STRUCT = ['suizo', 'suizo_corte', 'eliminatoria'], DAY = 86400000;
const setting = async (env, k, d) => (await one(env, 'select v from settings where k = ?', 'torneos:' + k))?.v ?? d;
const config = async (env) => ({ structures: parse(await setting(env, 'modalidades', ''), STRUCT), minutes: Number(await setting(env, 'minutos', 50)) });
const organizer = async (env, me) => me.role === 'owner' || me.role === 'admin' || !!(await one(env, "select 1 as x from badges where user_id = ? and kind = 'organizer' and status = 'verified'", me.id));
const SHOW = "select e.*, p.username as host, p.avatar, case when e.shop = 1 then (select name from s_shops s where s.user_id = e.user_id) end as shopName, (select count(*) from t_players t where t.event_id = e.id and t.status = 'in') as joined, (select count(*) from t_players t where t.event_id = e.id and t.status = 'wait') as waiting from t_events e left join c_profiles p on p.user_id = e.user_id";
const view = ({ user_id, avatar, ...e }, me) => ({ ...e, avatar, mine: user_id === me.id });
const get = async (env, id) => (await one(env, SHOW + ' where e.id = ?', id)) ?? fail(404, 'Ese torneo no existe.');
const manage = (e, me) => e.user_id === me.id || me.role === 'owner' || me.role === 'admin';
const tellAll = (env, id, text, now) => q(env, "insert into notifications(user_id, ts, text, seen) select user_id, ?, ?, 0 from t_players where event_id = ? and user_id is not null and status in ('in', 'wait')", now, text, id);
const fields = (b, conf, now) => {
  const v = { title: clean(b.title, 100), place: clean(b.place, 200), starts: int(b.starts, now - DAY, now + 400 * DAY), cap: int(b.cap, 4, 256), structure: conf.structures.includes(b.structure) ? b.structure : null, rounds: int(b.rounds ?? 0, 0, 12), cut: [0, 4, 8, 16].includes(b.cut) ? b.cut : null, minutes: int(b.minutes, 10, 120), decks: ['none', 'optional', 'required'].includes(b.decks) ? b.decks : null, fee: clean(b.fee, 100), prizes: clean(b.prizes, 600), text: clean(b.text, 2000), official: clean(b.official, 60) };
  if (v.title.length < 4 || v.place.length < 3) fail(400, 'Faltan el título o el lugar.'); if (!v.starts) fail(400, 'La fecha no es válida.'); if (!v.cap) fail(400, 'Las plazas van de 4 a 256.'); if (!v.structure) fail(400, 'Esa modalidad no está disponible.'); if (v.rounds === null || v.cut === null || !v.minutes || !v.decks) fail(400, 'Datos no válidos.'); return v;
};
async function create(env, me, b, tools) {
  if (!(await organizer(env, me))) fail(403, 'Hace falta la modalidad verificada de organizador de torneos.'); if (!(await one(env, 'select 1 as x from c_profiles where user_id = ?', me.id))) fail(409, 'Crea primero tu perfil de duelista.');
  const now = Date.now(), v = fields(b, await config(env), now), shop = b.shop && (await one(env, "select 1 as x from badges where user_id = ? and kind = 'store' and status = 'verified'", me.id) || me.role === 'owner') && (await one(env, 'select 1 as x from s_shops where user_id = ?', me.id)) ? 1 : 0, k = Object.keys(v); tooMany(await tools.allow(env, 'torneo:' + me.id, 15));
  const r = await one(env, `insert into t_events(user_id, shop, ${k.join(', ')}, created, updated) values(?,?,${k.map(() => '?').join(',')},?,?) returning id`, me.id, shop, ...k.map((x) => v[x]), now, now); return json({ id: r.id });
}
async function edit(env, me, e, b) {
  if (!['draft', 'open', 'closed'].includes(e.status)) fail(409, 'El torneo ya ha empezado.'); const now = Date.now(), v = fields(b, await config(env), now), k = Object.keys(v); if (v.cap < e.joined) fail(409, `Ya hay ${e.joined} inscritos.`);
  await env.DB.batch([q(env, `update t_events set ${k.map((x) => x + ' = ?').join(', ')}, updated = ? where id = ?`, ...k.map((x) => v[x]), now, e.id), ...(e.status !== 'draft' && (v.starts !== e.starts || v.place !== e.place) ? [tellAll(env, e.id, `Ha cambiado la fecha o el lugar de «${v.title}». Revísalo en Torneos.`, now)] : [])]); await fill(env, e.id); return json({ ok: true });
}
/** Las plazas libres pasan a la lista de espera por orden de llegada. */
async function fill(env, id) {
  const up = await many(env, "update t_players set status = 'in' where id in (select p.id from t_players p where p.event_id = ?1 and p.status = 'wait' order by p.id limit max(0, (select cap from t_events where id = ?1) - (select count(*) from t_players where event_id = ?1 and status = 'in'))) and (select status from t_events where id = ?1) in ('open', 'closed') returning user_id", id);
  const e = up.length && await one(env, 'select title from t_events where id = ?', id); if (e) await env.DB.batch(up.filter((x) => x.user_id).map((x) => q(env, 'insert into notifications(user_id, ts, text, seen) values(?,?,?,0)', x.user_id, Date.now(), `Hay sitio: ya estás dentro de «${e.title}».`)));
}
const deckOf = (d) => { const z = (x, n) => (Array.isArray(x) && x.length <= n && x.every((i) => Number.isInteger(i) && i > 0) ? x : fail(400, 'Mazo no válido.')); if (!d) return null; const o = { name: clean(d.name, 80), main: z(d.main, 60), extra: z(d.extra, 15), side: z(d.side, 15) }; if (o.main.length < 40) fail(400, 'El Main Deck necesita al menos 40 cartas.'); return JSON.stringify(o); };
async function join(env, me, e, b, tools) {
  if (e.status !== 'open') fail(409, 'La inscripción no está abierta.'); const u = await one(env, 'select username from c_profiles where user_id = ?', me.id); if (!u) fail(409, 'Crea primero tu perfil de duelista.'); if (await one(env, 'select 1 as x from c_blocks where user_id = ? and blocked = ?', e.user_id, me.id)) fail(403, 'No puedes inscribirte en este torneo.');
  const deck = e.decks === 'none' ? null : deckOf(b.deck); if (e.decks === 'required' && !deck) fail(400, 'Este torneo pide la lista del mazo.'); tooMany(await tools.allow(env, 'inscribir:' + me.id, 40));
  // La plaza se decide en la propia escritura: dos personas a la vez no ocupan la última.
  const r = await one(env, "insert into t_players(event_id, user_id, name, status, deck, created) select ?1, ?2, ?3, case when (select count(*) from t_players where event_id = ?1 and status = 'in') < (select cap from t_events where id = ?1) then 'in' else 'wait' end, ?4, ?5 where (select status from t_events where id = ?1) = 'open' on conflict(event_id, user_id) do update set deck = excluded.deck, name = excluded.name, status = case when t_players.status in ('in', 'wait') then t_players.status else excluded.status end returning status", e.id, me.id, u.username, deck, Date.now());
  if (!r) fail(409, 'La inscripción se acaba de cerrar.'); return json({ status: r.status });
}
async function leave(env, me, e) {
  const p = await one(env, "select * from t_players where event_id = ? and user_id = ? and status in ('in', 'wait')", e.id, me.id); if (!p) fail(409, 'No estás en este torneo.');
  if (['running', 'cut'].includes(e.status)) await run(env, "update t_players set status = 'dropped' where id = ?", p.id); else if (['open', 'closed'].includes(e.status)) { await run(env, 'delete from t_players where id = ?', p.id); await fill(env, e.id); } else fail(409, 'El torneo ya ha terminado.'); return json({ ok: true });
}
const data = async (env, id) => { const [players, matches] = await Promise.all([many(env, 'select id, user_id, name, status, rank from t_players where event_id = ? order by id', id), many(env, 'select id, phase, round, tbl, a, b, sa, sb, status, by_player from t_matches where event_id = ? order by phase desc, round, tbl', id)]); return { players, matches }; };
const seat = (env, id, phase, round, pairs, now) => q(env, "insert into t_matches(event_id, phase, round, tbl, a, b, sa, status, updated) select ?, ?, ?, json_extract(value, '$[2]'), json_extract(value, '$[0]'), json_extract(value, '$[1]'), case when json_extract(value, '$[1]') is null then 2 else 0 end, case when json_extract(value, '$[1]') is null then 'done' else 'open' end, ? from json_each(?)", id, phase, round, now, JSON.stringify(pairs.map((p, i) => [...p, i + 1])));
const tables = (env, id, phase, round, title, now) => q(env, "insert into notifications(user_id, ts, text, seen) select p.user_id, ?, case when m.b is null then ? || ': esta ronda descansas y cuenta como victoria.' else ? || ': mesa ' || m.tbl || ' contra ' || (select name from t_players o where o.id = case when m.a = p.id then m.b else m.a end) || '.' end, 0 from t_matches m join t_players p on p.id in (m.a, m.b) where m.event_id = ? and m.phase = ? and m.round = ? and p.user_id is not null", now, title, title, id, phase, round);
/** Avanza el torneo: primera ronda, siguiente, corte o final. */
async function advance(env, me, e, tools) {
  const now = Date.now(), d = await data(env, e.id), active = d.players.filter((p) => p.status === 'in'), pend = d.matches.filter((m) => m.status !== 'done'); if (pend.length) fail(409, `Faltan ${pend.length} resultado(s) por cerrar.`);
  const go = async (phase, round, pairs, set, name) => {
    // Dos pulsaciones a la vez: la ronda solo se crea si nadie la ha creado antes.
    try { await env.DB.batch([q(env, `update t_events set round = ?, round_at = ?, updated = ?${set} where id = ? and status = ? and round = ?`, round, now, now, e.id, e.status, e.round), seat(env, e.id, phase, round, pairs, now), tables(env, e.id, phase, round, `«${e.title}», ${name}`, now)]); } catch (x) { if (/UNIQUE/i.test(x.message)) fail(409, 'Esa ronda ya está creada. Actualiza.'); throw x; }
    return json({ ok: true, round });
  };
  if (['open', 'closed'].includes(e.status)) {
    if (active.length < 4) fail(409, 'Hacen falta al menos 4 participantes.'); await run(env, "delete from t_players where event_id = ? and status = 'wait'", e.id);
    if (e.structure === 'eliminatoria') { const mix = active.map((p) => [Math.random(), p.id]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); return go('K', 1, bracket(mix), ", status = 'cut', total = 0", 'ronda 1'); }
    return go('S', 1, pairSwiss(d.players, []), `, status = 'running', total = ${e.rounds || roundsFor(active.length)}`, 'ronda 1');
  }
  const table = standings(d.players, d.matches);
  if (e.status === 'running') {
    if (e.round < e.total && active.length >= 2) return go('S', e.round + 1, pairSwiss(d.players, d.matches), '', `ronda ${e.round + 1}`);
    const want = e.structure === 'suizo_corte' ? Math.min(e.cut || cutFor(table.length), 2 ** Math.floor(Math.log2(Math.max(1, active.length)))) : 0;
    if (want >= 2) { const alive = new Set(active.map((p) => p.id)); return go('K', 1, bracket(table.filter((r) => alive.has(r.id)).slice(0, want).map((r) => r.id)), ", status = 'cut'", `eliminatoria, top ${want}`); }
    return finish(env, e, table.map((r) => r.id), now, tools);
  }
  if (e.status === 'cut') {
    const ko = d.matches.filter((m) => m.phase === 'K'), last = ko.filter((m) => m.round === e.round); if (last.length > 1) return go('K', e.round + 1, nextBracket(last), '', last.length === 2 ? 'final' : `eliminatoria, ronda ${e.round + 1}`);
    const order = []; for (let r = e.round; r > 0; r--) for (const m of ko.filter((x) => x.round === r)) { const w = m.b === null || m.sa > m.sb ? m.a : m.b; if (r === e.round) order.push(w); if (m.b !== null) order.push(w === m.a ? m.b : m.a); } return finish(env, e, [...new Set([...order, ...table.map((r) => r.id)])], now, tools);
  } fail(409, 'El torneo no se puede avanzar.');
}
async function finish(env, e, order, now) { await env.DB.batch([q(env, "update t_events set status = 'finished', updated = ? where id = ?", now, e.id), q(env, 'update t_players set rank = (select key + 1 from json_each(?) where value = t_players.id) where event_id = ?', JSON.stringify(order), e.id), tellAll(env, e.id, `«${e.title}» ha terminado. Ya puedes ver la clasificación.`, now)]); return json({ ok: true, finished: true }); }
async function result(env, me, e, b) {
  const m = await one(env, 'select * from t_matches where id = ? and event_id = ?', int(b.match, 1, 1e12), e.id), boss = manage(e, me), now = Date.now(); if (!m || m.b === null) fail(404, 'Esa mesa no existe.'); if (m.round !== e.round || m.phase !== (e.status === 'cut' ? 'K' : 'S') || !['running', 'cut'].includes(e.status)) fail(409, 'Esa ronda ya está cerrada.');
  const p = await one(env, 'select id from t_players where event_id = ? and user_id = ? and id in (?, ?)', e.id, me.id, m.a, m.b); if (!p && !boss) fail(403, 'No juegas en esa mesa.');
  if (b.confirm && !boss) { if (m.status !== 'reported' || m.by_player === p.id) fail(409, 'Tiene que confirmarlo la otra persona.'); await run(env, "update t_matches set status = 'done', updated = ? where id = ? and status = 'reported' and by_player <> ?", now, m.id, p.id); return json({ ok: true }); }
  const sa = int(b.a, 0, 3), sb = int(b.b, 0, 3); if (sa === null || sb === null) fail(400, 'Resultado no válido.'); if (m.phase === 'K' && sa === sb) fail(400, 'En eliminatoria tiene que haber un ganador.'); if (sa === sb && !boss) fail(400, 'Sin ganador, avisa al organizador: es doble derrota.'); if (sa + sb > 5) fail(400, 'Resultado no válido.');
  if (!boss && m.status === 'done') fail(409, 'El resultado ya está confirmado. Si hay un error, avisa al organizador.');
  await run(env, "update t_matches set sa = ?, sb = ?, status = ?, by_player = ?, updated = ? where id = ? and (? or status <> 'done')", sa, sb, boss && !(p && b.player) ? 'done' : 'reported', p?.id ?? null, now, m.id, boss ? 1 : 0); return json({ ok: true });
}
async function act(env, me, e, b, tools) {
  const now = Date.now(), mine = () => manage(e, me) || fail(403, 'Solo lo gestiona su organizador.');
  switch (b.action) {
    case 'join': return join(env, me, e, b, tools); case 'leave': return leave(env, me, e); case 'result': return result(env, me, e, b);
    case 'edit': mine(); return edit(env, me, e, b); case 'next': mine(); return advance(env, me, e, tools);
    case 'publish': mine(); if (!(await one(env, "update t_events set status = 'open', updated = ? where id = ? and status in ('draft', 'closed') returning id", now, e.id))) fail(409, 'Ya está publicado.'); await fill(env, e.id); return json({ ok: true });
    case 'close': mine(); if (!(await one(env, "update t_events set status = 'closed', updated = ? where id = ? and status = 'open' returning id", now, e.id))) fail(409, 'La inscripción no está abierta.'); return json({ ok: true });
    case 'cancel': { mine(); const r = clean(b.reason, 300); if (!r) fail(400, 'Escribe el motivo.'); if (e.status === 'finished') fail(409, 'Ya ha terminado.'); await env.DB.batch([tellAll(env, e.id, `Se ha cancelado «${e.title}». Motivo: ${r}`, now), q(env, "update t_events set status = 'cancelled', reason = ?, updated = ? where id = ?", r, now, e.id)]); if (e.user_id !== me.id) { await tools.notify(env, e.user_id, `La administración ha cancelado «${e.title}». Motivo: ${r}`); await tools.log(env, me.name, '', 'torneo', 'cancelado ' + e.id, e.status, r); } return json({ ok: true }); }
    case 'add': { mine(); const n = clean(b.name, 40); if (n.length < 2) fail(400, 'Escribe el nombre.'); if (!['open', 'closed'].includes(e.status)) fail(409, 'El torneo ya ha empezado.'); if (!(await one(env, "insert into t_players(event_id, name, created) select ?1, ?2, ?3 where (select count(*) from t_players where event_id = ?1 and status = 'in') < (select cap from t_events where id = ?1) returning id", e.id, n, now))) fail(409, 'No quedan plazas.'); return json({ ok: true }); }
    case 'remove': { mine(); const p = await one(env, 'select * from t_players where id = ? and event_id = ?', int(b.player, 1, 1e12), e.id); if (!p) fail(404, 'No está en el torneo.'); if (['open', 'closed'].includes(e.status)) { await run(env, 'delete from t_players where id = ?', p.id); await fill(env, e.id); } else if (['running', 'cut'].includes(e.status)) await run(env, "update t_players set status = 'dropped' where id = ?", p.id); else fail(409, 'El torneo ya ha terminado.'); if (p.user_id) await tools.notify(env, p.user_id, `El organizador te ha retirado de «${e.title}».`); return json({ ok: true }); }
    default: fail(400, 'Acción desconocida.');
  }
}
async function open(env, me, id) {
  const e = await get(env, id), boss = manage(e, me); if (e.status === 'draft' && !boss) fail(404, 'Ese torneo no existe.'); const d = await data(env, id), names = Object.fromEntries(d.players.map((p) => [p.id, p.name])), mine = d.players.find((p) => p.user_id === me.id);
  return json({ event: { ...view(e, me), manage: boss }, me: mine ? { id: mine.id, status: mine.status } : null, names, players: d.players.map((p) => ({ id: p.id, name: p.name, status: p.status, rank: p.rank, guest: !p.user_id })), matches: d.matches.map(({ by_player, ...m }) => ({ ...m, byMe: !!mine && by_player === mine.id })), standings: standings(d.players, d.matches).map(({ user, ...r }) => r), suggested: { rounds: roundsFor(e.joined), cut: cutFor(e.joined) }, decks: boss && e.decks !== 'none' ? (await many(env, 'select id, deck from t_players where event_id = ? and deck is not null', id)).map((x) => ({ id: x.id, ...parse(x.deck, {}) })) : [] });
}
export const tournaments = safe(async (request, env, me, tools) => {
    const url = new URL(request.url), path = url.pathname.slice('/api/t/'.length), post = request.method === 'POST', b = post ? parse((await request.text()).slice(0, 20000), {}) : {}; let m;
    if (path === 'list' && !post) { const k = url.searchParams.get('k'), now = Date.now(), w = { next: ["e.status in ('open', 'closed', 'running', 'cut') and e.starts > ? order by e.starts", [now - 2 * DAY]], past: ["e.status = 'finished' order by e.starts desc", []], mine: ["e.status <> 'draft' and exists(select 1 from t_players t where t.event_id = e.id and t.user_id = ?) order by e.starts desc", [me.id]], host: ['e.user_id = ? order by e.starts desc', [me.id]] }[k] ?? fail(400, 'Lista no válida.'); return json({ organizer: await organizer(env, me), config: await config(env), events: (await many(env, `${SHOW} where ${w[0]} limit 60`, ...w[1])).map((e) => view(e, me)) }); }
    if (path === 'events' && post) return create(env, me, b, tools); if ((m = path.match(/^events\/(\d+)$/))) return post ? act(env, me, await get(env, Number(m[1])), b, tools) : open(env, me, Number(m[1]));
    if (path === 'config' && post) { if (me.role !== 'owner') fail(403, 'Solo el propietario.'); const s = STRUCT.filter((x) => (b.structures ?? []).includes(x)), n = int(b.minutes, 10, 120); if (!s.length || !n) fail(400, 'Deja al menos una modalidad.'); for (const [k, v] of [['modalidades', JSON.stringify(s)], ['minutos', String(n)]]) await run(env, 'insert into settings(k, v) values(?,?) on conflict(k) do update set v = excluded.v', 'torneos:' + k, v); await tools.log(env, me.name, '', 'torneo', 'modalidades: ' + s.join(', ')); return json({ ok: true }); }
    fail(404, 'No existe.');
});
export const forgetPlayer = (id) => [["update t_events set status = 'cancelled', reason = 'El organizador ha cerrado su cuenta.' where user_id = ? and status not in ('finished', 'cancelled')", id], ["update t_events set user_id = '' where user_id = ?", id], ["delete from t_players where user_id = ? and event_id in (select id from t_events where status in ('draft', 'open', 'closed'))", id], ["update t_players set user_id = null, name = 'Cuenta eliminada', deck = null, status = case when status = 'in' then 'dropped' else status end where user_id = ?", id]];
