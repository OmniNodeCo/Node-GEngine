/**
 * Headless runtime test for Node-GEngine. Stubs the minimal browser globals
 * the engine touches, then drives the game loop manually to verify gravity,
 * collisions, and the no-code behavior executor.
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALL_PATH = path.join(__dirname, '..', 'public', 'js', 'engine', 'all.js');

// ---- Minimal browser stubs ----
const noopCtx = new Proxy({}, {
  get(_t, prop) {
    if (prop === 'canvas') return { width: 800, height: 600 };
    return (..._a) => {};
  },
  set() { return true; }
});
function makeCanvas() {
  return {
    width: 800, height: 600, style: {},
    getContext: () => noopCtx,
    addEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 })
  };
}
class FakeAudioCtx {
  createOscillator() { return { connect() {}, start() {}, stop() {}, frequency: {}, type: '' }; }
  createGain() { return { connect() {}, gain: { value: 0, exponentialRampToValueAtTime() {} } }; }
  get destination() { return {}; }
  get currentTime() { return 0; }
}
globalThis.window = globalThis;
globalThis.document = { createElement: () => makeCanvas(), addEventListener() {}, getElementById: () => null };
globalThis.addEventListener = () => {};
globalThis.Image = class { set src(_v) {} get complete() { return false; } get naturalWidth() { return 0; } };
globalThis.AudioContext = FakeAudioCtx;
globalThis.performance = { now: () => Date.now() };
globalThis.requestAnimationFrame = () => 0;

// ---- Load the bundled engine ----
await import(pathToFileURL(ALL_PATH).href);
const GE = globalThis.GE;
const GEngine = globalThis.GEngine;

let failures = 0;
function assert(cond, msg) {
  if (cond) { console.log('  ✓ ' + msg); }
  else { console.log('  ✗ ' + msg); failures++; }
}

// ---- Test 1: gravity integration ----
console.log('Test 1: gravity pulls a dynamic body down');
{
  const proj = {
    width: 800, height: 600, background: '#000', gravity: 1000,
    objects: [{
      id: 'ball', name: 'Ball', type: 'circle', x: 100, y: 100, width: 40, height: 40,
      color: '#fff', physics: { enabled: true, body: 'dynamic', gravityScale: 1, bounciness: 0, friction: 0, collider: true, shape: 'circle', velocityX: 0, velocityY: 0 },
      tags: [], behaviors: []
    }]
  };
  const eng = new GEngine(proj, makeCanvas());
  eng.buildScene();
  const ball = eng.objects[0];
  const y0 = ball.y;
  for (let i = 0; i < 60; i++) eng.update(1 / 60); // ~1 second
  assert(ball.y > y0 + 100, `ball fell (y ${y0} -> ${ball.y.toFixed(1)})`);
  assert(ball.vy > 0, `ball gained downward velocity (vy=${ball.vy.toFixed(1)})`);
}

// ---- Test 2: collision + no-code onCollision behavior ----
console.log('Test 2: collision triggers destroy + addScore');
{
  const proj = {
    width: 800, height: 600, background: '#000', gravity: 0,
    objects: [
      { id: 'player', name: 'Player', type: 'player', x: 100, y: 100, width: 40, height: 40, color: '#4f9dff',
        physics: { enabled: true, body: 'dynamic', gravityScale: 0, bounciness: 0, friction: 0, collider: true, shape: 'rect', velocityX: 0, velocityY: 0 },
        tags: ['player'], behaviors: [] },
      { id: 'coin', name: 'Coin', type: 'coin', x: 110, y: 110, width: 30, height: 30, color: '#fc3',
        physics: { enabled: true, body: 'static', gravityScale: 0, bounciness: 0, friction: 0, collider: true, shape: 'circle', velocityX: 0, velocityY: 0 },
        tags: ['coin'],
        behaviors: [{ id: 'b1', trigger: 'onCollision', enabled: true, params: { withTag: 'player' },
          actions: [{ type: 'destroy', params: {} }, { type: 'addScore', params: { value: 1 } }, { type: 'playSound', params: { freq: 880, duration: 80 } }] }] }
    ]
  };
  const eng = new GEngine(proj, makeCanvas());
  eng.buildScene();
  for (let i = 0; i < 5; i++) eng.update(1 / 60);
  assert(eng.objects.length === 1, `coin destroyed on collision (remaining=${eng.objects.length})`);
  assert(eng.score === 1, `score incremented (score=${eng.score})`);
}

// ---- Test 3: onUpdate action (moveBy) ----
console.log('Test 3: onUpdate moveBy action advances object');
{
  const proj = {
    width: 800, height: 600, background: '#000', gravity: 0,
    objects: [{
      id: 'm', name: 'Mover', type: 'rectangle', x: 0, y: 0, width: 30, height: 30, color: '#fff',
      physics: { enabled: false, body: 'dynamic', collider: false }, tags: [],
      behaviors: [{ id: 'b', trigger: 'onUpdate', enabled: true, params: {}, actions: [{ type: 'moveBy', params: { dx: 5, dy: 0 } }] }]
    }]
  };
  const eng = new GEngine(proj, makeCanvas());
  eng.buildScene();
  const m = eng.objects[0];
  const x0 = m.x;
  for (let i = 0; i < 10; i++) eng.update(1 / 60);
  assert(Math.abs(m.x - (x0 + 50)) < 1e-6, `moved 5px/frame for 10 frames (x=${m.x})`);
}

// ---- Test 4: physics floor stops a falling body (restitution) ----
console.log('Test 4: a dynamic body rests on a static floor');
{
  const proj = {
    width: 800, height: 600, background: '#000', gravity: 1200,
    objects: [
      { id: 'floor', name: 'Floor', type: 'platform', x: 0, y: 500, width: 800, height: 40, color: '#666',
        physics: { enabled: true, body: 'static', collider: true, shape: 'rect' }, tags: ['ground'], behaviors: [] },
      { id: 'box', name: 'Box', type: 'rectangle', x: 100, y: 100, width: 40, height: 40, color: '#fff',
        physics: { enabled: true, body: 'dynamic', gravityScale: 1, bounciness: 0.1, friction: 0.1, collider: true, shape: 'rect', velocityX: 0, velocityY: 0 }, tags: [], behaviors: [] }
    ]
  };
  const eng = new GEngine(proj, makeCanvas());
  eng.buildScene();
  const box = eng.objects.find((o) => o.id === 'box');
  for (let i = 0; i < 300; i++) eng.update(1 / 60); // 5 seconds
  assert(box.y + box.height <= 541 && box.y + box.height >= 499, `box rests near floor (bottom=${box.y + box.height})`);
  assert(box.vy <= 5, `box vertical velocity settled (vy=${box.vy.toFixed(2)})`);
}

console.log('');
if (failures === 0) console.log('ALL RUNTIME TESTS PASSED ✓');
else { console.log(failures + ' test(s) FAILED ✗'); process.exit(1); }
