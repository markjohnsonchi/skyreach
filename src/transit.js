// Vertical transport: route planning across stairs, escalators and elevators, plus the elevator car controller.
import {
  ROUTING, ROOMS, CAR_SPEED, DOOR_TICKS, ELEV_SUBSTEPS, SKY_LOBBY_EVERY, isSkyLobbyFloor, TICKS_PER_DAY,
  MAX_STAIR_RUN, MAX_ESCALATOR_RUN, MAX_VEHICLE_LEGS, isShaft,
} from './config.js';
import { reroute } from './agents.js';

export function newCar(floor) {
  return { floor, dir: 0, door: 0, passengers: [], assigned: [], broken: false, moving: false, stopHere: false, trips: 0 };
}

export function invalidateRoutes(game) {
  game.routeCache.clear();
  game.routeVersion++;
}

export const shaftUsable = (s) => s.cars.some((c) => !c.broken);
export const capacityOf = (s) => ROOMS[s.type].capacity;
// Car speed multiplier: the shaft type's base speed, +25% per purchased speed upgrade, then +10% with Optimized Routing.
export const speedOf = (s) => ROOMS[s.type].speed * (1 + 0.25 * (s.speedLv || 0)) * (s.routing ? 1 + ROUTING.bonus : 1);

// Express cars only open their doors at lobby floors (ground, sky lobbies) and in the basement.
export function canStop(s, f) {
  return ROOMS[s.type].etype !== 'express' || f <= 0 || isSkyLobbyFloor(f);
}

export function defaultServed(type, lo, hi) {
  const served = {};
  const probe = { type };
  for (let f = lo; f <= hi; f++) served[f] = canStop(probe, f);
  return served;
}

const STAIR_COST = 10;
const ESC_COST = 1.2 / 1.25;   // per flight: 25% quicker than an elevator's 1.2 per floor, and no waiting, so a
                              // 1–2 floor hop always beats an elevator's 14 boarding cost
const ELEV_BASE = 14;
const ELEV_PER_FLOOR = 1.2;
const CONGESTION = 0.6;  // extra cost per person already queued, per working car
const ROUTE_TTL = 20;    // ticks before cached routes are recomputed with fresh congestion

class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(item) {
    const a = this.a; a.push(item);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].d <= item.d) break; a[i] = a[p]; i = p; }
    a[i] = item;
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        const mv = (k) => (k < a.length && a[k].d < (m === i ? last.d : a[m].d));
        if (mv(l)) m = l;
        if (mv(r)) m = r;
        if (m === i) break;
        a[i] = a[m]; i = m;
      }
      a[i] = last;
    }
    return top;
  }
}

// Walkable stretches: people can only walk across built space (rooms, lobbies, blank floor). Each floor splits
// into runs of consecutive occupied cells; a run is one stretch, and nobody can cross an empty gap on foot.
function segmentsOf(game, f) {
  if (game._segV !== game.routeVersion) { game._segs = new Map(); game._segV = game.routeVersion; }
  let seg = game._segs.get(f);
  if (seg) return seg;
  const row = game.grid.get(f), n = game.lotWidth;
  seg = new Int32Array(n).fill(-1);
  // The upper storey of a two-floor room (event hall, recycling) is open air, not floor; only the grand
  // lobby's mezzanine can be walked on.
  const walkable = (id) => { if (!id) return false; const e = game.entities.get(id); return !!e && (e.floor === f || e.type === 'lobby2'); };
  if (row) for (let x = 0, id = -1, prev = false; x < n; x++) { const on = walkable(row[x]); if (on) { if (!prev) id++; seg[x] = id; } prev = on; }
  game._segs.set(f, seg);
  return seg;
}
// The stretch at (floor, x), or null over an empty cell. Someone standing just off the edge snaps to it.
export function segmentAt(game, f, x) {
  const seg = segmentsOf(game, f), i = Math.floor(x);
  if (i >= 0 && i < seg.length && seg[i] >= 0) return seg[i];
  for (let d = 1; d <= 2; d++) for (const j of [i - d, i + d]) if (j >= 0 && j < seg.length && seg[j] >= 0) return seg[j];
  return null;
}

