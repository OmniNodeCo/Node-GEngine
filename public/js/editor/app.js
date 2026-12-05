/* ===== editor/app.js =====
 * Application entry point: wires the UI together, handles the top bar, tabs,
 * play mode, keyboard shortcuts and autosave.
 */
(function (global) {
  const App = (global.App = global.App || {});
  const GE = global.GE;

  function $(id) { return document.getElementById(id); }

  function typing() {
    const t = document.activeElement;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
  }

  function updateStatus() {
    const o = App.getObject(App.selectedId);
    const sel = $('selInfo');
    if (sel) sel.textContent = o ? `Selected: ${o.name} (${o.type})` : 'No selection';
    const info = $('stageInfo');
    if (info) info.textContent = `${App.project.width} × ${App.project.height} · gravity ${App.project.gravity}`;
  }
  App.updateStatus = updateStatus;

  // ---------- Play mode ----------
  function play() {
    const proj = App.serialize();
    const overlay = $('playOverlay');
    const canvas = $('playCanvas');
    const stage = $('playStage');
    const hud = $('playHud');
    hud.textContent = '';

    overlay.classList.remove('hidden');
    const engine = new GE.GEngine(proj, canvas);
    engine.onScore = (s) => { hud.textContent = 'Score: ' + s; };
    // resize helper
    const fit = () => engine.scaleToContain(stage.clientWidth - 28, stage.clientHeight - 28);
    engine.start();
    requestAnimationFrame(fit);
    window.addEventListener('resize', fit);
    App._playFit = fit;
    App._playEngine = engine;

    $('btnPlay').disabled = true;
    $('btnStop').disabled = false;
  }

  function stopPlay() {
    if (App._playEngine) { App._playEngine.stop(); App._playEngine = null; }
    if (App._playFit) { window.removeEventListener('resize', App._playFit); App._playFit = null; }
    $('playOverlay').classList.add('hidden');
    $('btnPlay').disabled = false;
    $('btnStop').disabled = true;
  }

  // ---------- Tabs ----------
  function initTabs() {
    document.querySelectorAll('.tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        tab.classList.add('active');
        $('tab-' + tab.dataset.tab).classList.add('active');
      });
    });
  }

  // ---------- Top bar actions ----------
  function bindTopbar() {
    App.projectNameEl = $('projectName');
    App.projectNameEl.addEventListener('input', (e) => { App.project.name = e.target.value; App.markDirty(); });

    $('btnNew').addEventListener('click', () => {
      if (App.dirty && !confirm('Start a new project? Unsaved changes to the current one will be lost.')) return;
      App.loadProject(App.defaultProject('Untitled Game'), { dirty: true });
      App.toast('New project created');
    });
    $('btnExamples').addEventListener('click', () => App.showExamples());
    $('btnSave').addEventListener('click', () => App.saveToServer());
    $('btnLoad').addEventListener('click', () => App.openFromServer());
    $('btnExport').addEventListener('click', () => App.exportHtml());
    $('btnRoblox').addEventListener('click', () => App.exportRoblox());
    $('btnImport').addEventListener('click', () => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.json,application/json';
      inp.addEventListener('change', () => { if (inp.files[0]) App.importJson(inp.files[0]); });
      inp.click();
    });

    $('btnGrid').addEventListener('click', () => {
      App.showGrid = !App.showGrid;
      $('btnGrid').classList.toggle('active', App.showGrid);
      App.CanvasView.render();
    });
    $('btnSnap').addEventListener('click', () => {
      App.snap = !App.snap;
      $('btnSnap').classList.toggle('active', App.snap);
    });

    $('btnPlay').addEventListener('click', play);
    $('btnStop').addEventListener('click', stopPlay);
    $('playClose').addEventListener('click', stopPlay);

    // Zoom
    $('zoomIn').addEventListener('click', () => App.CanvasView.zoomBy(1.15));
    $('zoomOut').addEventListener('click', () => App.CanvasView.zoomBy(1 / 1.15));
    $('zoomFit').addEventListener('click', () => App.CanvasView.fitStage());

    // Modal close
    $('modalClose').addEventListener('click', () => App.hideModal());
    $('modal').addEventListener('click', (e) => { if (e.target === $('modal')) App.hideModal(); });
  }

  // ---------- Keyboard ----------
  function bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { App.hideModal(); stopPlay(); }
      if (typing()) return;
      const o = App.getObject(App.selectedId);
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); App.saveToServer(); return; }
      if (mod && e.key.toLowerCase() === 'e') { e.preventDefault(); App.exportHtml(); return; }
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); if (o) App.duplicateObject(o.id); return; }

      if (!o) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); App.removeObject(o.id); return; }
      if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 1 : (App.snap ? App.gridSize : 10);
        if (e.key === 'ArrowLeft') o.x -= step;
        if (e.key === 'ArrowRight') o.x += step;
        if (e.key === 'ArrowUp') o.y -= step;
        if (e.key === 'ArrowDown') o.y += step;
        App.markDirty(); App.CanvasView.render(); App.refreshInspector();
      }
    });
  }

  // ---------- Autosave loop ----------
  function initAutosave() {
    setInterval(() => { if (App.dirty) { App.autosave(); App.dirty = false; } }, 4000);
    window.addEventListener('beforeunload', () => { if (App.dirty) App.autosave(); });
  }

  // ---------- Boot ----------
  function init() {
    App.projectNameEl = $('projectName');
    App.Palette.mount($('palette'));
    App.CanvasView.init($('scene'), $('stage'));
    bindTopbar();
    initTabs();
    bindKeys();
    initAutosave();

    // Load previous session or start fresh
    const had = App.loadAutosave();
    if (!had) {
      App.loadProject(App.defaultProject('My First Game'), { dirty: false });
      // seed with a friendly starter scene
      App.addObject('background');
      const txt = App.addObject('text');
      txt.x = 220; txt.y = 70; txt.text = 'Drag objects here →'; txt.fontSize = 30; txt.color = '#9fb3c8';
      App.addObject('player');
      App.selectedId = null;
      App.refreshHierarchy();
      App.CanvasView.render();
      updateStatus();
    }
    App.toast('Welcome to Node-GEngine — drag a component onto the canvas to begin!');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
