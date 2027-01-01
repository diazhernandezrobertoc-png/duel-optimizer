// D1 simulado sobre SQLite real. Cuenta consultas como Cloudflare: cada llamada o lote es una.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

export function d1() {
  const db = new DatabaseSync(':memory:');
  for (const f of ['server/schema.sql', 'server/community.sql', 'server/market.sql', 'server/tiendas.sql', 'server/comunidad2.sql', 'server/seguridad.sql', 'server/retos.sql', 'server/solicitudes.sql']) db.exec(readFileSync(f, 'utf8'));
  const stats = { queries: 0 };
  const DB = {
    prepare: (sql: string) => {
      let a: any[] = [];
      const s: any = {
        bind: (...x: any[]) => { a = x.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v)); return s; },
        first: async () => { stats.queries++; return db.prepare(sql).get(...a) ?? null; },
        all: async () => { stats.queries++; return { results: db.prepare(sql).all(...a) }; },
        run: async () => { stats.queries++; return db.prepare(sql).run(...a); },
        exec: () => ({ results: db.prepare(sql).all(...a) }),
      };
      return s;
    },
    batch: async (list: any[]) => { stats.queries++; db.exec('begin'); try { const out = list.map((s) => s.exec()); db.exec('commit'); return out; } catch (e) { db.exec('rollback'); throw e; } },
  };
  return { db, DB, stats };
}
