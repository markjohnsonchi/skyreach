// Vertical transport: route planning across stairs, escalators and elevators, plus the elevator car controller.
import {
  ROOMS, CAR_SPEED, DOOR_TICKS, ELEV_SUBSTEPS, SKY_LOBBY_EVERY, TICKS_PER_DAY,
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
// Car speed multiplier: the shaft type's base speed, +25% per purchased speed upgrade.
export const speedOf = (s) => ROOMS[s.type].speed * (1 + 0.25 * (s.speedLv || 0));

// Express cars only open their doors at lobby floors (ground, sky lobbies) and in the basement.
export function canStop(s, f) {
  return ROOMS[s.type].etype !== 'express' || f <= 0 || f % SKY_LOBBY_EVERY === 0;
}

export function defaultServed(type, lo, hi) {
  const served = {};
  const probe = { type };
  for (let f = lo; f <= hi; f++) served[f] = canStop(probe, f);
  return served;
}

const STAIR_COST = 10;
const ESC_COST = 0.8;   // per flight: 50% quicker than an elevator's 1.2 per floor, and no waiting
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

// Shortest trip under the genre's walking rules: at most 3 flights of stairs or 5 escalators in a row,
// and at most 3 vehicles (2 transfers) per trip. `staff` may also use service elevators.
// Returns [{kind: 'stairs'|'escalator'|'elev', id, from, to, x}] or null.
export function findRoute(game, from, to, staff = false) {
  if (from === to) return [];
  if (game.tick - (game.routeStamp ?? -Infinity) >= ROUTE_TTL) { game.routeCache.clear(); game.routeStamp = game.tick; }
  const ckey = from + '|' + to + (staff ? 's' : '');
  if (game.routeCache.has(ckey)) return game.routeCache.get(ckey);

  const stairsAt = new Map(), escAt = new Map(), shaftsAt = new Map(), load = new Map();
  for (const e of game.entities.values()) {
    if (e.type === 'stairs') { if (!stairsAt.has(e.floor)) stairsAt.set(e.floor, e); }
    else if (e.type === 'escalator') { if (!escAt.has(e.floor)) escAt.set(e.floor, e); }
    else if (isShaft(e) && shaftUsable(e) && (staff || !ROOMS[e.type].staffOnly)) {
      load.set(e, (waitingCount(e) * CONGESTION) / e.cars.filter((c) => !c.broken).length);
      for (let f = e.floor; f <= e.top; f++) if (e.served[f]) {
        if (!shaftsAt.has(f)) shaftsAt.set(f, []);
        shaftsAt.get(f).push(e);
      }
    }
  }

  const K = (f, legs, last) => ((f + 500) * 4 + legs) * 3 + last;
  const best = new Map();
  const prev = new Map();
  const heap = new Heap();
  const start = K(from, 0, 0);
  best.set(start, 0);
  heap.push({ d: 0, f: from, legs: 0, last: 0, k: start });
  let goal = null;
  while (heap.size) {
    const cur = heap.pop();
    if (cur.d > best.get(cur.k)) continue;
    if (cur.f === to) { goal = cur.k; break; }
    const relax = (g, legs, last, cost, segs) => {
      const k = K(g, legs, last);
      const nd = cur.d + cost;
      if (best.has(k) && best.get(k) <= nd) return;
      best.set(k, nd);
      prev.set(k, { from: cur.k, segs });
      heap.push({ d: nd, f: g, legs, last, k });
    };
    // Pedestrian runs (stairs = tag 1, escalators = tag 2). A run can't directly follow a run of the same kind.
    for (const [kind, map, max, tag, cost] of [['stairs', stairsAt, MAX_STAIR_RUN, 1, STAIR_COST], ['escalator', escAt, MAX_ESCALATOR_RUN, 2, ESC_COST]]) {
      if (cur.last === tag) continue;
      for (const dir of [1, -1]) {
        const segs = [];
        let g = cur.f;
        for (let n = 1; n <= max; n++) {
          const e = map.get(dir > 0 ? g : g - 1);
          if (!e) break;
          segs.push({ kind, id: e.id, from: g, to: g + dir, x: e.x + e.w / 2 });
          g += dir;
          relax(g, cur.legs, tag, cost * n, segs.slice());
        }
      }
    }
    if (cur.legs < MAX_VEHICLE_LEGS) {
      for (const s of shaftsAt.get(cur.f) || []) {
        const speed = speedOf(s);
        for (let g = s.floor; g <= s.top; g++) {
          if (g === cur.f || !s.served[g]) continue;
          relax(g, cur.legs + 1, 0, ELEV_BASE + load.get(s) + (ELEV_PER_FLOOR * Math.abs(g - cur.f)) / speed,
            [{ kind: 'elev', id: s.id, from: cur.f, to: g, x: s.x + s.w / 2 }]);
        }
      }
    }
  }

  let legs = null;
  if (goal != null) {
    const chunks = [];
    for (let k = goal; k !== start;) { const p = prev.get(k); chunks.push(p.segs); k = p.from; }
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
