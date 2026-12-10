// Headless simulation tests. Run with:  ./tests/run.sh   (uses macOS JavaScriptCore `jsc`; any ESM runtime works)
import { Game } from '../src/game.js';
import { buildDemo } from '../src/demo.js';
import { place, checkPlacement, demolish, canDemolish } from '../src/world.js';
import { findRoute } from '../src/transit.js';
import { serialize, deserialize } from '../src/save.js';
import { TICKS_PER_DAY, ROOMS } from '../src/config.js';
import { ignite } from '../src/events.js';
import { computeServices, refreshVenues, parkCars } from '../src/economy.js';

const log = globalThis.print || console.log;
let failures = 0;
function test(name, fn) {
  try { fn(); log(`  ok  ${name}`); }
  catch (e) { failures++; log(`  FAIL ${name}\n       ${e.message}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

test('placement rules', () => {
  const g = new Game('climb', 1);
  assert(!checkPlacement(g, 'office', 1, 10, 9).ok, 'office floating in the air should fail');
  assert(place(g, 'lobby', 0, 10, 40), 'lobby on ground');
  assert(!checkPlacement(g, 'lobby', 3, 10, 5).ok, 'lobby on floor 3 should fail');
  assert(place(g, 'office', 1, 10, 9), 'office on top of lobby');
  assert(!checkPlacement(g, 'office', 1, 15, 9).ok, 'overlap should fail');
  assert(!checkPlacement(g, 'apartment', 2, 5, 12).ok, 'partial support should fail');
  assert(!checkPlacement(g, 'hotel', 2, 10, 6).ok, 'hotel locked at tier 1');
  assert(!canDemolish(g, [...g.entities.values()][0]).ok, 'cannot demolish lobby under an office');
});

test('transit carves through a lobby', () => {
  const g = new Game('climb', 7);
  place(g, 'lobby', 0, 10, 40);
  assert(place(g, 'elevator', 0, 20, 4, 5), 'elevator dropped onto lobby');
  const lobbies = [...g.entities.values()].filter((e) => e.type === 'lobby').map((e) => [e.x, e.w]);
  assert(JSON.stringify(lobbies) === '[[10,10],[24,26]]', 'lobby split into two: ' + JSON.stringify(lobbies));
  assert(place(g, 'stairs', 0, 30, 3), 'stairs dropped onto lobby');
  assert(!checkPlacement(g, 'office', 0, 40, 9).ok, 'rooms still cannot overlap a lobby');
});

test('routing via stairs and elevators', () => {
  const g = new Game('sandbox', 2);
  place(g, 'lobby', 0, 0, 20);
  for (let f = 1; f <= 6; f++) place(g, 'office', f, 0, 9);
  assert(findRoute(g, 0, 3) === null, 'no route without transit');
  for (let f = 0; f <= 1; f++) place(g, 'stairs', f, 20, 3);
  assert(findRoute(g, 0, 2)?.length === 2, 'two flights of stairs');
  place(g, 'elevator', 0, 30, 4, 6);
  const r = findRoute(g, 0, 6);
  assert(r && r.length === 1 && r[0].kind === 'elev', 'single elevator leg to floor 6');
});

test('demo tower simulates 3 days without stuck people', () => {
  const g = buildDemo(new Game('sandbox', 3));
  const startMoney = g.money;
  let maxWaitSeen = 0;
  for (let i = 0; i < TICKS_PER_DAY * 3; i++) {
    g.step();
    if (i % 30 === 0) for (const a of g.agents) if (a.state === 'waiting') maxWaitSeen = Math.max(maxWaitSeen, g.tick - a.waitStart);
  }
  assert(g.population() > 300, `population should be large, got ${g.population()}`);
  assert(Number.isFinite(g.money), 'money is finite');
  assert(g.money !== startMoney, 'money moved');
  assert(maxWaitSeen < 400, `someone waited ${maxWaitSeen} ticks for an elevator`);
  const y = g.stats.yesterday;
  assert(y.waitCount > 200, `elevators carried people (${y.waitCount})`);
  assert(y.visits > 50, `shops and cafés had visitors (${y.visits})`);
  for (const a of g.agents) assert(Number.isFinite(a.x) && Number.isFinite(a.floor), 'agent position finite');
  log(`       pop=${g.population()} money=${Math.round(g.money)} avgWait=${(y.waitSum / y.waitCount).toFixed(1)}min visits=${y.visits} sat=${g.avgSat.toFixed(0)} brownout=${y.brownoutMin}`);
});

test('climb scenario: a small starter tower leases and earns', () => {
  const g = new Game('climb', 4);
  place(g, 'lobby', 0, 20, 60);
  assert(place(g, 'elevator', 0, 80, 4, 8), 'elevator placed');
  for (let f = 1; f <= 8; f++) { place(g, 'office', f, 22, 9); place(g, 'office', f, 31, 9); place(g, 'apartment', f, 44, 12); }
  place(g, 'cafe', 1, 56, 10);
  for (let i = 0; i < TICKS_PER_DAY * 4; i++) g.step();
  const leased = [...g.entities.values()].filter((e) => e.leased).length;
  assert(leased > 10, `rooms should lease, got ${leased}`);
  assert(g.population() > 60, `population ${g.population()}`);
  log(`       leased=${leased} pop=${g.population()} money=${Math.round(g.money)} sat=${g.avgSat.toFixed(0)}`);
});

test('demolishing an elevator with riders reroutes them', () => {
  const g = buildDemo(new Game('sandbox', 5));
  for (let i = 0; i < 200; i++) g.step();
  const shafts = [...g.entities.values()].filter((e) => e.type === 'elevator');
  const top = [...g.entities.values()].filter((e) => e.floor === 15);
  for (const e of top) demolish(g, e);
  const b = shafts.find((s) => s.floor === 0);
  assert(canDemolish(g, b).ok, 'express shaft demolishable once roof is clear');
  demolish(g, b);
  for (let i = 0; i < 600; i++) g.step();
  assert(!g.agents.some((a) => a.elevId === b.id && (a.state === 'waiting' || a.state === 'riding')), 'nobody left inside the removed shaft');
});

test('save and load round trip', () => {
  const g = buildDemo(new Game('sandbox', 6));
  for (let i = 0; i < 500; i++) g.step();
  const g2 = deserialize(serialize(g));
  assert(g2.entities.size === g.entities.size, 'entity count');
  assert(Math.abs(g2.money - g.money) < 1, 'money');
  assert(g2.population() > 0, 'people regenerated');
  for (let i = 0; i < 300; i++) g2.step();
});

// ---------- genre mechanics ----------
const ents = (g, type) => [...g.entities.values()].filter((e) => e.type === type);
const run = (g, n) => { for (let i = 0; i < n; i++) g.step(); };

test('stairs: at most 4 flights in a row; escalators up to 7', () => {
  for (const [type, ok, refused] of [['stairs', 4, 5], ['escalator', 7, 8]]) {
    const g = new Game('sandbox', 10);
    place(g, 'lobby', 0, 0, 30);
    for (let f = 0; f <= 8; f++) assert(place(g, type, f, 10, ROOMS[type].w), `${type} ${f}`);
    assert(findRoute(g, 0, ok)?.length === ok, `${ok} ${type} ok`);
    assert(findRoute(g, 0, refused) === null, `${refused} ${type} in a row refused`);
  }
});

test('express elevators stop only at lobby floors; standard max 30 floors', () => {
  const g = new Game('sandbox', 12);
  place(g, 'lobby', 0, 0, 40);
  assert(!checkPlacement(g, 'elevator', 0, 10, 4, 30).ok, 'standard elevator spanning 31 floors refused');
  for (let f = 1; f <= 30; f++) place(g, f % 15 === 0 ? 'lobby' : 'office', f, 0, f % 15 === 0 ? 40 : 9);
  const ex = place(g, 'express', 0, 20, 6, 30);
  assert(ex, 'express placed');
  const stops = Object.entries(ex.served).filter(([, v]) => v).map(([f]) => +f).sort((a, b) => a - b);
  assert(JSON.stringify(stops) === '[0,15,30]', 'express stops ' + JSON.stringify(stops));
  assert(findRoute(g, 0, 30)?.[0]?.kind === 'elev', 'express used to reach floor 30');
});

test('max 3 vehicles per trip and service elevators are staff-only', () => {
  const g = new Game('sandbox', 13);
  place(g, 'lobby', 0, 0, 60);
  const zones = [[0, 2], [2, 4], [4, 6], [6, 8]];
  zones.forEach(([a, b], i) => {
    const s = place(g, 'elevator', 0, 10 + i * 6, 4, 8);
    for (let f = 0; f <= 8; f++) s.served[f] = f === a || f === b;
  });
  g.routeCache.clear();
  assert(findRoute(g, 0, 6)?.length === 3, 'three elevators ok');
  assert(findRoute(g, 0, 8) === null, 'four vehicles refused');
  const g2 = new Game('sandbox', 14);
  place(g2, 'lobby', 0, 0, 40);
  for (let f = 1; f <= 6; f++) place(g2, 'office', f, 0, 9);
  place(g2, 'service', 0, 10, 4, 6);
  assert(findRoute(g2, 0, 6) === null, 'tenants cannot use service elevator');
  assert(findRoute(g2, 0, 6, true)?.length === 1, 'staff can');
});

test('hotels: pay at checkout, housekeeping cleans, neglect breeds pests', () => {
  for (const withHk of [true, false]) {
    const g = new Game('sandbox', 20);
    place(g, 'lobby', 0, 0, 60);
    place(g, 'elevator', 0, 30, 4, 3);
    for (let f = 1; f <= 3; f++) for (let x = 0; x < 30; x += 6) place(g, 'twin', f, x, 6);
    if (withHk) place(g, 'housekeeping', 1, 34, 6);
    g.market.hotel = 1.8;
    run(g, 1440 * 2);
    const hotelIncome = g.stats.yesterday.byCat.hotel || 0;
    const pests = ents(g, 'twin').filter((e) => e.pests).length;
    assert(hotelIncome > 0, `hotel income yesterday (hk=${withHk}) ${hotelIncome}`);
    if (withHk) assert(pests === 0, `no pests with housekeeping (${pests})`);
    else assert(pests > 0, 'pests appear without housekeeping');
  }
});

test('condos sell once; unhappy owners force a buyback', () => {
  const g = new Game('sandbox', 21);
  place(g, 'lobby', 0, 0, 40);
  place(g, 'elevator', 0, 30, 4, 5);
  for (let f = 1; f <= 5; f++) place(g, 'condo', f, 0, 12);
  g.market.residential = 1.8;
  run(g, 1440);
  const sold = ents(g, 'condo').filter((e) => e.leased);
  assert(sold.length > 0 && (g.stats.yesterday.byCat.condo || 0) > 0, 'condos sold');
  const c = sold[0];
  run(g, 1440 - g.minuteOfDay - 1);
  c.unhappy = 5; c.sat = 0;
  const before = g.money;
  run(g, 2);
  assert(g.stats.yesterday.byCat.buyback < 0 || g.money < before, 'buyback paid');
});

test('fires: security responds; without it the brigade bills you', () => {
  for (const withSec of [true, false]) {
    const g = buildDemo(new Game('sandbox', 22));
    if (!withSec) {
      for (const e of ents(g, 'security')) e.type = 'office';
      for (const a of g.agents) if (a.kind === 'security') a.dead = true;
      refreshVenues(g);
    }
    run(g, 60);
    const room = ents(g, 'apartment').find((e) => e.floor === 10);
    ignite(g, room);
    run(g, 400);
    assert(!room.fire, `fire out (security=${withSec})`);
    const fee = -(g.stats.today.byCat.contractors || 0) - (g.stats.yesterday.byCat.contractors || 0);
    if (withSec) assert(!room.damaged, 'security saved the room');
    else assert(fee >= 60000, 'brigade fee charged');
  }
});

test('VIP critic stays in a suite and files a review', () => {
  const g = buildDemo(new Game('sandbox', 23));
  g.tier = 3;
  run(g, 1440 - g.minuteOfDay + 17 * 60);
  g.vip = { tier: 4, state: 'scheduled' };
  run(g, 120);
  assert(g.vip?.state === 'staying', 'VIP checked in');
  run(g, 1440);
  assert(g.vip === null, 'review filed');
  const reviewed = g.notifications.some((n) => /VIP critic/.test(n.msg) && /review/.test(n.msg));
  assert(reviewed, 'review notification');
});

test('services: demand appears past 800 people and scales with clinics', () => {
  const g = buildDemo(new Game('sandbox', 24));
  run(g, 120);
  computeServices(g);
  const m = g.services.medical;
  assert(m.units === 1, 'one clinic counted once: ' + m.units);
  assert(g.population() < 800 && m.need === 0 && m.coverage === 1, 'no demand below 800 people');
  g._pop = 2000; g._popKey = g.tick * 1e6 + g.agents.length;
  computeServices(g);
  assert(Math.abs(g.services.medical.coverage - 0.5) < 1e-9, 'one clinic covers half of 2,000 people');
});

test('Lobby - 2 FLR spans two floors, supports rooms above and is carved by elevators', () => {
  const g = new Game('climb', 30);
  const l = place(g, 'lobby2', 0, 10, 40);
  assert(l && l.floor === 0 && l.top === 1, 'double lobby spans floors 0–1');
  assert(!checkPlacement(g, 'office', 1, 12, 9).ok, 'floor 1 is taken by the lobby void');
  assert(place(g, 'office', 2, 12, 9), 'rooms sit on top of the double lobby');
  assert(place(g, 'elevator', 0, 30, 4, 4), 'elevator carves through both floors of the lobby');
  const pieces = ents(g, 'lobby2');
  assert(pieces.length === 2 && pieces.every((p) => p.top === 1), 'lobby split into two double-height pieces');
  assert(!checkPlacement(g, 'lobby2', 3, 60, 10).ok, 'only on ground or sky-lobby floors');
  const d = deserialize(serialize(g));
  assert(ents(d, 'lobby2').every((p) => p.top === 1), 'survives save/load');
});

test('parking: square stalls, 5 cars of demand each, filled by people present', () => {
  const g = new Game('sandbox', 31);
  place(g, 'lobby', 0, 0, 60);
  assert(!checkPlacement(g, 'parking', -1, 0, 10).ok, 'width must be whole stalls');
  const deck = place(g, 'parking', -1, 0, 30);
  assert(deck, 'ten-stall deck');
  refreshVenues(g);
  assert(g.stalls === 10, 'stall count ' + g.stalls);
  g._pop = 2000; g._popKey = g.tick * 1e6 + g.agents.length;
  computeServices(g);
  const pk = g.services.parking;
  assert(pk.need === 600 && pk.cap === 50, `600 cars needed, 50 covered (${pk.need}/${pk.cap})`);
  for (let i = 0; i < 40; i++) g.agents.push({ dead: false, state: 'inRoom', kind: 'resident' });
  parkCars(g);
  assert(deck.parked === 3, '40 people × 0.3 = 12 cars → 3 stalls in use, got ' + deck.parked);
});

log(failures ?`\n${failures} test(s) failed` : '\nall tests passed');
