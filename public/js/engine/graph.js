/* ===== engine/graph.js =====
 * Blueprints-style visual scripting. Nodes are wired together with execution
 * flow (and optional data pins). The node catalog is derived from the same
 * TRIGGER_DEFS / ACTION_DEFS used by the simple Events tab, so both editors
 * stay in sync, plus a few control (Branch/Wait/Sequence) and data nodes.
 */
(function (global) {
  const GE = (global.GE = global.GE || {});

  const NODE_DEFS = {};

  // ---- Event nodes (one per trigger) ----
  for (const t of GE.TRIGGER_DEFS || []) {
    NODE_DEFS['event:' + t.id] = {
      id: 'event:' + t.id,
      title: t.label,
      category: 'Events',
      kind: 'event',
      trigger: t.id,
      color: '#7c5cff',
      inputs: [],
      outputs: [{ name: 'exec', kind: 'exec', label: '' }],
      params: t.params || []
    };
  }

  // ---- Action nodes (one per action, reusing the executor) ----
  // Numeric params get a data input pin so Data nodes can feed them.
  for (const a of GE.ACTION_DEFS || []) {
    const numPins = (a.params || [])
      .filter((p) => p.type === 'number')
      .map((p) => ({ name: 'p_' + p.key, kind: 'data', label: p.label }));
    NODE_DEFS['action:' + a.id] = {
      id: 'action:' + a.id,
      title: a.label,
      category: 'Actions',
      kind: 'action',
      color: '#41d18a',
      inputs: [{ name: 'exec', kind: 'exec', label: '' }].concat(numPins),
      outputs: [{ name: 'exec', kind: 'exec', label: '' }],
      params: a.params || [],
      flow: true,
      run(nc) {
        const params = Object.assign({}, nc.params);
        for (const p of (a.params || [])) {
          if (p.type !== 'number') continue;
          const v = nc.getInput('p_' + p.key);
          if (v !== undefined && v !== null) params[p.key] = v;
        }
        GE.executeAction(nc.self, { type: a.id, params }, nc.engine, nc.ctx);
      }
    };
  }

  // ---- Control nodes ----
  NODE_DEFS['ctrl:branch'] = {
    id: 'ctrl:branch', title: 'Branch', category: 'Control', kind: 'control', color: '#ffb454',
    inputs: [{ name: 'exec', kind: 'exec' }],
    outputs: [{ name: 'true', kind: 'exec', label: 'True' }, { name: 'false', kind: 'exec', label: 'False' }],
    params: [{ key: 'cond', label: 'Condition', type: 'select', options: ['Always true', 'Random 50%', 'Score > 0', 'Other has tag player'], default: 'Always true' }],
    flow: false,
    run(nc) {
      const c = nc.params.cond || 'Always true';
      let b = true;
      if (c === 'Random 50%') b = Math.random() < 0.5;
      else if (c === 'Score > 0') b = (nc.engine.score || 0) > 0;
      else if (c === 'Other has tag player') b = !!(nc.other && nc.other.hasTag && nc.other.hasTag('player'));
      nc.next(b ? 'true' : 'false');
    }
  };

  NODE_DEFS['ctrl:wait'] = {
    id: 'ctrl:wait', title: 'Wait', category: 'Control', kind: 'control', color: '#ffb454',
    inputs: [{ name: 'exec', kind: 'exec' }],
    outputs: [{ name: 'exec', kind: 'exec' }],
    params: [{ key: 'ms', label: 'Delay (ms)', type: 'number', default: 500 }],
    flow: false,
    run(nc) {
      const ms = Number(nc.params.ms) || 0;
      nc.engine.defer(ms, () => nc.next('exec'));
    }
  };

  NODE_DEFS['ctrl:sequence'] = {
    id: 'ctrl:sequence', title: 'Sequence', category: 'Control', kind: 'control', color: '#ffb454',
    inputs: [{ name: 'exec', kind: 'exec' }],
    outputs: [{ name: '0', kind: 'exec', label: '1' }, { name: '1', kind: 'exec', label: '2' }, { name: '2', kind: 'exec', label: '3' }],
    params: [],
    flow: false,
    run(nc) { nc.next('0'); nc.next('1'); nc.next('2'); }
  };

  // ---- Data nodes ----
  function dataNode(id, title, outName, label, fn) {
    NODE_DEFS['data:' + id] = {
      id: 'data:' + id, title, category: 'Data', kind: 'data', color: '#4fb0ff',
      inputs: [], outputs: [{ name: outName, kind: 'data', label }],
      params: [], run: fn
    };
  }
  dataNode('score', 'Get Score', 'value', 'Score', (nc) => ({ value: nc.engine.score || 0 }));
  dataNode('self', 'Get Self', 'obj', 'Self', (nc) => ({ obj: nc.self }));
  dataNode('other', 'Get Other', 'obj', 'Other', (nc) => ({ obj: nc.other || null }));
  dataNode('random', 'Random', 'value', 'Value', (nc) => ({ value: Math.random() * (Number(nc.params.max) || 1) }));
  NODE_DEFS['data:random'].params = [{ key: 'max', label: 'Max', type: 'number', default: 1 }];
  dataNode('const', 'Number', 'value', 'Value', (nc) => ({ value: Number(nc.params.value) || 0 }));
  NODE_DEFS['data:const'].params = [{ key: 'value', label: 'Value', type: 'number', default: 0 }];

  GE.NODE_DEFS = NODE_DEFS;

  // ---------- Executor ----------
  function findEdges(graph, fromNode, fromPin) {
    return graph.edges.filter((e) => e.from.node === fromNode && e.from.pin === fromPin);
  }

  // Does this event node's params accept the firing context?
  function eventMatches(node, trigger, ctx) {
    const p = node.params || {};
    if (trigger === 'onKeyDown' || trigger === 'onKeyUp') {
      return !ctx || !p.key || p.key === ctx.key;
    }
    if (trigger === 'onCollision') {
      const tag = (p.withTag || '').trim();
      if (tag && ctx && ctx.other && ctx.other.hasTag) return ctx.other.hasTag(tag);
      return !tag;
    }
    return true;
  }

  GE.runGraph = function (engine, obj, trigger, ctx) {
    const g = obj.graph;
    if (!g || !g.nodes || !g.nodes.length) return;
    ctx = ctx || {};
    const dataCache = new Map();
    const visited = new Set();
    const events = g.nodes.filter((n) => {
      const d = NODE_DEFS[n.type];
      return d && d.kind === 'event' && d.trigger === trigger && eventMatches(n, trigger, ctx);
    });
    for (const ev of events) execNode(ev, engine, obj, ctx, dataCache, visited, g);
  };

  // Run a single event node (used by the engine for key/timer/collision
  // triggers where the engine already located + filtered the node).
  GE.runGraphNode = function (engine, obj, node, ctx) {
    const g = obj.graph;
    if (!g || !node) return;
    execNode(node, engine, obj, ctx || {}, new Map(), new Set(), g);
  };

  // Graph event nodes for a given trigger (engine iterates these for
  // key/timer handling where per-node state is needed).
  GE.graphEventNodes = function (obj, trigger) {
    const g = obj.graph;
    if (!g || !g.nodes) return [];
    return g.nodes.filter((n) => {
      const d = NODE_DEFS[n.type];
      return d && d.kind === 'event' && d.trigger === trigger;
    });
  };

  function evalData(srcNode, engine, obj, ctx, dataCache, graph) {
    if (dataCache.has(srcNode.id)) return dataCache.get(srcNode.id);
    const d = NODE_DEFS[srcNode.type];
    if (!d || d.kind !== 'data') return {};
    const nc = makeCtx(srcNode, engine, obj, ctx, dataCache, graph, new Set());
    const out = d.run(nc) || {};
    dataCache.set(srcNode.id, out);
    return out;
  }

  function getInput(node, pin, engine, obj, ctx, dataCache, graph) {
    const edges = graph.edges.filter((e) => e.to.node === node.id && e.to.pin === pin);
    if (!edges.length) return undefined;
    const e = edges[0];
    const src = graph.nodes.find((n) => n.id === e.from.node);
    if (!src) return undefined;
    const out = evalData(src, engine, obj, ctx, dataCache, graph);
    return out[e.from.pin];
  }

  function makeCtx(node, engine, obj, ctx, dataCache, graph, visited) {
    const def = NODE_DEFS[node.type] || {};
    return {
      self: obj,
      other: ctx.other,
      ctx,
      engine,
      params: node.params || {},
      typeDef: def,
      getInput: (pin) => getInput(node, pin, engine, obj, ctx, dataCache, graph),
      next(name) {
        name = name || 'exec';
        for (const e of findEdges(graph, node.id, name)) {
          const t = graph.nodes.find((n) => n.id === e.to.node);
          if (t) execNode(t, engine, obj, ctx, dataCache, visited, graph);
        }
      }
    };
  }

  function execNode(node, engine, obj, ctx, dataCache, visited, graph) {
    if (!node || visited.has(node.id)) return;
    visited.add(node.id);
    const def = NODE_DEFS[node.type];
    if (!def) return;
    if (def.kind === 'data') return; // data nodes are evaluated on demand
    const nc = makeCtx(node, engine, obj, ctx, dataCache, graph, visited);
    if (def.run) def.run(nc);
    if (def.flow !== false) nc.next('exec');
  }
})(typeof window !== 'undefined' ? window : globalThis);
