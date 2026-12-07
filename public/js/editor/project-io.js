/* ===== editor/project-io.js =====
 * Persistence + sharing: localStorage autosave, server save/load (REST API),
 * JSON import/export, standalone HTML export, and built-in example games.
 */
(function (global) {
  const App = (global.App = global.App || {});
  const GE = global.GE;

  const LS_KEY = 'gengine:autosave';

  // ---------- generic modal ----------
  App.showModal = function (title, contentNode) {
    document.getElementById('modalTitle').textContent = title;
    const body = document.getElementById('modalBody');
    body.innerHTML = '';
    body.appendChild(contentNode);
    document.getElementById('modal').classList.remove('hidden');
  };
  App.hideModal = function () {
    document.getElementById('modal').classList.add('hidden');
  };

  App.toast = function (msg, ms) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(App._toastT);
    App._toastT = setTimeout(() => t.classList.add('hidden'), ms || 2200);
  };

  // ---------- autosave ----------
  App.autosave = function () {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(App.serialize()));
    } catch (e) {}
  };
  App.loadAutosave = function () {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return false;
      const proj = JSON.parse(raw);
      App.loadProject(proj, { dirty: false });
      return true;
    } catch (e) {
      return false;
    }
  };

  // ---------- server save / load ----------
  async function api(method, url, body) {
    const opts = { method, headers: {} };
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    const res = await fetch(url, opts);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  App.saveToServer = async function () {
    App.project.name = (document.getElementById('projectName') || {}).value || App.project.name;
    const proj = App.serialize();
    try {
      await api('PUT', '/api/projects/' + encodeURIComponent(proj.id), proj);
      App.dirty = false;
      App.toast('Project saved ✓');
    } catch (e) {
      App.toast('Save failed: ' + e.message);
    }
  };

  App.openFromServer = async function () {
    let list = [];
    try {
      const res = await fetch('/api/projects');
      list = (await res.json()).projects || [];
    } catch (e) {
      App.toast('Could not load saved projects');
      return;
    }
    const wrap = document.createElement('div');
    if (!list.length) wrap.appendChild(node('div', { class: 'empty-note', text: 'No saved projects yet. Use Save to store one here.' }));
    for (const p of list) {
      const card = node('div', { class: 'project-card' });
      card.appendChild(node('div', { class: 'meta' }, [
        node('div', { class: 'title', text: p.name }),
        node('div', { class: 'sub', text: 'id: ' + p.id })
      ]));
      card.appendChild(node('button', { class: 'btn sm', text: 'Open', onclick: async () => {
        try {
          const res = await fetch('/api/projects/' + encodeURIComponent(p.id));
          const proj = await res.json();
          App.loadProject(proj, { dirty: false });
          App.toast('Opened ' + proj.name);
          App.hideModal();
        } catch (e) { App.toast('Open failed'); }
      } }));
      card.appendChild(node('button', { class: 'icon-btn danger', text: '🗑', onclick: async () => {
        await fetch('/api/projects/' + encodeURIComponent(p.id), { method: 'DELETE' });
        App.openFromServer();
      } }));
      wrap.appendChild(card);
    }
    App.showModal('Open Project', wrap);
  };

  // ---------- import / export ----------
  App.exportJson = function () {
    const proj = App.serialize();
    download(JSON.stringify(proj, null, 2), (proj.name || 'game') + '.json', 'application/json');
  };

  App.importJson = function (file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const proj = JSON.parse(reader.result);
        App.loadProject(proj, { dirty: true });
        App.toast('Imported ' + (proj.name || 'project'));
      } catch (e) {
        App.toast('Invalid JSON file');
      }
    };
    reader.readAsText(file);
  };

  App.exportHtml = async function () {
    try {
      const res = await fetch('/api/engine');
      const engineSrc = await res.text();
      const proj = App.serialize();
      const html = buildStandaloneHtml(proj, engineSrc);
      download(html, (proj.name || 'game') + '.html', 'text/html');
      App.toast('Exported standalone HTML ✓');
    } catch (e) {
      App.toast('Export failed: ' + e.message);
    }
  };

  function buildStandaloneHtml(proj, engineSrc) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(proj.name || 'Game')} — Node-GEngine</title>
