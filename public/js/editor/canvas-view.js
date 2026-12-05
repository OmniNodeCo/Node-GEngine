/* ===== editor/canvas-view.js =====
 * The scene canvas: renders the project (grid + objects via the engine
 * renderer), draws the selection overlay, and handles mouse interactions
 * (select, move, resize via 8 handles, rotate, and palette drops).
 */
(function (global) {
  const App = (global.App = global.App || {});
  const GE = global.GE;

  const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

  const view = {
    canvas: null,
    ctx: null,
    stage: null,
    renderer: null,
    drag: null, // { mode, handle, offX, offY, startW, startH, startX, startY, startRot, startMouse }
  };

  view.init = function (canvas, stage) {
    view.canvas = canvas;
    view.ctx = canvas.getContext('2d');
    view.stage = stage;
    view.renderer = new GE.Renderer(view.ctx);
    view.fitStage();
    view.bind();
    App.applyZoom = view.applyZoom;
  };

  view.bind = function () {
    const c = view.canvas;

    c.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    c.addEventListener('drop', (e) => {
      e.preventDefault();
      const type = e.dataTransfer.getData('text/gengine-type');
      if (!type) return;
      const p = view.toProject(e.clientX, e.clientY);
      const o = App.addObject(type, p.x, p.y);
      // center the object on the drop point
      if (o.type !== 'background') {
        o.x -= o.width / 2;
        o.y -= o.height / 2;
      }
      App.select(o.id);
    });

    c.addEventListener('pointerdown', (e) => {
      const p = view.toProject(e.clientX, e.clientY);
      view.onDown(p, e);
    });
    window.addEventListener('pointermove', (e) => {
      const p = view.toProject(e.clientX, e.clientY);
      if (view.drag) view.onMove(p, e);
      else view.updateHover(p);
    });
    window.addEventListener('pointerup', () => view.onUp());

    window.addEventListener('resize', () => {
      if (App._fitOnResize) view.fitStage();
    });
  };

  view.toProject = function (clientX, clientY) {
    const r = view.canvas.getBoundingClientRect();
    const sx = view.canvas.width / r.width;
    const sy = view.canvas.height / r.height;
    return { x: (clientX - r.left) * sx, y: (clientY - r.top) * sy };
  };

  view.handlePoints = function (o) {
    const x = o.x, y = o.y, w = o.width, h = o.height;
    const cx = x + w / 2, cy = y + h / 2;
    return {
      nw: { x, y }, n: { x: cx, y }, ne: { x: x + w, y },
      e: { x: x + w, y: cy }, se: { x: x + w, y: y + h },
      s: { x: cx, y: y + h }, sw: { x, y: y + h }, w: { x, y: cy },
      rot: { x: cx, y: y - 26 }
    };
  };

  view.onDown = function (p, e) {
    const sel = App.getObject(App.selectedId);
    if (sel && !sel.locked) {
      const pts = view.handlePoints(sel);
      const tol = 9 / (App.zoom || 1);
      // rotation handle
      if (Math.hypot(p.x - pts.rot.x, p.y - pts.rot.y) <= tol) {
        view.drag = { mode: 'rotate', cx: sel.x + sel.width / 2, cy: sel.y + sel.height / 2, startRot: sel.rotation };
        return;
      }
      for (const h of HANDLES) {
        if (Math.hypot(p.x - pts[h].x, p.y - pts[h].y) <= tol) {
          view.drag = { mode: 'resize', handle: h, startX: sel.x, startY: sel.y, startW: sel.width, startH: sel.height };
          return;
        }
      }
    }
    // pick topmost object under cursor
    const hit = view.topmostAt(p.x, p.y);
    if (hit) {
      if (App.selectedId !== hit.id) App.select(hit.id);
      const o = App.getObject(App.selectedId);
      if (o && !o.locked) {
        view.drag = { mode: 'move', offX: p.x - o.x, offY: p.y - o.y };
      }
    } else {
      App.select(null);
    }
  };

  view.onMove = function (p, e) {
    const d = view.drag;
    const o = App.getObject(App.selectedId);
    if (!o) return;
    const snap = App.snap ? App.gridSize : 1;
    const s = (v) => (App.snap ? Math.round(v / snap) * snap : v);

    if (d.mode === 'move') {
      o.x = s(p.x - d.offX);
      o.y = s(p.y - d.offY);
    } else if (d.mode === 'resize') {
      let { startX, startY, startW, startH } = d;
      let x2 = startX + startW, y2 = startY + startH;
      if (d.handle.includes('w')) startX = s(p.x);
      if (d.handle.includes('e')) x2 = s(p.x);
      if (d.handle.includes('n')) startY = s(p.y);
      if (d.handle.includes('s')) y2 = s(p.y);
      o.x = Math.min(startX, x2);
      o.y = Math.min(startY, y2);
      o.width = Math.max(8, Math.abs(x2 - startX));
      o.height = Math.max(8, Math.abs(y2 - startY));
    } else if (d.mode === 'rotate') {
      let ang = Math.atan2(p.y - d.cy, p.x - d.cx) * 180 / Math.PI + 90;
      const shift = e && e.shiftKey;
      if (!shift) ang = Math.round(ang / 15) * 15;
      o.rotation = ang;
    }
    App.markDirty();
    view.render();
    if (App.updateLiveValues) App.updateLiveValues();
  };

  view.onUp = function () {
    if (!view.drag) return;
    view.drag = null;
    App.markDirty();
    if (App.refreshInspector) App.refreshInspector();
  };

  view.topmostAt = function (x, y) {
    const objs = App.project.objects;
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      if (!o.visible) continue;
      if (GE.utils.pointInRect(x, y, { x: o.x, y: o.y, w: o.width, h: o.height })) return o;
    }
    return null;
  };

  view.updateHover = function (p) {
    const el = document.getElementById('coords');
    if (el) el.textContent = `x: ${Math.round(p.x)}, y: ${Math.round(p.y)}`;
  };

  view.render = function () {
    const c = view.canvas;
    const ctx = view.ctx;
    const proj = App.project;
    c.width = proj.width;
    c.height = proj.height;

    view.renderer.clear(proj);
    if (App.showGrid) view.drawGrid(ctx, proj);
    for (const def of proj.objects) {
      if (!def.visible) continue;
      view.renderer.drawObject(new GE.GameObject(def));
    }
    view.drawSelection(ctx);
  };

  view.drawGrid = function (ctx, proj) {
    const g = App.gridSize;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= proj.width; x += g) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, proj.height);
    }
    for (let y = 0; y <= proj.height; y += g) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(proj.width, y + 0.5);
    }
    ctx.stroke();
    ctx.restore();
  };

  view.drawSelection = function (ctx) {
    const o = App.getObject(App.selectedId);
    if (!o || !o.visible) return;
    ctx.save();
    ctx.strokeStyle = '#4f9dff';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(o.x, o.y, o.width, o.height);
    ctx.setLineDash([]);
    if (o.locked) {
      ctx.restore();
      return;
    }
    const pts = view.handlePoints(o);
    const drawHandle = (pt, rot) => {
      ctx.fillStyle = rot ? '#7c5cff' : '#fff';
      ctx.strokeStyle = '#4f9dff';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, rot ? 6 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };
    // rotation stem
    ctx.beginPath();
    ctx.moveTo(pts.n.x, pts.n.y);
    ctx.lineTo(pts.rot.x, pts.rot.y);
    ctx.stroke();
    drawHandle(pts.rot, true);
    for (const h of HANDLES) drawHandle(pts[h], false);
    ctx.restore();
  };

  view.applyZoom = function () {
    const c = view.canvas;
    c.style.width = Math.round(App.project.width * App.zoom) + 'px';
    c.style.height = Math.round(App.project.height * App.zoom) + 'px';
    const lbl = document.getElementById('zoomLabel');
    if (lbl) lbl.textContent = Math.round(App.zoom * 100) + '%';
    view.render();
  };

  view.fitStage = function () {
    const stage = view.stage;
    if (!stage) return;
    const pad = 48;
    const availW = stage.clientWidth - pad;
    const availH = stage.clientHeight - pad;
    const proj = App.project;
    const fit = Math.min(availW / proj.width, availH / proj.height, 1.5);
    App.zoom = Math.max(0.1, fit);
    App._fitOnResize = true;
    view.applyZoom();
  };

  view.zoomBy = function (factor) {
    App.zoom = Math.min(3, Math.max(0.1, App.zoom * factor));
    App._fitOnResize = false;
    view.applyZoom();
  };

  App.CanvasView = view;
})(typeof window !== 'undefined' ? window : globalThis);
