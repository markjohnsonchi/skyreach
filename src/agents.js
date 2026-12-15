// People: daily plans, trips through the building, staff jobs and what happens when they arrive.
import { BASE_TPS, STALL_W, stallsOf, TICKS_PER_DAY, WALK_SPEED, STAIR_TICKS, ESCALATOR_TICKS, WAIT_STRESS_AFTER, ROOMS, isShaft, groupOf, HOUSEKEEPING, SECURITY, MAINTENANCE, cleansPerDay, patrolsPerNight, COMMERCE, COMMERCE_GROUPS, soldOut } from './config.js';
import { findRoute, enqueue, shaftUsable, invalidateRoutes } from './transit.js';
import { bombFound } from './events.js';
import { lobbyExtent } from './world.js';
import { firstOccupied } from './economy.js';

const clamp100 = (v) => Math.max(0, Math.min(100, v));
export const STAFF_KINDS = { maintenance: 'mechanic', housekeeping: 'housekeeper', security: 'security' };
const JOB_FOR = { repair: 'mechanic', maint: 'mechanic', clean: 'housekeeper', fire: 'security', patrol: 'security', bomb: 'security' };
const isStaff = (a) => a.kind === 'mechanic' || a.kind === 'housekeeper' || a.kind === 'security';
// Evening outings on top of the daily meal and shop trip (those are planned separately).
const EVENING = ['restaurant', 'garden', 'spire'];
// Every sim in the tower eats one meal a day at a café or quick-eats counter, and a quarter also want a shop.
export const MEAL_KINDS = ['cafe'];
export const SHOP_SHARE = 0.25;
// Bars & Gaming: 1 in 8 office workers after their shift, 66% of hotel guests, 1 in 5 residents.
export const BAR_SHARE = { worker: 1 / 8, guest: 0.66, resident: 1 / 5 };
// Hotel guests: every one has breakfast at a café or quick-eats counter, and half go out for dinner at a restaurant.
export const GUEST_DINNER_SHARE = 1 / 2;
// Hotel guests who try the slot machines in the evening (a choice of its own, on top of bars, dinner and shops).
export const GUEST_DEN_SHARE = 1 / 4;

// Stress with a cause, so the inspector can say *why* tenants are unhappy.
export function addStress(a, amt, cause) {
  a.stress = clamp100(a.stress + amt);
  a.cmp[cause] = (a.cmp[cause] || 0) + amt;
}
function relax(a, amt) {
  if (a.stress <= 0) return;
  const k = Math.max(0, a.stress - amt) / a.stress;
  a.stress = Math.max(0, a.stress - amt);
  for (const c in a.cmp) a.cmp[c] *= k;
}

export function spawnAgent(game, kind, homeId) {
  const a = {
    id: game.nextAgentId++, kind, homeId, state: 'away', floor: 0, x: 0, face: 1,
    steps: null, si: 0, plan: [], stress: 10, cmp: {}, waitStart: 0,
    purpose: null, targetId: null, destFloor: 0, destX: 0,
    roomId: null, customerOf: null, timer: 0, job: null, dead: false, doomed: false,
    elevId: null, elevTo: null, stairTo: null,
  };
  game.agents.push(a);
  return a;
}

export function schedule(a, item) {
  let i = a.plan.length;
  while (i > 0 && a.plan[i - 1].at > item.at) i--;
  a.plan.splice(i, 0, item);
}

function exitX(game) {
  const ext = lobbyExtent(game);
  if (!ext) return null;
  return game.rng.chance(0.5) ? ext.min + 0.2 : ext.max - 0.2;
}

function buildSteps(legs, finalX) {
  const steps = [];
  for (const leg of legs) {
    steps.push({ t: 'walk', x: leg.x + (leg.kind === 'elev' ? -1.2 : 0) });
    steps.push({ t: leg.kind, id: leg.id, to: leg.to });
  }
  steps.push({ t: 'walk', x: finalX });
  return steps;
}

function leaveRoom(game, a) {
  if (a.customerOf) {
    const room = game.entities.get(a.customerOf);
    if (room) room.customers = Math.max(0, room.customers - 1);
    a.customerOf = null;
  }
  a.roomId = null;
}

// ---------- arriving and leaving by car ----------
// Each parking level is assigned a number of cars by the demand model (parkCars). People arriving while a level
// is under its number drive in: they take a random free stall and step out of their car there instead of
// walking in through the lobby. When they head home they walk back to the car and drive away, freeing the stall.
function slotsOf(d) {
  const n = stallsOf(d);
  if (!d.slots || d.slots.length !== n) d.slots = Array.from({ length: n }, (_, i) => d.slots?.[i] || 0);
  return d.slots;
}
const stallX = (d, i) => d.x + i * STALL_W + STALL_W / 2;
function claimCar(game, a) {
  if (isStaff(a) || a.kind === 'vip') return null;
  const decks = [];
  for (const d of game.entities.values()) {
    if (d.type !== 'parking' || !d.linked || d.damaged) continue;
    const slots = slotsOf(d), used = slots.filter(Boolean).length;
    if (used < (d.parked || 0) && used < slots.length) decks.push(d);
  }
  if (!decks.length) return null;
  const d = game.rng.pick(decks), slots = slotsOf(d);
  const free = slots.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  const i = game.rng.pick(free);
  slots[i] = a.id;
  a.car = { id: d.id, slot: i };
  return { floor: d.floor, x: stallX(d, i) };
}
export function releaseCar(game, a) {
  if (!a.car) return;
  const d = game.entities.get(a.car.id);
  if (d?.slots && d.slots[a.car.slot] === a.id) d.slots[a.car.slot] = 0;
  a.car = null;
}
function carSpot(game, a) {
  const d = a.car && game.entities.get(a.car.id);
  return d && d.type === 'parking' ? { floor: d.floor, x: stallX(d, a.car.slot) } : null;
}

