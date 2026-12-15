// Power grid, market demand, leasing, satisfaction, daily accounting and tier progression.
import { TIER_GIFTS, solarOutput, BALLROOM_BOOST, MEETING_BOOST, MEETING_MIN_OCC, POINTS, MAIL, needsMail, MONTH_DAYS, ROOMS, POWER, TICKS_PER_DAY, RENT_LEVELS, TIERS, SERVICES, MAX_TIER, isShaft, PEDESTRIAN, groupOf, stallsOf, needsWater, needsData, HOUSEKEEPING, needsNightlyClean, SECURITY, needsPatrol, MAINTENANCE, needsMaintenance, RECEPTION, DECOR_RANGE, DECOR_BONUS, PARKING_FEES, utilMult, parkSpacesOf, shuttleLevel, shuttleCutAt, COMMERCE, COMMERCE_GROUPS, soldOut, dailyCapOf, STREET, streetWeight, HOTEL_DRAWS, cleansPerDay, patrolsPerNight, hasSkill, CARPOOL_CUT, TAX, GRACE_DAYS, LOANS, loanQuote, loanAmounts, loanTerms, satPointsPerHour, CHALLENGE, BIG_FIRE, MARKETING, marketingBoost, DEN_CRIME_SAT } from './config.js';
import { findRoute, speedOf } from './transit.js';
import { lobbyExtent, cellAt, towerValue } from './world.js';
import { groupUnlocked, recordShortage, altVenue, spawnTenants, spawnGuests, spawnVisitor, spawnVip, evictRoom, isOpen, planDay, staffCount, metroStation, METRO_SHARE } from './agents.js';

const SHED_ORDER = ['garden', 'commercial', 'parking', 'metro', 'office', 'escalator', 'recycling', 'maintenance', 'housekeeping', 'hotel', 'residential', 'clinic', 'security', 'datacenter', 'lobby'];

function roomDraw(room, hour, weekday, game) {
  const def = ROOMS[room.type];
  if (!def.power || room.damaged) return 0;
  switch (def.kind) {
    case 'lobby': return def.power * room.w;
    case 'office': return room.leased && (weekday || def.flex) && hour >= 7 && hour < 19 ? def.power : room.leased ? def.power * 0.15 : 0.1;
    case 'residential': return !room.leased ? 0.1 : (hour >= 17 && hour < 24) || (hour >= 6 && hour < 8) ? def.power : def.power * 0.35;
    case 'hotel': return room.leased ? def.power : 0.2;
    case 'commercial': return isOpen(game, room) ? def.power : def.power * 0.1;
    case 'datacenter': return room.leased ? def.power : 0.5;
    default: return def.power;
  }
}

export function solarExposed(game, e) {
  for (let x = e.x; x < e.x + e.w; x++) if (cellAt(game, e.floor + 1, x)) return false;
  return true;
}

export function tickPower(game) {
  const p = game.power;
  const minute = game.tick % TICKS_PER_DAY;
  const hour = minute / 60;
  const weekday = Math.floor(game.tick / TICKS_PER_DAY) % 7 < 5;
  const ev = game.activeEvent?.kind;
  const sun = Math.max(0, Math.sin(Math.PI * (hour - 6) / 13)) * (ev === 'storm' ? 0.15 : 1);

  let demand = 0, solar = 0, batteryCap = 0, banks = 0, substations = 0, substationCap = 0;
  for (const e of game.entities.values()) {
    if (isShaft(e)) { for (const c of e.cars) demand += c.moving ? 3.5 * speedOf(e) : 0.3; continue; }
    const def = ROOMS[e.type];
    if (def.kind === 'substation') { if (!e.damaged && !e.fire) { substations++; substationCap += def.capacity * utilMult(e); } continue; }
    if (def.kind === 'solar') { if (solarExposed(game, e)) solar += solarOutput(e, sun); continue; }
    if (def.kind === 'battery') { batteryCap += def.storage; banks++; continue; }
    demand += roomDraw(e, hour, weekday, game);
  }
  if (ev === 'heatwave') demand *= 1.3;
  // The substations are the grid connection: their combined capacity is how much the tower can draw.
  const gridCap = substationCap * (ev === 'storm' ? 0.75 : 1);
  const peak = hour >= POWER.peakStart && hour < POWER.peakEnd;
  const price = (peak ? POWER.pricePeak : POWER.priceOffPeak) * (game.scenario.priceMult || 1);
  const rate = POWER.batteryRate * banks;
  p.stored = Math.min(p.stored, batteryCap);

  // Everything flows through the substations: load beyond their capacity can't be served at all.
  const overload = Math.max(0, demand - substationCap);
  const served = demand - overload;
  let need = served - solar;
  let battery = 0, grid = 0, exported = 0;
  if (need < 0) {
    const charge = Math.min(-need, rate, (batteryCap - p.stored) / POWER.batteryEff * 60);
    battery = -charge;
    exported = -need - charge;
    need = 0;
  } else {
    if (peak) { battery = Math.min(need, rate, p.stored * 60); need -= battery; }
    grid = Math.min(need, gridCap);
    need -= grid;
    if (need > 0 && !peak) { const extra = Math.min(need, rate - battery, p.stored * 60); battery += extra; need -= extra; }
  }
  // Off-peak top-up from spare grid capacity overnight.
  if (hour < 6 && battery <= 0 && p.stored < batteryCap) {
    const charge = Math.min(gridCap - grid, rate + battery, (batteryCap - p.stored) / POWER.batteryEff * 60);
    if (charge > 0) { grid += charge; battery -= charge; }
  }
  p.stored = Math.max(0, Math.min(batteryCap, p.stored - (battery > 0 ? battery / 60 : (battery / 60) * POWER.batteryEff)));
  const shortage = Math.max(0, need) + overload;
  const offline = substations === 0;
  if (offline && !p.offlineWarned && demand > 0) {
    p.offlineWarned = true;
    game.notify('No working Electric Substation: the tower has no power and elevators are stopped. Build one on the ground floor or in the basement.', 'bad');
  } else if (!offline && p.offlineWarned) {
    p.offlineWarned = false;
    game.notify('Substation online: power restored.', 'good');
  }

  Object.assign(p, { demand, solar, grid, offline, substations, substationCap, overload, battery, exported, shortage, batteryCap, sun, price, gridCapNow: gridCap });
  const t = game.stats.today;
  t.gridKWh += grid / 60;
  t.totalKWh += demand / 60;
  if (grid > 0) game.spend('power', (grid / 60) * price);
  if (exported > 0) game.earn('export', (exported / 60) * POWER.exportPrice);
  if (shortage > 0) t.brownoutMin++;

  if (game.tick % 10 === 0 || (shortage > 0) !== p.wasShort || offline !== p.wasOffline) {
    shedLoad(game, shortage, hour, weekday, offline);
    computeWater(game);
    computeData(game);
    // Leased data centers without a network connection rack up outage minutes, like a power cut.
    for (const e of game.entities.values()) if (e.leased && e.connected === false && ROOMS[e.type].kind === 'datacenter') e.outageMin += 10;
  }
  p.wasShort = shortage > 0;
  p.wasOffline = offline;
}

// Water: each powered pump room supplies a number of rooms anywhere in the tower (no height limit).
// Rooms are supplied from the bottom up; anything over capacity runs dry.
export function computeWater(game) {
  const pumps = [], users = [];
  for (const e of game.entities.values()) {
    if (isShaft(e) || PEDESTRIAN.has(e.type)) continue;
    if (ROOMS[e.type].kind === 'pump') { if (e.powered !== false && !e.damaged && !e.fire) pumps.push({ reach: Infinity, left: Math.round(ROOMS.pump.serves * utilMult(e)), cap: Math.round(ROOMS.pump.serves * utilMult(e)) }); }
    else if (needsWater(e.type)) users.push(e);
  }
  users.sort((a, b) => a.floor - b.floor);
  pumps.sort((a, b) => a.reach - b.reach);
  let served = 0;
  for (const u of users) {
    const p = pumps.find((q) => q.left > 0 && q.reach >= u.floor);
    const was = u.watered;
    u.watered = !!p;
    if (p) { p.left--; served++; }
    if (was !== u.watered) game.dirty = true;
  }
  const prev = game.water;
  game.water = { pumps: pumps.length, cap: pumps.reduce((n, q) => n + q.cap, 0), users: users.length, served, dry: users.length - served };
  if (prev && prev.dry === 0 && game.water.dry > 0)
    game.notify(pumps.length ? `${game.water.dry} room(s) have no running water. Add a Water Pump Room (each serves 60 rooms anywhere in the tower).` : 'No Water Pump Room: homes, hotels, restaurants and restrooms cannot operate.', 'bad');
}

