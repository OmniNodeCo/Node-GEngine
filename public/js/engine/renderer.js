/* ===== engine/renderer.js =====
 * Canvas2D renderer. Draws the scene background plus every visible object
 * based on its type (rectangle / circle / text / sprite image).
 */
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
