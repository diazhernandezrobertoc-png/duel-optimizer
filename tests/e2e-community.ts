// Varias cuentas en navegadores distintos hablando entre sí, contra el Worker real y la clase Hub.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const { WebSocketServer } = require('/opt/npm-tools/node_modules/ws');
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import worker from '../server/worker.js';
import { Hub } from '../server/community.js';
import { d1 } from './d1';

(async () => {
  const { db, DB } = d1();
  // Almacén de conexiones equivalente al de un Durable Object.
  const socks = new Map<any, string>();
  const hub = new Hub({ getWebSockets: (u?: string) => [...socks].filter(([, id]) => !u || id === u).map(([w]) => w), getTags: (w: any) => [socks.get(w)], acceptWebSocket: () => {} });
  const HUB = { idFromName: () => 1, get: () => ({ fetch: (u: any, init?: any) => hub.fetch(new Request(String(u), init)) }) };
  const env: any = { DB, HUB, SRC_BASE: 'https://src.test', OWNER_CODE_HASH: createHash('sha256').update('CODIGO').digest('hex') };
  globalThis.fetch = (async (u: any) => { u = String(u); const f = 'dist' + new URL(u).pathname; return u.startsWith('https://src.test') && fs.existsSync(f) ? new Response(fs.readFileSync(f)) : new Response('', { status: 404 }); }) as any;
  const base = 'http://localhost:8125';
  const srv = http.createServer(async (q, r) => { const chunks: any[] = []; for await (const c of q) chunks.push(c);
    const res = await worker.fetch(new Request(base + q.url, { method: q.method, headers: q.headers as any, body: chunks.length ? Buffer.concat(chunks) : undefined }), env);
    r.writeHead(res.status, Object.fromEntries(res.headers)); r.end(Buffer.from(await res.arrayBuffer())); }).listen(8125);
  const wss = new WebSocketServer({ noServer: true });
  srv.on('upgrade', async (q: any, s: any, head: any) => {
    const me: any = await (await worker.fetch(new Request(base + '/api/me', { headers: { cookie: q.headers.cookie ?? '' } }), env)).json();
    if (!me.user || q.headers.origin !== base) return s.destroy();
    wss.handleUpgrade(q, s, head, (ws: any) => { socks.set(ws, me.user.id); ws.on('message', (m: any) => hub.webSocketMessage(ws, String(m))); ws.on('close', () => { socks.delete(ws); hub.send(hub.online(), { t: 'presence' }); }); hub.send(hub.online(), { t: 'presence' }); });
  });

  const b = await chromium.launch();
  const pages: any[] = [];
  const page = async (desktop = false) => { const o = desktop ? { viewport: { width: 1280, height: 800 } } : { ...devices['iPhone 13'], defaultBrowserType: undefined };
    const p = await (await b.newContext(o)).newPage(); p.errors = []; p.on('pageerror', (e: any) => p.errors.push(e.message)); p.on('dialog', (d: any) => d.accept()); p.setDefaultTimeout(8000); pages.push(p); await p.goto(base + '/#/entrar'); await p.getByRole('heading', { name: 'Inicia sesión' }).waitFor(); return p; };
  const signup = async (p: any, mail: string, code?: string) => { await p.getByRole('button', { name: 'Crear cuenta' }).click(); await p.getByLabel('Correo o usuario anterior').fill(mail); await p.getByLabel('Contraseña (mínimo 8)').fill('clave-segura');
    if (code) { await p.getByRole('button', { name: 'Soy el propietario' }).click(); await p.getByLabel('Código de propietario').fill(code); } await p.getByRole('button', { name: 'Registrarme' }).click(); };
  const btn = (p: any, n: string | RegExp) => p.getByRole('button', { name: n, exact: typeof n === 'string' }).first();
  const profile = async (p: any, name: string) => { await p.getByLabel('Nombre de usuario').fill(name); await btn(p, 'Guardar perfil').click(); };
  const sheet = (p: any) => p.getByRole('dialog').last();
  const close = (p: any) => btn(sheet(p), 'Cerrar').click();

  const dueno = await page(true); await signup(dueno, 'dueno@prueba.com', 'CODIGO'); await dueno.getByText('Herramientas').waitFor();
  const ana = await page(); await signup(ana, 'ana@prueba.com'); await ana.getByText('Herramientas').waitFor();

  // El propietario crea la comunidad y una invitación
  await btn(dueno, 'Comunidad').click(); await profile(dueno, 'Fundador');
  await btn(dueno, 'Buscar comunidades').click(); await btn(dueno, 'Crear una comunidad').click();
  await dueno.getByLabel('Nombre').fill('Duelistas Gran Canaria'); await dueno.getByLabel('Descripción').fill('TCG físico'); await sheet(dueno).getByRole('button', { name: 'Crear comunidad' }).click();
  await btn(dueno, /construcción-de-mazos/).waitFor();
  await btn(dueno, 'Menú de la comunidad').click(); await btn(dueno, 'Invitar').click(); await btn(dueno, 'Crear enlace de invitación').click();
  const link = await dueno.locator('.cmodal code').first().textContent(); await close(dueno);

  // Ana entra por el enlace
  await ana.goto(link!); await profile(ana, 'Ana');
  await btn(ana, /general/).waitFor(); await ana.screenshot({ path: '/tmp/c-canales.png' });
  await btn(dueno, /general/).click(); await btn(ana, /general/).click();
  await dueno.getByText('En línea').waitFor();

  // Otra persona la encuentra, pide entrar y la aceptan en vivo
  await close(dueno).catch(() => {}); await btn(dueno, 'Menú de la comunidad').click(); await btn(dueno, 'Ajustes de la comunidad').click(); await dueno.getByLabel('Acceso').selectOption('invite'); await btn(dueno, 'Guardar').click(); await btn(dueno, 'Menú de la comunidad').click(); await dueno.getByText('Esta comunidad está oculta').waitFor(); await btn(dueno, 'Permitir solicitudes').click(); await dueno.getByText('Esta comunidad está oculta').waitFor({ state: 'detached' }); await close(dueno);
  const eva = await page(); await signup(eva, 'eva@prueba.com'); await eva.getByText('Herramientas').waitFor(); await btn(eva, 'Comunidad').click(); await profile(eva, 'Eva');
  await btn(eva, 'Solicitar entrar').waitFor(); await eva.screenshot({ path: '/tmp/c-buscar.png' }); await btn(eva, 'Solicitar entrar').click(); await eva.getByLabel('Preséntate (opcional)').fill('Juego en Telde'); await btn(eva, 'Enviar solicitud').click(); await eva.getByText('Solicitud enviada.').waitFor(); await eva.screenshot({ path: '/tmp/c-pedida.png' });
  await btn(dueno, 'Una persona quiere entrar').click(); await dueno.getByText('Juego en Telde').waitFor(); await dueno.screenshot({ path: '/tmp/c-aceptar.png' }); await btn(dueno, 'Aceptar').click(); await dueno.getByText('No hay solicitudes pendientes.').waitFor(); await close(dueno); await btn(eva, 'Duelistas Gran Canaria').click(); await btn(eva, /general/).waitFor(); assert.deepEqual(eva.errors, []); console.log('solicitud de entrada OK');
  await btn(dueno, /general/).click();

  // Tiempo real en los dos sentidos
  const write = async (p: any, text: string) => { await p.getByPlaceholder(/Mensaje en/).fill(text); await btn(p, 'Enviar').click(); };
  const msg = (p: any, text: string) => p.locator('.msgs article', { hasText: text }).last();
  await ana.getByPlaceholder(/Mensaje en/).fill('Ho'); await dueno.getByText('Ana está escribiendo…').waitFor({ timeout: 2500 });
  const t0 = Date.now(); await write(ana, 'Hola @Fundador, ¿duelo el sábado?'); await msg(dueno, '¿duelo el sábado?').waitFor({ timeout: 2500 });
  console.log('mensaje recibido en', Date.now() - t0, 'ms');
  await btn(msg(dueno, 'sábado'), /Opciones/).click(); await btn(dueno, 'Responder').click(); await write(dueno, 'Claro, a las cinco'); await msg(ana, 'a las cinco').waitFor({ timeout: 2500 });
  await btn(msg(ana, 'a las cinco'), /Opciones/).click(); await btn(ana, 'Reaccionar 🔥').click(); await msg(dueno, 'a las cinco').getByRole('button', { name: '🔥 1' }).waitFor({ timeout: 2500 });
  await msg(dueno, '🔥').getByRole('button', { name: '🔥 1' }).click(); await msg(ana, 'a las cinco').getByRole('button', { name: '🔥 2' }).waitFor({ timeout: 2500 });

  // Imagen
  const png = fs.readFileSync('public/icon-192.png');
  await btn(ana, 'Adjuntar o compartir').click(); await sheet(ana).locator('input[type=file]').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png });
  await dueno.locator('img.photo').waitFor(); await dueno.waitForFunction(() => (document.querySelector('img.photo') as HTMLImageElement).naturalWidth > 0);

  // Ana monta un mazo y lo comparte; el propietario lo abre en su constructor
  await btn(ana, 'Canales').click(); await btn(ana, 'Volver a Duel Optimizer').click();
  await ana.locator('nav').getByRole('button', { name: 'Mazo' }).click(); await ana.getByText('Descargando catálogo…').waitFor({ state: 'detached', timeout: 30000 });
  await ana.getByPlaceholder('Buscar carta por nombre…').fill('Mago Oscuro'); await ana.getByRole('button', { name: 'Añadir Mago Oscuro', exact: true }).click();
  await btn(ana, 'Comunidad').click(); await btn(ana, /general/).click();
  await btn(ana, 'Adjuntar o compartir').click(); await sheet(ana).getByRole('button', { name: /1 cartas/ }).click();
  await ana.screenshot({ path: '/tmp/c-chat.png' }); await dueno.screenshot({ path: '/tmp/c-pc.png' });
  await btn(dueno, 'Abrir en constructor').click(); await dueno.getByText('MAIN 1/60').waitFor({ timeout: 30000 });
  await btn(dueno, 'Comunidad').click(); await btn(dueno, /general/).click(); await msg(dueno, 'Mazo compartido').waitFor();

  // Presencia, moderación y permisos
  await dueno.locator('.people').getByText('Conectados', { exact: false }).or(dueno.locator('.people').getByText('Miembro —')).first().waitFor();
  await dueno.locator('.people').getByRole('button', { name: /Ana/ }).click(); await sheet(dueno).getByLabel(/Silenciar/).selectOption('10');
  await ana.getByText('Estás silenciado', { exact: false }).waitFor({ timeout: 3000 });
  await dueno.locator('.people').getByRole('button', { name: /Ana/ }).click(); await sheet(dueno).getByLabel(/Silenciar/).selectOption('0');
  await ana.getByPlaceholder(/Mensaje en/).waitFor({ timeout: 3000 });
  await btn(ana, 'Canales').click(); await btn(ana, 'Menú de la comunidad').click();
  for (const n of ['Canales', 'Roles', 'Registro', 'Ajustes de la comunidad']) assert.strictEqual(await sheet(ana).getByRole('button', { name: n, exact: true }).count(), 0, 'miembro no ve ' + n);
  await ana.screenshot({ path: '/tmp/c-menu.png' }); await close(ana);

  // Canal nuevo creado por el propietario: aparece a Ana sin recargar
  await btn(dueno, 'Menú de la comunidad').click(); await btn(dueno, 'Canales').click(); await btn(dueno, 'Nuevo canal').click(); await sheet(dueno).getByLabel('Nombre').fill('Locals del viernes'); await btn(dueno, 'Guardar canal').click();
  await btn(ana, /locals-del-viernes/).waitFor({ timeout: 3000 });
  await sheet(dueno).getByRole('button', { name: 'Editar' }).first().waitFor(); await dueno.screenshot({ path: '/tmp/c-gestion.png' }); await close(dueno);

  // Privado
  await dueno.locator('.people').getByRole('button', { name: /Ana/ }).click(); await btn(dueno, 'Enviar mensaje privado').click();
  await dueno.getByPlaceholder('Mensaje en @Ana').waitFor();
  await write(dueno, 'Esto es privado');
  await btn(ana, 'Mensajes privados').click(); await btn(ana, /Fundador/).click(); await msg(ana, 'Esto es privado').waitFor();
  await btn(ana, 'Canales').click(); await btn(ana, 'Avisos de la comunidad').click(); await sheet(ana).getByText('te ha', { exact: false }).first().waitFor(); await ana.screenshot({ path: '/tmp/c-avisos.png' }); await close(ana);

  // Persistencia tras recargar
  await ana.reload(); await btn(ana, 'Comunidad').click(); await btn(ana, /Fundador/).click(); await msg(ana, 'Esto es privado').waitFor();
  for (const p of pages) assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scroll horizontal');
  assert.deepStrictEqual(pages.flatMap((p) => p.errors), []);
  console.log('E2E comunidad OK');
  await b.close(); srv.closeAllConnections(); srv.close(); process.exit(0);
})().catch((e) => { console.error(e.message.slice(0, 1200), e.stack?.split('\n').filter((l: string) => l.includes('e2e-community')).join('\n')); process.exit(1); });