// Data: each powered Telecom Room connects a number of business units anywhere in the building.
export function computeData(game) {
  let cap = 0, rooms = 0;
  const users = [];
  for (const e of game.entities.values()) {
    if (isShaft(e) || PEDESTRIAN.has(e.type)) continue;
    const def = ROOMS[e.type];
    if (def.kind === 'telecom') { rooms++; if (e.powered !== false && !e.damaged && !e.fire) cap += Math.round(def.serves * utilMult(e)); }
    else if (needsData(e.type)) users.push(e);
  }
  users.sort((a, b) => (b.leased ? 1 : 0) - (a.leased ? 1 : 0) || a.floor - b.floor);   // tenants first
  let served = 0;
  for (const u of users) {
    const was = u.connected;
    u.connected = served < cap;
    if (u.connected) served++;
    if (was !== u.connected) game.dirty = true;
  }
  const prev = game.data;
  game.data = { rooms, cap, users: users.length, served, cut: users.length - served };
  if (prev && prev.cut === 0 && game.data.cut > 0)
    game.notify(rooms ? `${game.data.cut} business unit(s) have no data. Each Telecom Room supplies ${ROOMS.telecom.serves}.` : 'No Telecom Room: Office Suite LG, Co-work Hubs and Data Centers have no data and cannot operate.', 'bad');
}

function shedLoad(game, shortage, hour, weekday, offline = false) {
  const rooms = [];
  for (const e of game.entities.values()) if (!isShaft(e) && ROOMS[e.type].power) { e.powered = !offline; rooms.push(e); }
  if (offline || shortage <= 0) return;
  rooms.sort((a, b) => SHED_ORDER.indexOf(ROOMS[a.type].kind) - SHED_ORDER.indexOf(ROOMS[b.type].kind));
  let freed = 0;
  for (const r of rooms) {
    if (freed >= shortage) break;
    const d = roomDraw(r, hour, weekday, game);
    if (d <= 0.2) continue;
    r.powered = false;
    freed += d;
    if (ROOMS[r.type].kind === 'datacenter') r.outageMin += 10;
  }
}

// Street demand, once an hour: passers-by who want a café, a shop or a restaurant. They go to the nearest open
// one with servings left; if every one is sold out, or the category is unlocked but nothing is built, the
// demand goes unmet (a shortage). If the only ones are closed at this hour, they simply walk on.
export function streetDemand(game, hour) {
  const pop = game.population(false);   // visitors don't summon more visitors
  if (!pop) return { cafe: 0, shop: 0, restaurant: 0 };
  const daily = (STREET.base + STREET.perPop * pop) * (game.demand?.retail ?? game.market.retail) * (game.counts.metro ? STREET.metro : 1);
  const out = {};
  for (const g of COMMERCE_GROUPS) {
    let total = 0; for (let h = 0; h < 24; h++) total += streetWeight(g, h);
    const want = (daily * STREET.split[g] * streetWeight(g, hour)) / total;
    let n = Math.floor(want) + (game.rng.chance(want % 1) ? 1 : 0);
    out[g] = n;
    if (!n || !groupUnlocked(game, g)) continue;
    const built = game.venues.some((v) => groupOf(v.type) === g && !v.damaged);
    for (; n > 0; n--) {
      const v = altVenue(game, g, { floor: 0 });
      if (v) { spawnVisitor(game, v); continue; }
      // Nothing to serve them: a shortage if none is built or every open one is sold out; if they are all
      // just closed at this hour, the passers-by walk on.
      const anyOpen = game.venues.some((u) => groupOf(u.type) === g && !u.damaged && u.powered && u.accessible && !u.fire && isOpen(game, u));
      if (!built || anyOpen) for (; n > 0; n--) recordShortage(game, g);
      break;
    }
  }
  return out;
}

export function appeal(game) {
  return 0.55 + (game.avgSat / 100) * 0.6 + game.tier * 0.06;
}

export function tickVisitors(game) {
  const minute = game.tick % TICKS_PER_DAY;
  const hour = minute / 60;
  const weekend = Math.floor(game.tick / TICKS_PER_DAY) % 7 >= 5;
  const metro = game.counts.metro ? 1.6 : 1;
  const boost = (1 + 0.025 * Math.min(game.stalls || 0, 30)) * metro * (game.activeEvent?.kind === 'festival' ? 2 : 1);
  const ap = appeal(game);
  for (const v of game.venues) {
    const def = ROOMS[v.type];
    if (def.kind !== 'commercial' || !v.powered || v.watered === false || !v.accessible || v.fire || v.damaged || !isOpen(game, v) || v.customers >= def.capacity) continue;
    let curve;
    const grp = groupOf(v.type);
    if (grp === 'cafe') curve = hour >= 11.5 && hour < 14 ? 1 : hour < 9.5 ? 0.6 : hour >= 18 && hour < 20.5 ? 0.8 : 0.3;
    else if (v.type === 'bank' || v.type === 'printshop') curve = (hour >= 11.5 && hour < 14 ? 1 : 0.6) * (weekend ? (v.type === 'bank' ? 0.3 : 0.6) : 1);   // weekday business hours
    else if (grp === 'bar') curve = (hour >= 19 ? 1 : 0.4) * (weekend ? 1.4 : 1);
    else if (grp === 'restaurant') curve = (hour >= 18.5 && hour < 21.5 ? 1 : 0.5) * (weekend ? 1.3 : 1);
    else curve = (hour >= 17 && hour < 20 ? 1 : 0.55) * (weekend ? 1.4 : 1);
    // The metro mostly feeds the lower levels; the spire is a tourist magnet on its own.
    const local = def.landmark ? 1 : v.floor <= 1 ? metro : 1;
    // Restaurants short of parking lose up to 20% of their customers.
    const pk = game.services?.parking;
    const parkOk = grp === 'restaurant' && pk && game.tier >= 2 ? 0.8 + 0.2 * pk.coverage : 1;
    const tidy = (v.overdue ? 0.5 : 1) * (decorNear(game, v) ? 1.15 : 1) * parkOk;   // dirty venues lose half their trade; decor nearby adds 15%
    if (game.rng.chance(def.visitRate * curve * (game.demand?.retail ?? game.market.retail) * ap * boost * local / metro * tidy)) {
      // Sold out for the day: the shopper tries another in the same category; if all are sold out, demand goes unmet.
      if (!soldOut(v)) spawnVisitor(game, v);
      else { const alt = altVenue(game, grp, v); if (alt) spawnVisitor(game, alt); else recordShortage(game, grp); }
    }
  }
}

// Parking is one connected driveway network: cars enter at the ramps on floor −1, drive down any ramp to the
// ramp directly beneath it, and along a level through Parking Spaces and other ramps. So a ramp below another
// ramp opens its whole level, including the other ramps there (and the ramps below those). Anything the
// network reaches is linked; everything else has no access.
export function linkParking(game) {
  const parts = [...game.entities.values()].filter((e) => (e.type === 'ramp' || e.type === 'parking') && !e.damaged);
  for (const e of game.entities.values()) if (e.type === 'ramp' || e.type === 'parking') e.linked = false;
  const queue = parts.filter((e) => e.type === 'ramp' && e.floor === -1);
  for (const e of queue) e.linked = true;
  const visit = (n) => { if (n && !n.linked && !n.damaged && (n.type === 'ramp' || n.type === 'parking')) { n.linked = true; queue.push(n); } };
  while (queue.length) {
    const e = queue.shift();
    for (const x of [e.x - 1, e.x + e.w]) visit(game.entities.get(cellAt(game, e.floor, x)));   // along the level
    if (e.type === 'ramp') for (const q of parts) if (q.type === 'ramp' && Math.abs(q.floor - e.floor) === 1 && q.x === e.x) visit(q);   // down (or up) a ramp
  }
  // Rooms trucks must reach (Recycling Centers) work when a linked ramp or space sits beside them, or a linked
  // Recycling Center does: they daisy-chain like parking spaces, trucks driving through one to the next.
  game.truckLinked = 0;
  const trucked = [...game.entities.values()].filter((e) => ROOMS[e.type].truckAccess);
  for (const e of trucked) e.linked = false;
  for (let changed = true; changed;) {
    changed = false;
    for (const e of trucked) {
      if (e.linked || e.damaged) continue;
      for (let f = e.floor; f <= (e.top ?? e.floor) && !e.linked; f++) for (const ex of [e.x - 1, e.x + e.w]) {
        const n = game.entities.get(cellAt(game, f, ex));
        if (n && n.linked && !n.damaged && (n.type === 'ramp' || n.type === 'parking' || ROOMS[n.type].truckAccess)) e.linked = true;
      }
      if (e.linked) changed = true;
    }
  }
  for (const e of trucked) if (e.linked && !e.damaged && e.type === 'recycling') game.truckLinked += 1 + 0.5 * Math.min(2, e.upgrades || 0);   // +50% per upgrade
}

