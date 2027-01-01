// Datos del juego: qué versión del catálogo se sirve y qué lista de prohibidas está en vigor.
// Lo llama el reloj de Cloudflare cada hora; nadie tiene que abrir nada.
import { OFFICIAL, PAGE, compare, readOfficial } from './banlist.js';
const HOUR = 3600000, json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }), parse = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };
const read = async (env, k) => parse((await env.DB.prepare('select v from settings where k = ?').bind('datos:' + k).first())?.v, null);
const write = (env, k, v) => env.DB.prepare('insert into settings(k, v) values(?,?) on conflict(k) do update set v = excluded.v').bind('datos:' + k, JSON.stringify(v));
/** La rama «datos» vive en el mismo repositorio que la app. */
const repo = (env) => env.SRC_BASE.match(/^https:\/\/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+/)?.[0];
let memo = { at: 0, base: '', src: '' };
/** Carpeta de la que salen catálogo e impresiones: la versión adoptada o la que trae la app. */
export async function dataBase(env) {
  if (Date.now() - memo.at > 60000 || memo.src !== env.SRC_BASE) { const now = await read(env, 'version'); memo = { at: Date.now(), src: env.SRC_BASE, base: now?.commit && repo(env) ? `${repo(env)}/${now.commit}/data` : env.SRC_BASE + '/data' }; }
  return memo.base;
}
export async function banFile(env) { const b = await read(env, 'lista'), s = await read(env, 'estado'); return json(b ? { date: b.date, source: PAGE, region: 'TCG Europa', found: b.found, checked: b.checked, ok: !s?.lista?.error, error: s?.lista?.error ?? '', limits: b.limits } : null); }
const today = (now) => new Date(now).toISOString().slice(0, 10);
const pretty = (d) => d.split('-').reverse().join('/');

async function banlist(env, now, tools) {
  const r = await fetch(OFFICIAL, { headers: { accept: 'application/json', 'user-agent': 'DUEL OPTIMIZER (comprobación de lista TCG)' } }); if (!r.ok) throw new Error('la web de Konami responde ' + r.status);
  const next = readOfficial(await r.json()), old = await read(env, 'lista'), d = compare(old, next); if (d.error) throw new Error(d.error);
  if (next.date > today(now)) { const wait = await read(env, 'proxima'); if (wait?.date !== next.date) { await env.DB.batch([write(env, 'proxima', { ...next, found: now })]); await everyone(env, now, `Konami ha publicado una nueva lista TCG. Entra en vigor el ${pretty(next.date)}; hasta entonces sigue la actual.`); } return { wait: next.date }; }
  await adopt(env, now, next, old, d.changes, tools); return { date: next.date, changes: d.changes.length };
}
async function adopt(env, now, next, old, changes, tools) {
  const fresh = !old || old.date !== next.date || changes.length, row = { date: next.date, limits: next.limits, names: next.names, found: fresh ? now : old.found, checked: now };
  await env.DB.batch([write(env, 'lista', row), ...(fresh && old ? [write(env, 'lista_anterior', old)] : [])]);
  if (fresh && old) { await tools.log(env, 'sistema', '', 'datos', `lista TCG ${next.date}: ${changes.length} cambios`, old.date); await everyone(env, now, `Ya está en vigor la lista TCG del ${pretty(next.date)}, con ${changes.length} cambio(s). Abre tus mazos para ver si siguen siendo legales.`); }
}
const everyone = (env, now, text) => env.DB.prepare("insert into notifications(user_id, ts, text, seen) select id, ?, ?, 0 from users where status = 'active' or role = 'owner'").bind(now, text).run();

