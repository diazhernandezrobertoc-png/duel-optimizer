// La app compilada servida por el Worker real (con SQLite) en un móvil emulado.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), assert = require('assert');
const { DatabaseSync } = require('node:sqlite');
(async () => {
  const worker = (await import('../server/worker.js')).default;
  const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync('server/schema.sql', 'utf8') + fs.readFileSync('server/community.sql', 'utf8') + fs.readFileSync('server/market.sql', 'utf8') + fs.readFileSync('server/tiendas.sql', 'utf8') + fs.readFileSync('server/comunidad2.sql', 'utf8') + fs.readFileSync('server/seguridad.sql', 'utf8') + fs.readFileSync('server/retos.sql', 'utf8') + fs.readFileSync('server/solicitudes.sql', 'utf8'));
  const DB = { prepare: (q) => { let a = []; const s = { bind: (...x) => { a = x.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v)); return s; }, first: async () => db.prepare(q).get(...a) ?? null, all: async () => ({ results: db.prepare(q).all(...a) }), run: async () => db.prepare(q).run(...a), now: () => ({ results: db.prepare(q).all(...a) }) }; return s; }, batch: async (l) => { const o = []; db.exec('begin'); try { for (const x of l) o.push(x.now()); db.exec('commit'); } catch (e) { db.exec('rollback'); throw e; } return o; } };
  let pool;
  const env = { DB, TURNSTILE_SITEKEY: 'prueba', TURNSTILE_SECRET: 'prueba', SRC_BASE: 'https://src.test', OWNER_CODE_HASH: require('crypto').createHash('sha256').update('CODIGO').digest('hex'), AI: { run: async (_m, x) => { pool = x.messages[1].content.split('CANDIDATAS:\n')[1].split('\n')[0].split(' | ')[0]; return { response: JSON.stringify([{ add: +pool, remove: null, qty: 1, reason: 'PRUEBA' }]) }; } } };
  const types = { jpg: 'image/jpeg' };
  // La fuente (GitHub) se sustituye por la carpeta dist; las imágenes externas no están disponibles aquí.
  global.fetch = async (u) => { u = String(u); if (u.includes('siteverify')) return new Response('{"success":true}'); if (!u.startsWith('https://src.test')) return new Response('', { status: 404 });
    const f = 'dist' + new URL(u).pathname; return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 }); };
  const srv = http.createServer(async (q, r) => { const chunks = []; for await (const c of q) chunks.push(c);
    const res = await worker.fetch(new Request('http://localhost:8124' + q.url, { method: q.method, headers: q.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), env);
    r.writeHead(res.status, Object.fromEntries(res.headers)); r.end(Buffer.from(await res.arrayBuffer())); }).listen(8124);
  const b = await chromium.launch(), dev = { ...devices['iPhone 13'], defaultBrowserType: undefined };
  const csp = [];
  const page = async () => { const ctx = await b.newContext({ ...dev }); await ctx.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.turnstile={render:(el,o)=>{el.textContent='No soy un robot';setTimeout(()=>o.callback('ok'),50);return 1},remove(){}}" })); const p = await ctx.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); p.on('console', (m) => /Content Security Policy/i.test(m.text()) && csp.push(m.text())); p.on('dialog', (d) => d.accept()); await p.goto('http://localhost:8124/#/entrar'); await p.getByRole('heading', { name: 'Inicia sesión' }).waitFor(); return p; };
  const signup = async (p, mail, code) => { await p.getByRole('button', { name: 'Crear cuenta' }).click(); await p.getByLabel('Correo o usuario anterior').fill(mail); await p.getByLabel('Contraseña (mínimo 8)').fill('clave-segura');
    if (code) { await p.getByRole('button', { name: 'Soy el propietario' }).click(); await p.getByLabel('Código de propietario').fill(code); } await p.getByRole('button', { name: 'Registrarme' }).click(); };
  const enter = async (p) => { await p.getByText('Herramientas').waitFor(); await p.locator('nav').getByRole('button', { name: 'Mazo' }).click(); await p.getByPlaceholder('Buscar carta por nombre…').waitFor(); await p.getByText('Descargando catálogo…').waitFor({ state: 'detached' }); };
  const p = await page(); await p.screenshot({ path: '/tmp/login.png' }); await signup(p, 'dueno@prueba.com', 'CODIGO'); await p.getByText('Herramientas').waitFor(); await p.screenshot({ path: '/tmp/home.png', fullPage: true }); await p.locator('header').getByRole('button', { name: 'Mi perfil' }).click(); await p.getByLabel('Saludo').fill('A por el duelo'); await p.getByLabel('Cómo quieres que te llame').fill('Campeón'); await p.getByRole('button', { name: 'Guardar saludo' }).click(); await p.getByText('Saludo guardado.').waitFor(); await p.screenshot({ path: '/tmp/greet.png' });
  await p.locator('nav').getByRole('button', { name: 'Inicio' }).click(); await p.getByRole('heading', { name: 'Campeón' }).waitFor(); assert.strictEqual(await p.getByText('Personalizar saludo').count(), 0); await p.reload(); await p.getByRole('heading', { name: 'Campeón' }).waitFor(); await p.locator('nav').getByRole('button', { name: 'Mazo' }).click();
  const btn = (n) => p.getByRole('button', { name: n, exact: true }).first();
  const add = async (n, times) => { await p.getByPlaceholder('Buscar carta por nombre…').fill(n); const t = p.locator('.tile').filter({ has: p.getByRole('heading', { name: n, exact: true }) }).first();
    for (let i = 0; i < times; i++) await p.getByRole('button', { name: 'Añadir ' + n, exact: true }).click(); };
  const unused = async (t, times) => { for (let i = 0; i < times; i++) await t.getByRole('button', { name: '+ Añadir' }).click(); };
  for (const n of ['Mago Oscuro', 'Círculo de Magia Oscuro', 'Varita de Mago', 'Alma Eterna']) await add(n, 3);
  await p.getByText('MAIN 12/60').waitFor();
  await p.getByText('Crear un mazo a partir de cartas').click(); await p.getByPlaceholder('Elige hasta 4 cartas…').fill('Mago Oscuro'); await p.locator('.hit').first().click();
  await btn('Montar mazo').click(); await btn('Guardar como mazo nuevo').click(); await p.getByText('MAIN 40/60').waitFor(); await p.screenshot({ path: '/tmp/auto.png' });
  await p.locator('select[aria-label="Mazo"]').selectOption({ index: 1 }); await p.getByText('MAIN 12/60').waitFor(); await p.locator('nav').getByRole('button', { name: 'Mazo' }).click(); await p.screenshot({ path: '/tmp/build.png' });
  await p.getByPlaceholder('Buscar carta por nombre…').fill('Mago Oscuro'); await p.screenshot({ path: '/tmp/search.png' }); await p.getByPlaceholder('Buscar carta por nombre…').fill('');
  // YDK: exportar e importar
  const [dl] = await Promise.all([p.waitForEvent('download'), btn('Exportar YDK').click()]);
  const ydk = fs.readFileSync(await dl.path(), 'utf8'); assert(ydk.includes('46986414'), 'ydk');
  await p.locator('label:has-text("Importar YDK") input').setInputFiles({ name: 'copia.ydk', mimeType: 'text/plain', buffer: Buffer.from(ydk) });
  await p.getByText('MAIN 12/60').waitFor();
  await btn('Analizar').click(); await btn('Análisis').click(); await btn('Sugerir funciones').click(); await p.getByText('Consistencia', { exact: true }).waitFor();
  await p.screenshot({ path: '/tmp/ana.png' });
  await btn('Combos').click(); await p.getByText('Círculo de Magia Oscuro', { exact: false }).first().waitFor();
  await btn('Nuevo combo').click(); await p.getByPlaceholder('Añadir paso: busca la carta').fill('Mago Oscuro'); await p.locator('.hit').first().click(); await p.getByPlaceholder('Acción').fill('Invocar');
  await btn('Manos').click(); await btn('Simular').click(); await p.getByText(/Monte Carlo \(/).waitFor();
  // Colección: una ficha antigua se pasa a la nueva con su estado convertido.
  await p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('duel-optimizer', 1); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put([{ key: 'vieja', id: 46986414, code: 'LOB-EN005', rarity: 'Ultra Rare', lang: 'en', condition: 'EX', qty: 1, wanted: 0 }], 'coleccion'); t.oncomplete = ok; }; }));
  await btn('Colección').click(); await btn('Pasarlas ahora').click(); await p.getByText('1 ficha(s) añadidas.').waitFor(); await p.locator('.version', { hasText: 'LOB-EN005' }).locator('.cond', { hasText: 'Bien' }).waitFor(); await p.getByText('Tu colección anterior').waitFor({ state: 'detached' });
  await p.getByText('Faltan para «copia»: 11').click(); await btn('Pasar a la lista de compra').click();
  await btn('Lista de compra').click(); await p.getByText('2× Mago Oscuro').waitFor();
  await p.locator('header').getByRole('button', { name: 'Mi perfil' }).click(); await p.getByText('Todo guardado en la nube.').waitFor();
  await btn('Analizar').click(); await btn('Jugar').click(); const before = await p.locator('header select').first().inputValue(); const v = await p.locator('header select option', { hasText: 'Mazo de Mago' }).first().getAttribute('value'); await p.locator('header select').first().selectOption(v); await btn('Repartir mano').click();
  const want = p.getByRole('button', { name: /dame esas cartas/ }); if (await want.count()) await want.first().click();
  await p.getByText('Paso 1 de', { exact: false }).waitFor(); await btn('Siguiente').click(); await p.getByText('Para qué sirve cada carta').waitFor(); await p.screenshot({ path: '/tmp/play.png', fullPage: true });
  await p.getByRole('button', { name: /Voy segundo/ }).click(); await btn('Repartir mano').click(); await p.getByText('Antes y al empezar tu turno').waitFor(); await p.screenshot({ path: '/tmp/play2.png', fullPage: true });
  await btn('Probar 40 manos').click(); await p.getByText(/de 40 manos de prueba/).waitFor();
  // Relacionadas: por familias, con su motivo, y la flecha vuelve al sitio de antes.
  await p.locator('header select').first().selectOption(before); await p.locator('nav').getByRole('button', { name: 'Mazo' }).click(); await p.getByPlaceholder('Buscar carta por nombre…').fill('HÉROE Elemental Stratos');
  await p.getByRole('button', { name: 'Relacionadas con HÉROE Elemental Stratos', exact: true }).click(); await p.getByRole('heading', { name: 'Relacionadas con HÉROE Elemental Stratos' }).waitFor();
  const fam = await p.locator('.famhead b').allTextContents(); for (const f of ['HÉROE Elemental', 'HÉROE Visión', 'HÉROE del Destino']) assert(fam.includes(f), 'familia ' + f + ': ' + fam);
  await p.screenshot({ path: '/tmp/rel1.png' }); await p.locator('.famhead', { hasText: 'Otras cartas de apoyo' }).click(); const more = p.getByRole('button', { name: /^Ver más de Otras/ }); while (await more.count()) await more.click(); await p.getByRole('button', { name: 'Ver Fusión del Destino', exact: true }).click();
  await p.getByRole('dialog', { name: 'Fusión del Destino' }).waitFor(); await p.screenshot({ path: '/tmp/rel2.png' }); const ficha = p.getByRole('dialog', { name: 'Fusión del Destino' }); await ficha.getByRole('button', { name: '+ Añadir a mi colección' }).click(); await ficha.locator('.printrow').first().waitFor(); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/add1.png' }); await ficha.locator('.printrow').first().click(); await p.screenshot({ path: '/tmp/add2.png' }); await ficha.getByRole('button', { name: 'Añadir a mi colección', exact: true }).click(); await ficha.getByText('Añadida: 1 × Fusión del Destino.').waitFor(); await ficha.getByText('Tienes 1 en tu colección.').waitFor(); await p.screenshot({ path: '/tmp/add3.png' }); await p.getByRole('dialog').getByRole('button', { name: 'Cartas relacionadas' }).click(); await p.getByRole('heading', { name: 'Relacionadas con Fusión del Destino' }).waitFor();
  const volver = p.locator('header').getByRole('button', { name: 'Volver' }), at = await volver.boundingBox(); assert(at.x < 30 && at.y < 60, 'flecha arriba a la izquierda'); await volver.click(); await p.getByRole('heading', { name: 'Relacionadas con HÉROE Elemental Stratos' }).waitFor(); await volver.click(); await p.getByPlaceholder('Buscar carta por nombre…').waitFor();
  await btn('Analizar').click(); await btn('Consejos').click(); await p.getByText('Conviene añadir').waitFor(); await p.locator('.advice.add').first().getByRole('button', { name: 'Añadir' }).click(); await p.getByText('Añadida:', { exact: false }).waitFor(); const main13 = (await p.locator('.counts span').first().textContent()).trim(); assert(!main13.startsWith('MAIN 12'), main13); await p.screenshot({ path: '/tmp/adv.png' });
  await btn('Más').click(); await btn('Meta').click(); await btn('Guardar').click(); await p.getByText('Faltan torneo', { exact: false }).waitFor();
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scroll horizontal');
  // Segundo dispositivo del propietario: entra y baja los datos
  const q = await page(); await q.getByLabel('Correo o usuario anterior').fill('dueno@prueba.com'); await q.getByLabel('Contraseña (mínimo 8)').fill('clave-segura'); await q.getByRole('button', { name: 'Entrar' }).click(); await enter(q);
  await q.locator('header').getByRole('button', { name: 'Mi perfil' }).click();
  // Sin pulsar nada: los mazos del primer dispositivo ya están, y lo que se cambia aquí llega al otro.
  await q.locator('nav').getByRole('button', { name: 'Mazo' }).click(); await q.locator('header select option', { hasText: 'copia' }).first().waitFor({ state: 'attached' });
  await q.locator('header select').first().selectOption({ label: 'copia' }); await q.getByText(main13).waitFor(); // incluye la carta añadida después desde «Consejos»
  await q.getByRole('button', { name: 'Nuevo', exact: true }).click(); await q.getByLabel('Nombre del mazo').fill('Desde el segundo');
  await q.locator('header').getByRole('button', { name: 'Mi perfil' }).click(); await q.getByText('Todo guardado en la nube.').waitFor();
  await p.reload(); await p.getByText('Herramientas').waitFor(); await p.locator('nav').getByRole('button', { name: 'Mazo' }).click(); await p.locator('header select option', { hasText: 'Desde el segundo' }).waitFor({ state: 'attached' });
  // Código de recuperación: se crea en el perfil y sirve para entrar con una contraseña nueva.
  await q.getByPlaceholder('Tu contraseña actual').fill('clave-segura'); await q.getByRole('button', { name: 'Crear código' }).click();
  const rec = await q.locator('.code').textContent();
  const z = await page(); await z.getByRole('button', { name: 'He olvidado mi contraseña' }).click(); await z.getByLabel('Correo o usuario anterior').fill('dueno@prueba.com'); await z.getByLabel('Código de recuperación').fill(rec); await z.getByLabel('Contraseña nueva (mínimo 8)').fill('clave-nueva-2'); await z.getByRole('button', { name: 'Cambiar y entrar' }).click(); await z.getByText('Herramientas').waitFor();
  await p.reload(); await p.getByRole('link', { name: 'Iniciar sesión' }).first().click(); await p.getByRole('heading', { name: 'Inicia sesión' }).waitFor(); await p.getByLabel('Correo o usuario anterior').fill('dueno@prueba.com'); await p.getByLabel('Contraseña (mínimo 8)').fill('clave-nueva-2'); await p.getByRole('button', { name: 'Entrar' }).click(); await p.getByText('Herramientas').waitFor();
  // Usuario nuevo: entra solo; después caducado, renovado y suspendido
  const u = await page(); await signup(u, 'amigo@prueba.com'); await u.getByText('Herramientas').waitFor(); // registro libre: entra sin aprobación
  await p.locator('nav').getByRole('button', { name: 'Inicio' }).click(); await p.getByRole('button', { name: /^Administración/ }).click();
  await btn('Actualizar').click(); await p.locator('details.user', { hasText: 'amigo@prueba.com' }).waitFor();
  assert.strictEqual(await u.getByRole('button', { name: /^Administración/ }).count(), 0);
  assert.strictEqual(await u.evaluate(async () => (await fetch('api/admin/users')).status), 403);
  assert.strictEqual(await u.evaluate(async () => (await fetch('api/claude')).status), 403);
  db.prepare("update users set expires = ? where name = 'amigo@prueba.com'").run(Date.now() - 1000);
  await u.reload(); await u.getByText('Tu acceso ha caducado').waitFor(); await u.screenshot({ path: '/tmp/expired.png' });
  assert.strictEqual(await u.evaluate(async () => (await fetch('data/catalog.json')).status), 403);
  const row = async (filter) => { await p.locator('.stats').getByRole('button', { name: filter }).click().catch(async () => btn(filter).click()); const c = p.locator('details.user', { hasText: 'amigo@prueba.com' }); await c.waitFor(); if (!(await c.getAttribute('open') !== null)) await c.locator('summary').click(); return c; };
  await btn('Actualizar').click(); await (await row(/Caducados/)).getByRole('button', { name: '3 meses' }).click();
  await u.getByRole('button', { name: 'Comprobar de nuevo' }).click(); await u.getByText('Herramientas').waitFor();
  const act = await row(/Activos/); await p.screenshot({ path: '/tmp/admin.png', fullPage: true }); await act.getByRole('button', { name: 'Suspender' }).click(); await p.locator('.stats').getByRole('button', { name: /Suspendidos/ }).click(); await p.locator('details.user', { hasText: 'amigo@prueba.com' }).waitFor();
  await u.reload(); await u.getByText('Acceso suspendido').waitFor();
  await btn('Claude IA').click(); await p.getByText('Falta conectarlo').waitFor(); await p.screenshot({ path: '/tmp/claude.png' });
  await btn('Actividad').click(); await p.getByText('dueno@prueba.com · suspend', { exact: false }).first().waitFor();
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scroll horizontal admin');
  // Portada, candados, novedades y páginas legales.
  await btn('Novedades').click(); await p.getByLabel('Título').fill('Nueva portada'); await p.getByLabel('Texto').fill('Ya puedes ver todas las secciones.');
  await p.locator('input[type=file]').setInputFiles('public/brand-social.jpg'); await p.locator('img.preview').waitFor(); await p.getByRole('checkbox', { name: /Fijar/ }).check();
  await btn('Publicar').click(); await p.getByText('Publicada: ya la ve cualquiera.').waitFor();
  await p.getByLabel('Título').fill('Secreto en borrador'); await btn('Guardar borrador').click(); await p.getByText('Guardado como borrador.').waitFor();
  await btn('Ajustes').click(); await p.getByLabel('Titular de la plataforma (aparece en las páginas legales)').fill('Titular de prueba'); await p.getByLabel('Contacto público (correo o enlace)').fill('hola@prueba.com'); await btn('Guardar').click(); await p.getByText('Ajustes guardados.').waitFor();
  const visctx = await b.newContext({ ...dev }); await visctx.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback('ok'),50);return 1},remove(){}}" }));
  const vis = await visctx.newPage(); vis.errors = []; vis.on('pageerror', (e) => vis.errors.push(e.message)); vis.on('console', (m) => /Content Security Policy/i.test(m.text()) && csp.push(m.text()));
  await vis.goto('http://localhost:8124/'); await vis.getByRole('heading', { name: 'Tu mazo, afinado antes del duelo' }).waitFor();
  await vis.getByRole('heading', { name: 'Nueva portada' }).waitFor(); assert.strictEqual(await vis.getByText('Secreto en borrador').count(), 0);
  await vis.waitForFunction(() => [...document.images].filter((i) => i.getAttribute('loading') !== 'lazy').every((i) => i.complete && i.naturalWidth > 0));
  assert.strictEqual(await vis.locator('.block .art2 > i').count(), 8, 'ocho candados');
  for (const n of ['Creador de Mazos', 'AI Optimizer', 'Combo Lab', 'DUEL ARENA', 'Reglas y Jueces', 'Comunidad', 'Torneos']) {
    await vis.locator('.block').filter({ has: vis.locator('b', { hasText: n }) }).click();
    const d = vis.getByRole('dialog', { name: n }); await d.waitFor(); await d.getByRole('link', { name: 'Iniciar sesión' }).waitFor(); await d.getByRole('link', { name: 'Crear cuenta gratis' }).waitFor();
    if (n === 'Comunidad') await vis.screenshot({ path: '/tmp/lock.png' });
    await d.getByRole('button', { name: 'Seguir mirando' }).click(); }
  assert.strictEqual(await vis.evaluate(async () => (await fetch('data/catalog.json')).status), 401);
  assert.strictEqual(await vis.evaluate(async () => (await fetch('api/c/state')).status), 401);
  assert.strictEqual(await vis.evaluate(async () => (await fetch('api/admin/news')).status), 401);
  await vis.getByRole('button', { name: 'Menú' }).click(); await vis.locator('.menu').getByRole('button', { name: 'Comunidad' }).click();
  await vis.locator('.foot').getByRole('link', { name: 'Política de privacidad' }).click(); const legal = vis.getByRole('dialog', { name: 'Política de privacidad' }); await legal.getByText('Titular de prueba').waitFor(); await legal.getByRole('link', { name: 'hola@prueba.com' }).first().waitFor(); await legal.getByRole('button', { name: '← Volver' }).click();
  for (const [w, h, n] of [[360, 760, 'movil'], [820, 1180, 'tablet'], [1440, 900, 'pc']]) { await vis.setViewportSize({ width: w, height: h }); await vis.waitForTimeout(250);
    assert(await vis.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scroll horizontal portada ' + w);
    const tops = await vis.evaluate(() => ['.top .brand', '.top .access', ...(innerWidth < 1000 ? ['.top .burger'] : [])].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.top + r.height / 2; }));
    assert(Math.max(...tops) - Math.min(...tops) < 12, 'cabecera en una sola línea a ' + w);
    for (const img of await vis.locator('img').all()) await img.scrollIntoViewIfNeeded().catch(() => {}); await vis.evaluate(() => window.scrollTo(0, 0)); await vis.waitForTimeout(300);
    await vis.screenshot({ path: `/tmp/portada-${n}.png` }); await vis.screenshot({ path: `/tmp/portada-${n}-full.png`, fullPage: true }); }
  await vis.setViewportSize({ width: 390, height: 664 });
  await vis.getByRole('link', { name: 'Crear cuenta gratis' }).first().click(); await vis.getByRole('heading', { name: 'Crea tu cuenta' }).waitFor();
  await vis.getByLabel('Correo o usuario anterior').fill('visita@prueba.com'); await vis.getByLabel('Contraseña (mínimo 8)').fill('clave-segura');
  await vis.getByRole('link', { name: 'condiciones de uso' }).click(); await vis.getByRole('dialog', { name: 'Condiciones de uso' }).getByRole('button', { name: '← Volver' }).click();
  assert.strictEqual(await vis.getByLabel('Correo o usuario anterior').inputValue(), 'visita@prueba.com', 'leer las condiciones no borra el formulario');
  await vis.getByRole('button', { name: 'Registrarme' }).click(); await vis.getByRole('heading', { name: 'visita' }).waitFor(); await vis.locator('#novedades').getByRole('button').first().click(); await vis.getByRole('heading', { name: 'Nueva portada' }).waitFor();
  assert.strictEqual(await vis.evaluate(() => location.hash), '');
  await vis.screenshot({ path: '/tmp/panel.png', fullPage: true });
  assert(await vis.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scroll horizontal panel');
  await vis.locator('.block').filter({ hasText: 'Reglas y Jueces' }).click(); await vis.getByLabel('Buscar reglas').waitFor(); await vis.locator('header').getByRole('button', { name: 'Volver' }).click();
  await vis.locator('.block').filter({ hasText: 'DUEL ARENA' }).click(); const ar = vis.getByRole('application', { name: 'DUEL ARENA' }); await ar.waitFor();
  const j1 = ar.getByRole('button', { name: 'Jugador 1', exact: true }), j2 = ar.getByRole('button', { name: 'Jugador 2', exact: true });
  const lp = async (j, n) => { await vis.waitForTimeout(750); assert.strictEqual(await j.locator('.lpbig').textContent(), String(n)); };
  const key = async (...ks) => { for (const k of ks) await ar.locator('.pad').getByRole('button', { name: k, exact: true }).click(); };
  const typed = () => ar.getByLabel('Cantidad marcada').textContent();
  await key('1', '000'); assert.strictEqual(await typed(), '1000'); await key('Restar'); await lp(j2, 7000); assert.strictEqual(await typed(), '0');
  await j1.click(); await key('2', '3', '5', '9'); await key('Borrar última cifra'); await key('0', 'Restar'); await lp(j1, 5650);
  await key('1', '5', '0', 'Sumar'); await lp(j1, 5800);
  await key('Mitad'); await lp(j1, 2900); await key('Deshacer'); await lp(j1, 5800);
  // Todo cabe sin desplazarse, en vertical y tumbada, en móviles pequeños y grandes.
  const fits = async (label) => { const bad = await vis.evaluate(() => { const W = innerWidth, H = innerHeight; return [...document.querySelectorAll('.ar .arbar button, .ar .du, .ar .pad button, .ar .artools button, .ar .lpbig')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1 || r.width < 28 || r.height < 28; }).map((e) => e.className + ' ' + e.textContent + ' ' + JSON.stringify(e.getBoundingClientRect())); }); assert.deepStrictEqual(bad, [], label);
    const over = await vis.evaluate(() => [...document.querySelectorAll('.du')].filter((d) => d.querySelector('.lpbig').scrollWidth > d.clientWidth + 1).length); assert.strictEqual(over, 0, 'LP desbordados ' + label); };
  for (const [w, h] of [[320, 568], [375, 667], [390, 664], [430, 932]]) { await vis.setViewportSize({ width: w, height: h }); await fits('vertical ' + w); if (w === 390) await vis.screenshot({ path: '/tmp/arena.png' }); }
  await vis.setViewportSize({ width: 390, height: 750 }); await ar.getByRole('button', { name: '⟳ Girar' }).click(); await vis.waitForTimeout(300); assert(await vis.locator('.ar.rot.wide').count(), 'girada');
  await fits('girada 390'); await vis.screenshot({ path: '/tmp/arena-girada.png' }); await key('5', '00', 'Restar'); await lp(j1, 5300); await key('Deshacer');
  await vis.evaluate(() => document.fullscreenElement && document.exitFullscreen()); await vis.setViewportSize({ width: 320, height: 568 }); await vis.waitForTimeout(200); await fits('girada 320');
  await ar.getByRole('button', { name: '⟳ Vertical' }).click();
  for (const [w, h] of [[568, 320], [844, 390], [1440, 900]]) { await vis.setViewportSize({ width: w, height: h }); await vis.waitForTimeout(200); await fits('apaisado ' + w); if (w === 844) await vis.screenshot({ path: '/tmp/arena-apaisada.png' }); }
  await vis.setViewportSize({ width: 390, height: 664 });
  await ar.locator('.turnbtn').click(); const turno = vis.getByRole('dialog', { name: /^Turno/ }); await turno.getByRole('button', { name: 'Terminar turno' }).click(); await vis.getByRole('dialog', { name: 'Turno 2 · Jugador 2' }).waitFor();
  await turno.getByRole('button', { name: 'Siguiente fase' }).click(); assert.strictEqual(await turno.locator('.phases button[aria-pressed=true] b').textContent(), 'Standby Phase'); await turno.getByRole('button', { name: 'Cerrar' }).click();
  await ar.getByRole('button', { name: /Dado$/ }).click(); await vis.getByRole('button', { name: 'Tirar dado' }).click(); assert(/[⚀-⚅]/.test(await vis.locator('.diebig').textContent())); await vis.getByRole('button', { name: 'Cerrar' }).click();
  await ar.getByRole('button', { name: /Tiempo$/ }).click(); await vis.getByRole('button', { name: 'Empezar', exact: true }).click(); await vis.waitForTimeout(2100); assert.notStrictEqual(await vis.locator('.clock').textContent(), '40:00'); await vis.getByRole('button', { name: 'Cerrar' }).click();
  await ar.getByRole('button', { name: /Opciones$/ }).click(); await vis.getByLabel('Nombre del contador').fill('Contador de hechizo'); await vis.getByRole('button', { name: 'Añadir', exact: true }).click(); await vis.getByRole('button', { name: 'Sumar a Contador de hechizo' }).click(); await vis.getByRole('button', { name: 'Cerrar' }).click();
  // La partida sigue ahí al cerrar y abrir.
  await vis.reload(); await vis.locator('.block').filter({ hasText: 'DUEL ARENA' }).click(); await lp(j1, 5800); await lp(j2, 7000); assert((await ar.locator('.turnbtn').textContent()).startsWith('Turno 2'));
  await key('9', '9', '9', '9', '9', 'Restar'); const fin = vis.getByRole('dialog', { name: 'Fin del duelo' }); await fin.getByRole('heading', { name: 'Gana Jugador 1' }).waitFor(); await fin.getByRole('button', { name: /Deshacer/ }).click(); await lp(j2, 7000);
  await ar.getByRole('button', { name: /Opciones$/ }).click(); await vis.getByRole('button', { name: 'Terminar y guardar' }).click(); await lp(j1, 8000);
  await ar.getByRole('button', { name: /Historial$/ }).click(); await vis.getByText('Duelos guardados (1)').waitFor(); await vis.getByText('Jugador 1 5800 — 7000 Jugador 2').waitFor(); await vis.getByRole('button', { name: 'Cerrar' }).click();
  await vis.waitForTimeout(3000); assert.strictEqual(await vis.evaluate(async () => (await (await fetch('api/sync')).json()).data.duelos.length), 1, 'el duelo se guarda en la nube');
  await ar.getByRole('button', { name: 'Salir de la arena' }).click();
  // Modalidades: la pide la persona, la concede el propietario y se puede borrar la cuenta.
  await vis.locator('header').getByRole('button', { name: 'Mi perfil' }).click(); await vis.getByLabel('Modalidad').selectOption('judge'); await vis.getByLabel('Cómo se puede comprobar').fill('Juez de nivel 1 en la tienda de mi barrio'); await vis.getByRole('button', { name: 'Enviar solicitud' }).click(); await vis.getByText('En revisión').waitFor(); await vis.screenshot({ path: '/tmp/mod1.png' });
  await p.locator('nav').getByRole('button', { name: 'Inicio' }).click(); await p.getByRole('button', { name: /^Administración/ }).click(); await btn('Solicitudes').click(); await btn('Verificar').click(); await p.getByText('Verificada').waitFor(); await p.screenshot({ path: '/tmp/mod2.png' });
  await vis.reload(); await vis.locator('header').getByRole('button', { name: 'Mi perfil' }).click(); await vis.locator('.tag.b-verified').waitFor();
  await vis.locator('nav').getByRole('button', { name: 'Inicio' }).click();
  await vis.locator('.block').filter({ hasText: 'Creador de Mazos' }).click(); await vis.getByPlaceholder('Buscar carta por nombre…').waitFor();
  await p.locator('nav').getByRole('button', { name: 'Mazo' }).click();
  assert.deepStrictEqual([...p.errors, ...q.errors, ...u.errors, ...vis.errors], []);
  // MERCADO: el propietario vende y la visita compra, de principio a fin.
  const wide = (x, l) => x.evaluate(() => document.documentElement.scrollWidth <= innerWidth).then((ok) => assert(ok, 'scroll horizontal ' + l));
  await p.locator('nav').getByRole('button', { name: 'Inicio' }).click(); await p.locator('.block', { hasText: 'Mercado' }).click(); await p.getByText('Todavía no hay anuncios').waitFor(); await p.screenshot({ path: '/tmp/m0.png' });
  await btn('Mi colección').click(); await p.getByLabel('Buscar carta para tu colección').fill('Mago Oscuro'); await p.locator('.pickcard').first().click(); await p.locator('.printrow').first().waitFor(); await p.screenshot({ path: '/tmp/m1.png' });
  await p.getByLabel('Rareza').selectOption('Ultra Rare'); await p.locator('.printrow').first().click(); for (let i = 0; i < 4; i++) await p.getByRole('button', { name: 'Más cantidad' }).click(); await btn('Añadir a mi colección').click(); await p.getByText('Añadida: 5 × Mago Oscuro.').waitFor();
  const ver = p.locator('.version').filter({ has: p.locator('output', { hasText: '5' }) }); await ver.getByRole('button', { name: 'Poner a la venta' }).click();
  if (await p.getByText('Antes de comprar o vender').count()) { if (await p.getByLabel('Nombre de usuario').count()) { await p.getByLabel('Nombre de usuario').fill('Campeon'); await p.locator('.setup2 button.gold').click(); } await btn('Lo acepto').click(); }
  await p.getByLabel('Precio por unidad').fill('3,50'); await p.getByRole('button', { name: 'Más cantidad a la venta' }).click(); await p.getByRole('button', { name: 'Más cantidad a la venta' }).click(); await ver.getByRole('button', { name: 'Regular' }).click(); await ver.screenshot({ path: '/tmp/m2.png' }); await btn('Publicar anuncio').click(); await p.getByText('Anuncio publicado.').waitFor(); await p.getByText('3 a 3,50 €', { exact: false }).waitFor(); await p.getByText('2 para ti', { exact: false }).waitFor(); await wide(p, 'colección'); await p.screenshot({ path: '/tmp/m3.png' });
  await vis.locator('nav').getByRole('button', { name: 'Inicio' }).click(); await vis.locator('.block', { hasText: 'Mercado' }).click(); await vis.locator('.offer').first().waitFor(); await vis.screenshot({ path: '/tmp/m4.png' }); await wide(vis, 'mercado');
  await vis.getByLabel('Buscar en el Mercado').fill('dark magician'); await vis.getByRole('button', { name: 'Buscar', exact: true }).click(); await vis.locator('.mfilters summary').click(); await vis.getByLabel('Estado mínimo').selectOption('4'); await vis.getByRole('button', { name: 'Aplicar' }).click(); await vis.getByText('No hay anuncios con esa búsqueda.').waitFor();
  await vis.locator('.mfilters summary').click(); await vis.screenshot({ path: '/tmp/m5.png' }); await vis.getByRole('button', { name: 'Quitar filtros' }).click(); await vis.locator('.offer').first().click(); await vis.getByText('Ofertas de esta versión').waitFor(); await vis.getByRole('button', { name: 'Comprar u ofertar' }).click();
  if (await vis.getByLabel('Nombre de usuario').count()) { await vis.getByLabel('Nombre de usuario').fill('Visita'); await vis.locator('.setup2 button.gold').click(); } await vis.getByRole('button', { name: 'Lo acepto' }).click();
  await vis.getByRole('button', { name: 'Hacer oferta' }).click(); await vis.getByLabel('Tu precio por unidad').fill('3'); await vis.getByRole('button', { name: 'Más cantidad' }).click(); await vis.screenshot({ path: '/tmp/m6.png' }); await vis.getByRole('button', { name: /^Ofrecer/ }).click(); await vis.getByText('Esperando la respuesta').waitFor();
  await btn('Operaciones').click(); await p.locator('.orderrow').first().click(); await btn('Contraoferta').click(); await p.getByLabel('Tu precio por unidad').fill('3,20'); await p.getByRole('button', { name: /^Enviar/ }).click(); await p.getByText('Esperando la respuesta').waitFor();
  await vis.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await vis.getByText('Te toca responder.').waitFor(); await vis.getByText('2 × 3,20 €').first().waitFor(); vis.removeAllListeners('dialog'); vis.on('dialog', (d) => d.accept()); await vis.getByRole('button', { name: 'Aceptar', exact: true }).click(); await vis.getByText('Aceptada: las unidades quedan reservadas.').waitFor(); await vis.screenshot({ path: '/tmp/m7.png', fullPage: true });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await btn('He entregado las cartas').click(); await p.getByText('Ya has confirmado.').waitFor(); await vis.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await vis.getByText('La otra persona ya ha confirmado.').waitFor(); await vis.getByRole('button', { name: 'He recibido las cartas' }).click(); await vis.locator('.tag.o-completed').waitFor();
  await vis.getByRole('button', { name: /Abrir conversación/ }).click(); await vis.getByText('Solicitud', { exact: false }).or(vis.getByText('Oferta nº', { exact: false })).first().waitFor(); await vis.screenshot({ path: '/tmp/m8.png' }); await vis.reload();
  await btn('Mi colección').click(); await p.getByText('1 a 3,50 €', { exact: false }).waitFor(); await p.locator('header').getByRole('button', { name: 'Volver' }).click(); await p.locator('.offer').first().click(); await btn('Buscar cartas relacionadas a la venta').click(); await p.getByText('Ver todas las relacionadas', { exact: false }).waitFor();
  await p.locator('header').getByRole('button', { name: 'Volver' }).click(); await p.locator('nav').getByRole('button', { name: 'Inicio' }).click(); await p.getByRole('button', { name: /^Administración/ }).click(); await p.locator('main').getByRole('button', { name: 'Mercado', exact: true }).click(); await p.getByText('Ventas completadas').waitFor(); await p.screenshot({ path: '/tmp/m9.png' });
  await btn('Catálogo').click(); await p.getByLabel('Buscar carta para tu colección').fill('Mago Oscuro'); await p.locator('.pickcard').first().click(); await btn('Corregir o verificar').click(); await p.getByLabel('Ilustración').fill('Original'); await p.getByLabel('Fuente (enlace o nombre)').fill('Prueba automática'); await btn('Guardar').click(); await p.getByText('verificada · confianza alta', { exact: false }).first().waitFor(); await wide(p, 'administración');
  assert.deepStrictEqual([p.errors, vis.errors], [[], []], 'errores de página');
  await vis.locator('header').getByRole('button', { name: 'Mi perfil' }).click(); await vis.getByText('Borrar mi cuenta').first().click(); await vis.getByLabel('Contraseña para borrar la cuenta').fill('clave-segura'); await vis.screenshot({ path: '/tmp/del.png' }); const antes = db.prepare('select count(*) n from users').get().n;
  vis.removeAllListeners('dialog'); vis.on('dialog', (d) => d.accept()); await vis.getByRole('button', { name: 'Borrar mi cuenta' }).click(); await vis.getByRole('link', { name: 'Crear cuenta gratis' }).waitFor(); assert.strictEqual(db.prepare('select count(*) n from users').get().n, antes - 1);
  assert.deepStrictEqual(csp, []); console.log('E2E completo OK');
  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500); srv.closeAllConnections(); srv.close();
  await p.reload(); await p.getByText('Herramientas').waitFor(); await p.locator('nav').getByRole('button', { name: 'Mazo' }).click(); await p.locator('header select option', { hasText: 'Desde el segundo' }).waitFor({ state: 'attached' }); console.log('Sin conexión OK');
  await b.close(); process.exit(0);
})().catch((e) => { console.error(e.message.slice(0, 900)); process.exit(1); });