export function refreshVenues(game) {
  const hasLobby = !!lobbyExtent(game);
  const venues = [];
  const counts = {};
  for (const e of game.entities.values()) {
    const kind = ROOMS[e.type].kind;
    if (!e.damaged) {
      counts[e.type] = (counts[e.type] || 0) + 1;
      if (kind !== e.type) counts[kind] = (counts[kind] || 0) + 1;
    }
    if (isShaft(e) || PEDESTRIAN.has(e.type)) continue;
    // Reachable on foot from the lobby entrance, across built floor and via stairs, escalators or elevators.
    const lob = hasLobby && lobbyExtent(game);
    e.accessible = !!lob && (!!findRoute(game, 0, e.floor, false, lob.min + 0.2, e.x + e.w / 2) || !!findRoute(game, 0, e.floor, false, lob.max - 0.2, e.x + e.w / 2));
    if (kind === 'commercial' || kind === 'garden' || kind === 'restroom' || kind === 'conference') venues.push(e);
  }
  game.venues = venues;
  game.counts = new Proxy(counts, { get: (o, k) => o[k] || 0 });
  linkParking(game);
  game.stalls = 0;
  game.grandLobby = new Set();
  for (const e of game.entities.values()) {
    if (e.type === 'parking' && !e.damaged && e.linked) game.stalls += stallsOf(e);
    if (e.type === 'lobby2') game.grandLobby.add(e.floor);
  }
  game.venueVersion = game.routeVersion;
  computeServices(game);
}

export function computeServices(game) {
  const pop = game.population();
  const out = {};
  for (const [k, d] of Object.entries(SERVICES)) {
    // Parking is counted in spaces (stalls) against what offices and restaurants need; the rest in people.
    let units = d.perStall ? game.stalls || 0 : d.room === 'recycling' ? game.truckLinked || 0 : game.counts[d.room] || 0;
    if (d.room === 'clinic') { units = 0; for (const e of game.entities.values()) if (e.type === 'clinic' && !e.damaged) units += 1 + 0.5 * Math.min(1, e.upgrades || 0); }   // an upgraded clinic treats 50% more
    const cap = units * (d.perStall || d.per);
    const need = d.perStall ? parkingDemand(game) : pop >= d.from ? pop : 0;
    out[k] = { units, cap, need, coverage: need ? Math.min(1, cap / need) : 1, label: d.label };
  }
  game.services = out;
}

// Every night at 22:00 each occupied unit and restroom needs a clean; whatever is still dirty at 08:00 is overdue.
function nightlyHousekeeping(game, hour) {
  if (hour === HOUSEKEEPING.nightStart) {
    for (const e of game.entities.values()) {
      // Rooms nobody can reach yet aren't in use, so they don't need (and can't get) a nightly clean.
      if (isShaft(e) || PEDESTRIAN.has(e.type) || e.damaged || e.dirty || e.accessible === false || !needsNightlyClean(e)) continue;
      e.dirty = true; e.dirtySince = game.tick;
      game.addJob('clean', e.id);
    }
  }
  if (hour === HOUSEKEEPING.nightEnd) {
    let missed = 0;
    // Each morning a room is still dirty counts as another missed night; the satisfaction hit grows with it.
    for (const e of game.entities.values()) if (e.dirty && ROOMS[e.type].kind !== 'hotel') { if (!e.overdue) missed++; e.overdue = true; e.missedNights = (e.missedNights || 0) + 1; }
    if (missed) game.notify(`Housekeeping missed ${missed} room(s) overnight. Each housekeeper cleans up to ${cleansPerDay(game)} rooms a day; hire more or add a Housekeeping room.`, 'warn');
  }
}

// Decorative floor panels lift every room on the same floor within DECOR_RANGE units of them.
function decorIndex(game) {
  if (game._decorV === game.routeVersion && game._decor) return game._decor;
  const byFloor = new Map();
  for (const e of game.entities.values()) if (ROOMS[e.type].decor && !e.damaged) {
    if (!byFloor.has(e.floor)) byFloor.set(e.floor, []);
    byFloor.get(e.floor).push([e.x, e.x + e.w]);
  }
  game._decor = byFloor; game._decorV = game.routeVersion;
  return byFloor;
}

export function decorNear(game, room) {
  const spans = decorIndex(game).get(room.floor);
  if (!spans) return false;
  return spans.some(([a, b]) => room.x < b + DECOR_RANGE && room.x + room.w > a - DECOR_RANGE);
}

// A skill point the first time a space is leased, sold or takes a guest.
export function firstOccupied(game, e) {
  if (e.everLeased) return;
  e.everLeased = true;
  game.points = (game.points || 0) + 1;
}

// Every night at 22:00 each leased space needs a security patrol; any still unvisited at 06:00 feel unsafe all day.
function nightlyPatrols(game, hour) {
  if (game.tier < 2) {                                  // security only matters from Tier 2, when it can be built
    for (const e of game.entities.values()) { e.patrolDue = false; e.unsecured = false; }
    game.jobs = game.jobs.filter((j) => j.type !== 'patrol');
    return;
  }
  if (hour === SECURITY.nightStart) {
    for (const e of game.entities.values()) {
      if (isShaft(e) || PEDESTRIAN.has(e.type) || e.damaged || e.accessible === false || !needsPatrol(e) || e.patrolDue) continue;
      e.patrolDue = true;
      game.addJob('patrol', e.id);
    }
  }
  if (hour === SECURITY.nightEnd) {
    let missed = 0;
    for (const e of game.entities.values()) if (e.patrolDue) { e.patrolDue = false; e.unsecured = true; missed++; }
    game.jobs = game.jobs.filter((j) => j.type !== 'patrol');
    if (missed) game.notify(`Security missed ${missed} space(s) overnight. Each officer patrols up to ${patrolsPerNight(game)} a night; hire more or add a Security Office.`, 'warn');
  }
}

// Each morning, rented units whose last maintenance visit was 7+ days ago go on the mechanics' list.
// Units seen for the first time get a random point in their week, so visits spread across the days.
function weeklyMaintenance(game) {
  const week = MAINTENANCE.everyDays * TICKS_PER_DAY;
  for (const e of game.entities.values()) {
    if (isShaft(e) || PEDESTRIAN.has(e.type) || e.damaged || !needsMaintenance(e) || e.maintDue) continue;
    if (e.lastMaint == null) e.lastMaint = game.tick - Math.floor(game.rng.next() * week);
    if (game.tick - e.lastMaint >= week) { e.maintDue = true; e.maintDueAt = game.tick; game.addJob('maint', e.id); }
  }
}

// Rooms the reception desks can still check in tonight: 40 per receptionist, less rooms already occupied.
export function receptionStatus(game) {
  let cap = 0, used = 0;
  for (const e of game.entities.values()) {
    const k = ROOMS[e.type].kind;
    if (k === 'reception' && e.powered !== false) cap += RECEPTION.perNight * (e.staffCount ?? ROOMS[e.type].staff);
    else if (k === 'hotel' && e.leased) used++;
  }
  return { cap, used };
}
function receptionFree(game) {
  if (!game._reception || game._reception.tick !== game.tick) game._reception = { tick: game.tick, ...receptionStatus(game) };
  return game._reception.cap - game._reception.used;
}

// Mail: mailrooms together serve MAIL.base units each (+perUpgrade per upgrade). Units are served in order
// (lowest floors first); those beyond capacity have no mail service.
export function mailStatus(game) {
  let cap = 0, need = 0;
  for (const e of game.entities.values()) {
    if (e.type === 'mailroom' && !e.damaged && e.powered !== false && e.accessible !== false) cap += MAIL.base + MAIL.perUpgrade * Math.min(5, e.upgrades || 0);
    else if (needsMail(e)) need++;
  }
  return { cap, need };
}
// Which mailroom each unit's box is in: mailrooms (lowest first) fill up in turn with units (lowest first).
// Units missing from the map have no mailbox.
export function mailAssignments(game) {
  const rooms = [], units = [];
  for (const e of game.entities.values()) {
    if (e.type === 'mailroom' && !e.damaged && e.powered !== false && e.accessible !== false) rooms.push(e);
    else if (needsMail(e)) units.push(e);
  }
  const byPos = (a, b) => a.floor - b.floor || a.x - b.x;
  rooms.sort(byPos); units.sort(byPos);
  const out = new Map();
  let i = 0;
  for (const m of rooms) for (let n = MAIL.base + MAIL.perUpgrade * Math.min(5, m.upgrades || 0); n > 0 && i < units.length; n--) out.set(units[i++].id, m.id);
  return out;
}
function updateMail(game) {
  const served = mailAssignments(game);
  for (const e of game.entities.values()) {
    if (needsMail(e)) e.mailed = served.has(e.id);
    else delete e.mailed;
  }
}

function conferenceNear(game, room) {
  for (const v of game.venues) if (v.type === 'conference' && v.connected !== false && v.powered !== false && !v.overdue && !v.damaged && Math.abs(v.floor - room.floor) <= 5) return true;
  return false;
}

function restroomNear(game, room) {
  for (const v of game.venues) if (v.type === 'restroom' && v.watered !== false && !v.overdue && !v.full && !v.damaged && Math.abs(v.floor - room.floor) <= 1) return true;
  return false;
}

// Share of hotel rooms occupied right now (counted at 23:00, after check-in closes).
export function hotelOccupancy(game) {
  let rooms = 0, occupied = 0;
  for (const e of game.entities.values()) if (ROOMS[e.type].kind === 'hotel' && !e.damaged) { rooms++; if (e.leased) occupied++; }
  return { rooms, occupied, frac: rooms ? occupied / rooms : 0 };
}
// Meeting rooms are booked on day `day` only if the previous night's hotel occupancy reached 50%.
export const meetingDemand = (game, day) => game.hotelNight?.day === day - 1 && game.hotelNight.frac > MEETING_MIN_OCC;

