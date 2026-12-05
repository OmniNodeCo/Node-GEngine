/**
 * Build step: concatenate the engine modules into a single `all.js` file that
 * the hosted player and the "export" feature can inline into a standalone page.
 *
 * Run with:  node build.js   (also runs automatically via `npm run build`)
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_DIR = path.join(__dirname, 'public', 'js', 'engine');
const OUT = path.join(ENGINE_DIR, 'all.js');

const FILES = [
  'utils.js',
  'input.js',
  'object.js',
  'physics.js',
  'renderer.js',
  'behaviors.js',
  'animation.js',
  'graph.js',
  'engine.js'
];

let out = '/* ===== Node-GEngine runtime (bundled) ===== */\n';
out += "(function(global){ if(!global.GE) global.GE={}; })(typeof window!=='undefined'?window:globalThis);\n";
for (const f of FILES) {
  const src = await fs.readFile(path.join(ENGINE_DIR, f), 'utf8');
  out += `\n/* ----- ${f} ----- */\n`;
  out += src.replace(/^\/\* =+[\s\S]*?\*\/\s*/, ''); // strip standalone banner comments
}
out += '\n/* ===== end bundled runtime ===== */\n';

await fs.writeFile(OUT, out);
console.log(`Bundled engine -> ${path.relative(__dirname, OUT)} (${out.length} bytes)`);
