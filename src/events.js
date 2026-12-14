// Random events: weather, festivals, fires and equipment failures.
import { TICKS_PER_DAY, ROOMS, isShaft, PEDESTRIAN, DIFFICULTY, BIG_FIRE } from './config.js';
import { cellAt } from './world.js';
import { evacuate, evictRoom } from './agents.js';

export const EVENTS = {
  storm: { name: 'Storm', desc: 'Solar output collapses and grid capacity drops 25% today.', tone: 'warn' },
  heatwave: { name: 'Heatwave', desc: 'Air conditioning pushes power demand up 30% today. Fire risk is higher.', tone: 'warn' },
  festival: { name: 'Street Festival', desc: 'Twice as many visitors head for shops, cafés and restaurants today.', tone: 'good' },
};

const BURN_OUT = 300;      // minutes before a burning room is gutted
const BRIGADE_AFTER = 150; // the city fire brigade arrives if you have no security
const BRIGADE_FEE = 25000;

export function tickEvents(game) {
  const minute = game.tick % TICKS_PER_DAY;
  if (minute === 6 * 60) { rollDaily(game); rollDisasters(game); rollBigFire(game, Math.floor(game.tick / TICKS_PER_DAY)); }
  tickBombThreat(game);
  // Elevators no longer break down: they run whenever the tower has power.
  if (game.fireAt != null && game.tick >= game.fireAt) {
    game.fireAt = null;
    const lit = igniteRandom(game);
    if (game.bigFireDue) {
      game.bigFireDue = false;
      if (lit) { game.fireShockUntil = game.tick + BIG_FIRE.shockDays * TICKS_PER_DAY; game.notify(`The fire has shaken everyone: −${BIG_FIRE.sat} satisfaction across the tower for ${BIG_FIRE.shockDays} days.`, 'warn'); }
    }
  }
  if (game.tick % 30 === 0) tickFires(game);
}

function rollDaily(game) {
  game.activeEvent = null;
  const r = game.rng;
  if (game.population() < 40) return;
  const roll = r.next();
  let kind = null;
  if (roll < 0.07) kind = 'storm';
  else if (roll < 0.12) kind = 'heatwave';
  else if (roll < 0.18 && game.counts.commercial > 0) kind = 'festival';
  if (kind) {
    game.activeEvent = { kind, day: Math.floor(game.tick / TICKS_PER_DAY) };
    game.notify(`${EVENTS[kind].name}: ${EVENTS[kind].desc}`, EVENTS[kind].tone);
  }
  // Fires become a risk once the tower is a real high-rise.
  const fireChance = game.tier >= 2 && game.population() >= 500 ? (kind === 'heatwave' ? 0.12 : 0.04) : 0;
  if (r.chance(fireChance)) game.fireAt = game.tick + r.int(60, 900);
}

const flammable = (e) => e && !isShaft(e) && !PEDESTRIAN.has(e.type) && ROOMS[e.type].kind !== 'lobby' && ROOMS[e.type].kind !== 'floor' && !e.damaged && !e.fire;

export function ignite(game, room) {
  room.fire = true;
  room.fireStart = game.tick;
  evacuate(game, room);
  game.addJob('fire', room.id);
}

function igniteRandom(game) {
  const rooms = [...game.entities.values()].filter((e) => flammable(e) && e.floor > 0);
  if (!rooms.length) return null;
  const room = game.rng.pick(rooms);
  ignite(game, room);
  game.notify(`Fire in the ${ROOMS[room.type].name} on floor ${room.floor}! ${game.counts.security ? 'Security is responding.' : 'No security office: the city brigade is on its way.'}`, 'bad');
  return room;
}