// Shortest trip under the genre's walking rules: at most 3 flights of stairs or 5 escalators in a row,
// and at most 3 vehicles (2 transfers) per trip. `staff` may also use service elevators.
// `fromX`/`toX` pin the start and end stretch; without them any stretch on that floor will do.
// Returns [{kind: 'stairs'|'escalator'|'elev', id, from, to, x}] or null.
export function findRoute(game, from, to, staff = false, fromX = null, toX = null) {
  const fs = fromX == null ? null : segmentAt(game, from, fromX);
  const ts = toX == null ? null : segmentAt(game, to, toX);
  if ((fromX != null && fs == null) || (toX != null && ts == null)) return null;
  if (from === to && (fs == null || ts == null || fs === ts)) return [];
  if (game.tick - (game.routeStamp ?? -Infinity) >= ROUTE_TTL) { game.routeCache.clear(); game.routeStamp = game.tick; }
  const ckey = `${from}:${fs}|${to}:${ts}${staff ? 's' : ''}`;
  if (game.routeCache.has(ckey)) return game.routeCache.get(ckey);

  const stairsAt = new Map(), escAt = new Map(), shaftsAt = new Map(), load = new Map();
  const add = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  for (const e of game.entities.values()) {
    if (e.type === 'stairs') add(stairsAt, e.floor, e);
    else if (e.type === 'escalator') add(escAt, e.floor, e);
    else if (isShaft(e) && shaftUsable(e) && (staff || !ROOMS[e.type].staffOnly)) {
      load.set(e, (waitingCount(e) * CONGESTION) / e.cars.filter((c) => !c.broken).length);
      for (let f = e.floor; f <= e.top; f++) if (e.served[f]) add(shaftsAt, f, e);
    }
  }

  const best = new Map(), prev = new Map(), heap = new Heap();
  const K = (f, sg, legs, last) => `${f}:${sg}:${legs}:${last}`;
  const starts = fs != null ? [fs] : [...new Set(segmentsOf(game, from))].filter((v) => v >= 0);
  if (!starts.length) { game.routeCache.set(ckey, null); return null; }
  for (const sg of starts) { const k = K(from, sg, 0, 0); best.set(k, 0); heap.push({ d: 0, f: from, sg, legs: 0, last: 0, k }); }
  let goal = null;
  while (heap.size) {
    const cur = heap.pop();
    if (cur.d > best.get(cur.k)) continue;
    if (cur.f === to && (ts == null || cur.sg === ts) && cur.d > 0) { goal = cur.k; break; }
    const relax = (g, sg, legs, last, cost, segs) => {
      const k = K(g, sg, legs, last), nd = cur.d + cost;
      if (best.has(k) && best.get(k) <= nd) return;
      best.set(k, nd);
      prev.set(k, { from: cur.k, segs });
      heap.push({ d: nd, f: g, sg, legs, last, k });
    };
    // Pedestrian runs (stairs = tag 1, escalators = tag 2), each flight landing on built floor at both ends.
    // A run can't directly follow a run of the same kind.
    for (const [kind, map, max, tag, cost] of [['stairs', stairsAt, MAX_STAIR_RUN, 1, STAIR_COST], ['escalator', escAt, MAX_ESCALATOR_RUN, 2, ESC_COST]]) {
      if (cur.last === tag) continue;
      for (const dir of [1, -1]) {
        const run = (g, sg, n, segs) => {
          if (n > max) return;
          for (const e of map.get(dir > 0 ? g : g - 1) || []) {
            const x = e.x + e.w / 2;
            if (segmentAt(game, g, x) !== sg) continue;
            const sg2 = segmentAt(game, g + dir, x);
            if (sg2 == null) continue;
            const next = segs.concat([{ kind, id: e.id, from: g, to: g + dir, x }]);
            relax(g + dir, sg2, cur.legs, tag, cost * n, next);
            run(g + dir, sg2, n + 1, next);
          }
        };
        run(cur.f, cur.sg, 1, []);
      }
    }
    if (cur.legs < MAX_VEHICLE_LEGS) {
      for (const s of shaftsAt.get(cur.f) || []) {
        const x = s.x + s.w / 2;
        if (segmentAt(game, cur.f, x) !== cur.sg) continue;
        const speed = speedOf(s);
        for (let g = s.floor; g <= s.top; g++) {
          if (g === cur.f || !s.served[g]) continue;
          const sg2 = segmentAt(game, g, x);
          if (sg2 == null) continue;
          relax(g, sg2, cur.legs + 1, 0, ELEV_BASE + load.get(s) + (ELEV_PER_FLOOR * Math.abs(g - cur.f)) / speed,
            [{ kind: 'elev', id: s.id, from: cur.f, to: g, x }]);
        }
      }
    }
  }

  let legs = null;
  if (goal != null) {
    const chunks = [];
    for (let k = goal; best.get(k) !== 0 || prev.has(k);) { const p = prev.get(k); if (!p) break; chunks.push(p.segs); k = p.from; }
    legs = chunks.reverse().flat();
  }
  game.routeCache.set(ckey, legs);
  return legs;
}

