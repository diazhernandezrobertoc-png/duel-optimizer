// Consultas a jueces. El juez nunca recibe quién pregunta: ninguna respuesta de este archivo lleva esa información.
import { safe, json, fail, q, one, run, many, clean, parse, int, tooMany } from './market.js';
const HOUR = 3600000, KINDS = ['play', 'card', 'other'], PHASES = ['Draw Phase', 'Standby Phase', 'Main Phase 1', 'Battle Phase', 'Main Phase 2', 'End Phase'], BASES = ['reglamento', 'politica', 'faq', 'aclaracion', 'carta'];
const setting = async (env, k, d) => Number((await one(env, 'select v from settings where k = ?', 'jueces:' + k))?.v ?? d);
const JUDGES = "badges b join users u on u.id = b.user_id left join j_judges j on j.user_id = b.user_id where b.kind = 'judge' and b.status = 'verified' and u.status = 'active'";
const judgeOf = (env, id) => one(env, `select b.user_id as id, coalesce(j.level, 'verificado') as level, coalesce(j.available, 1) as available from ${JUDGES} and b.user_id = ?`, id);
const need = async (env, me) => (await judgeOf(env, me.id)) ?? fail(403, 'Hace falta la modalidad verificada de juez.');
const step = (env, id, who, kind, text = '') => q(env, 'insert into j_steps(ask_id, ts, who, kind, text) values(?,?,?,?,?)', id, Date.now(), who, kind, text);
/** Avisa a los jueces disponibles sin decir de quién viene. */
const call = (env, text, except, now) => run(env, `insert into notifications(user_id, ts, text, seen) select b.user_id, ?, ?, 0 from ${JUDGES} and coalesce(j.available, 1) = 1 and b.user_id not in (select value from json_each(?))`, now, text, JSON.stringify(except));
const personal = (s) => /[^\s@]+@[^\s@]+\.\w{2,}|(?:\+?\d[\s.-]?){9,}|https?:\/\/|(?:^|\s)@\w{3,}/i.test(s);
const words = (v, n) => { const s = clean(v, n); if (personal(s)) fail(400, 'Quita correos, teléfonos, enlaces o nombres de usuario: la consulta es anónima.'); return s; };
const ids = (v, max) => { const l = [...new Set(Array.isArray(v) ? v : [])]; if (l.length > max || l.some((x) => !Number.isInteger(x) || x < 1 || x > 9999999999)) fail(400, 'Cartas no válidas.'); return l; };
function readAsk(b) {
  if (!KINDS.includes(b.kind)) fail(400, 'Elige el tipo de consulta.'); const question = words(b.question, 1500); if (question.length < 10) fail(400, 'Explica qué quieres saber.');
  if (b.kind === 'other') return { question, data: {} };
  if (b.kind === 'card') { const mine = ids(b.mine, 1); if (!mine.length) fail(400, 'Elige la carta.'); return { question, data: { mine } }; }
  const d = { mine: ids(b.mine, 20), theirs: ids(b.theirs, 20), turn: ['mine', 'theirs'].includes(b.turn) ? b.turn : null, phase: PHASES.includes(b.phase) ? b.phase : null, moment: words(b.moment, 300), actions: words(b.actions, 2000) };
  if (!d.mine.length && !d.theirs.length) fail(400, 'Añade las cartas implicadas.'); if (!d.turn || !d.phase) fail(400, 'Indica de quién es el turno y la fase.'); if (d.moment.length < 5) fail(400, 'Indica el momento exacto.'); if (d.actions.length < 20) fail(400, 'Describe las acciones, en orden.');
  if (b.chain !== undefined && b.chain !== null) { const all = new Set([...d.mine, ...d.theirs]); d.chain = (Array.isArray(b.chain) ? b.chain : []).slice(0, 15).map((x) => ({ card: x?.card, side: x?.side === 'theirs' ? 'theirs' : 'mine', text: words(x?.text, 200) })); if (d.chain.length < 1 || d.chain.some((x) => !all.has(x.card))) fail(400, 'Indica el orden de la cadena con las cartas de la consulta.'); }
  return { question, data: d };
}
/** Las consultas aceptadas que pasan del plazo vuelven a estar disponibles. */
export async function releaseLate(env, now = Date.now()) {
  const late = await many(env, "update j_asks set status = 'open', judge = null, due = null, updated = ? where status = 'taken' and due < ? returning id", now, now); if (!late.length) return;
  await env.DB.batch(late.map((x) => step(env, x.id, 'system', 'released'))); await call(env, `${late.length === 1 ? 'Una consulta vuelve' : late.length + ' consultas vuelven'} a estar disponible(s) para jueces.`, [], now);
}
const full = (a) => ({ id: a.id, kind: a.kind, ...parse(a.data, {}), question: a.question, status: a.status, created: a.created, updated: a.updated, due: a.due, verdict: a.verdict, explain: a.explain, bases: parse(a.bases, []), nosource: !!a.nosource, answered: a.answered, edited: a.edited, useful: a.useful, judge: a.judgeName ? { name: a.judgeName, level: a.level ?? 'verificado' } : null });
const ROW = 'select a.*, p.username as judgeName, j.level from j_asks a left join c_profiles p on p.user_id = a.judge left join j_judges j on j.user_id = a.judge';
const steps = (env, id) => many(env, 'select ts, who, kind, text from j_steps where ask_id = ? order by id', id);