// Ballroom events: the chance of a booking each morning follows hospitality demand (a full gauge, 2.0, gives the
// top chance), with weekends busier.
export const BALLROOM = { weekdayFee: 2000, weekendFee: 4000, open: [17, 23], minChance: 0.05, maxChance: 0.6, weekendBoost: 1.4 };
export function ballroomBookingChance(game, weekend) {
  const d = Math.max(0, Math.min(1, (game.demand?.hotel ?? 0) / 2));
  return Math.min(0.9, (BALLROOM.minChance + (BALLROOM.maxChance - BALLROOM.minChance) * d) * (weekend ? BALLROOM.weekendBoost : 1));
}

// Each ballroom in the tower raises hotel demand by 5%, each meeting room by 2%.
export const hotelBoost = (game) => (1 + BALLROOM_BOOST) ** (game.counts?.ballroom || 0) * (1 + MEETING_BOOST) ** (game.counts?.meeting || 0);   // compounding

function locationFactor(room) {
  const kind = ROOMS[room.type].kind;
  if (kind === 'residential' || kind === 'hotel') return room.floor < 0 ? 0.4 : 0.8 + Math.min(room.floor, 60) * 0.012;
  return 1;
}

function noise(game, room) {
  let n = 0;
  for (const x of [room.x - 1, room.x + room.w]) {
    const id = cellAt(game, room.floor, x);
    const e = id && game.entities.get(id);
    if (e && ROOMS[e.type].kind === 'commercial' && !ROOMS[e.type].landmark) n = Math.max(n, 12);
  }
  // Event halls carry through the floor slab.
  for (const df of [-1, 1]) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const e = game.entities.get(cellAt(game, room.floor + df, x));
      if (e && ROOMS[e.type].noisy) { n = Math.max(n, 15); break; }
    }
  }
  return n;
}

// Nearest way up or down from a room's door, in grid units.
function transitIndex(game) {
  const byFloor = new Map();
  const add = (f, x) => { if (!byFloor.has(f)) byFloor.set(f, []); byFloor.get(f).push(x); };
  for (const e of game.entities.values()) {
    if (PEDESTRIAN.has(e.type)) { add(e.floor, e.x + e.w / 2); add(e.floor + 1, e.x + e.w / 2); }
    else if (isShaft(e) && !ROOMS[e.type].staffOnly) for (let f = e.floor; f <= e.top; f++) if (e.served[f]) add(f, e.x + e.w / 2);
  }
  return byFloor;
}

const CAUSES = { restroom: 'No restroom available', wait: 'Long elevator waits', stairs: 'Too many stairs', commute: 'Slow commutes', power: 'Power cuts',
  turnedAway: 'Crowded venues', stranded: 'Got stuck / no route', fire: 'Fire scare', pests: 'Pests' };

// Demand for new leases in each sector: the market, scaled by how satisfied that sector's tenants are.
// Satisfaction 70 is neutral (×1); 95 gives ×1.5, 45 gives ×0.5, 30 or below ×0.2. A sector with no
// tenants yet takes the market as it is. Retail follows the whole tower's satisfaction.
export const HOTEL_BAR_BOOST = 0.1;          // a Hotel Bar lifts hospitality demand (and so hotel check-ins) by 10%
// The tower's reputation: hospitality demand +5% at Tier 2, compounding another 5% at Tier 3 and Tier 4
// (×1.05, ×1.1025, ×1.157625). Every hotel boost multiplies with the others, so they all compound.
export const hotelTierBoost = (tier) => 1.05 ** Math.max(0, Math.min(tier, 4) - 1) - 1;
export const DEN_HOTEL_BOOST = 0.1;          // a Gambling Den draws hotel guests: +10% hospitality demand
export const RESTROOM_HOTEL_BOOST = 0.05;    // public restrooms in the tower lift hospitality demand by 5%
// Venues draw a crowd: every café / quick eats, restaurant, bar and meeting room lifts retail (café,
// restaurant and shop) demand by 5%, compounding (×1.05 each).
export const VENUE_RETAIL_BOOST = 0.05;
export const VENUE_GROUPS = ['cafe', 'restaurant', 'bar'];
export const DEMAND_TIER1_BOOST = 2 / 8;   // one segment of the demand gauge
export const demandSatFactor = (sat) => (sat == null ? 1 : Math.max(0.2, Math.min(1.6, (sat - 20) / 50)));
export function computeDemand(game) {
  const sum = { office: 0, residential: 0, hotel: 0 }, n = { office: 0, residential: 0, hotel: 0 };
  for (const e of game.entities.values()) {
    const k = ROOMS[e.type]?.kind;
    if (!(k in sum) || e.damaged || (k !== 'hotel' && !e.leased)) continue;
    sum[k] += e.sat ?? 70; n[k]++;
  }
  const sat = (k) => (n[k] ? sum[k] / n[k] : null);
  const m = game.market;
  // Hospitality: 1/8 for each draw the tower offers (see HOTEL_DRAWS), never more than 8/8. Full is twice the
  // old neutral check-in rate. Guest satisfaction can only pull it down (below 70%), never push it past 8/8.
  const built = { type: new Set(), kind: new Set(), group: new Set() };
  let venues = 0;
  for (const e of game.entities.values()) {
    if (e.damaged) continue;
    const d = ROOMS[e.type]; if (!d) continue;
    if (VENUE_GROUPS.includes(d.group) || e.type === 'meeting') venues++;
    built.type.add(e.type); built.kind.add(d.kind); if (d.group) built.group.add(d.group);
  }
  const draws = HOTEL_DRAWS.map(([label, test]) => [label, !!test(built, game.tier)]);
  const eighths = Math.min(8, draws.filter(([, ok]) => ok).length);
  const hotelSat = sat('hotel');
  // Word gets around: tower satisfaction below 60% halves all demand while it lasts; below 50% cuts it by
  // three quarters for two full days (the clock restarts each hour it is still below 50%).
  let cut = 1;
  if (game.population() > 0) {
    if (game.avgSat < 50) {
      if (!(game.demandCutUntil > game.tick)) game.notify('Word is out that your tenants are miserable. Demand for new tenants, guests and shoppers is cut by three quarters for two days.', 'bad');
      game.demandCutUntil = game.tick + 2 * TICKS_PER_DAY;
    }
    cut = game.demandCutUntil > game.tick ? 0.25 : game.avgSat < 60 ? 0.5 : 1;
  }
  game.demand = {
    cut,
    residential: cut * m.residential * demandSatFactor(sat('residential')),
    office: cut * m.office * demandSatFactor(sat('office')) * marketingBoost(game, 'office'),
    retail: cut * m.retail * demandSatFactor(game.population() > 0 ? game.avgSat : null) * (1 + VENUE_RETAIL_BOOST) ** venues,
    venues, venueBoost: (1 + VENUE_RETAIL_BOOST) ** venues - 1,
    hotel: cut * (eighths / 8) * 2 * Math.min(1, demandSatFactor(hotelSat)) * (built.type.has('hotelbar') ? 1 + HOTEL_BAR_BOOST : 1) * (built.type.has('restroom') ? 1 + RESTROOM_HOTEL_BOOST : 1) * marketingBoost(game, 'hotel') * (built.type.has('gamblingden') ? 1 + DEN_HOTEL_BOOST : 1) * (1 + hotelTierBoost(game.tier)),
    hotelTier: hotelTierBoost(game.tier), marketing: Object.keys(MARKETING).filter((k) => game.marketing?.[k]), den: built.type.has('gamblingden'),
    hotelBar: built.type.has('hotelbar'), hotelRestroom: built.type.has('restroom'),
    hotelDraws: draws, hotelEighths: eighths,
    sat: { residential: sat('residential'), office: sat('office'), retail: game.population() > 0 ? game.avgSat : null, hotel: sat('hotel') },
  };
  // Tier 1 start-up boost: every sector's demand sits 1/8 of the gauge higher (the full gauge is 2.0).
  if (game.tier === 1) { game.demand.boost = DEMAND_TIER1_BOOST; for (const k of ['residential', 'office', 'retail', 'hotel']) game.demand[k] += DEMAND_TIER1_BOOST; }
  return game.demand;
}

// The Satisfaction panel: per category (homes, hotel rooms, offices), the average satisfaction and the
// average size of every effect pushing it up or down, biggest first. Uses each unit's last hourly update.
export const SAT_CATEGORIES = [['residential', 'Residences', '🏠'], ['hotel', 'Hotel', '🏨'], ['office', 'Work', '🏢']];
export function satBreakdown(game) {
  const out = {};
  for (const [kind, label, icon] of SAT_CATEGORIES) {
    const units = [...game.entities.values()].filter((e) => ROOMS[e.type]?.kind === kind && !e.damaged && (kind === 'hotel' || e.leased));
    const avgOf = (key) => {
      const sum = new Map();
      for (const e of units) for (const [r, v] of e[key] || []) sum.set(r, (sum.get(r) || 0) + v);
      return [...sum].map(([r, v]) => [r, v / units.length]).filter(([, v]) => v >= 0.5).sort((a, b) => b[1] - a[1]);
    };
    out[kind] = { kind, label, icon, n: units.length, avg: units.length ? units.reduce((t, e) => t + (e.sat ?? 70), 0) / units.length : null, pos: avgOf('satPos'), neg: avgOf('satNeg') };
  }
  return out;
}