<style>
  html,body{margin:0;height:100%;background:#060a12;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#9fb3c8;}
  #game{background:#000;border-radius:8px;box-shadow:0 20px 60px rgba(0,0,0,.6);max-width:96vw;max-height:82vh;}
  #hud{margin-top:10px;font-weight:700;color:#ffb454;font-variant-numeric:tabular-nums;min-height:20px;}
  .made{position:fixed;bottom:8px;right:12px;font-size:11px;opacity:.5;}
</style>
</head>
<body>
<canvas id="game"></canvas>
<div id="hud"></div>
<div class="made">Made with Node-GEngine</div>
<script>
window.__GAME_PROJECT__ = ${JSON.stringify(proj)};
</script>
<script>
${engineSrc}
</script>
<script>
(function(){
  var canvas = document.getElementById('game');
  var engine = new GEngine(window.__GAME_PROJECT__, canvas);
  var hud = document.getElementById('hud');
  engine.onScore = function(s){ hud.textContent = 'Score: ' + s; };
  engine.scaleToContain(window.innerWidth * 0.96, window.innerHeight * 0.82);
  window.addEventListener('resize', function(){ engine.scaleToContain(window.innerWidth * 0.96, window.innerHeight * 0.82); });
  engine.start();
})();
</script>
</body>
</html>`;
  }

  function download(text, filename, mime) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- project settings ----------
  App.openProjectSettings = function () {
    const p = App.project;
    const wrap = node('div');
    wrap.appendChild(field('Game name', inputText(p.name, (v) => { p.name = v; App.projectNameEl && (App.projectNameEl.value = v); App.markDirty(); })));
    wrap.appendChild(field('Width (px)', inputNum(p.width, (v) => { p.width = Math.max(64, v | 0); App.markDirty(); App.CanvasView.fitStage(); })));
    wrap.appendChild(field('Height (px)', inputNum(p.height, (v) => { p.height = Math.max(64, v | 0); App.markDirty(); App.CanvasView.fitStage(); })));
    wrap.appendChild(field('Background', inputColor(p.background, (v) => { p.background = v; App.markDirty(); App.CanvasView.render(); })));
    wrap.appendChild(field('Gravity (px/s²)', inputNum(p.gravity, (v) => { p.gravity = v; App.markDirty(); })));

    const close = node('div', { style: 'margin-top:14px;text-align:right' }, [
      node('button', { class: 'btn primary', text: 'Done', onclick: () => App.hideModal() })
    ]);
    wrap.appendChild(close);
    App.showModal('Project Settings', wrap);
  };

  // ---------- examples ----------
  const EXAMPLES = {
    bounce: {
      id: 'ex-bounce', name: 'Bouncing Ball', width: 640, height: 480, background: '#0b0f17', gravity: 1400,
      objects: [
        wall('L', 0, 0, 16, 480), wall('R', 624, 0, 16, 480), wall('T', 0, 0, 640, 16),
        wall('Ground', 0, 464, 640, 16, 'ground'),
        Object.assign(App.makeObject('circle'), {
          name: 'Ball', x: 300, y: 120, width: 46, height: 46, color: '#4f9dff', tags: ['ball'],
          physics: { enabled: true, body: 'dynamic', gravityScale: 1, bounciness: 0.9, friction: 0.02, collider: true, shape: 'circle', velocityX: 260, velocityY: 0 },
          behaviors: [
            { id: 'b1', trigger: 'onStart', enabled: true, params: {}, actions: [{ type: 'setVelocity', params: { vx: 260, vy: 0 } }] },
            { id: 'b2', trigger: 'onCollision', enabled: true, params: { withTag: 'ground' }, actions: [{ type: 'playSound', params: { freq: 320, duration: 90 } }] }
          ]
        })
      ]
    },
    platformer: {
      id: 'ex-platformer', name: 'Platformer', width: 800, height: 500, background: '#0e1626', gravity: 1400,
      objects: [
        Object.assign(App.makeObject('platform'), { name: 'Ground', x: 0, y: 470, width: 800, height: 30, tags: ['ground'] }),
        Object.assign(App.makeObject('platform'), { name: 'Platform 1', x: 140, y: 370, width: 150, height: 22, tags: ['ground'] }),
        Object.assign(App.makeObject('platform'), { name: 'Platform 2', x: 420, y: 300, width: 150, height: 22, tags: ['ground'] }),
        Object.assign(App.makeObject('platform'), { name: 'Platform 3', x: 620, y: 210, width: 150, height: 22, tags: ['ground'] }),
        Object.assign(App.makeObject('coin'), { name: 'Coin 1', x: 200, y: 330, tags: ['coin'],
          behaviors: [coinBehavior()] }),
        Object.assign(App.makeObject('coin'), { name: 'Coin 2', x: 480, y: 260, tags: ['coin'],
          behaviors: [coinBehavior()] }),
        Object.assign(App.makeObject('coin'), { name: 'Coin 3', x: 680, y: 170, tags: ['coin'],
          behaviors: [coinBehavior()] }),
        Object.assign(App.makeObject('player'), { name: 'Player', x: 60, y: 410, tags: ['player'],
          physics: { enabled: true, body: 'dynamic', gravityScale: 1, bounciness: 0, friction: 0.05, collider: true, shape: 'rect', velocityX: 0, velocityY: 0 },
          behaviors: [
            { id: 'p1', trigger: 'onKeyDown', enabled: true, params: { key: 'ArrowLeft' }, actions: [{ type: 'setVelocityX', params: { vx: -280 } }] },
            { id: 'p2', trigger: 'onKeyDown', enabled: true, params: { key: 'ArrowRight' }, actions: [{ type: 'setVelocityX', params: { vx: 280 } }] },
            { id: 'p3', trigger: 'onKeyUp', enabled: true, params: { key: 'ArrowLeft' }, actions: [{ type: 'setVelocityX', params: { vx: 0 } }] },
            { id: 'p4', trigger: 'onKeyUp', enabled: true, params: { key: 'ArrowRight' }, actions: [{ type: 'setVelocityX', params: { vx: 0 } }] },
            { id: 'p5', trigger: 'onKeyDown', enabled: true, params: { key: ' ' }, actions: [{ type: 'jump', params: { force: 620 } }] },
            { id: 'p6', trigger: 'onKeyDown', enabled: true, params: { key: 'ArrowUp' }, actions: [{ type: 'jump', params: { force: 620 } }] }
          ]
        })
      ]
    },
    clicker: {
      id: 'ex-clicker', name: 'Whack-a-Coin', width: 700, height: 520, background: '#101a2c', gravity: 0,
      objects: [
        Object.assign(App.makeObject('background'), { name: 'Background', x: 0, y: 0, width: 700, height: 520, color: '#131f33', locked: true, tags: ['background'] }),
        Object.assign(App.makeObject('coin'), { name: 'Target', x: 320, y: 240, width: 70, height: 70, color: '#ffcc33', tags: ['target'],
          physics: { enabled: false, body: 'static', gravityScale: 0, bounciness: 0, friction: 0, collider: true, shape: 'circle', velocityX: 0, velocityY: 0 },
          behaviors: [
            { id: 'c1', trigger: 'onClick', enabled: true, params: {}, actions: [
              { type: 'addScore', params: { value: 1 } },
              { type: 'playSound', params: { freq: 880, duration: 100 } },
              { type: 'randomizePosition', params: {} }
            ] }
          ]
        }),
        Object.assign(App.makeObject('text'), { name: 'Title', x: 30, y: 24, width: 420, height: 40, text: 'Click the coin!', color: '#ffffff', fontSize: 30 })
      ]
    },
    blueprint: {
      id: 'ex-blueprint', name: 'Blueprint & Animation', width: 800, height: 500, background: '#0d1420', gravity: 0,
      objects: [
        Object.assign(App.makeObject('background'), { name: 'Background', x: 0, y: 0, width: 800, height: 500, color: '#101a2c', locked: true, tags: ['background'] }),
        // Pulsing gem: animation clip (autoplay) + blueprint graph on click
        Object.assign(App.makeObject('circle'), {
          name: 'Gem', x: 360, y: 200, width: 80, height: 80, color: '#7c5cff', tags: ['gem'],
          physics: { enabled: false, body: 'static', gravityScale: 0, bounciness: 0, friction: 0, collider: true, shape: 'circle', velocityX: 0, velocityY: 0 },
          animations: [{
            id: 'clip-pulse', name: 'Pulse', duration: 1.2, loop: true, autoplay: true,
            tracks: {
              scaleX: [{ t: 0, v: 1, easing: 'easeInOut' }, { t: 0.6, v: 1.35, easing: 'easeInOut' }, { t: 1.2, v: 1, easing: 'easeInOut' }],
              scaleY: [{ t: 0, v: 1, easing: 'easeInOut' }, { t: 0.6, v: 1.35, easing: 'easeInOut' }, { t: 1.2, v: 1, easing: 'easeInOut' }],
              color: [{ t: 0, v: '#7c5cff', easing: 'linear' }, { t: 0.6, v: '#ff5c72', easing: 'linear' }, { t: 1.2, v: '#7c5cff', easing: 'linear' }]
            }
          }],
          graph: {
            nodes: [
              { id: 'bn1', type: 'event:onClick', x: 40, y: 60, params: {} },
              { id: 'bn2', type: 'action:addScore', x: 300, y: 40, params: { value: 5 } },
              { id: 'bn3', type: 'action:playSound', x: 300, y: 170, params: { freq: 980, duration: 90 } },
              { id: 'bn4', type: 'ctrl:wait', x: 560, y: 60, params: { ms: 150 } },
              { id: 'bn5', type: 'action:setColor', x: 560, y: 190, params: { color: '#41d18a' } }
            ],
            edges: [
              { id: 'be1', from: { node: 'bn1', pin: 'exec' }, to: { node: 'bn2', pin: 'exec' } },
              { id: 'be2', from: { node: 'bn2', pin: 'exec' }, to: { node: 'bn3', pin: 'exec' } },
              { id: 'be3', from: { node: 'bn3', pin: 'exec' }, to: { node: 'bn4', pin: 'exec' } },
              { id: 'be4', from: { node: 'bn4', pin: 'exec' }, to: { node: 'bn5', pin: 'exec' } }
            ]
          }
        }),
        Object.assign(App.makeObject('text'), { name: 'Hint', x: 180, y: 40, width: 460, height: 40, text: 'Click the gem — built with a Blueprint graph + animation clip', color: '#9fb3c8', fontSize: 20 }),
        Object.assign(App.makeObject('text'), { name: 'Score', x: 30, y: 440, width: 300, height: 36, text: 'Score is wired in the graph →', color: '#ffb454', fontSize: 18 })
      ]
    }
  };

  function coinBehavior() {
    return { id: 'cb' + Math.random().toString(36).slice(2, 6), trigger: 'onCollision', enabled: true, params: { withTag: 'player' }, actions: [
      { type: 'destroy', params: {} },
      { type: 'addScore', params: { value: 1 } },
      { type: 'playSound', params: { freq: 880, duration: 100 } }
    ] };
  }
  function wall(name, x, y, w, h, tag) {
    const o = App.makeObject('platform');
    o.name = name; o.x = x; o.y = y; o.width = w; o.height = h; o.color = '#26344b';
    o.physics.body = 'static'; if (tag) o.tags = [tag];
    return o;
  }

  App.loadExample = function (key) {
    const ex = EXAMPLES[key];
    if (!ex) return;
    App.loadProject(GE.utils.deepClone(ex), { dirty: true });
    App.openFromServer && null;
    App.hideModal();
    App.toast('Loaded example: ' + ex.name);
  };

  App.showExamples = function () {
    const wrap = document.createElement('div');
    const meta = {
      bounce: 'A ball bounces forever inside a walled box.',
      platformer: 'Run and jump to collect all the coins.',
      clicker: 'Click the moving coin to score points.',
      blueprint: 'Blueprint node graph + autoplay animation clip (the Unreal-style workflow).'
    };
    for (const key in EXAMPLES) {
      const ex = EXAMPLES[key];
      const card = node('div', { class: 'example-card' });
      card.appendChild(node('div', { class: 'meta' }, [
        node('div', { class: 'title', text: ex.name }),
        node('div', { class: 'sub', text: meta[key] || '' })
      ]));
      card.appendChild(node('button', { class: 'btn sm primary', text: 'Load', onclick: () => App.loadExample(key) }));
      wrap.appendChild(card);
    }
    App.showModal('Example Games', wrap);
  };

  // ---------- tiny DOM helpers ----------
  function node(tag, attrs, children) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k === 'style') e.setAttribute('style', attrs[k]);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] == null || attrs[k] === false) { /* skip */ }
      else e.setAttribute(k, attrs[k]);
    }
    if (children) for (const c of [].concat(children)) if (c) e.appendChild(c);
    return e;
  }
  function field(label, input) {
    return node('div', { class: 'field' }, [node('label', { text: label }), input]);
  }
  function inputText(v, on) { const i = node('input', { type: 'text', value: v }); i.addEventListener('input', (e) => on(e.target.value)); return i; }
  function inputNum(v, on) { const i = node('input', { type: 'number', value: v, step: 'any' }); i.addEventListener('input', (e) => on(Number(e.target.value) || 0)); return i; }
  function inputColor(v, on) { const i = node('input', { type: 'color', value: toHex(v) }); i.addEventListener('input', (e) => on(e.target.value)); return i; }
  function toHex(c) { return (typeof c === 'string' && c.startsWith('#') && c.length >= 7) ? c.slice(0, 7) : '#0b0f17'; }
  function escapeHtml(s) { return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
})(typeof window !== 'undefined' ? window : globalThis);
