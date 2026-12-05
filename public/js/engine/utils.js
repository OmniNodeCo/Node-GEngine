/* ===== engine/utils.js =====
 * Shared math / helper utilities for the Node-GEngine runtime.
 */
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
