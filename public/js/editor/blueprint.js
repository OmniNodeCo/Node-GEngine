/* ===== editor/blueprint.js =====
 * Unreal-style Blueprint graph editor. Opens full-screen for the selected
 * object: drag nodes from the palette, wire exec/data pins, edit params.
 * Data lives on obj.graph = { nodes: [...], edges: [...] } and is executed
 * at runtime by engine/graph.js.
 */
(function (global) {
  const App = (global.App = global.App || {});
  const GE = global.GE;

  function $(id) { return document.getElementById(id); }

  const state = {
    objId: null,
    pending: null,      // {node, pin, kind} — wire being dragged from an output
    selectedEdge: null, // edge id
    selectedNode: null, // node id
    dragNode: null,     // {id, offX, offY}
    clickPos: { x: 60, y: 60 }
  };

  function obj() { return App.getObject(state.objId); }
  function graph() {
    const o = obj();
    if (!o) return null;
    if (!o.graph || !Array.isArray(o.graph.nodes)) o.graph = { nodes: [], edges: [] };
    return o.graph;
  }
  function def(type) { return GE.NODE_DEFS[type]; }

  // ---------- open / close ----------
  App.Blueprint = {
    open(objectId) {
      const o = App.getObject(objectId || App.selectedId);
      if (!o) { App.toast('Select an object first'); return; }
      state.objId = o.id;
      graph(); // ensure shape
      $('bpOverlay').classList.remove('hidden');
      this.render();
    },
    close() {
      const g = graph();
      if (g && g.nodes.length === 0) { const o = obj(); if (o) o.graph = null; }
      $('bpOverlay').classList.add('hidden');
      state.pending = null; state.selectedEdge = null; state.selectedNode = null;
      App.markDirty();
      App.refreshInspector && App.refreshInspector();
      App.CanvasView && App.CanvasView.render();
    },
    isOpen() { return !$('bpOverlay').classList.contains('hidden'); },

    // Programmatic API (also used by tests)
    addNode(type, x, y) {
      const g = graph();
      if (!g || !def(type)) return null;
      const d = def(type);
      const params = {};
      (d.params || []).forEach((p) => { params[p.key] = p.default; });
      const n = {
        id: App.uid('n'),
        type,
        x: x != null ? x : state.clickPos.x,
        y: y != null ? y : state.clickPos.y,
        params
      };
      g.nodes.push(n);
      // cascade so stacked adds don't fully overlap
      state.clickPos = { x: Math.min(n.x + 36, 2400), y: Math.min(n.y + 28, 1600) };
      App.markDirty();
      this.render();
      return n;
    },
    removeNode(id) {
      const g = graph();
      if (!g) return;
      g.nodes = g.nodes.filter((n) => n.id !== id);
      g.edges = g.edges.filter((e) => e.from.node !== id && e.to.node !== id);
      if (state.selectedNode === id) state.selectedNode = null;
      App.markDirty();
      this.render();
    },
    connect(fromNode, fromPin, toNode, toPin) {
      const g = graph();
      if (!g) return null;
      if (fromNode === toNode) return null;
      const fd = def(g.nodes.find((n) => n.id === fromNode)?.type);
      const td = def(g.nodes.find((n) => n.id === toNode)?.type);
      if (!fd || !td) return null;
      const out = (fd.outputs || []).find((p) => p.name === fromPin);
      const inp = (td.inputs || []).find((p) => p.name === toPin);
      if (!out || !inp || out.kind !== inp.kind) return null;
      // one edge per input pin (replace)
      g.edges = g.edges.filter((e) => !(e.to.node === toNode && e.to.pin === toPin));
      const e = { id: App.uid('e'), from: { node: fromNode, pin: fromPin }, to: { node: toNode, pin: toPin } };
      g.edges.push(e);
      App.markDirty();
      this.render();
      return e;
    },
    removeEdge(id) {
      const g = graph();
      if (!g) return;
      g.edges = g.edges.filter((e) => e.id !== id);
      if (state.selectedEdge === id) state.selectedEdge = null;
      App.markDirty();
      this.render();
    },
    render,

    // Right-panel tab: summary + open button
    renderPanel() {
      const host = document.getElementById('blueprintPanel');
      if (!host) return;
      host.innerHTML = '';
      const o = App.getObject(App.selectedId);
      if (!o) {
        host.appendChild(el('div', { class: 'empty-note', text: 'Select an object, then open the Blueprint editor to wire events → actions visually — Unreal-style, no code.' }));
        return;
      }
      const g = o.graph;
      const count = g && g.nodes ? g.nodes.length : 0;
      const edges = g && g.edges ? g.edges.length : 0;

      host.appendChild(el('div', { class: 'bp-summary' }, [
        el('div', { class: 'bp-stat' }, [
          el('span', { class: 'bp-num', text: String(count) }),
          el('span', { class: 'bp-lbl', text: 'nodes' })
        ]),
        el('div', { class: 'bp-stat' }, [
          el('span', { class: 'bp-num', text: String(edges) }),
          el('span', { class: 'bp-lbl', text: 'links' })
        ])
      ]));

      const open = el('button', { class: 'btn primary', text: '⚡ Open Blueprint Editor', style: 'width:100%;margin-bottom:10px' });
      open.addEventListener('click', () => App.Blueprint.open(o.id));
      host.appendChild(open);

      if (count) {
        const list = el('div', { class: 'bp-nodelist' });
        for (const n of g.nodes) {
          const d = GE.NODE_DEFS[n.type];
          if (!d) continue;
          const row = el('div', { class: 'bp-node-row' }, [
            el('span', { class: 'bp-dot', style: 'background:' + (d.color || '#4f9dff') }),
            el('span', { text: d.title }),
            el('span', { class: 'bp-cat-tag', text: d.category || '' })
          ]);
          row.addEventListener('click', () => App.Blueprint.open(o.id));
          list.appendChild(row);
        }
        host.appendChild(list);
      } else {
        host.appendChild(el('div', { class: 'empty-note', text: 'No graph yet. Open the editor and drag an event node (e.g. On Click) onto the canvas, then wire it to an action.' }));
      }
    }
  };

  function el(tag, attrs, children) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else if (k === 'style') e.setAttribute('style', attrs[k]);
      else if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    }
    if (children) for (const c of [].concat(children)) if (c) e.appendChild(c);
    return e;
  }

  // ---------- rendering ----------
  function render() {
    const o = obj();
    if (!o || !App.Blueprint.isOpen()) return;
    $('bpTitle').textContent = 'Blueprint — ' + o.name;
    renderPalette();
    renderNodes();
    renderWires();
  }

  function renderPalette() {
    const host = $('bpPalette');
    host.innerHTML = '';
    const byCat = {};
    for (const type in GE.NODE_DEFS) {
      const d = GE.NODE_DEFS[type];
      (byCat[d.category || 'Other'] = byCat[d.category || 'Other'] || []).push([type, d]);
    }
    const order = ['Events', 'Control', 'Actions', 'Data'];
    for (const cat of order.concat(Object.keys(byCat).filter((c) => !order.includes(c)))) {
      if (!byCat[cat]) continue;
      const h = document.createElement('div');
      h.className = 'bp-cat';
      h.textContent = cat;
      host.appendChild(h);
      for (const [type, d] of byCat[cat]) {
        const item = document.createElement('div');
        item.className = 'bp-pal-item';
        item.style.borderLeftColor = d.color || '#4f9dff';
        item.textContent = d.title;
        item.title = 'Click to add "' + d.title + '"';
        item.addEventListener('click', () => App.Blueprint.addNode(type));
        host.appendChild(item);
      }
    }
  }

  function renderNodes() {
    const g = graph();
    const host = $('bpNodes');
    host.innerHTML = '';
    if (!g) return;

    for (const n of g.nodes) {
      const d = def(n.type);
      if (!d) continue;
      const el = document.createElement('div');
      el.className = 'bp-node' + (state.selectedNode === n.id ? ' selected' : '');
      el.dataset.id = n.id;
      el.style.left = n.x + 'px';
      el.style.top = n.y + 'px';

      const head = document.createElement('div');
      head.className = 'bp-node-head';
      head.style.background = d.color || '#4f9dff';
      head.innerHTML = '<span class="bp-node-title">' + escapeHtml(d.title) + '</span>';
      const del = document.createElement('button');
      del.className = 'bp-node-del';
      del.textContent = '✕';
      del.title = 'Delete node';
      del.addEventListener('click', (e) => { e.stopPropagation(); App.Blueprint.removeNode(n.id); });
      head.appendChild(del);
      el.appendChild(head);

      // pins: inputs on the left, outputs on the right
      const pins = document.createElement('div');
      pins.className = 'bp-pin-row';
      const left = document.createElement('div');
      left.className = 'bp-pin-col';
      const right = document.createElement('div');
      right.className = 'bp-pin-col right';
      (d.inputs || []).forEach((p) => left.appendChild(makePin(n, p, 'in')));
      (d.outputs || []).forEach((p) => right.appendChild(makePin(n, p, 'out')));
      pins.appendChild(left);
      pins.appendChild(right);
      el.appendChild(pins);

      // params
      if ((d.params || []).length) {
        const pw = document.createElement('div');
        pw.className = 'bp-params';
        for (const pr of d.params) {
          pw.appendChild(paramField(pr, n));
        }
        el.appendChild(pw);
      }

      el.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.bp-pin') || e.target.closest('input') || e.target.closest('button') || e.target.closest('select')) return;
        state.selectedNode = n.id;
        state.selectedEdge = null;
        const world = $('bpWorld').getBoundingClientRect();
        state.dragNode = { id: n.id, offX: e.clientX - world.left - n.x, offY: e.clientY - world.top - n.y };
        el.setPointerCapture && el.setPointerCapture(e.pointerId);
        // lightweight selection feedback (full re-render would kill pointer capture)
        document.querySelectorAll('.bp-node.selected').forEach((x) => x.classList.remove('selected'));
        el.classList.add('selected');
        renderWires();
      });

      host.appendChild(el);
    }
  }

  function makePin(node, p, dir) {
    const el = document.createElement('div');
    el.className = 'bp-pin ' + dir + ' ' + p.kind;
    el.dataset.node = node.id;
    el.dataset.pin = p.name;
    el.dataset.kind = p.kind;
    el.dataset.dir = dir;
    const dot = document.createElement('span');
    dot.className = 'bp-pin-dot';
    const label = document.createElement('span');
    label.className = 'bp-pin-label';
    label.textContent = p.label || p.name;
    if (dir === 'in') { el.appendChild(dot); el.appendChild(label); }
    else { el.appendChild(label); el.appendChild(dot); }
    el.title = (dir === 'out' ? 'Drag from ' : 'Drop onto ') + (p.label || p.name) + ' (' + p.kind + ')';

    if (dir === 'out') {
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        state.pending = { node: node.id, pin: p.name, kind: p.kind };
        e.preventDefault();
      });
    } else {
      el.addEventListener('pointerup', (e) => {
        if (state.pending && state.pending.kind === p.kind) {
          App.Blueprint.connect(state.pending.node, state.pending.pin, node.id, p.name);
          state.pending = null;
          tempWireCleanup();
        }
      });
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
    }
    return el;
  }

  function paramField(pr, n) {
    if (!(pr.key in (n.params || {}))) n.params[pr.key] = pr.default;
    const wrap = document.createElement('label');
    wrap.className = 'bp-param';
    const span = document.createElement('span');
    span.textContent = pr.label;
    wrap.appendChild(span);
    let input;
    if (pr.type === 'select') {
      input = document.createElement('select');
      (pr.options || []).forEach((opt) => {
        const o = document.createElement('option');
        o.value = opt; o.textContent = opt;
        if (n.params[pr.key] === opt) o.selected = true;
        input.appendChild(o);
      });
    } else {
      input = document.createElement('input');
      input.type = pr.type === 'number' ? 'number' : pr.type === 'color' ? 'color' : 'text';
      if (pr.type === 'number') input.step = 'any';
      input.value = n.params[pr.key];
      if (pr.type === 'color' && !String(n.params[pr.key]).startsWith('#')) input.value = '#ff5577';
    }
    input.addEventListener('input', (e) => {
      n.params[pr.key] = pr.type === 'number' ? (Number(e.target.value) || 0) : e.target.value;
      App.markDirty();
    });
    input.addEventListener('pointerdown', (e) => e.stopPropagation());
    wrap.appendChild(input);
    return wrap;
  }

  function pinCenter(nodeId, pinName, dir) {
    const sel = '.bp-pin.' + dir + '[data-node="' + nodeId + '"][data-pin="' + pinName + '"] .bp-pin-dot';
    const dot = document.querySelector(sel);
    const world = $('bpWorld');
    if (!dot || !world) return null;
    const dr = dot.getBoundingClientRect();
    const wr = world.getBoundingClientRect();
    return { x: dr.left + dr.width / 2 - wr.left, y: dr.top + dr.height / 2 - wr.top };
  }

  function renderWires() {
    const g = graph();
    const svg = $('bpWires');
    if (!g || !svg) return;
    svg.innerHTML = '';
    for (const e of g.edges) {
      const a = pinCenter(e.from.node, e.from.pin, 'out');
      const b = pinCenter(e.to.node, e.to.pin, 'in');
      if (!a || !b) continue;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', bezier(a, b));
      path.setAttribute('class', 'bp-wire' + (state.selectedEdge === e.id ? ' selected' : '') +
        (kindOf(e, 'from') === 'data' ? ' data' : ''));
      path.dataset.id = e.id;
      path.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        state.selectedEdge = e.id;
        state.selectedNode = null;
        renderWires(); renderNodes();
      });
      svg.appendChild(path);
      // fatter invisible hit area
      const hit = path.cloneNode();
      hit.setAttribute('class', 'bp-wire-hit');
      hit.dataset.id = e.id;
      hit.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        state.selectedEdge = e.id;
        state.selectedNode = null;
        renderWires(); renderNodes();
      });
      svg.appendChild(hit);
    }
  }

  function kindOf(e, side) {
    const g = graph();
    const n = g.nodes.find((x) => x.id === e[side].node);
    const d = n && def(n.type);
    if (!d) return 'exec';
    const list = side === 'from' ? d.outputs : d.inputs;
    const p = (list || []).find((x) => x.name === e[side].pin);
    return p ? p.kind : 'exec';
  }

  function bezier(a, b) {
    const dx = Math.max(40, Math.abs(b.x - a.x) / 2);
    return 'M ' + a.x + ' ' + a.y + ' C ' + (a.x + dx) + ' ' + a.y + ', ' + (b.x - dx) + ' ' + b.y + ', ' + b.x + ' ' + b.y;
  }

  // ---------- global pointer / keyboard ----------
  function bind() {
    const world = $('bpWorld');

    world.addEventListener('pointermove', (e) => {
      if (state.dragNode) {
        const g = graph();
        const n = g && g.nodes.find((x) => x.id === state.dragNode.id);
        if (n) {
          const wr = world.getBoundingClientRect();
          n.x = Math.max(0, Math.min(2900, e.clientX - wr.left - state.dragNode.offX));
          n.y = Math.max(0, Math.min(1900, e.clientY - wr.top - state.dragNode.offY));
          const el = document.querySelector('.bp-node[data-id="' + n.id + '"]');
          if (el) { el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; }
          renderWires();
        }
      } else if (state.pending) {
        drawTempWire(e);
      }
    });

    world.addEventListener('pointerup', (e) => {
      if (state.dragNode) {
        state.dragNode = null;
        App.markDirty();
        return;
      }
      if (state.pending) {
        // dropped on an input pin? (pin's own handler ran first via bubbling order)
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const pin = el && el.closest && el.closest('.bp-pin.in');
        if (pin && pin.dataset.kind === state.pending.kind) {
          App.Blueprint.connect(state.pending.node, state.pending.pin, pin.dataset.node, pin.dataset.pin);
        }
        state.pending = null;
        tempWireCleanup();
        renderWires();
      }
    });

    world.addEventListener('pointerdown', (e) => {
      if (e.target === world || e.target.classList.contains('bp-nodes') || e.target === $('bpWires') || e.target.classList.contains('bp-wire-hit')) {
        const wr = world.getBoundingClientRect();
        state.clickPos = { x: e.clientX - wr.left, y: e.clientY - wr.top };
        // abandon any in-progress wire drag
        state.pending = null;
        tempWireCleanup();
        if (e.target.classList && e.target.classList.contains('bp-wire-hit')) {
          state.selectedEdge = e.target.dataset.id;
          state.selectedNode = null;
        } else {
          state.selectedEdge = null;
          state.selectedNode = null;
        }
        state.dragNode = null;
        renderNodes(); renderWires();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (!App.Blueprint.isOpen()) return;
      const t = document.activeElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.key === 'Escape') { App.Blueprint.close(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (state.selectedEdge) { App.Blueprint.removeEdge(state.selectedEdge); e.preventDefault(); }
        else if (state.selectedNode) { App.Blueprint.removeNode(state.selectedNode); e.preventDefault(); }
      }
    });

    $('bpClose').addEventListener('click', () => App.Blueprint.close());
    $('bpOverlay').addEventListener('click', (e) => { if (e.target === $('bpOverlay')) App.Blueprint.close(); });
    $('bpClear').addEventListener('click', () => {
      const g = graph();
      if (g && confirm('Clear the whole graph for this object?')) {
        g.nodes = []; g.edges = [];
        App.markDirty();
        render();
      }
    });
  }

  function drawTempWire(e) {
    const svg = $('bpWires');
    const g = graph();
    const n = g && g.nodes.find((x) => x.id === state.pending.node);
    if (!n) return;
    const a = pinCenter(state.pending.node, state.pending.pin, 'out');
    if (!a) return;
    const world = $('bpWorld').getBoundingClientRect();
    const b = { x: e.clientX - world.left, y: e.clientY - world.top };
    let temp = svg.querySelector('.bp-temp');
    if (!temp) {
      temp = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      temp.setAttribute('class', 'bp-temp ' + state.pending.kind);
      svg.appendChild(temp);
    }
    temp.setAttribute('d', bezier(a, b));
  }

  function tempWireCleanup() {
    const svg = $('bpWires');
    if (!svg) return;
    const t = svg.querySelector('.bp-temp');
    if (t) t.remove();
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})(typeof window !== 'undefined' ? window : globalThis);