// Commerce in the Satisfaction panel: cafés, restaurants and bars, each with today's customers against the
// day's capacity and what is helping or hurting their trade (and the tower's satisfaction when they sell out).
export const COMMERCE_SAT = [['cafe', 'Cafés & Quick Eats', '☕'], ['restaurant', 'Restaurants', '🍽️'], ['bar', 'Bars', '🍸']];
export function commerceBreakdown(game) {
  return COMMERCE_SAT.map(([group, label, icon]) => {
    const units = [...game.entities.values()].filter((e) => ROOMS[e.type]?.kind === 'commercial' && groupOf(e.type) === group && !e.damaged);
    const served = units.reduce((t, e) => t + (e.servedToday || 0), 0), cap = units.reduce((t, e) => t + dailyCapOf(e), 0);
    const pos = [], neg = [];
    const st = game.commerce?.[group];
    if (st?.short) neg.push([`Not enough ${label.toLowerCase()}: −${COMMERCE.penalty} satisfaction tower-wide`, COMMERCE.penalty]);
    if (st?.unmetToday) neg.push([`${st.unmetToday} customer${st.unmetToday === 1 ? '' : 's'} turned away`, st.unmetToday]);
    const sold = units.filter(soldOut).length;
    if (sold) neg.push([`${sold} sold out`, sold]);
    const closed = units.filter((e) => !e.powered || e.watered === false || e.accessible === false || e.fire).length;
    if (closed) neg.push([`${closed} closed: no power, water or access`, closed]);
    const dirty = units.filter((e) => e.overdue).length;
    if (dirty) neg.push([`${dirty} not cleaned: half the trade`, dirty]);
    const pk = game.services?.parking;
    if (group === 'restaurant' && units.length && pk && game.tier >= 2 && pk.coverage < 1) neg.push([`Parking short: −${Math.round(20 * (1 - pk.coverage))}% diners`, 20 * (1 - pk.coverage)]);
    const decor = units.filter((e) => decorNear(game, e)).length;
    if (decor) pos.push([`${decor} with decor nearby: +15% customers`, decor]);
    const vb = game.demand?.venueBoost;
    if (units.length && vb > 1.001) pos.push([`Venues lifting retail demand: +${Math.round((vb - 1) * 100)}%`, (vb - 1) * 100]);
    if (units.length && game.counts?.metro) pos.push(['Metro shoppers on the lower floors', 1]);
    return { group, label, icon, n: units.length, served, cap, pos, neg };
  });
}

// ---------- loans ----------
export function takeLoan(game, amount, months) {
  if (game.tier < LOANS.fromTier) return { ok: false, reason: `Loans open at Tier ${LOANS.fromTier}` };
  if (game.loans?.some((l) => l.amount === amount)) return { ok: false, reason: `You already have a ${'$' + amount.toLocaleString('en-US')} loan: pay it off to take another` };
  if (!loanAmounts(game.tier).includes(amount) || !loanTerms(game.tier).some((t) => t.months === months)) return { ok: false, reason: 'That loan is not available yet' };
  const q = loanQuote(amount, months), day = Math.floor(game.tick / TICKS_PER_DAY);
  const loan = { ...q, remaining: q.total, paymentsLeft: q.weeks, nextDay: day + 7, takenDay: day };
  (game.loans ||= []).push(loan);
  game.earn('loan', amount);
  game.notify(`Loan approved: ${'$' + amount.toLocaleString('en-US')} over ${months} months, ${'$' + q.weekly.toLocaleString('en-US')} a week.`, 'info');
  return { ok: true, loan };
}
export function payOffLoan(game, amount = game.loans?.[0]?.amount) {
  const loan = game.loans?.find((l) => l.amount === amount);
  if (!loan) return false;
  game.spend('loanpay', loan.remaining);
  game.loans = game.loans.filter((l) => l !== loan);
  game.notify('Loan paid off in full.', 'good');
  return true;
}
// Weekly payments, taken at midnight on the due day (they can push funds into the red).
function payLoans(game, day) {
  for (const loan of game.loans || []) {
    if (day < loan.nextDay) continue;
    const pay = loan.paymentsLeft <= 1 ? loan.remaining : Math.min(loan.weekly, loan.remaining);
    game.spend('loanpay', pay);
    loan.remaining -= pay; loan.paymentsLeft--; loan.nextDay += 7;
  }
  const done = (game.loans || []).filter((l) => l.remaining <= 0.5);
  if (done.length) { game.loans = game.loans.filter((l) => l.remaining > 0.5); for (const l of done) game.notify(`Your ${'$' + l.amount.toLocaleString('en-US')} loan is fully repaid.`, 'good'); }
}
// What next quarter's property tax will come to at today's tower value (null below the tax tier).
export function taxEstimate(game) {
  if (game.tier < TAX.fromTier) return null;
  const day = Math.floor(game.tick / TICKS_PER_DAY);
  return { day: (Math.floor(day / TAX.everyDays) + 1) * TAX.everyDays, amount: Math.round(towerValue(game) * TAX.rate) };
}

// Gambling dens bring a little crime: with no Security Office in the tower, every unit feels it.
export const denCrime = (game) => (game.counts?.gamblingden && !game.counts.security ? DEN_CRIME_SAT : 0);

// ---------- Cynthia's growth challenge ----------
const countKind = (game, kind) => { let n = 0; for (const e of game.entities.values()) if (!e.damaged && ROOMS[e.type]?.kind === kind) n++; return n; };
export function challengeProgress(game) {
  const c = game.challenge;
  if (!c || c.state !== 'active') return null;
  const opt = CHALLENGE.options[c.kind];
  return { ...c, opt, built: Math.max(0, countKind(game, opt.kind) - c.base), daysLeft: c.deadline - Math.floor(game.tick / TICKS_PER_DAY) };
}
export function acceptChallenge(game, kind) {
  const opt = CHALLENGE.options[kind];
  if (!opt || game.challenge?.state === 'active') return false;
  const day = Math.floor(game.tick / TICKS_PER_DAY);
  game.challenge = { kind, base: countKind(game, opt.kind), target: CHALLENGE.target, deadline: day + CHALLENGE.days, state: 'active' };
  game.earn('grants', Math.round(CHALLENGE.cash * CHALLENGE.startBonus));   // a 25% signing bonus, paid on the spot
  game.notify(`Challenge accepted: build ${CHALLENGE.target} new ${opt.what} by day ${day + CHALLENGE.days + 1}.`, 'info');
  return true;
}
export function declineChallenge(game) { game.challenge = { state: 'declined' }; }
// The Mayor's quiet gifts, once per game each: "TIF" money at 50 hotel rooms, a community-safety "cut" at 30
// offices. Each is paid the moment his message appears (payMayorGift).
export const MAYOR_GIFTS = {
  tif: { kind: 'hotel', count: 50, cash: 50000 },
  safety: { kind: 'office', count: 30, cash: 50000 },
  meetup: { kind: 'hotel', count: 60, cash: 10000, who: 'cynthia' },   // Cynthia borrows the lobby for a meeting
  ballroom: { kind: 'ballroom', count: 1, cash: 25000 },                // the State of the City deposit
  casino: { kind: 'hotel', count: 40, cash: 0, who: 'cynthia', unlock: 'gamblingden' },   // slot machines approved: the Gambling Den
};
export const MAYOR_TIF = MAYOR_GIFTS.tif;
function tickMayorGifts(game) {
  const st = (game.mayorGifts ||= {});
  if (game.mayorTifDone && !st.tif) st.tif = game.mayorTifPaid ? 'paid' : 'due';   // saves from before gifts were generalised
  for (const [id, gift] of Object.entries(MAYOR_GIFTS)) if (!st[id] && countKind(game, gift.kind) >= gift.count) st[id] = 'due';
}
// The next gift waiting for the Mayor to deliver, if any.
export const mayorGiftDue = (game) => Object.keys(MAYOR_GIFTS).find((id) => game.mayorGifts?.[id] === 'due') || null;
export function payMayorGift(game, id) {
  if (game.mayorGifts?.[id] !== 'due') return false;
  game.mayorGifts[id] = 'paid';
  const gift = MAYOR_GIFTS[id];
  if (gift.cash) game.earn('grants', gift.cash);
  if (gift.unlock) (game.unlocks ||= {})[gift.unlock] = true;
  return true;
}
export const payMayorTif = (game) => { tickMayorGifts(game); return payMayorGift(game, 'tif'); };

