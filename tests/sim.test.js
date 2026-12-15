// Headless simulation tests. Run with:  ./tests/run.sh   (uses macOS JavaScriptCore `jsc`; any ESM runtime works)
import { Game } from '../src/game.js';
import { buildDemo } from '../src/demo.js';
import { towerValue, place, checkPlacement, demolishRefund, demolish, demolishTile, canDemolish, entityAt, expandLot, cellAt, checkShrink, shrinkShaft } from '../src/world.js';
import { findRoute, speedOf } from '../src/transit.js';
import { serialize, deserialize } from '../src/save.js';
import { needsPatrol, satPointsPerHour, loanQuote, SKILLS, cleansPerDay, patrolsPerNight, dailyCapOf, solarOutput, POWER, LAND, FLIPPABLE, telecomRackCount, TICKS_PER_DAY, ROOMS, TIERS, UTILITY_UPGRADE, shuttleCutAt } from '../src/config.js';
import { ignite, startBombThreat, respondToThreat, disasterGap, BOMB } from '../src/events.js';
import { pickVenue, ridesMetro, metroStation, sendTo, staffCount, hireStaff, dismissStaff, useRestroom, spawnTenants, planDay, spawnGuests, CHECKIN_TICKS, PREARRIVAL, GUEST_DEN_SHARE } from '../src/agents.js';
import { hotelTierBoost, ballroomBookingChance, denCrime, mayorGiftDue, payMayorGift, challengeProgress, acceptChallenge, declineChallenge, takeLoan, payOffLoan, taxEstimate, checkSolvency, parkingDemand, streetDemand, computeDemand, demandSatFactor, daily, tickPower, computeServices, refreshVenues, parkCars, decorNear, hourly, mailStatus, mailAssignments, tierProgress, checkTier, firstOccupied, hotelBoost, satBreakdown, commerceBreakdown } from '../src/economy.js';