export function enqueue(game, agent, shaft, to) {
  const f = agent.floor;
  const dir = to > f ? 'up' : 'down';
  if (!shaft.queues[f]) shaft.queues[f] = { up: [], down: [] };
  shaft.queues[f][dir].push(agent);
  agent.state = 'waiting';
  agent.waitStart = game.tick;
  agent.elevId = shaft.id;
  agent.elevTo = to;
}

// Pull everyone out of a shaft (demolished or reconfigured) and send them on another way.
export function ejectShaft(game, shaft, onlyFloors = null) {
  for (const [f, q] of Object.entries(shaft.queues)) {
    if (onlyFloors && !onlyFloors.has(+f)) continue;
    for (const a of [...q.up, ...q.down]) { a.state = 'walking'; reroute(game, a); }
    q.up.length = 0; q.down.length = 0;
  }
  if (onlyFloors) return;
  for (const car of shaft.cars) {
    for (const a of car.passengers) { a.floor = Math.round(car.floor); a.x = shaft.x + shaft.w / 2; a.state = 'walking'; reroute(game, a); }
    car.passengers = [];
  }
}

export function waitingCount(shaft) {
  let n = 0;
  for (const q of Object.values(shaft.queues)) n += q.up.length + q.down.length;
  return n;
}

export function tickElevators(game) {
  const shafts = [];
  for (const s of game.entities.values()) if (isShaft(s)) {
    shafts.push(s);
    for (const car of s.cars) car.prev = car.floor;
  }
  const minute = game.tick % TICKS_PER_DAY;
  const rushHour = Math.floor(game.tick / TICKS_PER_DAY) % 7 < 5 && minute >= 390 && minute < 570;
  for (let k = 0; k < ELEV_SUBSTEPS; k++) {
    for (const s of shafts) {
      assignCalls(s);
      s.cars.forEach((car, i) => stepCar(game, s, car, i, rushHour));
      // Speed upgrades: each level gives moving cars one extra movement step in four.
      if (k < (s.speedLv || 0)) s.cars.forEach((car, i) => { if (car.moving && !car.door && !car.stopHere) stepCar(game, s, car, i, rushHour); });
    }
  }
  // Optimized Routing: 10% more movement steps, banked fractionally and spent on moving cars.
  for (const s of shafts) {
    if (!s.routing) continue;
    s.routeAcc = (s.routeAcc || 0) + ROUTING.bonus * (ELEV_SUBSTEPS + (s.speedLv || 0));
    while (s.routeAcc >= 1) {
      s.routeAcc -= 1;
      s.cars.forEach((car, i) => { if (car.moving && !car.door && !car.stopHere) stepCar(game, s, car, i, rushHour); });
    }
  }
}

// Group control: each hall call keeps the cars already heading to it (no thrashing), and big queues
// get extra cars, one per car-load waiting.
function assignCalls(s) {
  const cap = capacityOf(s);
  const span = s.top - s.floor + 1;
  const need = new Map();
  for (const key in s.queues) {
    const q = s.queues[key];
    if (q.up.length) need.set(key + ':1', { f: +key, dir: 1, want: Math.ceil(q.up.length / cap) });
    if (q.down.length) need.set(key + ':-1', { f: +key, dir: -1, want: Math.ceil(q.down.length / cap) });
  }
  const have = new Map();
  for (const c of s.cars) {
    const usable = !c.broken && c.passengers.length < cap;
    c.assigned = c.assigned.filter((a) => {
      const k = a.f + ':' + a.dir;
      const n = need.get(k);
      if (!usable || !n || (have.get(k) || 0) >= n.want) return false;
      have.set(k, (have.get(k) || 0) + 1);
      return true;
    });
  }
  for (const [k, n] of need) {
    let missing = n.want - (have.get(k) || 0);
    if (missing <= 0) continue;
    const ranked = [];
    for (const c of s.cars) {
      if (c.broken || c.passengers.length >= cap || c.assigned.some((a) => a.f === n.f && a.dir === n.dir)) continue;
      let cost = Math.abs(c.floor - n.f);
      if (c.dir !== 0) {
        const ahead = (n.f - c.floor) * c.dir >= 0;
        if (!(ahead && c.dir === n.dir)) cost += span * 1.5;
      }
      cost += c.passengers.length * 0.3 + c.assigned.length * 2;
      ranked.push([cost, c]);
    }
    ranked.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < Math.min(missing, ranked.length); i++) ranked[i][1].assigned.push({ f: n.f, dir: n.dir });
  }
}

function queueFor(s, f, dir) {
  const q = s.queues[f];
  if (!q) return null;
  return dir > 0 ? q.up : q.down;
}

function hasTargetsAhead(s, car, f, dir) {
  if (dir === 0) return false;
  for (const a of car.passengers) if ((a.elevTo - f) * dir > 0) return true;
  if (car.passengers.length < capacityOf(s))
    for (const c of car.assigned) if ((c.f - f) * dir > 0) return true;
  return false;
}

