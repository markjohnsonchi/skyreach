// Save/load. People are not stored: they are regenerated from tenancy, which keeps saves small and robust.
import { Game } from './game.js';
import { ROOMS, TICKS_PER_DAY, isShaft, PEDESTRIAN } from './config.js';
import { newCar } from './transit.js';
import { row, topOf, floorBehindShaft } from './world.js';
import { spawnTenants, spawnGuests, spawnStaff, placeAgent } from './agents.js';
import { refreshVenues } from './economy.js';

const RUNTIME = new Set(['satNeg', 'satPos', 'queues', 'cars', 'accessible', 'customers', 'guests', 'powered', 'watered', 'connected', 'linked', 'reasons', 'nightly']);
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
    gridCap: game.power.gridCap, stored: game.power.stored, market: game.market, stats: game.stats, ledger: game.ledger,
    avgSat: game.avgSat, cleanDays: game.cleanDays, bestDayProfit: game.bestDayProfit, history: game.history,
    jobs: game.jobs.map((j) => ({ ...j, assigned: false })), activeEvent: game.activeEvent, goalsDone: game.goalsDone,
    vipApproved: game.vipApproved, vipRetry: game.vipRetry, fireAt: game.fireAt,
    parkingFee: game.parkingFee || 0, lotExpansions: game.lotExpansions || 0, officeLook: game.officeLook ?? -1, confLook: game.confLook ?? -1,
    difficulty: game.difficulty || null, satBonus: game.satBonus || 0, points: game.points || 0, pointsFrac: game.pointsFrac || 0,
    bombThreat: game.bombThreat || null, lastThreatDay: game.lastThreatDay ?? null, shockUntil: game.shockUntil || 0, hotelNight: game.hotelNight || null, prearrival: !!game.prearrival, commerce: game.commerce || null, unlocks: game.unlocks || {}, marketing: game.marketing || {}, denRebatePaid: !!game.denRebatePaid, satYesterday: game.satYesterday || null, mayorGifts: game.mayorGifts || {}, mayorTifDone: !!game.mayorTifDone, mayorTifPaid: !!game.mayorTifPaid, hotelRates: game.hotelRates || {}, bigFireWindow: game.bigFireWindow ?? null, bigFirePlan: game.bigFirePlan || null, bigFireDue: !!game.bigFireDue, fireShockUntil: game.fireShockUntil || 0, challenge: game.challenge || null, challengeOffered: !!game.challengeOffered, challengePenaltyUntil: game.challengePenaltyUntil || 0, cynthiaMsg: game.cynthiaMsg || null, theme: game.theme || 'city', loans: game.loans || [], taxDue: game.taxDue || null, brokeSince: game.brokeSince ?? null, gameOver: !!game.gameOver, skills: game.skills || {}, towerName: game.towerName, demandCutUntil: game.demandCutUntil || 0,
    entities,
  });
}

