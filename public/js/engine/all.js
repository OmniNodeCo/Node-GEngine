/* ===== Node-GEngine runtime (bundled) ===== */
(function(global){ if(!global.GE) global.GE={}; })(typeof window!=='undefined'?window:globalThis);

/* ----- utils.js ----- */
(function (global) {
  const GE = (global.GE = global.GE || {});

  const utils = {
    clamp(v, min, max) {
      return v < min ? min : v > max ? max : v;
    },
    lerp(a, b, t) {
      return a + (b - a) * t;
    },
    rand(min, max) {
      return min + Math.random() * (max - min);
    },
    uid(prefix) {
      return (prefix || 'o') + '_' + Math.random().toString(36).slice(2, 9);
    },
    deepClone(obj) {
      return JSON.parse(JSON.stringify(obj));
    },
    // Axis-aligned bounding box from a game object (top-left x,y,w,h)
    aabb(o) {
      return { x: o.x, y: o.y, w: o.width, h: o.height };
    },
    // Center point of an object
    center(o) {
      return { x: o.x + o.width / 2, y: o.y + o.height / 2 };
    },
    rectsOverlap(a, b) {
      return (
        a.x < b.x + b.w &&
        a.x + a.w > b.x &&
        a.y < b.y + b.h &&
        a.y + a.h > b.y
      );
    },
    circleFrom(o) {
      const c = utils.center(o);
      return { x: c.x, y: c.y, r: Math.max(o.width, o.height) / 2 };
    },
    circlesOverlap(a, b) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const rr = a.r + b.r;
      return dx * dx + dy * dy <= rr * rr;
    },
    pointInRect(px, py, r) {
      return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
    },
    // Convert "#rrggbb" + alpha(0..1) to rgba()
    withAlpha(hex, alpha) {
      if (typeof hex !== 'string') return hex;
      let h = hex.replace('#', '');
      if (h.length === 3) h = h.split('').map((c) => c + c).join('');
      const n = parseInt(h, 16);
      if (isNaN(n)) return hex;
      const r = (n >> 16) & 255;
      const g = (n >> 8) & 255;
      const b = n & 255;
      return `rgba(${r},${g},${b},${alpha})`;
    },
    escapeHtml(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
      );
    }
  };

  GE.utils = utils;
})(typeof window !== 'undefined' ? window : globalThis);

/* ----- input.js ----- */
(function (global) {
  const GE = (global.GE = global.GE || {});

  class InputManager {
    constructor(canvas) {
      this.canvas = canvas;
      this.keys = new Set();
      this.justPressed = new Set();
      this.justReleased = new Set();
      this.pointer = { x: 0, y: 0, down: false, justDown: false, justUp: false };
      this._bind();
    }

    _bind() {
      const c = this.canvas;
      const norm = (e) => {
        const r = c.getBoundingClientRect();
        const sx = c.width / r.width;
        const sy = c.height / r.height;
        return {
          x: (e.clientX - r.left) * sx,
          y: (e.clientY - r.top) * sy
        };
      };

      this._onKeyDown = (e) => {
        const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        if (!this.keys.has(k)) this.justPressed.add(k);
        this.keys.add(k);
        // Prevent scrolling on space/arrows while playing
        if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
          if (e.target === c || e.target === document.body) e.preventDefault();
        }
      };
      this._onKeyUp = (e) => {
        const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        this.keys.delete(k);
        this.justReleased.add(k);
      };
      this._onPointerDown = (e) => {
        const p = norm(e);
        this.pointer.x = p.x;
        this.pointer.y = p.y;
        this.pointer.down = true;
        this.pointer.justDown = true;
      };
      this._onPointerMove = (e) => {
        const p = norm(e);
        this.pointer.x = p.x;
        this.pointer.y = p.y;
      };
      this._onPointerUp = () => {
        this.pointer.down = false;
        this.pointer.justUp = true;
      };

      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      c.addEventListener('pointerdown', this._onPointerDown);
      c.addEventListener('pointermove', this._onPointerMove);
      window.addEventListener('pointerup', this._onPointerUp);
    }

    destroy() {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      window.removeEventListener('pointerup', this._onPointerUp);
    }

    isDown(k) {
      return this.keys.has(k);
    }
    pressed(k) {
      return this.justPressed.has(k);
    }
    released(k) {
      return this.justReleased.has(k);
    }

    // Called at the end of each frame to clear edge states.
    endFrame() {
      this.justPressed.clear();
      this.justReleased.clear();
      this.pointer.justDown = false;
      this.pointer.justUp = false;
    }
  }

  GE.InputManager = InputManager;
})(typeof window !== 'undefined' ? window : globalThis);