function tickChallenge(game, day) {
  const hour = Math.floor((game.tick % TICKS_PER_DAY) / 60);
  if (!game.challengeOffered && game.year === 1 && (day > CHALLENGE.offerDay || (day === CHALLENGE.offerDay && hour >= 9))) {   // 9:00 on January 10th
    game.challengeOffered = true; game.cynthiaMsg = 'offer';
  }
  const p = challengeProgress(game);
  if (!p) return;
  if (p.built >= p.target) {
    game.challenge.state = 'won';
    game.points = (game.points || 0) + CHALLENGE.points;
    game.earn('grants', CHALLENGE.cash);
    game.cynthiaMsg = 'won';
    game.notify(`Challenge complete! +${CHALLENGE.points.toLocaleString('en-US')} points and $${CHALLENGE.cash.toLocaleString('en-US')} from the Economic Development Board.`, 'good');
  } else if (p.daysLeft <= 0) {
    game.challenge.state = 'failed';
    game.spend('penalties', CHALLENGE.failCost);
    game.challengePenaltyUntil = game.tick + CHALLENGE.failDays * TICKS_PER_DAY;
    game.cynthiaMsg = 'failed';
    game.notify(`Challenge failed: $${CHALLENGE.failCost.toLocaleString('en-US')} penalty and −${CHALLENGE.failSat} satisfaction for a week.`, 'bad');
  }
}

// Negative funds: GRACE_DAYS to get back above zero, or the game is over.
export function checkSolvency(game) {
  if (game.gameOver) return;
  if (game.money < 0) {
    if (game.brokeSince == null) {
      game.brokeSince = game.tick;
      game.notify(`Your funds are negative! Get back above $0 within ${GRACE_DAYS} days or the city will take over your tower.`, 'bad');
    } else if (game.tick - game.brokeSince >= GRACE_DAYS * TICKS_PER_DAY) {
      game.gameOver = true;
      game.notify('Bankrupt: the city has taken over your tower.', 'bad', { gameOver: true });
    }
  } else if (game.brokeSince != null) {
    game.brokeSince = null;
    game.notify('Back in the black. The city is watching, though.', 'good');
  }
}

export function hourly(game) {
  checkSolvency(game);
  tickChallenge(game, Math.floor(game.tick / TICKS_PER_DAY));
  tickMayorGifts(game);
  if (game.venueVersion !== game.routeVersion) refreshVenues(game);
  computeServices(game);
  const hour = Math.floor((game.tick % TICKS_PER_DAY) / 60);
  const r = game.rng;
  const ap = appeal(game);
  const dm = computeDemand(game);
  streetDemand(game, hour);
  updateMail(game);
  if (game.population() > 0) game.points = (game.points || 0) + satPointsPerHour(game.avgSat);   // skill points for every satisfied hour (1–4 by satisfaction)
  const day = Math.floor(game.tick / TICKS_PER_DAY);
  // Check-in closes at 23:00: record tonight's hotel occupancy (meeting rooms rent the next day only if ≥ 50%).
  if (hour === 23) game.hotelNight = { day, ...hotelOccupancy(game) };

  const byHome = new Map();
  for (const a of game.agents) {
    if (a.dead || a.homeId == null) continue;
    if (!byHome.has(a.homeId)) byHome.set(a.homeId, []);
    byHome.get(a.homeId).push(a);
  }
  const gardenFloors = game.venues.filter((v) => v.type === 'garden' && !v.damaged).map((v) => v.floor);
  const transit = transitIndex(game);

  let satSum = 0, satN = 0;
  const pested = [];
  for (const e of game.entities.values()) {
    if (isShaft(e) || PEDESTRIAN.has(e.type)) continue;
    const def = ROOMS[e.type];
    const kind = def.kind;
    const rl = RENT_LEVELS[e.rentLevel ?? 1];
    if (e.damaged) continue;

    // Meeting rooms: booked (and paying $600) on any day after a night when the hotel was over 40% full;
    // in use 09:00–17:00.
    if (kind === 'meeting') {
      if (hour === 8 && e.bookedDay !== day && meetingDemand(game, day) && e.powered !== false && e.accessible !== false && !e.fire) {
        e.bookedDay = day;
        game.earn('rent', def.rent); e.revenueToday += def.rent;
      }
      e.inUse = e.bookedDay === day && hour >= 9 && hour < 17 && e.powered !== false && e.accessible !== false && !e.fire;
      continue;
    }

    // Ballrooms: booked for an evening event on some days, more often when hospitality demand is high (and on
    // weekends). A booking pays $2,000 on weekdays and $4,000 on weekends; in use 17:00–23:00.
    if (kind === 'ballroom') {
      if (hour === 8 && e.bookedDay !== day && e.powered !== false && e.accessible !== false && !e.fire) {
        const weekendDay = day % 7 >= 5;
        if (r.chance(ballroomBookingChance(game, weekendDay))) {
          e.bookedDay = day;
          const pay = weekendDay ? BALLROOM.weekendFee : BALLROOM.weekdayFee;
          game.earn('events', pay); e.revenueToday += pay;
        }
      }
      e.inUse = e.bookedDay === day && hour >= BALLROOM.open[0] && hour < BALLROOM.open[1] && e.powered !== false && e.accessible !== false && !e.fire;
      continue;
    }

    if ((kind === 'office' || kind === 'residential' || kind === 'hotel') && (e.leased || kind === 'hotel')) {
      const occ = byHome.get(e.id) || [];
      const stress = occ.length ? occ.reduce((s, a) => s + a.stress, 0) / occ.length : 15;
      const reasons = [];
      if (occ.length) {
        const sums = {};
        for (const a of occ) for (const c in a.cmp) sums[c] = (sums[c] || 0) + a.cmp[c];
        for (const c in sums) reasons.push([CAUSES[c] || c, (sums[c] / occ.length) * 1.3]);
      }
      const boosts = [];
      let mods = rl.sat;
      if (rl.sat < 0) reasons.push(['Premium rent', -rl.sat]); else if (rl.sat > 0) boosts.push(['Low rent', rl.sat]);
      if (gardenFloors.some((f) => Math.abs(f - e.floor) <= 3)) { mods += 8; boosts.push(['Garden nearby', 8]); }
      if (kind === 'residential' || kind === 'hotel') { const n = noise(game, e); if (n) { mods -= n; reasons.push(['Noisy neighbours', n]); } }
      if (e.floor !== 0) {
        const xs = transit.get(e.floor) || [];
        const c = e.x + e.w / 2;
        const d = xs.length ? Math.min(...xs.map((x) => Math.abs(x - c))) : 99;
        if (d > 25) { const p = Math.min(15, (d - 25) * 0.4); mods -= p; reasons.push(['Far from elevators/stairs', p]); }
      }
      for (const [k, sv] of Object.entries(game.services)) {
        const spec = SERVICES[k];
        if (spec.only && !spec.only.includes(kind)) continue;
        if (spec.minTier && game.tier < spec.minTier) continue;   // parking only matters once it can be built
        const p = (1 - sv.coverage) * spec.penalty * (spec.mult?.[kind] ?? 1);
        if (p > 0.5) { mods -= p; reasons.push([`Not enough ${spec.label.toLowerCase()}`, p]); }
      }
      if (e.pests || (kind === 'hotel' && neighbourPests(game, e))) { mods -= 20; reasons.push(['Pests', 20]); }
      if (!e.powered) { mods -= 25; reasons.push(['No power', 25]); }
      if (e.watered === false) { mods -= 35; reasons.push(['No running water', 35]); }
      if (e.connected === false) { mods -= 35; reasons.push(['No data', 35]); }
      if (e.overdue && kind !== 'hotel') {
        const n = e.missedNights || 1, p = Math.min(HOUSEKEEPING.missedSatMax, HOUSEKEEPING.missedSat * n);
        mods -= p; reasons.push([n > 1 ? `Not cleaned for ${n} nights` : 'Not cleaned last night', p]);
      }
      if (e.unsecured && game.tier >= 2) { mods -= SECURITY.penalty; reasons.push(['No security patrol last night', SECURITY.penalty]); }
      if (e.maintDue && game.tick - (e.maintDueAt ?? game.tick) > MAINTENANCE.graceDays * TICKS_PER_DAY) { mods -= 10; reasons.push(['Maintenance overdue', 10]); }
      if (kind === 'office' && restroomNear(game, e)) { mods += 5; boosts.push(['Restroom nearby', 5]); }
      if (decorNear(game, e)) { mods += DECOR_BONUS; boosts.push(['Decor nearby', DECOR_BONUS]); }
      if (kind === 'office' && conferenceNear(game, e)) { mods += 6; boosts.push(['Conference room nearby', 6]); }
      if (e.mailed === false) { mods -= MAIL.penalty; reasons.push(['No mail service', MAIL.penalty]); }
      const pf = parkingFee(game);
      if (pf.sat && game.stalls > 0) { mods -= pf.sat; reasons.push(['Parking fees', pf.sat]); }
      if (!e.accessible) { mods -= 40; reasons.push(['No access', 40]); }
      for (const g of COMMERCE_GROUPS) if (game.commerce?.[g]?.short && game.tier >= (COMMERCE.fromTier[g] || 0)) { mods -= COMMERCE.penalty; reasons.push([`Not enough ${COMMERCE.labels[g]}`, COMMERCE.penalty]); }
      if (denCrime(game)) { mods -= denCrime(game); reasons.push(['Crime around the gambling den', denCrime(game)]); }
      if (game.fireShockUntil > game.tick) { mods -= BIG_FIRE.sat; reasons.push(['Fire in the tower', BIG_FIRE.sat]); }
      if (game.challengePenaltyUntil > game.tick) { mods -= CHALLENGE.failSat; reasons.push(['Let the Development Board down', CHALLENGE.failSat]); }
      if (game.satBonus) { mods += game.satBonus; boosts.push(['Easy difficulty', game.satBonus]); }   // a permanent boost
      let target = Math.max(0, Math.min(100, 92 - stress * 1.3 + mods));
      if (game.shockUntil > game.tick) { reasons.push(['Bomb blast: the tower is shaken', Math.round(target * 0.5)]); target *= 0.5; }   // three days at half
      e.sat += (target - e.sat) * 0.2;
      e.reasons = reasons.filter(([, v]) => v >= 3).sort((p, q) => q[1] - p[1]).slice(0, 4);
      e.satNeg = reasons; e.satPos = boosts;                  // the full picture, for the Satisfaction panel
      if (e.leased) { satSum += e.sat; satN++; }
    }

    // Leasing / selling during business hours.
    if (!e.leased && (kind === 'office' || kind === 'residential' || kind === 'datacenter') && hour >= 7 && hour <= 20 && e.accessible && !e.fire && e.watered !== false && e.connected !== false) {
      const m = kind === 'office' ? dm.office : kind === 'residential' ? dm.residential : game.market.office * 0.8;
      const p = 0.07 * m * ap * rl.attract * locationFactor(e) * (kind === 'datacenter' ? 0.5 : 1) * (def.sale ? 0.6 : 1);
      if (r.chance(p)) {
        e.leased = true; e.sat = 72; e.unhappy = 0; e.outageMin = 0; firstOccupied(game, e);
        spawnTenants(game, e);
        if (def.sale) {
          e.salePrice = Math.round(def.sale * (1 + 0.012 * Math.max(0, e.floor)) * rl.mult);
          game.earn('condo', e.salePrice);
          game.notify(`Condo on floor ${e.floor} sold for $${e.salePrice.toLocaleString('en-US')}.`, 'good');
        } else game.notify(`New tenant: ${def.name} on floor ${e.floor}.`, 'good');
      }
    }

    // Hotel check-ins, 17:00–23:00, handled by the reception desk. Guests pay when they check out.
    if (kind === 'hotel' && !e.leased && receptionFree(game) > 0 && !e.dirty && !e.pests && !e.fire && e.accessible && e.watered !== false && hour >= 17 && hour <= 22 && game.vip?.suiteId !== e.id && !(def.suite && game.vip?.state === 'scheduled')) {
      if (r.chance(0.3 * dm.hotel * hotelBoost(game) * ap * rl.attract * locationFactor(e) * (e.powered ? 1 : 0.2))) {
        e.leased = true; firstOccupied(game, e);
        game._reception.used++;
        e.nightly = def.rent * rl.mult * (e.sat < 40 ? 0.7 : 1);
        spawnGuests(game, e);
      }
    }
    // Rooms nobody cleaned by evening get pests (hotel rooms the same day; nightly rooms after a missed night).
    if (hour === 18 && e.dirty && !e.pests && game.tick - (e.dirtySince ?? 0) > (kind === 'hotel' ? 240 : HOUSEKEEPING.pestsAfter)) {
      e.pests = true;
      pested.push(e);
    }
  }
  if (pested.length) game.notify(pested.length === 1 ? `Pests in a ${ROOMS[pested[0].type].name} on floor ${pested[0].floor}. Housekeeping needed!` : `Pests in ${pested.length} rooms that nobody cleaned. Hire more housekeepers!`, 'bad');
  nightlyHousekeeping(game, hour);
  nightlyPatrols(game, hour);
  if (hour === 6) weeklyMaintenance(game);
  game.avgSat = satN ? satSum / satN : 70;

  parkCars(game);
  vipHourly(game, hour, day);

  // Broken elevators nobody can reach (or no mechanics at all) get a contractor, for a fee.
  const mechanics = game.counts.maintenance;
  for (const j of [...game.jobs]) {
    if (j.type !== 'repair') continue;
    const age = game.tick - j.createdAt;
    if ((!mechanics && age > 360) || age > 900) {
      const t = game.entities.get(j.targetId);
      if (t?.cars?.[j.car]) {
        t.cars[j.car].broken = false; t.cars[j.car].trips = 0;
        game.spend('contractors', 12000);
        game.notify('A contractor repaired an elevator for $12,000. A Maintenance Hub is cheaper.', 'warn');
        game.routeCache.clear(); game.routeVersion++;
      }
      game.jobs.splice(game.jobs.indexOf(j), 1);
    }
  }
}

