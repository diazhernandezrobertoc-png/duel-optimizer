# DUEL OPTIMIZER (fase 2)

Compilar (requiere Node 20+): `npm install && npm run build` → carpeta `dist/`.
`dist/` ya viene compilada: para publicarla como aplicación nueva en Cloudflare: `npx wrangler deploy` (crea el Worker `duel-optimizer`, sin tocar otros).
Pruebas: `npm test`.

Imágenes: en `worker/`, crea el bucket (`npx wrangler r2 bucket create duel-images`), publica (`npx wrangler deploy`)
y pega la URL en Ajustes.

Base de datos: `db/schema.sql` en el editor SQL de Supabase (la app aún no se conecta).

Catálogo: `sh scripts/fetch-ygjson.sh <ygjson>` y `node --max-old-space-size=4096 scripts/import.mjs <yaml-yugi> <yaml-yugi-limit-regulation> <ygjson>`, luego `npx tsx scripts/relaciones.ts`.
Carga en Supabase: `node scripts/to-sql.mjs > carga.sql` (se puede repetir sin duplicar).
Detalle de cobertura y pendientes: INFORME.md.
