// Save/load. People are not stored: they are regenerated from tenancy, which keeps saves small and robust.
import { Game } from './game.js';
import { ROOMS, TICKS_PER_DAY, isShaft, PEDESTRIAN } from './config.js';
import { newCar } from './transit.js';
import { row, topOf } from './world.js';
import { spawnTenants, spawnGuests, spawnStaff, placeAgent } from './agents.js';
import { refreshVenues } from './economy.js';

const RUNTIME = new Set(['queues', 'cars', 'accessible', 'customers', 'guests', 'powered', 'watered', 'connected', 'linked', 'reasons', 'nightly']);
export const SAVE_VERSION = 2;

export function serialize(game) {
  const entities = [];
  for (const e of game.entities.values()) {
    const o = {};
    for (const [k, v] of Object.entries(e)) if (!RUNTIME.has(k)) o[k] = v;
    if (isShaft(e)) o.cars = e.cars.map((c) => ({ floor: Math.round(c.floor), broken: c.broken }));
    entities.push(o);
  }
  return JSON.stringify({
    v: SAVE_VERSION, scenarioId: game.scenarioId, seed: game.seed, rng: game.rng.state,
    lotWidth: game.lotWidth, money: game.money, tier: game.tier, tick: game.tick, nextId: game.nextId,
    gridCap: game.power.gridCap, stored: game.power.stored, market: game.market, stats: game.stats,
    avgSat: game.avgSat, cleanDays: game.cleanDays, bestDayProfit: game.bestDayProfit, history: game.history,
    jobs: game.jobs.map((j) => ({ ...j, assigned: false })), activeEvent: game.activeEvent, goalsDone: game.goalsDone,
    vipApproved: game.vipApproved, vipRetry: game.vipRetry, fireAt: game.fireAt,
    entities,
  });
}

export function deserialize(json) {
  const d = typeof json === 'string' ? JSON.parse(json) : json;
  if (d.v !== SAVE_VERSION) throw new Error('This save is from an older version of Skyreach and can no longer be loaded.');
  const game = new Game(d.scenarioId, d.seed);
  Object.assign(game, {
    lotWidth: d.lotWidth, money: d.money, tier: d.tier, tick: d.tick, nextId: d.nextId,
    market: d.market, stats: d.stats, avgSat: d.avgSat, cleanDays: d.cleanDays, bestDayProfit: d.bestDayProfit,
    history: d.history || [], jobs: d.jobs || [], activeEvent: d.activeEvent, goalsDone: d.goalsDone,
    vipApproved: d.vipApproved || {}, vipRetry: d.vipRetry || 0, fireAt: d.fireAt ?? null,
  });
  game.rng.state = d.rng;
  game.power.gridCap = d.gridCap;
  game.power.stored = d.stored;
  game.grid = new Map();

  for (const o of d.entities) {
    const e = { ...o };
    if (isShaft(e)) {
      e.cars = o.cars.map((c) => Object.assign(newCar(c.floor), { broken: c.broken }));
      e.queues = {};
    } else {
      Object.assign(e, { customers: 0, guests: 0, powered: true, reasons: [] });
    }
    game.entities.set(e.id, e);
    if (PEDESTRIAN.has(e.type)) continue;   // overlays: not in the grid
    for (let f = e.floor; f <= topOf(e); f++) {
      const r = row(game, f);
      for (let x = e.x; x < e.x + e.w; x++) r[x] = e.id;
    }
  }
  refreshVenues(game);

  const hour = (game.tick % TICKS_PER_DAY) / 60;
  const workday = Math.floor(game.tick / TICKS_PER_DAY) % 7 < 5 && hour >= 8 && hour < 17;
  for (const e of game.entities.values()) {
    const kind = ROOMS[e.type].kind;
    if (ROOMS[e.type].staff) {
      spawnStaff(game, e);
      for (const a of game.agents) if (a.homeId === e.id) { placeAgent(game, a, e); a.plan = []; }
      continue;
    }
    if (!e.leased) continue;
    const before = game.agents.length;
    if (kind === 'hotel') { spawnGuests(game, e); e.nightly = ROOMS[e.type].rent; }
    else if (kind === 'office' || kind === 'residential') spawnTenants(game, e);
    for (const a of game.agents.slice(before)) {
      if (a.kind === 'worker' && !workday) continue;
      placeAgent(game, a, e);
    }
  }
  game.dirty = true;
  return game;
}

const KEY = 'skyreach.save.v2';

export function saveLocal(game) {
  try { localStorage.setItem(KEY, serialize(game)); return true; } catch { return false; }
}

export function loadLocal() {
  try { const s = localStorage.getItem(KEY); return s ? deserialize(s) : null; } catch (e) { console.warn(e); return null; }
}

export function hasLocalSave() {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}
