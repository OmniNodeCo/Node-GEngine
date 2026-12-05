/* ===== editor/inspector.js =====
 * The right-hand inspector. Renders the Properties tab (transform, appearance,
 * text, tags, physics) and the Events tab (visual no-code behaviors: triggers
 * + ordered action lists). Reads GE.TRIGGER_DEFS / GE.ACTION_DEFS so the UI
 * always matches the runtime executor.
 */
(function (global) {
  const App = (global.App = global.App || {});
  const GE = global.GE;

  function h(tag, attrs, children) {
    const e = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        if (k === 'class') e.className = attrs[k];
        else if (k === 'text') e.textContent = attrs[k];
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
        else if (k === 'value') e.value = attrs[k];
        else if (attrs[k] == null || attrs[k] === false) { /* skip */ }
        else e.setAttribute(k, attrs[k]);
      }
    }
    if (children) {
      for (const c of [].concat(children)) {
        if (c == null) continue;
        e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      }
    }
    return e;
  }

  // ---------- Properties ----------
  function field(label, input) {
    const f = h('div', { class: 'field' }, [h('label', { text: label }), input]);
    return f;
  }

  function numInput(value, onInput, id) {
    return h('input', {
      type: 'number', value: value, id: id || undefined, step: 'any',
      oninput: (e) => onInput(Number(e.target.value) || 0)
    });
  }

  function renderProps() {
    const host = document.getElementById('props');
    host.innerHTML = '';
    const o = App.getObject(App.selectedId);
    if (!o) {
      host.appendChild(h('div', { class: 'empty-note', text: 'Select an object on the canvas or in the hierarchy to edit its properties.' }));
      return;
    }

    // Identity
    host.appendChild(field('Name', h('input', {
      type: 'text', id: 'prop-name', value: o.name,
      oninput: (e) => { o.name = e.target.value; App.markDirty(); App.refreshHierarchy(); }
    })));
    host.appendChild(h('div', { class: 'field' }, [
      h('label', { text: 'Type' }),
      h('div', { text: o.type, style: 'color:var(--muted);padding:4px 0' })
    ]));

    // Transform
    host.appendChild(h('div', { class: 'section-title', text: 'Transform' }));
    const tf = h('div', { class: 'field-row' }, [
      field('X', numInput(o.x, (v) => { o.x = v; commit(); }, 'prop-x')),
      field('Y', numInput(o.y, (v) => { o.y = v; commit(); }, 'prop-y'))
    ]);
    const tf2 = h('div', { class: 'field-row' }, [
      field('Width', numInput(o.width, (v) => { o.width = Math.max(1, v); commit(); }, 'prop-w')),
      field('Height', numInput(o.height, (v) => { o.height = Math.max(1, v); commit(); }, 'prop-h'))
    ]);
    const tf3 = h('div', { class: 'field-row' }, [
      field('Rotation°', numInput(o.rotation, (v) => { o.rotation = v; commit(); }, 'prop-rot')),
      field('Scale X', numInput(o.scaleX, (v) => { o.scaleX = v; commit(); }))
    ]);
    const tf4 = h('div', { class: 'field-row' }, [
      field('Scale Y', numInput(o.scaleY, (v) => { o.scaleY = v; commit(); }))
    ]);
    host.append(tf, tf2, tf3, tf4);

    // Appearance
    host.appendChild(h('div', { class: 'section-title', text: 'Appearance' }));
    host.appendChild(field('Color', h('input', {
      type: 'color', id: 'prop-color', value: toHex(o.color), oninput: (e) => { o.color = e.target.value; commit(); }
    })));
    host.appendChild(field('Opacity', numInput(o.opacity, (v) => { o.opacity = GE.utils.clamp(v, 0, 1); commit(); })));
    host.appendChild(field('Image URL', h('input', {
      type: 'text', id: 'prop-image', value: o.image || '', placeholder: 'https://…',
      oninput: (e) => { o.image = e.target.value; commit(); }
    })));

    if (o.type === 'text' || o.type === 'button' || o.type === 'sprite') {
      host.appendChild(h('div', { class: 'section-title', text: 'Text' }));
      host.appendChild(field('Text', h('textarea', {
        id: 'prop-text', oninput: (e) => { o.text = e.target.value; commit(); }
      }, [o.text || ''])));
      host.appendChild(h('div', { class: 'field-row' }, [
        field('Font size', numInput(o.fontSize, (v) => { o.fontSize = v; commit(); })),
        field('Font family', h('input', { type: 'text', value: o.fontFamily, oninput: (e) => { o.fontFamily = e.target.value; commit(); } }))
      ]));
    }

    // Tags
    host.appendChild(h('div', { class: 'section-title', text: 'Tags' }));
    host.appendChild(field('Tags (comma separated)', h('input', {
      type: 'text', value: (o.tags || []).join(', '), placeholder: 'player, enemy',
      oninput: (e) => {
        o.tags = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
        commit();
      }
    })));

    // Physics
    host.appendChild(h('div', { class: 'section-title', text: 'Physics' }));
    const ph = o.physics;
    host.appendChild(field('Enabled', h('input', {
      type: 'checkbox', checked: ph.enabled ? 'checked' : null,
      onchange: (e) => { ph.enabled = e.target.checked; commit(); }
    })));
    host.appendChild(field('Body', h('select', {
      onchange: (e) => { ph.body = e.target.value; commit(); }
    }, [
      h('option', { value: 'dynamic', selected: ph.body === 'dynamic' ? 'selected' : null, text: 'Dynamic (moves)' }),
      h('option', { value: 'static', selected: ph.body === 'static' ? 'selected' : null, text: 'Static (fixed)' })
    ])));
    host.appendChild(h('div', { class: 'field-row' }, [
      field('Gravity scale', numInput(ph.gravityScale, (v) => { ph.gravityScale = v; commit(); })),
      field('Bounciness', numInput(ph.bounciness, (v) => { ph.bounciness = GE.utils.clamp(v, 0, 1); commit(); }))
    ]));
    host.appendChild(h('div', { class: 'field-row' }, [
      field('Friction', numInput(ph.friction, (v) => { ph.friction = v; commit(); })),
      field('Shape', h('select', {
        onchange: (e) => { ph.shape = e.target.value; commit(); }
      }, [
        h('option', { value: 'rect', selected: ph.shape === 'rect' ? 'selected' : null, text: 'Rectangle' }),
        h('option', { value: 'circle', selected: ph.shape === 'circle' ? 'selected' : null, text: 'Circle' })
      ]))
    ]));
    host.appendChild(field('Use collider', h('input', {
      type: 'checkbox', checked: ph.collider ? 'checked' : null,
      onchange: (e) => { ph.collider = e.target.checked; commit(); }
    })));
    host.appendChild(h('div', { class: 'section-title', text: 'Initial velocity (px/s)' }));
    host.appendChild(h('div', { class: 'field-row' }, [
      field('Vel X', numInput(ph.velocityX, (v) => { ph.velocityX = v; commit(); })),
      field('Vel Y', numInput(ph.velocityY, (v) => { ph.velocityY = v; commit(); }))
    ]));

    function commit() {
      App.markDirty();
      App.CanvasView && App.CanvasView.render();
    }
  }

  function toHex(c) {
    if (typeof c !== 'string' || !c.startsWith('#')) return '#4f9dff';
    if (c.length === 9) return c.slice(0, 7); // strip alpha
    return c;
  }

  // Lightweight live update during canvas dragging
  App.updateLiveValues = function () {
    const o = App.getObject(App.selectedId);
    if (!o) return;
    const set = (id, v) => { const e = document.getElementById(id); if (e && document.activeElement !== e) e.value = v; };
    set('prop-x', Math.round(o.x));
    set('prop-y', Math.round(o.y));
    set('prop-w', Math.round(o.width));
    set('prop-h', Math.round(o.height));
    set('prop-rot', Math.round(o.rotation));
  };

  // ---------- Events (behaviors) ----------
  function renderEvents() {
    const host = document.getElementById('behaviors');
    host.innerHTML = '';
    const o = App.getObject(App.selectedId);
    if (!o) {
      host.appendChild(h('div', { class: 'empty-note', text: 'Select an object, then add triggers and actions to give it behavior — no code required.' }));
      return;
    }

    if (!o.behaviors.length) {
      host.appendChild(h('div', { class: 'empty-note', text: 'No events yet. Add a trigger below to start scripting this object visually.' }));
    }

    o.behaviors.forEach((b, bi) => host.appendChild(renderBehavior(o, b, bi)));

    host.appendChild(h('div', { class: 'add-row' }, [
      h('button', { class: 'btn sm', text: '+ Add Event', onclick: () => {
        o.behaviors.push({ id: App.uid('bhv'), trigger: 'onUpdate', enabled: true, params: {}, actions: [] });
        App.markDirty(); renderEvents();
      } })
    ]));
  }

  function renderBehavior(o, b, bi) {
    const card = h('div', { class: 'behavior' });

    const trigSelect = h('select', {
      onchange: (e) => { b.trigger = e.target.value; normalizeParams(b, GE.TRIGGER_DEFS); App.markDirty(); renderEvents(); }
    }, GE.TRIGGER_DEFS.map((t) =>
      h('option', { value: t.id, selected: t.id === b.trigger ? 'selected' : null, text: t.label })
    ));

    card.appendChild(h('div', { class: 'behavior-head' }, [
      trigSelect,
      h('button', { class: 'icon-btn danger', title: 'Delete event', text: '🗑', onclick: () => {
        o.behaviors.splice(bi, 1); App.markDirty(); renderEvents();
      } })
    ]));

    // trigger params
    const tdef = GE.TRIGGER_DEFS.find((t) => t.id === b.trigger);
    if (tdef && tdef.params.length) {
      const pp = h('div', { class: 'behavior-actions' });
      for (const pr of tdef.params) {
        pp.appendChild(paramField(pr, b.params, () => { App.markDirty(); }));
      }
      card.appendChild(pp);
    }

    // actions
    const list = h('div', { class: 'behavior-actions' });
    b.actions.forEach((a, ai) => list.appendChild(renderAction(o, b, a, ai)));
    card.appendChild(list);

    card.appendChild(h('div', { class: 'add-row' }, [
      actionPicker((type) => {
        const adef = GE.ACTION_DEFS.find((x) => x.id === type);
        const params = {};
        (adef.params || []).forEach((p) => (params[p.key] = p.default));
        b.actions.push({ type, params }); App.markDirty(); renderEvents();
      })
    ]));

    return card;
  }

  function renderAction(o, b, a, ai) {
    const adef = GE.ACTION_DEFS.find((x) => x.id === a.type) || { id: a.type, label: a.type, params: [] };
    const row = h('div', { class: 'action' });
    row.appendChild(h('select', {
      onchange: (e) => {
        a.type = e.target.value;
        const nd = GE.ACTION_DEFS.find((x) => x.id === a.type);
        a.params = {}; (nd.params || []).forEach((p) => (a.params[p.key] = p.default));
        App.markDirty(); renderEvents();
      }
    }, GE.ACTION_DEFS.map((x) =>
      h('option', { value: x.id, selected: x.id === a.type ? 'selected' : null, text: x.label })
    )));

    const params = h('div', { class: 'ap' });
    for (const pr of adef.params || []) {
      params.appendChild(paramField(pr, a.params, () => { App.markDirty(); }));
    }
    row.appendChild(params);

    row.appendChild(h('button', { class: 'icon-btn danger', title: 'Remove', text: '✕', onclick: () => {
      b.actions.splice(ai, 1); App.markDirty(); renderEvents();
    } }));
    return row;
  }

  function paramField(pr, store, onChange) {
    if (!(pr.key in store)) store[pr.key] = pr.default;
    const wrap = h('div', { class: 'field', style: 'margin:0 0 6px' });
    wrap.appendChild(h('label', { text: pr.label, style: 'font-size:10px' }));
    let input;
    if (pr.type === 'color') {
      input = h('input', { type: 'color', value: toHex(store[pr.key]), oninput: (e) => { store[pr.key] = e.target.value; onChange(); } });
    } else if (pr.type === 'key') {
      input = h('input', { type: 'text', value: store[pr.key], placeholder: 'e.g. ArrowUp or a',
        oninput: (e) => { store[pr.key] = e.target.value; onChange(); } });
    } else if (pr.type === 'number') {
      input = h('input', { type: 'number', value: store[pr.key], step: 'any', oninput: (e) => { store[pr.key] = Number(e.target.value) || 0; onChange(); } });
    } else {
      input = h('input', { type: 'text', value: store[pr.key], oninput: (e) => { store[pr.key] = e.target.value; onChange(); } });
    }
    wrap.appendChild(input);
    return wrap;
  }

  function actionPicker(onPick) {
    const sel = h('select', {}, [h('option', { value: '', text: 'Add action…' })].concat(
      GE.ACTION_DEFS.map((x) => h('option', { value: x.id, text: x.label }))
    ));
    sel.addEventListener('change', () => {
      if (sel.value) { onPick(sel.value); }
    });
    return sel;
  }

  function normalizeParams(b, defs) {
    const def = defs.find((t) => t.id === b.trigger);
    const params = {};
    (def.params || []).forEach((p) => (params[p.key] = (b.params && p.key in b.params) ? b.params[p.key] : p.default));
    b.params = params;
  }

  App.Inspector = {
    renderProps,
    renderEvents
  };

  App.refreshInspector = function () {
    renderProps();
    renderEvents();
    if (App.Blueprint && App.Blueprint.renderPanel) App.Blueprint.renderPanel();
    if (App.Timeline && App.Timeline.onSelectionChanged) App.Timeline.onSelectionChanged();
  };
})(typeof window !== 'undefined' ? window : globalThis);
