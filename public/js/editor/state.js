/* ===== editor/state.js =====
 * Central application state and the project data model. The project is kept
 * as plain serializable data (defs); the renderer/engine wrap it into live
 * GameObject instances as needed.
 */
(function (global) {
  const App = (global.App = global.App || {});
  const GE = global.GE;

  App.gridSize = 20;
  App.showGrid = true;
  App.snap = true;
  App.zoom = 1;
  App.selectedId = null;
  App.dirty = false;

  function uid(p) {
    return (p || 'o') + '_' + Math.random().toString(36).slice(2, 9);
  }
  App.uid = uid;

  function defaultProject(name) {
    return {
      id: uid('proj'),
      name: name || 'Untitled Game',
      width: 800,
      height: 600,
      background: '#0b0f17',
      gravity: 1200,
      objects: []
    };
  }
  App.defaultProject = defaultProject;

  App.project = defaultProject();

  App.getObject = function (id) {
    return App.project.objects.find((o) => o.id === id) || null;
  };

  App.select = function (id) {
    App.selectedId = id;
    App.refreshHierarchy && App.refreshHierarchy();
    App.refreshInspector && App.refreshInspector();
    App.CanvasView && App.CanvasView.render();
    App.updateStatus && App.updateStatus();
  };

  App.markDirty = function () {
    App.dirty = true;
  };

  // ---- Object factory (palette presets) ----
  App.makeObject = function (type, x, y) {
    const base = {
      id: uid('obj'),
      name: type.charAt(0).toUpperCase() + type.slice(1),
      type,
      x: x == null ? 100 : x,
      y: y == null ? 100 : y,
      width: 80,
      height: 80,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      color: '#4f9dff',
      text: '',
      fontSize: 22,
      fontFamily: 'system-ui, sans-serif',
      image: '',
      visible: true,
      locked: false,
      opacity: 1,
      anchor: 'center',
      tags: [],
      physics: { enabled: false, body: 'dynamic', gravityScale: 1, bounciness: 0.2, friction: 0.1, collider: true, shape: 'rect', velocityX: 0, velocityY: 0 },
      behaviors: [],
      graph: null,
      animations: []
    };

    switch (type) {
      case 'rectangle': break;
      case 'circle':
        base.color = '#7c5cff';
        base.physics.shape = 'circle';
        break;
      case 'text':
        base.type = 'text';
        base.width = 220; base.height = 44;
        base.color = '#ffffff'; base.text = 'Text'; base.fontSize = 26;
        break;
      case 'sprite':
        base.type = 'sprite';
        base.width = 100; base.height = 100; base.color = '#00000000';
        base.image = 'https://placehold.co/100x100/4f9dff/ffffff?text=%E2%96%A0';
        break;
      case 'button':
        base.type = 'button';
        base.width = 150; base.height = 50; base.color = '#41d18a'; base.text = 'Button';
        break;
      case 'player':
        base.width = 40; base.height = 50; base.color = '#4f9dff'; base.name = 'Player';
        base.tags = ['player'];
        base.physics.enabled = true; base.physics.body = 'dynamic'; base.physics.gravityScale = 1;
        break;
      case 'platform':
        base.width = 180; base.height = 26; base.color = '#6b7a90'; base.name = 'Platform';
        base.tags = ['ground'];
        base.physics.enabled = true; base.physics.body = 'static';
        break;
      case 'enemy':
        base.type = 'enemy'; base.width = 46; base.height = 46; base.color = '#ff5c72'; base.name = 'Enemy';
        base.tags = ['enemy']; base.physics.shape = 'circle';
        base.physics.enabled = true; base.physics.body = 'dynamic'; base.physics.gravityScale = 1;
        break;
      case 'coin':
        base.type = 'coin'; base.width = 30; base.height = 30; base.color = '#ffcc33'; base.name = 'Coin';
        base.tags = ['coin']; base.physics.shape = 'circle';
        base.physics.enabled = true; base.physics.body = 'static';
        break;
      case 'background':
        base.width = App.project.width; base.height = App.project.height;
        base.color = '#16202f'; base.name = 'Background'; base.tags = ['background'];
        base.x = 0; base.y = 0; base.locked = true;
        break;
    }
    // center default position on the cursor for shapes
    return base;
  };

  App.addObject = function (type, x, y) {
    const o = App.makeObject(type, x, y);
    App.project.objects.push(o);
    App.markDirty();
    App.refreshHierarchy();
    App.CanvasView && App.CanvasView.render();
    return o;
  };

  App.removeObject = function (id) {
    const i = App.project.objects.findIndex((o) => o.id === id);
    if (i >= 0) {
      App.project.objects.splice(i, 1);
      if (App.selectedId === id) App.selectedId = null;
      App.markDirty();
      App.refreshHierarchy();
      App.refreshInspector();
      App.CanvasView && App.CanvasView.render();
      App.updateStatus();
    }
  };

  App.duplicateObject = function (id) {
    const src = App.getObject(id);
    if (!src) return;
    const clone = GE.utils.deepClone(src);
    clone.id = uid('obj');
    clone.name = src.name + ' copy';
    clone.x += 20; clone.y += 20;
    App.project.objects.push(clone);
    App.markDirty();
    App.refreshHierarchy();
    App.CanvasView && App.CanvasView.render();
    return clone;
  };

  // Bring an object forward/back in the render order (z-index).
  App.reorder = function (id, dir) {
    const arr = App.project.objects;
    const i = arr.findIndex((o) => o.id === id);
    if (i < 0) return;
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    App.markDirty();
    App.refreshHierarchy();
    App.CanvasView && App.CanvasView.render();
  };

  App.serialize = function () {
    return GE.utils.deepClone(App.project);
  };

  App.loadProject = function (proj, opts) {
    opts = opts || {};
    App.project = Object.assign(defaultProject(), GE.utils.deepClone(proj));
    App.project.objects = (App.project.objects || []).map((o) => normalizeDef(o));
    App.selectedId = null;
    App.dirty = !!opts.dirty;
    if (App.projectNameEl) App.projectNameEl.value = App.project.name;
    App.refreshHierarchy();
    App.refreshInspector();
    App.CanvasView && App.CanvasView.fitStage && App.CanvasView.fitStage();
    App.updateStatus();
  };

  // Ensure every def has the expected fields (defensive for imported files).
  function normalizeDef(o) {
    const d = App.makeObject(o.type || 'rectangle', 0, 0);
    const merged = Object.assign(d, GE.utils.deepClone(o));
    merged.physics = Object.assign(d.physics, o.physics || {});
    merged.behaviors = (o.behaviors || []).map((b) => ({
      id: b.id || uid('bhv'),
      trigger: b.trigger || 'onUpdate',
      enabled: b.enabled !== false,
      params: b.params || {},
      actions: (b.actions || []).map((a) => ({ type: a.type, params: a.params || {} }))
    }));
    // Blueprint graph + animation clips (Unreal-style visual scripting / sequencer)
    if (o.graph && Array.isArray(o.graph.nodes)) {
      merged.graph = GE.utils.deepClone(o.graph);
    } else {
      merged.graph = null;
    }
    merged.animations = Array.isArray(o.animations) ? GE.utils.deepClone(o.animations) : [];
    if (!merged.id) merged.id = uid('obj');
    return merged;
  }
  App.normalizeDef = normalizeDef;
})(typeof window !== 'undefined' ? window : globalThis);
