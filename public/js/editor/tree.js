/* ===== editor/tree.js =====
 * The object hierarchy (left panel). Lists objects front-to-back with quick
 * actions: select, visibility, lock, z-order, duplicate, delete.
 */
(function (global) {
  const App = (global.App = global.App || {});

  function iconBtn(title, label, cls, onClick) {
    const b = document.createElement('button');
    b.className = 'icon-btn ' + (cls || '');
    b.title = title;
    b.textContent = label;
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return b;
  }

  App.refreshHierarchy = function () {
    const host = document.getElementById('tree');
    if (!host) return;
    host.innerHTML = '';

    // Project settings row
    const sp = document.createElement('div');
    sp.className = 'tree-row' + (App.selectedId === '__project__' ? ' selected' : '');
    sp.innerHTML = `<span class="ico">⚙️</span><span class="name">Project Settings</span>`;
    sp.addEventListener('click', () => { App.openProjectSettings && App.openProjectSettings(); });
    host.appendChild(sp);

    const objs = App.project.objects;
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      const row = document.createElement('div');
      row.className = 'tree-row' + (App.selectedId === o.id ? ' selected' : '');
      const ico = ({ text: 'T', enemy: '👾', coin: '🪙', player: '🧍', platform: '▬', button: '🔘', background: '🌄', sprite: '🖼', circle: '●' })[o.type] || '▭';
      row.innerHTML = `<span class="ico">${ico}</span><span class="name">${escapeHtml(o.name)}</span>` +
        (o.tags && o.tags.length ? `<span class="tag">#${o.tags[0]}</span>` : '');

      row.appendChild(iconBtn(o.visible ? 'Hide' : 'Show', o.visible ? '👁' : '🚫', '', () => { o.visible = !o.visible; App.markDirty(); App.refreshHierarchy(); App.CanvasView.render(); }));
      row.appendChild(iconBtn(o.locked ? 'Unlock' : 'Lock', o.locked ? '🔒' : '🔓', '', () => { o.locked = !o.locked; App.markDirty(); App.refreshHierarchy(); App.CanvasView.render(); }));
      row.appendChild(iconBtn('Bring forward', '▲', '', () => App.reorder(o.id, +1)));
      row.appendChild(iconBtn('Send backward', '▼', '', () => App.reorder(o.id, -1)));
      row.appendChild(iconBtn('Duplicate', '⧉', '', () => App.duplicateObject(o.id)));
      row.appendChild(iconBtn('Delete', '🗑', 'danger', () => App.removeObject(o.id)));

      row.addEventListener('click', () => App.select(o.id));
      host.appendChild(row);
    }
  };

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
})(typeof window !== 'undefined' ? window : globalThis);