// Parking spaces wanted: leased offices (1, or 2 for Office Suite LG and Co-work Hubs) and restaurants (2).
// With `now`, only those in use at this hour (offices in working hours, restaurants while open).
export function parkingDemand(game, now = false) {
  const hour = (game.tick % TICKS_PER_DAY) / 60, weekday = Math.floor(game.tick / TICKS_PER_DAY) % 7 < 5;
  let n = 0;
  for (const e of game.entities.values()) {
    const sp = parkSpacesOf(e.type);
    if (!sp || e.damaged) continue;
    const def = ROOMS[e.type];
    if (def.kind === 'office') {
      if (!e.leased) continue;
      if (now && !((weekday || def.flex) && hour >= 7 && hour < 19)) continue;
    } else if (def.kind === 'residential' || def.kind === 'hotel') {
      if (!e.leased) continue;   // occupied homes and booked hotel rooms keep a car parked
    } else if (now && !isOpen(game, e)) continue;
    n += sp;
  }
  return Math.round(n * parkingFee(game).demand * (1 - shuttleCut(game)) * (metroStation(game) ? 1 - METRO_SHARE : 1) * (hasSkill(game, 'carpool') ? 1 - CARPOOL_CUT : 1));
}

// A working Metro Station cuts total parking demand by METRO_SHARE (a quarter of people come by train).
// A working Shuttle Stop cuts total parking demand (15%, compounding per upgrade). Stops don't stack: the best applies.
export function shuttleCut(game) {
  let cut = 0;
  for (const e of game.entities.values()) {
    if (e.type !== 'shuttle' || e.damaged || e.fire || e.powered === false) continue;
    cut = Math.max(cut, shuttleCutAt(shuttleLevel(e)));
  }
  return cut;
}

export const parkingFee = (game) => PARKING_FEES.find((f) => f.fee === (game.parkingFee || 0)) || PARKING_FEES[0];

// Fill linked parking stalls with the cars of offices and restaurants in use right now, one car per space;
// upper decks fill first.
export function parkCars(game) {
  // One car per parking space in use right now (offices in working hours, restaurants while open, occupied homes and hotel rooms).
  const cars = parkingDemand(game, true);
  // Fees are charged once per car per day: track the most cars parked at any hour today.
  const parked = Math.min(cars, (game.stalls || 0) * SERVICES.parking.perStall);   // each stall serves two cars a day
  game.parkedPeak = Math.max(game.parkedPeak || 0, parked);
  let stalls = cars;
  const decks = [...game.entities.values()].filter((e) => e.type === 'parking' && !e.damaged && e.linked).sort((a, b) => b.floor - a.floor || a.x - b.x);
  for (const e of game.entities.values()) if (e.type === 'parking' && !e.linked) e.parked = 0;
  for (const d of decks) { d.parked = Math.min(stallsOf(d), stalls); stalls -= d.parked; }
  // Clear stalls whose driver is gone (visitors who gave up, people who left another way).
  const byId = new Map(game.agents.map((a) => [a.id, a]));
  for (const e of game.entities.values()) if (e.type === 'parking' && e.slots) {
    e.slots = e.slots.map((id, i) => { const a = id && byId.get(id); return a && !a.dead && a.car?.id === e.id && a.car.slot === i ? id : 0; });
  }
}

function neighbourPests(game, e) {
  for (const x of [e.x - 1, e.x + e.w]) {
    const n = game.entities.get(cellAt(game, e.floor, x));
    if (n?.pests) return true;
  }
  return false;
}

// ---------- VIP critic: required for some tiers ----------
function otherReqsMet(game, tier) {
  const prog = tierProgress(game, tier);
  return prog && prog.items.every((i) => i.ok || i.vip);
}

