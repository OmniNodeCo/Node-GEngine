/* ===== engine/physics.js =====
 * A lightweight 2D physics world: gravity integration + collision detection
 * and resolution for axis-aligned rectangles and circles. Supports dynamic
 * and static bodies with restitution and friction.
 */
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
