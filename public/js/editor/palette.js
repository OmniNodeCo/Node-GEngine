/* ===== editor/palette.js =====
 * Builds the draggable component palette. Items can be dragged onto the
 * canvas (HTML5 DnD) or double-clicked to drop at the stage center.
 */
(function (global) {
  const App = (global.App = global.App || {});

  const GROUPS = [
    {
      title: 'Shapes',
      items: [
        { type: 'rectangle', icon: '▭', label: 'Rectangle' },
        { type: 'circle', icon: '●', label: 'Circle' },
        { type: 'text', icon: 'T', label: 'Text' },
        { type: 'sprite', icon: '🖼', label: 'Image' }
      ]
    },
    {
      title: 'Game Objects',
      items: [
        { type: 'player', icon: '🧍', label: 'Player' },
        { type: 'platform', icon: '▬', label: 'Platform' },
        { type: 'enemy', icon: '👾', label: 'Enemy' },
        { type: 'coin', icon: '🪙', label: 'Coin' },
        { type: 'button', icon: '🔘', label: 'Button' },
        { type: 'background', icon: '🌄', label: 'Background' }
      ]
    }
  ];

  App.Palette = {
    mount(el) {
      el.innerHTML = '';
      for (const g of GROUPS) {
        const gh = document.createElement('div');
        gh.className = 'palette-group';
        gh.textContent = g.title;
        el.appendChild(gh);
        for (const it of g.items) {
          const item = document.createElement('div');
          item.className = 'palette-item';
          item.draggable = true;
          item.title = 'Drag onto the canvas, or double-click to add';
          item.innerHTML = `<span class="ico">${it.icon}</span>${it.label}`;
          item.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('text/gengine-type', it.type);
            e.dataTransfer.effectAllowed = 'copy';
          });
          item.addEventListener('dblclick', () => {
            const o = App.addObject(it.type);
            App.select(o.id);
          });
          el.appendChild(item);
        }
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