/* ----- object.js ----- */
(function (global) {
  const GE = (global.GE = global.GE || {});

  function defaultPhysics() {
    return {
      enabled: false,
      body: 'dynamic', // 'dynamic' | 'static'
      gravityScale: 1,
      bounciness: 0.2,
      friction: 0.1,
      collider: true,
      shape: 'rect' // 'rect' | 'circle'
    };
  }

  class GameObject {
    constructor(def) {
      def = def || {};
      this.id = def.id || GE.utils.uid('obj');
      this.name = def.name || 'Object';
      this.type = def.type || 'rectangle';
      this.x = def.x ?? 100;
      this.y = def.y ?? 100;
      this.width = def.width ?? 80;
      this.height = def.height ?? 80;
      this.rotation = def.rotation ?? 0; // degrees
      this.scaleX = def.scaleX ?? 1;
      this.scaleY = def.scaleY ?? 1;
      this.color = def.color || '#4f9dff';
      this.text = def.text || '';
      this.fontSize = def.fontSize ?? 20;
      this.fontFamily = def.fontFamily || 'system-ui, sans-serif';
      this.image = def.image || '';
      this.visible = def.visible !== false;
      this.locked = !!def.locked;
      this.opacity = def.opacity ?? 1;
      this.anchor = def.anchor || 'center'; // 'center' | 'topleft'
      this.tags = def.tags ? def.tags.slice() : [];

      const p = Object.assign(defaultPhysics(), def.physics || {});
      this.physics = p;

      // Live velocities (px/sec)
      this.vx = p.velocityX || 0;
      this.vy = p.velocityY || 0;

      this.behaviors = (def.behaviors || []).map((b) => ({
        id: b.id || GE.utils.uid('bhv'),
        trigger: b.trigger || 'onUpdate',
        enabled: b.enabled !== false,
        params: b.params || {},
        actions: (b.actions || []).map((a) => ({
          type: a.type,
          params: a.params || {}
        }))
      }));

      // Blueprint-style node graph (Unreal-like visual scripting)
      this.graph = def.graph && Array.isArray(def.graph.nodes) ? def.graph : null;

      // Keyframe animation clips ({id, name, duration, loop, autoplay, tracks})
      this.animations = Array.isArray(def.animations) ? def.animations : [];

      // Runtime-only
      this._timers = {}; // trigger-keyed accumulators
      this._graphTimers = {}; // blueprint onTimer node accumulators (node-id keyed)
      this._animator = null; // active GE.Animator
      this._destroyed = false;
    }

    get center() {
      return { x: this.x + this.width / 2, y: this.y + this.height / 2 };
    }

    reset() {
      // Restore initial physics-derived velocities
      this.vx = this.physics.velocityX || 0;
      this.vy = this.physics.velocityY || 0;
      this._timers = {};
      this._graphTimers = {};
      this._animator = null;
      this._destroyed = false;
    }

    // Apply this object's transform to the 2D context so subsequent draws
    // are centered (rotation + scale around the anchor).
    applyTransform(ctx) {
      const cx = this.x + this.width / 2;
      const cy = this.y + this.height / 2;
      ctx.translate(cx, cy);
      ctx.rotate((this.rotation * Math.PI) / 180);
      ctx.scale(this.scaleX, this.scaleY);
      ctx.translate(-this.width / 2, -this.height / 2);
    }

    hasTag(tag) {
      return this.tags.includes(tag);
    }
  }

  GE.GameObject = GameObject;
  GE.defaultPhysics = defaultPhysics;
})(typeof window !== 'undefined' ? window : globalThis);

/* ----- physics.js ----- */
(function (global) {
  const GE = (global.GE = global.GE || {});
  const u = GE.utils;

  function colliderOf(o) {
    if (!o.physics.enabled || !o.physics.collider || !o.visible) return null;
    if (o.physics.shape === 'circle') {
      const c = o.center;
      return { kind: 'circle', x: c.x, y: c.y, r: Math.max(o.width, o.height) / 2, obj: o };
    }
    return { kind: 'rect', x: o.x, y: o.y, w: o.width, h: o.height, obj: o };
  }

  // Returns {nx, ny, depth} if a and b overlap, else null
  function resolve(a, b) {
    if (a.kind === 'rect' && b.kind === 'rect') {
      const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
      const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      const dx = bc.x - ac.x;
      const dy = bc.y - ac.y;
      const ox = a.w / 2 + b.w / 2 - Math.abs(dx);
      const oy = a.h / 2 + b.h / 2 - Math.abs(dy);
      if (ox > 0 && oy > 0) {
        if (ox < oy) return { nx: dx < 0 ? -1 : 1, ny: 0, depth: ox };
        return { nx: 0, ny: dy < 0 ? -1 : 1, depth: oy };
      }
      return null;
    }
    if (a.kind === 'circle' && b.kind === 'circle') {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      let dist = Math.hypot(dx, dy);
      const rsum = a.r + b.r;
      if (dist < rsum) {
        if (dist === 0) return { nx: 0, ny: -1, depth: rsum };
        return { nx: dx / dist, ny: dy / dist, depth: rsum - dist };
      }
      return null;
    }
    // Mixed: approximate the circle with its bounding box.
    if (a.kind === 'circle') {
      const boxB = { kind: 'rect', x: b.x, y: b.y, w: b.w, h: b.h, obj: b.obj };
      const boxA = { kind: 'rect', x: a.x - a.r, y: a.y - a.r, w: a.r * 2, h: a.r * 2, obj: a.obj };
      return resolve(boxA, boxB);
    }
    return resolve(b, a);
  }

  class PhysicsWorld {
    constructor(engine) {
      this.engine = engine;
    }

    step(objects, dt) {
      const gravity = this.engine.project.gravity || 0;
      const colliders = [];

      for (const o of objects) {
        if (!o.physics.enabled) continue;
        if (o.physics.body === 'dynamic') {
          o.vy += gravity * o.physics.gravityScale * dt;
          // horizontal friction / damping
          const f = Math.min(1, o.physics.friction * dt);
          o.vx -= o.vx * f;
          o.x += o.vx * dt;
          o.y += o.vy * dt;
        }
        const c = colliderOf(o);
        if (c) colliders.push(c);
      }

      // Narrow-phase collision detection & resolution
      for (let i = 0; i < colliders.length; i++) {
        for (let j = i + 1; j < colliders.length; j++) {
          const a = colliders[i];
          const b = colliders[j];
          const hit = resolve(a, b);
          if (!hit) continue;

          const aDyn = a.obj.physics.body === 'dynamic';
          const bDyn = b.obj.physics.body === 'dynamic';
          const rest =
            (a.obj.physics.bounciness + b.obj.physics.bounciness) / 2;

          // Positional correction. `hit` normal points from `a` toward `b`,
          // so we push `b` along +normal and `a` along -normal.
          if (aDyn && bDyn) {
            a.obj.x -= (hit.nx * hit.depth) / 2;
            a.obj.y -= (hit.ny * hit.depth) / 2;
            b.obj.x += (hit.nx * hit.depth) / 2;
            b.obj.y += (hit.ny * hit.depth) / 2;
          } else if (aDyn) {
            a.obj.x -= hit.nx * hit.depth;
            a.obj.y -= hit.ny * hit.depth;
          } else if (bDyn) {
            b.obj.x += hit.nx * hit.depth;
            b.obj.y += hit.ny * hit.depth;
          }

          // Velocity reflection along each body's outward normal.
          this._reflect(a.obj, -hit.nx, -hit.ny, rest, aDyn);
          this._reflect(b.obj, hit.nx, hit.ny, rest, bDyn);

          // Emit collision event to the engine
          this.engine.onCollision(a.obj, b.obj);
        }
      }
    }

    _reflect(o, nx, ny, rest, isDynamic) {
      if (!isDynamic) return;
      const vn = o.vx * nx + o.vy * ny; // velocity along normal
      if (vn < 0) {
        o.vx -= (1 + rest) * vn * nx;
        o.vy -= (1 + rest) * vn * ny;
      }
    }
  }

  GE.PhysicsWorld = PhysicsWorld;
})(typeof window !== 'undefined' ? window : globalThis);