function serviceFloor(game, s, car, f) {
  let moved = 0;
  const stay = [];
  for (const a of car.passengers) {
    if (a.elevTo === f) {
      a.floor = f; a.x = s.x + s.w / 2 + (game.rng.next() - 0.5) * 2;
      a.state = 'walking'; a.si++;
      moved++;
    } else stay.push(a);
  }
  car.passengers = stay;

  // Pick a boarding direction: keep going if there is work ahead, otherwise serve whoever waits.
  let dir = car.dir;
  if (!hasTargetsAhead(s, car, f, dir)) {
    const up = queueFor(s, f, 1), down = queueFor(s, f, -1);
    if (dir !== 0 && queueFor(s, f, dir)?.length) { /* keep dir */ }
    else if (up?.length && (!down?.length || up.length >= down.length)) dir = 1;
    else if (down?.length) dir = -1;
    else if (!car.passengers.length) dir = 0;
  }
  const list = dir !== 0 ? queueFor(s, f, dir) : null;
  const cap = capacityOf(s);
  while (list && list.length && car.passengers.length < cap) {
    const a = list.shift();
    if (a.dead || a.state !== 'waiting') continue;
    a.state = 'riding';
    car.passengers.push(a);
    game.stats.today.waitSum += game.tick - a.waitStart;
    game.stats.today.waitCount++;
    moved++;
  }
  car.dir = dir;
  if (moved) { car.door = DOOR_TICKS; car.trips++; }
}

function nearestServed(s, f) {
  for (let d = 0; d <= s.top - s.floor; d++) {
    if (s.served[f - d]) return f - d;
    if (s.served[f + d]) return f + d;
  }
  return null;
}

// Where an idle car should wait: the lobby during the morning rush or when parked there, otherwise spread out.
function parkFloor(s, i, rushHour) {
  const park = s.park || 'spread';
  const lobby = s.served[0] ? 0 : nearestServed(s, s.floor);
  if ((rushHour && s.rush !== false) || park === 'lobby') return lobby;
  if (park === 'spread') {
    const n = s.cars.length;
    return nearestServed(s, s.floor + Math.round(((i + 0.5) / n) * (s.top - s.floor)));
  }
  return null;
}

function stepCar(game, s, car, i, rushHour) {
  if (game.power.offline) { car.moving = false; return; }   // only a total power cut stops the cars
  car.broken = false;
  // Never leave a car parked between floors: settle it on the nearest floor and carry on.
  if (!Number.isInteger(car.floor) && car.dir === 0) car.floor = Math.max(s.floor, Math.min(s.top, Math.round(car.floor)));
  if (car.door > 0) { car.door--; return; }
  const cap = capacityOf(s);
  if (Number.isInteger(car.floor)) {
    const f = car.floor;
    if (car.stopHere) {
      car.stopHere = false;
      serviceFloor(game, s, car, f);
      if (car.door > 0) return;
    }
    const full = car.passengers.length >= cap;
    const hereCall = !full && car.assigned.some((c) => c.f === f && (car.dir === 0 || c.dir === car.dir || !hasTargetsAhead(s, car, f, car.dir)));
    if (hereCall || car.passengers.some((a) => a.elevTo === f)) {
      serviceFloor(game, s, car, f);
      if (car.door > 0) return;
    }
    const targets = car.passengers.map((a) => a.elevTo);
    if (!full) for (const c of car.assigned) if (c.f !== f) targets.push(c.f);
    if (!targets.length) {
      const home = parkFloor(s, i, rushHour);
      if (home == null || home === f) { car.dir = 0; car.moving = false; return; }
      car.dir = Math.sign(home - f);
    } else if (car.dir === 0 || !hasTargetsAhead(s, car, f, car.dir)) {
      let nearest = targets[0];
      for (const t of targets) if (Math.abs(t - f) < Math.abs(nearest - f)) nearest = t;
      car.dir = Math.sign(nearest - f) || 0;
      if (car.dir === 0) return;
    }
  }
  const step = CAR_SPEED * ROOMS[s.type].speed;
  car.floor = Math.max(s.floor, Math.min(s.top, Math.round((car.floor + car.dir * step) * 2) / 2));
  car.moving = true;
  if (Number.isInteger(car.floor)) {
    const f = car.floor;
    const dropOff = car.passengers.some((a) => a.elevTo === f);
    const pickUp = car.passengers.length < cap && car.assigned.some((c) => c.f === f && (c.dir === car.dir || !hasTargetsAhead(s, car, f, car.dir)));
    car.stopHere = dropOff || pickUp;
  }
}
