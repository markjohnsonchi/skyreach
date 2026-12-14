// Mouse, trackpad and keyboard handling: camera control and the build tools.
import { landStep, ROOMS, UNIT_W, FLOOR_H, LAND, TIERS, groupOf, EXTEND_COST } from './config.js';
import { checkPlacement, place, entityAt, findShaftExtension, landCost, checkShrink, shrinkShaft } from './world.js';

export function attachInput(app) {
  const r = app.renderer;
  const canvas = r.canvas;
  let drag = null;
  let spaceDown = false;
  let lastCell = null;
  const keys = new Set();

  const plan = (tool, start, cur) => {
    const def = ROOMS[tool];
    const g = app.game;
    if (def.drag === 'h') {
      const x0 = Math.max(0, Math.min(start.ux, cur.ux)), x1 = Math.min(g.lotWidth - 1, Math.max(start.ux, cur.ux));
      let w = Math.max(1, x1 - x0 + 1);
      if (def.step) w = Math.max(def.step, Math.round(w / def.step) * def.step);
      return [{ floor: start.floor, x: x0, w, top: start.floor + (def.floors || 1) - 1 }];
    }
    if (def.drag === 'v') {
      const x = start.ux - Math.floor(def.w / 2);
      // Building right above or below a shaft of the same type extends it (10% per floor).
      const lo = Math.min(start.floor, cur.floor), hi = Math.max(start.floor, cur.floor);
      const ext = findShaftExtension(g, tool, lo, hi, x, def.w);
      if (ext) return [{ floor: lo, x: ext.x, w: def.w, top: hi }];
      const top = cur.floor === start.floor ? start.floor + 1 : cur.floor;
      return [{ floor: start.floor, x, w: def.w, top }];
    }
    // Ramps snap onto the ramp directly above them.
    if (tool === 'ramp') {
      const above = [...g.entities.values()].find((e) => e.type === 'ramp' && e.floor === start.floor + 1 && start.ux >= e.x - 2 && start.ux < e.x + e.w + 2);
      if (above) return [{ floor: start.floor, x: above.x, w: def.w, top: start.floor }];
    }
    const anchor = start.ux - Math.floor(def.w / 2);
    const dx = cur.fx - start.fx;
    const n = 1 + Math.floor(Math.abs(dx) / def.w + 0.25);
    const sign = dx < 0 ? -1 : 1;
    return Array.from({ length: Math.min(n, 30) }, (_, i) => ({ floor: start.floor, x: anchor + sign * i * def.w, w: def.w, top: start.floor + (def.floors || 1) - 1 }));
  };

  const evaluate = (tool, items) => {
    let cost = 0, reason = '', ok = true;
    for (const p of items) {
      const c = checkPlacement(app.game, tool, p.floor, p.x, p.w, p.top);
      cost += c.cost;
      if (!c.ok && c.reason !== 'Not enough money') { ok = false; reason = reason || c.reason; }
    }
    if (ok && cost > app.game.money) { ok = false; reason = 'Not enough money'; }
    return { ok, reason, cost };
  };

  const updateGhost = (cell) => {
    const tool = app.ui.tool;
    if (!ROOMS[tool] || !cell) { r.ghost = null; return; }
    const items = plan(tool, drag?.mode === 'build' ? drag.start : cell, cell);
    const ev = evaluate(tool, items);
    const xs = items.map((p) => p.x), xe = items.map((p) => p.x + p.w);
    r.ghost = { x: Math.min(...xs), w: Math.max(...xe) - Math.min(...xs), floor: items[0].floor, top: items[0].top, ...ev };
    if (items.length > 1 && ev.ok) r.ghost.cost = ev.cost;
  };

  // Dragging an arrow back into its shaft shortens it: the floors the shaft keeps, or null when extending.
  const shrinkSpan = (s, end, cell) => (end === 'top'
    ? (cell.floor < s.top ? { lo: s.floor, hi: cell.floor } : null)
    : (cell.floor > s.floor ? { lo: cell.floor, hi: s.top } : null));

  // Arrow-handle extension: the span of new floors between the grabbed end and the pointer.
  const extendSpan = (s, end, cell) => (end === 'top'
    ? { lo: s.top + 1, hi: Math.max(s.top + 1, cell.floor) }
    : { lo: Math.min(s.floor - 1, cell.floor), hi: s.floor - 1 });

  const extendGhost = (s, end, cell) => {
    const sh = shrinkSpan(s, end, cell);
    if (sh) {
      const c = checkShrink(app.game, s, sh.lo, sh.hi), n = s.top - s.floor - (sh.hi - sh.lo);
      // Highlight the floors that will be removed.
      const rlo = end === 'top' ? sh.hi + 1 : s.floor, rhi = end === 'top' ? s.top : sh.lo - 1;
      r.ghost = { x: s.x, w: s.w, floor: rlo, top: Math.max(rlo, rhi), ok: c.ok, remove: c.ok, reason: c.reason,
        label: c.ok ? `−${n} floor${n > 1 ? 's' : ''} · now ${sh.lo}–${sh.hi}` : null };
      return;
    }
    const { lo, hi } = extendSpan(s, end, cell);
    const c = checkPlacement(app.game, s.type, lo, s.x, s.w, hi);
    r.ghost = { x: s.x, w: s.w, floor: lo, top: hi, ok: c.ok, reason: c.reason,
      cost: c.cost, label: c.ok ? `+${hi - lo + 1} floor${hi > lo ? 's' : ''} · $${c.cost.toLocaleString('en-US')}` : null };
  };

  const commit = (tool, start, cur) => {
    const items = plan(tool, start, cur);
    let built = 0, reason = '';
    for (const p of items) {
      const c = checkPlacement(app.game, tool, p.floor, p.x, p.w, p.top);
      if (c.ok) { place(app.game, tool, p.floor, p.x, p.w, p.top); built++; } else reason = reason || c.reason;
    }
    if (!built && reason) app.ui.toast({ msg: reason, tone: 'warn' });
    else if (built && reason === 'Not enough money') app.music?.playDenied();   // ran out partway through a drag
    if (built) app.music?.playBuild();
  };

  // The 12-unit strips just outside the lot can be bought: hovering highlights them.
  const landSide = (cell) => {
    const g = app.game, t = TIERS[g.tier];
    if (!g || app.ui.tool === 'demolish' || cell.floor < t.minFloor || cell.floor > t.maxFloor) return null;
    const st = landStep(g);
    if (!st) return null;
    if (cell.ux < 0 && cell.ux >= -st) return 'left';
    if (cell.ux >= g.lotWidth && cell.ux < g.lotWidth + st) return 'right';
    return null;
  };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    if (!app.game) return;
    canvas.setPointerCapture(e.pointerId);
    const cell = r.cellAt(e.offsetX, e.offsetY);
    const tool = app.ui.tool;
    const base = { sx: e.offsetX, sy: e.offsetY, camX: r.cam.x, camY: r.cam.y, moved: false };
    if (e.button === 1 || spaceDown) { drag = { ...base, mode: 'pan' }; return; }
    if (e.button === 2) { app.ui.closeContextMenu(); drag = { ...base, mode: 'pan-or-cancel' }; return; }
    app.ui.closeContextMenu();
    if (e.button !== 0) return;
    const land = landSide(cell);
    if (land) { drag = { ...base, mode: 'land', side: land }; return; }
    const h = tool !== 'demolish' && r.handleAt(e.offsetX, e.offsetY);
    if (h) { drag = { ...base, mode: 'extend', shaft: h.shaft, end: h.end }; extendGhost(h.shaft, h.end, cell); return; }
    if (tool === 'pointer') { drag = { ...base, mode: 'pan' }; return; }   // the plain pointer only moves the map
    if (tool === 'inspect') { drag = { ...base, mode: 'pan-or-select', cell }; return; }
    if (tool === 'demolish') {
      const ent = entityAt(app.game, cell.floor, cell.ux);
      if (ent) app.ui.tryDemolish(ent, cell.ux);
      return;
    }
    if (ROOMS[tool]) { drag = { ...base, mode: 'build', start: cell }; updateGhost(cell); }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!app.game) return;
    const cell = r.cellAt(e.offsetX, e.offsetY);
    lastCell = cell;
    if (drag) {
      const dx = e.offsetX - drag.sx, dy = e.offsetY - drag.sy;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      if (drag.mode !== 'build' && drag.mode !== 'extend' && drag.moved) {
        r.cam.x = drag.camX - dx / r.cam.zoom;
        r.cam.y = drag.camY - dy / r.cam.zoom;
        canvas.classList.add('panning');
      }
      if (drag.mode === 'build') updateGhost(cell);
      if (drag.mode === 'extend') extendGhost(drag.shaft, drag.end, cell);
      app.ui.tooltip(null);
      return;
    }
    const land = landSide(cell);
    r.landHover = land;
    if (land) {
      r.ghost = null; r.hoverHandle = null;
      canvas.classList.add('extend-land');
      const c = app.ui.landQuote();
      app.ui.tooltipText(`<b>Buy land: ${landStep(app.game)} units on the ${land}</b><br>$${landCost(app.game).toLocaleString('en-US')} · click to expand the lot${c.ok ? '' : `<br><span style="color:var(--bad)">${c.reason}</span>`}`, e.offsetX, e.offsetY);
      return;
    }
    canvas.classList.remove('extend-land');
    const h = app.ui.tool !== 'demolish' && r.handleAt(e.offsetX, e.offsetY);
    r.hoverHandle = h || null;
    canvas.classList.toggle('extend', !!h);
    if (h) {
      r.ghost = null;
      const d = ROOMS[h.shaft.type];
      app.ui.tooltipText(`<b>Extend or shorten ${d.name}</b><br>Drag ${h.end === 'top' ? 'up' : 'down'} (or click for one floor)<br>Drag ${h.end === 'top' ? 'down' : 'up'} into the shaft to shorten it<br>$${EXTEND_COST.toLocaleString('en-US')} per floor · max ${d.maxSpan} floors`, e.offsetX, e.offsetY);
      return;
    }
    updateGhost(cell);
    if (app.ui.tool === 'inspect' || app.ui.tool === 'demolish') {
      const ent = entityAt(app.game, cell.floor, cell.ux);
      app.ui.tooltip(ent, e.offsetX, e.offsetY);
    } else app.ui.tooltip(null);
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!drag || !app.game) return;
    const cell = r.cellAt(e.offsetX, e.offsetY);
    canvas.classList.remove('panning');
    if (drag.mode === 'pan-or-select' && !drag.moved) {
      const ent = entityAt(app.game, cell.floor, cell.ux);
      // Clicking the floor number painted on an elevator's doors switches that stop on or off.
      const stop = ent?.cars ? r.shaftFloorAt(ent, e.offsetX, e.offsetY) : null;
      if (stop != null) {
        app.ui.inspect(ent);
        if (app.ui.toggleStop(ent, stop)) app.ui.toast({ msg: `${ROOMS[ent.type].name}: floor ${stop === 0 ? 'L' : stop} ${ent.served[stop] ? 'enabled' : 'disabled'}.`, tone: 'good' });
        drag = null;
        return;
      }
      app.ui.inspect(ent);
      // Inspecting makes a sound: elevators chime, restrooms flush, office phones ring, residences ring the doorbell, and so on.
      const kind = ent && ROOMS[ent.type].kind;
      const sfx = ent?.cars ? 'elevator' : ent && groupOf(ent.type) === 'shop' ? 'register' : { lobby: 'crowd', recycling: 'cans', restroom: 'flush', office: 'phone', parking: 'honk', housekeeping: 'washer', substation: 'hum', pump: 'pump', telecom: 'beeps', residential: 'doorbell' }[kind] || null;
      if (sfx) app.music?.playSfx(sfx);
    }
    if (drag.mode === 'pan-or-cancel' && !drag.moved) {
      // Right-click on an elevator opens its options menu; elsewhere it cancels the build tool.
      const ent = entityAt(app.game, cell.floor, cell.ux);
      if (ent && ent.cars) app.ui.showShaftMenu(ent, e.clientX, e.clientY);
      else app.ui.setTool('pointer');
    }
    if (drag.mode === 'build') commit(app.ui.tool, drag.start, cell);
    if (drag.mode === 'land' && !drag.moved) app.ui.confirmLand(drag.side);
    const shrink = drag.mode === 'extend' && shrinkSpan(drag.shaft, drag.end, cell);
    if (shrink) {
      const s = drag.shaft, c = checkShrink(app.game, s, shrink.lo, shrink.hi);
      if (c.ok && app.game.entities.has(s.id)) {
        shrinkShaft(app.game, s, shrink.lo, shrink.hi);
        app.ui.toast({ msg: `${ROOMS[s.type].name} shortened to floors ${s.floor}–${s.top}.`, tone: 'good' });
        if (app.ui.inspected === s) app.ui.inspect(s);
      } else app.ui.toast({ msg: c.reason, tone: 'warn' });
      r.ghost = null;
    } else if (drag.mode === 'extend') {
      const s = drag.shaft;
      const { lo, hi } = extendSpan(s, drag.end, cell);
      const c = checkPlacement(app.game, s.type, lo, s.x, s.w, hi);
      if (c.ok && app.game.entities.has(s.id)) {
        place(app.game, s.type, lo, s.x, s.w, hi);
        app.music?.playBuild();
        app.ui.toast({ msg: `${ROOMS[s.type].name} extended to floors ${s.floor}–${s.top}.`, tone: 'good' });
        if (app.ui.inspected === s) app.ui.inspect(s);
      } else app.ui.toast({ msg: c.reason, tone: 'warn' });
      r.ghost = null;
    }
    drag = null;
    updateGhost(cell);
  });

  canvas.addEventListener('pointerleave', () => { if (!drag) { r.ghost = null; r.landHover = null; app.ui.tooltip(null); } });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!app.game) return;
    const mouseWheel = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
    if (e.ctrlKey || e.metaKey || mouseWheel) r.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    else { r.cam.x += e.deltaX / r.cam.zoom; r.cam.y += e.deltaY / r.cam.zoom; }
    if (lastCell) updateGhost(r.cellAt(e.offsetX, e.offsetY));
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (!app.game || e.target.closest?.('input,textarea')) return;
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && k === 's') { e.preventDefault(); app.saveGame(); return; }
    if (k === 'escape') {
      if (app.ui.closeContextMenu()) return;
      if (app.modalOpen) app.ui.closeModal();
      else if (app.ui.tool !== 'pointer') app.ui.setTool('pointer');
      else if (app.ui.inspected) app.ui.inspect(null);
      else app.ui.showPauseMenu();
      return;
    }
    if (app.modalOpen) return;
    if (k === ' ') { e.preventDefault(); spaceDown = true; if (!e.repeat) app.togglePause(); return; }
    if ('1234'.includes(k) && k.length === 1) app.setSpeed(+k);
    if (k === 'x') app.ui.setTool('demolish');
    if (k === 'v') app.ui.setTool('pointer');
    if (k === 'i') app.ui.setTool('inspect');
    if (k === 'o') app.ui.cycleOverlay();
    if (k === 'f') app.ui.showFinance();
    if (k === 'm') app.ui.showLog();
    if (k === '=' || k === '+') r.zoomAt(r.w / 2, r.h / 2, 1.2);
    if (k === '-' || k === '_') r.zoomAt(r.w / 2, r.h / 2, 1 / 1.2);
    if (k === 'home') app.renderer.setGame(app.game);
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); if (e.key === ' ') spaceDown = false; });
  window.addEventListener('blur', () => keys.clear());

  // Smooth keyboard panning.
  return (dt) => {
    const s = (600 * dt) / r.cam.zoom;
    if (keys.has('a') || keys.has('arrowleft')) r.cam.x -= s;
    if (keys.has('d') || keys.has('arrowright')) r.cam.x += s;
    if (keys.has('w') || keys.has('arrowup')) r.cam.y -= s;
    if (keys.has('s') || keys.has('arrowdown')) r.cam.y += s;
    // Keep the camera near the lot.
    const g = app.game;
    if (g) {
      r.cam.x = Math.max(-LAND.step * UNIT_W - 200, Math.min((g.lotWidth + LAND.step) * UNIT_W + 200, r.cam.x));
      r.cam.y = Math.max(-110 * FLOOR_H, Math.min(14 * FLOOR_H, r.cam.y));
    }
  };
}
