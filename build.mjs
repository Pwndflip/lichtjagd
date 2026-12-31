import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync, statSync } from 'fs';
import { createHash } from 'crypto';
rmSync('dist', { recursive: true, force: true }); mkdirSync('dist/fonts', { recursive: true });
cpSync('static', 'dist', { recursive: true });
for (const [p, f] of [['sofia-sans-extra-condensed', 'latin-800-normal'], ['sofia-sans-extra-condensed', 'latin-ext-800-normal'], ['sofia-sans', 'latin-ext-400-normal'], ['sofia-sans', 'latin-ext-600-normal'], ['sofia-sans', 'latin-400-normal'], ['sofia-sans', 'latin-600-normal']])
  cpSync(`node_modules/@fontsource/${p}/files/${p}-${f}.woff2`, `dist/fonts/${p}-${f}.woff2`);
const o = { bundle: true, minify: true, target: ['es2020', 'safari15'], format: 'iife', define: { global: 'globalThis', 'import.meta.url': 'undefined' } };
await build({ ...o, entryPoints: { app: 'src/main.js', worker: 'src/worker.js' }, outdir: 'dist' });
await build({ ...o, entryPoints: ['src/style.css'], outfile: 'dist/style.css', external: ['fonts/*'] });
const walk = (d) => readdirSync('dist/' + d).flatMap((f) => statSync('dist/' + d + f).isDirectory() ? walk(d + f + '/') : [d + f]);
const files = walk('').filter((f) => f !== 'sw.js' && !f.startsWith('.'));
const h = createHash('sha1'); for (const f of files) h.update(f).update(readFileSync('dist/' + f));
writeFileSync('dist/sw.js', readFileSync('src/sw.js', 'utf8').replace('__V__', h.digest('hex').slice(0, 10)).replace('__FILES__', JSON.stringify(['./', ...files])));
console.log(files.map((f) => f + ' ' + (statSync('dist/' + f).size / 1024 | 0) + 'k').join('\n'));
