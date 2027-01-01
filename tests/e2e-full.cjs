// La app compilada servida por el Worker real (con SQLite) en un móvil emulado.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), assert = require('assert');
const { DatabaseSync } = require('node:sqlite');
(async () => {
  const worker = (await import('../server/worker.js')).default;
  const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync('server/schema.sql', 'utf8'));
  const DB = { prepare: (q) => { let a = []; const s = { bind: (...x) => { a = x.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v)); return s; }, first: async () => db.prepare(q).get(...a) ?? null, run: async () => db.prepare(q).run(...a) }; return s; } };
  let pool;
  const env = { DB, SRC_BASE: 'https://src.test', AI: { run: async (_m, x) => { pool = x.messages[1].content.split('CANDIDATAS:\n')[1].split('\n')[0].split(' | ')[0]; return { response: JSON.stringify([{ add: +pool, remove: null, qty: 1, reason: 'PRUEBA' }]) }; } } };
  const types = { jpg: 'image/jpeg' };
  // La fuente (GitHub) se sustituye por la carpeta dist; las imágenes externas no están disponibles aquí.
  global.fetch = async (u) => { u = String(u); if (!u.startsWith('https://src.test')) return new Response('', { status: 404 });
    const f = 'dist' + new URL(u).pathname; return fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 }); };
  const srv = http.createServer(async (q, r) => { const chunks = []; for await (const c of q) chunks.push(c);
    const res = await worker.fetch(new Request('http://localhost:8124' + q.url, { method: q.method, headers: q.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), env);
    r.writeHead(res.status, Object.fromEntries(res.headers)); r.end(Buffer.from(await res.arrayBuffer())); }).listen(8124);
  const b = await chromium.launch(), dev = { ...devices['iPhone 13'], defaultBrowserType: undefined };
  const open = async () => { const p = await (await b.newContext({ ...dev })).newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto('http://localhost:8124/'); await p.getByPlaceholder('Buscar carta por nombre…').waitFor(); await p.getByText('Descargando catálogo…').waitFor({ state: 'detached' }); return p; };
  const p = await open(), btn = (n) => p.getByRole('button', { name: n, exact: true }).first();
  const add = async (n, times) => { await p.getByPlaceholder('Buscar carta por nombre…').fill(n); const t = p.locator('.tile').filter({ has: p.getByRole('heading', { name: n, exact: true }) }).first();
    for (let i = 0; i < times; i++) await p.getByRole('button', { name: 'Añadir ' + n, exact: true }).click(); };
  const unused = async (t, times) => { for (let i = 0; i < times; i++) await t.getByRole('button', { name: '+ Añadir' }).click(); };
  for (const n of ['Mago Oscuro', 'Círculo de Magia Oscuro', 'Varita de Mago', 'Alma Eterna']) await add(n, 3);
  await p.getByText('MAIN 12/60').waitFor();
  await p.getByText('Crear un mazo a partir de cartas').click(); await p.getByPlaceholder('Elige hasta 4 cartas…').fill('Mago Oscuro'); await p.locator('.hit').first().click();
  await btn('Montar mazo').click(); await btn('Guardar como mazo nuevo').click(); await p.getByText('MAIN 40/60').waitFor(); await p.screenshot({ path: '/tmp/auto.png' });
  await p.locator('select[aria-label="Mazo"]').selectOption({ index: 1 }); await p.getByText('MAIN 12/60').waitFor(); await btn('Constructor').click(); await p.screenshot({ path: '/tmp/build.png' });
  await p.getByPlaceholder('Buscar carta por nombre…').fill('Mago Oscuro'); await p.screenshot({ path: '/tmp/search.png' }); await p.getByPlaceholder('Buscar carta por nombre…').fill('');
  // YDK: exportar e importar
  const [dl] = await Promise.all([p.waitForEvent('download'), btn('Exportar YDK').click()]);
  const ydk = fs.readFileSync(await dl.path(), 'utf8'); assert(ydk.includes('46986414'), 'ydk');
  await p.locator('label:has-text("Importar YDK") input').setInputFiles({ name: 'copia.ydk', mimeType: 'text/plain', buffer: Buffer.from(ydk) });
  await p.getByText('MAIN 12/60').waitFor();
  await btn('Analizar').click(); await btn('Sugerir funciones').click(); await p.getByText('Consistencia', { exact: true }).waitFor();
  await p.screenshot({ path: '/tmp/ana.png' });
  await btn('Combos').click(); await p.getByText('Círculo de Magia Oscuro', { exact: false }).first().waitFor();
  await btn('Nuevo combo').click(); await p.getByPlaceholder('Añadir paso: busca la carta').fill('Mago Oscuro'); await p.locator('.hit').first().click(); await p.getByPlaceholder('Acción').fill('Invocar');
  await btn('Manos').click(); await btn('Simular').click(); await p.getByText(/Monte Carlo \(/).waitFor();
  await btn('Colección').click(); await p.getByPlaceholder('Añadir carta a mi colección…').fill('Mago Oscuro'); await p.locator('.hit').first().click();
  await p.getByText('Faltan para «copia»: 11').waitFor(); await btn('Pasar a la lista de compra').click();
  await btn('Lista de compra').click(); await p.getByText('2× Mago Oscuro').waitFor();
  await btn('Más').click(); await p.getByPlaceholder('Usuario').fill('prueba'); await p.getByPlaceholder('Contraseña (mínimo 8)').fill('clave-segura'); await btn('Crear cuenta').click();
  await btn('Subir a la nube').click(); await p.getByText('Datos guardados en la nube.').waitFor();
  await btn('Analizar').click(); await btn('Consejos').click(); await p.getByText('Conviene añadir').waitFor(); await p.locator('.advice.add').first().getByRole('button', { name: 'Añadir' }).click(); await p.getByText('Añadida:', { exact: false }).waitFor(); await p.screenshot({ path: '/tmp/adv.png' });
  await btn('Más').click(); await btn('Meta').click(); await btn('Guardar').click(); await p.getByText('Faltan torneo', { exact: false }).waitFor();
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scroll horizontal');
  // Segundo dispositivo: entra y baja los datos
  const q = await open(); const qb = (n) => q.getByRole('button', { name: n, exact: true }).first();
  await qb('Más').click(); await q.getByPlaceholder('Usuario').fill('prueba'); await q.getByPlaceholder('Contraseña (mínimo 8)').fill('clave-segura'); await qb('Entrar').click();
  await Promise.all([q.waitForEvent('load'), qb('Bajar de la nube').click()]); await q.getByText('MAIN 12/60').waitFor();
  assert.deepStrictEqual([...p.errors, ...q.errors], []);
  console.log('E2E completo OK');
  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500); srv.closeAllConnections(); srv.close();
  await p.reload(); await p.getByText(/MAIN 1[3-5]\/60/).waitFor(); console.log('Sin conexión OK');
  await b.close(); process.exit(0);
})().catch((e) => { console.error(e.message.slice(0, 900)); process.exit(1); });
