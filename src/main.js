// Entry point: wires the simulation, renderer, UI and input together and runs the main loop.
import { ROOMS, CLOCK_TPS, SPEEDS, DIFFICULTY } from './config.js';
import { Game } from './game.js';
import { buildDemo } from './demo.js';
import { Renderer } from './render.js';
import { UI } from './ui.js';
import { attachInput } from './input.js';
import { saveLocal, loadLocal } from './save.js';
import { MusicPlayer } from './music.js';
import { flushSpriteCaches } from './sprites.js';

class App {
  constructor() {
    this.renderer = new Renderer(document.getElementById('view'));
    this.music = new MusicPlayer();
    this.ui = new UI(this);
    this.music.onTrack = (name) => {
      this.ui?.syncNowPlaying();
      document.querySelectorAll('.music-now').forEach((el) => { el.textContent = `Now playing: ${name}`; });
    };
    this.speedIndex = 1;
    this.lastSpeed = 1;
    this.acc = 0;
    this.last = performance.now();
    this.modalOpen = false;
    this.pollKeys = attachInput(this);
    window.addEventListener('resize', () => this.renderer.resize());

    const params = new URLSearchParams(location.search);
    if (params.has('demo')) this.newGame('sandbox', true);
    else if (params.has('scenario')) this.newGame(params.get('scenario'));
    else this.showHome();
    if (params.has('speed')) this.setSpeed(+params.get('speed'));
    // Debug helpers: ?ff=600 fast-forwards N minutes, ?overlay=power picks an overlay, ?zoom=2 sets zoom.
    if (this.game && params.has('day')) this.game.tick = (+params.get('day') - 1) * 1440 + this.game.minuteOfDay;   // jump the calendar (debug)
    if (this.game && params.has('ff')) for (let i = 0; i < +params.get('ff'); i++) this.game.step();
    if (this.game && params.has('theme')) this.game.theme = params.get('theme');   // preview a backdrop (debug)
    if (params.has('overlay')) this.ui.setOverlay(params.get('overlay'));
    if (params.has('zoom')) this.renderer.cam.zoom = +params.get('zoom');
    if (this.game && params.has('tool')) this.ui.setTool(params.get('tool'));
    if (this.game && params.has('paused')) this.ui.showPauseMenu();
    if (params.has('camy')) this.renderer.cam.y = -(+params.get('camy') + 0.5) * 28;
    if (params.has('camx')) this.renderer.cam.x = +params.get('camx') * 8;
    if (params.get('screen') === 'load') this.ui.showLoad();
    if (!this.game && params.get('screen') === 'campaign') this.ui.showStart('campaign');
    if (!this.game && params.get('screen') === 'sandbox') this.ui.showStart('sandbox');
    if (this.game && params.get('screen') === 'save') this.ui.showSave();
    if (this.game && params.has('bigqueue')) {
      // Debug: pile 40 waiting people onto one shaft's ground floor with a range of wait times.
      const s = [...this.game.entities.values()].find((e) => e.cars);
      const q = (s.queues[0] ||= { up: [], down: [] });
      this.game.agents.filter((a) => !a.dead && a.kind === 'worker').slice(0, 40).forEach((a, i) => { a.state = 'waiting'; a.floor = 0; a.waitStart = this.game.tick - i * 6; q.up.push(a); });
      this.speedIndex = 0;
    }
    if (this.game && params.has('maintlate')) for (const e of this.game.entities.values()) if (e.leased && ['office', 'residential'].includes(ROOMS[e.type]?.kind)) e.lastMaint = this.game.tick - 15 * 1440;
    if (this.game && params.has('bomb')) import('./events.js').then((m) => m.startBombThreat(this.game));
    if (this.game && params.has('tierup')) this.ui.showTierUp(+params.get('tierup') || 2);   // preview the tier-up banner
    if (this.game && params.has('dirtymirror')) for (const e of this.game.entities.values()) if (e.type === 'restroom') e.uses = 30;
    if (this.game && params.has('sat')) setTimeout(() => this.ui.showSatisfaction(params.get('sat') || 'today'), 300);
    if (this.game && params.has('finance')) setTimeout(() => this.ui.showFinance(params.get('finance') || 'fin'), 300);
    if (this.game && params.has('cat')) { this.ui.openCat = params.get('cat'); this.ui.renderCategory(); if (params.has('tool')) this.ui.setTool(params.get('tool')); }
    if (this.game && params.has('shuttlelv')) for (const e of this.game.entities.values()) if (e.type === 'shuttle') e.upgrades = +params.get('shuttlelv');
    if (this.game && params.has('landhover')) this.renderer.landHover = params.get('landhover');
    if (this.game && params.has('buyland')) this.ui.confirmLand(params.get('buyland'));
    if (this.game && params.has('ctxmenu')) {
      const s = [...this.game.entities.values()].find((e) => e.cars);
      if (s) this.ui.showShaftMenu(s, innerWidth / 2 + 40, innerHeight / 2 - 60);
    }
    if (this.game && params.has('inspect')) {
      const want = params.get('inspect');
      this.ui.inspect([...this.game.entities.values()].find((e) => e.type === want) || null);
    }

    setInterval(() => this.ui.update(), 250);
    requestAnimationFrame(this.frame);
  }