function vipHourly(game, hour, day) {
  const v = game.vip;
  if (!v) return;
  if (v.state === 'scheduled' && hour === 18) {
    const suite = [...game.entities.values()].find((e) => ROOMS[e.type].suite && !e.leased && !e.dirty && !e.pests && !e.fire && !e.damaged && e.accessible && e.powered);
    if (!suite) {
      game.notify('The VIP critic arrived but no clean, vacant Hotel Suite was ready. They left unimpressed.', 'bad');
      game.vip = null; game.vipRetry = day + 2;
      return;
    }
    const a = spawnVip(game, suite);
    Object.assign(v, { state: 'staying', suiteId: suite.id, agent: a });
    game.notify(`The VIP critic checked into the suite on floor ${suite.floor}. Keep things running smoothly!`, 'info');
  } else if (v.state === 'staying' && (v.agent?.vipDone || v.agent?.dead || !v.agent)) {
    const a = v.agent;
    const suite = game.entities.get(v.suiteId);
    const brownout = game.stats.today.brownoutMin + game.stats.yesterday.brownoutMin > 0;
    const issues = Object.entries(a?.cmp || {}).filter(([, n]) => n > 4).sort((p, q) => q[1] - p[1]).map(([c]) => CAUSES[c]?.toLowerCase() || c);
    if (suite?.pests) issues.unshift('pests in the suite');
    if (brownout) issues.push('power cuts');
    const ok = a && a.stress < 30 && !suite?.pests && !brownout;
    if (ok) {
      game.vipApproved[v.tier] = true;
      game.notify(`Glowing review from the VIP critic! Tier ${v.tier} review requirement met.`, 'tier');
    } else {
      game.notify(`The VIP critic's review was poor${issues.length ? ': ' + issues.slice(0, 3).join(', ') : ''}. They will return in a few days.`, 'bad');
      game.vipRetry = day + 3;
    }
    game.vip = null;
  }
}

export function daily(game) {
  const day = Math.floor(game.tick / TICKS_PER_DAY);
  // Snapshot the day just ended for the Satisfaction panel's Yesterday view (before the daily counters reset).
  game.satYesterday = { day: day - 1, tower: game.avgSat ?? 70, sat: satBreakdown(game), commerce: commerceBreakdown(game) };
  for (const [k, c] of Object.entries(MARKETING)) if (game.marketing?.[k]) game.spend('marketing', c.costPerDay);
  payLoans(game, day);
  // Quarterly property tax: billed now, paid from the pop-up (which won't go away until it is).
  if (day > 0 && day % TAX.everyDays === 0 && !game.taxDue && game.tier >= TAX.fromTier) {
    const value = towerValue(game);
    const amount = Math.round(value * TAX.rate);
    if (amount > 0) { game.taxDue = { amount, value, quarter: day / TAX.everyDays }; game.notify(`Quarterly property tax is due: $${amount.toLocaleString('en-US')}.`, 'warn', { taxDue: true }); }
  }
  // Parking fees: every car that parked today pays once.
  const fee = parkingFee(game).fee;
  game.parkingYesterday = { cars: game.parkedPeak || 0, fee, income: fee * (game.parkedPeak || 0) };
  if (game.parkingYesterday.income > 0) game.earn('parking', game.parkingYesterday.income);
  game.parkedPeak = 0;
  for (const e of game.entities.values()) {
    const def = ROOMS[e.type];
    if (isShaft(e)) { game.spend('upkeep', def.upkeepCar * e.cars.length); continue; }
    if (def.upkeep && !e.damaged) game.spend('upkeep', def.upkeep);
    if (def.staffWage) game.spend('upkeep', def.staffWage * staffCount(e));
    if (e.leased && !def.sale && (def.kind === 'office' || def.kind === 'residential' || def.kind === 'datacenter')) {
      game.earn('rent', def.rent * RENT_LEVELS[e.rentLevel ?? 1].mult);
      if (def.kind === 'datacenter' && e.outageMin > 0) {
        game.spend('penalties', e.outageMin * 40);
        if (e.outageMin > 60) e.unhappy++;
        e.outageMin = 0;
      }
    }
    if (e.leased && (def.kind === 'office' || def.kind === 'residential')) e.unhappy = e.sat < 30 ? e.unhappy + 1 : 0;
    if (e.leased && e.unhappy >= 3 && def.kind !== 'hotel') {
      evictRoom(game, e);
      e.unhappy = 0;
      if (def.sale && e.salePrice) {
        game.spend('buyback', e.salePrice);
        game.notify(`Condo owners on floor ${e.floor} moved out. You bought the unit back for $${e.salePrice.toLocaleString('en-US')}.`, 'bad');
        e.salePrice = 0;
      } else game.notify(`Tenant moved out of the ${def.name} on floor ${e.floor}: ${e.reasons?.[0]?.[0]?.toLowerCase() || 'too stressful'}.`, 'bad');
    }
    e.revenueToday = 0;
    e.servedToday = 0;
  }
  // A category stays short (and keeps its satisfaction hit) through the next day if any demand went unmet today.
  for (const g of COMMERCE_GROUPS) {
    const s = game.commerce?.[g];
    if (!s) continue;
    if (s.short && !s.unmetToday) game.notify(`${COMMERCE.labels[g]} are meeting demand again.`, 'good');
    s.short = s.unmetToday > 0; s.unmetToday = 0;
  }

  // Pests spread to neighbouring hotel rooms overnight.
  const spread = [];
  for (const e of game.entities.values()) if (e.pests) for (const x of [e.x - 1, e.x + e.w]) {
    const n = game.entities.get(cellAt(game, e.floor, x));
    if (n && ROOMS[n.type].kind === 'hotel' && !n.pests && game.rng.chance(0.5)) spread.push(n);
  }
  for (const n of spread) {
    n.pests = true;
    if (!n.dirty) { n.dirty = true; n.dirtySince = game.tick; game.addJob('clean', n.id); }
  }

  for (const k of Object.keys(game.market)) {
    const base = game.scenario.market?.[k] ?? 1;
    const cycle = base + 0.25 * Math.sin(day / 9 + k.length);
    game.market[k] = Math.max(0.25, Math.min(1.8, game.market[k] + (game.rng.next() - 0.5) * 0.1 + (cycle - game.market[k]) * 0.15));
  }

  const t = game.stats.today;
  t.profit = t.income - t.expense;
  game.bestDayProfit = Math.max(game.bestDayProfit, t.profit);
  game.cleanDays = t.brownoutMin === 0 ? game.cleanDays + 1 : 0;
  game.stats.yesterday = t;
  game.stats.today = game.freshDay();
  // Close the month every MONTH_DAYS days: keep the last two for the finance view.
  if ((day + 1) % MONTH_DAYS === 0) {
    const L = game.ledger;
    L.prev.unshift({ month: L.month, byCat: L.cur });
    L.prev.length = Math.min(L.prev.length, 2);
    L.month++; L.cur = {};
  }
  game.history.push({ day, money: game.money, pop: game.population(), profit: t.profit });
  if (game.history.length > 60) game.history.shift();

  for (const a of game.agents) if (!a.dead && (a.kind === 'worker' || a.kind === 'resident')) planDay(game, a);
  checkTier(game);

  // Book a VIP critic when everything else for the next tier is in place.
  const next = game.tier + 1;
  if (TIERS[next]?.req.vip && !game.vipApproved[next] && !game.vip && day >= (game.vipRetry || 0) && otherReqsMet(game, next)) {
    game.vip = { tier: next, state: 'scheduled' };
    game.notify('A VIP critic will stay tonight (from 18:00). Have a clean, vacant Hotel Suite ready and keep the elevators moving.', 'info');
  }
}

export function tierProgress(game, tier = game.tier + 1) {
  const next = TIERS[tier];
  if (!next) return null;
  const req = next.req;
  const items = [];
  if (req.pop) items.push({ label: `Population ${req.pop.toLocaleString('en-US')}`, now: game.population(), ok: game.population() >= req.pop });
  if (req.points) items.push({ label: `${req.points.toLocaleString('en-US')} skill points`, now: (game.points || 0).toLocaleString('en-US'), ok: (game.points || 0) >= req.points });
  if (req.sat) items.push({ label: `Avg satisfaction ${req.sat}%`, now: Math.round(game.avgSat) + '%', ok: game.avgSat >= req.sat });
  for (const [type, n] of Object.entries(req.has || {})) {
    items.push({ label: `${n}× ${ROOMS[type].name}`, now: game.counts[type], ok: game.counts[type] >= n });
  }
  for (const k of req.services || []) {
    const sv = game.services?.[k];
    const ok = !!sv && sv.units > 0 && sv.coverage >= 1;
    items.push({ label: `${SERVICES[k].label} demand met`, now: sv ? `${Math.round(sv.coverage * 100)}%` : '—', ok });
  }
  if (req.cleanDays) items.push({ label: `${req.cleanDays} days without brownouts`, now: game.cleanDays, ok: game.cleanDays >= req.cleanDays });
  if (req.vip) items.push({ label: 'Favourable VIP review', now: game.vipApproved[tier] ? 'yes' : game.vip ? 'visiting' : 'pending', ok: !!game.vipApproved[tier], vip: true });
  return { tier, name: next.name, items };
}

export function checkTier(game) {
  refreshVenues(game);
  if (game.tier >= MAX_TIER) return;
  const prog = tierProgress(game);
  if (prog && prog.items.every((i) => i.ok)) {
    game.tier++;
    const gift = TIER_GIFTS[game.tier] || 0;
    if (gift) game.earn('grants', gift);
    game.notify(`Tier ${game.tier} reached: ${TIERS[game.tier].name}! New rooms and floors unlocked${gift ? ` and a $${gift.toLocaleString('en-US')} cash gift` : ''}.`, 'tier', { tierUp: game.tier });
  }
}
