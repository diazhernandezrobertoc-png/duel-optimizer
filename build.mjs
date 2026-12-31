import { build } from 'esbuild';
import { cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
rmSync('dist', { recursive: true, force: true });
cpSync('public', 'dist', { recursive: true });
await build({ entryPoints: ['src/app/App.tsx'], bundle: true, minify: true, outfile: 'dist/app.js', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' } });
writeFileSync('dist/sw.js', readFileSync('dist/sw.js', 'utf8').replace('__VERSION__', Date.now()));
console.log('dist/ listo');