// ---------- arriving and leaving by metro ----------
// With a working Metro Station, a quarter of the people coming and going each day ride the train: they step off
// onto the platform (the station's lower floor) and head back there to leave. Who rides is re-drawn every day.
export const METRO_SHARE = 0.25;
export function metroStation(game) {
  if (game._metro?.tick !== game.tick || game._metro.n !== game.entities.size) {   // looked up once per tick (or after a build)
    let m = null;
    for (const e of game.entities.values()) if (e.type === 'metro') { m = e; break; }
    game._metro = { tick: game.tick, n: game.entities.size, m };
  }
  const e = game._metro.m;
  return e && game.entities.has(e.id) && !e.damaged && !e.fire && e.powered !== false ? e : null;
}
export function ridesMetro(game, a) {
  if (isStaff(a) || a.kind === 'vip') return false;
  const day = Math.floor(game.tick / TICKS_PER_DAY);
  let h = (a.id * 2654435761 + day * 40503) >>> 0;                                  // stable per person per day
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = (h ^ (h >>> 13)) >>> 0;
  return h / 4294967296 < METRO_SHARE;
}
function metroSpot(game, a) {
  const m = ridesMetro(game, a) && metroStation(game);
  if (!m) return null;
  return { floor: m.floor, x: m.x + 2 + game.rng.next() * (m.w - 4) };   // off the train, onto the platform
}

export function sendTo(game, a, purpose, target = null, floorOverride = null) {
  let floor, x;
  if (target) {
    floor = floorOverride ?? target.floor;
    x = target.x + 0.5 + game.rng.next() * Math.max(0, target.w - 1);
  } else {
    const car = purpose === 'leave' ? carSpot(game, a) : null;   // drivers walk back to their car
    const train = purpose === 'leave' && !car ? metroSpot(game, a) : null;   // metro riders head for the concourse
    if (car) { floor = car.floor; x = car.x; }
    else if (train) { floor = train.floor; x = train.x; }
    else { x = exitX(game); if (x == null) return false; floor = 0; }
  }
  if (a.state === 'away') {
    const train = metroSpot(game, a);                           // arriving by train: step off on the concourse
    const arr = train || claimCar(game, a);                     // arriving by car: step out at the stall
    if (arr) { a.floor = arr.floor; a.x = arr.x; }
    else { const ex = exitX(game); if (ex == null) return false; a.floor = 0; a.x = ex; }
  }
  let legs = findRoute(game, a.floor, floor, isStaff(a), a.x, x);
  if (!legs && !a.car && (a.state === 'away' || (purpose === 'leave' && !target)) && metroStation(game)) {
    // The station isn't connected to where they're going: use the lobby instead.
    const ex = exitX(game);
    if (ex == null) return false;
    if (a.state === 'away') { a.floor = 0; a.x = ex; }
    if (purpose === 'leave' && !target) { floor = 0; x = ex; }
    legs = findRoute(game, a.floor, floor, isStaff(a), a.x, x);
  }
  if (!legs && a.car) {
    // The car can't be reached (or the building can't be reached from it): use the lobby instead.
    const ex = exitX(game);
    if (ex == null) return false;
    if (a.state === 'away') { releaseCar(game, a); a.floor = 0; a.x = ex; }
    if (purpose === 'leave' && !target) { releaseCar(game, a); floor = 0; x = ex; }
    legs = findRoute(game, a.floor, floor, isStaff(a), a.x, x);
  }
  if (!legs) { if (a.state === 'away') releaseCar(game, a); return false; }
  leaveRoom(game, a);
  a.steps = buildSteps(legs, x);
  a.si = 0;
  a.state = 'walking';
  a.purpose = purpose;
  a.targetId = target ? target.id : null;
  a.destFloor = floor;
  a.destX = x;
  a.tripStart = game.tick;
  return true;
}

export function reroute(game, a) {
  if (a.dead) return;
  const legs = findRoute(game, a.floor, a.destFloor, isStaff(a), a.x, a.destX);
  if (legs) { a.steps = buildSteps(legs, a.destX); a.si = 0; a.state = 'walking'; return; }
  a.steps = null;
  addStress(a, 15, 'stranded');
  if (a.kind === 'visitor' || a.doomed) { a.dead = true; return; }
  if (a.job) { a.job.assigned = false; a.job = null; }
  a.state = a.floor === 0 && a.purpose === 'leave' ? 'away' : 'inRoom';
  a.roomId = null;
}

