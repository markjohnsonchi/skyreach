// Random events: weather, festivals, fires and equipment failures.
import { TICKS_PER_DAY, ROOMS, isShaft, PEDESTRIAN } from './config.js';
import { invalidateRoutes } from './transit.js';
import { cellAt } from './world.js';
import { evacuate, evictRoom } from './agents.js';

export const EVENTS = {
  storm: { name: 'Storm', desc: 'Solar output collapses and grid capacity drops 25% today.', tone: 'warn' },
  heatwave: { name: 'Heatwave', desc: 'Air conditioning pushes power demand up 30% today. Fire risk is higher.', tone: 'warn' },
  festival: { name: 'Street Festival', desc: 'Twice as many visitors head for shops, cafés and restaurants today.', tone: 'good' },
};

const BURN_OUT = 300;      // minutes before a burning room is gutted
const BRIGADE_AFTER = 150; // the city fire brigade arrives if you have no security
const BRIGADE_FEE = 60000;

export function tickEvents(game) {
  const minute = game.tick % TICKS_PER_DAY;
  if (minute === 6 * 60) rollDaily(game);
  if (minute % 60 === 30) rollBreakdowns(game);
  if (game.fireAt != null && game.tick >= game.fireAt) { game.fireAt = null; igniteRandom(game); }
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
  if (!rooms.length) return;
  const room = game.rng.pick(rooms);
  ignite(game, room);
  game.notify(`Fire in the ${ROOMS[room.type].name} on floor ${room.floor}! ${game.counts.security ? 'Security is responding.' : 'No security office: the city brigade is on its way.'}`, 'bad');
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
      e.dirty = false; e.pests = false;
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

function rollBreakdowns(game) {
  for (const s of game.entities.values()) {
    if (!isShaft(s)) continue;
    s.cars.forEach((car, i) => {
      if (car.broken || car.passengers.length) return;
      if (game.rng.chance(0.0012 + car.trips * 0.000004)) {
        car.broken = true;
        car.dir = 0;
        game.addJob('repair', s.id, i);
        invalidateRoutes(game);
        game.notify(`An elevator car broke down (floors ${s.floor}–${s.top}).`, 'bad');
      }
    });
  }
}
