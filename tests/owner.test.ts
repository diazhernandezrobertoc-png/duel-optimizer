// El propietario puede activar una cuenta que ya tenía, solo con el código y su contraseña.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from '../server/worker.js';
import { d1 } from './d1';

test('cuenta anterior + código + su contraseña = propietario; sin eso, no', async () => {
  const { DB, db } = d1();
  const sha = (s: string) => createHash('sha256').update(s).digest('hex');
  const env: any = { DB, OWNER_CODE_HASH: sha('CODIGO') };
  const reg = (password: string, code?: string) => worker.fetch(new Request('https://app.test/api/register', { method: 'POST', headers: { origin: 'https://app.test' }, body: JSON.stringify({ email: 'yo@a.com', password: sha(password), code }) }), env);
  assert.equal((await reg('buena')).status, 200);
  assert.equal((await reg('buena')).status, 409);
  assert.equal((await reg('buena', 'MALO')).status, 403);
  assert.equal((await reg('otra', 'CODIGO')).status, 401);
  const ok = await reg('buena', 'CODIGO');
  assert.equal(ok.status, 200);
  assert.equal((await ok.json() as any).user.state, 'active');
  assert.deepEqual(db.prepare('select role, count(*) as n from users').get(), Object.assign(Object.create(null), { role: 'owner', n: 1 }));
  assert.equal((await reg('buena', 'CODIGO')).status, 403, 'el código es de un solo uso');
});

test('cuenta antigua con nombre de usuario: entra y puede pasar a propietaria; las nuevas exigen correo', async () => {
  const { DB, db } = d1();
  const sha = (s: string) => createHash('sha256').update(s).digest('hex');
  const env: any = { DB, OWNER_CODE_HASH: sha('CODIGO') };
  const call = (path: string, email: string, code?: string) => worker.fetch(new Request('https://app.test/api/' + path, { method: 'POST', headers: { origin: 'https://app.test' }, body: JSON.stringify({ email, password: sha('clave'), code }) }), env);
  assert.equal((await call('register', 'sincorreo')).status, 400);
  // Cuenta creada con el sistema anterior
  await call('register', 'a@a.com');
  db.prepare("update users set name = 'duelist'").run();
  assert.equal((await call('login', 'Duelist')).status, 200);
  const ok = await call('register', 'Duelist', 'CODIGO');
  assert.equal(ok.status, 200);
  assert.equal((await ok.json() as any).user.role, 'owner');
});