  // Home screen: no game loaded, the demo tower living quietly behind the main menu.
  showHome() {
    this.game = null;
    this.ui.closeContextMenu();
    this.ui.inspect(null);
    this.ui.closeModal();
    const bg = buildDemo(new Game('sandbox', 7));
    while (bg.minuteOfDay !== 19 * 60) bg.step();
    this.backdrop = bg;
    this.renderer.setGame(bg);
    this.renderer.overlay = 'none';
    this.renderer.ghost = null;
    this.renderer.showHandles = false;
    this.renderer.homeScene = true;   // the main menu shows a detailed skyline instead of the tower
    this.renderer.cam.zoom = Math.max(this.renderer.cam.zoom, 1.3);
    document.body.classList.add('menu');
    document.getElementById('toasts').innerHTML = '';
    this.ui.showStart();
  }

  exitToMenu() {
    if (this.game) saveLocal(this.game);
    this.showHome();
  }

  newGame(id, demo = false, difficulty = null, name = null, theme = null) {
    const g = new Game(id);
    if (name) g.towerName = name;
    if (theme) g.theme = theme;
    if (difficulty && DIFFICULTY[difficulty]) {                 // Free Build Sandbox: Easy, Standard or Hard
      g.difficulty = difficulty;
      g.money = DIFFICULTY[difficulty].money;
      g.satBonus = DIFFICULTY[difficulty].sat;
      g.tier = 1;                                               // free build starts at Tier 1 of 5 and climbs
    }
    if (demo) buildDemo(g);
    this.attach(g);
    if (!demo) this.ui.showMayorWelcome();
    if (demo) g.notify('Welcome to the demo tower. Try the Mood, Power and Traffic overlays, and click an elevator to change its zoning.', 'info');
    else g.notify('Start by dragging a Lobby along the ground floor. Under it, build an Electric Substation (power) and a Water Pump Room (water): both are critical. Then add Stairs or an Elevator, and a Housekeeping room once tenants move in: every occupied unit needs cleaning nightly.', 'info');
  }

  attach(g) {
    this.game = g;
    this.backdrop = null;
    document.body.classList.remove('menu');
    g.listeners.add((n) => this.ui.toast(n));
    this.renderer.setGame(g);
    this.renderer.showHandles = true;
    this.renderer.homeScene = false;
    this.ui.inspect(null);
    this.ui.buildPalette();
    this.setSpeed(1);
    this.ui.update();
  }

  saveGame() {
    if (!this.game) return;
    this.ui.toast(saveLocal(this.game) ? { msg: 'Game saved.', tone: 'good' } : { msg: 'Saving failed (storage unavailable).', tone: 'bad' });
  }

  loadGame() {
    const g = loadLocal();
    if (!g) { this.ui.toast({ msg: 'No saved game found.', tone: 'warn' }); return false; }
    return this.loadFrom(g);
  }

  loadFrom(g) {
    this.attach(g);
    this.ui.toast({ msg: 'Game loaded.', tone: 'good' });
    return true;
  }

  setSpeed(i) {
    this.speedIndex = Math.max(0, Math.min(SPEEDS.length - 1, i));
    if (this.speedIndex > 0) this.lastSpeed = this.speedIndex;
    this.ui.syncSpeed();
  }

  togglePause() { this.setSpeed(this.speedIndex ? 0 : this.lastSpeed); }

  // One bad frame (e.g. the browser refusing a canvas when its graphics memory is full) must not stop the game:
  // free the picture caches and carry on; only a run of failures is reported.
  frame = (now) => {
    try { this.step(now); this.frameErrors = 0; }
    catch (err) {
      this.frameErrors = (this.frameErrors || 0) + 1;
      console.warn('Frame failed; freeing picture caches', err);
      flushSpriteCaches();
      if (this.frameErrors === 5) setTimeout(() => { throw err; });
    }
    requestAnimationFrame(this.frame);
  };

  step = (now) => {
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    this.pollKeys(dt);
    const tps = CLOCK_TPS * SPEEDS[this.speedIndex];
    if (this.game && !this.modalOpen && tps > 0) {
      this.acc += dt * tps;
      let n = 0;
      while (this.acc >= 1 && n < 120) {
        this.game.step();
        this.acc -= 1;
        n++;
        if (this.game.minuteOfDay === 0) saveLocal(this.game);
      }
      if (n >= 120) this.acc = 0;
    }
    if (!this.game && this.backdrop) {
      // The home-screen tower keeps living at a gentle pace.
      // The skyline backdrop is purely visual: no need to keep simulating the hidden tower.
      if (!this.renderer.homeScene) {
        this.bgAcc = (this.bgAcc || 0) + dt * CLOCK_TPS;
        while (this.bgAcc >= 1) { this.backdrop.step(); this.bgAcc -= 1; }
      }
      this.renderer.draw(Math.min(1, this.bgAcc));
      return;
    }
    this.renderer.draw(tps > 0 && !this.modalOpen ? Math.min(1, this.acc) : 1);
  };
}

window.skyreach = new App();
