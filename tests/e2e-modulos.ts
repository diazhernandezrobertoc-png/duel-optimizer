// Jueces, torneos y publicaciones en vivo. Varias cuentas en navegadores distintos hablando entre sí, contra el Worker real y la clase Hub.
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
  const base = 'http://localhost:8126';
  const srv = http.createServer(async (q, r) => { const chunks: any[] = []; for await (const c of q) chunks.push(c);
    const res = await worker.fetch(new Request(base + q.url, { method: q.method, headers: q.headers as any, body: chunks.length ? Buffer.concat(chunks) : undefined }), env);
    r.writeHead(res.status, Object.fromEntries(res.headers)); r.end(Buffer.from(await res.arrayBuffer())); }).listen(8126);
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


  const shot = (p: any, n: string) => p.screenshot({ path: `/tmp/u-${n}.png`, fullPage: true }), wide = (p: any, l: string) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth).then((ok: boolean) => assert(ok, 'scroll horizontal ' + l));
  const join = async (name: string, code?: string, desktop = false) => { db.exec('delete from limits'); const p = await page(desktop); await signup(p, name + '@prueba.com', code); await p.getByText('Herramientas').waitFor(); const r = await p.evaluate(async (n: string) => (await fetch('api/c/profile', { method: 'POST', body: JSON.stringify({ username: n, dms: 'all' }) })).status, name); assert.equal(r, 200); return p; };
  const post = (p: any, path: string, b?: object) => p.evaluate(async ([u, x]: any) => { const r = await fetch('api/' + u, x ? { method: 'POST', body: JSON.stringify(x) } : {}); return r.json(); }, [path, b]), area = (p: any, n: string) => p.locator('.block', { hasText: n }).click(), uid = (n: string) => (db.prepare('select id from users where name = ?').get(n + '@prueba.com') as any).id;
  const dueno = await join('dueno', 'CODIGO', true), juez = await join('juez'), ana = await join('ana'), otro = await join('otro');
  for (const [p, n, kind] of [[juez, 'juez', 'judge'], [otro, 'otro', 'organizer']] as any) { await post(p, 'badges', { kind, about: 'Se puede comprobar en mi local' }); await post(dueno, 'admin/badges', { user: uid(n), kind, action: 'verify' }); }

  // SOLICITAR SER JUEZ desde la pantalla, como una persona
  await ana.getByRole('button', { name: /perfil|cuenta/i }).first().click(); await ana.getByLabel('Modalidad').selectOption('judge'); await ana.getByLabel('¿Cómo se puede comprobar?').fill('Juez'); await btn(ana, 'Enviar solicitud').click(); await ana.getByText('al menos 10 letras', { exact: false }).waitFor(); await ana.locator('.panel', { hasText: 'Modalidades verificadas' }).screenshot({ path: '/tmp/u-0-juez.png' });
  await ana.getByLabel('¿Cómo se puede comprobar?').fill('Soy juez nivel 1'); await btn(ana, 'Enviar solicitud').click(); await ana.getByText('Solicitud enviada.', { exact: false }).waitFor(); assert.equal((db.prepare("select status from badges where user_id = ? and kind = 'judge'").get(uid('ana')) as any).status, 'pending'); await btn(ana, 'Retirar').click(); await ana.getByText('Solicitud retirada.').waitFor(); await ana.locator('nav').getByRole('button', { name: 'Inicio' }).click(); console.log('solicitud OK');

  // JUECES: la consulta llega en vivo, sin nombre, y la respuesta vuelve en vivo.
  await area(ana, 'Reglas y Jueces'); await ana.getByLabel('Buscar reglas').fill('damage step'); await ana.getByText('Qué se activa en el Damage Step').waitFor(); await shot(ana, '1-reglas'); await wide(ana, 'reglas');
  await area2(juez); async function area2(p: any) { await area(p, 'Reglas y Jueces'); await btn(p, 'Panel de juez').click(); await p.getByText('No hay consultas aquí.').waitFor(); }
  await btn(ana, 'Preguntar').click(); await btn(ana, /^Una jugada o cadena/).click(); assert(await btn(ana, 'Enviar a los jueces').isDisabled()); await ana.getByPlaceholder('Añadir carta tuya').fill('Mago Oscuro'); await ana.locator('.pickcard').first().click(); await ana.getByPlaceholder('Añadir carta del adversario').fill('Dragón Blanco de Ojos'); await ana.locator('.pickcard').first().click();
  await ana.getByLabel('¿De quién es el turno?').selectOption('theirs'); await ana.getByLabel('Fase').selectOption('Battle Phase'); await ana.getByLabel('Momento exacto').fill('Al declarar el ataque'); await ana.getByLabel('Qué ha pasado, en orden').fill('Mi rival ataca y yo activo una carta en cadena.'); await ana.getByLabel('¿Qué quieres saber?').fill('¿Puedo responder en ese momento?'); await ana.getByText('Falta: si hay cadena y su orden.').waitFor();
  await ana.getByLabel('¿Hubo una cadena?').selectOption('yes'); await ana.getByLabel('Añadir eslabón').selectOption({ index: 1 }); await shot(ana, '2-consulta'); await wide(ana, 'consulta'); await btn(ana, 'Enviar a los jueces').click(); await ana.getByText('Esperando juez').waitFor();
  await juez.locator('.orderrow').first().waitFor(); await juez.locator('.orderrow').first().click(); await juez.getByText('Cartas de quien pregunta').waitFor(); assert.equal(await juez.getByText('ana', { exact: true }).count(), 0); await btn(juez, 'Aceptar consulta').click(); await ana.getByText('Un juez la está viendo').waitFor(); await btn(juez, 'Pedir información').click(); await juez.getByLabel('¿Qué necesitas saber?').fill('¿Estaba colocada?'); await btn(juez, 'Enviar').click(); await ana.getByText('El juez pregunta:').waitFor(); await ana.getByLabel('Tu respuesta').fill('Sí, desde antes'); await btn(ana, 'Responder').click();
  await juez.getByText('Sí, desde antes').first().waitFor(); await juez.getByLabel('1. Veredicto').fill('Sí, puedes activarla en ese momento.'); await juez.getByLabel('2. Explicación').fill('Al declarar el ataque estás en el Battle Step y se abre una ventana de respuesta.'); await btn(juez, 'Usar como fundamento').click(); await shot(juez, '3-juez'); await wide(juez, 'juez'); await btn(juez, 'Firmar y enviar').click(); await ana.getByRole('heading', { name: 'Veredicto' }).waitFor(); await ana.getByText('Juez verificado por DUEL OPTIMIZER', { exact: false }).waitFor(); await btn(ana, 'Sí').click(); await shot(ana, '4-respuesta'); console.log('jueces OK');

  // TORNEOS
  const home = async (p: any) => { await p.locator('nav').getByRole('button', { name: 'Inicio' }).click(); }; await area(otro, 'Torneos'); await btn(otro, 'Crear torneo').click(); await otro.getByLabel('Título').fill('Torneo del sábado'); await otro.getByLabel('Lugar').fill('Cartas del Puerto, Las Palmas'); await otro.getByLabel('Fecha y hora').fill('2027-06-05T17:00'); await otro.getByLabel('Plazas (4 a 256)').fill('8'); await shot(otro, '5-crear'); await btn(otro, 'Guardar borrador').click(); await otro.getByText('Borrador').waitFor(); await home(ana); await area(ana, 'Torneos'); await ana.getByText('No hay torneos aquí todavía.').waitFor();
  await btn(otro, 'Publicar y abrir inscripción').click(); await ana.getByText('Torneo del sábado').click(); await btn(ana, 'Inscribirme').click(); await ana.getByText('Estás dentro.').waitFor(); await otro.getByText('1 de 8', { exact: false }).waitFor(); const ev = (db.prepare('select id from t_events').get() as any).id; await post(juez, 't/events/' + ev, { action: 'join' }); await post(dueno, 't/events/' + ev, { action: 'join' }); await otro.getByText('3 de 8', { exact: false }).waitFor(); await otro.getByLabel('Participante sin cuenta').fill('Invitado'); await btn(otro, 'Añadir').click(); await otro.getByText('4 de 8', { exact: false }).waitFor();
  await btn(otro, 'Empezar torneo').click(); await ana.locator('.tmatch.mine').first().waitFor(); await shot(ana, '6-mesa'); await wide(ana, 'mesa'); await btn(ana, 'Poner resultado').click(); await ana.getByLabel('Duelos de ana').first().selectOption('2'); await btn(ana, 'Guardar').click(); await ana.getByText('sin confirmar', { exact: false }).first().waitFor();
  for (let r = 0; r < 5; r++) { for (const m of db.prepare("select * from t_matches where status <> 'done'").all() as any[]) await post(otro, 't/events/' + ev, { action: 'result', match: m.id, a: 2, b: 0 }); const n = await post(otro, 't/events/' + ev, { action: 'next' }); if (n.finished) break; } await ana.getByText('Terminado').waitFor(); await btn(ana, 'Clasificación').click(); await ana.locator('.ranking tbody tr').nth(3).waitFor(); await shot(ana, '7-clasificacion'); await wide(ana, 'clasificación'); console.log('torneos OK');

  // PUBLICACIONES
  await home(juez); await btn(juez, /^Publicaciones y mazos/).click(); await juez.getByText('Aquí no hay publicaciones todavía.').waitFor(); await home(ana); await btn(ana, /^Publicaciones y mazos/).click(); await btn(ana, 'Publicar').click(); await ana.getByLabel('Texto').fill('Hola <b>duelistas</b>'); await btn(ana, 'Publicar').click(); await ana.locator('.post').first().waitFor(); await juez.getByText('Hola <b>duelistas</b>').waitFor(); await btn(juez, 'Me gusta').click(); await btn(juez, 'Comentarios').click(); await ana.locator('.pbody').first().click(); await juez.getByLabel('Comentario', { exact: true }).fill('¡Bienvenida!'); await btn(juez, 'Comentar').click(); await ana.getByText('¡Bienvenida!').waitFor(); await shot(ana, '8-publicacion'); await wide(ana, 'publicación');
  const deck = Object.keys(JSON.parse(fs.readFileSync('dist/data/p-46.json', 'utf8')).cards).map(Number).slice(0, 14).flatMap((x) => [x, x, x]).slice(0, 40); await post(otro, 'p/posts', { text: 'Mi mazo de prueba', deck: { name: 'Mazo raro', main: deck, extra: [], side: [] }, style: 'casual' }); await btn(juez, 'Volver').click(); await juez.getByRole('button', { name: 'Mazos', exact: true }).click(); await juez.getByText('Mazo raro').first().click(); await btn(juez, 'Copiar a mis mazos').waitFor(); await shot(juez, '9-mazo'); await wide(juez, 'mazo'); await btn(juez, 'Copiar a mis mazos').click(); await juez.getByText('MAIN 40/60').waitFor();
  await btn(dueno, /^Administración/).click(); const main = dueno.locator('main'); await main.getByRole('button', { name: 'Jueces', exact: true }).click(); await dueno.getByText('Horas para responder').waitFor(); await shot(dueno, '10-adminjueces'); await main.getByRole('button', { name: 'Datos del juego', exact: true }).click(); await dueno.getByText('Actualización automática').waitFor(); await main.getByRole('button', { name: 'Publicaciones', exact: true }).click(); await dueno.getByText('No hay denuncias abiertas.').waitFor();

  // RETOS
  await home(ana); await ana.locator('.today').click(); await ana.getByText('Adivina la carta').first().waitFor(); const sec = JSON.parse((db.prepare('select card from g_days').get() as any).card), tryIt = async (q: string, full = q) => { await ana.getByLabel('Tu respuesta').fill(q); await ana.locator('.games .pickcard').filter({ has: ana.getByText(full, { exact: true }) }).first().click(); };
  for (const [q, f] of [['Mago Oscuro', 'Mago Oscuro'], ['Kuriboh', 'Kuriboh']]) if (sec[1] !== f) { const k = await ana.locator('.guess').count(); await tryIt(q, f); await ana.locator('.guess').nth(k).waitFor(); } await shot(ana, '11-adivina'); await wide(ana, 'adivina'); await tryIt(sec[1]); await ana.getByText('¡Acertaste', { exact: false }).waitFor(); await ana.getByText(/Logro: Primera identidad/).waitFor(); await ana.waitForTimeout(900); await shot(ana, '12-acierto'); await wide(ana, 'acierto');
  await ana.locator('.mtabs').getByRole('button', { name: /^Reglas/ }).click(); const qz = JSON.parse((db.prepare('select quiz from g_days').get() as any).quiz); for (let k = 0; k < 3; k++) { await ana.getByText(`Pregunta ${k + 1} de 3`).waitFor(); await ana.locator('.answers button').nth(qz[k][1].indexOf(0)).click(); await ana.getByText('¡Correcto!').waitFor(); if (!k) await shot(ana, '13-reglas'); await btn(ana, k < 2 ? 'Siguiente' : 'Ver resultado').click(); } await ana.getByText('¡Pleno! 3 de 3').waitFor();
  await ana.locator('.mtabs').getByRole('button', { name: 'Logros' }).click(); await ana.locator('.feats .got').nth(2).waitFor(); await shot(ana, '14-logros'); await wide(ana, 'logros'); await ana.locator('.mtabs').getByRole('button', { name: 'Clasificación' }).click(); await ana.locator('.rankrow.me').waitFor(); await shot(ana, '15-clasificacion'); await ana.locator('.rankrow').first().click(); await ana.getByText('Nivel', { exact: false }).first().waitFor(); await home(ana); await ana.getByText('Retos de hoy completados').waitFor(); await shot(ana, '16-inicio'); await wide(ana, 'inicio');
  for (const p of pages) assert.deepEqual(p.errors, []); console.log('E2E módulos OK'); await b.close(); wss.close(); srv.closeAllConnections(); srv.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