export function tickAgents(game) {
  const now = game.tick;
  game._agentIndex = new Map(game.agents.map((a) => [a.id, a]));
  tickReceptions(game);
  for (const a of game.agents) {
    if (a.dead) continue;
    a.px = a.x; a.pf = a.floor;
    switch (a.state) {
      case 'walking': walk(game, a); break;
      case 'stairs': climb(game, a); break;
      case 'waiting':
        if (now - a.waitStart > WAIT_STRESS_AFTER) addStress(a, game.grandLobby?.has(a.floor) ? 0.36 : 0.6, 'wait');
        break;
      case 'riding': break;
      default: idle(game, a, now);
    }
  }
  if (now % 60 === 0) game.agents = game.agents.filter((a) => !a.dead);
}

// Stairs take STAIR_TICKS per flight. Escalators are faster than a tick per flight, so a rider can carry on
// up (or down) several stacked escalators within one tick, using up the remaining time.
// Escalator rides last a fraction of a tick, too quick to see; the renderer replays each one as a short glide
// along the treads (see Renderer.drawEscalatorRides). Not saved; capped so it can't grow if nothing draws it.
function noteRide(game, a, escId, to) {
  const q = (game.escRides ||= []);
  q.push({ id: escId, up: to > a.floor, agentId: a.id, look: a.look || a.kind, stress: a.stress });
  if (q.length > 200) q.splice(0, q.length - 200);
}

function climb(game, a) {
  let left = 1;
  for (;;) {
    const use = Math.min(left, a.timer);
    a.timer -= use; left -= use;
    if (a.timer > 1e-9) return;
    a.floor = a.stairTo; a.si++; a.state = 'walking';
    if (!a.onEscalator || left <= 1e-9) return;
    // Step off and straight onto the next escalator if it starts right here.
    const walkTo = a.steps?.[a.si], next = a.steps?.[a.si + 1];
    if (!walkTo || walkTo.t !== 'walk' || !next || next.t !== 'escalator' || Math.abs(walkTo.x - a.x) > 6 || !game.entities.get(next.id)) return;
    a.x = walkTo.x; a.si++;              // skip the short walk; a.si now points at the next escalator step
    noteRide(game, a, next.id, next.to);
    a.state = 'stairs'; a.timer = ESCALATOR_TICKS; a.stairTo = next.to;
  }
}

function walk(game, a) {
  // A walk step that is already at its target (e.g. between stacked escalators) takes no time.
  while (a.steps?.[a.si]?.t === 'walk' && Math.abs(a.steps[a.si].x - a.x) < 1e-6) a.si++;
  const st = a.steps?.[a.si];
  if (!st) return arrive(game, a);
  if (st.t === 'walk') {
    const dx = st.x - a.x;
    if (Math.abs(dx) <= WALK_SPEED) { a.x = st.x; a.si++; }
    else { a.x += Math.sign(dx) * WALK_SPEED; a.face = Math.sign(dx); }
    return;
  }
  if (st.t === 'stairs' || st.t === 'escalator') {
    if (!game.entities.get(st.id)) return reroute(game, a);
    a.state = 'stairs';
    a.onEscalator = st.t === 'escalator';
    a.timer = a.onEscalator ? ESCALATOR_TICKS : STAIR_TICKS;
    a.stairTo = st.to;
    if (st.t === 'stairs') addStress(a, 1.5, 'stairs');
    else { noteRide(game, a, st.id, st.to); climb(game, a); }   // escalators start moving the moment you step on
    return;
  }
  if (st.t === 'elev') {
    const s = game.entities.get(st.id);
    if (!s || !shaftUsable(s) || !s.served[a.floor] || !s.served[st.to]) return reroute(game, a);
    enqueue(game, a, s, st.to);
  }
}

function arrive(game, a) {
  a.steps = null;
  const now = game.tick;
  const trip = now - a.tripStart;
  if (trip > 25 && !isStaff(a)) addStress(a, (trip - 25) * 0.25, 'commute');
  if (a.purpose === 'leave') {
    releaseCar(game, a);                                        // drove away
    a.state = 'away'; a.floor = 0;
    if (a.kind === 'visitor' || a.kind === 'guest' || a.kind === 'vip' || a.doomed) a.dead = true;
    return;
  }
  if (a.doomed) { a.dead = true; return; }
  const target = a.targetId ? game.entities.get(a.targetId) : null;
  a.state = 'inRoom';
  if (!target) { a.roomId = null; schedule(a, { at: now, act: 'return' }); return; }
  a.roomId = target.id;
  if (a.purpose === 'checkin') { (target.checkin ||= []).push(a.id); a.awaitingCheckin = target.id; a.queuedAt = now; return; }
  if (a.purpose === 'visit') {
    const def = ROOMS[target.type];
    if (def.kind === 'restroom') {
      if (useRestroom(game, target)) { relax(a, 4); schedule(a, { at: now + game.rng.int(3, 7), act: a.afterRestroom ? 'goto' : 'return' }); }
      else { addStress(a, 6, 'restroom'); schedule(a, { at: now + 1, act: a.afterRestroom ? 'goto' : 'return' }); }
      a.afterRestroom = null;
      return;
    }
    if (def.kind === 'commercial') {
      if (soldOut(target)) {
        // Sold out for the day while they were on their way: try another in the same category, else it's a shortage.
        const alt = altVenue(game, groupOf(target.type), target);
        if (alt && sendTo(game, a, 'visit', alt)) return;
        addStress(a, 6, 'turnedAway');
        game.stats.today.turnedAway++;
        recordShortage(game, groupOf(target.type));
        schedule(a, { at: now + 1, act: 'return' });
      } else if (isOpen(game, target) && target.powered && target.watered !== false && !target.fire && !target.damaged && target.customers < def.capacity) {
        target.customers++;
        target.servedToday = (target.servedToday || 0) + 1;
        a.customerOf = target.id;
        const spend = def.spend * (0.7 + game.rng.next() * 0.6) * (COMMERCE.salesMult[groupOf(target.type)] || 1);   // cafés, restaurants and shops: +50%; bars +65%
        game.earn('sales', spend);
        target.revenueToday += spend;
        game.stats.today.visits++;
        relax(a, 8);
        schedule(a, { at: now + game.rng.int(20, def.noisy ? 120 : 50), act: 'return' });
      } else {
        addStress(a, 6, 'turnedAway');
        game.stats.today.turnedAway++;
        schedule(a, { at: now + 1, act: 'return' });
      }
    } else {
      relax(a, 12);
      schedule(a, { at: now + game.rng.int(30, 90), act: 'return' });
    }
  } else if (a.purpose === 'job') {
    const t = a.job?.type;
    schedule(a, { at: now + (t === 'repair' ? 90 : t === 'fire' ? 15 : t === 'patrol' || t === 'bomb' ? 8 : t === 'maint' ? 20 : target.pests ? 60 : 25), act: 'finishJob' });
  }
}

