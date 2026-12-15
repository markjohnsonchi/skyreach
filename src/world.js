// The building grid: occupancy, placement rules, construction and demolition.
import { DEN_REBATE, landStep, SKY_LOBBY_FLOORS, isSkyLobbyFloor, RENTABLE_KINDS, ROOMS, TIERS, SKY_LOBBY_EVERY, LEASABLE, isShaft, SHAFT_TYPES, PEDESTRIAN, EXTEND_COST, LAND, isLobbyType, isCarvable } from './config.js';
import { newCar, invalidateRoutes, ejectShaft, defaultServed, canStop } from './transit.js';
import { evictRoom, spawnStaff, reroute } from './agents.js';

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

// Stairs and escalators are overlays: they stand in front of rooms and never occupy grid cells.
export function pedestrianAt(game, floor, x) {
  for (const e of game.entities.values())
    if (PEDESTRIAN.has(e.type) && e.floor === floor && x >= e.x && x < e.x + e.w) return e;
  return null;
}

// Elevator shafts are overlays too: they run in front of the rooms on each floor they pass.
export function shaftOverlayAt(game, floor, x) {
  for (const e of game.entities.values())
    if (isShaft(e) && floor >= e.floor && floor <= e.top && x >= e.x && x < e.x + e.w) return e;
  return null;
}

function shaftOverlaps(game, lo, hi, x, w, except = null) {
  for (const e of game.entities.values())
    if (isShaft(e) && e !== except && lo <= e.top && hi >= e.floor && x < e.x + e.w && x + w > e.x) return e;
  return null;
}

export function entityAt(game, floor, x) {
  const ped = pedestrianAt(game, floor, x);
  if (ped) return ped;
  const sh = shaftOverlayAt(game, floor, x);
  if (sh) return sh;
  const id = cellAt(game, floor, Math.floor(x));
  return id ? game.entities.get(id) : null;
}

// An existing shaft of this type that a new span directly above or below (horizontally overlapping) would extend.
export function findShaftExtension(game, type, lo, hi, x, w = ROOMS[type]?.w ?? 1) {
  if (!SHAFT_TYPES.has(type)) return null;
  for (const e of game.entities.values()) {
    if (e.type !== type || x + w <= e.x || x >= e.x + e.w) continue;
    if (lo === e.top + 1 || hi === e.floor - 1) return e;
  }
  return null;
}

// A shaft whose cells contain (floor, x), used to start an extension drag from inside an existing elevator.
export function shaftAt(game, floor, x) {
  const e = entityAt(game, floor, x);
  return e && isShaft(e) ? e : null;
}

export function topOf(ent) { return ent.top ?? ent.floor; }

function setCells(game, ent, val) {
  if (isShaft(ent) || PEDESTRIAN.has(ent.type)) return;   // overlays never occupy grid cells
  for (let f = ent.floor; f <= topOf(ent); f++) {
    const r = row(game, f);
    for (let x = ent.x; x < ent.x + ent.w; x++) r[x] = val;
  }
}

function spanFilled(game, floor, x, w) {
  for (let i = x; i < x + w; i++) if (!cellAt(game, floor, i)) return false;
  return true;
}

function spanEmpty(game, floor, x, w, allowLobby = false, allowFloor = false) {
  for (let i = x; i < x + w; i++) {
    const id = cellAt(game, floor, i);
    const t = id && game.entities.get(id)?.type;
    if (id && !(allowLobby && isCarvable(t)) && !(allowFloor && ROOMS[t]?.kind === 'floor')) return false;
  }
  return true;
}