async function ask(env, me, b, tools) {
  if (await one(env, 'select 1 as x from j_bans where user_id = ?', me.id)) fail(403, 'No puedes enviar consultas a jueces.');
  const r = readAsk(b), now = Date.now(); if ((await one(env, "select count(*) as n from j_asks where user_id = ? and status in ('open', 'taken', 'info')", me.id)).n >= (await setting(env, 'abiertas', 5))) fail(409, 'Tienes demasiadas consultas sin resolver. Espera la respuesta de alguna.');
  tooMany(await tools.allow(env, 'consulta:' + me.id, 10));
  const id = (await one(env, 'insert into j_asks(user_id, kind, data, question, created, updated) values(?,?,?,?,?,?) returning id', me.id, b.kind, JSON.stringify(r.data), r.question, now, now)).id;
  await step(env, id, 'user', 'sent').run(); await call(env, `Consulta nº ${id} para jueces: ${{ play: 'jugada', card: 'carta', other: 'reglas' }[b.kind]}. Está en Reglas y Jueces > Panel de jueces.`, [me.id], now); return json({ id });
}
async function mine(env, me, id, b, tools) {
  const a = await one(env, 'select * from j_asks where id = ? and user_id = ?', id, me.id), now = Date.now(); if (!a) fail(404, 'Esa consulta no existe.');
  if (b.action === 'reply') { const t = words(b.text, 1500); if (t.length < 3) fail(400, 'Escribe la información.'); if (!(await one(env, "update j_asks set status = 'taken', due = ?, updated = ? where id = ? and status = 'info' returning id", now + (await setting(env, 'plazo', 24)) * HOUR, now, id))) fail(409, 'Ahora no hay ninguna pregunta pendiente.'); await step(env, id, 'user', 'reply', t).run(); await tools.notify(env, a.judge, `La consulta nº ${id} ya tiene la información que pediste.`); }
  else if (b.action === 'cancel') { if (!(await one(env, "update j_asks set status = 'cancelled', updated = ? where id = ? and status in ('open', 'taken', 'info') returning id", now, id))) fail(409, 'Ya está cerrada.'); await step(env, id, 'user', 'cancelled').run(); if (a.judge) await tools.notify(env, a.judge, `La consulta nº ${id} se ha retirado.`); }
  else if (b.action === 'rate') { if (a.status !== 'answered') fail(409, 'Todavía no hay respuesta.'); await run(env, 'update j_asks set useful = ? where id = ?', b.useful ? 1 : 0, id); }
  else fail(400, 'Acción desconocida.'); return json({ ok: true });
}
async function panel(env, me, url) {
  const j = await need(env, me), s = url.searchParams.get('state'), w = { open: ["a.status = 'open' and a.user_id <> ?", [me.id]], busy: ["a.status in ('taken', 'info') and a.judge <> ? and a.user_id <> ?", [me.id, me.id]], mine: ["a.status in ('taken', 'info') and a.judge = ?", [me.id]], done: ["a.status = 'answered' and a.judge = ?", [me.id]], second: ["a.status in ('taken', 'info') and a.user_id <> ? and a.judge <> ? and exists(select 1 from j_seconds s where s.ask_id = a.id and s.replied is null and (s.target is null or s.target = ?))", [me.id, me.id, me.id]] }[s] ?? fail(400, 'Lista no válida.');
  const [list, n] = await Promise.all([many(env, `${ROW} where ${w[0]} order by a.${s === 'done' ? 'answered desc' : 'created'} limit 100`, ...w[1]), one(env, "select coalesce(sum(status = 'open' and user_id <> ?), 0) as open, coalesce(sum(status in ('taken', 'info') and judge = ?), 0) as mine, coalesce(sum(status = 'answered' and judge = ?), 0) as done, (select count(distinct s.ask_id) from j_seconds s join j_asks a on a.id = s.ask_id where s.replied is null and a.status in ('taken', 'info') and a.user_id <> ? and a.judge <> ? and (s.target is null or s.target = ?)) as second from j_asks", me.id, me.id, me.id, me.id, me.id, me.id)]);
  return json({ me: j, counts: n, list: list.map((a) => { const x = full(a); return { ...x, verdict: '', explain: '', bases: [], yours: a.judge === me.id }; }) });
}
const seconds = async (env, id, me) => (await many(env, 'select s.id, s.note, s.reply, s.ts, s.replied, s.target, s.judge, s.replied_by, p.username as byName, t.username as toName from j_seconds s left join c_profiles p on p.user_id = s.replied_by left join c_profiles t on t.user_id = s.target where s.ask_id = ? order by s.id', id)).map(({ target, judge, replied_by, ...s }) => ({ ...s, forMe: judge !== me.id && !s.replied && (!target || target === me.id) }));
async function caseView(env, me, id) {
  await need(env, me); const a = await one(env, ROW + ' where a.id = ?', id); if (!a || a.user_id === me.id) fail(404, a ? 'Es tu propia consulta: la responde otro juez.' : 'Esa consulta no existe.');
  const s = await seconds(env, id, me), yours = a.judge === me.id, helper = s.some((x) => x.forMe || x.byName); if (!yours && a.status !== 'open' && !helper) return json({ busy: true, id, by: a.judgeName });
  return json({ ask: { ...full(a), yours }, steps: await steps(env, id), seconds: s });
}
async function caseAct(env, me, id, b, tools) {
  await need(env, me); const now = Date.now(), a = await one(env, 'select * from j_asks where id = ?', id), plazo = async () => now + (await setting(env, 'plazo', 24)) * HOUR; if (!a || a.user_id === me.id) fail(404, 'Esa consulta no existe.');
  if (b.action === 'take') { const r = await one(env, "update j_asks set status = 'taken', judge = ?, due = ?, updated = ? where id = ? and status = 'open' returning id", me.id, await plazo(), now, id); if (!r) fail(409, 'Otro juez la ha aceptado antes.'); await step(env, id, 'judge', 'taken').run(); await tools.notify(env, a.user_id, `Un juez ya está con tu consulta nº ${id}.`); return json({ ok: true }); }
  if (b.action === 'second') { const s = await one(env, 'select * from j_seconds where id = ? and ask_id = ?', int(b.second, 1, 1e12), id); const t = clean(b.reply, 3000); if (!s || s.judge === me.id || (s.target && s.target !== me.id)) fail(404, 'Esa petición no existe.'); if (t.length < 10) fail(400, 'Escribe tu opinión.'); if (!(await one(env, 'update j_seconds set reply = ?, replied_by = ?, replied = ? where id = ? and replied is null returning id', t, me.id, now, s.id))) fail(409, 'Ya se ha respondido.'); await tools.notify(env, s.judge, `Ya tienes la segunda opinión de la consulta nº ${id}.`); return json({ ok: true }); }
  if (a.judge !== me.id) fail(403, 'Esta consulta la lleva otro juez.');
  const open = ['taken', 'info'].includes(a.status);
  if (b.action === 'release' && open) { await env.DB.batch([q(env, "update j_asks set status = 'open', judge = null, due = null, updated = ? where id = ? and judge = ?", now, id, me.id), step(env, id, 'judge', 'released')]); await call(env, `La consulta nº ${id} vuelve a estar disponible para jueces.`, [me.id, a.user_id], now); }
  else if (b.action === 'info' && a.status === 'taken') { const t = clean(b.text, 1000); if (t.length < 5) fail(400, 'Escribe qué necesitas saber.'); await env.DB.batch([q(env, "update j_asks set status = 'info', due = null, updated = ? where id = ? and status = 'taken'", now, id), step(env, id, 'judge', 'info', t)]); await tools.notify(env, a.user_id, `El juez necesita más información para tu consulta nº ${id}.`); }
  else if (b.action === 'askSecond' && open) { const note = clean(b.note, 2000); if (note.length < 5) fail(400, 'Escribe tu interpretación o tu duda.'); if ((await one(env, 'select count(*) as n from j_seconds where ask_id = ? and replied is null', id)).n >= 3) fail(409, 'Ya hay tres peticiones sin responder.'); await run(env, 'insert into j_seconds(ask_id, judge, note, ts) values(?,?,?,?)', id, me.id, note, now); /* Va a todos los demás: elegir a uno permitiría deducir quién pregunta cuando también es juez. */ await call(env, `Se pide una segunda opinión en la consulta nº ${id}.`, [me.id, a.user_id], now); }
  else if (b.action === 'answer' && (open || a.status === 'answered')) {
    const verdict = clean(b.verdict, 1500), explain = clean(b.explain, 6000), bases = (Array.isArray(b.bases) ? b.bases : []).slice(0, 15).map((x) => ({ kind: BASES.includes(x?.kind) ? x.kind : fail(400, 'Fundamento no válido.'), ref: clean(x.ref, 200), text: clean(x.text, 800), url: /^https:\/\/([\w-]+\.)*(yugioh-card\.com|konami\.(com|net))\//.test(x.url ?? '') ? clean(x.url, 300) : '' }));
    if (verdict.length < 10) fail(400, 'Falta el veredicto.'); if (explain.length < 20) fail(400, 'Falta la explicación paso a paso.'); if (bases.some((x) => x.ref.length < 3)) fail(400, 'Cada fundamento necesita su referencia.'); if (!bases.length && b.nosource !== true) fail(400, 'Añade los fundamentos o indica que no hay fuente oficial directa.');
    const again = a.status === 'answered'; await env.DB.batch([q(env, "update j_asks set status = 'answered', verdict = ?, explain = ?, bases = ?, nosource = ?, answered = coalesce(answered, ?), edited = ?, due = null, updated = ? where id = ? and judge = ?", verdict, explain, JSON.stringify(bases), b.nosource ? 1 : 0, now, again ? now : null, now, id, me.id), step(env, id, 'judge', again ? 'corrected' : 'answered', again ? a.verdict : '')]);
    await tools.notify(env, a.user_id, again ? `El juez ha corregido la respuesta a tu consulta nº ${id}.` : `Tu consulta nº ${id} ya tiene respuesta.`);
  } else fail(409, 'La consulta ya no está en ese punto.'); return json({ ok: true });
}
export const judges = safe(async (request, env, me, tools) => {
    const url = new URL(request.url), path = url.pathname.slice('/api/j/'.length), post = request.method === 'POST', b = post ? parse((await request.text()).slice(0, 40000), {}) : {}; let m; await releaseLate(env);
    if (path === 'home' && !post) return json({ judge: await judgeOf(env, me.id), list: (await many(env, ROW + ' where a.user_id = ? order by a.id desc limit 100', me.id)).map(full), hours: await setting(env, 'plazo', 24), available: (await one(env, `select count(*) as n from ${JUDGES} and coalesce(j.available, 1) = 1 and b.user_id <> ?`, me.id)).n });
    if (path === 'asks' && post) return ask(env, me, b, tools);
    if ((m = path.match(/^asks\/(\d+)$/))) { if (post) return mine(env, me, Number(m[1]), b, tools); const a = await one(env, ROW + ' where a.id = ? and a.user_id = ?', Number(m[1]), me.id); return a ? json({ ask: full(a), steps: await steps(env, a.id) }) : fail(404, 'Esa consulta no existe.'); }
    if (path === 'panel' && !post) return panel(env, me, url);
    if (path === 'available' && post) { await need(env, me); await run(env, 'insert into j_judges(user_id, available, updated) values(?,?,?) on conflict(user_id) do update set available = excluded.available, updated = excluded.updated', me.id, b.on ? 1 : 0, Date.now()); return json({ ok: true }); }
    if ((m = path.match(/^cases\/(\d+)$/))) return post ? caseAct(env, me, Number(m[1]), b, tools) : caseView(env, me, Number(m[1]));
    fail(404, 'No existe.');
});
/** Solo el propietario. Puede retirar una consulta o vetar a su autor sin que se le muestre quién es. */
export const judgesAdmin = safe(async (request, env, me, tools) => {
    if (request.method === 'POST') {
      const b = parse((await request.text()).slice(0, 4000), {}), reason = clean(b.reason, 300);
      if (b.action === 'config') { const h = int(b.hours, 1, 240), n = int(b.open, 1, 50); if (!h || !n) fail(400, 'Valores no válidos.'); for (const [k, v] of [['plazo', h], ['abiertas', n]]) await run(env, 'insert into settings(k, v) values(?,?) on conflict(k) do update set v = excluded.v', 'jueces:' + k, String(v)); await tools.log(env, me.name, '', 'jueces', `plazo ${h} h, ${n} abiertas`); }
      else if (b.action === 'level') { const j = await judgeOf(env, String(b.user)), level = ['oficial', 'verificado'].includes(b.level) ? b.level : fail(400, 'Nivel no válido.'); if (!j) fail(404, 'No es juez verificado.'); await run(env, 'insert into j_judges(user_id, level, updated) values(?,?,?) on conflict(user_id) do update set level = excluded.level, updated = excluded.updated', j.id, level, Date.now()); await tools.notify(env, j.id, level === 'oficial' ? 'Tu perfil muestra ahora «Juez oficial con certificación comprobada».' : 'Tu perfil muestra «Juez verificado por DUEL OPTIMIZER».'); await tools.log(env, me.name, String(b.name ?? ''), 'jueces', 'nivel: ' + level, j.level); }
      else if (b.action === 'unban') { await run(env, 'delete from j_bans where user_id = ?', String(b.user)); await tools.log(env, me.name, '', 'jueces', 'veto retirado'); }
      else { const a = await one(env, 'select * from j_asks where id = ?', int(b.ask, 1, 1e12)); if (!a) fail(404, 'Esa consulta no existe.'); if (!reason) fail(400, 'Escribe el motivo.');
        if (b.action === 'release') { await env.DB.batch([q(env, "update j_asks set status = 'open', judge = null, due = null where id = ? and status in ('taken', 'info')", a.id), step(env, a.id, 'system', 'released')]); }
        else if (b.action === 'remove') { await env.DB.batch([q(env, "update j_asks set status = 'removed', updated = ? where id = ?", Date.now(), a.id), step(env, a.id, 'system', 'removed', reason)]); await tools.notify(env, a.user_id, `La consulta nº ${a.id} se ha retirado. Motivo: ${reason}`); }
        else if (b.action === 'ban') { await run(env, 'insert or replace into j_bans(user_id, reason, ts) values(?,?,?)', a.user_id, reason, Date.now()); await tools.notify(env, a.user_id, `Ya no puedes enviar consultas a jueces. Motivo: ${reason}`); }
        else fail(400, 'Acción desconocida.'); await tools.log(env, me.name, '', 'jueces', `${b.action} consulta ${a.id}`, '', reason); }
    }
    await releaseLate(env);
    return json({ hours: await setting(env, 'plazo', 24), open: await setting(env, 'abiertas', 5), counts: await many(env, 'select status, count(*) as n from j_asks group by status'), judges: await many(env, `select b.user_id as id, u.name as email, p.username as name, coalesce(j.level, 'verificado') as level, coalesce(j.available, 1) as available, (select count(*) from j_asks a where a.judge = b.user_id and a.status = 'answered') as answered, (select count(*) from j_asks a where a.judge = b.user_id and a.useful = 1) as useful from ${JUDGES.replace('left join j_judges', 'left join c_profiles p on p.user_id = b.user_id left join j_judges')} order by answered desc`), asks: (await many(env, ROW + ' order by a.id desc limit 60')).map(full), bans: await many(env, 'select b.user_id as id, b.reason, b.ts, p.username as name from j_bans b left join c_profiles p on p.user_id = b.user_id order by b.ts desc') });
});
export const forgetJudge = (id) => [['delete from j_steps where ask_id in (select id from j_asks where user_id = ?)', id], ['delete from j_seconds where ask_id in (select id from j_asks where user_id = ?)', id], ['delete from j_asks where user_id = ?', id], ["update j_asks set status = 'open', judge = null, due = null where judge = ? and status in ('taken', 'info')", id], ['update j_asks set judge = null where judge = ?', id], ["update j_seconds set judge = '' where judge = ?", id], ['update j_seconds set replied_by = null where replied_by = ?', id], ['delete from j_seconds where target = ? and replied is null', id], ['delete from j_judges where user_id = ?', id], ['delete from j_bans where user_id = ?', id]];
