// The building grid: occupancy, placement rules, construction and demolition.
import { ROOMS, TIERS, SKY_LOBBY_EVERY, LEASABLE, isShaft, isTransitType, SHAFT_TYPES, isLobbyType } from './config.js';
import { newCar, invalidateRoutes, ejectShaft, defaultServed } from './transit.js';
import { evictRoom, spawnStaff } from './agents.js';

export function row(game, floor) {
  let r = game.grid.get(floor);
  if (!r) { r = new Int32Array(game.lotWidth); game.grid.set(floor, r); }
  return r;
}

export function cellAt(game, floor, x) {
  const r = game.grid.get(floor);
  if (!r || x < 0 || x >= game.lotWidth) return 0;
  return r[x];
}

export function entityAt(game, floor, x) {
  const id = cellAt(game, floor, Math.floor(x));
  return id ? game.entities.get(id) : null;
}

export function topOf(ent) { return ent.top ?? ent.floor; }

function setCells(game, ent, val) {
  for (let f = ent.floor; f <= topOf(ent); f++) {
    const r = row(game, f);
    for (let x = ent.x; x < ent.x + ent.w; x++) r[x] = val;
  }
}

function spanFilled(game, floor, x, w) {
  for (let i = x; i < x + w; i++) if (!cellAt(game, floor, i)) return false;
  return true;
}

function spanEmpty(game, floor, x, w, allowLobby = false) {
  for (let i = x; i < x + w; i++) {
    const id = cellAt(game, floor, i);
    if (id && !(allowLobby && isLobbyType(game.entities.get(id)?.type))) return false;
  }
  return true;
}


// Elevators and stairs may be dropped onto a lobby: split the lobby around them.
function carveLobby(game, floor, x, w) {
  const hit = new Set();
  for (let i = x; i < x + w; i++) {
    const e = game.entities.get(cellAt(game, floor, i));
    if (e && isLobbyType(e.type)) hit.add(e);
  }
  for (const e of hit) {
    setCells(game, e, 0);
    game.entities.delete(e.id);
    const parts = [[e.x, x - e.x], [x + w, e.x + e.w - (x + w)]];
    for (const [px, pw] of parts) {
      if (pw <= 0) continue;
      const piece = { ...e, id: game.nextId++, x: px, w: pw };
      game.entities.set(piece.id, piece);
      setCells(game, piece, piece.id);
    }
  }
}

export function buildCost(type, w, lo, hi) {
  const def = ROOMS[type];
  if (def.drag === 'h') return def.cost * w;
  if (SHAFT_TYPES.has(type)) return def.cost + def.perFloor * (hi - lo + 1);
  return def.cost;
}

// Returns { ok, reason, cost }. `top` is only used by elevators.
export function checkPlacement(game, type, floor, x, w, top = floor) {
  const def = ROOMS[type];
  if (def && !SHAFT_TYPES.has(type)) top = floor + (def.floors || 1) - 1;
  const lo = Math.min(floor, top), hi = Math.max(floor, top);
  const cost = buildCost(type, w, lo, hi);
  const fail = (reason) => ({ ok: false, reason, cost });
  if (!def) return fail('Unknown room');
  if (def.step && w % def.step) return fail(`Size must be whole stalls (${def.step} units each)`);
  if (def.tier > game.tier) return fail(`Unlocks at Tier ${def.tier}`);
  const t = TIERS[game.tier];
  if (hi > t.maxFloor) return fail(`Tier ${game.tier} height limit is floor ${t.maxFloor}`);
  if (lo < t.minFloor) return fail(`Tier ${game.tier} depth limit is floor ${t.minFloor}`);
  if (w < 1) return fail('Too small');
  if (x < 0 || x + w > game.lotWidth) return fail('Outside the lot');
  for (let f = lo; f <= hi; f++) if (!spanEmpty(game, f, x, w, isTransitType(type))) return fail('Space is occupied');

  if (def.placement === 'lobby' && !(floor === 0 || (floor > 0 && floor % SKY_LOBBY_EVERY === 0)))
    return fail(`Lobbies go on the ground floor or every ${SKY_LOBBY_EVERY}th floor`);
  if (def.placement === 'basement' && floor >= 0) return fail('Basement only');
  if (def.placement === 'roof') {
    if (floor < 0) return fail('Needs open sky');
    if (!spanEmpty(game, floor + 1, x, w)) return fail('Needs open sky above');
  }
  if (def.placement === 'deep' && floor > -3) return fail('Floor −3 or deeper');
  if (def.placement === 'top' && floor !== TIERS[TIERS.length - 1].maxFloor) return fail(`Must crown the tower on floor ${TIERS[TIERS.length - 1].maxFloor}`);
  if (def.unique && [...game.entities.values()].some((e) => e.type === type)) return fail('Only one per tower');
  if (SHAFT_TYPES.has(type)) {
    if (hi - lo < 1) return fail('Drag to span at least two floors');
    if (hi - lo + 1 > def.maxSpan) return fail(`${def.name} spans at most ${def.maxSpan} floors`);
    const stops = Object.values(defaultServed(type, lo, hi)).filter(Boolean).length;
    if (stops < 2) return fail('Express stops only at lobbies (0, 15, 30…) and basements: span two of them');
  }
  // Structural support: above ground needs a full floor below; basements hang from a full floor above.
  if (lo > 0 && !spanFilled(game, lo - 1, x, w)) return fail('Needs support below');
  if (hi < 0 && !spanFilled(game, hi + 1, x, w)) return fail('Basements need a floor above');
  if (cost > game.money) return fail('Not enough money');
  return { ok: true, reason: '', cost };
}

