import { build } from 'esbuild';
import { cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
rmSync('dist', { recursive: true, force: true });
cpSync('public', 'dist', { recursive: true });
await build({ entryPoints: ['src/app/App.tsx'], bundle: true, minify: true, outfile: 'dist/app.js', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
// El servidor se despliega en un solo archivo, generado de server/*.js.
await build({ entryPoints: ['server/worker.js'], bundle: true, format: 'esm', target: 'es2022', charset: 'ascii', outfile: 'servidor/worker.js' });
writeFileSync('dist/sw.js', readFileSync('dist/sw.js', 'utf8').replace('__VERSION__', Date.now()));
console.log('dist/ listo');
