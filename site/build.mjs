// npm run build → dist/, ready for any static host. npm start → builds, serves on this machine and rebuilds on change.
import fs from 'node:fs';
import esbuild from 'esbuild';
process.chdir(import.meta.dirname);
const serve = process.argv.includes('--serve'), port = Number(process.env.PORT || 4748);
fs.rmSync('dist', { recursive: true, force: true });
const copy = { name: 'page', setup(b) { b.onEnd(() => { fs.cpSync('public', 'dist', { recursive: true }); fs.copyFileSync('index.html', 'dist/index.html'); }); } };
const options = { absWorkingDir: import.meta.dirname, entryPoints: { main: 'src/main.js', style: 'style.css' }, outdir: 'dist', bundle: true, format: 'esm', minify: !serve, target: 'es2022', external: ['fonts/*', 'img/*'], logLevel: 'info', plugins: [copy] };
if (serve) { const c = await esbuild.context(options); await c.watch(); await c.serve({ servedir: 'dist', port, host: '127.0.0.1' }); } else await esbuild.build(options);