function tickFires(game) {
  const burning = [...game.entities.values()].filter((e) => e.fire);
  if (!burning.length) return;
  const oldest = Math.min(...burning.map((e) => e.fireStart));
  if (!game.counts.security && game.tick - oldest > BRIGADE_AFTER) {
    for (const e of burning) e.fire = false;
    game.jobs = game.jobs.filter((j) => j.type !== 'fire');
    game.spend('contractors', BRIGADE_FEE);
    game.notify(`The city fire brigade put out the fire and billed you $${BRIGADE_FEE.toLocaleString('en-US')}. Security offices respond faster.`, 'warn');
    return;
  }
  for (const e of burning) {
    if (game.tick - e.fireStart > BURN_OUT) {
      e.fire = false;
      e.damaged = true;
      evictRoom(game, e);
      e.dirty = false; e.pests = false; e.overdue = false; e.missedNights = 0;
      game.jobs = game.jobs.filter((j) => j.targetId !== e.id);
      game.notify(`The ${ROOMS[e.type].name} on floor ${e.floor} burned out. Inspect it to rebuild.`, 'bad');
      continue;
    }
    if (!game.rng.chance(0.3)) continue;
    const near = [];
    for (const x of [e.x - 1, e.x + e.w]) near.push(game.entities.get(cellAt(game, e.floor, x)));
    near.push(game.entities.get(cellAt(game, e.floor + 1, e.x + Math.floor(e.w / 2))));
    const next = near.filter(flammable);
    if (next.length) ignite(game, game.rng.pick(next));
  }
}

export function repairCost(e) { return Math.round(ROOMS[e.type].cost * 0.4); }


// ---------- Disasters: bomb threats ----------
// A random threat names one rented unit. The player calls the bomb squad ($50,000, which finds and removes it)
// or relies on internal security, who must check that unit within 24 hours. Otherwise it detonates: the unit
// and every room touching it are destroyed, and satisfaction across the tower halves for three days.
// Easy sandbox has no disasters; Hard allows one threat every two years at most, everything else every three.
export const BOMB = { squadCost: 50_000, deadline: TICKS_PER_DAY, squadDelay: 60, shockDays: 3, yearDays: 360, dailyChance: 1 / 120 };

// Standard and Hard sandbox: one major fire in every 6-month (Hard: 5-month) window, on a random day. Security (or the city brigade)
// puts it out; the scare costs every unit 10 satisfaction for two full days.
function rollBigFire(game, day) {
  const every = DIFFICULTY[game.difficulty]?.bigFireDays;
  if (!every || game.population() <= 0) return;
  const win = Math.floor(day / every);
  if (game.bigFireWindow === win) return;                                   // this window's fire already happened
  if (game.bigFirePlan?.win !== win) {
    const end = (win + 1) * every - 1;
    game.bigFirePlan = { win, day: game.rng.int(Math.max(day, win * every), end) };
  }
  if (day >= game.bigFirePlan.day && game.fireAt == null) { game.fireAt = game.tick + game.rng.int(60, 600); game.bigFireDue = true; game.bigFireWindow = win; }
}

export function disasterGap(game) {
  if (game.difficulty === 'easy') return null;
  return (game.difficulty === 'hard' ? 2 : 3) * BOMB.yearDays;
}

const bombable = (e) => e && !e.damaged && !e.fire && ['office', 'residential', 'datacenter', 'hotel'].includes(ROOMS[e.type]?.kind) && (e.leased || ROOMS[e.type].kind === 'hotel');

function rollDisasters(game) {
  const gap = disasterGap(game);
  if (gap == null || game.bombThreat || game.population() < 100) return;
  const day = Math.floor(game.tick / TICKS_PER_DAY);
  if (game.lastThreatDay != null && day - game.lastThreatDay < gap) return;
  if (game.rng.chance(BOMB.dailyChance)) startBombThreat(game);
}

