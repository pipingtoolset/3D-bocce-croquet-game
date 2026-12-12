// Production build: bundle and minify the app into dist/, copy the static files beside it.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const out = 'dist';
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({ entryPoints: ['app.js'], bundle: true, format: 'esm', minify: true, target: 'es2020', outfile: `${out}/app.js`, legalComments: 'none', logLevel: 'info' });
await build({ entryPoints: ['app.css'], bundle: true, minify: true, external: ['fonts/*'], outfile: `${out}/app.css`, logLevel: 'info' });
for (const f of ['index.html', 'manifest.webmanifest', 'og.jpg']) await cp(f, `${out}/${f}`);
for (const d of ['art', 'fonts', 'icons']) await cp(d, `${out}/${d}`, { recursive: true, filter: f => !/[\\/]incoming([\\/]|$)/.test(f) });   // raw art drops stay out of the site
await mkdir(`${out}/licenses`, { recursive: true });
await cp('lib/vendor/THREE-LICENSE.txt', `${out}/licenses/THREE-LICENSE.txt`);
const html = await readFile(`${out}/index.html`, 'utf8');
if (!html.includes('src="app.js"') || !html.includes('href="app.css"')) throw new Error('index.html no longer points at app.js and app.css');
await writeFile(`${out}/build.txt`, `Sportifacts 3D: bocce and croquet\n`);
console.log('Built to dist/');
