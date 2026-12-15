// DOM user interface: top bar, build palette, inspector, side cards, toasts and modals.
const MONTH_NAMES_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
import { menuGroupOf, DAY_NAMES, MONTH_NAMES, MEETING_MIN_OCC, MARKETING, MARKETING_TARGETS, CHALLENGE, LOANS, loanQuote, loanAmounts, loanTerms, TAX, GRACE_DAYS, SKILLS, hasSkill, cleansPerDay, patrolsPerNight, dailyCapOf, solarOutput, BIFACIAL, landStep, CLOCK_TPS, FLIPPABLE, SKY_LOBBY_FLOORS, isSkyLobbyFloor, TIER2_CATEGORIES, TIER_GIFTS, DIFFICULTY, MAIL, MONTH_DAYS, ROOMS, CATEGORIES, TIERS, RENT_LEVELS, SPEEDS, POWER, MAX_CARS, SKY_LOBBY_EVERY, SERVICES, MAX_TIER, MAX_SPEED_LV, SPEED_UPGRADE_RATE, ROUTING, LAND, PARKING_FEES, UTILITY_UPGRADE, utilMult, utilLevel, shuttleLevel, shuttleCutAt, EXTEND_COST, HOUSEKEEPING, needsNightlyClean, SECURITY, needsPatrol, MAINTENANCE, needsMaintenance, RECEPTION, DECOR_RANGE, DECOR_BONUS, isShaft, stallsOf } from './config.js';
import { SCENARIOS } from './scenarios.js';
import { BALLROOM, ballroomBookingChance, MAYOR_GIFTS, mayorGiftDue, payMayorGift, challengeProgress, acceptChallenge, declineChallenge, takeLoan, payOffLoan, taxEstimate, tierProgress, solarExposed, decorNear, receptionStatus, mailStatus, mailAssignments, hotelBoost, satBreakdown, commerceBreakdown } from './economy.js';
import { randomTowerName } from './game.js';
import { THEMES, paintThemePreview } from './themes.js';

// The tower's own crest for the Finances tab: a gold skyscraper with lit windows.
const TOWER_LOGO = '<svg class="bank-logo" viewBox="0 0 64 56" width="58" height="51" aria-hidden="true"><defs><linearGradient id="tw-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1a6"/><stop offset="1" stop-color="#c9952a"/></linearGradient></defs>'
  + '<path d="M32 1 L33 9 L31 9 Z" fill="url(#tw-g)"/><rect x="24" y="9" width="16" height="43" rx="1" fill="url(#tw-g)"/><rect x="14" y="22" width="10" height="30" fill="#b9862a"/><rect x="40" y="18" width="10" height="34" fill="#b9862a"/>'
  + '<g fill="#1b2334">' + [13, 19, 25, 31, 37, 43].map((y) => `<rect x="27" y="${y}" width="3" height="3"/><rect x="34" y="${y}" width="3" height="3"/>`).join('')
  + [26, 32, 38, 44].map((y) => `<rect x="17" y="${y}" width="4" height="2.5"/>`).join('') + [22, 28, 34, 40, 46].map((y) => `<rect x="43" y="${y}" width="4" height="2.5"/>`).join('') + '</g>'
  + '<rect x="6" y="52" width="52" height="3" rx="1" fill="#c9952a"/></svg>';

// Developer commands for the Shift+X console: name → action (returns a short confirmation).
const DEV_COMMANDS = {
  MONEYCHEAT: (g) => { g.earn('cheat', 10000); return '+$10,000 added to funds'; },
};

// Sky City National Bank: a little classical bank front for the Loans tab.
const BANK_LOGO = '<svg class="bank-logo" viewBox="0 0 64 56" width="58" height="51" aria-hidden="true"><defs><linearGradient id="bk-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1a6"/><stop offset="1" stop-color="#c9952a"/></linearGradient></defs>'
  + '<path d="M32 3 L61 17 L3 17 Z" fill="url(#bk-g)"/><circle cx="32" cy="12" r="3" fill="#1b2334"/><path d="M30.6 12h2.8M32 10.4v3.2" stroke="#ffd36b" stroke-width="0.9"/>'
  + '<rect x="5" y="18" width="54" height="4" fill="url(#bk-g)"/>'
  + '<g fill="#e9eef6">' + [9, 19, 29, 39, 49].map((x) => `<rect x="${x}" y="23" width="6" height="21" rx="1"/>`).join('') + '</g>'
  + '<g fill="#b9c6d8">' + [9, 19, 29, 39, 49].map((x) => `<rect x="${x + 4}" y="23" width="2" height="21"/>`).join('') + '</g>'
  + '<rect x="5" y="44" width="54" height="4" fill="url(#bk-g)"/><rect x="2" y="48" width="60" height="4" rx="1" fill="#c9952a"/></svg>';

// Small line icons for the skill tiles.
const SKILL_ICONS = {
  washer: '<svg viewBox="0 0 32 32" width="34" height="34"><rect x="5" y="3" width="22" height="26" rx="3" fill="#dfe8f2"/><rect x="5" y="3" width="22" height="6" rx="3" fill="#b9c8d8"/><circle cx="10" cy="6" r="1.2" fill="#5fd3c0"/><circle cx="14" cy="6" r="1.2" fill="#ffd36b"/><circle cx="16" cy="18" r="7.5" fill="#5a6b80"/><circle cx="16" cy="18" r="5.5" fill="#8fd3f0"/><path d="M11 19c2-2 4 2 6 0s3-1 4 0" stroke="#fff" stroke-width="1.4" fill="none"/></svg>',
  camera: '<svg viewBox="0 0 32 32" width="34" height="34"><rect x="4" y="5" width="3" height="10" fill="#8a96a8"/><path d="M7 8l16-3 3 7-16 3z" fill="#dfe8f2"/><circle cx="24" cy="10" r="2.4" fill="#1d3557"/><circle cx="24" cy="10" r="1" fill="#7fb3ff"/><circle cx="11" cy="10" r="1" fill="#ff3b30"/><path d="M9 22h14M12 26h8" stroke="#7fb3ff" stroke-width="1.6" stroke-linecap="round"/><circle cx="16" cy="22" r="1.4" fill="#7fb3ff"/></svg>',
  car: '<svg viewBox="0 0 32 32" width="34" height="34"><path d="M5 19l3-7h16l3 7v5H5z" fill="#2fb57a"/><path d="M10 13h12l2 5H8z" fill="#cfeee0"/><circle cx="10" cy="24" r="3" fill="#2b2f3a"/><circle cx="22" cy="24" r="3" fill="#2b2f3a"/><circle cx="12" cy="9" r="2" fill="#ffd36b"/><circle cx="16" cy="8" r="2" fill="#e8893f"/><circle cx="20" cy="9" r="2" fill="#a874e6"/></svg>',
};

// Demand gauge bars: [demand key, full name, label].
const DEMAND_BARS = [['residential', 'Residential', 'Res'], ['office', 'Commercial', 'Com'], ['retail', 'Retail', 'Ret'], ['hotel', 'Hospitality', 'Hosp']];
import { canDemolish, demolish, demolishTile, demolishesByTile, demolishRefund, canExpandLot, expandLot, landCost } from './world.js';
import { newCar, invalidateRoutes, ejectShaft, waitingCount, canStop, speedOf } from './transit.js';
import { occupantsOf, staffCount, hireStaff, dismissStaff, checkinTicks, PREARRIVAL } from './agents.js';
import { EVENTS, repairCost, respondToThreat, BOMB } from './events.js';
import { previewSprite } from './sprites.js';
import { listSaves, saveSlot, loadSlot, deleteSlot, importSave, exportSave } from './save.js';

