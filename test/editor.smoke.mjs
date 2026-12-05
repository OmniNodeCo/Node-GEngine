/**
 * Editor smoke test using jsdom. Loads the real index.html + all engine and
 * editor scripts into a fake DOM (canvas stubbed) and exercises the main
 * editor interactions to catch wiring/runtime errors without a real browser.
 */
import { JSDOM } from 'jsdom';
import vm from 'node:vm';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const html = await fs.readFile(path.join(ROOT, 'public', 'index.html'), 'utf8');

const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });
const { window } = dom;

// ---- Stubs for things jsdom lacks ----
const noopCtx = new Proxy({}, {
  get(_t, p) { if (p === 'canvas') return { width: 800, height: 600 }; return () => {}; },
  set() { return true; }
});
window.HTMLCanvasElement.prototype.getContext = () => noopCtx;
window.Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 });
window.AudioContext = class { createOscillator() { return { connect() {}, start() {}, stop() {}, frequency: {}, type: '' }; } createGain() { return { connect() {}, gain: { value: 0, exponentialRampToValueAtTime() {} } }; } get destination() { return {}; } get currentTime() { return 0; } };
window.confirm = () => true;
window.alert = () => {};

const errors = [];
window.addEventListener('error', (e) => errors.push(e.message || String(e)));

// ---- Load scripts in the order index.html declares them ----
const scripts = [
  'js/engine/utils.js', 'js/engine/input.js', 'js/engine/object.js', 'js/engine/physics.js',
  'js/engine/renderer.js', 'js/engine/behaviors.js', 'js/engine/engine.js', 'js/engine/all.js',
  'js/editor/state.js', 'js/editor/palette.js', 'js/editor/canvas-view.js',
  'js/editor/inspector.js', 'js/editor/tree.js', 'js/editor/project-io.js', 'js/editor/app.js'
];

let failures = 0;
function assert(cond, msg) { if (cond) console.log('  ✓ ' + msg); else { console.log('  ✗ ' + msg); failures++; } }

try {
  const ctx = dom.getInternalVMContext();
  for (const s of scripts) {
    const code = await fs.readFile(path.join(ROOT, 'public', s), 'utf8');
    vm.runInContext(code, ctx, { filename: s });
  }
} catch (e) {
  console.log('  ✗ script evaluation threw:', e.message);
  console.log(e.stack);
  failures++;
}

const App = window.App;
const GE = window.GE;

console.log('Smoke: globals present');
assert(typeof App === 'object', 'App namespace exists');
assert(typeof GE === 'object' && typeof GE.GEngine === 'function', 'engine runtime present');

console.log('Smoke: initial scene seeded');
const paletteCount = document_count(window, '#palette');
assert(paletteCount > 0, `palette rendered (${paletteCount} items)`);
assert(Array.isArray(App.project.objects) && App.project.objects.length > 0, `project seeded with ${App.project.objects.length} objects`);
assert(window.document.querySelectorAll('#tree .tree-row').length > 0, 'hierarchy tree rendered');

console.log('Smoke: add / select / inspect an object');
const before = App.project.objects.length;
const rect = App.addObject('rectangle');
assert(App.project.objects.length === before + 1, 'addObject increased object count');
App.select(rect.id);
assert(App.selectedId === rect.id, 'object selected');
assert(window.document.querySelectorAll('#props .field').length > 0, 'properties panel rendered for selection');

console.log('Smoke: add a behavior + action via API and run');
rect.behaviors.push({ id: 'b1', trigger: 'onClick', enabled: true, params: {}, actions: [{ type: 'setColor', params: { color: '#ff0000' } }, { type: 'addScore', params: { value: 5 } }] });
App.refreshInspector();
assert(window.document.querySelectorAll('#behaviors .behavior').length > 0, 'events panel renders behavior');

// drive the runtime with the live project
const eng = new GE.GEngine(App.serialize(), { width: 0, height: 0, style: {}, getContext: () => noopCtx, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) });
eng.buildScene();
const live = eng.objects.find((o) => o.id === rect.id);
eng.input.pointer.x = live.x + 5; eng.input.pointer.y = live.y + 5; eng.input.pointer.justUp = true;
eng.update(1 / 60);
assert(live.color === '#ff0000', `onClick behavior ran (color=${live.color})`);
assert(eng.score === 5, `addScore action ran (score=${eng.score})`);

console.log('Smoke: load an example');
App.loadExample('platformer');
assert(App.project.objects.some((o) => o.tags.includes('player')), 'platformer example has a player');
assert(App.project.objects.some((o) => o.tags.includes('coin')), 'platformer example has coins');

console.log('Smoke: serialize round-trips');
const round = JSON.parse(JSON.stringify(App.serialize()));
assert(round.objects.some((o) => o.tags.includes('coin')), 'serialized project keeps example data');

console.log('Smoke: no uncaught window errors');
assert(errors.length === 0, `no window errors (${errors.length})` + (errors.length ? ' -> ' + errors.join('; ') : ''));

console.log('');
if (failures === 0) { console.log('EDITOR SMOKE TEST PASSED ✓'); process.exit(0); }
else { console.log(failures + ' editor smoke check(s) FAILED ✗'); process.exit(1); }

function document_count(win, sel) {
  // count direct .palette-item elements
  return win.document.querySelectorAll('.palette-item').length;
}
