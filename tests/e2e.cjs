// Prueba de interfaz con el catálogo real incluido en dist/.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
(async () => {
  const srv = http.createServer((q, r) => { let f = path.join('dist', q.url.split('?')[0]); if (f.endsWith('/')) f += 'index.html';
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] }); r.end(fs.readFileSync(f)); }).listen(8123);
  const b = await chromium.launch(), ctx = await b.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, serviceWorkers: 'block' });
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://localhost:8123/');
  const search = p.getByPlaceholder('Buscar carta por nombre…');
  await search.waitFor(); await p.getByText('Descargando catálogo…').waitFor({ state: 'detached' });
  let main = 0;
  for (const n of ['Mago Oscuro', 'Dragón Blanco de Ojos Azules', 'Buster Blader', 'Necroz de Brionac', 'Flor Cardian de Cerezo', 'Oveja Negra de la Lunaluz']) {
    await search.fill(n);
    const tile = p.locator('.tile').filter({ has: p.getByRole('heading', { name: n, exact: true }) }).first();
    await tile.getByRole('button', { name: '+ Añadir' }).click(); main++;
    await p.getByText(`MAIN ${main}/60`).waitFor();
    await tile.getByRole('button', { name: 'Relacionadas' }).click();
    await p.getByRole('heading', { name: `Relacionadas con ${n}` }).waitFor();
    const first = p.locator('.tile').first(); await first.waitFor();
    const zone = (await first.locator('.tag').nth(1).innerText()).trim();
    const count = async () => +(await p.locator('.counts span').filter({ hasText: zone }).locator('b').innerText());
    const before = await count(), add = first.getByRole('button', { name: '+ Añadir' });
    if (await add.isEnabled()) { await add.click(); assert.strictEqual(await count(), before + 1, 'añadir relacionada'); if (zone === 'MAIN') main++; }
    if (main === 2) await p.screenshot({ path: '/tmp/rel.png' });
    await p.getByRole('button', { name: 'Constructor' }).click();
  }
  await search.fill('Mago Oscuro');
  await p.getByRole('button', { name: 'Ver Mago Oscuro', exact: true }).first().click();
  await p.getByText('Verificado oficialmente', { exact: false }).waitFor();
  await p.locator('summary', { hasText: 'Ediciones' }).click();
  await p.screenshot({ path: '/tmp/card.png' });
  await p.getByRole('button', { name: 'Comprar' }).first().click();
  await p.getByRole('button', { name: 'Cerrar' }).click();
  await p.getByRole('button', { name: 'Compra', exact: true }).click();
  await p.getByRole('button', { name: 'Añadir el mazo actual' }).click();
  await p.reload(); await p.getByText(`MAIN ${main}/60`).waitFor();
  await p.getByRole('button', { name: 'Compra', exact: true }).click(); await p.getByText('1× Mago Oscuro').first().waitFor();
  await p.getByRole('button', { name: 'Manos' }).click();
  await p.getByRole('button', { name: 'Starter' }).first().click();
  await p.getByRole('button', { name: 'Simular' }).click(); await p.getByText(/Monte Carlo \(/).waitFor();
  await p.getByRole('button', { name: 'Ajustes' }).click(); await p.getByText(/14108 cartas/).waitFor();
  assert.deepStrictEqual(errors, []);
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scroll horizontal');
  console.log('E2E OK');
  // Arranque sin conexión con service worker
  const c2 = await b.newContext(), q = await c2.newPage(); await q.goto('http://localhost:8123/');
  await q.evaluate(() => navigator.serviceWorker.ready); await q.waitForTimeout(500); srv.closeAllConnections(); srv.close();
  await q.reload(); await q.getByText('OPTIMIZER').waitFor(); console.log('Offline OK');
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