export function isOpen(game, room) {
  const def = ROOMS[room.type];
  if (!def.open) return true;
  const hour = (game.tick % TICKS_PER_DAY) / 60;
  return hour >= def.open[0] && hour < def.open[1];
}

function idle(game, a, now) {
  if (a.state === 'away') relax(a, 0.08);
  else {
    const room = a.roomId ? game.entities.get(a.roomId) : null;
    if (room && !room.powered) addStress(a, 0.15, 'power');
    else if (room?.pests) addStress(a, 0.1, 'pests');
    else relax(a, 0.04);
  }
  if (isStaff(a) && !a.job && !a.plan.length && !a.doomed) {
    if (a.roomId === a.homeId && a.state === 'inRoom') {
      takeJob(game, a, now);
      if (a.state !== 'inRoom') return;
    } else if ((a.state === 'away' || a.state === 'inRoom') && now % 15 === a.id % 15) {
      // Staff who couldn't reach their base yet (or finished a job elsewhere) keep trying:
      // take a job from where they are, or head back to base.
      takeJob(game, a, now);
      if (!a.job) goHome(game, a);
      if (a.state !== 'inRoom' && a.state !== 'away') return;
    }
  }
  const next = a.plan[0];
  if (!next || next.at > now) return;
  a.plan.shift();
  doAction(game, a, next);
}

function goHome(game, a) {
  const home = a.homeId ? game.entities.get(a.homeId) : null;
  if (!home) { leaveBuilding(game, a); return; }
  if (a.roomId === home.id && a.state === 'inRoom') return;
  if (!sendTo(game, a, 'home', home)) addStress(a, 5, 'stranded');
}

function leaveBuilding(game, a) {
  const transient = a.kind === 'visitor' || a.kind === 'guest' || a.kind === 'vip' || a.doomed;
  if (a.state === 'away') { if (transient) a.dead = true; return; }
  if (!sendTo(game, a, 'leave')) {
    if (transient) a.dead = true;
    else addStress(a, 5, 'stranded');
  }
}

// ---------- hotel check-in ----------
// Guests check in at a reception desk before going to their room. Each receptionist serves one guest at a time
// for CHECKIN_TICKS (2 seconds at normal speed); everyone else waits in a line beside the desk, getting stressed
// (and less satisfied with their stay) if the wait drags on, just like an elevator queue.
export const CHECKIN_TICKS = 2 * BASE_TPS;
// Online Prearrival (a one-time reception upgrade): every guest's check-in takes 0.5 s less (1.5 s).
export const PREARRIVAL = { cost: 40000, saveTicks: 0.5 * BASE_TPS };
export const checkinTicks = (game) => CHECKIN_TICKS - (game.prearrival ? PREARRIVAL.saveTicks : 0);

