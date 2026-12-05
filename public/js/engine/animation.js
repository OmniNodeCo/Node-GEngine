/* ===== engine/animation.js =====
 * Keyframe animation system. Clips are authored in the editor timeline and
 * played back here. Each clip has per-property tracks of {t, v, easing} keys;
 * sampling interpolates between them and applies the result to a live object.
 */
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
