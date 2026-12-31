// Worker independiente "duel-optimizer": archivos, imágenes, cuentas, sincronización e IA.
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', webmanifest: 'application/manifest+json' };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
// La derivación costosa (210.000 iteraciones) la hace el navegador; el plan gratuito limita la CPU del servidor.
async function derive(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 1000 }, key, 256));
}
const DAY = 86400000;

async function userOf(request, env) {
  const t = request.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!t) return null;
  const row = await env.DB.prepare('select user_id from sessions where token_hash = ? and expires > ?').bind(await sha(t), Date.now()).first();
  return row?.user_id ?? null;
}
/** Límite sencillo por clave y día. */
async function allow(env, key, max) {
  const k = `${key}:${Math.floor(Date.now() / DAY)}`;
  const row = await env.DB.prepare('insert into limits(k, n) values(?, 1) on conflict(k) do update set n = n + 1 returning n').bind(k).first();
  return row.n <= max;
}

async function api(request, env, path) {
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  const body = async () => { const t = await request.text(); if (t.length > 900000) throw new Error('grande'); return JSON.parse(t); };
  if ((path === '/api/register' || path === '/api/login') && request.method === 'POST') {
    if (!(await allow(env, 'auth:' + ip, 20))) return json({ error: 'Demasiados intentos. Prueba mañana.' }, 429);
    const { user, password } = await body();
    if (!/^[a-z0-9_.-]{3,30}$/i.test(user ?? '') || typeof password !== 'string' || password.length < 8 || password.length > 100)
      return json({ error: 'Usuario de 3 a 30 caracteres y contraseña de al menos 8.' }, 400);
    const name = user.toLowerCase();
    let row = await env.DB.prepare('select id, salt, hash from users where name = ?').bind(name).first();
    if (path === '/api/register') {
      if (row) return json({ error: 'Ese usuario ya existe.' }, 409);
      const salt = random(), id = random();
      await env.DB.prepare('insert into users(id, name, salt, hash) values(?,?,?,?)').bind(id, name, salt, await derive(password, salt)).run();
      row = { id };
    } else if (!row || (await derive(password, row.salt)) !== row.hash) return json({ error: 'Usuario o contraseña incorrectos.' }, 401);
    const token = random();
    await env.DB.prepare('insert into sessions(token_hash, user_id, expires) values(?,?,?)').bind(await sha(token), row.id, Date.now() + 90 * DAY).run();
    return json({ token, user: name });
  }
  const uid = await userOf(request, env);
  if (!uid) return json({ error: 'Inicia sesión.' }, 401);
  if (path === '/api/sync' && request.method === 'GET') {
    const row = await env.DB.prepare('select version, data from saves where user_id = ?').bind(uid).first();
    return json(row ? { version: row.version, data: JSON.parse(row.data) } : { version: 0, data: null });
  }
  if (path === '/api/sync' && request.method === 'PUT') {
    const { version, data } = await body();
    const cur = (await env.DB.prepare('select version from saves where user_id = ?').bind(uid).first())?.version ?? 0;
    if (version !== cur) return json({ error: 'conflicto', version: cur }, 409);
    await env.DB.prepare('insert into saves(user_id, version, data) values(?,?,?) on conflict(user_id) do update set version = excluded.version, data = excluded.data')
      .bind(uid, cur + 1, JSON.stringify(data)).run();
    return json({ version: cur + 1 });
  }
  if (path === '/api/ai' && request.method === 'POST') {
    if (!env.AI) return json({ error: 'La IA no está disponible.' }, 503);
    if (!(await allow(env, 'ai:' + uid, 15)) || !(await allow(env, 'ai:all', 60))) return json({ error: 'Límite diario de IA alcanzado.' }, 429);
    const { goal, deck, pool } = await body();
    const out = await env.AI.run(env.AI_MODEL ?? '@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
      max_tokens: 1500, temperature: 0.2,
      messages: [
        { role: 'system', content: 'Eres analista de Yu-Gi-Oh! TCG. Usa SOLO las cartas y textos dados. "add" debe ser un id de CANDIDATAS y "remove" un id de MAZO o null. Devuelve SOLO un array JSON de como máximo 6 objetos {remove, add, qty, reason, synergy, pros, cons, effect}, con los textos en español. No inventes combos ni efectos.' },
        { role: 'user', content: `OBJETIVO: ${String(goal).slice(0, 300)}\nMAZO:\n${String(deck).slice(0, 12000)}\nCANDIDATAS:\n${String(pool).slice(0, 12000)}` },
      ],
    });
    const text = typeof out.response === 'string' ? out.response : JSON.stringify(out.response ?? '');
    try { return json({ changes: JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1)) }); }
    catch { return json({ error: 'La IA no devolvió una respuesta válida. Inténtalo de nuevo.' }, 502); }
  }
  return json({ error: 'No existe.' }, 404);
}

/** Cada imagen se descarga una sola vez de la fuente y se guarda en D1 (almacenamiento propio). */
async function image(env, id) {
  const headers = { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000' };
  const row = await env.DB.prepare('select body from images where id = ?').bind(id).first();
  if (row) return new Response(new Uint8Array(row.body), { headers });
  if (!(await allow(env, 'img:all', 5000))) return new Response('Límite diario', { status: 429 });
  const r = await fetch(`https://images.ygoprodeck.com/images/cards_small/${id}.jpg`);
  if (!r.ok) return new Response('No encontrada', { status: 404, headers: { 'cache-control': 'public, max-age=86400' } });
  const bytes = await r.arrayBuffer();
  if (bytes.byteLength < 500000) await env.DB.prepare('insert or ignore into images(id, body) values(?,?)').bind(id, bytes).run();
  return new Response(bytes, { headers });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    try {
      if (path.startsWith('/api/')) return await api(request, env, path);
      const m = path.match(/^\/img\/(\d{1,10})\.jpg$/);
      if (m) return await image(env, Number(m[1]));
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('No permitido', { status: 405 });
      const file = path === '/' ? '/index.html' : path;
      if (!/^\/(data\/)?[\w.-]+$/.test(file)) return new Response('No encontrado', { status: 404 });
      const r = await fetch(env.SRC_BASE + file, { cf: { cacheEverything: true, cacheTtl: 300 } });
      if (!r.ok) return new Response('No encontrado', { status: 404 });
      return new Response(r.body, { headers: { 'content-type': TYPES[file.split('.').pop()] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' } });
    } catch {
      return json({ error: 'Error del servidor.' }, 500);
    }
  },
};