function pickReception(game, a) {
  const home = game.entities.get(a.homeId);
  let best = null, bd = Infinity;
  for (const e of game.entities.values()) {
    if (ROOMS[e.type].kind !== 'reception' || e.powered === false || e.accessible === false || e.damaged || e.fire) continue;
    const d = Math.abs(e.floor - (home?.floor ?? 0)) * 10 + (e.checkin?.length || 0);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function leaveQueue(game, a) {
  const rec = game.entities.get(a.awaitingCheckin);
  if (rec?.checkin) rec.checkin = rec.checkin.filter((id) => id !== a.id);
  a.awaitingCheckin = null; a.checkinUntil = null; a.queuedAt = null;
}

function tickReceptions(game) {
  const now = game.tick;
  for (const e of game.entities.values()) {
    if (ROOMS[e.type].kind !== 'reception' || !e.checkin?.length) continue;
    const byId = game._agentIndex;
    e.checkin = e.checkin.filter((id) => { const a = byId.get(id); return a && !a.dead && a.awaitingCheckin === e.id; });
    const desks = Math.max(1, e.staffCount ?? ROOMS[e.type].staff);
    for (let k = 0; k < e.checkin.length; k++) {
      const a = byId.get(e.checkin[k]);
      a.floor = e.floor;
      if (k < desks) {
        a.x = e.x + e.w * (0.3 + (0.4 * (k + 0.5)) / desks);                     // at the desk
        if (a.checkinUntil == null) a.checkinUntil = now + checkinTicks(game);
      } else {
        if (now - a.queuedAt > WAIT_STRESS_AFTER) addStress(a, 0.6, 'wait');      // waiting too long in line
        // Waiting in line between the desk and the room's left wall; a long line bunches into a crowd.
        const j = k - desks, cap = Math.max(1, Math.floor((e.w * 0.27 - 0.4) / 0.5));
        a.x = Math.max(e.x + 0.3, e.x + e.w * 0.27 - ((j % cap) + 1) * 0.5 - Math.floor(j / cap) * 0.22);
      }
    }
    for (const id of e.checkin.slice(0, desks)) {
      const a = byId.get(id);
      if (now >= a.checkinUntil) { leaveQueue(game, a); a.checkedIn = true; goHome(game, a); }
    }
  }
}

function doAction(game, a, item) {
  if (a.awaitingCheckin) {
    // Still in the check-in line: only checking out (giving up) jumps the queue; anything else waits.
    if (item.act === 'checkout') leaveQueue(game, a);
    else { schedule(a, { ...item, at: game.tick + 20 }); return; }
  }
  switch (item.act) {
    case 'checkin': {
      const rec = pickReception(game, a);
      if (!rec || !sendTo(game, a, 'checkin', rec)) goHome(game, a);
      break;
    }
    case 'goto': goHome(game, a); break;
    case 'leave': leaveBuilding(game, a); break;
    case 'restroom': {
      if (a.state === 'away') break;          // already gone home for the day
      const t = pickVenue(game, a, ['restroom']);
      if (!t) { addStress(a, 6, 'restroom'); break; }
      if (!sendTo(game, a, 'visit', t)) addStress(a, 4, 'restroom');
      else a.afterRestroom = a.homeId;
      break;
    }
    case 'visit': {
      const t = item.target ? game.entities.get(item.target) : pickVenue(game, a, item.kinds);
      if (!t || !sendTo(game, a, 'visit', t)) { if (a.kind === 'visitor') a.dead = true; }
      break;
    }
    case 'return':
      if (a.kind === 'visitor') {
        if (a.wantsRestroom) {
          a.wantsRestroom = false;
          const t = pickVenue(game, a, ['restroom']);
          if (t && sendTo(game, a, 'visit', t)) break;
        }
        leaveBuilding(game, a);
      } else goHome(game, a);
      break;
    case 'checkout': {
      const room = game.entities.get(a.homeId);
      if (room && room.guests > 0 && --room.guests === 0) checkoutRoom(game, room);
      leaveBuilding(game, a);
      break;
    }
    case 'vipCheckout': {
      const room = game.entities.get(a.homeId);
      if (room) checkoutRoom(game, room);
      a.vipDone = true;
      leaveBuilding(game, a);
      break;
    }
    case 'finishJob': finishJob(game, a); break;
  }
}

// Guests pay on the way out, then the room needs housekeeping before it can be let again.
function checkoutRoom(game, room) {
  const def = ROOMS[room.type];
  if (room.nightly) { game.earn('hotel', room.nightly); room.revenueToday += room.nightly; room.nightly = 0; }
  room.guests = 0;
  room.leased = false;
  if (def.kind === 'hotel') { room.dirty = true; room.dirtySince = game.tick; game.addJob('clean', room.id); }
}

// One use of a restroom. At its daily capacity it closes ("full") until housekeeping cleans it.
export function useRestroom(game, room) {
  const cap = ROOMS[room.type].uses || 50;
  if (room.full || room.overdue || room.watered === false || room.powered === false || room.damaged) return false;
  room.uses = (room.uses || 0) + 1;
  if (room.uses >= cap) {
    room.full = true;
    if (!room.dirty) { room.dirty = true; room.dirtySince = game.tick; game.addJob('clean', room.id); }
    if (!(game.tick - (game.restroomNoteAt ?? -Infinity) < 60)) {
      game.restroomNoteAt = game.tick;
      game.notify(`A restroom on floor ${room.floor} hit ${cap} uses and is closed until housekeeping cleans it.`, 'warn');
    }
  }
  return true;
}

export const groupUnlocked = (game, g) => Object.values(ROOMS).some((d) => d.group === g && (d.tier || 1) <= game.tier);

// A sim wanted a shop, café or restaurant and every one in that category had sold out for the day.
export function recordShortage(game, group) {
  if (!COMMERCE_GROUPS.includes(group)) return;
  if (game.tier < (COMMERCE.fromTier[group] || 0)) return;   // shops only count once the tower reaches Tier 3
  const s = ((game.commerce ||= {})[group] ||= { short: false, unmetToday: 0, notifiedDay: -1 });
  s.unmetToday++;
  s.short = true;
  const day = Math.floor(game.tick / TICKS_PER_DAY);
  if (s.notifiedDay !== day) { s.notifiedDay = day; game.notify(`Not enough ${COMMERCE.labels[group]} to meet demand.`, 'warn'); }
}

// An open venue in the same category that can still serve today, if any (nearest floor first).
export function altVenue(game, group, near) {
  let best = null;
  for (const v of game.venues) {
    if (groupOf(v.type) !== group || soldOut(v) || !v.powered || v.watered === false || !v.accessible || v.fire || v.damaged || !isOpen(game, v)) continue;
    if (!best || Math.abs(v.floor - near.floor) < Math.abs(best.floor - near.floor)) best = v;
  }
  return best;
}

export function pickVenue(game, a, kinds) {
  const open = game.venues.filter((v) => (kinds.includes(v.type) || kinds.includes(groupOf(v.type))) && v.powered && v.watered !== false && v.accessible && !v.fire && !v.damaged && isOpen(game, v) && !(v.type === 'restroom' && (v.full || v.overdue)));
  const options = open.filter((v) => !soldOut(v));
  // Everything open in the category has served its daily maximum: that's unmet demand.
  if (!options.length && open.length) for (const g of new Set(open.map((v) => groupOf(v.type)))) recordShortage(game, g);
  // A category the player could build but hasn't (or every one is wrecked) leaves its demand unmet too.
  if (!options.length && !open.length) for (const g of kinds) {
    if (!COMMERCE_GROUPS.includes(g) || !groupUnlocked(game, g)) continue;
    if (!game.venues.some((v) => groupOf(v.type) === g && !v.damaged)) recordShortage(game, g);
  }
  if (!options.length) return null;
  options.sort((p, q) => Math.abs(p.floor - a.floor) - Math.abs(q.floor - a.floor));
  return options[Math.floor(game.rng.next() * Math.min(3, options.length))];
}

export function planDay(game, a) {
  const r = game.rng;
  const day = Math.floor(game.tick / TICKS_PER_DAY);
  const base = day * TICKS_PER_DAY;
  const weekday = day % 7 < 5;
  const home = game.entities.get(a.homeId);
  if (!home) return;
  const p = [];
  if (a.kind === 'worker') {
    const flex = ROOMS[home.type].flex;
    if (flex ? r.chance(weekday ? 0.85 : 0.25) : weekday) {
      const arrive = base + (flex ? r.int(450, 720) : r.int(450, 570));
      p.push({ at: arrive, act: 'goto' });
      p.push({ at: arrive + r.int(60, 360), act: 'restroom' });   // once a working day
      p.push({ at: base + r.int(705, 780), act: 'visit', kinds: MEAL_KINDS });                 // lunch, every working day
      if (r.chance(SHOP_SHARE)) p.push({ at: base + r.int(790, 850), act: 'visit', kinds: ['shop'] });   // a shop on the way back
      if (r.chance(0.1)) p.push({ at: base + r.int(840, 930), act: 'visit', kinds: ['garden'] });
      if (r.chance(0.12)) p.push({ at: base + r.int(600, 960), act: 'visit', kinds: ['bank', 'printshop'] });   // an errand during the working day
      const late = r.chance(0.15);
      if (late) p.push({ at: base + r.int(1080, 1140), act: 'visit', kinds: ['restaurant'] });
      const off = base + (flex ? r.int(900, 1260) : late ? r.int(1200, 1320) : r.int(1005, 1110));
      if (r.chance(BAR_SHARE.worker)) {   // a drink after the shift, then home
        p.push({ at: off, act: 'visit', kinds: ['bar'] });
        p.push({ at: off + r.int(60, 120), act: 'leave' });
      } else p.push({ at: off, act: 'leave' });
    }
  } else if (a.kind === 'resident') {
    if (r.chance(weekday ? 0.75 : 0.45)) {
      const out = weekday ? r.int(450, 540) : r.int(600, 840);
      p.push({ at: base + Math.max(420, out - r.int(40, 60)), act: 'visit', kinds: MEAL_KINDS });   // breakfast before heading out
      p.push({ at: base + out, act: 'leave' });
      p.push({ at: base + (weekday ? r.int(840, 1140) : out + r.int(120, 360)), act: 'goto' });
    } else p.push({ at: base + r.int(690, 810), act: 'visit', kinds: MEAL_KINDS });                // home all day: lunch downstairs
    if (r.chance(SHOP_SHARE)) p.push({ at: base + r.int(1150, 1170), act: 'visit', kinds: ['shop'] });  // a shop before closing
    if (r.chance(BAR_SHARE.resident)) p.push({ at: base + r.int(1200, 1320), act: 'visit', kinds: ['bar'] });   // a night out downstairs
    if (r.chance(weekday ? 0.3 : 0.5)) p.push({ at: base + r.int(1080, 1290), act: 'visit', kinds: EVENING });
  } else return;
  p.sort((x, y) => x.at - y.at);
  a.plan = p.filter((i) => i.at >= game.tick);
}

export function spawnTenants(game, room) {
  const def = ROOMS[room.type];
  if (!def.occupants) return;
  const kind = def.kind === 'office' ? 'worker' : 'resident';
  for (let i = 0; i < def.occupants; i++) {
    const a = spawnAgent(game, kind, room.id);
    if (def.casual) a.look = 'resident';   // co-workers dress like residents, not in office suits
    planDay(game, a);
    if (kind === 'resident') schedule(a, { at: game.tick + game.rng.int(5, 150), act: 'goto' });
  }
}

export function spawnGuests(game, room) {
  const r = game.rng;
  const def = ROOMS[room.type];
  const n = def.occupants === 1 ? 1 : r.int(Math.max(1, def.occupants - 1), def.occupants);
  room.guests = n;
  const base = Math.floor(game.tick / TICKS_PER_DAY) * TICKS_PER_DAY;
  for (let i = 0; i < n; i++) {
    const a = spawnAgent(game, 'guest', room.id);
    a.plan = [{ at: game.tick + r.int(0, 60), act: 'checkin' }];   // the front desk first, then the room
    if (r.chance(GUEST_DINNER_SHARE)) schedule(a, { at: Math.max(game.tick + 90, base + r.int(1110, 1190)), act: 'visit', kinds: ['restaurant'] });   // dinner, before any bar
    if (r.chance(BAR_SHARE.guest)) schedule(a, { at: Math.max(game.tick + 100, base + r.int(1200, 1350)), act: 'visit', kinds: ['bar'] });
    if (r.chance(SHOP_SHARE)) schedule(a, { at: Math.max(game.tick + 75, base + r.int(1110, 1170)), act: 'visit', kinds: ['shop'] });
    if (r.chance(GUEST_DEN_SHARE)) schedule(a, { at: Math.max(game.tick + 110, base + r.int(1260, 1380)), act: 'visit', kinds: ['gamblingden'] });   // a flutter on the slots
    const out = base + TICKS_PER_DAY + r.int(390, 660);
    schedule(a, { at: Math.max(base + TICKS_PER_DAY + 380, out - r.int(45, 70)), act: 'visit', kinds: MEAL_KINDS });   // breakfast before checkout
    schedule(a, { at: out, act: 'checkout' });
  }
}

export function spawnVip(game, suite) {
  const r = game.rng;
  const base = Math.floor(game.tick / TICKS_PER_DAY) * TICKS_PER_DAY;
  suite.leased = true; firstOccupied(game, suite);
  suite.guests = 1;
  const a = spawnAgent(game, 'vip', suite.id);
  a.stress = 0;
  a.plan = [
    { at: game.tick, act: 'goto' },
    { at: base + r.int(1170, 1230), act: 'visit', kinds: ['restaurant', 'eventhall', 'cafe'] },
    { at: base + TICKS_PER_DAY + r.int(480, 570), act: 'vipCheckout' },
  ];
  return a;
}

export function spawnVisitor(game, venue) {
  const a = spawnAgent(game, 'visitor', null);
  a.plan = [{ at: game.tick, act: 'visit', target: venue.id }];
  if (game.rng.chance(0.3)) a.wantsRestroom = true;   // some shoppers and diners use a restroom before leaving
}

export const staffCount = (hub) => hub.staffCount ?? ROOMS[hub.type].staff;

export function spawnStaff(game, hub, n = staffCount(hub)) {
  const def = ROOMS[hub.type];
  if (!STAFF_KINDS[def.kind]) return;   // e.g. receptionists stay behind their desk
  for (let i = 0; i < n; i++) {
    const a = spawnAgent(game, STAFF_KINDS[def.kind], hub.id);
    a.plan = [{ at: game.tick + i * 4, act: 'goto' }];
  }
}

// Hire or let go of one staff member at a hub (housekeeping: 2 to 6).
export function hireStaff(game, hub) {
  const def = ROOMS[hub.type];
  if (!def.maxStaff || staffCount(hub) >= def.maxStaff) return false;
  hub.staffCount = staffCount(hub) + 1;
  // Taking a room to a staff level it has not had before counts as an upgrade: one skill point.
  if (hub.staffCount > (hub.staffPeak || def.staff || 0)) { hub.staffPeak = hub.staffCount; game.points = (game.points || 0) + 1; }
  spawnStaff(game, hub, 1);
  return true;
}

export function dismissStaff(game, hub) {
  const def = ROOMS[hub.type];
  if (staffCount(hub) <= def.staff) return false;
  if (!STAFF_KINDS[def.kind]) { hub.staffCount = staffCount(hub) - 1; return true; }
  const team = game.agents.filter((a) => !a.dead && !a.doomed && a.homeId === hub.id);
  const a = team.find((m) => !m.job) || team[team.length - 1];
  if (!a) return false;
  if (a.job) { a.job.assigned = false; a.job = null; }
  a.doomed = true;
  if (a.state === 'inRoom' || a.state === 'away') { leaveRoom(game, a); a.dead = true; }
  else a.plan = [];
  hub.staffCount = staffCount(hub) - 1;
  return true;
}

// Fire: anyone inside heads for the exit.
export function evacuate(game, room) {
  for (const a of game.agents) {
    if (a.dead || a.state !== 'inRoom' || a.roomId !== room.id || isStaff(a)) continue;
    addStress(a, 20, 'fire');
    a.plan = a.plan.filter((i) => i.act !== 'return');
    leaveBuilding(game, a);
  }
}

// Put an agent straight into a room (used when loading a save).
export function placeAgent(game, a, room) {
  a.state = 'inRoom'; a.roomId = room.id; a.floor = room.floor;
  a.x = room.x + 0.5 + game.rng.next() * Math.max(0, room.w - 1);
}

function takeJob(game, a, now) {
  const hour = (now % TICKS_PER_DAY) / 60;
  if (a.kind === 'housekeeper') {
    // Works nights (22:00–08:00) and days (10:00–18:00); at most 10 rooms per housekeeper per working day,
    // which starts with the night shift at 22:00.
    const H = HOUSEKEEPING, day = Math.floor(now / TICKS_PER_DAY);
    const night = hour >= H.nightStart || hour < H.nightEnd;
    if (!night && (hour < H.dayStart || hour >= H.dayEnd)) return;
    const workday = hour >= H.nightStart ? day : day - 1;
    if (a.shift !== workday) { a.shift = workday; a.cleaned = 0; }
    if (a.cleaned >= cleansPerDay(game)) return;
    // Housekeeping can't clean without water at its base.
    if (game.entities.get(a.homeId)?.watered === false) return;
  }
  let want = Object.keys(JOB_FOR).filter((t) => JOB_FOR[t] === a.kind);
  if (a.kind === 'mechanic') {
    // Mechanics work 08:00–18:00 and service up to 10 units a day.
    if (hour < MAINTENANCE.start || hour >= MAINTENANCE.end) return;
    const day = Math.floor(now / TICKS_PER_DAY);
    if (a.workDay !== day) { a.workDay = day; a.maintained = 0; }
    if (a.maintained >= MAINTENANCE.perDay) return;
  }
  if (a.kind === 'security') {
    // Fires any time; patrols only on the night round, at most 10 per officer per night.
    const day = Math.floor(now / TICKS_PER_DAY);
    const night = hour >= SECURITY.nightStart || hour < SECURITY.nightEnd;
    const round = hour >= SECURITY.nightStart ? day : day - 1;
    if (a.round !== round) { a.round = round; a.patrols = 0; }
    if (!night || a.patrols >= patrolsPerNight(game)) want = want.filter((t) => t !== 'patrol');
  }
  // Every free staff member takes their own job, so a whole team works in parallel. Jobs that just
  // proved unreachable cool off for a while instead of blocking everyone who would try them first.
  const jobs = game.jobs.filter((j) => !j.assigned && want.includes(j.type) && !(j.retryAt > now));
  if (!jobs.length) return;
  // Fires first; otherwise the nearest job (staff are physically limited, so spreading hubs out matters).
  jobs.sort((p, q) => (q.type === 'bomb') - (p.type === 'bomb') || (q.type === 'fire') - (p.type === 'fire') || Math.abs(floorOfJob(game, p) - a.floor) - Math.abs(floorOfJob(game, q) - a.floor));
  for (const job of jobs.slice(0, 6)) {
    const target = game.entities.get(job.targetId);
    if (!target || (job.type === 'clean' && !target.dirty) || (job.type === 'patrol' && !target.patrolDue) || (job.type === 'maint' && !target.maintDue)) { game.jobs.splice(game.jobs.indexOf(job), 1); continue; }
    if (sendTo(game, a, 'job', target, floorOfJob(game, job))) { job.assigned = true; a.job = job; return; }
    job.fails = (job.fails || 0) + 1;
    job.retryAt = now + 60;
  }
}

function floorOfJob(game, job) {
  const t = game.entities.get(job.targetId);
  if (!t) return 0;
  return isShaft(t) ? (t.floor <= 0 && t.top >= 0 ? 0 : t.floor) : t.floor;
}

function finishJob(game, a) {
  const job = a.job;
  a.job = null;
  if (job) {
    const target = game.entities.get(job.targetId);
    if (target) {
      if (job.type === 'clean') { target.dirty = false; target.pests = false; target.overdue = false; target.missedNights = 0; target.uses = 0; target.full = false; a.cleaned = (a.cleaned || 0) + 1; }
      else if (job.type === 'maint') { target.maintDue = false; target.lastMaint = game.tick; a.maintained = (a.maintained || 0) + 1; }
      else if (job.type === 'patrol') { target.patrolDue = false; target.unsecured = false; a.patrols = (a.patrols || 0) + 1; if (target.bomb) bombFound(game, target, 'security'); }
      else if (job.type === 'bomb') bombFound(game, target, 'security');
      else if (job.type === 'fire') {
        if (target.fire) { target.fire = false; game.notify(`Security put out the fire on floor ${target.floor}.`, 'good'); }
      } else if (job.type === 'repair') {
        const car = target.cars[job.car];
        if (car) { car.broken = false; car.trips = 0; }
        invalidateRoutes(game);
        game.notify(`Elevator on floors ${target.floor}–${target.top} repaired by maintenance.`, 'good');
      }
    }
    const i = game.jobs.indexOf(job);
    if (i >= 0) game.jobs.splice(i, 1);
  }
  // Housekeepers go straight on to the next room on their list while their shift lasts.
  if ((a.kind === 'housekeeper' || a.kind === 'security' || a.kind === 'mechanic') && !a.doomed) { takeJob(game, a, game.tick); if (a.job) return; }
  goHome(game, a);
}

export function evictRoom(game, room) {
  for (const a of game.agents) {
    if (a.dead) continue;
    if (a.homeId === room.id) {
      if (a.job) { a.job.assigned = false; a.job = null; }
      if (a.state === 'inRoom' || a.state === 'away') { leaveRoom(game, a); a.dead = true; }
      else a.doomed = true;
    } else if (a.roomId === room.id && a.state === 'inRoom') {
      leaveRoom(game, a);
      a.plan = a.plan.filter((i) => i.act !== 'return');
      schedule(a, { at: game.tick, act: 'return' });
    }
  }
  room.leased = false;
  room.guests = 0;
  room.customers = 0;
}

export function occupantsOf(game, room) {
  return game.agents.filter((a) => !a.dead && a.homeId === room.id);
}