const log = globalThis.print || console.log;
let failures = 0;
function test(name, fn) {
  try { fn(); log(`  ok  ${name}`); }
  catch (e) { failures++; log(`  FAIL ${name}\n       ${e.message}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// Critical utilities under a lobby that starts at x: a substation and a water pump room in the basement.
// Fill the empty cells of [x0, x1) on floor f with blank floor, so people can walk across (floors bottom-up).
function corridor(g, f, x0, x1) {
  let s = -1;
  for (let x = x0; x <= x1; x++) {
    const empty = x < x1 && !cellAt(g, f, x);
    if (empty && s < 0) s = x;
    if (!empty && s >= 0) { place(g, 'floorpanel', f, s, x - s, f, { free: true }); s = -1; }
  }
}
function utilities(g, x) { assert(place(g, 'substation', -1, x, 12) && place(g, 'pump', -1, x + 12, 12), 'utilities placed'); }

test('placement rules', () => {
  const g = new Game('climb', 1);
  assert(!checkPlacement(g, 'office', 1, 10, 9).ok, 'office floating in the air should fail');
  assert(place(g, 'lobby', 0, 10, 40), 'lobby on ground');
  assert(!checkPlacement(g, 'lobby', 3, 10, 5).ok, 'lobby on floor 3 should fail');
  assert(place(g, 'office', 1, 10, 9), 'office on top of lobby');
  assert(!checkPlacement(g, 'office', 1, 15, 9).ok, 'overlap should fail');
  assert(!checkPlacement(g, 'apartment', 2, 5, 12).ok, 'partial support should fail');
  assert(!checkPlacement(g, 'twin', 2, 10, 6).ok, 'twin rooms locked at tier 1');
  assert(checkPlacement(g, 'hotel', 2, 10, 4).reason !== checkPlacement(g, 'twin', 2, 10, 6).reason, 'single rooms are not tier-locked');
  assert(canDemolish(g, [...g.entities.values()][0]).ok, 'rooms can be demolished even with something on top (they leave blank floor)');
});

test('blank floor: corridor, built over, bulldozed tile by tile; demolished rooms leave blank floor', () => {
  const g = new Game('sandbox', 64);
  place(g, 'lobby', 0, 0, 40);
  utilities(g, 0);
  const fl = place(g, 'floorpanel', 1, 0, 30);
  assert(fl && fl.w === 30, 'a 30-wide blank floor');
  // Bulldoze one tile in the middle: the tiles either side stay.
  assert(demolishTile(g, fl, 10), 'remove one tile');
  const floors = () => [...g.entities.values()].filter((e) => e.type === 'floorpanel').filter((e) => e.floor === 1).map((e) => [e.x, e.w]).sort((a, b) => a[0] - b[0]);
  assert(JSON.stringify(floors()) === '[[0,10],[11,19]]', 'split around the removed tile: ' + JSON.stringify(floors()));
  // A room placed over blank floor replaces just the tiles it covers.
  const off = place(g, 'office', 1, 12, 9);
  assert(off, 'office built over blank floor');
  assert(JSON.stringify(floors()) === '[[0,10],[11,1],[21,9]]', 'floor kept outside the office: ' + JSON.stringify(floors()));
  // Demolishing a room turns its footprint back into blank floor (merging with neighbours), even with a room above.
  place(g, 'floorpanel', 2, 12, 9);
  place(g, 'office', 2, 12, 9);
  assert(demolish(g, off), 'demolish the office under another office');
  assert(JSON.stringify(floors()) === '[[0,10],[11,19]]', 'office footprint became floor and merged: ' + JSON.stringify(floors()));
  assert(cellAt(g, 1, 15) && [...g.entities.values()].filter((e) => e.type === 'office').length === 1, 'the office above is still supported');
  // A floor tile with a room on top cannot be pulled out from under it.
  const under = entityAt(g, 1, 15);
  assert(!demolishTile(g, under, 15), 'tile under a room stays');
  // Floors replace each other: a planter walk laid over part of the blank floor takes those tiles over.
  assert(place(g, 'decorplants', 1, 0, 3), 'a decorative floor can be laid over blank floor');
  assert(entityAt(g, 1, 1).type === 'decorplants' && entityAt(g, 1, 4).type === 'floorpanel', 'only the covered tiles change');
  assert(place(g, 'floorpanel', 1, 0, 3) && entityAt(g, 1, 1).type === 'floorpanel', 'and blank floor can go back over it');
});

test('elevators run in front of rooms without breaking up the floor', () => {
  const g = new Game('climb', 7);
  place(g, 'lobby', 0, 10, 40);
  const el = place(g, 'elevator', 0, 20, 4, 5);
  assert(el, 'elevator dropped onto lobby');
  const lobbies = [...g.entities.values()].filter((e) => e.type === 'lobby').map((e) => [e.x, e.w]);
  assert(JSON.stringify(lobbies) === '[[10,40]]', 'lobby stays whole behind the elevator: ' + JSON.stringify(lobbies));
  assert(place(g, 'office', 1, 18, 9), 'a room can be built behind the shaft on an upper floor');
  assert(entityAt(g, 1, 21) === el, 'clicking the shaft selects the elevator, not the room behind');
  assert(!checkPlacement(g, 'elevator', 0, 22, 4, 3).ok, 'elevators cannot overlap each other');
  assert(!checkPlacement(g, 'stairs', 1, 21, 4).ok, 'stairs cannot overlap a shaft');
  assert(demolish(g, el) && [...g.entities.values()].filter((e) => e.type === 'office').length === 1, 'removing the elevator leaves the room behind it');
  assert(place(g, 'stairs', 0, 30, 4), 'stairs dropped onto lobby');
  assert(!checkPlacement(g, 'office', 0, 40, 9).ok, 'rooms still cannot overlap a lobby');
});

test('routing via stairs and elevators', () => {
  const g = new Game('sandbox', 2);
  place(g, 'lobby', 0, 0, 20);
  for (let f = 1; f <= 6; f++) place(g, 'office', f, 0, 9);
  assert(findRoute(g, 0, 3) === null, 'no route without transit');
  for (let f = 0; f <= 1; f++) assert(place(g, 'stairs', f, 3, 4), `stairs in front of floor ${f}`);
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
  utilities(g, 20);
  assert(place(g, 'elevator', 0, 80, 4, 8), 'elevator placed');
  for (let f = 1; f <= 8; f++) { place(g, 'office', f, 22, 9); place(g, 'office', f, 31, 9); place(g, 'apartment', f, 44, 12); }
  // Basic services keep tenants (and so demand for new leases) happy.
  assert(place(g, 'mailroom', 1, 56, 12, 1, { free: true }) && place(g, 'housekeeping', 1, 68, 10, 1, { free: true }), 'services placed');
  for (let f = 1; f <= 8; f++) corridor(g, f, 22, 84);   // floor out to the elevator
  for (let i = 0; i < TICKS_PER_DAY * 4; i++) g.step();
  const leased = [...g.entities.values()].filter((e) => e.leased).length;
  assert(leased > 10, `rooms should lease, got ${leased}`);
  assert(g.population() > 45, `population ${g.population()}`);   // fewer rooms fit the starting budget as prices rise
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

test('utilities: no substation means no power; pumps supply water at any height, up to capacity', () => {
  const g = new Game('sandbox', 41);
  place(g, 'lobby', 0, 0, 60);
  const el = place(g, 'elevator', 0, 50, 4, 20);
  for (let f = 1; f <= 40; f++) place(g, 'apartment', f, 0, 12);
  run(g, 20);
  assert(g.power.offline && ents(g, 'lobby')[0].powered === false, 'no substation: lobby unpowered');
  el.cars[0].passengers.push({ id: -1, elevTo: 10, state: 'riding', si: 0, floor: 0, x: 0 });
  const f0 = el.cars[0].floor; run(g, 20);
  assert(el.cars[0].floor === f0, 'elevators stop without power');
  assert(ents(g, 'apartment').every((a) => a.watered === false), 'no pump: every home is dry');
  assert(!checkPlacement(g, 'substation', 3, 20, 8).ok, 'substation must be ground floor or basement');
  place(g, 'substation', -1, 10, 12);
  place(g, 'pump', -1, 22, 12);
  run(g, 20);
  assert(!g.power.offline && ents(g, 'lobby')[0].powered, 'substation restores power');
  const apts = ents(g, 'apartment');
  assert(apts.every((a) => a.watered), `a basement pump reaches every floor, up to 40 (${apts.filter((a) => a.watered).length})`);
  for (let f = 1; f <= 29; f++) { place(g, 'apartment', f, 12, 12); place(g, 'apartment', f, 24, 12); }
  run(g, 20);
  assert(g.water.served === 60 && g.water.dry === 38, `one pump serves 60 rooms (${g.water.served}/${g.water.users})`);
  place(g, 'pump', -1, 34, 12);
  run(g, 20);
  assert(g.water.served === 98 && g.water.dry === 0, `two pumps serve every home (${g.water.served})`);
  for (let i = 0; i < 24; i++) run(g, 60);
  assert(apts.every((a) => !a.leased || a.watered), 'dry homes never lease');
});

test('housekeeping: nightly cleans, 10 rooms per housekeeper per day, hire 2→6', () => {
  const g = new Game('sandbox', 51);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  const hk = place(g, 'housekeeping', 0, 50, 6) || place(g, 'housekeeping', 1, 50, 6);
  place(g, 'elevator', 0, 40, 4, 4);
  const offices = [];
  for (let f = 1; f <= 4; f++) for (let x = 0; x + 9 <= 36; x += 9) offices.push(place(g, 'office', f, x, 9));
  const wc = place(g, 'restroom', 1, 44, 6);
  for (const o of offices) o.leased = true;   // 16 offices + 1 restroom = 17 nightly cleans
  assert(hk && staffCount(hk) === 2, 'housekeeping starts with 2');
  assert(!dismissStaff(g, hk), 'cannot go below 2');
  const until = (h) => { do g.step(); while (g.minuteOfDay !== h * 60 + 1); };
  until(22);
  assert(offices.every((o) => o.dirty) && wc.dirty, 'every occupied unit and restroom needs a nightly clean');
  until(8);
  const cleaned = g.agents.filter((a) => a.kind === 'housekeeper').reduce((n, a) => n + (a.cleaned || 0), 0);
  assert(cleaned <= 20 && cleaned > 0, `2 housekeepers clean at most 20 rooms a shift (${cleaned})`);
  for (let i = 0; i < 4; i++) assert(hireStaff(g, hk), 'hire');
  assert(!hireStaff(g, hk) && staffCount(hk) === 6, 'max 6 housekeepers');
  assert(g.agents.filter((a) => !a.dead && a.kind === 'housekeeper').length === 6, 'six housekeeper agents');
  until(22); until(8);
  assert(offices.every((o) => !o.overdue) && !wc.overdue, '6 housekeepers keep up with 17 rooms');
  // Restrooms that miss their clean close until cleaned.
  wc.dirty = true; wc.overdue = true;
  assert(dismissStaff(g, hk) && staffCount(hk) === 5, 'let one go');
});

test('floor panels: blank fill, decor at double cost lifts rooms within 20 units', () => {
  const g = new Game('sandbox', 61);
  place(g, 'lobby', 0, 0, 90);
  const blank = checkPlacement(g, 'floorpanel', 1, 0, 10), deco = checkPlacement(g, 'decorart', 1, 0, 10);
  assert(blank.ok && deco.cost === blank.cost * 2, `decor costs double (${blank.cost} vs ${deco.cost})`);
  const fp = place(g, 'floorpanel', 1, 0, 30);
  assert(fp && place(g, 'office', 2, 0, 9), 'blank floor supports rooms above');
  assert(place(g, 'elevator', 0, 10, 4, 3), 'elevators carve through floor panels');
  const near = place(g, 'office', 1, 40, 9), far = place(g, 'office', 1, 75, 9);
  const d = place(g, 'decorplants', 1, 30, 5);   // spans 30–35: 40 is 5 away, 75 is 40 away
  assert(d && decorNear(g, near) && !decorNear(g, far), 'range is 20 units either side');
  assert(!decorNear(g, place(g, 'office', 2, 40, 9)), 'only on the same floor');
  for (const o of [near, far]) { o.leased = true; o.sat = 70; }
  for (let i = 0; i < 48; i++) hourly(g);
  assert(near.sat > far.sat + 3, `decorated office is happier (${near.sat.toFixed(1)} vs ${far.sat.toFixed(1)})`);
});

test('housekeepers all work at once; an unreachable room never blocks the team', () => {
  const g = new Game('sandbox', 52);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  place(g, 'elevator', 0, 30, 4, 6);
  const hk = place(g, 'housekeeping', 1, 34, 6);
  for (let f = 1; f <= 6; f++) for (let x = 0; x + 9 <= 27; x += 9) { const o = place(g, 'office', f, x, 9); if (o) o.leased = true; }
  const stuck = place(g, 'cafe', -1, 36, 10);           // the elevator doesn't reach the basement
  while (g.minuteOfDay !== 14 * 60) g.step();
  while (hireStaff(g, hk));
  while (g.minuteOfDay !== 22 * 60 + 1) g.step();
  stuck.dirty = true; g.addJob('clean', stuck.id);       // force the worst case: an unreachable job nearest the team
  let maxBusy = 0, idleWithWork = 0;
  for (let i = 0; i < 180; i++) {
    g.step();
    const team = g.agents.filter((a) => !a.dead && a.kind === 'housekeeper');
    maxBusy = Math.max(maxBusy, team.filter((a) => a.job).length);
    const reachable = g.jobs.filter((j) => j.type === 'clean' && !j.assigned && j.targetId !== stuck.id).length;
    if (reachable && team.some((a) => !a.job && a.state === 'inRoom' && a.roomId === hk.id)) idleWithWork++;
  }
  assert(maxBusy === 6, `all six housekeepers clean at the same time (max ${maxBusy})`);
  assert(idleWithWork < 5, `nobody idles at base while reachable rooms wait (${idleWithWork} ticks)`);
});

test('lobbies laid next to a lobby extend it instead of starting a new one', () => {
  const g = new Game('sandbox', 71);
  const a = place(g, 'lobby', 0, 10, 10);
  assert(place(g, 'lobby', 0, 20, 5) === a && a.w === 15, 'extends to the right');
  assert(place(g, 'lobby', 0, 4, 6) === a && a.x === 4 && a.w === 21, 'extends to the left');
  place(g, 'lobby', 0, 30, 5);                                   // separate, with a gap
  assert(ents(g, 'lobby').length === 2, 'a gap keeps lobbies apart');
  assert(place(g, 'lobby', 0, 25, 5) === a && a.w === 31 && ents(g, 'lobby').length === 1, 'filling the gap joins both into one');
  place(g, 'lobby2', 0, 40, 8);
  assert(ents(g, 'lobby').length === 1 && ents(g, 'lobby2').length === 1, 'different lobby types stay separate');
  place(g, 'elevator', 0, 14, 4, 3);
  assert(ents(g, 'lobby').length === 1, 'an elevator no longer splits a lobby');
  assert(ROOMS.substation.w === 12 && ROOMS.pump.w === 12 && ROOMS.security.w === 12 && ROOMS.housekeeping.w === 10 && ROOMS.ramp.w === 16 && ROOMS.cowork.w === 18 && ROOMS.datacenter.w === 18, 'room widths');
});

test('land: buy 12 units on either side for $250,000; buying left shifts the tower intact', () => {
  const g = buildDemo(new Game('sandbox', 81));
  run(g, 120);
  const w0 = g.lotWidth, m0 = g.money;
  const before = [...g.entities.values()].map((e) => [e.id, e.x]);
  const agentX = g.agents.filter((a) => !a.dead).map((a) => [a, a.x, a.destX]);
  const routeBefore = findRoute(g, 0, 10);
  assert(expandLot(g, 'left') && g.lotWidth === w0 + 12 && g.money === m0 - 250000, 'left purchase widens and charges');
  assert(before.every(([id, x]) => g.entities.get(id).x === x + 12), 'everything shifts 12 right');
  assert(agentX.every(([a, x, d]) => a.x === x + 12 && a.destX === d + 12), 'people move with the building');
  for (const e of g.entities.values()) if (!e.cars && !['stairs', 'escalator'].includes(e.type)) assert(cellAt(g, e.floor, e.x) === e.id, 'grid matches entities after the shift');
  assert(findRoute(g, 0, 10)?.length === routeBefore?.length, 'routes still work');
  const m1 = g.money;
  assert(expandLot(g, 'right') && g.lotWidth === w0 + 24, 'right purchase widens');
  assert(m1 - g.money === 350000, `the second purchase costs $100,000 more (${m1 - g.money})`);
  assert(place(g, 'floorpanel', 0, g.lotWidth - 5, 5) || checkPlacement(g, 'office', 0, g.lotWidth - 9, 9).reason !== 'Outside the lot', 'new land is buildable');
  run(g, 600);
  assert(g.population() > 200, 'tower keeps running');
  const c = new Game('crunch', 82);
  assert(!expandLot(c, 'right'), 'Downtown Crunch keeps its fixed lot');
  // Maximum width 284: keep buying; the last purchase is trimmed to land exactly on it.
  g.money = 1e10;
  while (expandLot(g, 'right'));
  assert(g.lotWidth === 284 && LAND.maxWidth === 284, `lot tops out at exactly 284 units (${g.lotWidth})`);
});

test('telecom: Office Suite LG, Co-work and Data Centers need the data network', () => {
  const g = new Game('sandbox', 83);
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 0);
  place(g, 'elevator', 0, 70, 4, 3);
  const lg = place(g, 'officelg', 1, 0, 12), cw = place(g, 'cowork', 1, 12, 18), plain = place(g, 'office', 1, 30, 9);
  run(g, 30);
  assert(lg.connected === false && cw.connected === false && plain.connected === undefined, 'no telecom room: business units offline, plain offices unaffected');
  for (let i = 0; i < 48; i++) hourly(g);
  assert(!lg.leased && !cw.leased, 'offline units never lease');
  assert(!checkPlacement(g, 'telecom', 2, 40, 8).ok, 'telecom room is ground floor or basement only');
  assert(place(g, 'telecom', -1, 24, 8), 'telecom room built');
  run(g, 30);
  assert(lg.connected && cw.connected && g.data.served === 2, 'telecom connects them');
  assert(ROOMS.telecom.serves === 60, 'one telecom room serves 60 units');
});

test('parking ramps: first on −1, then straight down; spaces link through each other', () => {
  const g = new Game('sandbox', 91);
  place(g, 'lobby', 0, 0, 120);
  utilities(g, 96);
  const W = ROOMS.ramp.w;   // 16
  assert(!checkPlacement(g, 'ramp', -2, 0, W).ok, 'no ramp on −2 without one above');
  assert(checkPlacement(g, 'ramp', -1, 0, W).cost === 120000, 'the first ramp costs $120,000');
  const r1 = place(g, 'ramp', -1, 0, W);
  assert(r1, 'first ramp on −1');
  assert(checkPlacement(g, 'ramp', -2, 0, W).cost === 60000, 'each additional ramp costs half');
  assert(!checkPlacement(g, 'ramp', -2, 8, W).ok, 'deeper ramps must be directly below');
  const a = place(g, 'parking', -1, 16, 9), b = place(g, 'parking', -1, 25, 9), lone = place(g, 'parking', -1, 40, 9);
  place(g, 'floorpanel', -1, 49, 16);
  const r2 = place(g, 'ramp', -2, 0, W);
  assert(r2, 'second ramp directly under the first');
  const deep = place(g, 'parking', -2, 16, 12);
  refreshVenues(g);
  assert(a.linked && b.linked, 'spaces link to the ramp directly or through other spaces');
  assert(!lone.linked, 'a space with a gap to the ramp is not linked');
  assert(deep.linked && r2.linked, 'the lower level works through the ramp stack');
  assert(g.stalls === 3 + 3 + 4, `only linked stalls count (${g.stalls})`);
  for (let i = 0; i < 40; i++) g.agents.push({ dead: false, state: 'inRoom', kind: 'resident' });
  parkCars(g);
  assert(lone.parked === 0, 'unlinked spaces stay empty');
  assert(ROOMS.parking.name === 'Parking Space', 'renamed');
  // A ramp below a ramp opens its level: another ramp there, linked by spaces, gives access and leads further down.
  const r3 = place(g, 'ramp', -2, 40, W);
  assert(r3, 'a second ramp anywhere on a level a ramp already reaches');
  assert(place(g, 'parking', -2, 56, 3), 'space beside the second ramp');
  refreshVenues(g);
  assert(!r3.linked, 'not yet connected: a gap of open floor between it and the spaces');
  assert(g.entities.get(cellAt(g, -1, 34))?.type === 'floorpanel', 'the 6-unit gap on −1 was bridged with blank floor automatically');
  assert(place(g, 'parking', -2, 28, 12), 'connecting spaces placed');
  refreshVenues(g);
  assert(!lone.linked, 'plain floor panels do not carry parking access');
  assert(r3.linked, 'linked through the spaces to the ramp from above');
  const r4 = place(g, 'ramp', -3, 40, W);
  const deeper = place(g, 'parking', -3, 56, 3);
  refreshVenues(g);
  assert(r4 && r4.linked && deeper.linked, 'the ramp below the second ramp carries the network down');
  assert(!checkPlacement(g, 'ramp', -4, 0, W).ok, 'a level no ramp reaches still needs a ramp above');
});

test('parking fees: neither fee changes demand; $10 costs every home, hotel room and office 2 satisfaction, $15 costs 5', () => {
  const day = (fee) => {
    const g = buildDemo(new Game('sandbox', 92));
    g.parkingFee = fee;
    while (g.minuteOfDay !== 12 * 60) g.step();
    const stalls = g.stalls;
    g.stalls = 9999; g.parkedPeak = 0; parkCars(g);           // uncapped: how many cars want to park
    const peak = g.parkedPeak;
    g.stalls = stalls; g.parkedPeak = 0; parkCars(g);
    while (g.minuteOfDay !== 1) g.step();     // midnight: fees are charged
    const off = [...g.entities.values()].find((e) => e.leased && ROOMS[e.type].kind === 'office');
    return { g, peak, y: g.parkingYesterday, reasons: (off.satNeg || []).map(([r]) => r) };
  };
  const free = day(0), five = day(5), ten = day(10), fifteen = day(15);
  assert(free.y.income === 0 && free.y.cars > 0, 'free parking earns nothing');
  assert(five.y.income === 5 * five.y.cars && five.y.cars > 0, `$5 × cars (${five.y.cars} cars, $${five.y.income})`);
  assert(ten.y.income === 10 * ten.y.cars, '$10 × cars');
  assert(ten.peak === five.peak, `$10 no longer turns cars away (${ten.peak} vs ${five.peak})`);
  computeServices(five.g); computeServices(ten.g);
  assert(ten.g.services.parking.need === five.g.services.parking.need, 'same parking demand');
  const tenHit = [...ten.g.entities.values()].filter((e) => e.leased || ROOMS[e.type].kind === 'hotel').flatMap((e) => (e.satNeg || []).filter(([r]) => r === 'Parking fees').map(([, v]) => v));
  assert(tenHit.length && tenHit.every((v) => v === 2), 'the $10 fee costs 2 satisfaction');
  assert(fifteen.y.income === 15 * fifteen.y.cars && fifteen.peak === five.peak, '$15 × cars, same demand');
  const hit15 = [...fifteen.g.entities.values()].filter((e) => e.leased || ROOMS[e.type].kind === 'hotel').flatMap((e) => (e.satNeg || []).filter(([r]) => r === 'Parking fees').map(([, v]) => v));
  assert(hit15.length && hit15.every((v) => v === 5), 'the $15 fee costs 5 satisfaction');
  assert(ten.reasons.includes('Parking fees') && !five.reasons.includes('Parking fees'), 'only the $10 fee upsets tenants');
  assert(five.g.stats.yesterday.byCat.parking === five.y.income || five.g.stats.today.byCat.parking === five.y.income, 'booked as parking income');
});

test('elevators never get stuck: no breakdowns, and a car caught between floors recovers', () => {
  const g = buildDemo(new Game('sandbox', 7));
  for (let i = 0; i < 1440 * 2; i++) g.step();
  for (const s of ents(g, 'elevator')) assert(s.cars.every((c) => !c.broken), 'no broken cars while there is power');
  const s = ents(g, 'elevator')[0], car = s.cars[0];
  car.floor = 6.5; car.dir = 0; car.door = 0; car.passengers = [];
  car.assigned = [{ f: 9, dir: -1 }];
  run(g, 30);
  assert(Number.isInteger(car.floor) || car.dir !== 0, `car recovered from mid-floor (now at ${car.floor})`);
  let maxW = 0;
  for (let i = 0; i < 1440; i++) { g.step(); if (i % 10 === 0) for (const a of g.agents) if (a.state === 'waiting') maxW = Math.max(maxW, g.tick - a.waitStart); }
  assert(maxW < 60, `nobody waits an hour for an elevator (max ${maxW} min)`);
});

test('housekeepers who could not reach their room at first still start cleaning', () => {
  const g = new Game('sandbox', 53);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  const offices = [];
  for (let f = 1; f <= 4; f++) for (let x = 0; x + 9 <= 27; x += 9) offices.push(place(g, 'office', f, x, 9));
  for (const o of offices) o.leased = true;
  place(g, 'floorpanel', 1, 27, 20);
  const hk = place(g, 'housekeeping', 2, 30, 10);        // no elevator yet: the first two can't get there
  run(g, 30);
  assert(place(g, 'elevator', 0, 50, 4, 4), 'elevator added later');
  while (g.minuteOfDay !== 22 * 60) g.step();             // through a whole night shift
  while (g.minuteOfDay !== 8 * 60) g.step();
  const team = g.agents.filter((a) => !a.dead && a.kind === 'housekeeper' && a.homeId === hk.id);
  assert(team.length === 2 && team.every((a) => (a.cleaned || 0) > 0), `both original housekeepers cleaned (${team.map((a) => a.cleaned || 0)})`);
  assert(team.every((a) => a.cleaned <= 10), 'at most 10 rooms each per day');
});

test('restrooms: 50 uses then closed until housekeeping cleans; workers go once a day', () => {
  const g = new Game('sandbox', 54);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  place(g, 'elevator', 0, 50, 4, 3);
  const wc = place(g, 'restroom', 1, 0, 6);
  for (let f = 1; f <= 3; f++) corridor(g, f, 0, 54);
  run(g, 20);
  for (let i = 0; i < 49; i++) assert(useRestroom(g, wc), 'use ' + i);
  assert(!wc.full && useRestroom(g, wc) && wc.full, 'the 50th use closes it');
  assert(!useRestroom(g, wc), 'closed restrooms cannot be used');
  assert(wc.dirty && g.jobs.some((j) => j.type === 'clean' && j.targetId === wc.id), 'and it calls housekeeping');
  const hk = place(g, 'housekeeping', 1, 20, 10);
  while (g.minuteOfDay !== 10 * 60) g.step();
  run(g, 240);
  assert(!wc.full && (wc.uses || 0) < 50, 'cleaned: open again with its count reset');
  // Every worker plans one restroom trip on a working day.
  const off = place(g, 'office', 1, 6, 9);
  off.leased = true; spawnTenants(g, off);
  const workers = g.agents.filter((a) => a.homeId === off.id);
  for (const a of workers) { a.plan = []; planDay(g, a); }
  while (g.minuteOfDay !== 0) g.step();
  while (Math.floor(g.tick / TICKS_PER_DAY) % 7 >= 5) run(g, TICKS_PER_DAY);   // make sure it's a weekday
  for (const a of workers) planDay(g, a);
  assert(workers.every((a) => a.plan.filter((p) => p.act === 'restroom').length === 1), 'one restroom trip per worker per working day');
  void hk;
});

test('security: 2 officers (up to 6) patrol every leased space nightly, 30 each', () => {
  const g = new Game('sandbox', 55);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  place(g, 'elevator', 0, 50, 4, 12);
  const offices = [];
  for (let f = 1; f <= 12; f++) for (let x = 0; x + 9 <= 36; x += 9) offices.push(place(g, 'office', f, x, 9));
  for (const o of offices) o.leased = true;                     // 48 spaces to patrol
  const sec = place(g, 'security', 1, 38, 10);
  for (let f = 1; f <= 12; f++) corridor(g, f, 0, 54);
  assert(sec && staffCount(sec) === 2 && !dismissStaff(g, sec), 'starts with 2 officers, never fewer');
  const until = (h) => { do g.step(); while (g.minuteOfDay !== h * 60 + 1); };
  until(22);
  assert(offices.every((o) => o.patrolDue), 'every leased space needs a patrol at 22:00');
  until(6);
  const team = g.agents.filter((a) => !a.dead && a.kind === 'security');
  const done = team.reduce((n, a) => n + (a.patrols || 0), 0);
  assert(done > 30 && done <= 60 && team.every((a) => (a.patrols || 0) <= 30), `2 officers patrol up to 30 each (${team.map((a) => a.patrols || 0)})`);
  assert(offices.filter((o) => o.unsecured).length === 48 - done, 'missed spaces are flagged');
  for (let i = 0; i < 4; i++) assert(hireStaff(g, sec), 'hire');
  assert(!hireStaff(g, sec) && staffCount(sec) === 6, 'max 6 officers');
  until(22); until(6);
  assert(offices.every((o) => !o.unsecured), 'six officers cover all forty-eight');
});

test('office suites rotate through four designs as they are placed', () => {
  const g = new Game('sandbox', 56);
  place(g, 'lobby', 0, 0, 60);
  const looks = [];
  for (let x = 0; x + 9 <= 54; x += 9) looks.push(place(g, 'office', 1, x, 9)?.look);          // six suites
  looks.push(place(g, 'officelg', 2, 0, 12)?.look);                                            // LG shares the rotation
  const placed = looks.filter((l) => l != null);
  assert(placed.length === 7 && placed.every((l, i) => l === i % 4), `looks rotate 0,1,2,3,0… (${looks})`);
  const back = deserialize(serialize(g));
  assert([...back.entities.values()].filter((e) => e.look != null).length === placed.length && back.officeLook === g.officeLook, 'designs survive save/load');
});

test('utility upgrades: up to four, each +50% capacity for 24% of the price', () => {
  const g = new Game('sandbox', 57);
  place(g, 'lobby', 0, 0, 90);
  const sub = place(g, 'substation', -1, 0, 12), pump = place(g, 'pump', -1, 12, 12), tel = place(g, 'telecom', -1, 24, 10);
  for (let f = 1; f <= 20; f++) { place(g, 'apartment', f, 40, 12); place(g, 'apartment', f, 52, 12); place(g, 'apartment', f, 64, 12); place(g, 'officelg', f, 76, 12); }
  run(g, 20);
  assert(g.power.substationCap === 400 && g.water.cap === 60 && g.data.cap === 60, 'base capacities');
  for (const e of [sub, pump, tel]) e.upgraded = true;
  run(g, 20);
  assert(g.power.substationCap === 600, `substation 600 kW (${g.power.substationCap})`);
  assert(g.water.cap === 90 && g.water.served === 60, `pump serves 90 rooms (${g.water.served}/${g.water.cap})`);
  assert(g.data.cap === 90 && g.data.served === 20, `telecom supplies 90 units (${g.data.served}/${g.data.cap})`);
  for (const e of [sub, pump, tel]) { delete e.upgraded; e.upgrades = 2; }
  run(g, 20);
  assert(g.power.substationCap === 800 && g.water.cap === 120 && g.data.cap === 120, `second upgrade: 800 kW, 120 rooms, 120 units (${g.power.substationCap}/${g.water.cap}/${g.data.cap})`);
  for (const e of [sub, pump, tel]) e.upgrades = 4;
  run(g, 20);
  assert(g.power.substationCap === 1200 && g.water.cap === 180 && g.data.cap === 180, `fourth upgrade: 1200 kW, 180 rooms, 180 units (${g.power.substationCap}/${g.water.cap}/${g.data.cap})`);
  assert(UTILITY_UPGRADE.costRate === 0.24 && UTILITY_UPGRADE.capStep === 0.5 && UTILITY_UPGRADE.max === 4, 'four upgrades, each 24% of the price for +50%');
  assert(ROOMS.telecom.serves === 60, 'telecom base capacity 60');
  const back = deserialize(serialize(g));
  assert([...back.entities.values()].filter((e) => e.upgrades === 4).length === 3, 'upgrades survive save/load');
});

test('shuttle stop: beside the B1 ramp only; cuts parking demand 15%, compounding per upgrade (5 max)', () => {
  const g = new Game('sandbox', 58);
  place(g, 'lobby', 0, 0, 100);
  utilities(g, 76);
  assert(!checkPlacement(g, 'shuttle', -1, 0, 18).ok, 'needs the B1 ramp');
  place(g, 'ramp', -1, 16, 16);
  assert(!checkPlacement(g, 'shuttle', -1, 52, 18).ok, 'must touch the ramp');
  assert(!checkPlacement(g, 'shuttle', 0, 32, 18).ok, 'B1 only');
  const stop = place(g, 'shuttle', -1, 32, 18);   // right-hand side of the ramp
  assert(stop && stop.w === 18, 'placed right beside the ramp, 18 wide');
  for (let x = 0; x + 12 <= 72; x += 12) { const o = place(g, 'officelg', 1, x, 12); o.leased = true; }   // 6 × 2 = 12 spaces
  for (let x = 0; x + 12 <= 96; x += 12) place(g, 'restaurant', 2, x, 12);                                // 8 × 2 = 16 spaces
  run(g, 20);
  stop.damaged = true; computeServices(g);
  const base = g.services.parking.need;                    // demand without a working stop
  stop.damaged = false; computeServices(g);
  assert(base >= 20 && g.services.parking.need === Math.round(base * 0.85), `15% cut: ${g.services.parking.need} of ${base}`);
  for (let lv = 1; lv <= 5; lv++) {
    stop.upgrades = lv;
    computeServices(g);
    assert(g.services.parking.need === Math.round(base * Math.pow(0.85, lv + 1)), `upgrade ${lv}: ${g.services.parking.need} of ${base} (compounding 15%)`);
  }
  assert(Math.round(shuttleCutAt(5) * 100) === 62 && ROOMS.shuttle.maxUpgrades === 5, 'five upgrades, 62% at most');
  assert(ROOMS.shuttle.cost === 220000, 'upgrade costs the same as the stop');
});

test('metro station: parking demand −25%; a quarter of people arrive and leave by train each day', () => {
  const g = new Game('sandbox', 77);
  place(g, 'lobby', 0, 0, 100);
  utilities(g, 64);
  place(g, 'ramp', -1, 16, 16);
  for (let f = -1; f >= -5; f--) corridor(g, f, 0, 100);
  for (let x = 0; x + 12 <= 72; x += 12) { const o = place(g, 'officelg', 1, x, 12); o.leased = true; }
  for (let x = 0; x + 12 <= 96; x += 12) place(g, 'restaurant', 2, x, 12);
  corridor(g, 1, 0, 100); corridor(g, 2, 0, 100);
  run(g, 20);
  computeServices(g);
  const base = g.services.parking.need;
  for (const e of [...g.entities.values()]) if (e.floor <= -4 && e.type === 'floorpanel') demolish(g, e);
  const m = place(g, 'metro', -5, 0, 34);
  assert(m, 'metro placed');
  run(g, 2);
  assert(metroStation(g) === m, `metro working (powered ${m.powered})`);
  corridor(g, -4, 0, 100); corridor(g, -5, 0, 100);
  assert(place(g, 'elevator', -5, 90, 4, 2), 'elevator from the platform up');
  run(g, 20); computeServices(g);
  assert(base >= 20 && g.services.parking.need === Math.round(base * 0.75), `parking demand cut 25%: ${g.services.parking.need} of ${base}`);
  let riders = 0;
  for (let id = 1; id <= 4000; id++) if (ridesMetro(g, { id, kind: 'worker' })) riders++;
  assert(riders > 900 && riders < 1100, `about a quarter ride the train (${riders}/4000)`);
  const office = [...g.entities.values()].find((e) => e.type === 'officelg');
  spawnTenants(g, office);
  const ws = g.agents.filter((a) => a.homeId === office.id || a.roomId === office.id || a.workId === office.id);
  const people = ws.length ? ws : g.agents.filter((a) => a.kind === 'worker');
  let byTrain = 0, n = 0;
  for (const a of people) {
    a.state = 'away'; releaseCarFor(g, a);
    if (!sendTo(g, a, 'goto', office)) continue;
    n++;
    if (a.floor === m.floor) { byTrain++; assert(ridesMetro(g, a), 'only riders step off on the platform'); }
    else assert(!ridesMetro(g, a), `riders arrive by train (one came in on floor ${a.floor})`);
  }
  assert(n > 0 && byTrain === people.filter((a) => ridesMetro(g, a)).length, `riders step off on the platform (${byTrain}/${n})`);
  const rider = people.find((a) => ridesMetro(g, a));
  if (rider) { rider.state = 'inRoom'; rider.car = null; sendTo(g, rider, 'leave'); assert(rider.destFloor === m.floor, 'riders leave by train'); }
  m.damaged = true; computeServices(g);
  assert(!metroStation(g) && g.services.parking.need === base, 'a damaged station stops cutting demand');
});
function releaseCarFor(g, a) { a.car = null; }

test('solar: bi-facial panels add 50% to an array\'s output', () => {
  const g = new Game('sandbox', 81);
  place(g, 'lobby', 0, 0, 40);
  utilities(g, 0);
  const a = place(g, 'solar', 1, 2, 12), b = place(g, 'solar', 1, 20, 12);
  assert(a && b, 'arrays placed on the roof');
  assert(solarOutput(a, 1) === POWER.solarPeak && solarOutput(a, 0.5) === POWER.solarPeak * 0.5, 'standard output');
  b.bifacial = true;
  assert(solarOutput(b, 1) === POWER.solarPeak * 1.5 && solarOutput(b, 0.5) === POWER.solarPeak * 0.75, 'bi-facial: +50%');
  g.tick = 12 * 60; tickPower(g);
  const sun = g.power.sun;
  assert(sun > 0 && Math.abs(g.power.solar - POWER.solarPeak * sun * 2.5) < 1e-6, `tower solar counts the boost (${g.power.solar.toFixed(1)} kW)`);
  assert(ROOMS.solar.cost === 25000, 'the upgrade costs the same as the array');
});

test('every extra substation, pump room and telecom room adds to the tower\'s supply', () => {
  const g = new Game('sandbox', 59);
  place(g, 'lobby', 0, 0, 100);
  place(g, 'substation', -1, 0, 12); place(g, 'pump', -1, 12, 12); place(g, 'telecom', -1, 24, 8);
  for (let x = 0; x + 9 <= 99; x += 9) for (let f = 1; f <= 6; f++) { const o = place(g, 'datacenter', f, x, 18); if (o) o.leased = true; }
  run(g, 30);
  const one = { grid: g.power.gridCapNow, water: g.water.cap, data: g.data.cap };
  assert(one.grid === 400 && g.power.shortage > 0, `one substation: 400 kW of grid and a shortage (${one.grid} kW, short ${g.power.shortage.toFixed(0)})`);
  place(g, 'substation', -1, 34, 12); place(g, 'substation', -1, 46, 12); place(g, 'pump', -1, 58, 12); place(g, 'telecom', -1, 70, 10);
  run(g, 30);
  assert(g.power.gridCapNow === 1200, `three substations: 1200 kW of grid (${g.power.gridCapNow})`);
  assert(g.water.cap === 2 * one.water && g.data.cap === 2 * one.data, `second pump and telecom double water and data (${g.water.cap}, ${g.data.cap})`);
});

test('recycling center: 18 wide, 2 floors, must reach the parking network; upgrade adds a bay and +50%', () => {
  const g = new Game('sandbox', 60);
  place(g, 'lobby', 0, 0, 100);
  utilities(g, 76);
  place(g, 'floorpanel', -1, 32, 44);                          // basement floor to hang lower levels from
  assert(!checkPlacement(g, 'recycling', -3, 40, 18).ok, 'needs a ramp or parking space beside it');
  assert(!checkPlacement(g, 'recycling', -1, 40, 18).ok, 'both floors must be underground');
  const r1 = place(g, 'ramp', -1, 16, 16), r2 = place(g, 'ramp', -2, 16, 16);
  const lone = place(g, 'parking', -2, 41, 9);                  // a space nobody can drive to (a 9-unit gap from the ramp)
  const rc = place(g, 'recycling', -3, 50, 18);                 // floors −3..−2, touching the lone space on −2
  assert(rc && rc.w === 18 && rc.top === -2, `placed: 18 wide, floors −3 to −2 (${rc?.w}, ${rc?.floor}..${rc?.top})`);
  refreshVenues(g);
  assert(rc.linked === false && g.truckLinked === 0, 'a space with no route to the street gives no truck access');
  assert(place(g, 'parking', -2, 32, 9), 'fill the gap with parking');
  refreshVenues(g);
  assert(r1.linked && r2.linked && lone.linked && rc.linked && g.truckLinked === 1, 'linked through the parking spaces: trucks get in');
  g._pop = 1200; g._popVisitors = 0; g._popKey = g.tick * 1e6 + g.agents.length;   // above one centre's 900
  computeServices(g);
  assert(g.services.recycling.cap === 900 && g.services.recycling.coverage < 1, 'one bay covers 900 people');
  rc.upgrades = 1; refreshVenues(g); computeServices(g);
  assert(g.services.recycling.cap === 1350 && g.services.recycling.coverage === 1, 'a second truck bay adds 50%: 1,350 people');
  rc.upgrades = 2; refreshVenues(g); computeServices(g);
  assert(g.services.recycling.cap === 1800 && ROOMS.recycling.maxUpgrades === 2, 'second upgrade: another +50%, 1,800 people');
  // Daisy-chaining: a centre that only touches another linked centre is linked too.
  place(g, 'floorpanel', -1, 76, 20);
  const c2 = place(g, 'recycling', -3, 68, 18);
  assert(c2, 'placed beside the first centre, touching no parking');
  refreshVenues(g);
  assert(c2.linked && g.truckLinked === 3, `chained centre gets truck access (${g.truckLinked})`);
  demolish(g, lone); refreshVenues(g);
  assert(!rc.linked && !c2.linked, 'cut the parking link: the whole chain loses access');
});


test('escalators move people 25% faster than an elevator car', () => {
  const g = new Game('sandbox', 61);
  place(g, 'lobby', 0, 0, 40);
  utilities(g, 0);
  for (let f = 1; f <= 6; f++) place(g, 'office', f, 9, 9);
  for (let f = 0; f <= 4; f++) assert(place(g, 'escalator', f, 10, 5), 'escalator ' + f);
  const a = g.agents[0] || null;
  const route = findRoute(g, 0, 5);
  assert(route && route.every((leg) => leg.kind === 'escalator') && route.length === 5, 'five escalator flights to floor 5');
  // Ride time from stepping on at the bottom to stepping off at the top.
  const rider = { kind: 'visitor', floor: 0, x: 11.5, state: 'walking', steps: [], si: 0, plan: [], stress: 0, cmp: {}, id: 9999 };
  rider.steps = route.flatMap((leg) => [{ t: 'walk', x: leg.x }, { t: leg.kind, id: leg.id, to: leg.to }]).concat([{ t: 'walk', x: 12 }]);
  rider.x = route[0].x;
  g.agents.push(rider);
  let ticks = 0, started = false;
  while (rider.floor < 5 && ticks < 50) { g.step(); if (rider.state === 'stairs') started = true; if (started) ticks++; }
  const carTicks = 5 / (0.5 * 4);   // a standard car covers 2 floors a tick: 2.5 ticks for five floors
  assert(rider.floor === 5 && ticks <= Math.ceil(carTicks / 1.25) + 1 && ticks >= Math.floor(carTicks / 1.25), `escalators: 5 floors in ${ticks} ticks vs ${carTicks} by elevator car`);
  void a;
});

test('people always prefer escalators for trips of 1–2 floors, even with an elevator alongside', () => {
  const g = new Game('sandbox', 63);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  for (let f = 1; f <= 6; f++) place(g, 'floorpanel', f, 0, 60);
  for (let f = 0; f <= 5; f++) assert(place(g, 'escalator', f, 30, 6), 'escalator ' + f);
  place(g, 'elevator', 0, 10, 4, 6);
  place(g, 'elevator', 0, 50, 4, 6);
  for (const [a, b] of [[0, 1], [0, 2], [3, 1], [4, 5], [6, 4], [2, 4]]) {
    const r = findRoute(g, a, b, false, 12, 52);
    assert(r && r.length && r.every((l) => l.kind === 'escalator'), `${a} → ${b} by escalator: ${JSON.stringify(r?.map((l) => l.kind))}`);
  }
  const far = findRoute(g, 0, 6, false, 12, 12);
  assert(far && far.some((l) => l.kind === 'elev'), 'longer trips still use the elevator');
});

test('maintenance: every rented unit weekly; 1 mechanic (up to 4), 10 visits a day', () => {
  const g = new Game('sandbox', 62);
  place(g, 'lobby', 0, 0, 70);
  utilities(g, 0);
  place(g, 'elevator', 0, 50, 4, 6);
  const units = [];
  for (let f = 1; f <= 6; f++) for (let x = 0; x + 9 <= 45; x += 9) units.push(place(g, 'office', f, x, 9));
  for (const u of units) { u.leased = true; u.lastMaint = g.tick - 8 * TICKS_PER_DAY; }   // all 30 overdue for a visit
  const hub = place(g, 'maintenance', 1, 56, 8);
  assert(hub && staffCount(hub) === 1 && !dismissStaff(g, hub), 'starts with 1 mechanic, never fewer');
  const until = (h) => { do g.step(); while (g.minuteOfDay !== h * 60 + 1); };
  until(7);
  assert(units.every((u) => u.maintDue), 'units 7+ days since their last visit go on the list');
  until(19);
  const done = units.filter((u) => !u.maintDue).length;
  assert(done > 0 && done <= 10, `one mechanic services at most 10 a day (${done})`);
  for (let i = 0; i < 3; i++) assert(hireStaff(g, hub), 'hire');
  assert(!hireStaff(g, hub) && staffCount(hub) === 4, 'max 4 mechanics');
  until(7); until(19);
  assert(units.every((u) => !u.maintDue), 'four mechanics finish the rest the next day');
  assert(units.every((u) => g.tick - u.lastMaint < 2 * TICKS_PER_DAY), 'and the visit resets each unit\'s week');
});

test('auto blank floor: gaps under 8 units are bridged; elevators get floor behind them', () => {
  const g = new Game('sandbox', 65);
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 0);
  const at = (f, x) => g.entities.get(cellAt(g, f, x));
  place(g, 'office', 1, 0, 9);
  place(g, 'office', 1, 16, 9);                         // 7-unit gap: bridged
  assert(at(1, 12)?.type === 'floorpanel' && at(1, 9)?.type === 'floorpanel' && at(1, 15)?.type === 'floorpanel', 'gap of 7 filled');
  place(g, 'office', 1, 33, 9);                         // 8-unit gap: left open
  assert(!at(1, 28), 'gap of 8 left open');
  const el = place(g, 'elevator', 0, 50, 4, 4);         // nothing built on floors 1–4 there yet
  for (let f = 1; f <= 1; f++) for (let x = 50; x < 54; x++) assert(at(f, x)?.type === 'floorpanel', `floor behind the elevator on ${f}`);
  assert(at(0, 51)?.type === 'lobby', 'the lobby behind it is left as it is');
  assert(el.top === 4 && [2, 3, 4].every((f) => at(f, 51)?.type === 'floorpanel'), 'every floor the elevator passes has floor behind it');
  assert(place(g, 'restroom', 1, 48, 6) && at(1, 51)?.type === 'restroom', 'rooms can be built over the floor behind an elevator');
  // Bulldozing a single tile is respected: it is not refilled.
  const tileOwner = at(1, 12);
  assert(demolishTile(g, tileOwner, 12) && !at(1, 12), 'a bulldozed tile stays empty');
});

test('no walking across empty space: disconnected parts of a floor need floor, stairs or an elevator between them', () => {
  const g = new Game('sandbox', 66);
  place(g, 'lobby', 0, 0, 40);
  utilities(g, 0);
  place(g, 'elevator', 0, 30, 4, 3);
  place(g, 'floorpanel', 0, 50, 10);                                                  // a separate patch of floor, 10 units from the lobby
  const near = place(g, 'office', 1, 20, 9), far = place(g, 'office', 1, 50, 9);   // far: a 16-unit gap away on floor 1
  corridor(g, 1, 20, 34);
  refreshVenues(g);
  assert(near.accessible, 'the office joined to the elevator by floor is reachable');
  assert(!far.accessible, 'the office across an empty gap is not');
  assert(findRoute(g, 1, 1, false, 25, 54) === null, 'no route across the gap on the same floor');
  assert(findRoute(g, 0, 1, false, 5, 25)?.length === 1, 'lobby to the near office: one elevator ride');
  corridor(g, 0, 40, 59); corridor(g, 1, 34, 50);                                    // build floor across the gap
  refreshVenues(g);
  assert(far.accessible && findRoute(g, 1, 1, false, 25, 54)?.length === 0, 'once floor fills the gap people can walk across');
});

test('stairs: at most 3 flights in a row; escalators up to 5', () => {
  for (const [type, ok, refused] of [['stairs', 3, 4], ['escalator', 5, 6]]) {
    const g = new Game('sandbox', 10);
    place(g, 'lobby', 0, 0, 30);
    for (let f = 1; f <= 9; f++) place(g, 'office', f, 9, 9);
    for (let f = 0; f <= 8; f++) assert(place(g, type, f, 10, ROOMS[type].w), `${type} ${f}`);
    assert(findRoute(g, 0, ok)?.length === ok, `${ok} ${type} ok`);
    assert(findRoute(g, 0, refused) === null, `${refused} ${type} in a row refused`);
  }
});

test('stairs and escalators stand in front of rooms without replacing them', () => {
  const g = new Game('sandbox', 21);
  const lobby = place(g, 'lobby', 0, 0, 30);
  const off = place(g, 'office', 1, 0, 9);
  const st = place(g, 'stairs', 0, 4, 4);
  assert(st && g.entities.has(lobby.id), 'lobby is not carved by stairs');
  assert(place(g, 'escalator', 1, 2, 5) && g.entities.has(off.id), 'escalator in front of an office keeps the office');
  assert(off.w === 9 && lobby.w === 30, 'rooms keep their full width');
  assert(!checkPlacement(g, 'stairs', 0, 5, 4).ok, 'stairs cannot overlap stairs');
  assert(!checkPlacement(g, 'stairs', 3, 20, 4).ok, 'stairs need support');
  assert(entityAt(g, 0, 5) === st, 'clicking the stairs selects them');
  assert(demolish(g, st) && g.entities.has(lobby.id), 'demolishing stairs leaves the lobby');
  place(g, 'elevator', 0, 20, 4, 2);
  assert(!checkPlacement(g, 'stairs', 1, 18, 4).ok, 'stairs cannot block a shaft');
});

test('elevators extend above/below for $20,000 per floor, up to 30 floors', () => {
  const g = new Game('sandbox', 22);
  place(g, 'lobby', 0, 0, 40);
  utilities(g, 0);
  const el = place(g, 'elevator', 0, 10, 4, 10);
  const base = ROOMS.elevator.cost;
  const c = checkPlacement(g, 'elevator', 11, 10, 4, 11);
  assert(c.ok && c.extends === el.id && c.cost === 10000, `one floor above costs $10,000 (${c.cost})`);
  const m = g.money;
  assert(place(g, 'elevator', 11, 11, 4, 14) === el, 'extends the same shaft (x snaps to it)');
  assert(el.top === 14 && el.served[14] && g.money === m - 10000 * 4, 'four floors added for $40,000');
  assert(entityAt(g, 13, 11) === el, 'new floors belong to the shaft');
  assert(!checkPlacement(g, 'elevator', 15, 10, 4, 30).ok, 'total span capped at 30 floors');
  assert(checkPlacement(g, 'elevator', 15, 10, 4, 29).ok, 'exactly 30 floors is fine');
  for (let i = 0; i < 300; i++) g.step();
  assert(findRoute(g, 0, 14)?.[0]?.kind === 'elev', 'route uses the extended floors');
});

test('elevator speed upgrades make cars faster', () => {
  const travel = (lv) => {
    const g = new Game('sandbox', 23);
    place(g, 'lobby', 0, 0, 40);
    utilities(g, 0);
    const el = place(g, 'elevator', 0, 10, 4, 20);
    el.speedLv = lv; el.park = 'stay';
    el.cars[0].passengers.push({ id: -1, elevTo: 20, state: 'riding', si: 0, floor: 0, x: 0 });
    let n = 0;
    while (el.cars[0].floor < 20 && n < 500) { g.step(); n++; }
    return n;
  };
  const slow = travel(0), fast = travel(4);
  assert(fast < slow * 0.7, `upgraded car is faster (${slow} → ${fast} ticks)`);
});

test('Optimized Routing makes every car in the shaft about 10% faster', () => {
  const travel = (routing) => {
    const g = new Game('sandbox', 23);
    place(g, 'lobby', 0, 0, 40);
    utilities(g, 0);
    const el = place(g, 'elevator', 0, 10, 4, 29);
    el.routing = routing; el.park = 'stay';
    el.cars[0].passengers.push({ id: -1, elevTo: 29, state: 'riding', si: 0, floor: 0, x: 0 });
    let n = 0;
    while (el.cars[0].floor < 29 && n < 500) { g.step(); n++; }
    return { n, speed: speedOf(el) };
  };
  const base = travel(false), routed = travel(true);
  assert(Math.abs(routed.speed / base.speed - 1.1) < 1e-9, 'speed multiplier is 110%');
  assert(routed.n < base.n, `routed car arrives sooner (${base.n} → ${routed.n} ticks)`);
});

test('ballrooms: 20 wide, 2 floors, Hotel menu; each adds 5% hotel demand', () => {
  const g = new Game('sandbox', 25);
  g.money = 1e8; g.tier = 2;
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  assert(ROOMS.ballroom.cat === 'Hotel' && ROOMS.ballroom.w === 20 && ROOMS.ballroom.floors === 2, 'ballroom definition');
  const b = place(g, 'ballroom', 1, 0, 20);
  assert(b && b.top === 2 && b.w === 20, 'spans floors 1-2');
  place(g, 'ballroom', 1, 20, 20);
  refreshVenues(g);
  assert(Math.abs(hotelBoost(g) - 1.05 * 1.05) < 1e-9, 'two ballrooms: +5% each, compounding (+10.25%)');
});

test('conference rooms alternate two styles; meeting rooms book only after a >40% hotel night', () => {
  const g = new Game('sandbox', 26);
  g.money = 1e8; g.tier = 2;
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  const looks = [1, 10, 19].map((x) => place(g, 'conference', 1, x, 8).look);
  assert(JSON.stringify(looks) === '[0,1,0]', 'styles alternate ' + JSON.stringify(looks));
  assert(ROOMS.meeting.cat === 'Hotel' && ROOMS.meeting.w === ROOMS.conference.w, 'meeting room: Hotel menu, conference width');
  const m = place(g, 'meeting', 2, 1, 8);
  place(g, 'floorpanel', 1, 28, 20); place(g, 'floorpanel', 2, 9, 39);
  place(g, 'elevator', 0, 40, 4, 2);
  assert(m, 'meeting room placed');
  // Four hotel rooms: on even days 2 of 4 are occupied overnight (50%), on odd days only 1 (25%).
  place(g, 'floorpanel', 1, 46, 14); place(g, 'floorpanel', 2, 48, 12);
  const rooms = [0, 1, 2, 3].map((i) => place(g, 'hotel', 2, 48 + i * 4 > 56 ? 9 + i * 4 : 48 + i * 4, 4)).filter(Boolean);
  assert(rooms.length === 4, 'four hotel rooms');
  const earnRaw = g.earn.bind(g); let rent = 0;
  g.earn = (cat, amt) => { if (cat === 'rent') rent += amt; return earnRaw(cat, amt); };
  let used = 0, outside = 0;
  const booked = new Set();
  for (let h = 0; h < 10 * 24; h++) {
    for (let i = 0; i < 60; i++) g.step();
    const hr = Math.floor((g.tick % TICKS_PER_DAY) / 60), day = Math.floor(g.tick / TICKS_PER_DAY);
    if (hr === 22) rooms.forEach((rm, i) => { rm.leased = i < (day % 2 === 0 ? 2 : 1); });
    if (m.inUse) { used++; booked.add(day); if (hr < 9 || hr > 17) outside++; }
  }
  assert(used > 0 && !outside, `in use on booked days 09:00–17:00 (${used} h, ${outside} outside)`);
  assert([...booked].every((d) => d % 2 === 1), 'booked only on days after a >40% night: ' + [...booked]);
  assert(booked.size >= 3 && rent === booked.size * ROOMS.meeting.rent, `$600 per booked day (${rent} for ${booked.size} days)`);
  refreshVenues(g);
  assert(Math.abs(hotelBoost(g) - 1.02) < 1e-9, 'meeting room: +2% hotel demand');
});

test('skybridge: above ground, spans open air between two sky lobbies, double the sky lobby price', () => {
  const g = new Game('sandbox', 27);
  g.money = 1e9; g.tier = 3;
  place(g, 'lobby', 0, 0, 80);
  for (let f = 1; f <= 19; f++) { place(g, 'floorpanel', f, 0, 20); place(g, 'floorpanel', f, 50, 20); }
  place(g, 'skylobby', 20, 0, 20); place(g, 'skylobby', 20, 50, 20);
  assert(ROOMS.skybridge.cat === 'Floor' && ROOMS.skybridge.cost === 2 * ROOMS.skylobby.cost, 'Floor menu, double the sky lobby per tile');
  assert(!checkPlacement(g, 'skybridge', 20, 20, 29).ok, 'must reach the far sky lobby');
  assert(!checkPlacement(g, 'skybridge', 1, 20, 30).ok, 'not between plain floors');
  const c = checkPlacement(g, 'skybridge', 20, 20, 30);
  assert(c.ok && c.cost === 30 * ROOMS.skybridge.cost, 'spans the gap with nothing below: ' + c.reason);
  const b = place(g, 'skybridge', 20, 20, 30);
  assert(b && b.w === 30 && entityAt(g, 20, 35) === b, 'bridge placed across the gap');
  place(g, 'express', 0, 2, 6, 20);
  for (let i = 0; i < 50; i++) g.step();
  assert(findRoute(g, 0, 20, false, 3, 60), 'people can walk across the skybridge to the second tower');
});

test('sky lobbies and skybridges are pass-through corridors; express-to-local transfers at sky lobbies', () => {
  const g = new Game('sandbox', 5);
  g.money = 1e9; g.tier = 3;
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 0);
  for (let f = 1; f <= 19; f++) { place(g, 'floorpanel', f, 0, 20); place(g, 'floorpanel', f, 50, 20); }
  place(g, 'skylobby', 20, 0, 20); place(g, 'skylobby', 20, 50, 20);
  place(g, 'skybridge', 20, 20, 30);
  for (let f = 21; f <= 25; f++) place(g, f === 25 ? 'office' : 'floorpanel', f, 55, f === 25 ? 9 : 15);
  for (let f = 21; f <= 24; f++) place(g, 'floorpanel', f, 0, 12);
  const ex = place(g, 'express', 0, 2, 6, 20);        // tower A: ground to its sky lobby
  const el = place(g, 'elevator', 20, 60, 4, 25);     // tower B: local from its sky lobby
  const el2 = place(g, 'elevator', 20, 8, 4, 24);     // tower A: local from the same sky lobby
  const up = findRoute(g, 0, 25, false, 40, 58), down = findRoute(g, 25, 0, false, 58, 40);
  assert(up && up.map((l) => l.id).join() === `${ex.id},${el.id}`, 'express, walk across the bridge, then the local: ' + JSON.stringify(up));
  assert(down && down.map((l) => l.id).join() === `${el.id},${ex.id}`, 'and the same way back');
  const same = findRoute(g, 0, 24, false, 40, 9);
  assert(same && same.map((l) => l.id).join() === `${ex.id},${el2.id}`, 'express to local transfer in the same sky lobby');
  const office = [...g.entities.values()].find((e) => e.type === 'office');
  const crossed = new Set();
  for (let i = 0; i < 3 * TICKS_PER_DAY; i++) {
    g.step();
    for (const a of g.agents) if (!a.dead && a.floor === 20 && a.x > 21 && a.x < 49) crossed.add(a.id);
  }
  assert(office.leased && crossed.size > 0, `office workers walk across the skybridge (${crossed.size})`);
});

test('flippable rooms keep their flip through a save; telecom gets a 4th rack after the 3rd upgrade', () => {
  assert(['restroom', 'mailroom', 'recycling', 'housekeeping', 'substation', 'pump', 'telecom', 'solar', 'battery'].every((t) => FLIPPABLE.has(t)) && !FLIPPABLE.has('office'), 'flippable set');
  assert([0, 1, 2, 3, 4].map((u) => telecomRackCount({ upgrades: u })).join() === '2,3,3,4,4', 'racks: 2, 3 after the 1st upgrade, 4 after the 3rd');
  const g = new Game('sandbox', 28);
  place(g, 'lobby', 0, 0, 60);
  const sub = place(g, 'substation', -1, 0, 12);
  sub.flipped = true;
  const g2 = deserialize(serialize(g));
  assert([...g2.entities.values()].find((e) => e.type === 'substation').flipped === true, 'flip saved and loaded');
});

test('dragging a shaft arrow inward shortens it', () => {
  const g = new Game('sandbox', 24);
  place(g, 'lobby', 0, 0, 40);
  utilities(g, 0);
  for (let f = 1; f <= 12; f++) place(g, 'office', f, 0, 9);
  const el = place(g, 'elevator', 0, 10, 4, 12);
  el.cars[0].floor = 11;
  const m = g.money;
  assert(shrinkShaft(g, el, 0, 8), 'top shortened');
  assert(el.top === 8 && !(9 in el.served) && !(12 in el.served) && el.cars[0].floor === 8, 'floors 9-12 removed, car pulled in');
  assert(g.money === m, 'no charge or refund');
  assert(shrinkShaft(g, el, 3, 8) && el.floor === 3 && !el.served[0], 'bottom shortened');
  assert(!checkShrink(g, el, 5, 5).ok, 'must keep at least two floors');
  assert(!checkShrink(g, el, 3, 8).ok, 'no-op refused');
  for (let i = 0; i < 100; i++) g.step();
  assert(findRoute(g, 3, 8)?.[0]?.kind === 'elev', 'shortened shaft still routes');
});

test('express elevators stop only at lobby floors; standard max 30 floors', () => {
  const g = new Game('sandbox', 12);
  place(g, 'lobby', 0, 0, 40);
  utilities(g, 0);
  assert(!checkPlacement(g, 'elevator', 0, 10, 4, 30).ok, 'standard elevator spanning 31 floors refused');
  for (let f = 1; f <= 30; f++) place(g, f === 20 || f === 30 ? 'skylobby' : 'office', f, 0, f === 20 || f === 30 ? 40 : 9);
  const ex = place(g, 'express', 0, 20, 6, 30);
  assert(ex, 'express placed');
  const stops = Object.entries(ex.served).filter(([, v]) => v).map(([f]) => +f).sort((a, b) => a - b);
  assert(JSON.stringify(stops) === '[0,20,30]', 'express stops ' + JSON.stringify(stops));
  assert(findRoute(g, 0, 30)?.[0]?.kind === 'elev', 'express used to reach floor 30');
});

test('max 3 vehicles per trip and service elevators are staff-only', () => {
  const g = new Game('sandbox', 13);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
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
    place(g, 'lobby', 0, 0, 70);
    utilities(g, 0);
    place(g, 'elevator', 0, 30, 4, 3);
    for (let f = 1; f <= 3; f++) for (let x = 0; x < 30; x += 6) place(g, 'twin', f, x, 6);
    if (withHk) place(g, 'housekeeping', 1, 34, 6);
    assert(place(g, 'reception', 1, 44, 20), 'reception');
    g.market.hotel = 1.8;
    run(g, 1440 * 2);
    const hotelIncome = g.stats.yesterday.byCat.hotel || 0;
    const pests = ents(g, 'twin').filter((e) => e.pests).length;
    assert(hotelIncome > 0, `hotel income yesterday (hk=${withHk}) ${hotelIncome}`);
    if (withHk) assert(pests === 0, `no pests with housekeeping (${pests})`);
    else assert(pests > 0, 'pests appear without housekeeping');
  }
});

test('reception: hotel rooms need one; 40 rooms a night per receptionist, up to level 5', () => {
  const g = new Game('sandbox', 63);
  place(g, 'lobby', 0, 0, 70);
  utilities(g, 0);
  place(g, 'elevator', 0, 64, 4, 6);
  for (let f = 1; f <= 5; f++) for (let x = 0; x + 4 <= 60; x += 4) place(g, 'hotel', f, x, 4);   // 75 rooms
  place(g, 'housekeeping', 6, 0, 10);
  g.market.hotel = 3;
  const occupied = () => ents(g, 'hotel').filter((e) => e.leased).length;
  run(g, 1440);
  assert(occupied() === 0, 'no guests without a reception');
  const desk = place(g, 'reception', 6, 20, 20);
  assert(desk && staffCount(desk) === 1, 'reception starts with 1 receptionist');
  run(g, 1440);
  assert(occupied() > 0 && occupied() <= 40, `level 1 checks in at most 40 rooms (${occupied()})`);
  for (let i = 0; i < 4; i++) assert(hireStaff(g, desk), 'upgrade');
  assert(!hireStaff(g, desk) && staffCount(desk) === 5, 'level 5 is the top');
  assert(!g.agents.some((a) => a.homeId === desk.id), 'receptionists stay at the desk');
  assert(dismissStaff(g, desk) && staffCount(desk) === 4, 'downgrade');
});

test('Online Prearrival: $40,000, check-in 0.5 s faster for every guest', () => {
  const gaps = (pre) => {
    const g = new Game('sandbox', 67);
    g.prearrival = pre;
    place(g, 'lobby', 0, 0, 60);
    utilities(g, 0);
    place(g, 'reception', 1, 0, 20);
    const rooms = [1, 2, 3].map((i) => place(g, 'hotel', 1, 20 + i * 4, 4));
    corridor(g, 1, 20, 40); place(g, 'stairs', 0, 36, 4);
    refreshVenues(g);
    for (const r of rooms) { r.leased = true; spawnGuests(g, r); }
    const guests = g.agents.filter((a) => a.kind === 'guest');
    for (const a of guests) a.plan[0].at = g.tick;
    const done = new Map();
    for (let t = 0; t < 400 && done.size < guests.length; t++) { g.step(); for (const a of guests) if (a.checkedIn && !done.has(a.id)) done.set(a.id, g.tick); }
    const times = [...done.values()].sort((a, b) => a - b);
    return [times[1] - times[0], times[2] - times[1]];
  };
  const base = gaps(false), fast = gaps(true);
  assert(PREARRIVAL.cost === 40000 && PREARRIVAL.saveTicks === 0.5 * 8, 'costs $40,000 and saves 0.5 s');
  assert(base.every((d, i) => d - fast[i] === 4) && fast.every((d) => d < CHECKIN_TICKS), `each guest 0.5 s (4 ticks) quicker (${base} → ${fast} ticks between check-ins)`);
});

test('hotel guests check in at reception first: 2 s each per receptionist; the line waits and gets stressed', () => {
  const g = new Game('sandbox', 67);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  const rec = place(g, 'reception', 1, 0, 20);                             // front desk on floor 1, rooms beside it
  const rooms = [1, 2, 3].map((i) => place(g, 'hotel', 1, 20 + i * 4, 4));
  corridor(g, 1, 20, 40); place(g, 'stairs', 0, 36, 4);
  assert(rec && rooms.every(Boolean), 'a reception and three rooms');
  refreshVenues(g);
  for (const r of rooms) { r.leased = true; spawnGuests(g, r); }
  const guests = g.agents.filter((a) => a.kind === 'guest');
  for (const a of guests) a.plan[0].at = g.tick;                       // all arrive together
  const done = new Map();
  for (let t = 0; t < 400 && done.size < guests.length; t++) {
    g.step();
    for (const a of guests) if (a.checkedIn && !done.has(a.id)) done.set(a.id, g.tick);
    const atDesk = guests.filter((a) => a.awaitingCheckin && a.checkinUntil != null && a.checkinUntil > g.tick).length;
    assert(atDesk <= 1, 'one receptionist serves one guest at a time');
  }
  assert(done.size === 3, `all three guests checked in (${done.size})`);
  const times = [...done.values()].sort((a, b) => a - b);
  assert(times[1] - times[0] >= CHECKIN_TICKS && times[2] - times[1] >= CHECKIN_TICKS, `each check-in takes ${CHECKIN_TICKS} ticks (${times})`);
  const order = [...done.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => guests.find((x) => x.id === id));
  assert(order[2].stress > order[0].stress, `the guest who waited longest in line is the most stressed (${order.map((x) => x.stress.toFixed(1))})`);
});

test('mailroom: serves 20 units, +20 per upgrade (5 max); units without mail lose satisfaction', () => {
  const g = new Game('sandbox', 68);
  place(g, 'lobby', 0, 0, 100);
  utilities(g, 76);
  place(g, 'elevator', 0, 60, 4, 4);
  const offices = [];
  for (let f = 1; f <= 3; f++) for (let x = 0; x + 9 <= 54; x += 9) { const o = place(g, 'office', f, x, 9); if (o) { o.leased = true; offices.push(o); } }
  for (let f = 1; f <= 3; f++) corridor(g, f, 0, 64);
  assert(offices.length === 18, '18 leased offices');
  hourly(g);
  assert(offices.every((o) => o.mailed === false) && offices[0].reasons.some(([r]) => r === 'No mail service'), 'no mailroom: no mail service, and it shows as a reason');
  const mr = place(g, 'mailroom', 4, 0, 12);
  assert(mr, 'mailroom placed');
  corridor(g, 4, 0, 64);                                                    // reachable from the elevator
  refreshVenues(g); hourly(g);
  assert(mailStatus(g).cap === 20 && offices.every((o) => o.mailed), '20 mailboxes cover all 18 offices');
  const homes = ['studio', 'apartment', 'condo'].map((t, i) => { const h = place(g, t, 5, i * 13, ROOMS[t].w); h.leased = true; return h; });
  corridor(g, 5, 0, 64); refreshVenues(g); hourly(g);
  assert(mailStatus(g).need === 21 && homes.filter((h) => h.mailed === false).length === 1 && homes[0].mailed && homes[1].mailed,
    'studio, apartment and condo each take one mailbox: 21 units for 20 boxes, the highest-floor one goes without');
  for (let i = 0; i < 5; i++) mr.upgrades = i + 1;
  assert(mailStatus(g).cap === 120, 'five upgrades: 120 mailboxes');
});

test('easy sandbox: a permanent +5 satisfaction on every unit', () => {
  const sat = (bonus) => {
    const g = new Game('sandbox', 69);
    g.satBonus = bonus;
    place(g, 'lobby', 0, 0, 60); utilities(g, 0);
    place(g, 'elevator', 0, 50, 4, 3);
    const offs = [0, 9, 18, 27].map((x) => place(g, 'office', 1, x, 9));
    corridor(g, 1, 0, 54);
    for (const o of offs) o.leased = true;
    for (let i = 0; i < 6; i++) hourly(g);
    return offs.reduce((n, o) => n + o.sat, 0) / offs.length;
  };
  const easy = sat(5), std = sat(0);
  assert(easy > std + 1, `easy units are happier (${easy.toFixed(1)} vs ${std.toFixed(1)})`);
});

test('bomb threat: security finds it, the squad clears it, or it detonates and shakes the tower', () => {
  const build = (withSecurity) => {
    const g = new Game('sandbox', 70);
    place(g, 'lobby', 0, 0, 80); utilities(g, 56);
    place(g, 'elevator', 0, 70, 4, 3);
    const offs = [0, 9, 18, 27].map((x) => place(g, 'office', 1, x, 9));
    for (const o of offs) o.leased = true;
    if (withSecurity) place(g, 'security', 1, 40, 12);
    corridor(g, 1, 0, 74);
    refreshVenues(g);
    return { g, offs };
  };
  // Security finds it in time.
  let { g, offs } = build(true);
  startBombThreat(g, offs[1]);
  assert(g.bombThreat && offs[1].bomb, 'a threat names a rented unit');
  respondToThreat(g, 'security');
  for (let i = 0; i < BOMB.deadline && g.bombThreat; i++) g.step();
  assert(!g.bombThreat && !offs[1].bomb && offs.every((o) => !o.damaged), 'security checked the unit in time: removed safely');
  // The squad costs $50,000 and clears it within the hour.
  ({ g, offs } = build(false));
  startBombThreat(g, offs[2]);
  const m0 = g.money;
  assert(respondToThreat(g, 'squad') && m0 - g.money === BOMB.squadCost, 'bomb squad charged');
  for (let i = 0; i < 70; i++) g.step();
  assert(!g.bombThreat && !offs[2].damaged, 'squad removed it');
  // No security and no squad: it detonates, destroying the unit and its neighbours, and satisfaction halves.
  ({ g, offs } = build(false));
  for (const o of offs) o.sat = 80;
  startBombThreat(g, offs[1]);
  respondToThreat(g, 'security');
  for (let i = 0; i <= BOMB.deadline; i++) g.step();
  assert(offs[1].damaged && offs[1].bombed && offs[0].damaged && offs[2].damaged && !offs[3].damaged, 'the unit and both neighbours are destroyed');
  assert(g.shockUntil > g.tick && offs[3].sat <= 45, `satisfaction halved (${offs[3].sat.toFixed(0)}) for three days`);
  // Difficulty: none on easy, every 2 years on hard, every 3 otherwise.
  const d = new Game('sandbox', 71);
  d.difficulty = 'easy'; assert(disasterGap(d) === null, 'easy: no disasters');
  d.difficulty = 'hard'; assert(disasterGap(d) === 720, 'hard: two years');
  d.difficulty = 'standard'; assert(disasterGap(d) === 1080, 'standard: three years');
});

test('skill points: $1,000 earned, satisfied hours, new rentable spaces; tier 2 needs 50 people and 500 points', () => {
  const g = new Game('climb', 72);
  const p0 = g.points;
  g.earn('rent', 2500);
  assert(g.points - p0 === 2, `$2,500 earned: 2 points (${g.points - p0})`);
  g.earn('rent', 500);
  assert(g.points - p0 === 3, 'the remainder carries over: $3,000 in total is 3 points');
  place(g, 'lobby', 0, 0, 40);
  const before = g.points;
  place(g, 'office', 1, 0, 9);
  assert(g.points === before + 1, 'a new rentable space: +1 point');
  g.avgSat = 80; g._pop = 10; g._popVisitors = 0; g._popKey = g.tick * 1e6 + g.agents.length;
  g.avgSat = 78; const b2 = g.points; hourly(g);
  assert(g.points === b2 + 1, `an hour at 78% satisfaction: +1 point (${g.points - b2})`);
  g.avgSat = 85; const b2b = g.points; hourly(g);
  assert(g.points === b2b + 2, `an hour above 80% satisfaction: +2 points (${g.points - b2b})`);
  const office = [...g.entities.values()].find((e) => e.type === 'office');
  const b3 = g.points; firstOccupied(g, office); firstOccupied(g, office);
  assert(g.points === b3 + 1, 'first lease: +1 point, and only once per space');
  const hub = place(g, 'maintenance', 1, 12, ROOMS.maintenance.w, 1, { free: true });
  const b4 = g.points; hireStaff(g, hub);
  assert(g.points === b4 + 1, 'hiring up to a new staff level is an upgrade: +1 point');
  dismissStaff(g, hub); hireStaff(g, hub);
  assert(g.points === b4 + 1, 'dismissing and rehiring to the same level earns nothing more');
  const prog = tierProgress(g, 2);
  assert(prog.items.some((i) => i.label === '500 skill points') && prog.items.some((i) => i.label === 'Population 50'), 'tier 2 asks for 50 people and 500 points');
  assert(tierProgress(g, 3).items.some((i) => i.label === '10,000 skill points'), 'tier 3 asks for 10,000 points');
  // Reaching a tier sends a notification carrying the new tier, which opens the congratulations banner.
  const seen = []; g.listeners.add((n) => seen.push(n));
  g.points = 500; g.population = () => 250;
  const cash = g.money;
  checkTier(g);
  assert(g.tier === 2 && seen.some((n) => n.tierUp === 2), 'tier 2 reached with a tierUp notification');
  assert(g.money === cash + 750000 && g.stats.today.byCat.grants === 750000, 'tier 2 pays a $750,000 cash gift, booked as a grant');
  g.points = 10000; g.population = () => 1000;
  const cash3 = g.money; checkTier(g);
  assert(g.tier !== 3 || g.money === cash3 + 1000000, 'tier 3 pays a $1,000,000 cash gift');
});

test('tier 1: no security patrols and no parking penalty until tier 2', () => {
  const g = new Game('climb', 73);
  assert(g.tier === 1, 'starts at tier 1');
  place(g, 'lobby', 0, 0, 40); utilities(g, 0);
  const o = place(g, 'office', 1, 0, 9); o.leased = true;
  for (let i = 0; i < 1440; i++) g.step();
  assert(!o.unsecured && !o.reasons.some(([r]) => r === 'No security patrol last night'), 'no patrol penalty at tier 1');
  assert(!o.reasons.some(([r]) => /parking/i.test(r)), 'no parking penalty at tier 1');
});

test('lobbies: ground floor and floor 1 only; sky lobbies on floors 20, 30 … 90 from Tier 3', () => {
  const g = new Game('sandbox', 74);
  assert(checkPlacement(g, 'lobby', 0, 0, 20).ok, 'lobby on the ground floor');
  place(g, 'lobby', 0, 0, 20);
  assert(checkPlacement(g, 'lobby', 1, 0, 20).ok, 'and on floor 1 (it needs support underneath)');
  assert(!checkPlacement(g, 'lobby', 2, 0, 20).ok && !checkPlacement(g, 'lobby', 15, 0, 20).ok, 'not on floor 2 or the old floor 15');
  assert(checkPlacement(g, 'lobby2', 0, 30, 20).ok, 'grand lobby on floors 0–1');
  for (const f of [20, 30, 40, 50, 60, 70, 80, 90]) { const c = checkPlacement(g, 'skylobby', f, 0, 20); assert(c.ok || !/Sky lobbies go/.test(c.reason || c.msg || ''), `sky lobby allowed on floor ${f}`); }
  for (const f of [0, 15, 25]) assert(!checkPlacement(g, 'skylobby', f, 0, 20).ok, `sky lobby refused on floor ${f}`);
  g.tier = 2;
  assert(!checkPlacement(g, 'skylobby', 20, 0, 20).ok, 'sky lobby needs Tier 3');
  assert(ROOMS.skylobby.tier === 3 && ROOMS.salon.tier === 3 && ROOMS.petshop.tier === 3 && ROOMS.bank.tier === 3 && ROOMS.finedining.tier === 3, 'Tier 3 unlocks');
});

test('calendar: 30-day months from January; December is days 331–360 of each year', () => {
  const g = new Game('climb', 75);
  const at = (d) => { g.tick = d * TICKS_PER_DAY + 600; return g; };
  assert(at(0).month === 0 && !g.isDecember && /Jan 1/.test(g.clock()), 'day 1 is 1 January: ' + g.clock());
  assert(!at(329).isDecember, 'day 330 is still November');
  assert(at(330).isDecember && /Dec 1/.test(g.clock()), 'day 331 is 1 December: ' + g.clock());
  assert(at(359).isDecember && !at(360).isDecember && at(360).year === 2, 'December ends the year');
  assert(at(690).isDecember, 'December comes round again in year 2');
});

test('condos sell once; unhappy owners force a buyback', () => {
  const g = new Game('sandbox', 21);
  place(g, 'lobby', 0, 0, 40);
  utilities(g, 0);
  place(g, 'elevator', 0, 30, 4, 5);
  for (let f = 1; f <= 5; f++) { place(g, 'condo', f, 0, 12); corridor(g, f, 0, 34); }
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
    else assert(fee >= 25000, 'brigade fee charged');
  }
});

test('VIP critic stays in a suite and files a review', () => {
  const g = buildDemo(new Game('sandbox', 23));
  g.tier = 3;
  run(g, 1440 - g.minuteOfDay + 16 * 60);   // booked before the evening check-ins can take the suite
  g.vip = { tier: 4, state: 'scheduled' };
  run(g, 180);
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
  g._pop = 2000; g._popVisitors = 0; g._popKey = g.tick * 1e6 + g.agents.length;
  computeServices(g);
  assert(Math.abs(g.services.medical.coverage - 0.5) < 1e-9, 'one clinic covers half of 2,000 people');
});

test('Lobby - 2 FLR spans two floors, supports rooms above and is carved by elevators', () => {
  const g = new Game('climb', 30);
  const l = place(g, 'lobby2', 0, 10, 40);
  assert(l && l.floor === 0 && l.top === 1, 'double lobby spans floors 0–1');
  assert(!checkPlacement(g, 'office', 1, 12, 9).ok, 'floor 1 is taken by the lobby void');
  assert(place(g, 'office', 2, 12, 9), 'rooms sit on top of the double lobby');
  assert(place(g, 'elevator', 0, 30, 4, 4), 'elevator runs in front of both floors of the lobby');
  const pieces = ents(g, 'lobby2');
  assert(pieces.length === 1 && pieces[0].top === 1, 'lobby stays one double-height piece');
  assert(!checkPlacement(g, 'lobby2', 3, 60, 10).ok && !checkPlacement(g, 'lobby2', 1, 60, 10).ok, 'only on the ground floor (covering floors 0–1)');
  const d = deserialize(serialize(g));
  assert(ents(d, 'lobby2').every((p) => p.top === 1), 'survives save/load');
});

test('parking: each stall covers 2 cars; offices 1, LG and co-work 2, restaurants 2, cafés 0', () => {
  const g = new Game('sandbox', 31);
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 56);
  assert(!checkPlacement(g, 'parking', -1, 0, 10).ok, 'width must be whole stalls');
  const deck = place(g, 'parking', -1, 0, 30);
  assert(deck, 'ten-stall deck');
  refreshVenues(g);
  assert(g.stalls === 0 && deck.linked === false, 'no ramp: parking spaces do not work');
  assert(place(g, 'ramp', -1, 30, 16), 'ramp next to the spaces');
  refreshVenues(g);
  assert(g.stalls === 10 && deck.linked, 'stall count ' + g.stalls);
  const units = [place(g, 'office', 1, 0, 9), place(g, 'office', 1, 9, 9), place(g, 'office', 1, 18, 9),
    place(g, 'officelg', 1, 27, 12), place(g, 'officelg', 1, 39, 12), place(g, 'cowork', 1, 51, 18)];
  for (const u of units) { assert(u, 'office placed'); u.leased = true; }
  assert(place(g, 'cafe', 1, 69, 10) && place(g, 'restaurant', 2, 0, 12), 'café and restaurant placed');
  computeServices(g);
  const pk = g.services.parking;
  assert(pk.need === 3 * 1 + 2 * 2 + 2 + 2 && pk.cap === 20, `11 spaces needed (3 offices + 2 LG×2 + co-work 2 + restaurant 2, café 0), 10 stalls cover 20 (${pk.need}/${pk.cap})`);
  while (g.minuteOfDay !== 12 * 60) g.step();              // a weekday noon: offices in, the bistro not open yet
  parkCars(g);
  assert(deck.parked === 3 + 4 + 2, `one car per space in use now (${deck.parked})`);
  g.parkingFee = 10;
  computeServices(g);
  assert(g.services.parking.need === 11, '$10 fee no longer trims demand');
});

test('bulldozing refunds 60% of the build cost (not for pre-built rooms or blank floor)', () => {
  const g = new Game('sandbox', 141);
  place(g, 'lobby', 0, 0, 60); utilities(g, 30);
  for (let f = 1; f <= 3; f++) place(g, 'floorpanel', f, 0, 30);
  const o = place(g, 'office', 1, 0, 9);
  let m = g.money; assert(demolish(g, o) && g.money === m + ROOMS.office.cost * 0.6, `office refund 60% (${g.money - m})`);
  const el = place(g, 'elevator', 0, 20, 4, 2), paid = el.paid;
  place(g, 'elevator', 3, 20, 4, 3);   // extend one floor
  assert(el.paid === paid + 10000, 'extensions add to what the shaft cost');
  m = g.money; demolish(g, el);
  assert(g.money === m + Math.round((paid + 10000) * 0.6), 'shaft refund includes its extensions');
  const blank = [...g.entities.values()].find((e) => e.type === 'floorpanel');
  m = g.money; demolish(g, blank); assert(g.money === m, 'blank floor returns nothing');
  const free = place(g, 'office', 2, 0, 9, 2, { free: true });
  m = g.money; demolish(g, free); assert(g.money === m, 'pre-built rooms return nothing');
});

test('missed housekeeping: satisfaction penalty grows 8 a night up to 24, and resets once cleaned', () => {
  const g = new Game('sandbox', 77);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  place(g, 'elevator', 0, 40, 4, 2);
  const o = place(g, 'office', 1, 31, 9);
  o.leased = true;   // no housekeeping in the tower
  const until = (h) => { do g.step(); while (g.minuteOfDay !== h * 60 + 1); };
  const pen = () => (o.reasons.find(([r]) => r.startsWith('Not cleaned')) || [, 0])[1];
  until(22); until(9);
  assert(o.overdue && o.missedNights === 1 && pen() === 8, `one missed night costs 8 (${o.missedNights}, ${pen()})`);
  until(9);
  assert(o.missedNights === 2 && pen() === 16, `two missed nights cost 16 (${pen()})`);
  until(9); until(9);
  assert(o.missedNights === 4 && pen() === 24, `capped at 24 (${pen()})`);
  assert(o.reasons.some(([r]) => r === 'Not cleaned for 4 nights'), 'reason names the nights missed');
  const hk = place(g, 'housekeeping', 1, 44, 10);
  assert(hk, 'housekeeping placed');
  for (let i = 0; i < 3 && o.dirty; i++) until(9);
  assert(!o.dirty && !o.overdue && !o.missedNights, 'a clean resets the count');
});

test('each mailroom holds the boxes for specific units (lowest mailroom serves the lowest units)', () => {
  const g = new Game('sandbox', 79);
  place(g, 'lobby', 0, 0, 100);
  utilities(g, 76);
  place(g, 'elevator', 0, 60, 4, 4);
  const offices = [];
  for (let f = 1; f <= 3; f++) for (let x = 0; x + 9 <= 54; x += 9) { const o = place(g, 'office', f, x, 9); if (o) { o.leased = true; offices.push(o); } }
  for (let f = 1; f <= 4; f++) corridor(g, f, 0, 64);
  const a = place(g, 'mailroom', 4, 0, 12), b = place(g, 'mailroom', 4, 12, 12);
  refreshVenues(g); hourly(g);
  const m = mailAssignments(g);
  const byA = offices.filter((o) => m.get(o.id) === a.id), byB = offices.filter((o) => m.get(o.id) === b.id);
  assert(byA.length === 18 && byB.length === 0, `first mailroom fills before the second (${byA.length}/${byB.length})`);
  const extra = place(g, 'office', 5, 0, 9); corridor(g, 5, 0, 64); extra.leased = true;
  const more = [extra]; for (let x = 9; x + 9 <= 54; x += 9) { const o = place(g, 'office', 5, x, 9); if (o) { o.leased = true; more.push(o); } }
  refreshVenues(g); hourly(g);
  const m2 = mailAssignments(g);
  assert([...m2.values()].filter((id) => id === a.id).length === 20 && more.some((o) => m2.get(o.id) === b.id), 'overflow goes to the second mailroom');
  assert(offices.every((o) => o.mailed) && more.every((o) => o.mailed), 'everyone has a box');
});

test('parking: every occupied home and hotel room needs a space; shortages cost homes up to 8, hotel rooms half that', () => {
  const g = new Game('sandbox', 83);
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 56);
  place(g, 'elevator', 0, 32, 4, 2);
  const homes = [place(g, 'studio', 1, 0, 8), place(g, 'apartment', 1, 8, 12), place(g, 'condo', 1, 20, 12)];
  const rooms = [place(g, 'hotel', 2, 16, 4), place(g, 'twin', 2, 20, 6), place(g, 'suite', 2, 0, 10)];
  assert(homes.every(Boolean) && rooms.every(Boolean), 'homes and hotel rooms placed');
  computeServices(g);
  assert(g.services.parking.need === 0, 'empty homes and hotel rooms need no space');
  for (const u of [...homes, ...rooms]) u.leased = true;
  computeServices(g);
  assert(g.services.parking.need === 6, `one space each (${g.services.parking.need})`);
  g.tier = 2;
  refreshVenues(g); hourly(g);
  const hit = (u) => u.reasons.find(([r]) => r === 'Not enough parking')?.[1];
  assert(hit(homes[1]) === 8 && hit(rooms[2]) === 4, `no parking costs homes 8 and hotel rooms 4 (${hit(homes[1])}, ${hit(rooms[2])})`);
});

test('shops, cafés and restaurants serve 8 customers per unit of width a day; a sold-out category costs the tower 5', () => {
  const g = new Game('sandbox', 87);
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 56);
  place(g, 'elevator', 0, 32, 4, 2);
  const o = place(g, 'office', 1, 23, 9); o.leased = true;
  const c1 = place(g, 'cafe', 1, 5, 10), c2 = place(g, 'bakery', 1, 15, 8);
  assert(c1 && c2, 'two cafés placed');
  refreshVenues(g);
  while (g.minuteOfDay !== 12 * 60) g.step();
  assert(dailyCapOf(c1) === 80 && dailyCapOf(c2) === 64, 'cap is 8 per unit of width');
  const who = { floor: 1, x: 25 };
  c1.servedToday = 80;
  assert(pickVenue(g, who, ['cafe']) === c2, 'a sold-out café sends sims to the other one');
  assert(!g.commerce?.cafe?.short, 'no shortage while another café has room');
  c2.servedToday = 64;
  const n0 = g.notifications.length;
  assert(pickVenue(g, who, ['cafe']) === null, 'every café sold out: nowhere to go');
  assert(g.commerce.cafe.short && g.notifications.slice(n0).some((n) => n.msg === 'Not enough Cafés & Quick Eats to meet demand.'), 'shortage flagged with a notification');
  pickVenue(g, who, ['cafe']);
  assert(g.notifications.filter((n) => n.msg.startsWith('Not enough Cafés')).length === 1, 'one notification a day per category');
  hourly(g);
  assert(o.reasons.some(([r, v]) => r === 'Not enough Cafés & Quick Eats' && v === 5), `tower-wide 5 satisfaction hit (${JSON.stringify(o.reasons)})`);
  daily(g);
  assert(c1.servedToday === 0 && g.commerce.cafe.short, 'counts reset at midnight; shortage carries into the next day');
  daily(g);
  assert(!g.commerce.cafe.short, 'a day with demand met clears it');
});

test("demand gauge: each sector's demand for new leases is its market scaled by its tenants' satisfaction", () => {
  const g = new Game('sandbox', 89);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  const offices = [place(g, 'office', 1, 0, 9), place(g, 'office', 1, 9, 9)];
  const home = place(g, 'apartment', 1, 18, 12);
  for (const u of [...offices, home]) u.leased = true;
  g.market = { office: 1, residential: 1, hotel: 1, retail: 1 };
  offices.forEach((o) => (o.sat = 95)); home.sat = 30;
  const d = computeDemand(g);
  assert(Math.abs(d.office - 1.5) < 1e-9, `happy offices raise commercial demand (${d.office})`);
  assert(Math.abs(d.residential - 0.2) < 1e-9, `unhappy residents cut residential demand (${d.residential})`);
  assert(Math.abs(d.hotel - (d.hotelEighths / 4) * (1 + hotelTierBoost(g.tier))) < 1e-9, 'hospitality follows its own 1/8 steps (times the tier bonus)');
  assert(demandSatFactor(70) === 1 && demandSatFactor(45) === 0.5 && demandSatFactor(100) === 1.6 && demandSatFactor(0) === 0.2, 'factor curve');
});

test('street demand: the city sends shoppers whether or not the venues exist; none built means a shortage', () => {
  const g = new Game('sandbox', 91);
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 56);
  place(g, 'elevator', 0, 32, 4, 2);
  const homes = [place(g, 'apartment', 1, 8, 12), place(g, 'apartment', 1, 20, 12)];
  for (const h of homes) { h.leased = true; spawnTenants(g, h); }
  g.tier = 2;
  const cafe = place(g, 'cafe', 1, 36, 10);
  while (g.minuteOfDay !== 12 * 60) g.step();   // lunchtime
  refreshVenues(g); computeDemand(g);
  assert(g.population() > 0, `people live here`);
  assert(cafe.powered && cafe.accessible, `café is open for business (${cafe.powered}, ${cafe.accessible})`);
  const agents0 = g.agents.length;
  let sent = 0;
  for (let i = 0; i < 20; i++) sent += streetDemand(g, 12).cafe;   // twenty lunch hours
  assert(sent > 0 && g.agents.length > agents0, `lunch passers-by head for the café (${sent})`);
  assert(!g.commerce?.cafe?.short, 'the café has room: no shortage');
  while (g.minuteOfDay !== 17 * 60) g.step();   // the after-work shopping hour
  for (let i = 0; i < 20; i++) streetDemand(g, 17);
  assert(!g.commerce?.shop?.short, 'Tier 2: a missing shop is no shortage yet');
  g.tier = 3;
  for (let i = 0; i < 20 && !g.commerce?.shop?.short; i++) streetDemand(g, 17);
  assert(g.commerce?.shop?.short && g.commerce.shop.unmetToday > 0, 'Tier 3: no shops built, street shoppers go unmet');
  cafe.servedToday = dailyCapOf(cafe);   // still open until 21:00, but sold out
  for (let i = 0; i < 20 && !g.commerce?.cafe?.short; i++) streetDemand(g, 12);
  assert(g.commerce?.cafe?.short, 'the only café sold out: street diners go unmet');
});

test('hospitality demand: zero to start, +1/8 per visitor draw (capped at 8/8), only ever lowered by guest satisfaction', () => {
  const g = new Game('sandbox', 93);
  g.tier = 2;
  place(g, 'lobby', 0, 0, 100);
  utilities(g, 76);
  const eighths = () => computeDemand(g).hotelEighths;
  assert(eighths() === 0 && computeDemand(g).hotel === 0, 'nothing to draw guests: zero');
  place(g, 'cafe', 1, 0, 10);
  assert(eighths() === 1, 'a café: 1/8');
  place(g, 'office', 1, 10, 9);
  assert(eighths() === 2, 'an office: 2/8');
  place(g, 'shop', 1, 19, 8); place(g, 'restaurant', 1, 27, 12);
  assert(eighths() === 4, 'a shop and a restaurant: 4/8');
  place(g, 'ramp', -1, 0, 16);
  assert(eighths() === 5, 'a parking ramp: 5/8');
  place(g, 'meeting', 1, 39, 8);
  assert(eighths() === 6, 'a meeting room: 6/8');
  g.tier = 3;
  assert(eighths() === 7, 'Tier 3: 7/8');
  place(g, 'conference', 1, 47, 8);
  assert(eighths() === 8, 'a conference room: 8/8');
  place(g, 'ballroom', 1, 55, 20, 2);
  assert(eighths() === 8, 'never more than 8/8');
  const tb = 1 + hotelTierBoost(g.tier);
  assert(Math.abs(computeDemand(g).hotel - 2 * tb) < 1e-9, 'full bar');
  const room = place(g, 'hotel', 1, 75, 4);
  room.sat = 95;
  assert(Math.abs(computeDemand(g).hotel - 2 * tb) < 1e-9, 'happy guests cannot push it past full');
  room.sat = 45;
  assert(Math.abs(computeDemand(g).hotel - tb) < 1e-9, 'unhappy guests halve it');
});

test('Bars & Gaming: tavern, country bar and event hall; 1/8 of workers, 66% of guests and 1/5 of residents want a bar', () => {
  assert(ROOMS.tavern.group === 'bar' && ROOMS.tavern.w === 10 && ROOMS.countrybar.w === 14 && ROOMS.eventhall.group === 'bar', 'the bar group');
  const g = new Game('sandbox', 95);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  const office = place(g, 'office', 1, 0, 9), home = place(g, 'apartment', 1, 9, 12);
  office.leased = home.leased = true;
  spawnTenants(g, office); spawnTenants(g, home);
  while (Math.floor(g.tick / TICKS_PER_DAY) % 7 !== 1 || g.minuteOfDay !== 60) g.step();   // a Tuesday, 01:00
  const worker = g.agents.find((a) => a.kind === 'worker'), resident = g.agents.find((a) => a.kind === 'resident');
  const share = (a, n = 1500) => { let k = 0; for (let i = 0; i < n; i++) { planDay(g, a); if (a.plan.some((p) => p.kinds?.includes('bar'))) k++; } return k / n; };
  const w = share(worker), r = share(resident);
  assert(w > 0.09 && w < 0.17, `about 1 in 8 workers (${w.toFixed(3)})`);
  assert(r > 0.15 && r < 0.25, `about 1 in 5 residents (${r.toFixed(3)})`);
  let gb = 0, gn = 0, gr = 0, gc = 0;
  const room = place(g, 'twin', 1, 21, 6);
  assert(room, 'hotel room placed');
  for (let i = 0; i < 200; i++) {
    const before = g.agents.length; spawnGuests(g, room);
    for (const a of g.agents.slice(before)) {
      gn++; if (a.plan.some((p) => p.kinds?.includes('bar'))) gb++;
      if (a.plan.some((p) => p.kinds?.includes('restaurant'))) gr++;
      if (a.plan.some((p) => p.kinds?.includes('cafe'))) gc++;
    }
  }
  assert(gn > 20 && gb / gn > 0.5 && gb / gn < 0.8, `about 66% of hotel guests (${gb}/${gn})`);
  assert(gc === gn, `every guest has breakfast at a café (${gc}/${gn})`);
  assert(gr / gn > 0.35 && gr / gn < 0.65, `about half dine at a restaurant (${gr}/${gn})`);
});

test('tower satisfaction below 60% halves demand; below 50% cuts it by 3/4 for two days', () => {
  const g = new Game('sandbox', 97);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  const home = place(g, 'apartment', 1, 0, 12);
  home.leased = true; spawnTenants(g, home);
  assert(g.population() > 0, 'people live here');
  g.avgSat = 75; assert(computeDemand(g).cut === 1, 'happy tower: full demand');
  g.avgSat = 55; assert(computeDemand(g).cut === 0.5, 'below 60%: halved');
  const n0 = g.notifications.length;
  g.avgSat = 45; assert(computeDemand(g).cut === 0.25, 'below 50%: cut by 3/4');
  assert(g.notifications.slice(n0).some((n) => /cut by three quarters/.test(n.msg)), 'a warning');
  g.avgSat = 80; g.tick += TICKS_PER_DAY;
  assert(computeDemand(g).cut === 0.25, 'still cut a day later, even after recovering');
  g.tick += TICKS_PER_DAY + 1;
  assert(computeDemand(g).cut === 1, 'back to full after two days');
});

test('skills: none at Tier 1; Speed Queen, Networked Cameras and Car Pool at Tier 2 for 5,000 points each', () => {
  assert(!SKILLS.some((k) => k.tier === 1) && SKILLS.filter((k) => k.tier === 2).length === 3 && SKILLS.every((k) => k.cost === 5000), 'three Tier 2 skills at 5,000');
  const g = new Game('sandbox', 99);
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 56);
  for (let x = 0; x + 9 <= 45; x += 9) place(g, 'office', 1, x, 9).leased = true;
  const hk = cleansPerDay(g), pt = patrolsPerNight(g), park = parkingDemand(g);
  assert(park === 5, `five offices need five spaces (${park})`);
  g.skills.speedqueen = true; g.skills.netcams = true; g.skills.carpool = true;
  assert(cleansPerDay(g) === hk + 1, 'Speed Queen: one more clean per housekeeper');
  assert(patrolsPerNight(g) === pt + 1, 'Networked Cameras: one more patrol per guard');
  for (let x = 45; x + 9 <= 80; x += 9) place(g, 'office', 2, x - 45, 9).leased = true;
  g.skills.carpool = false; const before = parkingDemand(g);
  g.skills.carpool = true;
  assert(parkingDemand(g) === Math.round(before * 0.9), `Car Pool: 10% less parking demand (${before} → ${parkingDemand(g)})`);
});

test('quarterly property tax (from Tier 2) is 0.5% of the tower value; 2 days in the red ends the game', () => {
  const g = new Game('sandbox', 101);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 0);
  place(g, 'office', 1, 0, 9);
  const value = towerValue(g);
  assert(value > 0, `the tower has a value (${value})`);
  g.tier = 1; g.tick = 90 * TICKS_PER_DAY - 1; g.step();
  assert(!g.taxDue, 'no tax at Tier 1');
  g.tier = 2; g.tick = 180 * TICKS_PER_DAY - 1; g.step();
  assert(g.taxDue && g.taxDue.amount === Math.round(value * 0.005), `tax bill of 0.5% at the end of a quarter (${g.taxDue?.amount})`);
  assert(g.notifications.some((n) => n.taxDue), 'the bill pops up');
  g.spend('taxes', g.taxDue.amount); g.taxDue = null;
  g.money = -1000; checkSolvency(g);
  assert(g.brokeSince != null && !g.gameOver, 'negative funds start the clock');
  g.tick += TICKS_PER_DAY; checkSolvency(g);
  assert(!g.gameOver, 'one day in: still in the game');
  g.money = 500; checkSolvency(g);
  assert(g.brokeSince == null, 'back above zero clears it');
  g.money = -1; checkSolvency(g); g.tick += 2 * TICKS_PER_DAY; checkSolvency(g);
  assert(g.gameOver && g.notifications.some((n) => n.gameOver), 'two days in the red: game over');
  const t0 = g.tick; g.step();
  assert(g.tick === t0, 'the simulation stops');
});

test('loans: from Tier 2, $100k or $200k over 6 or 12 months, higher rate on the short term, repaid weekly', () => {
  const a = loanQuote(100000, 6), b = loanQuote(100000, 12);
  assert(a.rate > b.rate, 'the 6-month loan has the higher rate');
  assert(a.weeks === 26 && b.weeks === 51, `weekly payments: ${a.weeks} and ${b.weeks}`);
  const g = new Game('sandbox', 103);
  g.tier = 1;
  assert(!takeLoan(g, 100000, 6).ok, 'no loans at Tier 1');
  g.tier = 2;
  const m0 = g.money;
  assert(takeLoan(g, 200000, 6).ok && g.money === m0 + 200000, 'borrowed $200,000');
  assert(!takeLoan(g, 200000, 12).ok, 'only one loan of each amount at a time');
  assert(takeLoan(g, 100000, 12).ok && g.loans.length === 2, 'a different amount can run alongside');
  assert(payOffLoan(g, 100000) && g.loans.length === 1 && g.loans[0].amount === 200000, 'pay off one loan by amount');
  const loan = g.loans[0], q = loanQuote(200000, 6);
  const paid0 = g.ledger.cur.loanpay || 0;
  for (let i = 0; i < 7 * TICKS_PER_DAY; i++) g.step();
  assert(loan.paymentsLeft === q.weeks - 1 && (g.ledger.cur.loanpay || 0) - paid0 === -q.weekly, `one weekly payment after a week (${loan.paymentsLeft} left)`);
  assert(payOffLoan(g, 200000) && g.loans.length === 0, 'paid off early');
  assert(Math.round(-(g.ledger.cur.loanpay)) === q.total + loanQuote(100000, 12).total, `repaid both loans in full`);
  g.tier = 1; assert(taxEstimate(g) === null, 'no tax estimate before Tier 2');
  g.tier = 2; const t = taxEstimate(g); assert(t && t.day % 90 === 0 && t.amount >= 0, 'next quarter tax estimate');
});

test('loans: Tier 3 adds $250k and $500k and a 24-month term (the cheapest rate) for every amount', () => {
  const g = new Game('sandbox', 105);
  g.tier = 2;
  assert(!takeLoan(g, 500000, 12).ok && !takeLoan(g, 100000, 24).ok, 'not at Tier 2');
  g.tier = 3;
  assert(loanQuote(100000, 24).rate < loanQuote(100000, 12).rate, '24 months has the lowest rate');
  assert(takeLoan(g, 500000, 24).ok && g.loans[0].weeks === Math.round(24 * 30 / 7), 'a $500,000 loan over 24 months');
});

test('backdrop: a new tower defaults to Sky City; the chosen backdrop and name survive a save', () => {
  const g = new Game('sandbox', 107);
  assert(g.theme === 'city', 'default backdrop');
  g.theme = 'desert'; g.towerName = 'Mirage Point';
  const back = deserialize(serialize(g));
  assert(back.theme === 'desert' && back.towerName === 'Mirage Point', `restored ${back.theme} / ${back.towerName}`);
});

test('Call Center: a Tier 2 office the size of a Co-work Hub for $50,000, 14 staff, no data line needed', () => {
  const d = ROOMS.callcenter;
  assert(d.kind === 'office' && d.tier === 2 && d.w === ROOMS.cowork.w && d.cost === 50000 && d.occupants === 14 && !d.data, 'definition');
  const g = new Game('climb', 109);
  g.money = 1e6;
  place(g, 'lobby', 0, 0, 40);
  g.tier = 1;
  assert(!checkPlacement(g, 'callcenter', 1, 0, 18).ok, 'locked at Tier 1');
  g.tier = 2;
  const c = checkPlacement(g, 'callcenter', 1, 0, 18);
  assert(c.ok && c.cost === 50000, `buildable at Tier ${g.tier} for $50,000 (${c.reason || c.cost})`);
  const cc = place(g, 'callcenter', 1, 0, 18);
  cc.leased = true; spawnTenants(g, cc);
  assert(g.agents.filter((a) => a.homeId === cc.id).length === 14, 'fourteen agents');
});

test('skill points: 1 per elevator floor extended and 1 per extra staff member hired (not for re-hires)', () => {
  const g = new Game('sandbox', 111);
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 30);
  const el = place(g, 'elevator', 0, 20, 4, 2);
  let p = g.points;
  place(g, 'elevator', 3, 20, 4, 5);   // extend three floors
  assert(el.top === 5 && g.points === p + 3, `three floors extended: +3 points (${g.points - p})`);
  const hk = place(g, 'housekeeping', 1, 0, 10) || place(g, 'housekeeping', 0, 0, 10);
  assert(hk, 'housekeeping placed');
  p = g.points;
  hireStaff(g, hk); hireStaff(g, hk);
  assert(g.points === p + 2, `two extra housekeepers: +2 points (${g.points - p})`);
  dismissStaff(g, hk); p = g.points; hireStaff(g, hk);
  assert(g.points === p, 'hiring back up to a level already reached earns nothing (no farming)');
});

test('demand: Tier 1 gets a free 1/8 boost in every sector; it goes away at Tier 2', () => {
  const g = new Game('sandbox', 113);
  g.market = { office: 1, residential: 1, hotel: 1, retail: 1 };
  g.tier = 2; const d2 = { ...computeDemand(g) };
  g.tier = 1; const d1 = computeDemand(g);
  for (const k of ['residential', 'office', 'retail', 'hotel']) assert(Math.abs(d1[k] - d2[k] - 0.25) < 1e-9, `${k} is 1/8 of the gauge higher at Tier 1`);
  assert(d1.hotel === 0.25, 'hospitality starts on 1/8 instead of nothing');
});

test("Bars & Gaming: the Hotel Bar needs a Reception; Saturday's opens at Tier 2; both 12 wide", () => {
  assert(ROOMS.hotelbar.group === 'bar' && ROOMS.saturdays.group === 'bar' && ROOMS.hotelbar.w === 12 && ROOMS.saturdays.w === 12, 'two more bar styles, 12 wide');
  const g = new Game('sandbox', 115);
  g.tier = 1;
  place(g, 'lobby', 0, 0, 80);
  const no = checkPlacement(g, 'hotelbar', 1, 0, 12);
  assert(!no.ok && /Reception/.test(no.reason), `no reception: ${no.reason}`);
  assert(!checkPlacement(g, 'saturdays', 1, 0, 12).ok, "Saturday's is Tier 2");
  assert(place(g, 'reception', 1, 40, 20), 'reception built');
  assert(checkPlacement(g, 'hotelbar', 1, 0, 12).ok, 'the Hotel Bar can now be built');
  g.tier = 2;
  assert(checkPlacement(g, 'saturdays', 1, 0, 12).ok, "Saturday's at Tier 2");
});

test('satisfied hours: 1 point above 75%, 2 above 80%, 3 above 85%, 4 above 90%', () => {
  const cases = [[75, 0], [76, 1], [80, 1], [81, 2], [85, 2], [86, 3], [90, 3], [91, 4], [100, 4]];
  for (const [sat, pts] of cases) assert(satPointsPerHour(sat) === pts, `${sat}% earns ${pts} (${satPointsPerHour(sat)})`);
});

test("Cynthia's challenge: offered on January 10th of year one; 20 new offices or hotel rooms in 90 days", () => {
  const g = new Game('sandbox', 117);
  place(g, 'lobby', 0, 0, 110);
  utilities(g, 0);
  const home = place(g, 'apartment', 1, 90, 12); home.leased = true; spawnTenants(g, home);
  g.tick = 8 * TICKS_PER_DAY + 9 * 60 - 1; g.step();
  assert(!g.challengeOffered, 'not before January 10th');
  g.tick = 9 * TICKS_PER_DAY + 9 * 60 - 1; g.step();
  assert(g.challengeOffered && g.cynthiaMsg === 'offer', 'Cynthia appears');
  const mA = g.money;
  assert(acceptChallenge(g, 'offices') && challengeProgress(g).built === 0 && challengeProgress(g).daysLeft === 90, 'accepted: 0 of 20, 90 days');
  assert(g.money === mA + 75000, `a $75,000 starting bonus on accepting (${g.money - mA})`);
  const p0 = g.points, m0 = g.money;
  for (let i = 0; i < 20; i++) place(g, 'office', 1 + Math.floor(i / 10), (i % 10) * 9, 9, 1 + Math.floor(i / 10), { free: true });
  assert(challengeProgress(g).built === 20, 'twenty offices built');
  g.tick += 59; g.step();
  assert(g.challenge.state === 'won' && g.points >= p0 + 1000 && g.money >= m0 + 300000 - 5000, 'reward: 1,000 points and $300,000');
  // Failing: a fresh game that accepts and lets the clock run out.
  const f = new Game('sandbox', 118);
  f.money = 1e6; f.tick = 50 * TICKS_PER_DAY;
  acceptChallenge(f, 'hotel');
  const fm = f.money;
  f.tick = (50 + 90) * TICKS_PER_DAY + 60 - 1; f.step();
  assert(f.challenge.state === 'failed' && f.money <= fm - 50000 && f.challengePenaltyUntil > f.tick, 'failure: $50,000 and a week of lower satisfaction');
  const d = new Game('sandbox', 119); declineChallenge(d);
  assert(d.challenge.state === 'declined' && !challengeProgress(d), 'declining is allowed');
});

test('major fires: Standard every 6 months, Hard every 5; security puts it out; -10 satisfaction for 2 days', () => {
  const g = new Game('sandbox', 121);
  g.difficulty = 'standard';
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 50);
  for (let x = 0; x + 9 <= 45; x += 9) { const o = place(g, 'office', 1, x, 9); o.leased = true; spawnTenants(g, o); }
  assert(place(g, 'stairs', 0, 45, 4) && place(g, 'security', 1, 49, 12), 'stairs and a security office');
  let fires = 0, shocked = 0, seen = false;
  for (let d = 0; d < 360; d++) {
    for (let i = 0; i < TICKS_PER_DAY; i++) {
      g.step();
      const burning = [...g.entities.values()].some((e) => e.fire);
      if (burning && !seen) { fires++; seen = true; } else if (!burning) seen = false;
    }
    if (g.fireShockUntil > g.tick) shocked++;
  }
  assert(g.bigFireWindow === 1, `both 6-month windows had their fire (${g.bigFireWindow})`);
  assert(fires >= 2, `at least two fires in a year (${fires})`);
  assert(shocked >= 2 && shocked <= 6, `about two days of shock per fire (${shocked} days)`);
  const hard = new Game('sandbox', 123); hard.difficulty = 'hard'; hard.satBonus = 100;   // keep the lone tenant from moving out
  place(hard, 'lobby', 0, 0, 40); utilities(hard, 0); place(hard, 'stairs', 0, 9, 4);
  const ho = place(hard, 'office', 1, 0, 9); ho.leased = true; spawnTenants(hard, ho);
  for (let i = 0; i < 300 * TICKS_PER_DAY; i++) hard.step();
  assert(hard.bigFireWindow === 1, `hard: a fire in each 5-month window (${hard.bigFireWindow})`);
  const easy = new Game('sandbox', 122); easy.difficulty = 'easy';
  place(easy, 'lobby', 0, 0, 40); utilities(easy, 0);
  const o = place(easy, 'office', 1, 0, 9); o.leased = true; spawnTenants(easy, o);
  for (let i = 0; i < 200 * TICKS_PER_DAY; i++) easy.step();
  assert(easy.bigFireWindow == null, 'easy: no scheduled fires');
});

test('a Hotel Bar lifts hospitality demand by 10%, restrooms by 5%', () => {
  const g = new Game('sandbox', 125);
  g.tier = 2;
  place(g, 'lobby', 0, 0, 100);
  utilities(g, 70);
  place(g, 'cafe', 1, 0, 10); place(g, 'office', 1, 10, 9); place(g, 'reception', 1, 19, 20);
  const before = computeDemand(g).hotel;
  assert(before > 0 && place(g, 'hotelbar', 1, 39, 12), 'hotel bar built');
  assert(Math.abs(computeDemand(g).hotel - before * 1.1) < 1e-9, `+10% (${before} → ${computeDemand(g).hotel})`);
  const withBar = computeDemand(g).hotel;
  assert(place(g, 'restroom', 1, 51, 6), 'restroom built');
  assert(Math.abs(computeDemand(g).hotel - withBar * 1.05) < 1e-9, 'restrooms add another 5%');
  const withRR = computeDemand(g).hotel;
  g.marketing = { ota: true };
  assert(Math.abs(computeDemand(g).hotel - withRR * 1.1) < 1e-9, 'the OTA campaign adds 10%');
  const m = g.money; daily(g);
  assert(g.ledger.cur.marketing === -100, 'and costs $100 a day');
  g.marketing = { ota: true, influencer: true };
  assert(Math.abs(computeDemand(g).hotel - withRR * 1.1 * 1.05) < 1e-9, 'the Influencer Program compounds another 5%');
  g.marketing = { ota: true, influencer: true, social: true };
  assert(Math.abs(computeDemand(g).hotel - withRR * 1.1 * 1.05 * 1.15) < 1e-9, 'Social Media Campaigns compound another 15%');
  daily(g);
  assert(g.ledger.cur.marketing === -100 - 450, 'all three cost $450 a day');
});

test('hotel rooms stacked on hotel rooms cost 25% less', () => {
  const g = new Game('sandbox', 127);
  g.tier = 3;
  place(g, 'lobby', 0, 0, 60);
  place(g, 'hotel', 1, 0, 4); place(g, 'hotel', 1, 4, 4); place(g, 'office', 1, 8, 9);
  assert(checkPlacement(g, 'hotel', 2, 0, 4).cost === 22000 * 0.75, 'a Single on a Single: 25% off');
  assert(checkPlacement(g, 'twin', 2, 1, 6).cost === 32000 * 0.75, 'a Twin across two Singles: 25% off');
  assert(checkPlacement(g, 'twin', 2, 4, 6).cost === 32000, 'partly over an office: full price');
  assert(checkPlacement(g, 'hotel', 1, 20, 4).cost === 22000, 'on the lobby: full price');
});

test('the Mayor wires $50,000 at 50 hotel rooms and again at 30 offices (once each)', () => {
  const g = new Game('sandbox', 129);
  place(g, 'lobby', 0, 0, 100);
  utilities(g, 76);
  for (let f = 1; f <= 3; f++) for (let x = 0; x + 4 <= 68; x += 4) place(g, 'hotel', f, x, 4, f, { free: true });
  const rooms = [...g.entities.values()].filter((e) => e.type === 'hotel');
  assert(rooms.length >= 50, `${rooms.length} hotel rooms`);
  hourly(g);
  assert(mayorGiftDue(g) === 'tif', 'the Mayor has something to say');
  const m = g.money;
  assert(payMayorGift(g, 'tif') && g.money === m + 50000, 'the $50,000 arrives with his message');
  assert(!payMayorGift(g, 'tif') && g.money === m + 50000 && mayorGiftDue(g) !== 'tif', 'only once');
  for (let f = 4; f <= 8; f++) for (let x = 0; x + 9 <= 63; x += 9) place(g, 'office', f, x, 9, f, { free: true });
  payMayorGift(g, 'casino');   // Cynthia's slot-machine news came due at 40 hotel rooms
  hourly(g);
  assert(mayorGiftDue(g) === 'safety', 'thirty offices: the community-safety cut');
  const m2 = g.money;
  assert(payMayorGift(g, 'safety') && g.money === m2 + 50000, 'another $50,000');
  for (let f = 9; f <= 10; f++) for (let x = 0; x + 4 <= 60; x += 4) place(g, 'hotel', f, x, 4, f, { free: true });
  hourly(g);
  assert(mayorGiftDue(g) === 'meetup', 'sixty hotel rooms: Cynthia borrows the lobby');
  const m3 = g.money;
  assert(payMayorGift(g, 'meetup') && g.money === m3 + 10000, 'and leaves $10,000');
  assert(place(g, 'ballroom', 11, 0, 20, 12, { free: true }), 'a ballroom');
  hourly(g);
  assert(mayorGiftDue(g) === 'ballroom', 'the Mayor books the ballroom');
  const m4 = g.money;
  assert(payMayorGift(g, 'ballroom') && g.money === m4 + 25000, 'with a $25,000 deposit');
});

test("the Gambling Den: locked until Cynthia's message at 40 hotel rooms; needs patrols; crime without security", () => {
  const g = new Game('sandbox', 131);
  place(g, 'lobby', 0, 0, 100);
  utilities(g, 76);
  assert(!checkPlacement(g, 'gamblingden', 1, 0, 8).ok, 'locked at first');
  for (let f = 1; f <= 2; f++) for (let x = 0; x + 4 <= 80; x += 4) place(g, 'hotel', f, x, 4, f, { free: true });
  hourly(g);
  assert(mayorGiftDue(g) === 'casino', 'forty hotel rooms: Cynthia has an idea');
  assert(!checkPlacement(g, 'gamblingden', 3, 0, 8).ok, 'still locked until her message appears');
  payMayorGift(g, 'casino');
  assert(g.unlocks.gamblingden && checkPlacement(g, 'gamblingden', 3, 0, 8).ok, 'unlocked');
  const mDen = g.money;
  const den = place(g, 'gamblingden', 3, 0, 8);
  assert(den && Math.abs(g.money - (mDen - ROOMS.gamblingden.cost / 2)) < 1e-6 && g.denRebatePaid, 'the first den is half price: the EDC reimburses 50% straight away');
  assert(needsPatrol(den), 'needs a nightly patrol');
  g.marketing = {}; const dmDen = computeDemand(g).hotel; g.entities.delete(den.id); const dmNo = computeDemand(g).hotel; g.entities.set(den.id, den);
  assert(dmNo > 0 && Math.abs(dmDen - dmNo * 1.1) < 1e-9, `+10% hotel demand (${dmNo} → ${dmDen})`);
  const o = place(g, 'office', 3, 8, 9); o.leased = true; spawnTenants(g, o);
  refreshVenues(g);
  assert(denCrime(g) === 5, 'no Security Office: crime costs every unit 5 satisfaction');
  assert(place(g, 'security', 3, 17, 12), 'security office built'); refreshVenues(g);
  assert(denCrime(g) === 0, 'security handles it');
  const m2 = g.money, den2 = place(g, 'gamblingden', 3, 29, 8);
  assert(den2 && Math.abs(g.money - (m2 - ROOMS.gamblingden.cost)) < 1e-6, 'a second den is full price');
});

test('ballrooms: booked on some days by hospitality demand; $2,000 on weekdays, $4,000 on weekends', () => {
  const g = new Game('sandbox', 133);
  g.tier = 2;
  place(g, 'lobby', 0, 0, 60);
  utilities(g, 36);
  const b = place(g, 'ballroom', 1, 0, 20, 2, { free: true });
  assert(b, 'ballroom');
  // Draws for hospitality demand (a café, an office, a restaurant) and stairs so the ballroom is reachable.
  assert(place(g, 'cafe', 1, 20, 10) && place(g, 'office', 1, 30, 9) && place(g, 'restaurant', 1, 39, 12) && place(g, 'stairs', 0, 51, 4) && place(g, 'floorpanel', 1, 51, 6, 1, { free: true }), 'the rest of the floor');
  let wk = 0, we = 0, wkDays = 0, weDays = 0, earned = 0;
  for (let d = 0; d < 70; d++) {
    for (let i = 0; i < TICKS_PER_DAY; i++) {
      const before = g.ledger.cur.events || 0;
      g.step();
      const got = (g.ledger.cur.events || 0) - before;
      if (got > 0) { earned++; const weekend = Math.floor((g.tick - 1) / TICKS_PER_DAY) % 7 >= 5; if (weekend) { we++; assert(got === 4000, `weekend booking pays $4,000 ($${got})`); } else { wk++; assert(got === 2000, `weekday booking pays $2,000 ($${got})`); } }
      if (g.minuteOfDay === 19 * 60 && b.bookedDay === Math.floor(g.tick / TICKS_PER_DAY)) assert(b.inUse, 'in use at 19:00 when booked');
    }
    if (d % 7 >= 5) weDays++; else wkDays++;
  }
  assert(earned > 5 && earned < 70, `booked on some days, not every day (${earned}/70)`);
  assert(ballroomBookingChance(g, false) > ballroomBookingChance({ demand: { hotel: 0.2 } }, false), 'more bookings with higher demand');
});

test('hospitality demand: +5% at Tier 2, compounding another 5% at Tier 3 and Tier 4', () => {
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  assert(hotelTierBoost(1) === 0 && near(hotelTierBoost(2), 0.05) && near(hotelTierBoost(3), 0.1025) && near(hotelTierBoost(4), 0.157625) && near(hotelTierBoost(5), 0.157625), 'compounding tier steps');
});

test('every café, restaurant, bar and meeting room lifts retail demand 5%, compounding', () => {
  const g = new Game('sandbox', 131);
  g.tier = 2;
  place(g, 'lobby', 0, 0, 100);
  utilities(g, 70);
  const base = computeDemand(g).retail - (g.demand.boost || 0);
  assert(g.demand.venues === 0, 'no venues yet');
  assert(place(g, 'cafe', 1, 0, 10) && place(g, 'restaurant', 1, 10, 12) && place(g, 'tavern', 1, 22, 10) && place(g, 'meeting', 1, 32, 8), 'one of each built');
  const after = computeDemand(g).retail - (g.demand.boost || 0);
  assert(g.demand.venues === 4, `four venues counted (${g.demand.venues})`);
  assert(Math.abs(after - base * 1.05 ** 4) < 1e-9, `×1.05^4 (${base} → ${after})`);
  assert(place(g, 'shop', 1, 40, 8) && computeDemand(g).venues === 4, 'shops do not count');
});

test('office marketing: social media +10% and business journal +5% office demand, compounding', () => {
  const g = new Game('sandbox', 133);
  const off0 = computeDemand(g).office - (g.demand.boost || 0), hot0 = g.demand.hotel;
  g.marketing = { officeSocial: true };
  assert(Math.abs(computeDemand(g).office - (g.demand.boost || 0) - off0 * 1.1) < 1e-9, 'social media adds 10%');
  g.marketing = { officeSocial: true, journal: true };
  assert(Math.abs(computeDemand(g).office - (g.demand.boost || 0) - off0 * 1.1 * 1.05) < 1e-9, 'journal compounds another 5%');
  assert(g.demand.hotel === hot0, 'office campaigns leave hotel demand alone');
  const m = g.ledger.cur.marketing || 0; daily(g);
  assert((g.ledger.cur.marketing || 0) - m === -350, 'office campaigns cost $350 a day');
});

test('satisfaction panel: per-category averages with positive and negative effects', () => {
  const g = new Game('sandbox', 83);
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 56);
  place(g, 'elevator', 0, 32, 4, 2);
  const homes = [place(g, 'studio', 1, 0, 8), place(g, 'apartment', 1, 8, 12)];
  const rooms = [place(g, 'hotel', 2, 16, 4), place(g, 'suite', 2, 0, 10)];
  for (const u of homes) { u.leased = true; u.rentLevel = 0; }
  g.tier = 2;
  refreshVenues(g); hourly(g);
  const b = satBreakdown(g);
  assert(b.residential.n === 2 && b.hotel.n === 2 && b.office.n === 0 && b.office.avg === null, 'counts per category');
  assert(Math.abs(b.residential.avg - (homes[0].sat + homes[1].sat) / 2) < 1e-9, 'average satisfaction');
  assert(b.residential.neg.some(([r, v]) => r === 'Not enough parking' && Math.abs(v - 8) < 1e-9), 'negatives averaged per unit');
  assert(b.hotel.neg.some(([r, v]) => r === 'Not enough parking' && Math.abs(v - 4) < 1e-9), 'hotel parking at half');
  assert(b.residential.pos.some(([r]) => r === 'Low rent'), 'positives listed');
  assert(b.residential.neg.every(([, v], j, a) => j === 0 || a[j - 1][1] >= v), 'biggest first');
});

test('Rooftop HOTEL Sign: Hotel category, Tier 2, 12 wide, roof only with open sky above', () => {
  const d = ROOMS.hotelsign;
  assert(d.cat === 'Hotel' && d.tier === 2 && d.w === 12 && d.placement === 'roof', 'defined');
  const g = new Game('sandbox', 141);
  g.tier = 2;
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 50);
  assert(place(g, 'office', 1, 0, 9) && place(g, 'office', 1, 9, 9), 'roof to stand on');
  assert(place(g, 'hotelsign', 2, 2, 12), 'placed on the roof');
  assert(!place(g, 'hotelsign', 2, 30, 12), 'needs support below');
  g.tier = 1; assert(!checkPlacement(g, 'hotelsign', 2, 20, 12).ok, 'locked at Tier 1');
});

test('Gambling Den: listed under Bars & Gaming, but its own guest choice, not a bar', () => {
  const d = ROOMS.gamblingden;
  assert(d.menuGroup === 'bar' && !d.group, 'menu group only: not in the bar group');
  const g = new Game('sandbox', 151);
  place(g, 'lobby', 0, 0, 80);
  utilities(g, 50);
  place(g, 'elevator', 0, 32, 4, 2);
  const rooms = [];
  for (let x = 0; x + 4 <= 32; x += 4) rooms.push(place(g, 'hotel', 1, x, 4));
  let n = 0, den = 0, bar = 0;
  for (let k = 0; k < 25; k++) for (const r of rooms) {
    spawnGuests(g, r);
    for (const a of g.agents.filter((a) => a.homeId === r.id)) { n++; if (a.plan.some((p) => p.kinds?.includes('gamblingden'))) den++; if (a.plan.some((p) => p.kinds?.includes('bar'))) bar++; }
    g.agents = g.agents.filter((a) => a.homeId !== r.id);
  }
  assert(n > 100 && Math.abs(den / n - GUEST_DEN_SHARE) < 0.1, `about 1 in 4 guests plan a visit to the den (${den}/${n})`);
  assert(bar / n > 0.5, 'and bar visits are separate');
});

{
  // The bulldozer takes lobbies up one tile at a time, leaving blank floor only where something needs support.
  const g = new Game('sandbox', 7); g.money = 1e7;
  const lob = place(g, 'lobby', 0, 10, 20);
  const before = g.money;
  assert(demolishTile(g, lob, 15), 'lobby tile demolished');
  const lobs = ents(g, 'lobby');
  assert(lobs.length === 2 && lobs.map((e) => e.w).sort((a, b) => a - b).join() === '5,14', 'lobby split around the removed tile');
  assert(!cellAt(g, 0, 15), 'removed tile is empty');
  assert(g.money > before, 'tile salvage paid');
  place(g, 'office', 1, 20, 9);
  const under = entityAt(g, 0, 22);
  assert(demolishTile(g, under, 22) && ents(g, 'floorpanel').some((e) => e.floor === 0 && e.x === 22), 'lobby tile under a room leaves blank floor');
  const g2 = place(g, 'lobby2', 0, 40, 6);
  assert(demolishTile(g, g2, 42) && !cellAt(g, 0, 42) && !cellAt(g, 1, 42), 'Lobby - 2 FLR tile clears both floors');
  assert(ents(g, 'lobby2').length === 2, 'Lobby - 2 FLR split');
  log('ok bulldozer removes lobbies one tile at a time');
}

{
  // Satisfaction panel, Commerce: cafés, restaurants and bars with today's customers and daily capacity.
  const g = new Game('sandbox', 9); g.money = 1e7;
  place(g, 'lobby', 0, 0, 80);
  const cafe = place(g, 'cafe', 1, 5, 10);
  cafe.servedToday = 30;
  g.commerce = { cafe: { short: true, unmetToday: 4, notifiedDay: 0 } };
  const b = commerceBreakdown(g);
  assert(b.map((c) => c.group).join() === 'cafe,restaurant,bar', 'three commerce lines');
  const c = b[0];
  assert(c.n === 1 && c.served === 30 && c.cap === 80, `café usage 30 / 80 (${c.served} / ${c.cap})`);
  assert(c.neg.some(([r]) => /satisfaction tower-wide/.test(r)) && c.neg.some(([r]) => /4 customers turned away/.test(r)), 'shortage factors listed');
  assert(b[1].n === 0 && b[2].n === 0, 'no restaurants or bars yet');
  log('  ok  satisfaction panel: Commerce shows cafés, restaurants and bars with usage, capacity and factors');
}

{
  // Satisfaction panel: yesterday's breakdown is kept at midnight, before the daily counters reset.
  const g = new Game('sandbox', 9); g.money = 1e7;
  place(g, 'lobby', 0, 0, 80);
  const cafe = place(g, 'cafe', 1, 5, 10);
  while (g.minuteOfDay !== 23 * 60) g.step();
  cafe.servedToday = 25;
  while (g.minuteOfDay !== 1) g.step();
  const y = g.satYesterday;
  assert(y && y.day === g.day - 1, 'yesterday snapshot taken at midnight');
  assert(y.commerce[0].served === 25 && cafe.servedToday === 0, `yesterday keeps the day's customers (${y.commerce[0].served})`);
  assert(y.sat.residential && y.sat.hotel && y.sat.office, 'all categories in the snapshot');
  assert(deserialize(serialize(g)).satYesterday?.commerce[0].served === 25, 'yesterday survives a save');
  log('  ok  satisfaction panel: Today / Yesterday, with yesterday snapshotted at midnight and saved');
}

log(failures ?`\n${failures} test(s) failed` : '\nall tests passed');
