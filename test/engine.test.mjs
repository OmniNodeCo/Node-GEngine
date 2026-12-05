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
    removeEventListener: () => {},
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
globalThis.removeEventListener = () => {};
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

// ---- Test 5: blueprint graph execution (event → action) ----
console.log('Test 5: blueprint graph fires onClick → addScore + branch');
{
  const proj = {
    width: 800, height: 600, background: '#000', gravity: 0,
    objects: [{
      id: 'g', name: 'G', type: 'rectangle', x: 100, y: 100, width: 40, height: 40, color: '#fff',
      physics: { enabled: false, collider: false }, tags: [], behaviors: [],
      graph: {
        nodes: [
          { id: 'n1', type: 'event:onClick', x: 0, y: 0, params: {} },
          { id: 'n2', type: 'ctrl:branch', x: 0, y: 0, params: { cond: 'Always true' } },
          { id: 'n3', type: 'action:addScore', x: 0, y: 0, params: { value: 10 } },
          { id: 'n4', type: 'action:destroy', x: 0, y: 0, params: {} }
        ],
        edges: [
          { id: 'e1', from: { node: 'n1', pin: 'exec' }, to: { node: 'n2', pin: 'exec' } },
          { id: 'e2', from: { node: 'n2', pin: 'true' }, to: { node: 'n3', pin: 'exec' } },
          { id: 'e3', from: { node: 'n3', pin: 'exec' }, to: { node: 'n4', pin: 'exec' } }
        ]
      }
    }]
  };
  const eng = new GEngine(proj, makeCanvas());
  eng.buildScene();
  const o = eng.objects[0];
  eng.input.pointer.x = o.x + 5; eng.input.pointer.y = o.y + 5;
  eng.input.pointer.justUp = true;
  eng.update(1 / 60);
  assert(eng.score === 10, `graph added score (score=${eng.score})`);
  assert(o._destroyed === true, 'graph chain reached destroy node');
}

// ---- Test 6: keyframe animation autoplay ----
console.log('Test 6: autoplay clip moves the object over its duration');
{
  const proj = {
    width: 800, height: 600, background: '#000', gravity: 0,
    objects: [{
      id: 'a', name: 'A', type: 'rectangle', x: 0, y: 0, width: 20, height: 20, color: '#fff',
      physics: { enabled: false, collider: false }, tags: [], behaviors: [],
      animations: [{
        id: 'c1', name: 'Slide', duration: 1, loop: true, autoplay: true,
        tracks: { x: [{ t: 0, v: 0, easing: 'linear' }, { t: 1, v: 100, easing: 'linear' }] }
      }]
    }]
  };
  const eng = new GEngine(proj, makeCanvas());
  eng.start(); // fires autoplay setup (rAF is stubbed, so drive updates manually)
  const o = eng.objects[0];
  for (let i = 0; i < 30; i++) eng.update(1 / 60); // 0.5s
  assert(Math.abs(o.x - 50) < 2, `x interpolated to ~50 at t=0.5 (x=${o.x.toFixed(1)})`);
  for (let i = 0; i < 30; i++) eng.update(1 / 60); // 1.0s total → wraps (loop)
  assert(o.x < 20, `loop wrapped back near start (x=${o.x.toFixed(1)})`);
  eng.stop();
}

// ---- Test 7: blueprint Wait node uses engine.defer ----
console.log('Test 7: defer() schedules callbacks across frames');
{
  const proj = {
    width: 800, height: 600, background: '#000', gravity: 0,
    objects: [{
      id: 'w', name: 'W', type: 'rectangle', x: 0, y: 0, width: 20, height: 20, color: '#fff',
      physics: { enabled: false, collider: false }, tags: [], behaviors: []
    }]
  };
  const eng = new GEngine(proj, makeCanvas());
  eng.buildScene();
  let fired = 0;
  eng.defer(100, () => { fired++; });
  for (let i = 0; i < 3; i++) eng.update(1 / 60); // 50ms
  assert(fired === 0, 'not fired before 100ms');
  for (let i = 0; i < 4; i++) eng.update(1 / 60); // +66ms → past 100ms
  assert(fired === 1, `fired once after delay (fired=${fired})`);
}

// ---- Test 8: playAnimation / stopAnimation actions ----
console.log('Test 8: playAnimation action starts a named clip');
{
  const proj = {
    width: 800, height: 600, background: '#000', gravity: 0,
    objects: [{
      id: 'p', name: 'P', type: 'rectangle', x: 0, y: 0, width: 20, height: 20, color: '#fff',
      physics: { enabled: false, collider: false }, tags: [],
      behaviors: [{ id: 'b', trigger: 'onStart', enabled: true, params: {}, actions: [
        { type: 'playAnimation', params: { clip: 'Spin', speed: 1 } }
      ] }],
      animations: [{
        id: 'c1', name: 'Spin', duration: 2, loop: true, autoplay: false,
        tracks: { rotation: [{ t: 0, v: 0, easing: 'linear' }, { t: 2, v: 360, easing: 'linear' }] }
      }]
    }]
  };
  const eng = new GEngine(proj, makeCanvas());
  eng.start();
  const o = eng.objects[0];
  assert(!!o._animator, 'onStart behavior started the animator');
  eng.update(1 / 60);
  assert(o.rotation > 0, `rotation advancing (rot=${o.rotation.toFixed(1)})`);
  eng.stopAnimation(o);
  assert(o._animator === null, 'stopAnimation cleared the animator');
}

// ---- Test 9: data node feeds an action param pin ----
console.log('Test 9: Number data node overrides addScore value via p_value pin');
{
  const proj = {
    width: 800, height: 600, background: '#000', gravity: 0,
    objects: [{
      id: 'd', name: 'D', type: 'rectangle', x: 0, y: 0, width: 20, height: 20, color: '#fff',
      physics: { enabled: false, collider: false }, tags: [], behaviors: [],
      graph: {
        nodes: [
          { id: 'n1', type: 'event:onStart', x: 0, y: 0, params: {} },
          { id: 'n2', type: 'action:addScore', x: 0, y: 0, params: { value: 1 } },
          { id: 'n3', type: 'data:const', x: 0, y: 0, params: { value: 42 } }
        ],
        edges: [
          { id: 'e1', from: { node: 'n1', pin: 'exec' }, to: { node: 'n2', pin: 'exec' } },
          { id: 'e2', from: { node: 'n3', pin: 'value' }, to: { node: 'n2', pin: 'p_value' } }
        ]
      }
    }]
  };
  const eng = new GEngine(proj, makeCanvas());
  eng.buildScene();
  eng._fire(eng.objects[0], 'onStart', {});
  assert(eng.score === 42, `data pin overrode static param (score=${eng.score}, expected 42 not 1)`);
}

console.log('');
if (failures === 0) console.log('ALL RUNTIME TESTS PASSED ✓');
else { console.log(failures + ' test(s) FAILED ✗'); process.exit(1); }