export function place(game, type, floor, x, w, top = floor, { free = false } = {}) {
  const check = checkPlacement(game, type, floor, x, w, top);
  if (!check.ok && !(free && check.reason === 'Not enough money')) return null;
  const def = ROOMS[type];
  if (!SHAFT_TYPES.has(type)) top = floor + (def.floors || 1) - 1;
  const lo = Math.min(floor, top), hi = Math.max(floor, top);
  const ent = { id: game.nextId++, type, floor: lo, x, w: def.drag === 'h' ? w : def.w, builtAt: game.tick };
  if (hi > lo && !SHAFT_TYPES.has(type)) ent.top = hi;
  if (SHAFT_TYPES.has(type)) {
    ent.top = hi;
    ent.served = defaultServed(type, lo, hi);
    ent.cars = [newCar(lo)];
    ent.queues = {};
    ent.park = 'spread';
    ent.rush = true;
  } else {
    Object.assign(ent, { leased: false, rentLevel: 1, sat: 70, unhappy: 0, powered: true, dirty: false, pests: false,
      fire: false, damaged: false, customers: 0, revenueToday: 0, outageMin: 0, reasons: [] });
  }
  if (isTransitType(type)) for (let f = lo; f <= hi; f++) carveLobby(game, f, x, ent.w);
  game.entities.set(ent.id, ent);
  setCells(game, ent, ent.id);
  if (!free) game.spend('construction', check.cost);
  if (isTransitType(type) || isLobbyType(type)) invalidateRoutes(game);
  if (def.staff) spawnStaff(game, ent);
  game.dirty = true;
  return ent;
}

export function canDemolish(game, ent) {
  const lo = ent.floor, hi = topOf(ent);
  for (let x = ent.x; x < ent.x + ent.w; x++) {
    if (hi >= 0) { const above = cellAt(game, hi + 1, x); if (above && above !== ent.id) return { ok: false, reason: 'Something is built on top of it' }; }
    if (lo <= 0) { const below = cellAt(game, lo - 1, x); if (below && below !== ent.id) return { ok: false, reason: 'A basement hangs from it' }; }
  }
  return { ok: true, reason: '' };
}

export function demolish(game, ent) {
  if (!canDemolish(game, ent).ok) return false;
  setCells(game, ent, 0);
  game.entities.delete(ent.id);
  if (isShaft(ent)) ejectShaft(game, ent);
  else evictRoom(game, ent, true);
  game.jobs = game.jobs.filter((j) => j.targetId !== ent.id);
  invalidateRoutes(game);
  game.dirty = true;
  return true;
}

export function isLeasable(ent) { return LEASABLE.has(ROOMS[ent.type].kind); }

export function lobbyExtent(game) {
  let min = Infinity, max = -Infinity;
  const r = game.grid.get(0);
  if (!r) return null;
  for (let x = 0; x < r.length; x++) {
    const id = r[x];
    if (id && isLobbyType(game.entities.get(id)?.type)) { min = Math.min(min, x); max = Math.max(max, x); }
  }
  return min === Infinity ? null : { min, max: max + 1 };
}