export function startBombThreat(game, room = null) {
  const rooms = [...game.entities.values()].filter(bombable);
  room = room || (rooms.length ? game.rng.pick(rooms) : null);
  if (!room) return null;
  room.bomb = true;
  game.lastThreatDay = Math.floor(game.tick / TICKS_PER_DAY);
  game.bombThreat = { roomId: room.id, at: game.tick, deadline: game.tick + BOMB.deadline, choice: null, prompted: false };
  game.notify('Bomb threat! A caller says a device is hidden in one of your rented units. Call the bomb squad, or have security check every unit within 24 hours.', 'bad');
  return game.bombThreat;
}

// The player's response: 'squad' (pay; the squad arrives shortly and clears it) or 'security' (a top-priority
// search job for the security team; any patrol of that unit also finds it).
export function respondToThreat(game, choice) {
  const t = game.bombThreat;
  if (!t || t.choice) return false;
  if (choice === 'squad') {
    if (game.money < BOMB.squadCost) return false;
    game.spend('contractors', BOMB.squadCost);
    t.choice = 'squad'; t.squadAt = game.tick + BOMB.squadDelay;
    game.notify(`Bomb squad called ($${BOMB.squadCost.toLocaleString('en-US')}). They're on their way.`, 'warn');
  } else {
    t.choice = 'security';
    game.addJob('bomb', t.roomId);
    game.notify(game.counts.security ? 'Security is searching the tower for the device.' : 'You have no Security Office: nobody is searching. The device will go off unless the bomb squad is called.', game.counts.security ? 'warn' : 'bad');
  }
  return true;
}

export function bombFound(game, room, by) {
  const t = game.bombThreat;
  if (!room?.bomb || !t || t.roomId !== room.id) return;
  room.bomb = false;
  game.bombThreat = null;
  game.jobs = game.jobs.filter((j) => j.type !== 'bomb');
  game.notify(`${by === 'squad' ? 'The bomb squad' : 'Security'} found the device in the ${ROOMS[room.type].name} on floor ${room.floor} and safely removed it.`, 'good');
}

function tickBombThreat(game) {
  const t = game.bombThreat;
  if (!t) return;
  const room = game.entities.get(t.roomId);
  if (!room) { game.bombThreat = null; game.jobs = game.jobs.filter((j) => j.type !== 'bomb'); return; }
  if (t.choice === 'squad' && game.tick >= t.squadAt) { bombFound(game, room, 'squad'); return; }
  if (game.tick >= t.deadline) detonate(game, room);
}

function detonate(game, room) {
  room.bomb = false;
  game.bombThreat = null;
  game.jobs = game.jobs.filter((j) => j.type !== 'bomb');
  // The unit and every room touching it: beside it, above and below.
  const hit = new Set([room]);
  for (const f of [room.floor - 1, room.floor, (room.top ?? room.floor) + 1]) {
    for (let x = room.x - 1; x <= room.x + room.w; x++) {
      if (f === room.floor && x >= room.x && x < room.x + room.w) continue;
      const e = game.entities.get(cellAt(game, f, x));
      if (e && !isShaft(e) && !PEDESTRIAN.has(e.type) && !['lobby', 'floor'].includes(ROOMS[e.type].kind)) hit.add(e);
    }
  }
  for (const e of hit) {
    evacuate(game, e);
    evictRoom(game, e);
    e.damaged = true; e.bombed = true; e.fire = false; e.dirty = false; e.pests = false; e.overdue = false; e.missedNights = 0;
    game.jobs = game.jobs.filter((j) => j.targetId !== e.id);
  }
  // Shock: satisfaction halves across the tower and is held at half for three days.
  game.shockUntil = game.tick + BOMB.shockDays * TICKS_PER_DAY;
  for (const e of game.entities.values()) if (typeof e.sat === 'number') e.sat *= 0.5;
  game.notify(`The bomb went off in the ${ROOMS[room.type].name} on floor ${room.floor}, destroying ${hit.size} space${hit.size === 1 ? '' : 's'}. Shaken residents and tenants: satisfaction is halved for 3 days. Inspect the ruins to rebuild.`, 'bad');
}