export function deserialize(json) {
  const d = typeof json === 'string' ? JSON.parse(json) : json;
  if (d.v !== SAVE_VERSION) throw new Error('This save is from an older version of Skyreach and can no longer be loaded.');
  const game = new Game(d.scenarioId, d.seed);
  Object.assign(game, {
    lotWidth: d.lotWidth, money: d.money, tier: d.tier, tick: d.tick, nextId: d.nextId,
    market: d.market, stats: d.stats, ledger: d.ledger || { month: 0, cur: {}, prev: [] }, avgSat: d.avgSat, cleanDays: d.cleanDays, bestDayProfit: d.bestDayProfit,
    history: d.history || [], jobs: d.jobs || [], activeEvent: d.activeEvent, goalsDone: d.goalsDone,
    vipApproved: d.vipApproved || {}, vipRetry: d.vipRetry || 0, fireAt: d.fireAt ?? null,
    parkingFee: d.parkingFee || 0, lotExpansions: d.lotExpansions || 0, officeLook: d.officeLook ?? -1, confLook: d.confLook ?? -1,
    difficulty: d.difficulty || null, satBonus: d.satBonus || 0, points: d.points || 0, pointsFrac: d.pointsFrac || 0,
    bombThreat: d.bombThreat || null, lastThreatDay: d.lastThreatDay ?? null, shockUntil: d.shockUntil || 0, hotelNight: d.hotelNight || null, prearrival: !!d.prearrival, commerce: d.commerce || {}, unlocks: d.unlocks || {}, marketing: d.marketing || (d.otaCampaign ? { ota: true } : {}), denRebatePaid: !!d.denRebatePaid, satYesterday: d.satYesterday || null, mayorGifts: d.mayorGifts || {}, mayorTifDone: !!d.mayorTifDone, mayorTifPaid: !!d.mayorTifPaid, hotelRates: d.hotelRates || {}, bigFireWindow: d.bigFireWindow ?? null, bigFirePlan: d.bigFirePlan || null, bigFireDue: !!d.bigFireDue, fireShockUntil: d.fireShockUntil || 0, challenge: d.challenge || null, challengeOffered: !!d.challengeOffered, challengePenaltyUntil: d.challengePenaltyUntil || 0, cynthiaMsg: d.cynthiaMsg || null, theme: d.theme || 'city', loans: d.loans || [], taxDue: d.taxDue || null, brokeSince: d.brokeSince ?? null, gameOver: !!d.gameOver, skills: d.skills || {}, ...(d.towerName ? { towerName: d.towerName } : {}), demandCutUntil: d.demandCutUntil || 0,
  });
  game.rng.state = d.rng;
  game.power.gridCap = d.gridCap;
  game.power.stored = d.stored;
  game.grid = new Map();

  for (const o of d.entities) {
    const e = { ...o };
    if (isShaft(e)) {
      e.cars = o.cars.map((c) => newCar(c.floor));   // cars always load working
      e.queues = {};
    } else {
      Object.assign(e, { customers: 0, guests: 0, powered: true, reasons: [] });
      if (e.leased || e.salePrice) e.everLeased = true;   // older saves: already-let spaces have had their first-lease point
    }
    game.entities.set(e.id, e);
    if (PEDESTRIAN.has(e.type) || isShaft(e)) continue;   // overlays: not in the grid
    for (let f = e.floor; f <= topOf(e); f++) {
      const r = row(game, f);
      for (let x = e.x; x < e.x + e.w; x++) r[x] = e.id;
    }
  }
  for (const e of [...game.entities.values()]) if (isShaft(e)) floorBehindShaft(game, e);   // older saves: floor behind shafts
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
  try { const d = JSON.parse(serialize(game)); d.meta = metaOf(game); localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch { return false; }
}

export function loadLocal() {
  try { const s = localStorage.getItem(KEY); return s ? deserialize(s) : null; } catch (e) { console.warn(e); return null; }
}

export function hasLocalSave() {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}

// ---------- named save slots and save files ----------
export const SLOT_COUNT = 5;
const slotKey = (i) => `skyreach.slot.${i}`;

function metaOf(game) {
  return { tower: game.towerName || '', scenario: game.scenario.name + (game.difficulty ? ` (${game.difficulty[0].toUpperCase() + game.difficulty.slice(1)})` : ''), clock: game.clock(), population: game.population(), money: Math.round(game.money), savedAt: new Date().toISOString() };
}

// The autosave ("last game") plus each manual slot, with a short description of what is in it.
export function listSaves() {
  const out = [];
  try {
    const last = localStorage.getItem(KEY);
    if (last) { const d = JSON.parse(last); out.push({ slot: 'last', meta: d.meta || { scenario: d.scenarioId, clock: '', savedAt: null } }); }
  } catch { /* unreadable autosave */ }
  for (let i = 1; i <= SLOT_COUNT; i++) {
    let meta = null;
    try { const raw = localStorage.getItem(slotKey(i)); if (raw) meta = JSON.parse(raw).meta || {}; } catch { meta = null; }
    out.push({ slot: i, meta });
  }
  return out;
}

export function saveSlot(game, i) {
  try {
    const d = JSON.parse(serialize(game));
    d.meta = metaOf(game);
    localStorage.setItem(slotKey(i), JSON.stringify(d));
    return true;
  } catch { return false; }
}

export function loadSlot(i) {
  try {
    const raw = localStorage.getItem(i === 'last' ? KEY : slotKey(i));
    return raw ? deserialize(raw) : null;
  } catch (e) { console.warn(e); return null; }
}

export function deleteSlot(i) { try { localStorage.removeItem(i === 'last' ? KEY : slotKey(i)); } catch { /* ignore */ } }

// Save files: download the game as JSON, or load one back from disk.
export function exportSave(game) {
  const d = JSON.parse(serialize(game));
  d.meta = metaOf(game);
  const blob = new Blob([JSON.stringify(d)], { type: 'application/json' });
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  a.href = URL.createObjectURL(blob);
  a.download = `skyreach-${game.scenarioId}-${stamp}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function importSave(file) {
  return deserialize(await file.text());
}
