/* ===== engine/engine.js =====
 * GEngine — the public runtime. Wires together input, physics, renderer and
 * the behavior/event system, and drives the game loop.
 */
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
    }

    // ---- lifecycle ----
    start() {
      this.canvas.width = this.project.width || 800;
      this.canvas.height = this.project.height || 600;
      this.buildScene();
      this.running = true;
      this._lastT = performance.now();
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

      // On Update
      for (const o of this.objects) {
        if (!o.visible) continue;
        this._fire(o, 'onUpdate', { dt });
      }

      // Key triggers
      for (const o of this.objects) {
        if (!o.visible) continue;
        for (const b of o.behaviors) {
          if (b.trigger === 'onKeyDown' && input.pressed(b.params.key)) this._run(b, o, { key: b.params.key });
          if (b.trigger === 'onKeyUp' && input.released(b.params.key)) this._run(b, o, { key: b.params.key });
        }
      }

      // Timers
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
      }

      // Physics
      this.physics.step(this.objects, dt);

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