const $ = (s) => document.querySelector(s);
const money = (n) => (n < 0 ? '−$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const OVERLAYS = [['none', 'View'], ['satisfaction', 'Mood'], ['power', 'Power'], ['water', 'Water'], ['traffic', 'Traffic']];

// Build-menu category icons (inline SVG, drawn in the current text colour).
const svg = (body) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const CAT_ICONS = {
  Core: svg('<rect x="5" y="2.5" width="14" height="19" rx="1.5"/><path d="M12 2.5v19"/><path d="M8.5 9 10 7l1.5 2M12.5 15l1.5 2 1.5-2"/>'),
  Floor: svg('<path d="M3 15l9-5 9 5-9 5z"/><path d="M7.5 12.5l9 5M16.5 12.5l-9 5"/>'),
  Work: svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 12.5h18"/>'),
  Residences: svg('<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>'),
  Hotel: svg('<path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.8"/>'),
  Commerce: svg('<path d="M5.5 8h13l-1 12.5h-11z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/>'),
  Services: svg('<path d="M14.5 6.5a4 4 0 0 0-5.2 5.2L4 17l3 3 5.3-5.3a4 4 0 0 0 5.2-5.2l-2.6 2.6-2.4-.6-.6-2.4z"/>'),
  Utilities: svg('<path d="M13.5 2.5 5 13.5h6l-1 8 8.5-11h-6z"/>'),
  Landmark: svg('<path d="M12 2.5v4M9 21V10l3-3.5 3 3.5v11M6 21h12M10.5 13h3M10.5 16.5h3"/>'),
};

// Build-menu tile pictures: the room's own art fitted into the tile; elevators get a small shaft drawing.
function drawTilePreview(c, k) {
  const ctx = c.getContext('2d'), d = ROOMS[k], W = c.width, H = c.height;
  ctx.fillStyle = '#1a1e27'; ctx.fillRect(0, 0, W, H);
  if (isShaft({ type: k }) || d.kind === 'elevator') {
    const col = d.etype === 'express' ? '#c9a24a' : d.etype === 'service' ? '#8a7a66' : '#b8bec8';
    const sx = W / 2 - 16, sw = 32;
    ctx.fillStyle = '#262a33'; ctx.fillRect(sx, 4, sw, H - 8);
    ctx.fillStyle = '#4a505c'; ctx.fillRect(sx + 3, 4, 2, H - 8); ctx.fillRect(sx + sw - 5, 4, 2, H - 8);
    for (const fy of [8, 40]) { ctx.fillStyle = '#3f444d'; ctx.fillRect(sx + 6, fy, sw - 12, 26); ctx.fillStyle = '#15171c'; ctx.fillRect(W / 2 - 0.5, fy, 1, 26); }
    ctx.fillStyle = col; ctx.fillRect(sx + 5, 22, sw - 10, 22);                 // the car, between floors
    ctx.fillStyle = '#fff3d0'; ctx.fillRect(sx + 8, 25, sw - 16, 16);
    ctx.fillStyle = '#2b2f3a'; for (const px of [W / 2 - 4, W / 2 + 2]) { ctx.beginPath(); ctx.arc(px + 1, 30, 1.6, 0, 7); ctx.fill(); ctx.fillRect(px, 32, 2, 8); }
    ctx.fillStyle = d.etype === 'express' ? '#ffb347' : '#7fe08a'; ctx.beginPath(); ctx.moveTo(W / 2, 14); ctx.lineTo(W / 2 - 3, 18); ctx.lineTo(W / 2 + 3, 18); ctx.fill();
    return;
  }
  const w = d.drag === 'h' ? Math.max(d.step ? d.step * 2 : 6, d.w) : d.w, floors = d.floors || 1;
  const spr = previewSprite(k, w, floors);
  const sw = spr.width, sh = spr.height, sc = Math.max(W / sw, H / sh);   // cover: crop to fill the tile, no empty bands
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(spr, (W - sw * sc) / 2, (H - sh * sc) / 2, sw * sc, sh * sc);
}

export class UI {
  constructor(app) {
    this.app = app;
    this.tool = 'pointer';   // the default: just move the map and drag handles
    this.inspected = null;
    this.buildSpeed();
    this.buildOverlay();
    $('#btn-finance').onclick = () => this.showFinance();
    $('#btn-skills').onclick = () => this.showSkills();
    $('#btn-sat').onclick = () => this.showSatisfaction();
    $('#btn-log').onclick = () => this.showLog();
    $('#btn-menu').onclick = () => this.showPauseMenu();
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('#ctxmenu') && e.target.id !== 'view') this.closeContextMenu(); });
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' && this.app.game && !this.app.game.taxDue && !this.app.game.gameOver) this.closeModal(); });
    this.bindNowPlaying();
    this.bindDemand();
    this.bindTowerName();
  }

  // Floating music player (bottom right): song name, mute and next.
  // The tower's name in the top bar's centre box: click to rename (Enter or clicking away saves, Esc cancels).
  bindTowerName() {
    const nm = $('#s-name');
    if (!nm) return;
    const commit = () => { const g = this.game; if (!g) return; const v = nm.value.trim().slice(0, 28); if (v) g.towerName = v; nm.value = g.towerName; };
    nm.addEventListener('change', commit);
    nm.addEventListener('blur', commit);
    nm.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') nm.blur();
      if (e.key === 'Escape') { nm.value = this.game?.towerName || ''; nm.blur(); }
      e.stopPropagation();
    });
  }

  // Demand gauge, far left of the bottom bar: one 8-step bar per sector.
  bindDemand() {
    const el = $('#demand');
    if (!el) return;
    el.innerHTML = `<small>Demand</small><div class="dm-bars">${DEMAND_BARS.map(([k, name, short]) =>
      `<div class="dm-bar" data-k="${k}"><div class="dm-cells">${'<i></i>'.repeat(8)}</div><span>${short}</span></div>`).join('')}</div>`;
    this.demandLevels = {};
  }
  syncDemand() {
    const d = this.game?.demand, el = $('#demand');
    if (!d || !el) return;
    for (const [k, name] of DEMAND_BARS) {
      const v = d[k] ?? 0, lv = Math.max(0, Math.min(8, Math.round((v / 2) * 8)));
      const bar = el.querySelector(`.dm-bar[data-k="${k}"]`);
      const s = d.sat?.[k];
      bar.title = `${name} demand: ${lv}/8${s == null ? '' : ` · ${k === 'retail' ? 'tower' : k === 'hotel' ? 'guest' : 'tenant'} satisfaction ${Math.round(s)}%`}`
        + (d.boost ? '\nTier 1 boost: +1/8' : '')
        + (d.cut < 1 ? `\n${d.cut === 0.25 ? 'Cut by 3/4: tower satisfaction fell below 50% (lasts two days)' : 'Halved: tower satisfaction is below 60%'}` : '')
        + (k === 'retail' && d.venues ? `\nCafés, restaurants, bars & meeting rooms (${d.venues}): +${(d.venueBoost * 100).toFixed(1).replace(/\.0$/, '')}%` : '')
        + (k === 'hotel' && d.hotelBar ? '\nHotel Bar: +10%' : '')
        + (k === 'hotel' && d.hotelRestroom ? '\nRestrooms: +5%' : '')
        + ((k === 'hotel' || k === 'office') && d.marketing?.length ? d.marketing.filter((m) => MARKETING[m].target === k).map((m) => `\n${MARKETING[m].name}: +${Math.round(MARKETING[m].boost * 100)}%`).join('') : '')
        + (k === 'hotel' && d.den ? '\nGambling Den: +10%' : '')
        + (k === 'hotel' && d.hotelTier ? `\nTier bonus: +${Math.round(d.hotelTier * 100)}%` : '')
        + (k === 'hotel' && d.hotelDraws ? `\n${d.hotelDraws.map(([l, ok]) => `${ok ? '✓' : '✗'} ${l}`).join('\n')}` : '');
      if (this.demandLevels[k] === lv) continue;
      this.demandLevels[k] = lv;
      bar.querySelectorAll('i').forEach((c, i) => c.classList.toggle('on', 7 - i < lv));
    }
  }

  bindNowPlaying() {
    const box = $('#nowplaying'), m = this.app.music;
    if (!box) return;
    if (!m) { box.remove(); return; }
    box.querySelector('[data-np=mute]').addEventListener('click', (ev) => { ev.stopPropagation(); m.setEnabled(!m.enabled); this.syncNowPlaying(); });
    box.querySelector('[data-np=next]').addEventListener('click', (ev) => { ev.stopPropagation(); m.skip(); this.syncNowPlaying(); });
    this.syncNowPlaying();
  }

  syncNowPlaying() {
    const box = $('#nowplaying'), m = this.app.music;
    if (!box || !m) return;
    box.querySelector('.np-name').textContent = m.track.name;
    box.classList.toggle('muted', !m.enabled);
    box.classList.toggle('playing', m.enabled && !!m.ctx);
    const mute = box.querySelector('[data-np=mute]');
    const speaker = '<path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor"/>';
    mute.innerHTML = `<svg viewBox="0 0 16 16" width="15" height="15">${speaker}${m.enabled
      ? '<path d="M11 5.5a3.5 3.5 0 010 5M12.6 3.8a6 6 0 010 8.4" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round"/>'
      : '<path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'}</svg>`;
    mute.title = mute.ariaLabel = m.enabled ? 'Mute music' : 'Unmute music';
  }

  get game() { return this.app.game; }

  // ---------- top bar ----------
  buildSpeed() {
    const el = $('#speed');
    // Pause, then one play triangle per speed step (▶ 1×, ▶▶ 2×, ▶▶▶ 4×, ▶▶▶▶ 8×).
    const icon = (i) => {
      if (!i) return `<svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true"><rect x="2.5" y="2" width="3.2" height="10" rx="0.8" fill="currentColor"/><rect x="8.3" y="2" width="3.2" height="10" rx="0.8" fill="currentColor"/></svg>`;
      const w = 4 + i * 7;
      let p = '';
      for (let k = 0; k < i; k++) p += `<path d="M${2 + k * 7} 2.5 L${10 + k * 7} 7 L${2 + k * 7} 11.5Z" fill="currentColor"/>`;
      return `<svg viewBox="0 0 ${w} 14" width="${w}" height="14" aria-hidden="true">${p}</svg>`;
    };
    el.innerHTML = SPEEDS.map((s, i) => `<button data-i="${i}" title="${s ? s + '× speed' : 'Paused'} (${i === 0 ? 'Space' : i})" aria-label="${s ? s + '× speed' : 'Pause'}">${icon(i)}</button>`).join('');
    el.onclick = (e) => { const b = e.target.closest('button'); if (b) this.app.setSpeed(+b.dataset.i); };
  }

  buildOverlay() {
    const el = $('#overlay');
    el.innerHTML = OVERLAYS.map(([k, n]) => `<button data-k="${k}" title="Overlay: ${n} (O)">${n}</button>`).join('');
    el.onclick = (e) => { const b = e.target.closest('button'); if (b) this.setOverlay(b.dataset.k); };
    this.setOverlay('none');
  }

  setOverlay(k) {
    this.app.renderer.overlay = k;
    for (const b of document.querySelectorAll('#overlay button')) b.classList.toggle('on', b.dataset.k === k);
  }

  cycleOverlay() {
    const i = OVERLAYS.findIndex(([k]) => k === this.app.renderer.overlay);
    this.setOverlay(OVERLAYS[(i + 1) % OVERLAYS.length][0]);
  }

  syncSpeed() {
    for (const b of document.querySelectorAll('#speed button')) b.classList.toggle('on', +b.dataset.i === this.app.speedIndex);
  }

  // ---------- palette ----------
  buildPalette() {
    const g = this.game;
    this.styleOf = this.styleOf || {};
    let html = `<div class="tools-top">
      <button class="tool icon-tool" data-t="pointer" title="Pointer: move the map and drag handles (V or Esc)" aria-label="Pointer"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 2.5v16.2l4.3-4.1 2.8 6.4 3-1.3-2.8-6.3h6z" fill="currentColor" stroke="currentColor" stroke-width="0.6" stroke-linejoin="round"/></svg></button>
      <button class="tool icon-tool" data-t="inspect" title="Inspect (I)" aria-label="Inspect"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="10" cy="10" r="3.2" fill="currentColor" opacity="0.15"/><path d="M14.6 14.6 20.5 20.5" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>
      <button class="tool icon-tool" data-t="demolish" title="Demolish (X)" aria-label="Demolish"><svg viewBox="0 0 30 22" width="26" height="20" aria-hidden="true"><path d="M2 7h3.2l1.6 2v8.5H2.6A1.6 1.6 0 0 1 1 15.9V8a1 1 0 0 1 1-1Z" fill="currentColor"/><path d="M6.8 12.5H9" stroke="currentColor" stroke-width="1.6"/><rect x="9" y="9" width="13" height="6" rx="1" fill="currentColor"/><path d="M15 9V3.8a.8.8 0 0 1 .8-.8h5.4a.8.8 0 0 1 .8.8V9" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="16.4" y="4.4" width="4.2" height="3.2" fill="currentColor" opacity="0.35"/><path d="M11 9V5.5" stroke="currentColor" stroke-width="1.4"/><rect x="8" y="15.5" width="17.5" height="5.5" rx="2.75" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="10.8" cy="18.25" r="1.2" fill="currentColor"/><circle cx="16.75" cy="18.25" r="1.2" fill="currentColor"/><circle cx="22.7" cy="18.25" r="1.2" fill="currentColor"/></svg></button></div>`;
    // Category tiles; the chosen category's rooms open in a band above the bottom bar.
    const cats = CATEGORIES.filter((cat) => g.tier >= 2 || !TIER2_CATEGORIES.has(cat));   // Residences and Landmark open at Tier 2
    if (this.openCat && !cats.includes(this.openCat)) this.openCat = null;
    html += `<div class="cats">` + cats.map((cat) => `<button class="cat-tile" data-cat="${cat}" title="${cat}" aria-label="${cat}">${CAT_ICONS[cat] || ''}<span>${cat}</span></button>`).join('') + `</div>`;
    const el = $('#palette');
    el.innerHTML = html;
    let panel = $('#buildpanel');
    if (!panel) { panel = document.createElement('aside'); panel.id = 'buildpanel'; panel.setAttribute('aria-label', 'Build options'); $('#bottombar').after(panel); }
    this.renderCategory();
    const pick = (e) => {
      const tile = e.target.closest('[data-cat]');
      if (tile) { this.openCat = this.openCat === tile.dataset.cat ? null : tile.dataset.cat; this.renderCategory(); return; }
      const s = e.target.closest('[data-style]');
      if (s) {
        const t = s.dataset.style;
        if (ROOMS[t].tier > this.game.tier) { this.toast({ msg: `${ROOMS[t].name} unlocks at Tier ${ROOMS[t].tier}.`, tone: 'warn' }); return; }
        if (ROOMS[t].unlock && !this.game.unlocks?.[ROOMS[t].unlock]) { this.toast({ msg: `${ROOMS[t].name} is locked for now.`, tone: 'warn' }); return; }
        this.styleOf[menuGroupOf(ROOMS[t])] = t;
        this.setTool(t);
        return;
      }
      const b = e.target.closest('.tool');
      if (!b) return;
      let t = b.dataset.t;
      if (ROOMS[t] && ROOMS[t].tier > this.game.tier) { this.toast({ msg: `${ROOMS[t].name} unlocks at Tier ${ROOMS[t].tier}.`, tone: 'warn' }); return; }
      if (menuGroupOf(ROOMS[t])) t = this.styleOf[menuGroupOf(ROOMS[t])] || t;
      if (!ROOMS[t]) { this.openCat = null; this.renderCategory(); }   // pointer, inspect and demolish close the panel
      this.setTool(t);
    };
    el.onclick = pick; panel.onclick = pick;
    this.paletteTier = g.tier;
    this.setTool(this.tool);
  }

  // The open category's rooms, its style picker and the description, in the panel beside the tiles.
  renderCategory() {
    const panel = $('#buildpanel'), g = this.game;
    if (!panel || !g) return;
    for (const t of document.querySelectorAll('#palette .cat-tile')) t.classList.toggle('open', t.dataset.cat === this.openCat);
    document.body.classList.toggle('build-open', !!this.openCat);
    if (!this.openCat) { panel.classList.add('hidden'); panel.innerHTML = ''; this._stylesGroup = null; return; }
    // Tiles in a row along the band above the bottom bar: a picture of the room with its name and price below.
    let html = `<div class="room-tiles">`;
    // Ordered by tier (Tier 1 on the left), keeping the catalogue order within a tier.
    for (const [k, d] of Object.entries(ROOMS).sort(([, a], [, b]) => a.tier - b.tier)) {
      if (d.cat !== this.openCat || d.variantOf || d.hidden) continue;
      const gated = d.unlock && !g.unlocks?.[d.unlock];
      const locked = d.tier > g.tier || gated;
      const styles = d.group ? Object.values(ROOMS).filter((r) => menuGroupOf(r) === d.group).length : 0;
      const cost = gated ? 'Locked' : locked ? `Tier ${d.tier}` : styles ? `${styles} styles` : k === 'ramp' && [...g.entities.values()].some((e) => e.type === 'ramp') ? money(d.cost / 2) : d.drag === 'h' ? `${money(d.cost)}/${d.step ? 'stall' : 'u'}` : money(d.cost);
      html += `<button class="tool room-tile ${locked ? 'locked' : ''}" data-t="${k}" title="${esc(d.groupName ? d.groupName : d.desc)}">
        <canvas width="200" height="120" data-tile="${k}"></canvas><span class="nm">${d.groupName || d.name}</span><span class="cost">${cost}</span></button>`;
    }
    html += `</div>`;
    html += `<div class="bp-side"><h4>${this.openCat}</h4><div id="styles" class="styles hidden"></div><div class="desc" id="tool-desc"></div></div>`;
    panel.innerHTML = html;
    for (const c of panel.querySelectorAll('canvas[data-tile]')) drawTilePreview(c, c.dataset.tile);
    panel.classList.remove('hidden');
    this._stylesGroup = null;
    this.setTool(this.tool);
  }

  // Style picker for grouped rooms (cafés, shops, restaurants): six variants with live previews.
  renderStyles(t) {
    const box = $('#styles');
    if (!box) return;
    const d = ROOMS[t];
    if (!menuGroupOf(d)) { box.classList.add('hidden'); box.innerHTML = ''; this._stylesGroup = null; return; }
    box.classList.remove('hidden');
    const builtKey = [...new Set([...this.game.entities.values()].map((e) => e.type))].filter((k) => Object.values(ROOMS).some((r) => r.requires === k)).join() + '|' + Object.keys(this.game.unlocks || {}).join();
    if (this._stylesGroup !== menuGroupOf(d) || this._stylesTier !== this.game.tier || this._stylesBuilt !== builtKey) {
      const members = Object.entries(ROOMS).filter(([, r]) => menuGroupOf(r) === menuGroupOf(d)).sort(([, a], [, b]) => a.tier - b.tier);
      box.innerHTML = `<div class="styles-h">Choose a style</div>` + members.map(([k, r]) => {
        const needs = r.requires && ![...this.game.entities.values()].some((e) => e.type === r.requires && !e.damaged);
        const gated = r.unlock && !this.game.unlocks?.[r.unlock];
        const locked = r.tier > this.game.tier || needs || gated;
        return `<button class="style ${locked ? 'locked' : ''}" data-style="${k}" title="${esc(r.desc)}">
          <canvas width="${r.w * 8 * 2}" height="56" data-prev="${k}"></canvas>
          <span class="nm">${esc(r.name)}</span><span class="cost">${gated ? 'Locked' : r.tier > this.game.tier ? 'Tier ' + r.tier : needs ? 'Needs ' + ROOMS[r.requires].name : money(r.cost)} · w${r.w}</span></button>`;
      }).join('');
      for (const c of box.querySelectorAll('canvas[data-prev]')) {
        const k = c.dataset.prev;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(previewSprite(k, ROOMS[k].w), 0, 0, c.width, c.height);
      }
      this._stylesGroup = menuGroupOf(d);
      this._stylesTier = this.game.tier;
      this._stylesBuilt = builtKey;
    }
    for (const b of box.querySelectorAll('[data-style]')) b.classList.toggle('on', b.dataset.style === t);
  }

  setTool(t) {
    this.tool = t;
    const leader = ROOMS[t]?.variantOf || t;
    for (const b of document.querySelectorAll('#palette .tool, #buildpanel .tool')) b.classList.toggle('on', b.dataset.t === leader);
    for (const c of document.querySelectorAll('#palette .cat-tile')) c.classList.toggle('on', !!ROOMS[t] && ROOMS[leader]?.cat === c.dataset.cat);
    this.renderStyles(t);
    const d = ROOMS[t];
    const desc = $('#tool-desc');
    if (desc) desc.textContent = d ? `${menuGroupOf(d) ? d.name + ': ' : ''}${d.desc} Width ${d.w}${d.drag === 'h' ? ' per unit' : ''}.${menuGroupOf(d) ? ` Spend ~$${d.spend}, ${d.open[0]}:00–${d.open[1]}:00.` : ''}` :
      t === 'demolish' ? 'Click something to tear it down. No refunds.' : t === 'pointer' ? 'Drag to move the map. Drag the ▲/▼ arrows on an elevator to extend or shorten it.' : 'Click anything to inspect it. Drag to pan.';
    this.app.renderer.showGrid = !!d;
    const view = this.app.renderer.canvas;
    view.classList.toggle('tool-inspect', t === 'inspect');
    view.classList.toggle('tool-demolish', t === 'demolish');
    document.body.classList.toggle('pointer-mode', t === 'pointer');   // the pointer hides the side panels for more room
    this.app.renderer.ghost = null;
    const hints = {
      lobby: 'Drag horizontally to lay a lobby',
      lobby2: 'Drag horizontally to lay a double-height lobby (2 floors)',
      parking: 'Basement: drag horizontally to add stalls (3 units each) · must touch a Parking Ramp',
      shuttle: 'B1 only: place it right beside the Parking Ramp on floor −1',
      ramp: 'First ramp on floor −1; deeper ramps snap under a ramp above, or go anywhere on a level a ramp already reaches',
      elevator: 'Drag vertically to set the shaft span (max 30 floors)',
      express: 'Drag vertically: express cars stop only at lobby floors and basements',
      service: 'Drag vertically: staff-only shaft, max 30 floors',
      pointer: 'Drag to pan · drag elevator ▲▼ to extend · scroll to pan · pinch/ctrl+scroll to zoom',
      inspect: 'Click something to inspect it · drag to pan',
      demolish: 'Click to demolish · Esc to cancel',
    };
    if (d?.cat === 'Floor') hints[t] = d.decor ? `Drag horizontally to lay ${d.name} · lifts rooms within ${DECOR_RANGE} units either side` : 'Drag horizontally to fill floor space';
    $('#hint').textContent = hints[t] || (d ? 'Click to build · drag sideways to build a row · right-click/Esc to cancel' : '');
  }

  // ---------- periodic refresh ----------
  update() {
    const g = this.game;
    if (!g) return;
    if (g.bombThreat && !g.bombThreat.prompted) { g.bombThreat.prompted = true; this.showBombThreat(); }
    if (this.paletteTier !== g.tier) this.buildPalette();
    $('#s-money').textContent = money(g.money);
    $('#s-money').style.color = g.money < 0 ? 'var(--bad)' : '';
    // A tax bill or a game over always takes the screen until it is dealt with.
    if (!this.app.modalOpen) { if (g.gameOver) this.showGameOver(); else if (g.taxDue) this.showTaxes(); else if (g.cynthiaMsg) this.showCynthia(g.cynthiaMsg); else if (mayorGiftDue(g)) this.showMayorGift(mayorGiftDue(g)); }
    const t = g.stats.today;
    const net = t.income - t.expense;
    $('#s-delta').textContent = `today ${net >= 0 ? '+' : ''}${money(net)}`;
    $('#s-clock').textContent = g.clock();
    $('#s-clock').parentElement.title = `Day ${g.day + 1}, year ${g.year}`;
    $('#s-pop').textContent = g.population().toLocaleString('en-US');
    const nm = $('#s-name');
    if (nm && document.activeElement !== nm && nm.value !== g.towerName) nm.value = g.towerName || '';
    $('#s-tier').textContent = `${'★'.repeat(Math.min(5, g.tier))}${'☆'.repeat(Math.max(0, 5 - g.tier))}${g.tier >= MAX_TIER ? ' ✦' : ''}`;
    $('#s-tier').title = `Tier ${g.tier}: ${TIERS[g.tier].name}`;
    const sp = $('#s-points'); if (sp) sp.textContent = (g.points || 0).toLocaleString('en-US');
    $('#s-sat').textContent = Math.round(g.avgSat) + '%';
    this.syncDemand();
    const p = g.power;
    const supply = p.gridCapNow + p.solar + (p.batteryCap ? POWER.batteryRate : 0);
    const frac = supply ? Math.min(1, p.demand / supply) : 0;
    const bar = $('#s-power-bar');
    bar.style.width = frac * 100 + '%';
    bar.style.background = p.shortage > 0 ? 'var(--bad)' : frac > 0.85 ? 'var(--warn)' : 'var(--good)';
    $('#s-power').textContent = `${Math.round(p.demand)} / ${Math.round(p.gridCapNow + p.solar)} kW`;
    // Water: rooms needing water against total pump capacity; red when any room is dry.
    const w = g.water || { users: 0, cap: 0, dry: 0, pumps: 0 };
    const wfrac = w.cap ? Math.min(1, w.users / w.cap) : w.users ? 1 : 0;
    const wbar = $('#s-water-bar');
    if (wbar) {
    wbar.style.width = wfrac * 100 + '%';
    wbar.style.background = w.dry > 0 ? 'var(--bad)' : wfrac > 0.85 ? 'var(--warn)' : '#4fa8e8';
    $('#s-water').textContent = w.pumps ? `${w.users} / ${w.cap} rooms${w.dry ? ` · ${w.dry} dry` : ''}` : w.users ? `No pump · ${w.users} dry` : 'No pump';
    }
    // Data: business units needing data against Telecom Room capacity; red when any unit is cut off.
    const dn = g.data || { users: 0, cap: 0, cut: 0, rooms: 0 };
    const dbar = $('#s-data-bar');
    if (dbar) {
      const dfrac = dn.cap ? Math.min(1, dn.users / dn.cap) : dn.users ? 1 : 0;
      dbar.style.width = dfrac * 100 + '%';
      dbar.style.background = dn.cut > 0 ? 'var(--bad)' : dfrac > 0.85 ? 'var(--warn)' : '#8c7ae6';
      $('#s-data').textContent = dn.rooms ? `${dn.users} / ${dn.cap} units${dn.cut ? ` · ${dn.cut} cut` : ''}` : dn.users ? `No telecom · ${dn.users} cut` : 'No telecom';
    }
    this.updateProgress();
    this.updatePower();
    this.updateServices();
    this.updateEvent();
    this.refreshInspector();
  }

  updateEvent() {
    const ev = this.game.activeEvent;
    const el = $('#event');
    if (!ev) { el.classList.add('hidden'); return; }
    const d = EVENTS[ev.kind];
    el.classList.remove('hidden');
    el.innerHTML = `<h5 style="margin-top:0">Today</h5><h3>${d.name}</h3><div class="sub" style="margin:0">${d.desc}</div>`;
  }

  updateProgress() {
    const g = this.game;
    const sc = g.scenario;
    let html = `<h5 style="margin-top:0">${esc(sc.tag)}</h5><h3>${esc(sc.name)}</h3>`;
    if (sc.goals.length) {
      html += `<h5>Objectives${g.goalsDone ? ' · complete' : ''}</h5>`;
      for (const goal of sc.goals) {
        const ok = goal.done(g);
        html += `<div class="goal ${ok ? 'ok' : ''}"><span class="ck">${ok ? '✔' : '○'}</span><span>${esc(goal.label)}</span><small>${esc(goal.progress(g))}</small></div>`;
      }
    }
    const tp = tierProgress(g);
    if (tp) {
      html += `<h5>Next: Tier ${tp.tier} · ${tp.name}</h5>`;
      for (const it of tp.items) html += `<div class="goal ${it.ok ? 'ok' : ''}"><span class="ck">${it.ok ? '✔' : '○'}</span><span>${esc(it.label)}</span><small>${esc(it.now)}</small></div>`;
      html += `<div class="sub" style="margin:4px 0 0">Checked every midnight.${TIER_GIFTS[tp.tier] ? ` Reward: ${money(TIER_GIFTS[tp.tier])} cash gift.` : ''}${TIERS[tp.tier].maxFloor > TIERS[g.tier].maxFloor ? ` Unlocks height up to floor ${TIERS[tp.tier].maxFloor}.` : ''}</div>`;
    } else html += `<h5>Tier 5 · ${TIERS[5].name}</h5><div class="sub">Top tier reached. Height limit: floor ${TIERS[5].maxFloor}.</div>`;
    const ch = challengeProgress(g);
    if (ch) html += `<h5>Development Board challenge</h5><div class="goal ${ch.built >= ch.target ? 'ok' : ''}"><span class="ck">${ch.built >= ch.target ? '✔' : '○'}</span><span>Build ${ch.target} new ${ch.opt.what}</span><small>${ch.built}/${ch.target}</small></div><div class="sub" style="margin:4px 0 0">${ch.daysLeft} day${ch.daysLeft === 1 ? '' : 's'} left.</div>`;
    if (html !== this._progHtml) { $('#progress').innerHTML = html; this._progHtml = html; }
  }

  updatePower() {
    const g = this.game;
    const p = g.power;
    const el = $('#powercard');
    if (!el.dataset.built) {
      el.innerHTML = `<h5 style="margin-top:0">Utilities</h5>
        <div class="kv"><span>Substations</span><b data-p="subst"></b></div>
        <div class="kv"><span>Water supply</span><b data-p="water"></b></div>
        <div class="kv"><span>Data network</span><b data-p="data"></b></div>
        <div class="kv"><span>Demand</span><b data-p="demand"></b></div>
        <div class="kv"><span>Solar</span><b data-p="solar"></b></div>
        <div class="kv"><span>Battery</span><b data-p="battery"></b></div>
        <div class="kv"><span>Grid draw / capacity</span><b data-p="grid"></b></div>
        <div class="kv"><span>Price now</span><b data-p="price"></b></div>
        <div class="kv"><span>Grid share yesterday</span><b data-p="share"></b></div>
        <div class="chip bad hidden" data-p="short" style="margin-top:6px;display:inline-block"></div>
        <div class="sub" style="margin-top:6px">Grid capacity comes from your Electric Substations: build more, or upgrade them, for more power.</div>`;
      el.dataset.built = '1';
    }
    const set = (k, v) => { el.querySelector(`[data-p=${k}]`).textContent = v; };
    set('demand', `${p.demand.toFixed(0)} kW`);
    set('solar', `${p.solar.toFixed(0)} kW`);
    set('battery', p.batteryCap ? `${Math.round((p.stored / p.batteryCap) * 100)}% ${p.battery > 0.5 ? '▼' : p.battery < -0.5 ? '▲' : ''}` : 'none');
    set('grid', `${p.grid.toFixed(0)} / ${p.gridCapNow.toFixed(0)} kW`);
    set('price', `$${p.price.toFixed(2)}/kWh${p.price > POWER.priceOffPeak * (g.scenario.priceMult || 1) ? ' · peak' : ''}`);
    const share = g.gridShareYesterday();
    set('share', isFinite(share) ? Math.round(share * 100) + '%' : '—');
    const w = g.water || { pumps: 0, users: 0, served: 0, dry: 0 };
    const subst = el.querySelector('[data-p=subst]'), water = el.querySelector('[data-p=water]');
    subst.textContent = p.substations ? `${p.substations} · ${p.substationCap} kW` : 'NONE: tower offline';
    subst.style.color = !p.substations ? 'var(--bad)' : p.overload > 0 ? 'var(--warn)' : '';
    water.textContent = w.users ? `${w.served} / ${w.users} rooms · ${w.pumps} pump${w.pumps === 1 ? '' : 's'}` : w.pumps ? `${w.pumps} pump${w.pumps === 1 ? '' : 's'} · no users yet` : 'no pump room';
    water.style.color = w.dry > 0 ? 'var(--bad)' : '';
    const dn = g.data || { rooms: 0, users: 0, served: 0, cut: 0 }, data = el.querySelector('[data-p=data]');
    data.textContent = dn.users ? `${dn.served} / ${dn.users} units · ${dn.rooms} telecom` : dn.rooms ? `${dn.rooms} telecom · no users yet` : 'no telecom room';
    data.style.color = dn.cut > 0 ? 'var(--bad)' : '';
    const sh = el.querySelector('[data-p=short]');
    const msg = !p.substations && p.demand > 0 ? 'No substation: nothing in the tower can run'
      : p.overload > 0 ? `Substations overloaded: ${p.overload.toFixed(0)} kW unserved`
      : p.shortage > 0 ? `Brownout: ${p.shortage.toFixed(0)} kW short`
      : w.dry > 0 ? `${w.dry} room(s) without water`
      : dn.cut > 0 ? `${dn.cut} business unit(s) without data` : '';
    sh.classList.toggle('hidden', !msg);
    sh.textContent = msg;
  }

  // ---------- inspector ----------
  inspect(ent) {
    this.inspected = ent;
    this.app.renderer.selected = ent;
    // With the pointer tool the side panels are hidden, except while something is being inspected.
    document.body.classList.toggle('pointer-mode', this.tool === 'pointer' && !ent);
    const el = $('#inspector');
    if (!ent) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.classList.remove('hidden');
    isShaft(ent) ? this.buildShaftInspector(ent, el) : this.buildRoomInspector(ent, el);
    this.refreshInspector();
  }

  buildRoomInspector(e, el) {
    const def = ROOMS[e.type];
    const k = def.kind;
    const leasable = k === 'office' || k === 'residential' || k === 'datacenter' || k === 'hotel';
    let html = `<h3>${def.name}</h3><div class="sub">Floor ${e.floor} · ${e.w} units wide</div><div class="chips" data-i="chips"></div>`;
    html += `<div class="row hidden" data-i="repairrow"><button class="btn primary" data-i="repair"></button></div>`;
    if (k === 'office' || k === 'residential' || k === 'hotel') {
      html += `<h5>Satisfaction</h5><div class="bar"><i data-i="satbar"></i></div>
        <div class="kv"><span>Satisfaction</span><b data-i="sat"></b></div>
        <div class="kv"><span>Occupants</span><b data-i="occ"></b></div>
        <div class="kv"><span>Avg stress</span><b data-i="stress"></b></div>
        <h5>Top complaints</h5><div data-i="reasons" class="sub" style="margin:0"></div>`;
    }
    if (def.sale) html += `<div class="kv"><span>Sale price</span><b data-i="sale"></b></div>`;
    else if (leasable) html += `<div class="kv"><span>${k === 'hotel' ? 'Nightly rate' : 'Rent'}</span><b data-i="rent"></b></div>`;
    if (leasable && k !== 'hotel') html += `<h5>Pricing</h5><div class="seg" data-i="rentseg">${RENT_LEVELS.map((r, i) => `<button data-r="${i}">${r.name}</button>`).join('')}</div>`;
    if (k === 'hotel') html += `<div class="sub" style="margin-top:6px">Nightly rates for every ${esc(def.name)} are set at the Hotel Reception.</div>`;
    if (k === 'ballroom') {
      const day = Math.floor(this.game.tick / 1440), booked = e.bookedDay === day;
      html += `<div class="kv"><span>Tonight</span><b style="color:${booked ? 'var(--good)' : 'var(--muted)'}">${booked ? 'Booked: event 17:00–23:00' : 'No booking'}</b></div>
        <div class="kv"><span>Booking fee</span><b>${money(BALLROOM.weekdayFee)} weekdays · ${money(BALLROOM.weekendFee)} weekends</b></div>
        <div class="kv"><span>Chance of a booking</span><b>${Math.round(ballroomBookingChance(this.game, false) * 100)}% a weekday · ${Math.round(ballroomBookingChance(this.game, true) * 100)}% a weekend day</b></div>
        <div class="sub" style="margin-top:4px">Bookings follow hospitality demand. Checked each morning at 8:00.</div>`;
    }
    if (k === 'reception') {
      // Nightly rates by room type: Low draws more guests (and happier ones), High earns more per night but fills slower.
      const types = Object.entries(ROOMS).filter(([, d]) => d.kind === 'hotel');
      html += `<h5>Nightly rates</h5><div class="rates">${types.map(([t, d]) => {
        const n = [...this.game.entities.values()].filter((x) => x.type === t).length, lv = this.game.hotelRates?.[t] ?? 1, locked = d.tier > this.game.tier;
        return `<div class="rate-row ${locked ? 'locked' : ''}"><div><b>${esc(d.name)}</b><small>${locked ? `Tier ${d.tier}` : `${n} room${n === 1 ? '' : 's'} · ${money(d.rent * RENT_LEVELS[lv].mult)}/night`}</small></div>
          <div class="seg" data-rate="${t}">${['Low', 'Medium', 'High'].map((nm, i) => `<button data-r="${i}" class="${i === lv ? 'on' : ''}" ${locked ? 'disabled' : ''}>${nm}</button>`).join('')}</div></div>`;
      }).join('')}</div><div class="sub" style="margin-top:4px">Low rates fill rooms faster and please guests; high rates earn more per night but fill slower.</div>`;
    }
    if (def.sale) html += `<div class="sub" style="margin-top:6px">Sold once. If the owners move out unhappy, you must buy the condo back.</div>`;
    if (k === 'hotel') html += `<div class="sub" style="margin-top:6px">Guests check in 17:00–23:00 and pay at checkout. Housekeeping cleans hotel rooms 10:00–18:00. Rooms left dirty get pests, which spread.</div>`;
    if (k === 'commercial') {
      html += `<div class="kv"><span>Hours</span><b>${def.open[0]}:00–${def.open[1]}:00</b></div>
        <div class="kv"><span>Customers now</span><b data-i="cust"></b></div>
        ${dailyCapOf(e) < Infinity ? '<div class="kv"><span>Served today</span><b data-i="served"></b></div>' : ''}
        <div class="kv"><span>Revenue today</span><b data-i="rev"></b></div>
        <div class="kv"><span>Upkeep</span><b>${money(def.upkeep)}/day</b></div>`;
      if (def.noisy) html += `<div class="sub" style="margin-top:6px">Loud: homes and hotel rooms one floor above or below will complain.</div>`;
    }
    if (k === 'datacenter') html += `<div class="kv"><span>Power draw</span><b>${def.power} kW constant</b></div>`;
    if (k === 'solar') html += `<div class="kv"><span>Output now</span><b data-i="solar"></b></div>
      <div class="kv"><span>Peak output</span><b>${Math.round(solarOutput(e, 1))} kW${e.bifacial ? ' (bi-facial)' : ''}</b></div>
      <div class="row"><button class="btn" data-i="bifacial" ${e.bifacial ? 'disabled' : ''}>${e.bifacial ? '✓ Bi-facial panels installed' : `☀️ Bi-facial panels: +${BIFACIAL.boost * 100}% power · ${money(def.cost)}`}</button></div>
      <div class="sub" style="margin-top:4px">Glass-backed cells that also catch light reflected off the roof.</div>`;
    if (k === 'battery') html += `<div class="kv"><span>Bank charge</span><b data-i="batt"></b></div>`;
    if (def.staff) html += `<div class="kv"><span>${k === 'reception' ? 'Desk' : 'Staff'}</span><b data-i="staff">${def.staff}</b></div><div class="kv"><span>${k === 'reception' ? 'Hotel rooms occupied' : 'Open jobs'}</span><b data-i="jobs"></b></div>`;
    if (def.maxStaff) html += `<div class="kv"><span>Capacity</span><b data-i="hkcap"></b></div>
      <div class="kv"><span>Wages</span><b data-i="wages"></b></div>
      <div class="row"><button class="btn" data-i="hire">${k === 'reception' ? `+ Upgrade desk (add receptionist) · ${money(def.hireCost)}` : `+ Hire ${k === 'security' ? 'officer' : k === 'maintenance' ? 'mechanic' : 'housekeeper'} · ${money(def.hireCost)}`}</button><button class="btn" data-i="fire">${k === 'reception' ? '− Downgrade' : '− Let one go'}</button></div>
      <div class="sub" style="margin-top:6px">${k === 'reception'
        ? `Hotel rooms, twin rooms and suites only take guests while a reception is open. Each receptionist checks in up to ${RECEPTION.perNight} rooms a night; upgrade the desk up to level ${def.maxStaff} (${def.maxStaff} receptionists).</div>
      <div class="kv"><span>Check-in time per guest</span><b>${(checkinTicks(this.game) / CLOCK_TPS).toFixed(1)} s</b></div>
      <div class="row"><button class="btn" data-i="prearrival" ${this.game.prearrival ? 'disabled' : ''}>${this.game.prearrival ? '✓ Online Prearrival installed (all receptions)' : `📱 Online Prearrival: check-in 0.5 s faster for all guests · ${money(PREARRIVAL.cost)}`}</button></div>
      <div class="sub" style="margin-top:6px">Guests fill in their details online before they arrive, so every desk in the tower checks them in faster.`
        : k === 'maintenance'
        ? `Every rented unit (offices, homes, data centers, hotel rooms) needs a maintenance visit once every ${MAINTENANCE.everyDays} days. Mechanics work ${MAINTENANCE.start}:00–${MAINTENANCE.end}:00, one per unit, and each services up to ${MAINTENANCE.perDay} units a day. Units overdue by more than ${MAINTENANCE.graceDays} days lose 10 satisfaction.`
        : k === 'security'
        ? `All officers work at once, one per space. Every leased office, home, data center and occupied hotel room needs a patrol each night (22:00–06:00); each officer covers up to ${patrolsPerNight(this.game)}. Spaces missed overnight lose ${SECURITY.penalty} satisfaction until an officer visits them. Fires always come first.`
        : `All housekeepers work at the same time, one per room, and each cleans up to ${cleansPerDay(this.game)} rooms a day. Nights (22:00–08:00): every occupied office, shop, café, restaurant, home and restroom. Days (10:00–18:00): hotel rooms after checkout. Rooms missed overnight lose satisfaction (${HOUSEKEEPING.missedSat} per missed night, up to ${HOUSEKEEPING.missedSatMax}) or trade, restrooms close, and after a day they get pests.`}</div>`;
    if (k === 'parking') html += `<div class="kv"><span>Parking spaces</span><b>${stallsOf(e)}</b></div><div class="kv"><span>Cars parked now</span><b data-i="parked"></b></div>`;
    if (e.type === 'lobby2') html += `<div class="sub" style="margin-top:6px">Grand double-height lobby: people waiting for elevators on floor ${e.floor} build stress 40% slower.</div>`;
    if (k === 'clinic' || k === 'recycling' || k === 'parking') html += `<div class="sub" style="margin-top:6px">See the Services card for building-wide coverage.</div>`;
    if (k === 'floor') html += `<div class="kv"><span>Width</span><b>${e.w} units</b></div>` + (def.decor
      ? `<div class="sub" style="margin-top:6px">Decorative: rooms on floor ${e.floor} within ${DECOR_RANGE} units either side get +${DECOR_BONUS} satisfaction, and shops, cafés and restaurants there get 15% more customers.</div>`
      : `<div class="sub" style="margin-top:6px">Blank floor space: no upkeep, supports rooms above, and elevators can be built straight through it. Swap in a decorative panel to lift nearby rooms.</div>`);
    if (e.type === 'ramp' && e.floor === -1) {
      const y = this.game.parkingYesterday;
      html += `<h5>Parking fee (per car, per day)</h5>
        <div class="seg" data-i="parkfee">${PARKING_FEES.map((f) => `<button data-fee="${f.fee}">${f.label}</button>`).join('')}</div>
        <div class="sub" style="margin-top:6px">Fees don't change parking demand. $10: homes, hotel rooms and offices all lose 2 satisfaction; $15: they lose 5.</div>
        <div class="kv"><span>Yesterday</span><b>${y ? `${y.cars} cars · ${money(y.income)}` : '—'}</b></div>`;
    }
    if (UTILITY_UPGRADE.kinds.has(k)) {
      const unit = k === 'substation' ? 'kW' : k === 'pump' ? 'rooms' : 'units';
      const base = k === 'substation' ? def.capacity : def.serves, cost = Math.round(def.cost * UTILITY_UPGRADE.costRate);
      html += `<div class="kv"><span>Capacity</span><b>${Math.round(base * utilMult(e))} ${unit}</b></div>
        <div class="kv"><span>Upgrades</span><b>${utilLevel(e)} / ${UTILITY_UPGRADE.max}</b></div>
        ${e.powered === false && k !== 'substation' ? '<div class="sub" style="color:var(--bad)">Not powered: it supplies nothing until power is restored.</div>' : ''}
        <div class="sub" style="margin-top:4px">${k === 'substation' ? 'Every substation adds to the tower\'s grid capacity.' : k === 'pump' ? 'Every pump room adds water capacity for rooms on any floor.' : 'Every telecom room adds to the tower\'s data capacity.'}</div>
        <div class="row"><button class="btn" data-i="upgrade" ${utilLevel(e) >= UTILITY_UPGRADE.max ? 'disabled' : ''}>${utilLevel(e) >= UTILITY_UPGRADE.max ? `Fully upgraded (+${UTILITY_UPGRADE.max * 50}% capacity)` : `⬆ Upgrade ${utilLevel(e) + 1}/${UTILITY_UPGRADE.max}: +50% capacity · ${money(cost)}`}</button></div>`;
    }
    if (k === 'mailroom') {
      const lv = Math.min(5, e.upgrades || 0), cost = MAIL.upgradeCost, ms = mailStatus(this.game);
      html += `<div class="kv"><span>Mailboxes</span><b>${MAIL.base + MAIL.perUpgrade * lv} units</b></div>
        <div class="kv"><span>Upgrades</span><b>${lv} / 5</b></div>
        <div class="kv"><span>Serving</span><b>${[...mailAssignments(this.game).values()].filter((id) => id === e.id).length} units (shaded)</b></div>
        <div class="kv"><span>All mailrooms</span><b style="color:${ms.cap >= ms.need ? 'var(--good)' : 'var(--bad)'}">${ms.cap} boxes for ${ms.need} units</b></div>
        <div class="row"><button class="btn" data-i="mailup" ${lv >= 5 ? 'disabled' : ''}>${lv >= 5 ? 'Fully upgraded (120 mailboxes)' : `⬆ Upgrade ${lv + 1}/5: +${MAIL.perUpgrade} mailboxes · ${money(cost)}`}</button></div>`;
    }
    if (k === 'recycling') {
      const max = def.maxUpgrades, lv = Math.min(max, e.upgrades || 0), cost = Math.round(def.cost * 0.5);
      const next = lv === 0 ? 'add a second truck bay' : 'add a second baling line';
      html += `<div class="kv"><span>Capacity</span><b>${Math.round(SERVICES.recycling.per * (1 + 0.5 * lv)).toLocaleString('en-US')} people</b></div>
        <div class="kv"><span>Upgrades</span><b>${lv} / ${max}</b></div>
        ${e.linked === false ? '<div class="sub" style="color:var(--bad)">No truck access: connect it to a parking ramp, parking space or a linked Recycling Center.</div>' : ''}
        <div class="row"><button class="btn" data-i="recup" ${lv >= max ? 'disabled' : ''}>${lv >= max ? `Fully upgraded (+${50 * max}% capacity)` : `⬆ Upgrade ${lv + 1}/${max}: ${next}, +50% capacity · ${money(cost)}`}</button></div>`;
    }
    if (k === 'clinic') {
      const lv = Math.min(1, e.upgrades || 0), cost = Math.round(def.cost * 0.5);
      html += `<div class="kv"><span>Capacity</span><b>${Math.round(SERVICES.medical.per * (1 + 0.5 * lv)).toLocaleString('en-US')} people</b></div>
        <div class="kv"><span>Patient bays</span><b>${lv + 1} / 2</b></div>
        <div class="row"><button class="btn" data-i="recup" ${lv ? 'disabled' : ''}>${lv ? 'Fully upgraded: two patient bays (+50% capacity)' : `⬆ Add a second patient bay: +50% capacity · ${money(cost)}`}</button></div>`;
    }
    if (k === 'meeting') {
      const hn = this.game.hotelNight, pct = hn ? Math.round(hn.frac * 100) : null;
      html += `<div class="kv"><span>Revenue on booked days</span><b>${money(def.rent)}</b></div>
        <div class="kv"><span>Last night's hotel occupancy</span><b style="color:${pct != null && hn.frac > MEETING_MIN_OCC ? 'var(--good)' : 'var(--bad)'}">${pct == null ? '—' : `${pct}% (${hn.occupied}/${hn.rooms} rooms)`}</b></div>
        <div class="sub" style="margin-top:6px">Booked, and paid, on any day after a night when the hotel was over ${Math.round(MEETING_MIN_OCC * 100)}% occupied.</div>`;
    }
    if (k === 'shuttle') {
      const lv = shuttleLevel(e), max = def.maxUpgrades, pct = (l) => Math.round(shuttleCutAt(l) * 100);
      html += `<div class="kv"><span>Parking demand cut</span><b>${pct(lv)}%</b></div>
      <div class="kv"><span>Shuttle lines</span><b>${lv + 1} (upgrades ${lv} / ${max})</b></div>
      <div class="row"><button class="btn" data-i="shuttleup" ${lv >= max ? 'disabled' : ''}>${lv >= max ? `Fully upgraded: ${pct(max)}% less parking demand` : `⬆ Upgrade ${lv + 1}/${max}: add line ${lv + 2}, ${pct(lv + 1)}% cut · ${money(def.cost)}`}</button></div>`;
    }
    if (k === 'shuttle') html += `
      <div class="sub" style="margin-top:6px">Shuttles bring people in without cars. Several stops don't add up: the best one applies.</div>`;
    if (k === 'restroom') html += `<div class="kv"><span>Uses since last clean</span><b data-i="uses"></b></div><div class="sub" style="margin-top:6px">Workers use a restroom once a day and some visitors stop by. After ${def.uses} uses it closes until housekeeping cleans it.</div>`;
    if (k === 'conference') html += `<div class="sub" style="margin-top:6px">Offices within 5 floors (${e.floor - 5} to ${e.floor + 5}) get +6 satisfaction while it has power, data and a clean room.</div>`;
    if (k === 'garden') html += `<div class="sub" style="margin-top:6px">+8 satisfaction for tenants within 3 floors.</div>`;
    html += `<div class="row">${FLIPPABLE.has(e.type) ? `<button class="btn" data-i="flip" title="Mirror this room left to right">⇋ Flip</button>` : ''}<button class="btn danger" data-i="demolish">Demolish</button></div>`;
    el.innerHTML = html;
    el.querySelector('[data-i=demolish]').onclick = () => this.tryDemolish(e);
    const fl = el.querySelector('[data-i=flip]');
    if (fl) fl.onclick = () => { e.flipped = !e.flipped; this.game.dirty = true; };
    const bi = el.querySelector('[data-i=bifacial]');
    if (bi) bi.onclick = () => {
      if (e.bifacial) return;
      if (this.game.money < def.cost) return this.toast({ msg: 'Not enough money.', tone: 'bad' });
      this.game.spend('construction', def.cost);
      e.bifacial = true; this.game.points++; this.game.dirty = true;   // a skill point, like any upgrade
      this.app.music?.playBuild();
      this.toast({ msg: `Bi-facial panels installed: this array now peaks at ${Math.round(solarOutput(e, 1))} kW.`, tone: 'good' });
      this.inspect(e);
    };
    const pre = el.querySelector('[data-i=prearrival]');
    if (pre) pre.onclick = () => {
      if (this.game.prearrival) return;
      if (this.game.money < PREARRIVAL.cost) return this.toast({ msg: 'Not enough money.', tone: 'bad' });
      this.game.spend('construction', PREARRIVAL.cost);
      this.game.prearrival = true; this.game.points++;   // a skill point, like any upgrade
      this.app.music?.playBuild();
      this.toast({ msg: `Online Prearrival is live: check-in now takes ${(checkinTicks(this.game) / CLOCK_TPS).toFixed(1)} s per guest.`, tone: 'good' });
      this.inspect(e);
    };
    const hire = el.querySelector('[data-i=hire]');
    if (hire) {
      hire.onclick = () => {
        if (staffCount(e) >= def.maxStaff) return this.toast({ msg: `A ${def.name} holds at most ${def.maxStaff} staff. Build another for more.`, tone: 'warn' });
        if (this.game.money < def.hireCost) return this.toast({ msg: 'Not enough money.', tone: 'bad' });
        this.game.spend('construction', def.hireCost);
        hireStaff(this.game, e);
        this.refreshInspector();
      };
      el.querySelector('[data-i=fire]').onclick = () => {
        if (!dismissStaff(this.game, e)) return this.toast({ msg: `A ${def.name} keeps at least ${def.staff} staff.`, tone: 'warn' });
        this.refreshInspector();
      };
    }
    el.querySelector('[data-i=repair]').onclick = () => {
      const cost = repairCost(e);
      if (this.game.money < cost) return this.toast({ msg: 'Not enough money to rebuild.', tone: 'bad' });
      this.game.spend('construction', cost);
      e.damaged = false; e.bombed = false; e.sat = 70; e.unhappy = 0;
      this.game.venueVersion = -1;
      this.refreshInspector();
    };
    const su = el.querySelector('[data-i=shuttleup]');
    if (su) su.onclick = () => {
      const lv = shuttleLevel(e);
      if (lv >= def.maxUpgrades) return;
      if (this.game.money < def.cost) return this.toast({ msg: 'Not enough money.', tone: 'bad' });
      this.game.spend('construction', def.cost);
      e.upgrades = lv + 1; this.game.points++;   // a skill point per upgrade
      delete e.upgraded;
      this.app.music?.playBuild();
      this.toast({ msg: `Shuttle line ${e.upgrades + 1} added: parking demand cut by ${Math.round(shuttleCutAt(e.upgrades) * 100)}%.`, tone: 'good' });
      this.inspect(e);
    };
    const mu = el.querySelector('[data-i=mailup]');
    if (mu) mu.onclick = () => {
      const cost = MAIL.upgradeCost, lv = Math.min(5, e.upgrades || 0);
      if (lv >= 5) return;
      if (this.game.money < cost) return this.toast({ msg: 'Not enough money.', tone: 'bad' });
      this.game.spend('construction', cost);
      e.upgrades = lv + 1; this.game.points++;
      this.game.dirty = true;
      this.app.music?.playBuild();
      this.toast({ msg: `Mailroom upgraded (${e.upgrades}/5): ${MAIL.base + MAIL.perUpgrade * e.upgrades} mailboxes.`, tone: 'good' });
      this.inspect(e);
    };
    const ru = el.querySelector('[data-i=recup]');
    if (ru) ru.onclick = () => {
      const cost = Math.round(def.cost * 0.5), max = def.kind === 'recycling' ? def.maxUpgrades : 1;
      if ((e.upgrades || 0) >= max) return;
      if (this.game.money < cost) return this.toast({ msg: 'Not enough money.', tone: 'bad' });
      this.game.spend('construction', cost);
      e.upgrades = (e.upgrades || 0) + 1; this.game.points++;
      this.game.dirty = true;
      this.app.music?.playBuild();
      this.toast({ msg: def.kind === 'clinic' ? 'Second patient bay open: the clinic now treats 50% more people.'
        : e.upgrades === 1 ? 'Second truck bay open: the Recycling Center now handles 50% more.' : 'Second baling line running: the Recycling Center now handles twice its base load.', tone: 'good' });
      this.inspect(e);
    };
    const up = el.querySelector('[data-i=upgrade]');
    if (up) up.onclick = () => {
      const cost = Math.round(def.cost * UTILITY_UPGRADE.costRate), lv = utilLevel(e);
      if (lv >= UTILITY_UPGRADE.max) return;
      if (this.game.money < cost) return this.toast({ msg: 'Not enough money.', tone: 'bad' });
      this.game.spend('construction', cost);
      e.upgrades = lv + 1; this.game.points++;
      delete e.upgraded;
      this.app.music?.playBuild();
      this.toast({ msg: `${def.name} upgraded (${e.upgrades}/${UTILITY_UPGRADE.max}): ${Math.round(utilMult(e) * 100)}% of its base capacity.`, tone: 'good' });
      this.inspect(e);
    };
    const pf = el.querySelector('[data-i=parkfee]');
    if (pf) pf.onclick = (ev) => { const b = ev.target.closest('button'); if (b) { this.game.parkingFee = +b.dataset.fee; this.refreshInspector(); } };
    const seg = el.querySelector('[data-i=rentseg]');
    if (seg) seg.onclick = (ev) => { const b = ev.target.closest('button'); if (b) { e.rentLevel = +b.dataset.r; this.refreshInspector(); } };
    for (const rs of el.querySelectorAll('[data-rate]')) rs.onclick = (ev) => {
      const b = ev.target.closest('button'); if (!b || b.disabled) return;
      const t = rs.dataset.rate, lv = +b.dataset.r;
      (this.game.hotelRates ||= {})[t] = lv;
      for (const x of this.game.entities.values()) if (x.type === t) x.rentLevel = lv;
      this.inspect(e);
    };
  }

  buildShaftInspector(s, el) {
    const d = ROOMS[s.type];
    el.innerHTML = `<h3>${d.name}</h3><div class="sub">Floors ${s.floor} to ${s.top} · ${d.capacity} per car${d.speed > 1 ? ' · fast' : ''}${d.staffOnly ? ' · staff only' : ''}</div><div class="chips" data-i="chips"></div>
      <div class="kv"><span>Cars</span><b data-i="cars"></b></div>
      <div class="kv"><span>People waiting</span><b data-i="wait"></b></div>
      <div class="kv"><span>Upkeep</span><b data-i="upkeep"></b></div>
      <div class="kv"><span>Car speed</span><b data-i="speed"></b></div>
      <div class="row"><button class="btn" data-i="add">+ Car · ${money(d.perCar)}</button><button class="btn" data-i="rem">− Car</button></div>
      <div class="row"><button class="btn" data-i="faster"></button></div>
      <div class="row"><button class="btn" data-i="routing"></button></div>
      <div class="sub">Extend it: drag the ▲/▼ arrows on its top and bottom (click one to add a single floor), for ${money(EXTEND_COST)} per floor (max ${d.maxSpan} floors). Drag an arrow back into the shaft to shorten it (no refund). Right-click an elevator for quick options.</div>
      <h5>Idle cars wait at</h5>
      <div class="seg" data-i="park"><button data-p="lobby">Lobby</button><button data-p="spread">Spread out</button><button data-p="stay">Where they stop</button></div>
      <label class="kv" style="cursor:pointer"><span>Morning rush: return empty cars to the lobby (weekdays 6:30–9:30)</span><input type="checkbox" data-i="rush"></label>
      <h5>Served floors</h5>
      ${d.etype === 'express' ? '' : `<div class="row" style="margin-top:0"><button class="btn" data-z="all">All</button><button class="btn" data-z="lobbies">Lobbies only</button><button class="btn" data-z="odd">Odd</button><button class="btn" data-z="even">Even</button></div>`}
      <div class="floors" data-i="floors"></div>
      <div class="sub" style="margin-top:6px">${d.etype === 'express'
        ? `Express cars only stop at the ground lobby, sky lobbies (floors ${SKY_LOBBY_FLOORS.join(', ')}) and basements.`
        : 'People change vehicles at most twice per trip. Put sky lobbies on floors 20, 30, 40 … and zone shafts around them.'}</div>
      <div class="row"><button class="btn danger" data-i="demolish">Demolish</button></div>`;
    const floors = el.querySelector('[data-i=floors]');
    let fh = '';
    for (let f = s.top; f >= s.floor; f--) fh += canStop(s, f) ? `<button data-f="${f}">${f}</button>` : '';
    floors.innerHTML = fh;
    floors.onclick = (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      this.toggleStop(s, +b.dataset.f);
    };
    el.querySelectorAll('[data-z]').forEach((b) => (b.onclick = () => {
      const z = b.dataset.z;
      const lobby = (f) => f <= 1 || isSkyLobbyFloor(f);
      this.setServed(s, (f) => f === s.floor || f === s.top || z === 'all' || (z === 'odd' && (f % 2 !== 0 || lobby(f))) ||
        (z === 'even' && (f % 2 === 0 || lobby(f))) || (z === 'lobbies' && lobby(f)));
    }));
    el.querySelector('[data-i=park]').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { s.park = b.dataset.p; this.refreshInspector(); } };
    el.querySelector('[data-i=rush]').onchange = (ev) => { s.rush = ev.target.checked; };
    el.querySelector('[data-i=add]').onclick = () => this.addCar(s);
    el.querySelector('[data-i=faster]').onclick = () => this.upgradeSpeed(s);
    el.querySelector('[data-i=routing]').onclick = () => this.upgradeRouting(s);
    el.querySelector('[data-i=rem]').onclick = () => {
      const idx = s.cars.findIndex((c) => !c.passengers.length);
      if (s.cars.length <= 1 || idx < 0) return this.toast({ msg: s.cars.length <= 1 ? 'A shaft needs at least one car.' : 'All cars are carrying passengers. Try again in a moment.', tone: 'warn' });
      s.cars.splice(idx, 1);
      this.game.jobs = this.game.jobs.filter((j) => !(j.targetId === s.id && j.car === idx)).map((j) => (j.targetId === s.id && j.car > idx ? { ...j, car: j.car - 1 } : j));
      invalidateRoutes(this.game);
      this.refreshInspector();
    };
    el.querySelector('[data-i=demolish]').onclick = () => this.tryDemolish(s);
  }

  // Switch one floor on or off for this elevator (it must keep serving at least two floors).
  toggleStop(s, f) {
    if (!canStop(s, f)) return false;
    const servedCount = Object.values(s.served).filter(Boolean).length;
    if (s.served[f] && servedCount <= 2) { this.toast({ msg: 'An elevator must serve at least two floors.', tone: 'warn' }); return false; }
    this.setServed(s, (g) => (g === f ? !s.served[g] : s.served[g]));
    return true;
  }

  setServed(s, fn) {
    const dropped = new Set();
    for (let f = s.floor; f <= s.top; f++) {
      const v = !!fn(f) && canStop(s, f);
      if (s.served[f] && !v) dropped.add(f);
      s.served[f] = v;
    }
    if (dropped.size) ejectShaft(this.game, s, dropped);
    invalidateRoutes(this.game);
    this.refreshInspector();
  }

  refreshInspector() {
    const e = this.inspected;
    const el = $('#inspector');
    if (!e) return;
    if (!this.game.entities.has(e.id)) { this.inspect(null); return; }
    const q = (k) => el.querySelector(`[data-i=${k}]`);
    const setT = (k, v) => { const n = q(k); if (n) n.textContent = v; };
    const chips = [];
    if (isShaft(e)) {
      const broken = e.cars.filter((c) => c.broken).length;
      if (broken) chips.push(['bad', `${broken} broken`]);
      const wc = waitingCount(e);
      chips.push(wc > 30 ? ['bad', 'Overloaded'] : wc > 12 ? ['warn', 'Busy'] : ['good', 'Flowing']);
      setT('cars', `${e.cars.length} / ${MAX_CARS}`);
      setT('speed', `${Math.round(speedOf(e) * 100)}% · level ${e.speedLv || 0}/${MAX_SPEED_LV}${e.routing ? ' · routed' : ''}`);
      const rb = q('routing');
      if (rb) { rb.textContent = e.routing ? '🧭 Optimized Routing installed' : `🧭 Optimized Routing +10% · ${money(this.routingCost(e))}`; rb.disabled = !!e.routing; }
      const fb = q('faster');
      if (fb) { const lv = e.speedLv || 0; fb.textContent = lv >= MAX_SPEED_LV ? 'Speed fully upgraded' : `⚡ Speed upgrade +25% · ${money(this.speedUpgradeCost(e))}`; fb.disabled = lv >= MAX_SPEED_LV; }
      setT('wait', wc);
      setT('upkeep', `${money(ROOMS[e.type].upkeepCar * e.cars.length)}/day`);
      el.querySelectorAll('.floors button').forEach((b) => b.classList.toggle('on', !!e.served[+b.dataset.f]));
      q('park')?.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.p === (e.park || 'spread')));
      const rush = q('rush');
      if (rush) rush.checked = e.rush !== false;
    } else {
      const def = ROOMS[e.type];
      const k = def.kind;
      if (e.damaged) chips.push(['bad', 'Burned out']);
      if (e.fire) chips.push(['bad', 'ON FIRE']);
      if (['office', 'residential', 'datacenter'].includes(k) && !e.damaged) chips.push(e.leased ? ['good', def.sale ? 'Sold' : 'Leased'] : ['warn', def.sale ? 'For sale' : 'For lease']);
      if (e.mailed !== undefined) chips.push(e.mailed ? ['good', 'Mailbox assigned'] : ['warn', 'No mailbox: build or upgrade a Mailroom']);
      if (e.unsecured) chips.push(['warn', 'No security patrol last night']);
      if (ROOMS[e.type].kind === 'hotel' && !e.leased) {
        const rs = receptionStatus(this.game);
        if (!rs.cap) chips.push(['bad', 'No reception: cannot take guests']);
        else if (rs.used >= rs.cap) chips.push(['warn', 'Reception at capacity']);
      }
      if (e.maintDue) chips.push([this.game.tick - (e.maintDueAt ?? this.game.tick) > MAINTENANCE.graceDays * 1440 ? 'bad' : 'warn', this.game.tick - (e.maintDueAt ?? this.game.tick) > MAINTENANCE.graceDays * 1440 ? 'Maintenance overdue' : 'Maintenance due']);
      if (k !== 'hotel' && e.overdue) chips.push(['warn', k === 'restroom' ? 'Closed: not cleaned' : (e.missedNights || 1) > 1 ? `Not cleaned for ${e.missedNights} nights` : 'Not cleaned last night']);
      else if (k !== 'hotel' && e.dirty) chips.push(['', 'Awaiting nightly clean']);
      if (k === 'hotel' && !e.damaged) chips.push(e.pests ? ['bad', 'Pests!'] : e.dirty ? ['warn', 'Needs cleaning'] : e.leased ? ['good', 'Occupied'] : ['', 'Vacant']);
      if (this.game.vip?.suiteId === e.id) chips.push(['good', 'VIP staying']);
      if (e.powered === false) chips.push(['bad', 'No power']);
      if (e.watered === false) chips.push(['bad', 'No water']);
      if (e.connected === false) chips.push(['bad', 'No data']);
      if (k === 'parking') chips.push(e.linked ? ['good', 'Linked to a ramp'] : ['bad', 'Not linked to a Parking Ramp']);
      if (k === 'restroom') { setT('uses', `${e.uses || 0} / ${def.uses}`); if (e.full) chips.push(['bad', 'Closed: needs cleaning']); }
      if (k === 'ramp' && e.floor === -1) q('parkfee')?.querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.fee === (this.game.parkingFee || 0)));
      if (k === 'recycling') chips.push(e.linked ? ['good', 'Trucks can reach it'] : ['bad', 'No truck access: link it to the parking network']);
      if (k === 'ramp') chips.push(e.linked ? ['good', 'Open to the street'] : ['bad', 'Not connected to the street: link it to a ramp with Parking Spaces']);
      if (k !== 'floor' && decorNear(this.game, e)) chips.push(['good', 'Pleasant surroundings']);
      if (def.critical) chips.push(['warn', 'Critical utility']);
      if (UTILITY_UPGRADE.kinds.has(k) && utilLevel(e)) chips.push(['good', `Upgraded +${utilLevel(e) * 50}%`]);
      if (e.accessible === false && !['battery', 'solar', 'recycling', 'parking', 'ramp', 'substation', 'pump', 'telecom', 'floor', 'shuttle', 'hotelsign'].includes(k)) chips.push(['bad', 'No access: connect it with floor, stairs or an elevator']);
      if (e.unhappy) chips.push(['bad', 'Threatening to leave']);
      if (k === 'solar' && !solarExposed(this.game, e)) chips.push(['bad', 'Covered: no sun']);
      const rr = q('repairrow');
      if (rr) { rr.classList.toggle('hidden', !e.damaged); setT('repair', `Rebuild · ${money(repairCost(e))}`); }
      if (k === 'office' || k === 'residential' || k === 'hotel') {
        const occ = occupantsOf(this.game, e);
        const st = occ.length ? occ.reduce((s, a) => s + a.stress, 0) / occ.length : 0;
        setT('sat', Math.round(e.sat) + '%');
        const sb = q('satbar');
        if (sb) { sb.style.width = e.sat + '%'; sb.style.background = `hsl(${e.sat * 1.2},70%,50%)`; }
        setT('occ', occ.length);
        setT('stress', occ.length ? Math.round(st) : '—');
        const rs = q('reasons');
        if (rs) {
          const html = (e.reasons || []).length
            ? e.reasons.map(([label, v]) => `<div class="kv"><span>${esc(label)}</span><b style="color:var(--bad)">−${Math.round(v)}</b></div>`).join('')
            : 'No complaints.';
          if (rs.innerHTML !== html) rs.innerHTML = html;
        }
      }
      if (q('rent')) setT('rent', `${money(def.rent * RENT_LEVELS[e.rentLevel ?? 1].mult)}${k === 'hotel' ? '/night' : '/day'}`);
      if (q('sale')) setT('sale', e.leased && e.salePrice ? `${money(e.salePrice)} (sold)` : money(def.sale * (1 + 0.012 * Math.max(0, e.floor)) * RENT_LEVELS[e.rentLevel ?? 1].mult));
      q('rentseg')?.querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.r === (e.rentLevel ?? 1)));
      setT('cust', `${e.customers} / ${def.capacity}`);
      setT('rev', money(e.revenueToday));
      if (q('served')) { const cap = dailyCapOf(e), n = e.servedToday || 0; setT('served', n >= cap ? `${n} / ${cap} (sold out)` : `${n} / ${cap}`); q('served').style.color = n >= cap ? 'var(--bad)' : ''; }
      setT('parked', `${Math.min(e.parked || 0, stallsOf(e))} stall${(e.parked || 0) === 1 ? '' : 's'} in use`);
      setT('solar', `${(solarExposed(this.game, e) ? solarOutput(e, this.game.power.sun) : 0).toFixed(1)} kW`);
      const p = this.game.power;
      setT('batt', p.batteryCap ? `${Math.round(p.stored)} / ${p.batteryCap} kWh` : '—');
      const jobType = { maintenance: 'maint', housekeeping: 'clean', security: 'fire' }[k];
      if (k === 'reception') { const rs = receptionStatus(this.game); setT('jobs', `${rs.used} / ${rs.cap} (all desks)`); }
      else setT('jobs', this.game.jobs.filter((j) => j.type === jobType || (k === 'security' && j.type === 'patrol')).length);
      if (ROOMS[e.type].maxStaff) {
        const n = staffCount(e), d = ROOMS[e.type];
        setT('staff', d.kind === 'reception' ? `Level ${n} / ${d.maxStaff} · ${n} receptionist${n === 1 ? '' : 's'}` : `${n} / ${d.maxStaff}`);
        setT('hkcap', d.kind === 'security' ? `${n * patrolsPerNight(this.game)} patrols a night` : d.kind === 'maintenance' ? `${n * MAINTENANCE.perDay} visits a day` : d.kind === 'reception' ? `${n * RECEPTION.perNight} rooms a night` : `${n * cleansPerDay(this.game)} rooms a day`);
        setT('wages', `${money(d.staffWage * n)}/day`);
        const h = q('hire'); if (h) h.disabled = n >= d.maxStaff;
        const f = q('fire'); if (f) f.disabled = n <= d.staff;
      }
    }
    const ch = q('chips');
    const html = chips.map(([c, t]) => `<span class="chip ${c}">${esc(t)}</span>`).join('');
    if (ch && ch.innerHTML !== html) ch.innerHTML = html;
  }

  updateServices() {
    const g = this.game;
    const el = $('#servicescard');
    let html = `<h5 style="margin-top:0">Services</h5>`;
    for (const [k, sv] of Object.entries(g.services || {})) {
      const pct = Math.round(sv.coverage * 100), early = SERVICES[k].minTier && g.tier < SERVICES[k].minTier;
      if (early) { html += `<div class="kv"><span>${sv.label}</span><b style="color:var(--muted)">not needed until Tier ${SERVICES[k].minTier}</b></div>`; continue; }
      const state = SERVICES[k].perStall ? (sv.need === 0 ? 'no demand yet' : `${pct}% · ${sv.units} stalls (${sv.cap} cars) for ${sv.need} needed`)
        : sv.need === 0 ? `not needed yet (${SERVICES[k].from}+ people)` : `${pct}% · ${sv.units} × ${ROOMS[SERVICES[k].room].name}`;
      html += `<div class="kv"><span>${sv.label}</span><b style="color:${sv.need === 0 ? 'var(--muted)' : pct >= 100 ? 'var(--good)' : pct >= 60 ? 'var(--warn)' : 'var(--bad)'}">${state}</b></div>`;
    }
    let hk = 0, nightly = 0, overdue = 0, sec = 0, patrols = 0, unsecured = 0, mech = 0, rented = 0, maintDue = 0;
    for (const e of g.entities.values()) {
      const kd = ROOMS[e.type].kind;
      if (kd === 'maintenance') mech += staffCount(e);
      if (!e.cars && needsMaintenance(e)) rented++;
      if (e.maintDue) maintDue++;
      if (kd === 'housekeeping') hk += staffCount(e);
      if (kd === 'security') sec += staffCount(e);
      if (!e.cars && needsNightlyClean(e)) nightly++;
      if (!e.cars && needsPatrol(e)) patrols++;
      if (e.overdue) overdue++;
      if (e.unsecured) unsecured++;
    }
    const hkCap = hk * cleansPerDay(g), secCap = sec * patrolsPerNight(g);
    html += `<div class="kv"><span>Housekeeping (nightly)</span><b style="color:${overdue || hkCap < nightly ? 'var(--bad)' : 'var(--good)'}">${hk} staff · ${hkCap} cleans for ${nightly} rooms${overdue ? ` · ${overdue} missed` : ''}</b></div>`;
    html += g.tier < 2 ? `<div class="kv"><span>Security (nightly)</span><b style="color:var(--muted)">not needed until Tier 2</b></div>`
      : `<div class="kv"><span>Security (nightly)</span><b style="color:${unsecured || secCap < patrols ? 'var(--bad)' : 'var(--good)'}">${sec} officers · ${secCap} patrols for ${patrols} spaces${unsecured ? ` · ${unsecured} missed` : ''}</b></div>`;
    const mst = mailStatus(g);
    if (mst.need || mst.cap) html += `<div class="kv"><span>Mail</span><b style="color:${mst.cap >= mst.need ? 'var(--good)' : mst.cap ? 'var(--warn)' : 'var(--bad)'}">${mst.cap} mailboxes for ${mst.need} units</b></div>`;
    const rs = receptionStatus(g);
    let hotelRooms = 0; for (const e of g.entities.values()) if (ROOMS[e.type].kind === 'hotel') hotelRooms++;
    if (hotelRooms || rs.cap) html += `<div class="kv"><span>Reception (nightly)</span><b style="color:${!rs.cap ? 'var(--bad)' : rs.cap < hotelRooms ? 'var(--warn)' : 'var(--good)'}">${rs.cap ? `${rs.cap} check-ins for ${hotelRooms} rooms · ${rs.used} occupied` : `none: ${hotelRooms} hotel rooms closed`}</b></div>`;
    const perDay = Math.ceil(rented / MAINTENANCE.everyDays), mechCap = mech * MAINTENANCE.perDay;
    html += `<div class="kv"><span>Maintenance (weekly)</span><b style="color:${mechCap < perDay ? 'var(--bad)' : maintDue > mechCap ? 'var(--warn)' : 'var(--good)'}">${mech} mechanic${mech === 1 ? '' : 's'} · ${mechCap}/day for ~${perDay}/day${maintDue ? ` · ${maintDue} due` : ''}</b></div>`;
    const jobs = { clean: 0, patrol: 0, fire: 0 };
    for (const j of g.jobs) if (j.type in jobs) jobs[j.type]++;
    html += `<div class="kv"><span>Open jobs: cleaning / patrols / fires</span><b>${jobs.clean} / ${jobs.patrol} / ${jobs.fire}</b></div>`;
    if (html !== this._svcHtml) { el.innerHTML = html; this._svcHtml = html; }
  }

  // ---------- land ----------
  landQuote() { return canExpandLot(this.game); }

  confirmLand(side) {
    const c = canExpandLot(this.game);
    if (!c.ok) { this.toast({ msg: `Can't buy land: ${c.reason}.`, tone: 'warn' }); return; }
    const g = this.game;
    this.openModal(`<div class="pause">
      <h2>Expand the lot?</h2>
      <p class="tagline">Buy ${landStep(g)} more units of land on the <b>${side}</b> for <b>${money(landCost(g))}</b>.<br>
      The lot grows from ${g.lotWidth} to ${g.lotWidth + landStep(g)} units wide. The next purchase will cost ${money(landCost(g) + LAND.costStep)}.</p>
      <div class="menu-list">
        <button class="btn primary" data-a="buy">Buy land · ${money(landCost(g))}</button>
        <button class="btn" data-a="cancel">Cancel</button>
      </div></div>`, 'pause');
    $('#modal .modal-body').onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'cancel') this.closeModal();
      if (a === 'buy') {
        this.closeModal();
        const st = landStep(this.game);
        if (expandLot(this.game, side)) {
          this.app.music?.playBuild();
          if (side === 'left') this.app.renderer.cam.x += st * 8;   // keep the view still
        }
        this.app.renderer.landHover = null;
      }
    };
  }

  // ---------- elevator upgrades ----------
  speedUpgradeCost(s) { return Math.round(ROOMS[s.type].cost * SPEED_UPGRADE_RATE); }

  addCar(s) {
    const d = ROOMS[s.type];
    if (s.cars.length >= MAX_CARS) { this.toast({ msg: `Max ${MAX_CARS} cars per shaft.`, tone: 'warn' }); return false; }
    if (this.game.money < d.perCar) { this.toast({ msg: 'Not enough money.', tone: 'bad' }); return false; }
    this.game.spend('construction', d.perCar);
    s.cars.push(newCar(s.floor));
    invalidateRoutes(this.game);
    this.toast({ msg: `${d.name}: now ${s.cars.length} cars in this shaft.`, tone: 'good' });
    this.refreshInspector();
    return true;
  }

  routingCost(s) { return Math.round(ROOMS[s.type].cost * ROUTING.rate); }

  // Optimized Routing: a one-time upgrade making every car in the shaft 10% faster.
  upgradeRouting(s) {
    const cost = this.routingCost(s);
    if (s.routing) { this.toast({ msg: 'This elevator already has Optimized Routing.', tone: 'warn' }); return false; }
    if (this.game.money < cost) { this.toast({ msg: 'Not enough money.', tone: 'bad' }); return false; }
    this.game.spend('construction', cost);
    s.routing = true; this.game.points++;
    invalidateRoutes(this.game);
    this.toast({ msg: `${ROOMS[s.type].name}: Optimized Routing installed. Cars now run at ${Math.round(speedOf(s) * 100)}%.`, tone: 'good' });
    this.refreshInspector();
    return true;
  }

  upgradeSpeed(s) {
    const lv = s.speedLv || 0, cost = this.speedUpgradeCost(s);
    if (lv >= MAX_SPEED_LV) { this.toast({ msg: 'This elevator is already at top speed.', tone: 'warn' }); return false; }
    if (this.game.money < cost) { this.toast({ msg: 'Not enough money.', tone: 'bad' }); return false; }
    this.game.spend('construction', cost);
    s.speedLv = lv + 1; this.game.points++;
    invalidateRoutes(this.game);
    this.toast({ msg: `${ROOMS[s.type].name} speed upgraded to ${Math.round(speedOf(s) * 100)}%.`, tone: 'good' });
    this.refreshInspector();
    return true;
  }

  // Right-click options menu for an elevator shaft.
  showShaftMenu(s, cx, cy) {
    this.closeContextMenu();
    const d = ROOMS[s.type], lv = s.speedLv || 0, full = s.cars.length >= MAX_CARS;
    const m = document.createElement('div');
    m.id = 'ctxmenu';
    m.className = 'ctxmenu';
    m.innerHTML = `<div class="ctx-head"><b>${d.name}</b><span>Floors ${s.floor}–${s.top} · ${s.cars.length} car${s.cars.length > 1 ? 's' : ''} · ${Math.round(speedOf(s) * 100)}% speed</span></div>
      <button data-a="speed" ${lv >= MAX_SPEED_LV ? 'disabled' : ''}><span>⚡ ${lv >= MAX_SPEED_LV ? 'Top speed reached' : `Speed upgrade (level ${lv + 1}/${MAX_SPEED_LV})`}</span><b>${lv >= MAX_SPEED_LV ? '' : money(this.speedUpgradeCost(s))}</b></button>
      <button data-a="routing" ${s.routing ? 'disabled' : ''}><span>🧭 ${s.routing ? 'Optimized Routing installed' : 'Optimized Routing (+10% speed, all cars)'}</span><b>${s.routing ? '' : money(this.routingCost(s))}</b></button>
      <button data-a="car" ${full ? 'disabled' : ''}><span>＋ ${s.cars.length === 1 ? 'Add a second elevator car' : `Add another car (${s.cars.length + 1}/${MAX_CARS})`}</span><b>${full ? '' : money(d.perCar)}</b></button>
      <button data-a="inspect"><span>⚙ Zoning &amp; details…</span><b></b></button>
      <button data-a="demolish" class="danger"><span>Demolish</span><b></b></button>`;
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(cx, innerWidth - r.width - 8) + 'px';
    m.style.top = Math.min(cy, innerHeight - r.height - 8) + 'px';
    m.onclick = (ev) => {
      const b = ev.target.closest('button');
      if (!b || b.disabled) return;
      const a = b.dataset.a;
      if (a === 'speed') this.upgradeSpeed(s);
      else if (a === 'routing') this.upgradeRouting(s);
      else if (a === 'car') this.addCar(s);
      else if (a === 'inspect') this.inspect(s);
      else if (a === 'demolish') this.tryDemolish(s);
      this.closeContextMenu();
    };
    m.oncontextmenu = (ev) => ev.preventDefault();
  }

  closeContextMenu() {
    const m = document.getElementById('ctxmenu');
    if (m) m.remove();
    return !!m;
  }

  tryDemolish(e, ux = null) {
    const tile = ux != null && demolishesByTile(e.type);
    const c = canDemolish(this.game, e, tile ? ux : null);
    if (!c.ok) { this.toast({ msg: `Can't demolish: ${c.reason}.`, tone: 'warn' }); return false; }
    const refund = demolishRefund(this.game, e, tile);
    if (tile) demolishTile(this.game, e, ux);   // floor panels and lobbies come up one tile at a time
    else demolish(this.game, e);
    if (refund && !tile) this.toast({ msg: `${ROOMS[e.type].name} demolished: ${money(refund)} recovered (60% of its build cost).`, tone: 'good' });
    if (this.inspected === e) this.inspect(null);
    return true;
  }

  // ---------- tooltip ----------
  tooltipText(html, sx, sy) {
    const el = $('#tooltip');
    el.innerHTML = html;
    el.style.left = sx + 14 + 'px';
    el.style.top = sy + 14 + 'px';
    el.classList.remove('hidden');
  }

  tooltip(ent, sx, sy) {
    const el = $('#tooltip');
    if (!ent) { el.classList.add('hidden'); return; }
    const def = ROOMS[ent.type];
    let t = `<b>${def.name}</b> · floor ${isShaft(ent) ? `${ent.floor}–${ent.top}` : ent.floor}`;
    if (isShaft(ent)) t += `<br>${ent.cars.length} car(s) · ${waitingCount(ent)} waiting<br><span style="opacity:.7">Right-click for options · drag ▲▼ to extend</span>`;
    else if (['office', 'residential', 'hotel'].includes(def.kind)) t += `<br>${ent.leased ? 'Satisfaction ' + Math.round(ent.sat) + '%' : ent.dirty ? 'Needs cleaning' : 'Vacant'}`;
    else if (def.kind === 'commercial') t += `<br>${ent.customers} customers · ${money(ent.revenueToday)} today`;
    el.innerHTML = t;
    el.style.left = sx + 14 + 'px';
    el.style.top = sy + 14 + 'px';
    el.classList.remove('hidden');
  }

  // ---------- toasts ----------
  toast(n) {
    if (/Not enough money/.test(n.msg)) this.app.music?.playDenied();   // every refused purchase gets the "denied" sound
    const el = document.createElement('div');
    el.className = `toast ${n.tone || ''}`;
    el.textContent = n.msg;
    const box = $('#toasts');
    box.prepend(el);
    while (box.children.length > 4) box.lastChild.remove();
    setTimeout(() => el.classList.add('fade'), n.tone === 'tier' || n.tone === 'win' ? 8000 : 4500);
    setTimeout(() => el.remove(), n.tone === 'tier' || n.tone === 'win' ? 8700 : 5200);
    if (n.tone === 'win') this.showWin();
    if (n.tierUp) this.showTierUp(n.tierUp);
    if (n.gameOver) this.showGameOver();
  }

  // ---------- modals ----------
  openModal(html, kind = '') {
    document.body.classList.remove('spot-skills');   // a page that wants the Skills spotlight turns it back on
    $('#modal .modal-body').innerHTML = html;
    $('#modal .modal-body').className = 'modal-body ' + kind;
    $('#modal').classList.remove('hidden');
    this.app.modalOpen = true;
  }

  closeModal() {
    document.body.classList.remove('spot-skills');
    $('#modal').classList.add('hidden');
    this.app.modalOpen = false;
  }

  // The home screen: only shown with no game running (on launch, or after "Exit to main menu").
  showStart(open = null) {
    if (open === true) open = 'campaign';                       // older callers passed a boolean
    const campaignOpen = open === 'campaign', sandboxOpen = open === 'sandbox';
    const last = listSaves().find((x) => x.slot === 'last');
    const card = (sc) => `<button class="scn" data-s="${sc.id}"><span class="tag">${sc.tag}</span><b>${sc.name}</b><p>${sc.desc}</p></button>`;
    const sandbox = SCENARIOS.find((sc) => sc.id === 'sandbox');
    const campaigns = SCENARIOS.filter((sc) => sc.id !== 'sandbox');
    const diffCard = ([id, d]) => `<button class="scn diff-${id}" data-diff="${id}"><span class="tag">Free build</span><b>${d.label}</b>
      <ul class="diff-list"><li>Starting cash: <b>${money(d.money)}</b></li><li>Disasters: <b class="${d.disasters ? 'on' : 'off'}">${d.disasters ? 'Enabled' : 'Off'}</b></li>${d.perks.map((p) => `<li>${p}</li>`).join('')}</ul></button>`;
    // Two choices up front: Sandbox opens a difficulty pick, Campaign opens its scenarios.
    const cards = `<button class="scn mode ${sandboxOpen ? 'open' : ''}" data-a="sandbox" aria-expanded="${sandboxOpen}"><span class="tag">Free build</span><b>Free Build Sandbox <span class="chev">${sandboxOpen ? '▾' : '▸'}</span></b><p>${sandbox.desc}</p></button>
      <button class="scn mode ${campaignOpen ? 'open' : ''}" data-a="campaign" aria-expanded="${campaignOpen}"><span class="tag">Campaign</span><b>Campaign <span class="chev">${campaignOpen ? '▾' : '▸'}</span></b><p>Goal-driven towers with a starting budget and objectives. Pick a scenario.</p></button>
      ${sandboxOpen ? `<div class="campaign-list">${Object.entries(DIFFICULTY).map(diffCard).join('')}</div>` : ''}
      ${campaignOpen ? `<div class="campaign-list">${campaigns.map(card).join('')}</div>` : ''}`;
    const lastInfo = last ? `${last.meta.tower ? `<b>${esc(last.meta.tower)}</b> · ` : ''}${esc(last.meta.scenario || '')}${last.meta.clock ? ' · ' + esc(last.meta.clock) : ''}` : 'No saved game yet';
    this.openModal(`<div class="hero"><img class="logo-full" src="assets/logo.svg" alt="Skyreach: Vertical City Builder"></div><p class="tagline" style="text-align:center">Build a vertical city. Keep the elevators moving, the lights on and the tenants happy.</p>
      <div class="home-cols">
        <section class="home-new">
          <h5 class="home-h">New Game</h5>
          <div class="scenarios">${cards}</div>
        </section>
        <section class="home-side">
          <h5 class="home-h">Play</h5>
          <button class="home-btn primary" data-a="continue" ${last ? '' : 'disabled'}><b>Continue Last Game</b><span>${lastInfo}</span></button>
          <button class="home-btn" data-a="load"><b>Load Game</b><span>Saved slots or a save file</span></button>
          <button class="home-btn" data-a="help"><b>How to Play</b><span>Controls and the rules of the tower</span></button>
          <button class="home-link" data-a="demo">or explore the demo tower →</button>
          <div class="home-music">${this.musicControls()}</div>
        </section>
      </div>`, 'home');
    const body = $('#modal .modal-body');
    this.bindMusicControls(body, () => this.showStart(open));
    body.onclick = (e) => {
      const df = e.target.closest('[data-diff]');
      if (df) { this.showNameTower(df.dataset.diff); return; }
      const s = e.target.closest('[data-s]');
      if (s) { this.closeModal(); this.app.newGame(s.dataset.s); return; }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'campaign') { this.showStart(campaignOpen ? null : 'campaign'); return; }
      if (a === 'sandbox') { this.showStart(sandboxOpen ? null : 'sandbox'); return; }
      if (a === 'continue') { if (this.app.loadGame()) this.closeModal(); }
      if (a === 'load') this.showLoad();
      if (a === 'demo') { this.app.newGame('sandbox', true); this.closeModal(); }
      if (a === 'help') this.showHelp();
    };
  }

  // ---------- save slots ----------
  saveRow(x, action) {
    const m = x.meta;
    const label = x.slot === 'last' ? 'Last game (autosave)' : `Slot ${x.slot}`;
    const info = m ? `${m.tower ? `<b>${esc(m.tower)}</b> · ` : ''}${esc(m.scenario || '')}${m.clock ? ' · ' + esc(m.clock) : ''}${m.population != null ? ` · ${m.population.toLocaleString('en-US')} people · ${money(m.money)}` : ''}` : 'Empty';
    const when = m?.savedAt ? new Date(m.savedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
    const btn = action === 'load' ? (m ? `<div class="save-actions"><button class="btn danger" data-del="${x.slot}">Delete</button><button class="btn primary" data-load="${x.slot}">Load</button></div>` : '')
      : `<button class="btn ${m ? '' : 'primary'}" data-save="${x.slot}">${m ? 'Overwrite' : 'Save here'}</button>`;
    return `<div class="save-row ${m ? '' : 'empty'}"><div><b>${label}</b><span>${info}</span>${when ? `<small>${when}</small>` : ''}</div>${btn}</div>`;
  }

  showLoad() {
    const saves = listSaves();
    this.openModal(`<h2>Load Game</h2>
      <div class="save-list">${saves.map((x) => this.saveRow(x, 'load')).join('')}</div>
      <div class="row" style="margin-top:14px">
        <label class="btn" style="cursor:pointer">Load from file…<input type="file" accept=".json,application/json" data-file hidden></label>
        <button class="btn" data-a="back">Back</button>
      </div>`, 'saves');
    const body = $('#modal .modal-body');
    body.onclick = (e) => {
      // Delete takes two clicks: the first asks for confirmation.
      const d = e.target.closest('[data-del]');
      if (d) {
        if (d.dataset.armed) { deleteSlot(d.dataset.del === 'last' ? 'last' : +d.dataset.del); this.toast({ msg: 'Save deleted.', tone: 'good' }); this.showLoad(); }
        else { d.dataset.armed = '1'; d.textContent = 'Sure?'; d.classList.add('armed'); }
        return;
      }
      const l = e.target.closest('[data-load]');
      if (l) { const g = loadSlot(l.dataset.load === 'last' ? 'last' : +l.dataset.load); if (g) { this.app.loadFrom(g); this.closeModal(); } else this.toast({ msg: 'That save could not be loaded.', tone: 'bad' }); }
      if (e.target.closest('[data-a=back]')) this.app.game ? this.showPauseMenu() : this.showStart();
    };
    body.querySelector('[data-file]').onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try { this.app.loadFrom(await importSave(f)); this.closeModal(); }
      catch (err) { this.toast({ msg: `Could not load that file: ${err.message}`, tone: 'bad' }); }
    };
  }

  showSave() {
    const saves = listSaves().filter((x) => x.slot !== 'last');
    this.openModal(`<h2>Save Game</h2>
      <p class="tagline" style="margin-top:-6px">Pick a slot. The last game is also autosaved every midnight and when you exit.</p>
      <div class="save-list">${saves.map((x) => this.saveRow(x, 'save')).join('')}</div>
      <div class="row" style="margin-top:14px">
        <button class="btn" data-a="file">Download save file</button>
        <button class="btn" data-a="back">Back</button>
      </div>`, 'saves');
    $('#modal .modal-body').onclick = (e) => {
      const sv = e.target.closest('[data-save]');
      if (sv) {
        const ok = saveSlot(this.game, +sv.dataset.save);
        this.toast(ok ? { msg: `Saved to slot ${sv.dataset.save}.`, tone: 'good' } : { msg: 'Saving failed (storage full or unavailable).', tone: 'bad' });
        this.showSave();
      }
      if (e.target.closest('[data-a=file]')) exportSave(this.game);
      if (e.target.closest('[data-a=back]')) this.showPauseMenu();
    };
  }

  // Music controls shared by the home screen and the in-game menu.
  musicControls() {
    const m = this.app.music;
    if (!m) return '';
    return `<div class="music-row">
      <button class="btn" data-m="toggle" title="Background music on/off">${m.enabled ? '♪ Music on' : '♪ Music off'}</button>
      <input type="range" min="0" max="100" value="${Math.round(m.volume * 100)}" data-m="vol" aria-label="Music volume" ${m.enabled ? '' : 'disabled'}>
      <button class="btn" data-m="skip" title="Next track" ${m.enabled ? '' : 'disabled'}>⏭</button>
      <button class="btn" data-m="sfx" title="Construction and other sound effects on/off">${m.sfxOn ? '🔨 Sounds on' : '🔨 Sounds off'}</button>
    </div><div class="music-now">${m.enabled ? `Now playing: ${esc(m.track.name)}` : 'Music is off'}</div>`;
  }

  bindMusicControls(root, redraw) {
    const m = this.app.music;
    if (!m) return;
    root.querySelector('[data-m=toggle]')?.addEventListener('click', (ev) => { ev.stopPropagation(); m.setEnabled(!m.enabled); this.syncNowPlaying(); redraw(); });
    root.querySelector('[data-m=skip]')?.addEventListener('click', (ev) => { ev.stopPropagation(); m.skip(); redraw(); });
    root.querySelector('[data-m=sfx]')?.addEventListener('click', (ev) => { ev.stopPropagation(); m.setSfx(!m.sfxOn); if (m.sfxOn) m.playBuild(); redraw(); });
    root.querySelector('[data-m=vol]')?.addEventListener('input', (ev) => m.setVolume(ev.target.value / 100));
  }

  // In-game menu (hamburger / Esc): pauses the game.
  showPauseMenu() {
    const g = this.game;
    if (!g) { this.showStart(); return; }
    this.openModal(`<div class="pause">
      <img class="pause-emblem" src="assets/emblem.svg" alt="">
      <h2>Paused</h2>
      <p class="tagline"><b>${esc(g.towerName || '')}</b> · ${esc(g.scenario.name)} · ${g.clock()} · ${g.population().toLocaleString('en-US')} people · ${money(g.money)}</p>
      <div class="menu-list">
        <button class="btn primary" data-a="resume">Resume</button>
        <button class="btn" data-a="save">Save game</button>
        <button class="btn" data-a="load">Load game</button>
        <button class="btn" data-a="finance">Finances</button>
        <button class="btn" data-a="help">How to play</button>
        <button class="btn danger" data-a="exit">Exit to main menu</button>
      </div>
      ${this.musicControls()}
      <p class="sub" style="margin-top:12px">Exiting saves your progress automatically. Pick "Continue Last Game" on the main menu to return.</p>
    </div>`, 'pause');
    $('#modal .modal-body').onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'resume') this.closeModal();
      if (a === 'save') this.showSave();
      if (a === 'load') this.showLoad();
      if (a === 'finance') this.showFinance();
      if (a === 'help') this.showHelp();
      if (a === 'exit') this.app.exitToMenu();
    };
    this.bindMusicControls($('#modal .modal-body'), () => this.showPauseMenu());
  }

  showHelp() {
    this.openModal(`<h2>How to play</h2>
      <p class="tagline">Lay a lobby on the ground floor and connect floors with stairs and elevators. Then add offices and apartments. Tenants lease space when they can reach it, so check the Traffic overlay for rooms marked "no access".
      Everyone needs to get around. Slow elevators raise stress, and stressed tenants move out. Grow your population and satisfaction to climb tiers and build taller.</p>
      <div class="keys">
        <kbd>Drag</kbd><span>Pan (with Inspect tool), or right/middle-drag with any tool</span>
        <kbd>Scroll</kbd><span>Pan · pinch or Ctrl+scroll to zoom · <kbd>+</kbd>/<kbd>−</kbd> zoom</span>
        <kbd>W A S D</kbd><span>Pan the camera</span>
        <kbd>Space</kbd><span>Pause / resume</span>
        <kbd>1–4</kbd><span>Game speed</span>
        <kbd>Esc</kbd><span>Back to the Pointer</span>
        <kbd>V</kbd><span>Pointer (move the map, drag elevator arrows)</span>
        <kbd>I</kbd><span>Inspect tool</span>
        <kbd>X</kbd><span>Demolish tool</span>
        <kbd>O</kbd><span>Cycle overlays: mood, power, traffic</span>
        <kbd>F</kbd><span>Finances</span>
        <kbd>Ctrl/⌘ S</kbd><span>Save</span>
      </div>
      <h5 style="margin-top:18px;color:var(--muted);text-transform:uppercase;font-size:10px;letter-spacing:.1em">Tips</h5>
      <ul style="color:var(--muted);line-height:1.6;margin:0;padding-left:18px">
        <li>Security: every leased space needs a patrol each night. A Security Office starts with 2 officers (hire up to 6); each patrols 20 spaces a night and rushes to fires.</li>
        <li>Restrooms: everyone working in the tower needs one once a day (homes and hotel rooms have their own). Each handles 50 uses, then closes until housekeeping cleans it.</li>
        <li>Parking demand: each Office Suite needs 1 space, Office Suite LG and Co-work Hubs 2, restaurants 2, every occupied home and hotel room 1 (cafés none). Offices, homes and hotel rooms lose up to ${SERVICES.parking.penalty} satisfaction when parking runs short.</li>
        <li>A Shuttle Stop beside the B1 Parking Ramp cuts parking demand by 15%; each of up to 5 upgrades adds a line and cuts another 15% of what is left (62% at most).</li>
        <li>Parking: build a Parking Ramp on floor −1, then Parking Spaces touching it or each other. A ramp directly below another opens that level: any ramp there linked by Parking Spaces works too and can lead further down.</li>
        <li>Need more room? Hover just past either edge of the lot and click to buy 12 more units of land: $250,000 the first time, $50,000 more for each purchase after that.</li>
        <li>Office Suite LG, Co-work Hubs and Data Centers need data, produced by a Telecom Room (ground floor or basement); each supplies 60 units.</li>
        <li>Drag the ▲/▼ arrows on an elevator to extend it (10% of its price per floor). Right-click an elevator to buy speed upgrades or extra cars. Stairs and escalators stand in front of rooms.</li>
        <li>People take at most 3 flights of stairs (5 escalators) in a row, and change vehicles at most twice per trip.</li>
        <li>Standard elevators span 30 floors. Express elevators (Tier 3) stop only at lobbies: put sky lobbies on floors 15, 30, 45 and run local shafts from them.</li>
        <li>Every occupied office, shop, café, restaurant, home and restroom needs a nightly clean (22:00–08:00), and hotel rooms need one after checkout. Each housekeeper cleans 10 rooms a day (they all work at once); a Housekeeping room starts with 2 and can hire up to 6. Missed rooms lose satisfaction or trade, restrooms close, and a day later they get pests.</li>
        <li>Past 800 people, tenants expect a Medical Clinic and Recycling, and later Parking. Check the Services card.</li>
        <li>Fires spread. Security Offices send officers to put them out; without them the city charges a hefty fee.</li>
        <li>Tiers 4 and 5 need a favourable review from a VIP critic who stays in your best Hotel Suite.</li>
        <li>Set some shafts to <b>Express</b>, serving only the lobbies. Put sky lobbies every 15 floors and run local shafts from them.</li>
        <li>Solar arrays need open sky. Batteries charge cheaply overnight and discharge at peak price (16:00–21:00).</li>
        <li>Cafés and shops next to apartments are noisy. Sky Gardens calm everyone within 3 floors.</li>
        <li>Every rented unit needs a maintenance visit once every 7 days. A Maintenance Hub starts with 1 mechanic (hire up to 4); each services 10 units a day. Service elevators keep staff out of tenant traffic.</li>
      </ul>
      <div class="row" style="margin-top:16px"><button class="btn primary" data-a="back">Back</button></div>`);
    $('#modal .modal-body').onclick = (e) => { if (e.target.closest('[data-a=back]')) this.app.game ? this.showPauseMenu() : this.showStart(); };
  }

  // The monthly statement: revenues, expenses and totals for this month (live) and the two before it.
  financeTable() {
    const g = this.game;
    const L = g.ledger || { month: 0, cur: {}, prev: [] };
    const cols = [L.cur, L.prev[0]?.byCat, L.prev[1]?.byCat];
    const label = { rent: 'Rent', hotel: 'Hotel nights', condo: 'Condo sales', sales: 'Shop, café & restaurant sales', parking: 'Parking fees', export: 'Solar export', grants: 'Grants', salvage: 'Demolition refunds', cheat: 'Developer commands', events: 'Ballroom events', marketing: 'Marketing', taxes: 'Property taxes', loan: 'Loans received', loanpay: 'Loan repayments',
      construction: 'Construction', upkeep: 'Upkeep & staff', power: 'Electricity', contractors: 'Contractors', penalties: 'SLA penalties', buyback: 'Condo buybacks' };
    const REV = ['rent', 'hotel', 'condo', 'sales', 'events', 'parking', 'export', 'grants', 'salvage', 'loan'];
    const EXP = ['construction', 'upkeep', 'power', 'contractors', 'penalties', 'buyback', 'marketing', 'taxes', 'loanpay'];
    // Any other category: classify by sign over the three months.
    for (const c of new Set(cols.flatMap((m) => Object.keys(m || {})))) {
      if (REV.includes(c) || EXP.includes(c)) continue;
      (cols.reduce((n, m) => n + (m?.[c] || 0), 0) >= 0 ? REV : EXP).push(c);
    }
    const cell = (v, cls = '') => (v ? `<span class="${cls || (v >= 0 ? 'pos' : 'neg')}">${money(Math.abs(v))}</span>` : '—');
    const val = (m, c) => (m ? m[c] || 0 : null);
    const line = (c) => `<tr><td>${label[c] || c}</td>${cols.map((m) => `<td>${m ? cell(val(m, c)) : '<span class="na">n/a</span>'}</td>`).join('')}</tr>`;
    const sum = (m, list) => (m ? list.reduce((n, c) => n + (m[c] || 0), 0) : null);
    const total = (name, list, cls) => `<tr class="sub"><td>${name}</td>${cols.map((m) => `<td>${m ? `<b class="${cls}">${money(Math.abs(sum(m, list)))}</b>` : '<span class="na">n/a</span>'}</td>`).join('')}</tr>`;
    const dayOfMonth = (g.day % MONTH_DAYS) + 1;
    const mName = (k) => `${MONTH_NAMES_FULL[k % 12]} (year ${Math.floor(k / 12) + 1})`;
    const head = `<tr><th></th><th>This month<small>${mName(L.month)} · day ${dayOfMonth}/${MONTH_DAYS} · live</small></th><th>Last month<small>${L.prev[0] ? mName(L.prev[0].month) : '—'}</small></th><th>Month before<small>${L.prev[1] ? mName(L.prev[1].month) : '—'}</small></th></tr>`;
    let rows = `<tr class="sec"><td colspan="4">Revenues</td></tr>` + REV.map(line).join('') + total('Total revenues', REV, 'pos');
    rows += `<tr class="sec"><td colspan="4">Expenses</td></tr>` + EXP.map(line).join('') + total('Total expenses', EXP, 'neg');
    rows += `<tr class="sec"><td colspan="4">Totals</td></tr>`;
    rows += `<tr class="net"><td>Net profit</td>${cols.map((m) => { if (!m) return '<td><span class="na">n/a</span></td>'; const n = sum(m, REV) + sum(m, EXP); return `<td><b class="${n >= 0 ? 'pos' : 'neg'}">${n < 0 ? '−' : ''}${money(Math.abs(n))}</b></td>`; }).join('')}</tr>`;
    rows += `<tr><td>Cash in the bank</td><td><b>${money(g.money)}</b></td><td colspan="2"></td></tr>`;
    return `<table class="fin fin3">${head}${rows}</table>`;
  }

  // Quarterly property tax: a pop-up that stays until the bill is paid.
  showTaxes() {
    const g = this.game, t = g?.taxDue;
    if (!t) return;
    this.openModal(`<div class="tax">
        <div class="tax-seal">TAX</div>
        <h2>Quarterly property tax</h2>
        <p class="tagline">Sky City bills every tower ${+(TAX.rate * 100).toFixed(2)}% of its value each quarter.</p>
        <div class="kv"><span>Tower value</span><b>${money(t.value)}</b></div>
        <div class="kv"><span>Tax due (Q${t.quarter})</span><b class="tax-amt">${money(t.amount)}</b></div>
        <div class="kv"><span>Funds after paying</span><b style="color:${g.money - t.amount < 0 ? 'var(--bad)' : 'var(--good)'}">${money(g.money - t.amount)}</b></div>
        ${g.money - t.amount < 0 ? `<p class="sub" style="color:var(--bad)">This will put you in the red. You'll have ${GRACE_DAYS} days to get back above $0.</p>` : ''}
        <div class="row" style="justify-content:flex-end"><button class="btn primary" data-a="pay">Pay ${money(t.amount)}</button></div>
      </div>`, 'tax-modal');
    $('#modal .modal-body').onclick = (e) => {
      if (!e.target.closest('[data-a=pay]') || !g.taxDue) return;
      g.spend('taxes', g.taxDue.amount);
      this.toast({ msg: `Property tax paid: ${money(g.taxDue.amount)}.`, tone: 'info' });
      g.taxDue = null;
      this.closeModal();
    };
  }

  // Bankrupt: the Mayor shows up to take the keys.
  showGameOver() {
    const g = this.game;
    if (!g) return;
    this.app.setSpeed?.(0);
    this.openModal(`<div class="mayor-card">
        <img class="mayor-photo" src="assets/mayor.svg" alt="Mayor Chip Goldsworth, grinning">
        <div class="mayor-talk">
          <div class="mayor-name"><b>Mayor Chip Goldsworth</b><span>Office of the Mayor · Sky City</span></div>
          <div class="mayor-bubble">
            <p><b>${esc(g.towerName || 'Your tower')}</b> spent ${GRACE_DAYS} days in the red, and Sky City doesn't do red.</p>
            <p>Better luck next time, Developer! Don't you worry about a thing: I've got a couple of guys who can handle this operation moving forward.</p>
            <p class="mayor-signoff">No hard feelings!</p>
          </div>
          <div class="row"><button class="btn" data-a="load">Load a save</button><button class="btn primary" data-a="menu">Main menu</button></div>
        </div>
      </div>`, 'mayor gameover');
    $('#modal .modal-body').onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'menu') this.app.exitToMenu();
      if (a === 'load') this.showLoad();
    };
  }

  // Developer commands (Shift+X): a small type box at the bottom of the screen. Enter runs, Esc closes.
  showDevConsole() {
    let box = document.getElementById('devcon');
    if (!box) {
      box = document.createElement('div'); box.id = 'devcon';
      box.innerHTML = `<span class="dc-prompt">&gt;</span><input id="dc-in" spellcheck="false" autocomplete="off" placeholder="Developer command" aria-label="Developer command"><span class="dc-out"></span>`;
      document.body.appendChild(box);
      const input = box.querySelector('#dc-in'), out = box.querySelector('.dc-out');
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { box.classList.add('hidden'); input.blur(); return; }
        if (e.key !== 'Enter') return;
        const res = this.runDevCommand(input.value.trim());
        out.textContent = res.msg; out.className = 'dc-out ' + (res.ok ? 'ok' : 'bad');
        input.value = '';
      });
      input.addEventListener('blur', () => setTimeout(() => box.classList.add('hidden'), 150));
    }
    box.classList.remove('hidden');
    box.querySelector('.dc-out').textContent = '';
    box.querySelector('#dc-in').focus();
  }

  runDevCommand(cmd) {
    const g = this.game;
    if (!g) return { ok: false, msg: 'No game running' };
    const fn = DEV_COMMANDS[cmd.toUpperCase()];
    if (!fn) return { ok: false, msg: cmd ? `Unknown command: ${cmd}` : '' };
    return { ok: true, msg: fn(g, this) };
  }

  // Skills: tower-wide upgrades bought with skill points. None at Tier 1; more appear as the tower climbs.
  showSkills() {
    const g = this.game;
    if (!g) return;
    const pts = g.points || 0;
    const open = SKILLS.filter((k) => k.tier <= g.tier);
    const tiles = open.map((k) => {
      const own = hasSkill(g, k.id), afford = pts >= k.cost;
      return `<div class="skill ${own ? 'owned' : ''}">
        <div class="sk-icon">${SKILL_ICONS[k.icon] || ''}</div>
        <b>${esc(k.name)}</b><p>${esc(k.desc)}</p>
        <div class="sk-foot"><span class="sk-cost">${k.cost.toLocaleString('en-US')} pts</span>
        ${own ? '<span class="sk-owned">✓ Owned</span>' : `<button class="btn ${afford ? 'primary' : ''}" data-sk="${k.id}" ${afford ? '' : 'disabled'}>${afford ? 'Unlock' : 'Not enough points'}</button>`}</div>
      </div>`;
    }).join('');
    const next = SKILLS.filter((k) => k.tier > g.tier).reduce((t, k) => Math.min(t, k.tier), Infinity);
    this.openModal(`<div class="skills-head"><h2>Skills</h2><span class="sk-points">${pts.toLocaleString('en-US')} points</span></div>
      ${open.length ? `<div class="skills">${tiles}</div>` : `<p class="tagline">No skills are available at Tier ${g.tier}. Reach Tier ${next} to unlock your first upgrades.</p>`}
      ${open.length && next < Infinity ? `<p class="sub" style="margin-top:10px">More skills unlock at Tier ${next}.</p>` : ''}
      <div class="row" style="justify-content:flex-end"><button class="btn" data-a="close">Close</button></div>`, 'skills-modal');
    $('#modal .modal-body').onclick = (e) => {
      if (e.target.closest('[data-a=close]')) { this.closeModal(); return; }
      const b = e.target.closest('[data-sk]');
      if (!b) return;
      const k = SKILLS.find((x) => x.id === b.dataset.sk);
      if (!k || hasSkill(g, k.id) || (g.points || 0) < k.cost || k.tier > g.tier) return;
      g.points -= k.cost;
      (g.skills ||= {})[k.id] = true;
      this.toast({ msg: `${k.name} unlocked!`, tone: 'good' });
      this.showSkills();
    };
  }

  // Satisfaction panel: homes, hotel rooms and offices, each with what is lifting and dragging its satisfaction.
  showSatisfaction(view = 'today') {
    const g = this.game;
    if (!g) return;
    const render = () => {
      const y = g.satYesterday, past = view === 'yesterday';
      const tabs = `<div class="fin-tabs sat-tabs"><button data-view="today" class="${past ? '' : 'on'}">Today</button><button data-view="yesterday" class="${past ? 'on' : ''}">Yesterday</button></div>`;
      if (past && !y) return `${tabs}<p class="sub" style="margin:20px 0">Yesterday's figures appear after the first midnight.</p>`;
      const b = past ? y.sat : satBreakdown(g), shops = past ? y.commerce : commerceBreakdown(g), tower = past ? y.tower : g.avgSat ?? 70;
      const max = Math.max(10, ...Object.values(b).flatMap((c) => [...c.pos, ...c.neg].map(([, v]) => v)));
      const fx = (cls, sign) => ([r, v]) => `<div class="sat-fx ${cls}"><span>${esc(r)}</span><i style="width:${Math.max(4, (v / max) * 100)}%"></i><b>${sign}${v < 9.95 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)}</b></div>`;
      const cards = Object.values(b).map((c) => {
        const col = c.avg == null ? 'var(--muted)' : c.avg >= 70 ? '#5fd39a' : c.avg >= 50 ? '#ffd36b' : '#ff8a80';
        return `<div class="sat-cat">
          <h4><span>${c.icon} ${c.label}</span><b style="color:${col}">${c.avg == null ? '—' : Math.round(c.avg) + '%'}</b></h4>
          <div class="sat-n">${c.n ? `${c.n} ${c.kind === 'hotel' ? 'room' : c.kind === 'office' ? 'leased office' : 'occupied home'}${c.n === 1 ? '' : 's'}` : 'None yet'}</div>
          ${c.avg == null ? '' : `<div class="meter"><i style="width:${c.avg}%;background:${col}"></i></div>`}
          ${c.n ? `<h6>Lifting it</h6>${c.pos.length ? c.pos.map(fx('pos', '+')).join('') : '<div class="sat-none">Nothing yet</div>'}
          <h6>Dragging it down</h6>${c.neg.length ? c.neg.map(fx('neg', '−')).join('') : '<div class="sat-none">Nothing: well done</div>'}` : ''}
        </div>`;
      }).join('');
      const line = (c) => {
        const pct = c.cap ? Math.min(100, (c.served / c.cap) * 100) : 0, col = !c.n ? 'var(--muted)' : pct >= 100 ? '#ff8a80' : pct >= 75 ? '#ffd36b' : '#5fd39a';
        const tag = (cls, sign) => ([r]) => `<div class="sat-tag ${cls}">${sign} ${esc(r)}</div>`;
        return `<div class="sat-shop">
          <div class="sat-shop-h"><span>${c.icon} ${c.label}${c.n ? ` <em>×${c.n}</em>` : ''}</span><b style="color:${col}">${c.n ? `${c.served} / ${c.cap}` : '—'}</b></div>
          ${c.n ? `<div class="meter"><i style="width:${pct}%;background:${col}"></i></div>
          ${[...c.neg.map(tag('neg', '−')), ...c.pos.map(tag('pos', '+'))].join('') || '<div class="sat-none">No issues</div>'}` : '<div class="sat-none">None built</div>'}
        </div>`;
      };
      const commerce = `<div class="sat-cat">
          <h4><span>🛍️ Commerce</span></h4>
          <div class="sat-n">Customers served ${past ? 'yesterday' : 'today'} / daily capacity</div>
          ${shops.map(line).join('')}
        </div>`;
      const empty = !past && ![...g.entities.values()].some((e) => e.satNeg);
      return `${tabs}<div class="sat-when">${past ? `End of ${DAY_NAMES[((y.day % 7) + 7) % 7]} ${MONTH_NAMES[Math.floor(y.day / MONTH_DAYS) % 12]} ${(y.day % MONTH_DAYS) + 1} · tower ${Math.round(tower)}%` : `Live · tower ${Math.round(tower)}%`}</div>
        <div class="sat-cats">${cards}${commerce}</div>${empty ? '<p class="sub" style="margin-top:8px">The breakdown fills in after the next game hour.</p>' : ''}`;
    };
    clearInterval(this._satTimer);
    this.openModal(`<div class="skills-head"><h2>Satisfaction</h2><span class="sk-points" id="sat-tower">Tower ${Math.round(g.avgSat ?? 70)}%</span></div>
      <p class="tagline">Average points each effect adds or takes away per unit. Satisfaction drifts toward 92, minus elevator and commute stress, plus or minus these.</p>
      <div id="sat-live">${render()}</div><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn" data-a="close">Close</button></div>`, 'sat-modal');
    const refresh = () => {
      const el = document.getElementById('sat-live');
      if (!el || !this.game) { clearInterval(this._satTimer); return; }
      el.innerHTML = render();
      const t = document.getElementById('sat-tower'); if (t) t.textContent = `Tower ${Math.round(g.avgSat ?? 70)}%`;
    };
    this._satTimer = setInterval(refresh, 2000);
    $('#modal .modal-body').onclick = (e) => {
      if (e.target.closest('[data-a=close]')) { this.closeModal(); return; }
      const v = e.target.closest('[data-view]');
      if (v) { view = v.dataset.view; refresh(); }
    };
  }

  showFinance(tab = 'fin') {
    const g = this.game;
    const tabs = `<div class="fin-tabs"><button data-tab="fin" class="${tab === 'fin' ? 'on' : ''}">Finances</button><button data-tab="loans" class="${tab === 'loans' ? 'on' : ''}">Loans${g.loans?.length ? ' <span class="fin-dot"></span>' : ''}</button><button data-tab="marketing" class="${tab === 'marketing' ? 'on' : ''}">Marketing${Object.values(g.marketing || {}).some(Boolean) ? ' <span class="fin-dot"></span>' : ''}</button></div>`;
    clearInterval(this._finTimer);
    if (tab === 'marketing') {
      this.openModal(`${tabs}${this.marketingTab()}<div class="row" style="margin-top:16px"><button class="btn primary" data-a="close">Close</button></div>`, 'fin-modal');
    } else if (tab === 'loans') {
      this.openModal(`${tabs}${this.loansTab()}<div class="row" style="margin-top:16px"><button class="btn primary" data-a="close">Close</button></div>`, 'fin-modal');
    } else {
      const hist = g.history.slice(-30);
      const max = Math.max(1, ...hist.map((h) => Math.abs(h.profit)));
      const spark = hist.map((h) => `<i class="${h.profit < 0 ? 'n' : ''}" style="height:${(Math.abs(h.profit) / max) * 100}%" title="Day ${h.day + 1}: ${money(h.profit)}"></i>`).join('');
      const y = g.stats.yesterday;
      const tax = taxEstimate(g);
      const head = `<div class="bank-head tower-head">${TOWER_LOGO}<div class="bank-name"><small>Financial statements</small><b>${esc(g.towerName || 'Your tower')}</b><span>${'★'.repeat(Math.min(5, g.tier))}${'☆'.repeat(Math.max(0, 5 - g.tier))} · Tier ${g.tier}: ${esc(TIERS[g.tier]?.name || '')} · Day ${g.day + 1}</span></div></div>`;
      this.openModal(`${tabs}${head}
        <div id="fin-live">${this.financeTable()}</div>
        <h5 style="margin-top:18px;color:var(--muted);text-transform:uppercase;font-size:10px;letter-spacing:.1em">Daily profit, last ${hist.length || 0} days</h5>
        <div class="spark">${spark || '<span style="color:var(--muted)">No full days yet.</span>'}</div>
        <div class="kv"><span>Yesterday: avg elevator wait</span><b>${g.avgWaitYesterday().toFixed(1)} min</b></div>
        <div class="kv"><span>Yesterday: shop & café visits</span><b>${y.visits} (${y.turnedAway} turned away)</b></div>
        <div class="kv"><span>Yesterday: brownout minutes</span><b>${y.brownoutMin}</b></div>
        <div class="kv"><span>Market demand: office / residential / hotel / retail</span><b>${['office', 'residential', 'hotel', 'retail'].map((k) => Math.round(g.market[k] * 100) + '%').join(' / ')}</b></div>${g.counts?.ballroom ? `<div class="kv"><span>Ballrooms: hotel demand boost</span><b>+${Math.round((hotelBoost(g) - 1) * 100)}%</b></div>` : ''}
        <div class="kv fin-tax"><span>Property tax next quarter${tax ? ` (due end of day ${tax.day})` : ''}</span><b>${tax ? money(tax.amount) : `Starts at Tier ${TAX.fromTier}`}</b></div>
        <div class="row" style="margin-top:16px"><button class="btn primary" data-a="close">Close</button></div>`, 'fin-modal');
      this._finTimer = setInterval(() => {                       // keep this month's column live while open
        const el = document.getElementById('fin-live');
        if (!el || !this.game) { clearInterval(this._finTimer); return; }
        el.innerHTML = this.financeTable();
      }, 1000);
    }
    $('#modal .modal-body').onclick = (e) => {
      if (e.target.closest('[data-a=close]')) { this.closeModal(); return; }
      const t = e.target.closest('[data-tab]');
      if (t) { this.showFinance(t.dataset.tab); return; }
      const mk = e.target.closest('[data-mkt]');
      if (mk) {
        const k = mk.dataset.mkt, c = MARKETING[k];
        g.marketing = { ...(g.marketing || {}), [k]: !g.marketing?.[k] };
        this.toast({ msg: g.marketing[k] ? `${c.name} launched: +${Math.round(c.boost * 100)}% hotel demand for ${money(c.costPerDay)} a day.` : `${c.name} stopped.`, tone: g.marketing[k] ? 'good' : 'info' });
        this.showFinance('marketing');
        return;
      }
      const b = e.target.closest('[data-loan]');
      if (b && !b.disabled) {
        const [amt, mo] = b.dataset.loan.split(':').map(Number);
        const r = takeLoan(g, amt, mo);
        if (!r.ok) this.toast({ msg: r.reason, tone: 'bad' });
        this.showFinance('loans');
        return;
      }
      const po = e.target.closest('[data-payoff]');
      if (po) {
        const amt = +po.dataset.payoff, loan = g.loans?.find((l) => l.amount === amt);
        if (loan && g.money >= loan.remaining) payOffLoan(g, amt); else this.toast({ msg: 'Not enough money to pay it off.', tone: 'bad' });
        this.showFinance('loans');
      }
    };
  }

  // The Marketing tab: campaigns grouped by what they promote, each switched on/off and billed daily.
  marketingTab() {
    const g = this.game, on = (k) => !!g.marketing?.[k];
    const daily = Object.entries(MARKETING).reduce((n, [k, c]) => n + (on(k) ? c.costPerDay : 0), 0);
    const pct = (x) => `+${((x - 1) * 100).toFixed(1).replace(/\.0$/, '')}%`;
    const card = (k) => { const c = MARKETING[k]; return `<button class="mkt-card ${on(k) ? 'on' : ''}" data-mkt="${k}">
        <span class="mkt-icon">${c.icon}</span><span class="mkt-body"><b>${c.name}</b><small>${c.desc}</small></span>
        <span class="mkt-stats"><b>+${Math.round(c.boost * 100)}%</b><small>${money(c.costPerDay)}/day</small><span class="mkt-state">${on(k) ? '✓ Running' : 'Launch'}</span></span></button>`; };
    const sections = Object.entries(MARKETING_TARGETS).map(([t, info]) => {
      const keys = Object.keys(MARKETING).filter((k) => MARKETING[k].target === t);
      const boost = keys.reduce((m, k) => m * (on(k) ? 1 + MARKETING[k].boost : 1), 1);
      return `<h5 class="loan-h">${info.icon} ${info.label}${boost > 1 ? ` <span class="mkt-total">${pct(boost)} ${info.demand}</span>` : ''}</h5>
      <div class="mkt-row">${keys.map(card).join('')}</div>`;
    }).join('');
    return `<p class="tagline">Run campaigns to fill your tower. Each is billed every day it runs, and boosts to the same demand compound.</p>
      ${sections}
      <div class="kv fin-tax"><span>Running now</span><b>${daily ? `${money(daily)}/day` : 'No campaigns'}</b></div>`;
  }

  // The Loans tab: the active loan, or the four offers (from Tier 2).
  loansTab() {
    const g = this.game, day = Math.floor(g.tick / 1440);
    const bank = `<div class="bank-head">${BANK_LOGO}<div class="bank-name"><small>Sky City</small><b>National Bank</b><span>Est. 1902 · Building the skyline since day one</span></div></div>`;
    if (g.tier < LOANS.fromTier) return `${bank}<p class="tagline">We don't lend to unproven developers. Loans become available at Tier ${LOANS.fromTier}.</p>`;
    // Active loans first: one card each, with progress and an early payoff.
    const active = (g.loans || []).map((loan) => {
      const paid = loan.total - loan.remaining, nd = loan.nextDay - day;
      return `<div class="loan-active">
          <div class="loan-active-top"><div class="loan-big">${money(loan.amount)} <small>${loan.months} months · ${Math.round(loan.rate * 100)}% a year</small></div>
            <button class="btn" data-payoff="${loan.amount}" ${g.money >= loan.remaining ? '' : 'disabled'}>Pay off · ${money(loan.remaining)}</button></div>
          <div class="meter loan-meter"><i style="width:${(paid / loan.total) * 100}%"></i></div>
          <div class="loan-facts"><span><b>${money(loan.weekly)}</b>/week</span><span><b>${loan.paymentsLeft}</b> of ${loan.weeks} payments left</span><span>Next ${nd <= 0 ? '<b>tonight</b>' : `in <b>${nd}</b> day${nd === 1 ? '' : 's'}`}</span><span><b>${money(loan.remaining)}</b> owed</span></div>
        </div>`;
    }).join('');
    // One row per amount, with a button for each term; an amount already borrowed can't be taken again until repaid.
    const terms = loanTerms(g.tier);
    const rows = loanAmounts(g.tier).map((amt) => {
      const held = g.loans?.some((l) => l.amount === amt);
      return `<div class="loan-row ${held ? 'held' : ''}">
        <div class="loan-big">${money(amt)}${held ? '<span class="loan-held">Active</span>' : ''}</div>
        <div class="loan-btns">${terms.map((t) => { const q = loanQuote(amt, t.months); return `<button class="loan-btn" data-loan="${amt}:${t.months}" ${held ? 'disabled' : ''} title="${q.weeks} weekly payments of ${money(q.weekly)}: ${money(q.total)} in total, ${money(q.interest)} interest">
          <b>Borrow for ${t.months} months</b><span>${Math.round(t.rate * 100)}% a year · ${money(q.weekly)}/week</span></button>`; }).join('')}</div>
      </div>`;
    }).join('');
    const more = g.tier < 3 ? `<p class="sub" style="margin-top:12px">Tier 3 unlocks $250,000 and $500,000 loans and a 24-month term on every loan.</p>` : '';
    return `${bank}
      ${active ? `<h5 class="loan-h">Your loans</h5><div class="loan-actives">${active}</div><h5 class="loan-h">Borrow more</h5>` : ''}
      <p class="tagline">Borrow now, repay in equal weekly payments. The shorter the term, the higher the rate. One loan of each amount at a time.</p>
      <div class="loan-rows">${rows}</div>${more}`;
  }

  // Bomb threat: call the bomb squad, or rely on internal security to check the unit within 24 hours.
  showBombThreat() {
    const g = this.game, t = g.bombThreat;
    if (!t) return;
    const hasSec = !!g.counts.security, canPay = g.money >= BOMB.squadCost;
    this.openModal(`<h2 style="color:var(--bad)">⚠ Bomb threat</h2>
      <p>An anonymous caller says a device has been hidden in one of your rented units. It will go off in <b>24 hours</b>.</p>
      <div class="threat-opts">
        <button class="scn" data-r="squad" ${canPay ? '' : 'disabled'}><span class="tag">${money(BOMB.squadCost)}</span><b>Call the bomb squad</b><p>Specialists find and remove the device. Guaranteed, within the hour.</p></button>
        <button class="scn" data-r="security"><span class="tag">Free</span><b>Use internal security</b><p>${hasSec ? 'Your officers search the units. If they don\'t reach the right one within 24 hours, it detonates.' : 'You have no Security Office: nobody will search. The device will go off.'}</p></button>
      </div>
      <p class="sub" style="margin-top:10px">If it detonates, that unit and every space touching it are destroyed, and satisfaction across the tower is halved for 3 days.</p>`);
    $('#modal .modal-body').onclick = (e) => {
      const b = e.target.closest('[data-r]');
      if (!b || b.disabled) return;
      respondToThreat(this.game, b.dataset.r);
      this.closeModal();
    };
  }

  showLog() {
    const g = this.game;
    const items = [...g.notifications].reverse().map((n) => {
      const d = Math.floor(n.tick / 1440) + 1, m = n.tick % 1440;
      return `<div><small>Day ${d} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}</small>${esc(n.msg)}</div>`;
    }).join('');
    this.openModal(`<h2>Messages</h2><div class="log">${items || '<span style="color:var(--muted)">Nothing yet.</span>'}</div>
      <div class="row" style="margin-top:16px"><button class="btn primary" data-a="close">Close</button></div>`);
    $('#modal .modal-body').onclick = (e) => { if (e.target.closest('[data-a=close]')) this.closeModal(); };
  }

  // Rooms a tier opens up: those first buildable at this tier, plus (at Tier 2) everything in the sections that open then.
  static unlockedAt(tier) {
    const seen = new Set(), out = [];
    for (const [k, d] of Object.entries(ROOMS)) {
      if (d.variantOf || d.hidden) continue;
      const opens = d.tier === tier || (tier === 2 && d.tier < 2 && TIER2_CATEGORIES.has(d.cat));
      if (!opens) continue;
      const name = d.groupName || d.name;
      if (seen.has(name)) continue;
      seen.add(name); out.push([k, name, d.cat]);
    }
    return out;
  }

  // A big centred banner for each new tier, with picture tiles of the rooms it unlocks.
  showTierUp(tier) {
    const t = TIERS[tier], prev = TIERS[tier - 1];
    if (!t) return;
    const rooms = UI.unlockedAt(tier);
    const extras = [];
    if (prev && t.maxFloor > prev.maxFloor) extras.push(`Build up to floor ${t.maxFloor}`);
    if (prev && t.minFloor < prev.minFloor) extras.push(`Dig down to B${-t.minFloor}`);
    if (tier === 2) extras.push('New build sections: ' + CATEGORIES.filter((c) => TIER2_CATEGORIES.has(c)).join(', '));
    const tiles = rooms.map(([k, name, cat]) => `<div class="tu-room"><canvas width="200" height="120" data-tile="${k}"></canvas><b>${esc(name)}</b><span>${esc(cat)}</span></div>`).join('');
    this.openModal(`<div class="tu-burst" aria-hidden="true"></div>
      <div class="tu-stars">${'★'.repeat(Math.min(5, tier))}${'☆'.repeat(Math.max(0, 5 - tier))}</div>
      <h1>Congratulations!</h1>
      <p class="tu-sub">Your tower reached <b>Tier ${tier}: ${esc(t.name)}</b></p>
      ${TIER_GIFTS[tier] ? `<div class="tu-gift"><span>Cash gift</span><b>+${money(TIER_GIFTS[tier])}</b></div>` : ''}
      ${extras.length ? `<ul class="tu-extras">${extras.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${rooms.length ? `<h3>Now unlocked</h3><div class="tu-rooms">${tiles}</div>` : ''}
      <div class="row" style="justify-content:center"><button class="btn primary" data-a="ok">Keep building</button></div>`, 'tierup');
    for (const c of document.querySelectorAll('#modal canvas[data-tile]')) drawTilePreview(c, c.dataset.tile);
    $('#modal .modal-body').onclick = (e) => { if (e.target.closest('[data-a=ok]')) { if (tier === TAX.fromTier) this.showMayorTaxes(); else this.closeModal(); } };
  }

  // The Mayor of Sky City greets every new developer (new games only, not the demo).
  // Free Build: name the tower before breaking ground (a random name is filled in; the dice shuffle it).
  showNameTower(difficulty) {
    const start = randomTowerName();
    let theme = 'city';
    this.openModal(`<div class="name-tower">
        <h2>Name your tower</h2>
        <p class="tagline">Every great skyline starts with a name. You can change it later by clicking it in the top bar.</p>
        <div class="nt-row">
          <input id="nt-input" maxlength="28" spellcheck="false" autocomplete="off" value="${esc(start)}" aria-label="Tower name">
          <button class="btn" data-a="dice" title="Shuffle the name" aria-label="Shuffle the name">🎲</button>
        </div>
        <h3 class="nt-h">Choose a backdrop</h3>
        <div class="themes">${Object.entries(THEMES).map(([k, t]) => `<button class="theme-tile ${k === theme ? 'on' : ''}" data-theme="${k}">
          <canvas width="240" height="120" data-preview="${k}"></canvas><b>${esc(t.name)}</b><span>${esc(t.desc)}</span></button>`).join('')}</div>
        <div class="row"><button class="btn" data-a="back">Back</button><button class="btn primary" data-a="go">Break ground</button></div>
      </div>`, 'name-modal');
    for (const c of document.querySelectorAll('#modal canvas[data-preview]')) paintThemePreview(c, c.dataset.preview);
    const input = $('#nt-input');
    input.focus(); input.select();
    const go = () => { const name = input.value.trim().slice(0, 28) || start; this.closeModal(); this.app.newGame('sandbox', false, difficulty, name, theme); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); e.stopPropagation(); });
    $('#modal .modal-body').onclick = (e) => {
      const tt = e.target.closest('[data-theme]');
      if (tt) { theme = tt.dataset.theme; for (const b of document.querySelectorAll('#modal [data-theme]')) b.classList.toggle('on', b === tt); return; }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'dice') { input.value = randomTowerName(input.value); input.focus(); input.select(); }
      if (a === 'back') this.showStart('sandbox');
      if (a === 'go') go();
    };
  }

  showMayorWelcome() {
    // Two messages: the welcome, then a pointer to the Skills menu (highlighted while it's on screen).
    const pages = [
      { body: `<p>Welcome, Developer! We're <em>so</em> excited to have you in our city.</p>
            <p>Sky City is bursting at the seams, so you'd better get moving! But don't forget: our world-class city has high expectations, and it isn't forgiving to those who don't understand that.</p>
            <p class="mayor-signoff">Talk to you soon!</p>`, btn: 'Next' },
      { body: `<p>Oh, I almost forgot! As you build and expand your tower and keep your tenants and visitors happy, you'll earn <b>points</b>.</p>
            <p>You can spend those points on upgrades in the <b>Skills</b> menu, up there in the top right.</p>
            <p class="mayor-signoff">Good luck!</p>`, btn: "Let's build!", skills: true },
    ];
    const show = (i) => {
      const p = pages[i];
      this.openModal(`<div class="mayor-card">
          <img class="mayor-photo" src="assets/mayor.svg" alt="Mayor Chip Goldsworth, beaming, with a thumbs up">
          <div class="mayor-talk">
            <div class="mayor-name"><b>Mayor Chip Goldsworth</b><span>Office of the Mayor · Sky City</span></div>
            <div class="mayor-bubble">${p.body}</div>
            <div class="row"><span class="mayor-step">${i + 1} / ${pages.length}</span><button class="btn primary" data-a="ok">${p.btn}</button></div>
          </div>
        </div>`, 'mayor');
      document.body.classList.toggle('spot-skills', !!p.skills);
      $('#modal .modal-body').onclick = (e) => {
        if (!e.target.closest('[data-a=ok]')) return;
        if (i + 1 < pages.length) show(i + 1);
        else { document.body.classList.remove('spot-skills'); this.closeModal(); }
      };
    };
    show(0);
  }

  // Cynthia, Director of the Economic Development Board: her growth challenge (offer, acceptance, outcome).
  showCynthia(type) {
    const g = this.game;
    if (!g) return;
    const C = CHALLENGE, card = (body, buttons) => `<div class="mayor-card cynthia">
        <img class="mayor-photo" src="assets/cynthia.svg" alt="Cynthia, Director of the Economic Development Board, holding a tablet with a growth chart">
        <div class="mayor-talk">
          <div class="mayor-name"><b>Cynthia</b><span>Director · Sky City Economic Development Board</span></div>
          <div class="mayor-bubble">${body}</div>
          <div class="row">${buttons}</div>
        </div>
      </div>`;
    const done = () => { g.cynthiaMsg = null; this.closeModal(); };
    const terms = `Accept either one and I'll pay you a <b>${Math.round(C.startBonus * 100)}% starting bonus (${money(C.cash * C.startBonus)})</b> on the spot. Do it within <b>${C.days} days</b> and you'll receive a bonus <b>${C.points.toLocaleString('en-US')} points</b> and <b>${money(C.cash)}</b>. Fail, and you lose <b>${money(C.failCost)}</b> and <b>${C.failSat}% satisfaction for one week</b>.`;
    if (type === 'offer') {
      this.openModal(card(`<p>Hi there! It's my job to stimulate growth in our bustling city, and I have a proposal, should you accept…</p>
        <div class="cy-opts">
          <button class="cy-opt" data-c="offices"><b>1 · Grow our corporate talent pool</b><span>Build ${C.target} new offices.</span></button>
          <button class="cy-opt" data-c="hotel"><b>2 · Tourism expansion</b><span>Build ${C.target} new hotel rooms.</span></button>
        </div>
        <p class="cy-terms">${terms}</p>`, `<button class="btn" data-c="decline">No thanks</button>`), 'mayor');
      $('#modal .modal-body').onclick = (e) => {
        const c = e.target.closest('[data-c]')?.dataset.c;
        if (!c) return;
        if (c === 'decline') { declineChallenge(g); this.toast({ msg: 'You declined the Development Board\'s challenge.', tone: 'info' }); done(); return; }
        acceptChallenge(g, c);
        g.cynthiaMsg = 'accepted';
        this.showCynthia('accepted');
      };
      return;
    }
    const msgs = {
      accepted: [`<p>Great! I'm so glad you're looking out for this city as much as I am. Your <b>${money(C.cash * C.startBonus)}</b> starting bonus is already in your account.</p><p>I've already told all of my contacts that you'll have this done in no time. You'd better not make me look like a fool.</p><p class="mayor-signoff">Thanks!</p>`, "I won't let you down"],
      won: [`<p>You did it! My contacts are thrilled, and so am I.</p><p>The Board has approved your bonus: <b>${C.points.toLocaleString('en-US')} points</b> and <b>${money(C.cash)}</b>.</p><p class="mayor-signoff">Pleasure doing business with you!</p>`, 'Thank you'],
      failed: [`<p>Well. I told everyone you'd deliver, and you didn't.</p><p>The Board is fining you <b>${money(C.failCost)}</b>, and word has spread: your tenants are ${C.failSat}% less satisfied for a week.</p><p class="mayor-signoff">Don't make me regret trusting you again.</p>`, 'Understood'],
    };
    const [body, btn] = msgs[type] || msgs.accepted;
    this.openModal(card(body, `<button class="btn primary" data-c="ok">${btn}</button>`), 'mayor');
    $('#modal .modal-body').onclick = (e) => { if (e.target.closest('[data-c=ok]')) done(); };
  }

  // The Mayor's gifts: "TIF" money at 50 hotel rooms, a community-safety cut at 30 offices. Paid as the message opens.
  showMayorGift(id) {
    const g = this.game, gift = MAYOR_GIFTS[id];
    if (!gift) return;
    if (payMayorGift(g, id)) {
      if (gift.cash) this.toast({ msg: `+${money(gift.cash)} ${gift.who === 'cynthia' ? 'from Cynthia' : "wired from the Mayor's office"}.`, tone: 'good' });
      if (gift.unlock) { this.toast({ msg: `New in the ${menuGroupOf(ROOMS[gift.unlock]) === 'bar' ? 'Bars & Gaming' : ROOMS[gift.unlock].cat} menu: ${ROOMS[gift.unlock].name}.`, tone: 'good' }); this.buildPalette(); this.renderCategory?.(); }
    }
    const say = {
      casino: [`<p>Cha-ching! Have I got a money-making idea for you.</p>
            <p>My friends on the city council just passed an ordinance to allow a couple of slot machines in our city. I've convinced them we can compete with Vegas if we play our cards right… get it?</p>
            <p>Well, I've unlocked a new room in your <b>Bars &amp; Gaming</b> menu if you're interested: the <b>Gambling Den</b>. It may increase crime just a tad, but nothing your security can't handle… right? If you decide to build the room, which I just know you will, the EDC would be glad to reimburse you for half.</p>`, "I'm all in"],
      ballroom: [`<p>Well, isn't that fancy!</p>
            <p>Your new Ballroom is the talk of the town, and we want to hold our next <b>State of the City</b> there. My assistant is wiring the deposit now: <b>${money(gift.cash)}</b>.</p>
            <p class="mayor-signoff">Save me a seat up front!</p>`, "We'd be honored"],
      meetup: [`<p>Hey there! I completely forgot to book a space for today's <b>Women on the Move</b> meeting, so I told everyone you'd be fine with us meeting in your lobby for drinks and light snacks at 2pm.</p>
            <p>I knew you wouldn't mind! Here's a little something for your trouble, and an advance for next time: <b>${money(gift.cash)}</b>.</p>`, 'Happy to help'],
      tif: [`<p>That hotel is looking rather sharp!</p>
            <p>We have some unused TIF funds available in your area for infrastructure and… whatever. I've told my assistant to wire you <b>${money(gift.cash)}</b> right away.</p>
            <p class="mayor-signoff">But let's keep this between us for the time being. 😉</p>`, 'My lips are sealed'],
      safety: [`<p>It's your pal here! All of these new offices mean LOTS of new tax revenue for Sky City!</p>
            <p>This neighborhood used to be blighted, but projects like yours have really turned this place around. It appears we've overfunded our neighborhood watch and community safety programs, so I've told my assistant to wire you a cut of the excess: <b>${money(gift.cash)}</b>.</p>
            <p>Just make sure to tell anyone who asks that you used it to hire more security.</p>
            <p class="mayor-signoff">I look forward to your vote in the next election cycle!</p>`, 'You can count on me'],
    }[id];
    const cy = gift.who === 'cynthia';
    this.openModal(`<div class="mayor-card ${cy ? 'cynthia' : ''}">
        <img class="mayor-photo" src="assets/${cy ? 'cynthia' : 'mayor'}.svg" alt="${cy ? 'Cynthia, Director of the Economic Development Board' : 'Mayor Chip Goldsworth, beaming, with a thumbs up'}">
        <div class="mayor-talk">
          <div class="mayor-name">${cy ? '<b>Cynthia</b><span>Director · Sky City Economic Development Board</span>' : '<b>Mayor Chip Goldsworth</b><span>Office of the Mayor · Sky City</span>'}</div>
          <div class="mayor-bubble">${say[0]}</div>
          <div class="row"><button class="btn primary" data-a="ok">${say[1]}</button></div>
        </div>
      </div>`, 'mayor');
    $('#modal .modal-body').onclick = (e) => { if (e.target.closest('[data-a=ok]')) this.closeModal(); };
  }
  showMayorTif() { this.showMayorGift('tif'); }

  // After the Tier 2 banner: the Mayor drops by to announce property taxes.
  showMayorTaxes() {
    this.openModal(`<div class="mayor-card">
        <img class="mayor-photo" src="assets/mayor.svg" alt="Mayor Chip Goldsworth, beaming, with a thumbs up">
        <div class="mayor-talk">
          <div class="mayor-name"><b>Mayor Chip Goldsworth</b><span>Office of the Mayor · Sky City</span></div>
          <div class="mayor-bubble">
            <p>Congratulations! I honestly didn't think you'd make it this far.</p>
            <p>Don't forget: now that you're established, we're going to have to start collecting taxes on this beautiful building. Taxes are now due at the end of each quarter: <b>${+(TAX.rate * 100).toFixed(2)}% of your building's value</b>.</p>
            <p class="mayor-signoff">Keep up the good work!</p>
          </div>
          <div class="row"><button class="btn primary" data-a="ok">Understood</button></div>
        </div>
      </div>`, 'mayor');
    $('#modal .modal-body').onclick = (e) => { if (e.target.closest('[data-a=ok]')) this.closeModal(); };
  }

  showWin() {
    const g = this.game;
    this.openModal(`<h1 style="font-size:24px">Scenario complete</h1><p class="tagline">${esc(g.scenario.name)}, finished on day ${g.day + 1} with ${g.population()} people and ${money(g.money)} in the bank.</p>
      <div class="row"><button class="btn primary" data-a="keep">Keep building</button><button class="btn" data-a="menu">Main menu</button></div>`);
    $('#modal .modal-body').onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'keep') this.closeModal();
      if (a === 'menu') this.app.exitToMenu();
    };
  }
}