/* ----- renderer.js ----- */
(function (global) {
  const GE = (global.GE = global.GE || {});

  // Map of object "type" to a default vector shape when no image is set.
  const SHAPE_BY_TYPE = {
    rectangle: 'rect',
    sprite: 'rect',
    image: 'rect',
    button: 'rect',
    player: 'rect',
    platform: 'rect',
    enemy: 'circle',
    coin: 'circle',
    circle: 'circle',
    text: 'text',
    background: 'rect'
  };

  class Renderer {
    constructor(ctx) {
      this.ctx = ctx;
      this._images = new Map();
    }

    getImage(url) {
      if (!url) return null;
      if (this._images.has(url)) return this._images.get(url);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = url;
      this._images.set(url, img); // may not be loaded yet
      return img;
    }

    clear(project) {
      const ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.fillStyle = project.background || '#0b0f17';
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    }

    draw(project, objects) {
      const ctx = this.ctx;
      this.clear(project);
      for (const o of objects) {
        if (!o.visible) continue;
        this.drawObject(o);
      }
    }

    drawObject(o) {
      const ctx = this.ctx;
      ctx.save();
      ctx.globalAlpha = u_clamp(o.opacity, 0, 1);
      o.applyTransform(ctx);

      const shape = SHAPE_BY_TYPE[o.type] || 'rect';

      if (o.image) {
        const img = this.getImage(o.image);
        if (img && img.complete && img.naturalWidth) {
          ctx.drawImage(img, 0, 0, o.width, o.height);
        } else {
          this._placeholder(o);
        }
      } else if (shape === 'text') {
        this._text(o);
      } else if (shape === 'circle') {
        ctx.fillStyle = o.color;
        ctx.beginPath();
        ctx.arc(o.width / 2, o.height / 2, Math.max(o.width, o.height) / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // rectangle-like
        ctx.fillStyle = o.color;
        this._roundRect(0, 0, o.width, o.height, 6);
        ctx.fill();
        if (o.type === 'button') {
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(255,255,255,0.7)';
          this._roundRect(0, 0, o.width, o.height, 6);
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    _placeholder(o) {
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(0, 0, o.width, o.height);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('img', o.width / 2, o.height / 2);
    }

    _text(o) {
      const ctx = this.ctx;
      ctx.fillStyle = o.color;
      ctx.font = `${o.fontSize}px ${o.fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = String(o.text).split('\n');
      const lh = o.fontSize * 1.2;
      const total = lines.length * lh;
      let y = o.height / 2 - total / 2 + lh / 2;
      for (const line of lines) {
        ctx.fillText(line, o.width / 2, y);
        y += lh;
      }
    }

    _roundRect(x, y, w, h, r) {
      const ctx = this.ctx;
      r = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  function u_clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  GE.Renderer = Renderer;
  GE.SHAPE_BY_TYPE = SHAPE_BY_TYPE;
})(typeof window !== 'undefined' ? window : globalThis);

/* ----- behaviors.js ----- */
(function (global) {
  const GE = (global.GE = global.GE || {});

  const TRIGGER_DEFS = [
    { id: 'onStart', label: 'On Start', category: 'Lifecycle', params: [] },
    { id: 'onUpdate', label: 'On Update (every frame)', category: 'Lifecycle', params: [] },
    { id: 'onClick', label: 'On Click', category: 'Pointer', params: [] },
    { id: 'onPointerDown', label: 'On Pointer Down', category: 'Pointer', params: [] },
    { id: 'onPointerUp', label: 'On Pointer Up', category: 'Pointer', params: [] },
    { id: 'onKeyDown', label: 'On Key Down', category: 'Input', params: [
      { key: 'key', label: 'Key', type: 'key', default: 'ArrowUp' }
    ] },
    { id: 'onKeyUp', label: 'On Key Up', category: 'Input', params: [
      { key: 'key', label: 'Key', type: 'key', default: 'ArrowUp' }
    ] },
    { id: 'onCollision', label: 'On Collision', category: 'Physics', params: [
      { key: 'withTag', label: 'With tag (blank = any)', type: 'text', default: '' }
    ] },
    { id: 'onTimer', label: 'On Timer (repeating)', category: 'Time', params: [
      { key: 'ms', label: 'Interval (ms)', type: 'number', default: 1000 }
    ] }
  ];

  const ACTION_DEFS = [
    { id: 'moveBy', label: 'Move By', category: 'Transform', params: [
      { key: 'dx', label: 'Δ X', type: 'number', default: 0 },
      { key: 'dy', label: 'Δ Y', type: 'number', default: 0 }
    ] },
    { id: 'moveTo', label: 'Move To', category: 'Transform', params: [
      { key: 'x', label: 'X', type: 'number', default: 0 },
      { key: 'y', label: 'Y', type: 'number', default: 0 }
    ] },
    { id: 'rotateBy', label: 'Rotate By', category: 'Transform', params: [
      { key: 'deg', label: 'Degrees', type: 'number', default: 15 }
    ] },
    { id: 'scaleBy', label: 'Scale By', category: 'Transform', params: [
      { key: 'sx', label: 'Scale X', type: 'number', default: 1 },
      { key: 'sy', label: 'Scale Y', type: 'number', default: 1 }
    ] },
    { id: 'setVelocity', label: 'Set Velocity', category: 'Physics', params: [
      { key: 'vx', label: 'Vel X (px/s)', type: 'number', default: 0 },
      { key: 'vy', label: 'Vel Y (px/s)', type: 'number', default: 0 }
    ] },
    { id: 'setVelocityX', label: 'Set Velocity X', category: 'Physics', params: [
      { key: 'vx', label: 'Vel X (px/s)', type: 'number', default: 200 }
    ] },
    { id: 'setVelocityY', label: 'Set Velocity Y', category: 'Physics', params: [
      { key: 'vy', label: 'Vel Y (px/s)', type: 'number', default: 0 }
    ] },
    { id: 'jump', label: 'Jump', category: 'Physics', params: [
      { key: 'force', label: 'Force (px/s)', type: 'number', default: 500 }
    ] },
    { id: 'moveTowardPointer', label: 'Move Toward Pointer', category: 'Physics', params: [
      { key: 'speed', label: 'Speed (px/s)', type: 'number', default: 250 }
    ] },
    { id: 'randomizePosition', label: 'Random Position', category: 'Transform', params: [] },
    { id: 'setColor', label: 'Set Color', category: 'Appearance', params: [
      { key: 'color', label: 'Color', type: 'color', default: '#ff5577' }
    ] },
    { id: 'setOpacity', label: 'Set Opacity', category: 'Appearance', params: [
      { key: 'alpha', label: 'Opacity (0–1)', type: 'number', default: 0.5 }
    ] },
    { id: 'setText', label: 'Set Text', category: 'Appearance', params: [
      { key: 'text', label: 'Text', type: 'text', default: 'Hello!' }
    ] },
    { id: 'show', label: 'Show', category: 'Appearance', params: [] },
    { id: 'hide', label: 'Hide', category: 'Appearance', params: [] },
    { id: 'toggleVisible', label: 'Toggle Visible', category: 'Appearance', params: [] },
    { id: 'destroy', label: 'Destroy (remove)', category: 'Object', params: [] },
    { id: 'spawn', label: 'Spawn Clone', category: 'Object', params: [
      { key: 'name', label: 'Clone object named', type: 'text', default: '' },
      { key: 'x', label: 'X', type: 'number', default: 0 },
      { key: 'y', label: 'Y', type: 'number', default: 0 }
    ] },
    { id: 'addScore', label: 'Add Score', category: 'Game', params: [
      { key: 'value', label: 'Value', type: 'number', default: 1 }
    ] },
    { id: 'setScore', label: 'Set Score', category: 'Game', params: [
      { key: 'value', label: 'Value', type: 'number', default: 0 }
    ] },
    { id: 'playSound', label: 'Play Sound', category: 'Game', params: [
      { key: 'freq', label: 'Frequency (Hz)', type: 'number', default: 440 },
      { key: 'duration', label: 'Duration (ms)', type: 'number', default: 120 }
    ] },
    { id: 'playAnimation', label: 'Play Animation', category: 'Animation', params: [
      { key: 'clip', label: 'Clip name (blank = first)', type: 'text', default: '' },
      { key: 'speed', label: 'Speed (×)', type: 'number', default: 1 }
    ] },
    { id: 'stopAnimation', label: 'Stop Animation', category: 'Animation', params: [] }
  ];

  // ---------- Executor ----------
  // Run all actions of a behavior on `obj`.
  function runBehavior(obj, behavior, engine, ctx) {
    if (!behavior.enabled) return;
    for (const action of behavior.actions) {
      executeAction(obj, action, engine, ctx);
    }
  }

  function executeAction(obj, action, engine, ctx) {
    const p = action.params || {};
    switch (action.type) {
      case 'moveBy':
        obj.x += Number(p.dx) || 0;
        obj.y += Number(p.dy) || 0;
        break;
      case 'moveTo':
        obj.x = Number(p.x) || 0;
        obj.y = Number(p.y) || 0;
        break;
      case 'rotateBy':
        obj.rotation += Number(p.deg) || 0;
        break;
      case 'scaleBy':
        obj.scaleX *= Number(p.sx) || 1;
        obj.scaleY *= Number(p.sy) || 1;
        break;
      case 'setVelocity':
        obj.vx = Number(p.vx) || 0;
        obj.vy = Number(p.vy) || 0;
        break;
      case 'setVelocityX':
        obj.vx = Number(p.vx) || 0;
        break;
      case 'setVelocityY':
        obj.vy = Number(p.vy) || 0;
        break;
      case 'jump':
        if (obj.physics.body === 'dynamic' || !obj.physics.enabled) {
          obj.vy = -(Number(p.force) || 500);
        }
        break;
      case 'moveTowardPointer':
        if (engine.input) {
          const c = obj.center;
          const dx = engine.input.pointer.x - c.x;
          const dy = engine.input.pointer.y - c.y;
          const d = Math.hypot(dx, dy) || 1;
          const s = Number(p.speed) || 250;
          obj.vx = (dx / d) * s;
          obj.vy = (dy / d) * s;
        }
        break;
      case 'randomizePosition':
        if (engine.project) {
          obj.x = GE.utils.rand(0, Math.max(0, (engine.project.width || 800) - obj.width));
          obj.y = GE.utils.rand(0, Math.max(0, (engine.project.height || 600) - obj.height));
        }
        break;
      case 'setColor':
        if (p.color) obj.color = p.color;
        break;
      case 'setOpacity':
        obj.opacity = GE.utils.clamp(Number(p.alpha), 0, 1);
        break;
      case 'setText':
        obj.text = String(p.text == null ? '' : p.text);
        break;
      case 'show':
        obj.visible = true;
        break;
      case 'hide':
        obj.visible = false;
        break;
      case 'toggleVisible':
        obj.visible = !obj.visible;
        break;
      case 'destroy':
        engine.destroy(obj);
        break;
      case 'spawn': {
        const name = (p.name || '').trim();
        let def = null;
        if (name) {
          const src = engine.findByName(name);
          if (src) def = GE.utils.deepClone(src);
        }
        if (!def) {
          def = { type: 'rectangle', width: 40, height: 40, color: '#ffcc00', name: 'Spawned' };
        }
        def.id = GE.utils.uid('obj');
        def.x = Number(p.x) || obj.x;
        def.y = Number(p.y) || obj.y;
        def.behaviors = def.behaviors || [];
        engine.spawn(def);
        break;
      }
      case 'addScore':
        engine.setScore((engine.score || 0) + (Number(p.value) || 0));
        break;
      case 'setScore':
        engine.setScore(Number(p.value) || 0);
        break;
      case 'playSound':
        engine.beep(Number(p.freq) || 440, Number(p.duration) || 120);
        break;
      case 'playAnimation':
        if (engine.playAnimation) engine.playAnimation(obj, (p.clip || '').trim(), { speed: Number(p.speed) || 1 });
        break;
      case 'stopAnimation':
        if (engine.stopAnimation) engine.stopAnimation(obj);
        break;
      default:
        break;
    }
  }

  GE.TRIGGER_DEFS = TRIGGER_DEFS;
  GE.ACTION_DEFS = ACTION_DEFS;
  GE.runBehavior = runBehavior;
  GE.executeAction = executeAction;
  GE.behaviors = { runBehavior, executeAction };
})(typeof window !== 'undefined' ? window : globalThis);

/* ----- animation.js ----- */
(function (global) {
  const GE = (global.GE = global.GE || {});

  const EASING = {
    linear: (t) => t,
    easeIn: (t) => t * t,
    easeOut: (t) => 1 - (1 - t) * (1 - t),
    easeInOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    step: (t) => (t < 1 ? 0 : 1)
  };
  GE.EASING = EASING;

  function clamp01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function hexToRgb(hex) {
    if (typeof hex !== 'string') return [255, 255, 255];
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    if (isNaN(n)) return [255, 255, 255];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const c = (v) => Math.round(GE.utils.clamp(v, 0, 255)).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }

  // Sample one track at time `time` → value (number or hex string).
  function sampleTrack(keys, time) {
    if (!keys || !keys.length) return undefined;
    if (keys.length === 1) return keys[0].v;
    if (time <= keys[0].t) return keys[0].v;
    const last = keys[keys.length - 1];
    if (time >= last.t) return last.v;
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i], b = keys[i + 1];
      if (time >= a.t && time <= b.t) {
        const span = b.t - a.t || 1;
        const u = clamp01((time - a.t) / span);
        const ease = EASING[b.easing] || EASING.linear;
        const eu = clamp01(ease(u));
        if (typeof a.v === 'string') {
          const ca = hexToRgb(a.v), cb = hexToRgb(b.v);
          return rgbToHex(lerp(ca[0], cb[0], eu), lerp(ca[1], cb[1], eu), lerp(ca[2], cb[2], eu));
        }
        return lerp(a.v, b.v, eu);
      }
    }
    return last.v;
  }

  GE.sampleClip = function (clip, time) {
    const out = {};
    const tracks = clip.tracks || {};
    for (const prop in tracks) {
      const v = sampleTrack(tracks[prop], time);
      if (v !== undefined) out[prop] = v;
    }
    return out;
  };

  GE.applySampled = function (obj, sampled) {
    for (const prop in sampled) {
      if (prop === 'color') obj.color = sampled.color;
      else obj[prop] = sampled[prop];
    }
  };

  function Animator(clip, opts) {
    opts = opts || {};
    this.clip = clip;
    this.length = clip.duration || clip.length || 1;
    this.loop = opts.loop !== false;
    this.speed = opts.speed || 1;
    this.time = 0;
    this.playing = true;
    this.onDone = opts.onDone || null;
  }
  Animator.prototype.update = function (dt, obj) {
    if (!this.playing) return;
    this.time += dt * this.speed;
    if (this.time >= this.length) {
      if (this.loop) {
        this.time = this.time % this.length;
      } else {
        this.time = this.length;
        this.playing = false;
      }
    }
    const s = GE.sampleClip(this.clip, this.time);
    GE.applySampled(obj, s);
    if (!this.playing && this.onDone) { const d = this.onDone; this.onDone = null; d(); }
  };
  GE.Animator = Animator;
})(typeof window !== 'undefined' ? window : globalThis);

/* ----- graph.js ----- */
(function (global) {
  const GE = (global.GE = global.GE || {});

  const NODE_DEFS = {};

  // ---- Event nodes (one per trigger) ----
  for (const t of GE.TRIGGER_DEFS || []) {
    NODE_DEFS['event:' + t.id] = {
      id: 'event:' + t.id,
      title: t.label,
      category: 'Events',
      kind: 'event',
      trigger: t.id,
      color: '#7c5cff',
      inputs: [],
      outputs: [{ name: 'exec', kind: 'exec', label: '' }],
      params: t.params || []
    };
  }

  // ---- Action nodes (one per action, reusing the executor) ----
  // Numeric params get a data input pin so Data nodes can feed them.
  for (const a of GE.ACTION_DEFS || []) {
    const numPins = (a.params || [])
      .filter((p) => p.type === 'number')
      .map((p) => ({ name: 'p_' + p.key, kind: 'data', label: p.label }));
    NODE_DEFS['action:' + a.id] = {
      id: 'action:' + a.id,
      title: a.label,
      category: 'Actions',
      kind: 'action',
      color: '#41d18a',
      inputs: [{ name: 'exec', kind: 'exec', label: '' }].concat(numPins),
      outputs: [{ name: 'exec', kind: 'exec', label: '' }],
      params: a.params || [],
      flow: true,
      run(nc) {
        const params = Object.assign({}, nc.params);
        for (const p of (a.params || [])) {
          if (p.type !== 'number') continue;
          const v = nc.getInput('p_' + p.key);
          if (v !== undefined && v !== null) params[p.key] = v;
        }
        GE.executeAction(nc.self, { type: a.id, params }, nc.engine, nc.ctx);
      }
    };
  }

  // ---- Control nodes ----
  NODE_DEFS['ctrl:branch'] = {
    id: 'ctrl:branch', title: 'Branch', category: 'Control', kind: 'control', color: '#ffb454',
    inputs: [{ name: 'exec', kind: 'exec' }],
    outputs: [{ name: 'true', kind: 'exec', label: 'True' }, { name: 'false', kind: 'exec', label: 'False' }],
    params: [{ key: 'cond', label: 'Condition', type: 'select', options: ['Always true', 'Random 50%', 'Score > 0', 'Other has tag player'], default: 'Always true' }],
    flow: false,
    run(nc) {
      const c = nc.params.cond || 'Always true';
      let b = true;
      if (c === 'Random 50%') b = Math.random() < 0.5;
      else if (c === 'Score > 0') b = (nc.engine.score || 0) > 0;
      else if (c === 'Other has tag player') b = !!(nc.other && nc.other.hasTag && nc.other.hasTag('player'));
      nc.next(b ? 'true' : 'false');
    }
  };

  NODE_DEFS['ctrl:wait'] = {
    id: 'ctrl:wait', title: 'Wait', category: 'Control', kind: 'control', color: '#ffb454',
    inputs: [{ name: 'exec', kind: 'exec' }],
    outputs: [{ name: 'exec', kind: 'exec' }],
    params: [{ key: 'ms', label: 'Delay (ms)', type: 'number', default: 500 }],
    flow: false,
    run(nc) {
      const ms = Number(nc.params.ms) || 0;
      nc.engine.defer(ms, () => nc.next('exec'));
    }
  };

  NODE_DEFS['ctrl:sequence'] = {
    id: 'ctrl:sequence', title: 'Sequence', category: 'Control', kind: 'control', color: '#ffb454',
    inputs: [{ name: 'exec', kind: 'exec' }],
    outputs: [{ name: '0', kind: 'exec', label: '1' }, { name: '1', kind: 'exec', label: '2' }, { name: '2', kind: 'exec', label: '3' }],
    params: [],
    flow: false,
    run(nc) { nc.next('0'); nc.next('1'); nc.next('2'); }
  };

  // ---- Data nodes ----
  function dataNode(id, title, outName, label, fn) {
    NODE_DEFS['data:' + id] = {
      id: 'data:' + id, title, category: 'Data', kind: 'data', color: '#4fb0ff',
      inputs: [], outputs: [{ name: outName, kind: 'data', label }],
      params: [], run: fn
    };
  }
  dataNode('score', 'Get Score', 'value', 'Score', (nc) => ({ value: nc.engine.score || 0 }));
  dataNode('self', 'Get Self', 'obj', 'Self', (nc) => ({ obj: nc.self }));
  dataNode('other', 'Get Other', 'obj', 'Other', (nc) => ({ obj: nc.other || null }));
  dataNode('random', 'Random', 'value', 'Value', (nc) => ({ value: Math.random() * (Number(nc.params.max) || 1) }));
  NODE_DEFS['data:random'].params = [{ key: 'max', label: 'Max', type: 'number', default: 1 }];
  dataNode('const', 'Number', 'value', 'Value', (nc) => ({ value: Number(nc.params.value) || 0 }));
  NODE_DEFS['data:const'].params = [{ key: 'value', label: 'Value', type: 'number', default: 0 }];

  GE.NODE_DEFS = NODE_DEFS;

  // ---------- Executor ----------
  function findEdges(graph, fromNode, fromPin) {
    return graph.edges.filter((e) => e.from.node === fromNode && e.from.pin === fromPin);
  }

  // Does this event node's params accept the firing context?
  function eventMatches(node, trigger, ctx) {
    const p = node.params || {};
    if (trigger === 'onKeyDown' || trigger === 'onKeyUp') {
      return !ctx || !p.key || p.key === ctx.key;
    }
    if (trigger === 'onCollision') {
      const tag = (p.withTag || '').trim();
      if (tag && ctx && ctx.other && ctx.other.hasTag) return ctx.other.hasTag(tag);
      return !tag;
    }
    return true;
  }

  GE.runGraph = function (engine, obj, trigger, ctx) {
    const g = obj.graph;
    if (!g || !g.nodes || !g.nodes.length) return;
    ctx = ctx || {};
    const dataCache = new Map();
    const visited = new Set();
    const events = g.nodes.filter((n) => {
      const d = NODE_DEFS[n.type];
      return d && d.kind === 'event' && d.trigger === trigger && eventMatches(n, trigger, ctx);
    });
    for (const ev of events) execNode(ev, engine, obj, ctx, dataCache, visited, g);
  };

  // Run a single event node (used by the engine for key/timer/collision
  // triggers where the engine already located + filtered the node).
  GE.runGraphNode = function (engine, obj, node, ctx) {
    const g = obj.graph;
    if (!g || !node) return;
    execNode(node, engine, obj, ctx || {}, new Map(), new Set(), g);
  };

  // Graph event nodes for a given trigger (engine iterates these for
  // key/timer handling where per-node state is needed).
  GE.graphEventNodes = function (obj, trigger) {
    const g = obj.graph;
    if (!g || !g.nodes) return [];
    return g.nodes.filter((n) => {
      const d = NODE_DEFS[n.type];
      return d && d.kind === 'event' && d.trigger === trigger;
    });
  };

  function evalData(srcNode, engine, obj, ctx, dataCache, graph) {
    if (dataCache.has(srcNode.id)) return dataCache.get(srcNode.id);
    const d = NODE_DEFS[srcNode.type];
    if (!d || d.kind !== 'data') return {};
    const nc = makeCtx(srcNode, engine, obj, ctx, dataCache, graph, new Set());
    const out = d.run(nc) || {};
    dataCache.set(srcNode.id, out);
    return out;
  }

  function getInput(node, pin, engine, obj, ctx, dataCache, graph) {
    const edges = graph.edges.filter((e) => e.to.node === node.id && e.to.pin === pin);
    if (!edges.length) return undefined;
    const e = edges[0];
    const src = graph.nodes.find((n) => n.id === e.from.node);
    if (!src) return undefined;
    const out = evalData(src, engine, obj, ctx, dataCache, graph);
    return out[e.from.pin];
  }

  function makeCtx(node, engine, obj, ctx, dataCache, graph, visited) {
    const def = NODE_DEFS[node.type] || {};
    return {
      self: obj,
      other: ctx.other,
      ctx,
      engine,
      params: node.params || {},
      typeDef: def,
      getInput: (pin) => getInput(node, pin, engine, obj, ctx, dataCache, graph),
      next(name) {
        name = name || 'exec';
        for (const e of findEdges(graph, node.id, name)) {
          const t = graph.nodes.find((n) => n.id === e.to.node);
          if (t) execNode(t, engine, obj, ctx, dataCache, visited, graph);
        }
      }
    };
  }

  function execNode(node, engine, obj, ctx, dataCache, visited, graph) {
    if (!node || visited.has(node.id)) return;
    visited.add(node.id);
    const def = NODE_DEFS[node.type];
    if (!def) return;
    if (def.kind === 'data') return; // data nodes are evaluated on demand
    const nc = makeCtx(node, engine, obj, ctx, dataCache, graph, visited);
    if (def.run) def.run(nc);
    if (def.flow !== false) nc.next('exec');
  }
})(typeof window !== 'undefined' ? window : globalThis);

/* ----- engine.js ----- */
(function (global) {
  const GE = (global.GE = global.GE || {});

  class GEngine {
    constructor(project, canvas) {
      this.project = project || { width: 800, height: 600, objects: [], gravity: 0, background: '#0b0f17' };
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.input = new GE.InputManager(canvas);
      this.renderer = new GE.Renderer(this.ctx);
      this.physics = new GE.PhysicsWorld(this);
      this.objects = [];
      this.running = false;
      this._raf = null;
      this._lastT = 0;
      this.score = 0;
      this.onScore = null; // callback(score)
      this.onCollisionCb = null; // optional external hook
      this._audio = null;
      this._deferred = []; // deferred callbacks for blueprint Wait nodes
    }

    // Schedule fn to run after ms milliseconds (blueprint "Wait" node).
    defer(ms, fn) {
      this._deferred.push({ t: Math.max(0, (ms || 0)) / 1000, fn });
    }

    _runDeferred(dt) {
      if (!this._deferred.length) return;
      const due = [];
      this._deferred = this._deferred.filter((d) => {
        d.t -= dt;
        if (d.t <= 0) { due.push(d); return false; }
        return true;
      });
      for (const d of due) {
        try { d.fn(); } catch (e) { console.error('deferred fn failed', e); }
      }
    }

    // ---- lifecycle ----
    start() {
      this.canvas.width = this.project.width || 800;
      this.canvas.height = this.project.height || 600;
      this.buildScene();
      this.running = true;
      this._lastT = performance.now();
      this._deferred = [];
      // Start autoplay animation clips
      for (const o of this.objects) {
        for (const clip of o.animations || []) {
          if (clip.autoplay) this.playAnimation(o, clip.name, { reset: true });
        }
      }
      // Fire On Start behaviors for initial objects
      for (const o of this.objects) {
        this._fire(o, 'onStart', {});
      }
      const loop = (t) => {
        if (!this.running) return;
        this._raf = requestAnimationFrame(loop);
        let dt = (t - this._lastT) / 1000;
        this._lastT = t;
        if (dt > 1 / 20) dt = 1 / 20; // clamp to avoid tunneling
        this.update(dt);
        this.renderer.draw(this.project, this.objects);
      };
      this._raf = requestAnimationFrame(loop);
    }

    stop() {
      this.running = false;
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = null;
      if (this.input && this.input.destroy) this.input.destroy();
    }

    buildScene() {
      // Deep clone project objects so the live scene is independent of the
      // saved model (lets us reset / replay without mutating the project).
      this.objects = (this.project.objects || []).map((d) => new GE.GameObject(GE.utils.deepClone(d)));
    }

    // ---- per-frame update ----
    update(dt) {
      const input = this.input;

      // Deferred blueprint callbacks (Wait nodes)
      this._runDeferred(dt);

      // On Update
      for (const o of this.objects) {
        if (!o.visible) continue;
        this._fire(o, 'onUpdate', { dt });
      }

      // Key triggers (behaviors + blueprint graphs)
      for (const o of this.objects) {
        if (!o.visible) continue;
        for (const b of o.behaviors) {
          if (b.trigger === 'onKeyDown' && input.pressed(b.params.key)) this._run(b, o, { key: b.params.key });
          if (b.trigger === 'onKeyUp' && input.released(b.params.key)) this._run(b, o, { key: b.params.key });
        }
        for (const n of GE.graphEventNodes(o, 'onKeyDown')) {
          const k = (n.params || {}).key;
          if (k && input.pressed(k)) GE.runGraphNode(this, o, n, { key: k });
        }
        for (const n of GE.graphEventNodes(o, 'onKeyUp')) {
          const k = (n.params || {}).key;
          if (k && input.released(k)) GE.runGraphNode(this, o, n, { key: k });
        }
      }

      // Timers (behaviors)
      for (const o of this.objects) {
        if (!o.visible) continue;
        for (const b of o.behaviors) {
          if (b.trigger === 'onTimer') {
            const ms = Number(b.params.ms) || 1000;
            o._timers[b.id] = (o._timers[b.id] || 0) + dt * 1000;
            if (o._timers[b.id] >= ms) {
              o._timers[b.id] -= ms;
              this._run(b, o, {});
            }
          }
        }
        // Timers (blueprint event nodes)
        for (const n of GE.graphEventNodes(o, 'onTimer')) {
          const ms = Number((n.params || {}).ms) || 1000;
          o._graphTimers[n.id] = (o._graphTimers[n.id] || 0) + dt * 1000;
          if (o._graphTimers[n.id] >= ms) {
            o._graphTimers[n.id] -= ms;
            GE.runGraphNode(this, o, n, {});
          }
        }
      }

      // Physics
      this.physics.step(this.objects, dt);

      // Keyframe animations (after physics so clips own the transform)
      for (const o of this.objects) {
        if (o._animator) {
          o._animator.update(dt, o);
          if (!o._animator.playing) o._animator = null;
        }
      }

      // Pointer triggers (click / down / up on topmost object under cursor)
      if (input.pointer.justDown) {
        const hit = this.topmostAt(input.pointer.x, input.pointer.y);
        if (hit) this._fire(hit, 'onPointerDown', { x: input.pointer.x, y: input.pointer.y });
      }
      if (input.pointer.justUp) {
        const hit = this.topmostAt(input.pointer.x, input.pointer.y);
        if (hit) {
          this._fire(hit, 'onPointerUp', { x: input.pointer.x, y: input.pointer.y });
          this._fire(hit, 'onClick', { x: input.pointer.x, y: input.pointer.y });
        }
      }

      // Cleanup destroyed objects
      if (this.objects.some((o) => o._destroyed)) {
        this.objects = this.objects.filter((o) => !o._destroyed);
      }

      input.endFrame();
    }

    // ---- event helpers ----
    _fire(obj, trigger, ctx) {
      for (const b of obj.behaviors) {
        if (b.trigger === trigger && b.enabled) this._run(b, obj, ctx);
      }
      if (obj.graph) GE.runGraph(this, obj, trigger, ctx || {});
    }

    _run(behavior, obj, ctx) {
      GE.runBehavior(obj, behavior, this, ctx || {});
    }

    onCollision(a, b) {
      if (this.onCollisionCb) this.onCollisionCb(a, b);
      this._collisionFor(a, b);
      this._collisionFor(b, a);
    }

    _collisionFor(obj, other) {
      for (const b of obj.behaviors) {
        if (b.trigger !== 'onCollision' || !b.enabled) continue;
        const tag = (b.params.withTag || '').trim();
        if (tag && !other.hasTag(tag)) continue;
        this._run(b, obj, { other });
      }
      if (obj.graph) GE.runGraph(this, obj, 'onCollision', { other });
    }

    // ---- keyframe animations ----
    playAnimation(obj, name, opts) {
      opts = opts || {};
      const clips = obj.animations || [];
      const clip = clips.find((c) => c.name === name) || clips.find((c) => !name) || clips[0];
      if (!clip) return null;
      if (obj._animator && obj._animator.clip === clip && !opts.reset && obj._animator.playing) {
        return obj._animator; // already playing
      }
      obj._animator = new GE.Animator(clip, {
        loop: opts.loop != null ? opts.loop : clip.loop !== false,
        speed: opts.speed || 1,
        onDone: opts.onDone || null
      });
      return obj._animator;
    }

    stopAnimation(obj) {
      obj._animator = null;
    }

    // ---- scene mutations ----
    spawn(def) {
      const o = new GE.GameObject(GE.utils.deepClone(def));
      o.reset();
      this.objects.push(o);
      return o;
    }

    destroy(obj) {
      obj._destroyed = true;
    }

    findByName(name) {
      return this.objects.find((o) => o.name === name);
    }

    findByTag(tag) {
      return this.objects.filter((o) => o.hasTag(tag));
    }

    setScore(v) {
      this.score = v;
      if (this.onScore) this.onScore(v);
    }

    // ---- audio ----
    beep(freq, duration) {
      try {
        if (!this._audio) this._audio = new (window.AudioContext || window.webkitAudioContext)();
        const ctx = this._audio;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.value = freq || 440;
        gain.gain.value = 0.05;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        const d = (duration || 120) / 1000;
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + d);
        osc.stop(ctx.currentTime + d);
      } catch (e) {
        /* audio not available */
      }
    }

    // ---- helpers for editor / player UI ----
    topmostAt(x, y) {
      for (let i = this.objects.length - 1; i >= 0; i--) {
        const o = this.objects[i];
        if (!o.visible) continue;
        if (GE.utils.pointInRect(x, y, { x: o.x, y: o.y, w: o.width, h: o.height })) return o;
      }
      return null;
    }

    // Scale the canvas element (CSS) to fit within maxW x maxH, preserving
    // the project's aspect ratio. Internal resolution is left unchanged.
    scaleToContain(maxW, maxH) {
      const w = this.project.width || 800;
      const h = this.project.height || 600;
      const scale = Math.min(maxW / w, maxH / h, 1);
      this.canvas.style.width = Math.round(w * scale) + 'px';
      this.canvas.style.height = Math.round(h * scale) + 'px';
    }
  }

  GE.GEngine = GEngine;
  global.GEngine = GEngine;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== end bundled runtime ===== */
