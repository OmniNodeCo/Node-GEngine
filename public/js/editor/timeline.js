/* ===== editor/timeline.js =====
 * Sequencer-style animation dock (bottom of the stage). Author keyframe
 * clips per object: pick a playhead time, key properties, drag diamonds to
 * retime, scrub/preview, and mark clips to autoplay in-game. Clips live on
 * obj.animations and are played back by engine/animation.js.
 */
(function (global) {
  const App = (global.App = global.App || {});
  const GE = global.GE;

  function $(id) { return document.getElementById(id); }

  const TRACKS = [
    { key: 'x', label: 'Position X' },
    { key: 'y', label: 'Position Y' },
    { key: 'rotation', label: 'Rotation' },
    { key: 'scaleX', label: 'Scale X' },
    { key: 'scaleY', label: 'Scale Y' },
    { key: 'opacity', label: 'Opacity' },
    { key: 'color', label: 'Color', color: true }
  ];

  const state = {
    open: false,
    clipId: null,
    playhead: 0,     // seconds
    selectedKey: null, // {track, index}
    playing: false,
    raf: 0,
    lastT: 0
  };

  function obj() { return App.getObject(App.selectedId); }

  function clips() {
    const o = obj();
    if (!o) return null;
    if (!Array.isArray(o.animations)) o.animations = [];
    return o.animations;
  }

  function clip() {
    const list = clips();
    if (!list) return null;
    let c = list.find((x) => x.id === state.clipId);
    if (!c) { c = list[0] || null; state.clipId = c ? c.id : null; }
    return c;
  }

  function ensureClip() {
    const list = clips();
    if (!list) return null;
    if (!list.length) {
      const c = { id: App.uid('clip'), name: 'Clip 1', duration: 2, loop: true, autoplay: false, tracks: {} };
      list.push(c);
      state.clipId = c.id;
      App.markDirty();
    }
    return clip();
  }

  // ---------- public API ----------
  App.Timeline = {
    toggle() { state.open ? this.close() : this.open(); },
    isOpen() { return state.open; },

    open() {
      if (!obj()) { App.toast('Select an object to animate'); return; }
      state.open = true;
      $('timeline').classList.remove('hidden');
      $('btnTimeline').classList.add('active');
      ensureClip();
      this.render();
    },
    close() {
      state.open = false;
      stopPreview();
      $('timeline').classList.add('hidden');
      $('btnTimeline').classList.remove('active');
    },

    onSelectionChanged() {
      if (!state.open) return;
      stopPreview();
      state.clipId = null;
      state.playhead = 0;
      state.selectedKey = null;
      if (obj()) { ensureClip(); this.render(); }
      else this.close();
    },

    addClip() {
      const list = clips();
      if (!list) return;
      const c = { id: App.uid('clip'), name: 'Clip ' + (list.length + 1), duration: 2, loop: true, autoplay: false, tracks: {} };
      list.push(c);
      state.clipId = c.id;
      state.playhead = 0;
      App.markDirty();
      this.render();
    },

    removeClip() {
      const list = clips();
      const c = clip();
      if (!list || !c) return;
      if (!confirm('Delete clip "' + c.name + '"?')) return;
      list.splice(list.indexOf(c), 1);
      state.clipId = list[0] ? list[0].id : null;
      state.playhead = 0;
      App.markDirty();
      this.render();
    },

    setPlayhead(t) {
      const c = clip();
      if (!c) return;
      state.playhead = Math.max(0, Math.min(Number(c.duration) || 2, t));
      applyPreview();
      this.render();
    },

    keyTrack(trackKey) {
      const o = obj();
      const c = ensureClip();
      if (!o || !c) return;
      const tr = c.tracks[trackKey] || (c.tracks[trackKey] = []);
      const value = o[trackKey];
      // update existing key at (nearly) this time, else insert sorted
      const existing = tr.find((k) => Math.abs(k.t - state.playhead) < 0.02);
      if (existing) { existing.v = value; }
      else {
        tr.push({ t: round2(state.playhead), v: value, easing: 'easeInOut' });
        tr.sort((a, b) => a.t - b.t);
      }
      state.selectedKey = { track: trackKey, index: tr.findIndex((k) => Math.abs(k.t - state.playhead) < 0.02) };
      App.markDirty();
      this.render();
    },

    removeSelectedKey() {
      const c = clip();
      if (!c || !state.selectedKey) return;
      const tr = c.tracks[state.selectedKey.track];
      if (!tr) return;
      tr.splice(state.selectedKey.index, 1);
      if (!tr.length) delete c.tracks[state.selectedKey.track];
      state.selectedKey = null;
      App.markDirty();
      this.render();
    },

    moveKey(trackKey, index, newT) {
      const c = clip();
      if (!c) return;
      const tr = c.tracks[trackKey];
      if (!tr || !tr[index]) return;
      const dur = Number(c.duration) || 2;
      tr[index].t = round2(Math.max(0, Math.min(dur, newT)));
      tr.sort((a, b) => a.t - b.t);
      App.markDirty();
      this.render();
    },

    setEasing(easing) {
      if (!state.selectedKey) return;
      const c = clip();
      const tr = c && c.tracks[state.selectedKey.track];
      if (!tr || !tr[state.selectedKey.index]) return;
      tr[state.selectedKey.index].easing = easing;
      App.markDirty();
    },

    play() {
      const c = clip();
      if (!c) return;
      if (state.playing) { stopPreview(); return; }
      if (state.playhead >= (Number(c.duration) || 2) - 0.01) state.playhead = 0;
      state.playing = true;
      state.lastT = performance.now();
      $('tlPlayBtn').textContent = '⏸ Pause';
      const tick = (t) => {
        if (!state.playing) return;
        const dt = Math.min(0.05, (t - state.lastT) / 1000);
        state.lastT = t;
        state.playhead += dt;
        const dur = Number(c.duration) || 2;
        if (state.playhead >= dur) {
          if (c.loop) state.playhead %= dur;
          else { state.playhead = dur; applyPreview(); this.render && this.render(); stopPreview(); return; }
        }
        applyPreview();
        renderPlayheadOnly();
        state.raf = requestAnimationFrame(tick);
      };
      state.raf = requestAnimationFrame(tick);
    },

    render
  };

  function stopPreview() {
    state.playing = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    const b = $('tlPlayBtn');
    if (b) b.textContent = '▶ Preview';
  }

  function round2(v) { return Math.round(v * 100) / 100; }

  // Apply the clip sample at the playhead to the object def (preview).
  function applyPreview() {
    const o = obj();
    const c = clip();
    if (!o || !c) return;
    const s = GE.sampleClip(c, state.playhead);
    GE.applySampled(o, s);
    App.CanvasView && App.CanvasView.render();
    App.updateLiveValues && App.updateLiveValues();
  }

  // ---------- rendering ----------
  function render() {
    if (!state.open) return;
    const o = obj();
    if (!o) { App.Timeline.close(); return; }
    const c = ensureClip();
    if (!c) return;

    // toolbar values
    const sel = $('tlClipSel');
    sel.innerHTML = '';
    for (const cc of clips()) {
      const opt = document.createElement('option');
      opt.value = cc.id; opt.textContent = cc.name;
      if (cc.id === c.id) opt.selected = true;
      sel.appendChild(opt);
    }
    $('tlDuration').value = c.duration;
    $('tlLoop').checked = c.loop !== false;
    $('tlAuto').checked = !!c.autoplay;
    $('tlTime').textContent = state.playhead.toFixed(2) + 's / ' + (Number(c.duration) || 2).toFixed(2) + 's';

    const easeSel = $('tlEasing');
    easeSel.disabled = !state.selectedKey;
    if (state.selectedKey) {
      const tr = c.tracks[state.selectedKey.track];
      const k = tr && tr[state.selectedKey.index];
      easeSel.value = k ? k.easing || 'linear' : 'linear';
    }

    // tracks
    const host = $('tlTracks');
    host.innerHTML = '';

    // ruler
    const ruler = document.createElement('div');
    ruler.className = 'tl-ruler';
    const dur = Number(c.duration) || 2;
    const ticks = Math.max(2, Math.ceil(dur));
    for (let i = 0; i <= ticks; i++) {
      const t = document.createElement('span');
      t.className = 'tl-tick';
      t.style.left = (i / dur * 100) + '%';
      t.textContent = i + 's';
      ruler.appendChild(t);
    }
    ruler.addEventListener('pointerdown', (e) => scrubFromEvent(e, ruler));
    host.appendChild(ruler);

    for (const tr of TRACKS) {
      const row = document.createElement('div');
      row.className = 'tl-track';

      const head = document.createElement('div');
      head.className = 'tl-track-head';
      const name = document.createElement('span');
      name.textContent = tr.label;
      head.appendChild(name);
      const keyBtn = document.createElement('button');
      keyBtn.className = 'tl-key-btn';
      keyBtn.textContent = '◆';
      keyBtn.title = 'Add/update a keyframe at the playhead with the current value';
      keyBtn.addEventListener('click', () => App.Timeline.keyTrack(tr.key));
      head.appendChild(keyBtn);
      row.appendChild(head);

      const lane = document.createElement('div');
      lane.className = 'tl-lane' + (tr.color ? ' color' : '');
      lane.addEventListener('dblclick', () => App.Timeline.keyTrack(tr.key));
      lane.addEventListener('pointerdown', (e) => {
        if (e.target.classList.contains('tl-key')) return;
        scrubFromEvent(e, lane);
      });

      const keys = (c.tracks || {})[tr.key] || [];
      keys.forEach((k, i) => {
        const d = document.createElement('div');
        d.className = 'tl-key' + (state.selectedKey && state.selectedKey.track === tr.key && state.selectedKey.index === i ? ' selected' : '');
        d.style.left = ((k.t / dur) * 100) + '%';
        if (tr.color) d.style.background = typeof k.v === 'string' ? k.v : '#fff';
        d.title = tr.label + ' @ ' + k.t + 's = ' + k.v;
        d.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          state.selectedKey = { track: tr.key, index: i };
          // start drag
          const laneRect = lane.getBoundingClientRect();
          const move = (ev) => {
            const t = ((ev.clientX - laneRect.left) / laneRect.width) * dur;
            App.Timeline.moveKey(tr.key, i, t);
          };
          const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
          };
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
          App.Timeline.render();
        });
        lane.appendChild(d);
      });

      row.appendChild(lane);
      host.appendChild(row);
    }

    renderPlayheadOnly();
  }

  function renderPlayheadOnly() {
    const c = clip();
    if (!c) return;
    const dur = Number(c.duration) || 2;
    const pct = (state.playhead / dur) * 100;
    document.querySelectorAll('.tl-playhead').forEach((el) => el.remove());
    const host = $('tlTracks');
    const ph = document.createElement('div');
    ph.className = 'tl-playhead';
    // lanes start after the 130px track-head column
    ph.style.left = 'calc(130px + (100% - 130px) * ' + (pct / 100) + ')';
    host.appendChild(ph);
    const t = $('tlTime');
    if (t) t.textContent = state.playhead.toFixed(2) + 's / ' + dur.toFixed(2) + 's';
  }

  function scrubFromEvent(e, area) {
    const c = clip();
    if (!c) return;
    const rect = area.getBoundingClientRect();
    const dur = Number(c.duration) || 2;
    const t = Math.max(0, Math.min(dur, ((e.clientX - rect.left) / rect.width) * dur));
    state.playhead = round2(t);
    applyPreview();
    renderPlayheadOnly();
    const move = (ev) => {
      const t2 = Math.max(0, Math.min(dur, ((ev.clientX - rect.left) / rect.width) * dur));
      state.playhead = round2(t2);
      applyPreview();
      renderPlayheadOnly();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  // ---------- static UI bindings ----------
  function bind() {
    $('btnTimeline').addEventListener('click', () => App.Timeline.toggle());
    $('tlClose').addEventListener('click', () => App.Timeline.close());
    $('tlPlayBtn').addEventListener('click', () => App.Timeline.play());
    $('tlAddKey').addEventListener('click', () => {
      // key every tracked property that already has keys, or x/y if none
      const c = clip();
      if (!c) return;
      const keys = Object.keys(c.tracks || {}).length ? Object.keys(c.tracks) : ['x', 'y'];
      keys.forEach((k) => App.Timeline.keyTrack(k));
    });
    $('tlAddClip').addEventListener('click', () => App.Timeline.addClip());
    $('tlDelClip').addEventListener('click', () => App.Timeline.removeClip());
    $('tlDelKey').addEventListener('click', () => App.Timeline.removeSelectedKey());
    $('tlClipSel').addEventListener('change', (e) => {
      state.clipId = e.target.value;
      state.playhead = 0;
      state.selectedKey = null;
      App.Timeline.render();
    });
    $('tlDuration').addEventListener('input', (e) => {
      const c = clip();
      if (!c) return;
      c.duration = Math.max(0.1, Number(e.target.value) || 1);
      state.playhead = Math.min(state.playhead, c.duration);
      App.markDirty();
      App.Timeline.render();
    });
    $('tlLoop').addEventListener('change', (e) => { const c = clip(); if (c) { c.loop = e.target.checked; App.markDirty(); } });
    $('tlAuto').addEventListener('change', (e) => { const c = clip(); if (c) { c.autoplay = e.target.checked; App.markDirty(); } });
    $('tlEasing').addEventListener('change', (e) => { App.Timeline.setEasing(e.target.value); App.markDirty(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})(typeof window !== 'undefined' ? window : globalThis);
