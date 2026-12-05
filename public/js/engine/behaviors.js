/* ===== engine/behaviors.js =====
 * The no-code logic system. Defines a single source of truth for:
 *   - TRIGGER_DEFS: events that can start a behavior (onClick, onCollision, ...)
 *   - ACTION_DEFS:  things a behavior can do (moveBy, destroy, spawn, ...)
 * Both the visual editor (forms) and the runtime (executor) consume these.
 */
(function (global) {
  const GE = (global.GE = global.GE || {});

  const TRIGGER_DEFS = [
    { id: 'onStart', label: 'On Start', category: 'Lifecycle', params: [] },
    { id: 'onUpdate', label: 'On Update (every frame)', category: 'Lifecycle', params: [] },
    { id: 'onClick', label: 'On Click', category: 'Pointer', params: [] },
    { id: 'onPointerDown', label: 'On Pointer Down', category: 'Pointer', params: [] },
    { id: 'onPointerUp', label: 'On Pointer Up', category: 'Pointer', params: [] },
    { id: 'onKeyDown', label: 'On Key Down', category: 'Input', params: [
      { key: 'key', label: 'Key', type: 'key', default: 'ArrowUp' }
    ] },
    { id: 'onKeyUp', label: 'On Key Up', category: 'Input', params: [
      { key: 'key', label: 'Key', type: 'key', default: 'ArrowUp' }
    ] },
    { id: 'onCollision', label: 'On Collision', category: 'Physics', params: [
      { key: 'withTag', label: 'With tag (blank = any)', type: 'text', default: '' }
    ] },
    { id: 'onTimer', label: 'On Timer (repeating)', category: 'Time', params: [
      { key: 'ms', label: 'Interval (ms)', type: 'number', default: 1000 }
    ] }
  ];

  const ACTION_DEFS = [
    { id: 'moveBy', label: 'Move By', category: 'Transform', params: [
      { key: 'dx', label: 'Δ X', type: 'number', default: 0 },
      { key: 'dy', label: 'Δ Y', type: 'number', default: 0 }
    ] },
    { id: 'moveTo', label: 'Move To', category: 'Transform', params: [
      { key: 'x', label: 'X', type: 'number', default: 0 },
      { key: 'y', label: 'Y', type: 'number', default: 0 }
    ] },
    { id: 'rotateBy', label: 'Rotate By', category: 'Transform', params: [
      { key: 'deg', label: 'Degrees', type: 'number', default: 15 }
    ] },
    { id: 'scaleBy', label: 'Scale By', category: 'Transform', params: [
      { key: 'sx', label: 'Scale X', type: 'number', default: 1 },
      { key: 'sy', label: 'Scale Y', type: 'number', default: 1 }
    ] },
    { id: 'setVelocity', label: 'Set Velocity', category: 'Physics', params: [
      { key: 'vx', label: 'Vel X (px/s)', type: 'number', default: 0 },
      { key: 'vy', label: 'Vel Y (px/s)', type: 'number', default: 0 }
    ] },
    { id: 'setVelocityX', label: 'Set Velocity X', category: 'Physics', params: [
      { key: 'vx', label: 'Vel X (px/s)', type: 'number', default: 200 }
    ] },
    { id: 'setVelocityY', label: 'Set Velocity Y', category: 'Physics', params: [
      { key: 'vy', label: 'Vel Y (px/s)', type: 'number', default: 0 }
    ] },
    { id: 'jump', label: 'Jump', category: 'Physics', params: [
      { key: 'force', label: 'Force (px/s)', type: 'number', default: 500 }
    ] },
    { id: 'moveTowardPointer', label: 'Move Toward Pointer', category: 'Physics', params: [
      { key: 'speed', label: 'Speed (px/s)', type: 'number', default: 250 }
    ] },
    { id: 'randomizePosition', label: 'Random Position', category: 'Transform', params: [] },
    { id: 'setColor', label: 'Set Color', category: 'Appearance', params: [
      { key: 'color', label: 'Color', type: 'color', default: '#ff5577' }
    ] },
    { id: 'setOpacity', label: 'Set Opacity', category: 'Appearance', params: [
      { key: 'alpha', label: 'Opacity (0–1)', type: 'number', default: 0.5 }
    ] },
    { id: 'setText', label: 'Set Text', category: 'Appearance', params: [
      { key: 'text', label: 'Text', type: 'text', default: 'Hello!' }
    ] },
    { id: 'show', label: 'Show', category: 'Appearance', params: [] },
    { id: 'hide', label: 'Hide', category: 'Appearance', params: [] },
    { id: 'toggleVisible', label: 'Toggle Visible', category: 'Appearance', params: [] },
    { id: 'destroy', label: 'Destroy (remove)', category: 'Object', params: [] },
    { id: 'spawn', label: 'Spawn Clone', category: 'Object', params: [
      { key: 'name', label: 'Clone object named', type: 'text', default: '' },
      { key: 'x', label: 'X', type: 'number', default: 0 },
      { key: 'y', label: 'Y', type: 'number', default: 0 }
    ] },
    { id: 'addScore', label: 'Add Score', category: 'Game', params: [
      { key: 'value', label: 'Value', type: 'number', default: 1 }
    ] },
    { id: 'setScore', label: 'Set Score', category: 'Game', params: [
      { key: 'value', label: 'Value', type: 'number', default: 0 }
    ] },
    { id: 'playSound', label: 'Play Sound', category: 'Game', params: [
      { key: 'freq', label: 'Frequency (Hz)', type: 'number', default: 440 },
      { key: 'duration', label: 'Duration (ms)', type: 'number', default: 120 }
    ] },
    { id: 'playAnimation', label: 'Play Animation', category: 'Animation', params: [
      { key: 'clip', label: 'Clip name (blank = first)', type: 'text', default: '' },
      { key: 'speed', label: 'Speed (×)', type: 'number', default: 1 }
    ] },
    { id: 'stopAnimation', label: 'Stop Animation', category: 'Animation', params: [] }
  ];

  // ---------- Executor ----------
  // Run all actions of a behavior on `obj`.
  function runBehavior(obj, behavior, engine, ctx) {
    if (!behavior.enabled) return;
    for (const action of behavior.actions) {
      executeAction(obj, action, engine, ctx);
    }
  }

  function executeAction(obj, action, engine, ctx) {
    const p = action.params || {};
    switch (action.type) {
      case 'moveBy':
        obj.x += Number(p.dx) || 0;
        obj.y += Number(p.dy) || 0;
        break;
      case 'moveTo':
        obj.x = Number(p.x) || 0;
        obj.y = Number(p.y) || 0;
        break;
      case 'rotateBy':
        obj.rotation += Number(p.deg) || 0;
        break;
      case 'scaleBy':
        obj.scaleX *= Number(p.sx) || 1;
        obj.scaleY *= Number(p.sy) || 1;
        break;
      case 'setVelocity':
        obj.vx = Number(p.vx) || 0;
        obj.vy = Number(p.vy) || 0;
        break;
      case 'setVelocityX':
        obj.vx = Number(p.vx) || 0;
        break;
      case 'setVelocityY':
        obj.vy = Number(p.vy) || 0;
        break;
      case 'jump':
        if (obj.physics.body === 'dynamic' || !obj.physics.enabled) {
          obj.vy = -(Number(p.force) || 500);
        }
        break;
      case 'moveTowardPointer':
        if (engine.input) {
          const c = obj.center;
          const dx = engine.input.pointer.x - c.x;
          const dy = engine.input.pointer.y - c.y;
          const d = Math.hypot(dx, dy) || 1;
          const s = Number(p.speed) || 250;
          obj.vx = (dx / d) * s;
          obj.vy = (dy / d) * s;
        }
        break;
      case 'randomizePosition':
        if (engine.project) {
          obj.x = GE.utils.rand(0, Math.max(0, (engine.project.width || 800) - obj.width));
          obj.y = GE.utils.rand(0, Math.max(0, (engine.project.height || 600) - obj.height));
        }
        break;
      case 'setColor':
        if (p.color) obj.color = p.color;
        break;
      case 'setOpacity':
        obj.opacity = GE.utils.clamp(Number(p.alpha), 0, 1);
        break;
      case 'setText':
        obj.text = String(p.text == null ? '' : p.text);
        break;
      case 'show':
        obj.visible = true;
        break;
      case 'hide':
        obj.visible = false;
        break;
      case 'toggleVisible':
        obj.visible = !obj.visible;
        break;
      case 'destroy':
        engine.destroy(obj);
        break;
      case 'spawn': {
        const name = (p.name || '').trim();
        let def = null;
        if (name) {
          const src = engine.findByName(name);
          if (src) def = GE.utils.deepClone(src);
        }
        if (!def) {
          def = { type: 'rectangle', width: 40, height: 40, color: '#ffcc00', name: 'Spawned' };
        }
        def.id = GE.utils.uid('obj');
        def.x = Number(p.x) || obj.x;
        def.y = Number(p.y) || obj.y;
        def.behaviors = def.behaviors || [];
        engine.spawn(def);
        break;
      }
      case 'addScore':
        engine.setScore((engine.score || 0) + (Number(p.value) || 0));
        break;
      case 'setScore':
        engine.setScore(Number(p.value) || 0);
        break;
      case 'playSound':
        engine.beep(Number(p.freq) || 440, Number(p.duration) || 120);
        break;
      case 'playAnimation':
        if (engine.playAnimation) engine.playAnimation(obj, (p.clip || '').trim(), { speed: Number(p.speed) || 1 });
        break;
      case 'stopAnimation':
        if (engine.stopAnimation) engine.stopAnimation(obj);
        break;
      default:
        break;
    }
  }

  GE.TRIGGER_DEFS = TRIGGER_DEFS;
  GE.ACTION_DEFS = ACTION_DEFS;
  GE.runBehavior = runBehavior;
  GE.executeAction = executeAction;
  GE.behaviors = { runBehavior, executeAction };
})(typeof window !== 'undefined' ? window : globalThis);
