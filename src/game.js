// Game state and the per-tick simulation pipeline. No DOM access here, so it runs headless in tests.
import { POINTS, TICKS_PER_DAY, START_MINUTE, POWER, DAY_NAMES, MONTH_NAMES, MONTH_DAYS } from './config.js';
import { Rng } from './rng.js';
import { scenarioById } from './scenarios.js';
import { tickAgents } from './agents.js';
import { tickElevators } from './transit.js';
import { tickPower, tickVisitors, hourly, daily, refreshVenues } from './economy.js';
import { tickEvents } from './events.js';

// A starting name for each new tower (the player can rename it from the top bar).
export const TOWER_NAMES = ['Meridian Tower', 'Aurora Heights', 'Summit Plaza', 'Beacon Tower', 'Crescent Place', 'Northgate Tower', 'Harbor Point', 'Skyline One', 'Lumen Tower', 'Parkview Spire',
  'Halcyon Tower', 'Ember Point', 'Cobalt Heights', 'Silverline Plaza', 'Westwind Tower', 'Granite Crown', 'Starling Place', 'Bayside Spire', 'Orchard Tower', 'Copperfield Heights'];
// A random starting name (different from `not`, so "shuffle" always changes it).
export function randomTowerName(not = '') {
  let n;
  do n = TOWER_NAMES[Math.floor(Math.random() * TOWER_NAMES.length)]; while (n === not && TOWER_NAMES.length > 1);
  return n;
}

export class Game {
  constructor(scenarioId = 'climb', seed = (Date.now() & 0xffffffff)) {
    const sc = scenarioById(scenarioId);
    this.scenario = sc;
    this.scenarioId = sc.id;
    this.seed = seed;
    this.lotWidth = sc.lotWidth;
    this.money = sc.money;
    this.tier = sc.tier;
    this.tick = START_MINUTE;

    this.entities = new Map();
    this.grid = new Map();
    this.nextId = 1;
    this.agents = [];
    this.nextAgentId = 1;
    this.jobs = [];

    this.routeCache = new Map();
    this.routeVersion = 0;
    this.venueVersion = -1;
    this.venues = [];

    this.rng = new Rng(seed);
    this.power = { gridCap: sc.gridCap ?? POWER.baseGridCap, stored: 0, demand: 0, solar: 0, grid: 0, battery: 0, exported: 0, shortage: 0, batteryCap: 0, sun: 0, price: 0, gridCapNow: 0 };
    this.market = { office: 1, residential: 1, hotel: 1, retail: 1, ...(sc.market || {}) };
    this.stats = { today: this.freshDay(), yesterday: this.freshDay() };
    // Monthly ledger (a month is MONTH_DAYS game days): this month live, plus the two before it.
    this.ledger = { month: 0, cur: {}, prev: [] };
    this.points = 0; this.pointsFrac = 0;   // skill points (see POINTS)
    this.avgSat = 70;
    this.theme = 'city';  // backdrop: city, tropical or desert (see THEMES)
    this.loans = [];    // active loans (see LOANS)
    this.skills = {};   // skills bought in the Skills menu (see SKILLS)
    this.towerName = TOWER_NAMES[Math.abs(seed | 0) % TOWER_NAMES.length];
    this.cleanDays = 0;
    this.bestDayProfit = 0;
    this.history = [];
    this.notifications = [];
    this.listeners = new Set();
    this.activeEvent = null;
    this.fireAt = null;
    this.vip = null;
    this.vipRetry = 0;
    this.vipApproved = {};
    this.services = {};
    this.goalsDone = false;
    this.dirty = true;
    this._pop = null;
    refreshVenues(this);
  }

  freshDay() {
    return { income: 0, expense: 0, byCat: {}, gridKWh: 0, totalKWh: 0, brownoutMin: 0, waitSum: 0, waitCount: 0, visits: 0, turnedAway: 0, profit: 0 };
  }

  earn(cat, amt) {
    this.money += amt;
    const t = this.stats.today;
    t.income += amt;
    t.byCat[cat] = (t.byCat[cat] || 0) + amt;
    this.ledger.cur[cat] = (this.ledger.cur[cat] || 0) + amt;
    // Skill points: one for every $1,000 earned.
    this.pointsFrac += amt / POINTS.perDollars;
    if (this.pointsFrac >= 1) { const n = Math.floor(this.pointsFrac); this.points += n; this.pointsFrac -= n; }
  }

  spend(cat, amt) {
    this.money -= amt;
    const t = this.stats.today;
    t.expense += amt;
    t.byCat[cat] = (t.byCat[cat] || 0) - amt;
    this.ledger.cur[cat] = (this.ledger.cur[cat] || 0) - amt;
  }

  notify(msg, tone = 'info', extra = null) {
    const n = { msg, tone, tick: this.tick, ...extra };
    this.notifications.push(n);
    if (this.notifications.length > 100) this.notifications.shift();
    for (const l of this.listeners) l(n);
  }

  addJob(type, targetId, car = 0) {
    this.jobs.push({ type, targetId, car, assigned: false, createdAt: this.tick });
  }

  // Everyone in the tower: workers, residents, checked-in hotel guests (and a visiting critic) and today's
  // visitors. Pass false to leave the visitors out (street demand does, so visitors don't breed more visitors).
  population(withVisitors = true) {
    if (this._pop == null || this._popKey !== this.tick * 1e6 + this.agents.length) {
      this._popKey = this.tick * 1e6 + this.agents.length;
      let n = 0, v = 0;
      for (const a of this.agents) {
        if (a.dead) continue;
        if (a.kind === 'worker' || a.kind === 'resident' || a.kind === 'guest' || a.kind === 'vip') n++;
        else if (a.kind === 'visitor') v++;
      }
      this._pop = n; this._popVisitors = v;
    }
    return withVisitors ? this._pop + this._popVisitors : this._pop;
  }

  step() {
    if (this.gameOver) return;   // bankrupt: the city has taken over
    this.tick++;
    this._pop = null;
    const minute = this.tick % TICKS_PER_DAY;
    if (this.venueVersion !== this.routeVersion) refreshVenues(this);
    tickEvents(this);
    tickPower(this);
    tickVisitors(this);
    tickAgents(this);
    tickElevators(this);
    if (minute % 60 === 0) hourly(this);
    if (minute === 0) daily(this);
    if (minute % 60 === 0) this.checkGoals();
  }

  checkGoals() {
    const goals = this.scenario.goals;
    if (this.goalsDone || !goals.length) return;
    if (goals.every((g) => g.done(this))) {
      this.goalsDone = true;
      this.notify(`Scenario complete: ${this.scenario.name}! Keep building as long as you like.`, 'win');
    }
  }

  gridShareYesterday() {
    const y = this.stats.yesterday;
    return y.totalKWh ? y.gridKWh / y.totalKWh : Infinity;
  }

  avgWaitYesterday() {
    const y = this.stats.yesterday;
    return y.waitCount ? y.waitSum / y.waitCount : 0;
  }

  get day() { return Math.floor(this.tick / TICKS_PER_DAY); }
  get minuteOfDay() { return this.tick % TICKS_PER_DAY; }
  get month() { return Math.floor(this.day / MONTH_DAYS) % 12; }          // 0 = January … 11 = December
  get year() { return Math.floor(this.day / (MONTH_DAYS * 12)) + 1; }
  get isDecember() { return this.month === 11; }                          // Christmas decorations go up
  clock() {
    const m = this.minuteOfDay;
    return `${DAY_NAMES[this.day % 7]} · ${MONTH_NAMES[this.month]} ${(this.day % MONTH_DAYS) + 1} · ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }
}
