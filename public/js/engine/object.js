/* ===== engine/object.js =====
 * GameObject — a node in the scene graph. Wraps the serialized object
 * definition and holds mutable runtime state (live velocity, current
 * color/alpha, timers, etc.).
 */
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