async function catalog(env, now, tools) {
  const base = repo(env); if (!base) return { skip: true };
  const r = await fetch(`${base}/datos/estado.json?h=${Math.floor(now / HOUR)}`); if (!r.ok) throw new Error('no hay datos generados (' + r.status + ')');
  const e = await r.json(), have = await read(env, 'version'), stop = await read(env, 'fijada'), age = now - Date.parse(e.revisado ?? 0);
  const problem = e.error ? 'última generación: ' + e.error : !(age < 50 * HOUR) ? 'no se generan datos desde hace más de dos días' : e.aviso || '';
  if (!/^[0-9a-f]{40}$/.test(e.commit ?? '') || !/^[0-9a-f]{64}$/.test(e.sha256 ?? '') || have?.sha256 === e.sha256 || stop) return { problem, last: e.revisado };
  const m = await fetch(`${base}/${e.commit}/data/manifest.json`).then((x) => (x.ok ? x.json() : null)), p = await fetch(`${base}/${e.commit}/data/p-0.json`);
  if (m?.sha256 !== e.sha256 || m.cards !== e.cartas || !(m.cards > 13000) || !p.ok) throw new Error('la versión nueva está incompleta');
  const v = { commit: e.commit, sha256: e.sha256, version: e.version, cartas: e.cartas, impresiones: e.impresiones, lista: e.lista, fuente: e.fuente, cambios: e.cambios, adoptada: now }, past = (await read(env, 'historial')) ?? [];
  await env.DB.batch([write(env, 'version', v), write(env, 'historial', [v, ...past.filter((x) => x.sha256 !== v.sha256)].slice(0, 12))]); memo.at = 0;
  await tools.log(env, 'sistema', '', 'datos', `catálogo ${e.version}: ${e.cambios?.nuevas?.n ?? 0} nuevas, ${e.cambios?.cambiadas?.n ?? 0} cambiadas`, have?.version ?? '');
  return { adopted: e.version, problem, last: e.revisado };
}
/** Una parte que falla no impide la otra; siempre queda lo último válido y el motivo del fallo. */
export async function sync(env, tools, now = Date.now()) {
  const past = (await read(env, 'estado')) ?? {}, out = { ts: now };
  const wait = await read(env, 'proxima'); if (wait && wait.date <= today(now)) { const old = await read(env, 'lista'); if (!old || old.date < wait.date) await adopt(env, now, wait, old, compare(old, wait).changes, tools); await env.DB.prepare("delete from settings where k = 'datos:proxima'").run(); }
  for (const [k, f] of [['lista', banlist], ['catalogo', catalog]]) {
    try { const r = await f(env, now, tools); out[k] = { ok: r.problem ? past[k]?.ok ?? null : now, error: r.problem ?? '', fails: r.problem ? (past[k]?.fails ?? 0) + 1 : 0, last: r.last }; }
    catch (e) { out[k] = { ok: past[k]?.ok ?? null, error: String(e?.message ?? e).slice(0, 200), fails: (past[k]?.fails ?? 0) + 1, last: past[k]?.last }; }
  }
  await write(env, 'estado', out).run();
  // Solo se avisa si el fallo dura: un corte suelto se arregla solo en la siguiente vuelta.
  const bad = ['lista', 'catalogo'].filter((k) => out[k].fails >= 24 && out[k].fails % 72 === 24);
  if (bad.length) { const o = await env.DB.prepare("select id from users where role = 'owner'").first(); if (o) await tools.notify(env, o.id, `Las actualizaciones automáticas llevan un día fallando (${bad.map((k) => (k === 'lista' ? 'lista de prohibidas' : 'catálogo') + ': ' + out[k].error).join('; ')}). Se mantiene lo último válido.`); }
  return out;
}
/** Panel del propietario: estado, historial, volver atrás y pausar. */
export async function dataAdmin(request, env, me, tools) {
  if (request.method === 'POST') {
    const b = parse((await request.text()).slice(0, 2000), {});
    if (b.action === 'sync') { if (!(await tools.allow(env, 'datos:manual', 40))) return json({ error: 'Ya se ha comprobado muchas veces hoy.' }, 429); await sync(env, tools); await tools.log(env, me.name, '', 'datos', 'comprobación manual'); }
    else if (b.action === 'use') { const v = ((await read(env, 'historial')) ?? []).find((x) => x.sha256 === b.version); if (!v) return json({ error: 'Esa versión no está en el historial.' }, 404); const have = await read(env, 'version'); await env.DB.batch([write(env, 'version', v), write(env, 'fijada', { sha256: v.sha256, by: me.name, ts: Date.now() })]); memo.at = 0; await tools.log(env, me.name, '', 'datos', 'vuelta a la versión ' + v.version, have?.version ?? ''); }
    else if (b.action === 'resume') { await env.DB.prepare("delete from settings where k = 'datos:fijada'").run(); await tools.log(env, me.name, '', 'datos', 'actualizaciones reanudadas'); }
    else if (b.action === 'undoban') { const a = await read(env, 'lista_anterior'); if (!a) return json({ error: 'No hay lista anterior.' }, 404); await write(env, 'lista', a).run(); await tools.log(env, me.name, '', 'datos', 'lista TCG anterior ' + a.date); }
    else return json({ error: 'Acción desconocida.' }, 400);
  }
  const l = await read(env, 'lista'), w = await read(env, 'proxima'), a = await read(env, 'lista_anterior');
  return json({ state: await read(env, 'estado'), version: await read(env, 'version'), history: (await read(env, 'historial')) ?? [], fixed: await read(env, 'fijada'), list: l && { date: l.date, found: l.found, checked: l.checked, source: PAGE, n: [0, 1, 2].map((k) => Object.values(l.limits).filter((x) => x === k).length) }, next: w && { date: w.date, found: w.found }, before: a && { date: a.date } });
}