// Elevators may be dropped onto a lobby or floor panel: split it around them.
function carveLobby(game, floor, x, w, floorsOnly = false) {
  const hit = new Set();
  for (let i = x; i < x + w; i++) {
    const e = game.entities.get(cellAt(game, floor, i));
    if (e && (floorsOnly ? ROOMS[e.type].kind === 'floor' : isCarvable(e.type))) hit.add(e);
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

// A ramp on the floor above covering exactly these tiles (ramps stack straight down from floor −1).
export function rampAbove(game, floor, x, w) {
  for (const e of game.entities.values()) if (e.type === 'ramp' && e.floor === floor + 1 && e.x === x && e.w === w) return e;
  return null;
}

// A level that a ramp from above already reaches: any ramp on it sitting directly under another ramp.
export function rampOnLevel(game, floor) {
  for (const e of game.entities.values()) if (e.type === 'ramp' && e.floor === floor && rampAbove(game, floor, e.x, e.w)) return e;
  return null;
}

export function buildCost(type, w, lo, hi, extending = false) {
  const def = ROOMS[type];
  if (extending) return EXTEND_COST * (hi - lo + 1);
  if (def.drag === 'h') return def.cost * (def.step ? w / def.step : w);   // stepped pieces (parking) are priced per stall
  if (SHAFT_TYPES.has(type)) return def.cost + def.perFloor * (hi - lo + 1);
  return def.cost;
}

// Returns { ok, reason, cost }. `top` is only used by elevators.
export function checkPlacement(game, type, floor, x, w, top = floor) {
  const def = ROOMS[type];
  if (def && !SHAFT_TYPES.has(type)) top = floor + (def.floors || 1) - 1;
  if (def && def.drag !== 'h') w = def.w;   // fixed-size rooms are always checked at the size they're built at
  const lo = Math.min(floor, top), hi = Math.max(floor, top);
  const ext = def && findShaftExtension(game, type, lo, hi, x, def.w);
  if (ext) x = ext.x;
  let cost = def ? buildCost(type, w, lo, hi, !!ext) : 0;
  if (type === 'ramp' && [...game.entities.values()].some((e) => e.type === 'ramp')) cost = Math.round(cost / 2);   // only the first ramp is full price
  if (def.kind === 'hotel' && stackedOnHotel(game, floor, x, w)) cost = Math.round(cost * (1 - HOTEL_STACK_DISCOUNT));
  const fail = (reason) => ({ ok: false, reason, cost });
  if (!def) return fail('Unknown room');
  if (def.hidden) return fail(`${def.name} is no longer available`);
  if (def.step && w % def.step) return fail(`Size must be whole stalls (${def.step} units each)`);
  if (def.tier > game.tier) return fail(`Unlocks at Tier ${def.tier}`);
  if (def.unlock && !game.unlocks?.[def.unlock]) return fail(`${def.name} is locked`);
  if (def.requires && ![...game.entities.values()].some((e) => e.type === def.requires && !e.damaged)) return fail(`Needs a ${ROOMS[def.requires].name} first`);
  const t = TIERS[game.tier];
  if (hi > t.maxFloor) return fail(`Tier ${game.tier} height limit is floor ${t.maxFloor}`);
  if (lo < t.minFloor) return fail(`Tier ${game.tier} depth limit is floor ${t.minFloor}`);
  if (w < 1) return fail('Too small');
  if (x < 0 || x + w > game.lotWidth) return fail('Outside the lot');
  if (PEDESTRIAN.has(type)) return checkPedestrian(game, type, floor, x, w, cost, fail);
  if (SHAFT_TYPES.has(type)) {
    // Shafts stand in front of rooms: they only clash with other shafts and with stairs/escalators.
    if (shaftOverlaps(game, lo, hi, x, w, ext)) return fail('Overlaps another elevator');
    for (const e of game.entities.values())
      if (PEDESTRIAN.has(e.type) && e.floor + 1 >= lo && e.floor <= hi && x < e.x + e.w && x + w > e.x) return fail('Blocked by stairs/escalator');
  } else {
    // Rooms and floor panels may be built over any floor panel: the old one is replaced.
    for (let f = lo; f <= hi; f++) if (!spanEmpty(game, f, x, w, false, true)) return fail('Space is occupied');
  }

  if (def.placement === 'lobby' && !(lo >= 0 && hi <= 1))
    return fail(def.floors > 1 ? 'The grand lobby spans the ground floor and floor 1' : 'Lobbies go on the ground floor or floor 1');
  if (def.placement === 'sky' && !isSkyLobbyFloor(floor)) return fail(`Sky lobbies go on floors ${SKY_LOBBY_FLOORS.join(', ')}`);
  if (def.placement === 'skybridge') {
    if (floor <= 0) return fail('Skybridges are built above ground');
    // Each end must meet a Sky Lobby (or a skybridge already anchored to one) on the same floor.
    const anchor = (cx) => { const n = game.entities.get(cellAt(game, floor, cx)); return !!n && (n.type === 'skylobby' || n.type === type); };
    if (!anchor(x - 1) || !anchor(x + w)) return fail('A skybridge must connect two Sky Lobbies: drag from one to the other');
  }
  if (def.placement === 'basement' && hi >= 0) return fail(def.floors > 1 ? `Basement only (both of its ${def.floors} floors)` : 'Basement only');
  if (def.placement === 'low' && floor > 0) return fail('Ground floor or basement only');
  if (def.truckAccess) {
    // Trucks reach it through the parking network: it must touch a ramp or parking space on one of its floors.
    let touches = false;
    for (let f = lo; f <= hi && !touches; f++) for (const ex of [x - 1, x + w]) {
      const n = game.entities.get(cellAt(game, f, ex));
      if (n && (n.type === 'ramp' || n.type === 'parking' || n.type === type)) touches = true;   // or daisy-chained off another one
    }
    if (!touches) return fail('Must be placed next to a Parking Ramp, Parking Space or another Recycling Center (trucks come through the parking)');
  }
  if (def.placement === 'b1ramp') {
    if (floor !== -1) return fail('B1 (floor −1) only');
    const touches = [...game.entities.values()].some((r) => r.type === 'ramp' && r.floor === -1 && (r.x + r.w === x || x + w === r.x));
    if (!touches) return fail('Must be placed right next to the Parking Ramp on B1');
  }
  if (type === 'ramp' && floor !== -1 && !rampAbove(game, floor, x, w) && !rampOnLevel(game, floor))
    return fail('The first ramp goes on floor −1; deeper ramps go directly under a ramp, or on a level a ramp already reaches');
  if (def.placement === 'roof') {
    if (floor < 0) return fail('Needs open sky');
    if (!spanEmpty(game, floor + 1, x, w)) return fail('Needs open sky above');
  }
  if (def.placement === 'deep' && hi > -3) return fail(def.floors > 1 ? `Floor −3 or deeper (all ${def.floors} floors)` : 'Floor −3 or deeper');
  if (def.placement === 'top' && floor !== TIERS[TIERS.length - 1].maxFloor) return fail(`Must crown the tower on floor ${TIERS[TIERS.length - 1].maxFloor}`);
  if (def.unique && [...game.entities.values()].some((e) => e.type === type)) return fail('Only one per tower');
  if (ext) {
    const span = Math.max(hi, ext.top) - Math.min(lo, ext.floor) + 1;
    if (span > def.maxSpan) return fail(`${def.name} spans at most ${def.maxSpan} floors (this would make ${span})`);
  } else if (SHAFT_TYPES.has(type)) {
    if (hi - lo < 1) return fail('Drag to span at least two floors');
    if (hi - lo + 1 > def.maxSpan) return fail(`${def.name} spans at most ${def.maxSpan} floors`);
    const stops = Object.values(defaultServed(type, lo, hi)).filter(Boolean).length;
    if (stops < 2) return fail('Express stops only at lobbies (0, 15, 30…) and basements: span two of them');
  }
  // Structural support: above ground needs a full floor below; basements hang from a full floor above.
  // (Shafts need it only where they start: they run in front of whatever is built on each floor.)
  if (!(SHAFT_TYPES.has(type) && ext)) {   // an extension simply continues the existing shaft
    if (lo > 0 && def.placement !== 'skybridge' && !spanFilled(game, lo - 1, x, w)) return fail('Needs support below');   // a skybridge spans open air
    if (hi < 0 && !spanFilled(game, hi + 1, x, w)) return fail('Basements need a floor above');
  }
  if (cost > game.money) return fail('Not enough money');
  return { ok: true, reason: '', cost, extends: ext?.id };
}

// Stairs and escalators stand in front of rooms (or on open, supported floor). They can't overlap
// each other or a shaft, and they leave the rooms behind them intact.
function checkPedestrian(game, type, floor, x, w, cost, fail) {
  for (const e of game.entities.values())
    if (PEDESTRIAN.has(e.type) && e.floor === floor && x < e.x + e.w && x + w > e.x) return fail('Overlaps other stairs/escalator');
  if (shaftOverlaps(game, floor, floor + 1, x, w)) return fail('Blocked by an elevator shaft');
  for (let i = x; i < x + w; i++) {
    if (cellAt(game, floor, i)) continue;
    if (floor > 0 && !cellAt(game, floor - 1, i)) return fail('Needs support below');
    if (floor < 0 && !cellAt(game, floor + 1, i)) return fail('Basements need a floor above');
  }
  if (cost > game.money) return fail('Not enough money');
  return { ok: true, reason: '', cost };
}

function extendShaft(game, ent, lo, hi, cost, free) {
  const add = defaultServed(ent.type, lo, hi);
  Object.assign(ent.served, add);
  ent.floor = Math.min(ent.floor, lo);
  ent.top = Math.max(ent.top, hi);
  floorBehindShaft(game, ent, lo, hi);
  setCells(game, ent, ent.id);
  if (!free) {
    game.spend('construction', cost);
    if (ent.paid != null) ent.paid += cost;
    game.points = (game.points || 0) + (hi - lo + 1);   // a skill point for every floor the shaft is extended
  }
  invalidateRoutes(game);
  game.dirty = true;
  return ent;
}
export function place(game, type, floor, x, w, top = floor, { free = false } = {}) {
  const check = checkPlacement(game, type, floor, x, w, top);
  if (!check.ok && !(free && check.reason === 'Not enough money')) return null;
  const def = ROOMS[type];
  if (!SHAFT_TYPES.has(type)) top = floor + (def.floors || 1) - 1;
  const lo = Math.min(floor, top), hi = Math.max(floor, top);
  if (check.extends) return extendShaft(game, game.entities.get(check.extends), lo, hi, check.cost, free);
  const ent = { id: game.nextId++, type, floor: lo, x, w: def.drag === 'h' ? w : def.w, builtAt: game.tick };
  if (hi > lo && !SHAFT_TYPES.has(type)) ent.top = hi;
  // Office suites rotate through four interior designs in the order they are placed.
  if (type === 'office' || type === 'officelg') ent.look = game.officeLook = ((game.officeLook ?? -1) + 1) % 4;
  // Conference rooms alternate between a boardroom and a huddle room.
  if (type === 'conference') ent.look = game.confLook = ((game.confLook ?? -1) + 1) % 2;
  // Apartments and condos alternate between their two interior styles.
  if (type === 'apartment' || type === 'condo') ent.look = game.homeLook = ((game.homeLook ?? -1) + 3) % 8;   // style = look % 2, colour scheme = look >> 1
  if (SHAFT_TYPES.has(type)) {
    ent.top = hi;
    ent.served = defaultServed(type, lo, hi);
    ent.cars = [newCar(lo)];
    ent.queues = {};
    ent.park = 'spread';
    ent.rush = true;
    ent.speedLv = 0;
  } else {
    Object.assign(ent, { leased: false, rentLevel: 1, sat: 70, unhappy: 0, powered: true, dirty: false, pests: false,
      fire: false, damaged: false, customers: 0, revenueToday: 0, outageMin: 0, reasons: [] });
    if (ROOMS[type].kind === 'hotel') ent.rentLevel = game.hotelRates?.[type] ?? 1;   // the rate set at the Reception
  }
  if (!SHAFT_TYPES.has(type) && !PEDESTRIAN.has(type)) for (let f = lo; f <= hi; f++) carveLobby(game, f, x, ent.w, true);
  game.entities.set(ent.id, ent);
  if (!PEDESTRIAN.has(type)) setCells(game, ent, ent.id);
  const merged = mergeAdjacent(game, ent);
  if (SHAFT_TYPES.has(type)) floorBehindShaft(game, ent);
  else if (!PEDESTRIAN.has(type)) for (let f = lo; f <= hi; f++) bridgeGaps(game, f, merged.x, merged.w);
  if (!free) { game.spend('construction', check.cost); if (def.drag !== 'h') ent.paid = check.cost; }
  else ent.free = true;   // pre-built (demo, scenario): no demolition refund
  // Cynthia's offer: the EDC reimburses half the cost of the first Gambling Den, straight away.
  if (!free && type === 'gamblingden' && !game.denRebatePaid) {
    const back = Math.round(check.cost * DEN_REBATE);
    game.denRebatePaid = true;
    game.earn('grants', back);
    ent.paid = check.cost - back;   // a later demolition refunds only what you actually paid
    game.notify(`The EDC reimbursed half of your first Gambling Den: +$${back.toLocaleString('en-US')}.`, 'good');
  }
  if (RENTABLE_KINDS.has(def.kind)) game.points = (game.points || 0) + 1;   // a skill point for each new rentable space
  invalidateRoutes(game);   // any new space can join or split the walkable stretches
  if (def.staff) spawnStaff(game, ent);
  game.dirty = true;
  return merged;
}

// Lobbies and floor panels grow instead of multiplying: a new stretch laid right next to one of the same
// type (same floor and height) joins it, so the existing lobby simply gets longer.
const MERGES = new Set(['lobby', 'floor']);
function mergeAdjacent(game, ent) {
  if (!MERGES.has(ROOMS[ent.type].kind)) return ent;
  const same = (n) => n && n !== ent && n.type === ent.type && n.floor === ent.floor && topOf(n) === topOf(ent) && !n.damaged;
  let keep = ent;
  const left = game.entities.get(cellAt(game, ent.floor, ent.x - 1));
  if (same(left)) {                       // extend the existing lobby on the left
    setCells(game, ent, 0); game.entities.delete(ent.id);
    left.w += ent.w;
    setCells(game, left, left.id);
    keep = left;
  }
  const right = game.entities.get(cellAt(game, keep.floor, keep.x + keep.w));
  if (right && right !== keep && right.type === keep.type && right.floor === keep.floor && topOf(right) === topOf(keep) && !right.damaged) {
    // Keep whichever piece already existed (the right one, if the new stretch had no left neighbour).
    const [stay, gone] = keep === ent ? [right, ent] : [keep, right];
    setCells(game, gone, 0); game.entities.delete(gone.id);
    stay.x = Math.min(stay.x, gone.x); stay.w += gone.w;
    setCells(game, stay, stay.id);
    keep = stay;
  }
  return keep;
}

// Rooms (not shafts, stairs or floor panels) leave blank floor behind when demolished, so whatever stands on
// them or hangs below stays supported.
const leavesFloor = (ent) => !isShaft(ent) && !PEDESTRIAN.has(ent.type) && ROOMS[ent.type].kind !== 'floor';

export function canDemolish(game, ent, ux = null) {
  if (ux != null && ROOMS[ent.type].kind === 'lobby') return { ok: true, reason: '' };   // a lobby tile leaves blank floor where it's holding something up
  if (PEDESTRIAN.has(ent.type) || isShaft(ent) || leavesFloor(ent)) return { ok: true, reason: '' };
  if (ux != null && ROOMS[ent.type].kind === 'floor') {
    // A single floor tile: only that column needs to be free above and below.
    if (ent.floor >= 0) { const above = cellAt(game, ent.floor + 1, ux); if (above) return { ok: false, reason: 'Something is built on top of it' }; }
    if (ent.floor <= 0) { const below = cellAt(game, ent.floor - 1, ux); if (below) return { ok: false, reason: 'A basement hangs from it' }; }
    return { ok: true, reason: '' };
  }
  const lo = ent.floor, hi = topOf(ent);
  for (let x = ent.x; x < ent.x + ent.w; x++) {
    if (hi >= 0) { const above = cellAt(game, hi + 1, x); if (above && above !== ent.id) return { ok: false, reason: 'Something is built on top of it' }; }
    if (lo <= 0) { const below = cellAt(game, lo - 1, x); if (below && below !== ent.id) return { ok: false, reason: 'A basement hangs from it' }; }
  }
  return { ok: true, reason: '' };
}

// Lay free blank floor over a stretch of empty cells, joining any blank floor beside it.
function layFloor(game, f, x, w) {
  const fl = { id: game.nextId++, type: 'floorpanel', floor: f, x, w, builtAt: game.tick, leased: false, rentLevel: 1, sat: 70, unhappy: 0, powered: true,
    dirty: false, pests: false, fire: false, damaged: false, customers: 0, revenueToday: 0, outageMin: 0, reasons: [] };
  game.entities.set(fl.id, fl);
  setCells(game, fl, fl.id);
  return mergeAdjacent(game, fl);
}

// Fill every run of empty cells within [x, x + w) on a floor with blank floor.
function fillEmpty(game, f, x, w) {
  let runStart = -1;
  for (let i = x; i <= x + w; i++) {
    const empty = i < x + w && i >= 0 && i < game.lotWidth && !cellAt(game, f, i);
    if (empty && runStart < 0) runStart = i;
    if (!empty && runStart >= 0) { layFloor(game, f, runStart, i - runStart); runStart = -1; }
  }
}

export const AUTO_BRIDGE = 8;   // gaps narrower than this between two built spaces are bridged with blank floor

// After building: bridge short gaps (under AUTO_BRIDGE units) on either side of the new span, so neighbouring
// rooms and floor areas join up into one corridor.
function bridgeGaps(game, f, x, w) {
  for (const dir of [-1, 1]) {
    let i = dir < 0 ? x - 1 : x + w, n = 0;
    while (i >= 0 && i < game.lotWidth && !cellAt(game, f, i) && n < AUTO_BRIDGE) { i += dir; n++; }
    if (n === 0 || n >= AUTO_BRIDGE || i < 0 || i >= game.lotWidth || !cellAt(game, f, i)) continue;
    layFloor(game, f, dir < 0 ? i + 1 : x + w, n);
  }
}

// Elevator shafts run in front of the floors they pass: any empty space behind them gets blank floor, and short
// gaps beside that floor are bridged too.
// Shortening a shaft (dragging an arrow back into it) to floors lo..hi. No refund.
export function checkShrink(game, s, lo, hi) {
  if (lo < s.floor || hi > s.top || (lo === s.floor && hi === s.top)) return { ok: false, reason: 'Nothing to remove' };
  if (hi - lo < 1) return { ok: false, reason: 'An elevator must span at least two floors' };
  let stops = 0;
  for (let f = lo; f <= hi; f++) if (canStop(s, f)) stops++;
  if (stops < 2) return { ok: false, reason: 'Express cars need at least two lobby stops' };
  return { ok: true, reason: '' };
}

export function shrinkShaft(game, s, lo, hi) {
  if (!checkShrink(game, s, lo, hi).ok) return false;
  const gone = new Set();
  for (let f = s.floor; f <= s.top; f++) if (f < lo || f > hi) gone.add(f);
  ejectShaft(game, s, gone);
  for (const f of gone) { delete s.served[f]; delete s.queues[f]; }
  const clamp = (f) => Math.max(lo, Math.min(hi, f));
  for (const car of s.cars) {
    const outside = car.floor < lo || car.floor > hi;
    car.floor = clamp(car.floor);
    if (car.prev != null) car.prev = clamp(car.prev);
    car.assigned = car.assigned.filter((c) => !gone.has(c.f));
    // Riders bound for a removed floor (or in a car that was beyond the new ends) step out and re-plan.
    car.passengers = car.passengers.filter((a) => {
      if (!outside && !gone.has(a.elevTo)) return true;
      a.floor = Math.round(car.floor); a.x = s.x + s.w / 2; a.state = 'walking'; reroute(game, a);
      return false;
    });
    if (outside) { car.dir = 0; car.door = 0; car.moving = false; car.stopHere = false; }
  }
  s.floor = lo; s.top = hi;
  if (Object.values(s.served).filter(Boolean).length < 2) {
    const stops = [];
    for (let f = lo; f <= hi; f++) if (canStop(s, f)) stops.push(f);
    s.served[stops[0]] = true; s.served[stops[stops.length - 1]] = true;
  }
  invalidateRoutes(game);
  game.dirty = true;
  return true;
}

export function floorBehindShaft(game, s, lo = s.floor, hi = s.top) {
  for (let f = lo; f <= hi; f++) { fillEmpty(game, f, s.x, s.w); bridgeGaps(game, f, s.x, s.w); }
}

// Bulldoze one tile of a floor panel, splitting it; the tiles either side stay as they are.
// Bulldozing returns 60% of what the room cost to build: the price paid (plus any shaft extensions) for rooms,
// the per-tile price across the current width for drag-built lobbies and floors. Blank floor (which demolished
// rooms leave behind for free) and pre-built rooms return nothing.
export const SALVAGE_RATE = 0.6;
// Hotel rooms built straight on top of other hotel rooms (every tile underneath) cost 25% less.
export const HOTEL_STACK_DISCOUNT = 0.25;
export function stackedOnHotel(game, floor, x, w) {
  for (let cx = x; cx < x + w; cx++) {
    const below = game.entities.get(cellAt(game, floor - 1, cx));
    if (!below || ROOMS[below.type]?.kind !== 'hotel') return false;
  }
  return true;
}
// What the tower is worth for property tax: what every room cost to build (today's price for pre-built or
// older rooms that never recorded one), plus the land bought.
export function towerValue(game) {
  let v = 0;
  for (const e of game.entities.values()) {
    const def = ROOMS[e.type];
    if (!def || e.damaged || e.type === 'floorpanel') continue;
    v += def.drag === 'h' ? buildCost(e.type, e.w, e.floor, topOf(e)) : e.paid ?? buildCost(e.type, e.w, e.floor, topOf(e));
  }
  for (let i = 0; i < (game.lotExpansions || 0); i++) v += LAND.cost + LAND.costStep * i;
  return Math.round(v);
}
export function demolishRefund(game, ent, tile = false) {
  const def = ROOMS[ent.type];
  if (!def || ent.free || ent.type === 'floorpanel') return 0;
  if (tile) return Math.round(def.cost * SALVAGE_RATE);
  const paid = def.drag === 'h' ? buildCost(ent.type, ent.w, ent.floor, topOf(ent)) : ent.paid ?? buildCost(ent.type, ent.w, ent.floor, topOf(ent));
  return Math.round(paid * SALVAGE_RATE);
}

export const demolishesByTile = (type) => ROOMS[type]?.kind === 'floor' || ROOMS[type]?.kind === 'lobby';

// One tile of a floor panel or lobby. A lobby tile with something built on top of it or hanging below it
// leaves blank floor behind on that floor so the column stays supported.
export function demolishTile(game, ent, ux) {
  if (!demolishesByTile(ent.type) || !canDemolish(game, ent, ux).ok) return false;
  const refund = demolishRefund(game, ent, true);
  if (refund) game.earn('salvage', refund);
  const lobby = ROOMS[ent.type].kind === 'lobby', lo = ent.floor, hi = topOf(ent);
  if (lobby) {
    setCells(game, ent, 0);
    game.entities.delete(ent.id);
    for (const [px, pw] of [[ent.x, ux - ent.x], [ux + 1, ent.x + ent.w - ux - 1]]) {
      if (pw <= 0) continue;
      const piece = { ...ent, id: game.nextId++, x: px, w: pw };
      game.entities.set(piece.id, piece);
      setCells(game, piece, piece.id);
    }
    evictRoom(game, ent, true);
    const needed = (hi >= 0 && cellAt(game, hi + 1, ux)) || (lo <= 0 && cellAt(game, lo - 1, ux));
    if (needed) for (let f = lo; f <= hi; f++) layFloor(game, f, ux, 1);
  } else carveLobby(game, ent.floor, ux, 1, true);
  game.jobs = game.jobs.filter((j) => j.targetId !== ent.id);
  invalidateRoutes(game);
  game.dirty = true;
  return true;
}

export function demolish(game, ent) {
  if (!canDemolish(game, ent).ok) return false;
  const refund = demolishRefund(game, ent);
  if (refund) game.earn('salvage', refund);
  if (!PEDESTRIAN.has(ent.type)) setCells(game, ent, 0);
  game.entities.delete(ent.id);
  if (isShaft(ent)) ejectShaft(game, ent);
  else evictRoom(game, ent, true);
  // A demolished room becomes blank floor across its whole footprint.
  if (leavesFloor(ent)) for (let f = ent.floor; f <= topOf(ent); f++) layFloor(game, f, ent.x, ent.w);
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

// Land: buy LAND.step more units on either side of the lot. Buying on the left shifts everything right,
// so coordinates stay non-negative; people mid-walk and their routes move with the building.
// Each land purchase costs $100,000 more than the one before it.
export const landCost = (game) => LAND.cost + LAND.costStep * (game.lotExpansions || 0);

export function canExpandLot(game) {
  if (game.scenario.fixedLot) return { ok: false, reason: `${game.scenario.name} is played on a fixed lot` };
  if (landStep(game) <= 0) return { ok: false, reason: `The lot can't grow past ${LAND.maxWidth} units` };
  if (game.money < landCost(game)) return { ok: false, reason: 'Not enough money' };
  return { ok: true, reason: '' };
}

export function expandLot(game, side) {
  if (!canExpandLot(game).ok) return false;
  const d = landStep(game), shift = side === 'left' ? d : 0;
  for (const [f, old] of game.grid) {
    const r = new Int32Array(game.lotWidth + d);
    r.set(old, shift);
    game.grid.set(f, r);
  }
  game.lotWidth += d;
  if (shift) {
    for (const e of game.entities.values()) e.x += shift;
    for (const a of game.agents) {
      a.x += shift;
      if (a.px != null) a.px += shift;
      a.destX += shift;
      for (const st of a.steps || []) if (st.x != null) st.x += shift;
    }
  }
  game.spend('construction', landCost(game));
  invalidateRoutes(game);
  game.lotExpansions = (game.lotExpansions || 0) + 1;
  game.dirty = true;
  game.notify(`Bought ${d} units of land on the ${side}. The lot is now ${game.lotWidth} units wide.`, 'good');
  return true;
}
