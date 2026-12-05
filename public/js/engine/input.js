/* ===== engine/input.js =====
 * Keyboard + pointer input manager. Tracks held keys, just-pressed/released
 * edges, and pointer position/state relative to the canvas.
 */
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
