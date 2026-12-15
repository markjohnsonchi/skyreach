// Canvas renderer: sky, skyline, the cut-away tower, people, overlays and build previews.
import { landStep, FLIPPABLE, telecomRackCount, needsMaintenance, UNIT_W as U, FLOOR_H as H, ROOMS, TICKS_PER_DAY, TIERS, isShaft, STALL_W, stallsOf, PEDESTRIAN, LAND, groupOf, WAIT_WARN, WAIT_BAD, shuttleLevel } from './config.js';
import { solarExposed, mailAssignments } from './economy.js';
import { waitingCount, capacityOf, canStop } from './transit.js';
import { Rng } from './rng.js';
import { landCost } from './world.js';
import { themeOf, skyAt as themeSky, makeBackdrop, drawBackdrop, drawStreetProps } from './themes.js';
import { CC_PITCH, SCALE, roomSprite, roomSpriteAt, spriteFrame, spriteStats, drawPerson, drawSeated, drawShuttleBus, drawMetroTrain, dirtPattern, shade, drawCarRear, telecomRacks } from './sprites.js';

const AGENT_COLORS = { worker: '#2f6fe4', resident: '#e07a2f', guest: '#9c5ce0', visitor: '#21a36b', mechanic: '#e8c02a', housekeeper: '#5fd3c0', security: '#1d3557', vip: '#ffd700' };

function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mix(a, b, t) {
  const A = hex(a), B = hex(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}
export function daylight(m) {
  const h = m / 60;
  if (h < 5.5 || h > 20.5) return 0;
  if (h < 7) return (h - 5.5) / 1.5;
  if (h > 19) return (20.5 - h) / 1.5;
  return 1;
}
function isOpenNow(game, def) {
  if (!def.open) return true;
  const h = game.minuteOfDay / 60;
  return h >= def.open[0] && h < def.open[1];
}
const satColor = (s) => `hsl(${Math.round(Math.max(0, Math.min(100, s)) * 1.2)},70%,48%)`;

// Desk seats for each office design (positions relative to the room, matching the sprite art):
// where a worker sits, which way they face, and where their screen is.
const seatCache = new Map();
function officeSeats(room) {
  const look = room.type === 'cowork' ? 'cw' : room.type === 'callcenter' ? 'cc' : (room.look ?? room.id % 3) % 4, W = room.w * U, key = `${room.type}|${look}|${W}`;
  if (seatCache.has(key)) return seatCache.get(key);
  const seats = [], big = W >= 96;
  if (look === 'cw') for (let x = 6; x < W - 30; x += 12) seats.push({ x: x + 9.2, facing: -1, mon: [x + 2.5, 15.5, 5, 2] });
  else if (look === 'cc') for (let x = 3.6; x + 9.4 <= W - 3; x += CC_PITCH) seats.push({ x: x + 7.6, facing: -1, mon: [x + 1, 14.7, 4, 2.6] });
  else if (look === 3) { const end = W - (big ? 24 : 20) - (big ? 14 : 6); for (let x = 4; x + 15 <= end; x += 17) seats.push({ x: x + 13.5, facing: -1, mon: [x + 2.4, 13.3, 5.2, 3.6] }); }
  else if (look === 1) { const end = W - (big ? 14 : 8); for (let x = 7; x + 6 <= end - 2; x += 10) seats.push({ x: x - 0.6, facing: 1, mon: [x + 0.8, 14.4, 3, 1.8] }); }
  else if (look === 2) { const end = big ? W - 22 : W - 10; for (let x = 3; x + 16 <= end; x += 18) seats.push({ x: x + 16.2, facing: -1, mon: [x + 2.5, 13.5, 5, 3.4] }); }
  else { const end = big ? W - 32 : W - 8; for (let x = 3; x + 16 <= end; x += 18) seats.push({ x: x + 16.5, facing: -1, mon: [x + 3.5, 13, 6, 4] }); }
  seatCache.set(key, seats);
  return seats;
}

// How a floor is signed in the building: L for the street lobby, B1, B2… below ground.
// Plant and utility rooms work without anyone walking to them.
const NO_ACCESS_NEEDED = new Set(['parking', 'ramp', 'battery', 'recycling', 'stairs', 'escalator', 'substation', 'pump', 'telecom', 'floor', 'solar', 'shuttle', 'hotelsign']);
const floorLabel = (f) => (f === 0 ? 'L' : f < 0 ? 'B' + -f : String(f));

// A red rounded badge with a white trash can: "this room needs housekeeping".
function drawCleanBadge(ctx, x, y, s) {
  const k = s / 16;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = 'rgba(200,30,30,0.95)';
  ctx.beginPath();
  ctx.moveTo(3, 0); ctx.lineTo(13, 0); ctx.quadraticCurveTo(16, 0, 16, 3); ctx.lineTo(16, 13); ctx.quadraticCurveTo(16, 16, 13, 16);
  ctx.lineTo(3, 16); ctx.quadraticCurveTo(0, 16, 0, 13); ctx.lineTo(0, 3); ctx.quadraticCurveTo(0, 0, 3, 0); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.fillRect(6.5, 2.6, 3, 1.1);                                                       // lid handle
  ctx.fillRect(3.6, 3.7, 8.8, 1.6);                                                     // lid
  ctx.beginPath(); ctx.moveTo(4.6, 6); ctx.lineTo(11.4, 6); ctx.lineTo(10.6, 13.6); ctx.lineTo(5.4, 13.6); ctx.closePath(); ctx.fill();   // tapered bin
  ctx.fillStyle = 'rgba(200,30,30,0.95)';
  for (const lx of [6.6, 8, 9.4]) ctx.fillRect(lx - 0.35, 7.4, 0.7, 4.8);              // ribs
  ctx.restore();
}

// Red badge with a white wrench: a rented unit maintenance hasn't visited for 14 days or more.
function drawWrenchBadge(ctx, x, y, s) {
  const k = s / 16;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = 'rgba(200,30,30,0.95)';
  ctx.beginPath();
  ctx.moveTo(3, 0); ctx.lineTo(13, 0); ctx.quadraticCurveTo(16, 0, 16, 3); ctx.lineTo(16, 13); ctx.quadraticCurveTo(16, 16, 13, 16);
  ctx.lineTo(3, 16); ctx.quadraticCurveTo(0, 16, 0, 13); ctx.lineTo(0, 3); ctx.quadraticCurveTo(0, 0, 3, 0); ctx.fill();
  ctx.translate(8, 8); ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = '#fff';
  ctx.fillRect(-1.1, -1, 2.2, 7.2);                                                     // handle
  ctx.beginPath(); ctx.arc(0, 6.6, 1.5, 0, Math.PI * 2); ctx.fill();                    // rounded end
  ctx.beginPath(); ctx.arc(0, -3.6, 3.2, 0, Math.PI * 2); ctx.fill();                   // open jaw head
  ctx.fillStyle = 'rgba(200,30,30,0.95)';
  ctx.fillRect(-1.15, -7.2, 2.3, 3.6);                                                  // the jaw's gap
  ctx.beginPath(); ctx.arc(0, 6.6, 0.55, 0, Math.PI * 2); ctx.fill();                   // hanging hole
  ctx.restore();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.overlay = 'none';
    this.ghost = null;
    this.selected = null;
    this.showGrid = false;
    this.cam = { x: 0, y: 0, zoom: 1.6 };
    const cr = new Rng(77);
    this.clouds = Array.from({ length: 9 }, () => ({ x: cr.next(), y: 0.1 + cr.next() * 0.5, s: 0.6 + cr.next() * 0.9, speed: 0.05 + cr.next() * 0.12 }));
    this.stars = Array.from({ length: 120 }, (_, i) => ({ x: (i * 97.13) % 1, y: ((i * 57.31) % 1) * 0.6, r: (i % 3) * 0.4 + 0.4 }));
    this.resize();
  }

  setGame(game) {
    this.game = game;
    this.cam.x = (game.lotWidth * U) / 2;
    this.cam.y = -H * 6;
    this.cam.zoom = Math.min(2, Math.max(0.6, (this.w * 0.8) / (game.lotWidth * U)));
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = this.canvas.getBoundingClientRect();
    this.w = r.width; this.h = r.height; this.dpr = dpr;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
  }

  // Where a shaft paints a floor's number on its landing doors (world units); null when zoomed too far out to show it.
  shaftLabel(s, f) {
    if (this.cam.zoom * H < 18) return null;
    const x = s.x * U, w = s.w * U, label = floorLabel(f), fy = -(f + 1) * H;
    return { label, cx: x + w / 2, cy: fy + 7 + (H - 10) * 0.42, fs: Math.min(w * (label.length > 2 ? 0.3 : 0.4), 9), w };
  }

  toWorld(sx, sy) {
    const z = this.cam.zoom;
    return { x: (sx - this.w / 2) / z + this.cam.x, y: (sy - this.h / 2) / z + this.cam.y };
  }

  cellAt(sx, sy) {
    const p = this.toWorld(sx, sy);
    return { ux: Math.floor(p.x / U), fx: p.x / U, floor: Math.floor(-p.y / H) };
  }

  // Closed shops pull a shutter across the shopfront: one of three styles, fixed per shop.
  //  0: a perforated metal roll-down grille   1: a framed glass storefront with double doors
  //  2: folding clear polycarbonate panels in aluminium frames
  drawShopShutter(x, y, w, id, night) {
    const { ctx } = this, top = y + 2.6, bot = y + 24.5, h = bot - top, style = id % 3;
    const lg = (x0, y0, x1, y1, stops) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([k, c]) => g.addColorStop(k, c)); return g; };
    if (style === 0) {
      ctx.fillStyle = 'rgba(20,22,26,0.55)'; ctx.fillRect(x, top, w, h);                                   // dim interior through the holes
      for (let yy = top + 2.4; yy < bot - 0.6; yy += 1.3) {
        ctx.fillStyle = lg(0, yy, 0, yy + 1.1, [[0, '#c9ced4'], [0.5, '#9aa1a9'], [1, '#6f767e']]); ctx.fillRect(x + 0.6, yy, w - 1.2, 1.1);
        ctx.fillStyle = 'rgba(20,22,26,0.75)'; for (let hx = x + 1.4 + ((yy * 3) % 1.2); hx < x + w - 1.4; hx += 1.6) ctx.fillRect(hx, yy + 0.4, 0.7, 0.3);   // perforations
      }
      ctx.fillStyle = lg(0, top, 0, top + 2.4, [[0, '#8a9198'], [1, '#5d646b']]); ctx.fillRect(x, top, w, 2.4);    // roller housing
      ctx.fillStyle = '#4a5057'; ctx.fillRect(x, top + 2.2, w, 0.3);
      ctx.fillStyle = '#5d646b'; ctx.fillRect(x, top, 0.7, h); ctx.fillRect(x + w - 0.7, top, 0.7, h);       // side guides
      ctx.fillStyle = lg(0, bot - 1.2, 0, bot, [[0, '#7f868e'], [1, '#4a5057']]); ctx.fillRect(x + 0.6, bot - 1.2, w - 1.2, 1.2);   // bottom bar
      ctx.fillStyle = '#c9a24a'; ctx.fillRect(x + w / 2 - 0.6, bot - 1.6, 1.2, 1); ctx.fillStyle = '#2b2b2b'; ctx.fillRect(x + w / 2 - 0.15, bot - 1.3, 0.3, 0.5);   // padlock
    } else if (style === 1) {
      const fr = '#2b2e34', tr = top + 5;
      ctx.fillStyle = night ? 'rgba(150,170,190,0.38)' : 'rgba(210,225,235,0.42)'; ctx.fillRect(x, top, w, h);
      ctx.fillStyle = fr; ctx.fillRect(x, top, w, 0.8); ctx.fillRect(x, tr, w, 0.6); ctx.fillRect(x, top, 0.8, h); ctx.fillRect(x + w - 0.8, top, 0.8, h); ctx.fillRect(x, bot - 0.6, w, 0.6);
      ctx.fillRect(x + w / 2 - 0.3, top, 0.6, tr - top);                                                   // transom mullion
      const panes = Math.max(3, Math.round(w / 16)) | 1, pw = w / panes;
      for (let i = 1; i < panes; i++) { ctx.fillStyle = fr; ctx.fillRect(x + i * pw - 0.25, tr, 0.5, bot - tr); }
      const mid = Math.floor(panes / 2);
      ctx.fillStyle = '#c9ced6'; ctx.fillRect(x + (mid + 0.5) * pw - 1.2, tr + (bot - tr) * 0.42, 0.35, 3.4); ctx.fillRect(x + (mid + 0.5) * pw + 0.85, tr + (bot - tr) * 0.42, 0.35, 3.4);   // door handles
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x + (mid + 0.5) * pw - 0.15, tr, 0.3, bot - tr);       // the double doors' meeting line
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      for (let i = 0; i < panes; i++) { const px = x + i * pw; ctx.beginPath(); ctx.moveTo(px + pw * 0.35, tr); ctx.lineTo(px + pw * 0.55, tr); ctx.lineTo(px + pw * 0.2, bot); ctx.lineTo(px, bot); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = '#d94b4b'; ctx.fillRect(x + (mid + 0.5) * pw - 2.6, tr + 2, 5.2, 1.6);
      ctx.fillStyle = '#ffffff'; ctx.font = '800 1.1px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('CLOSED', x + (mid + 0.5) * pw, tr + 3.2); ctx.textAlign = 'left';
    } else {
      ctx.fillStyle = 'rgba(20,24,30,0.15)'; ctx.fillRect(x, top, w, h);
      ctx.fillStyle = '#d9dee4'; ctx.fillRect(x, top, w, 1);                                                // top track
      const n = Math.max(4, Math.round(w / 3.4)), pw = w / n;
      for (let i = 0; i < n; i++) {
        const px = x + i * pw, lit = i % 2 === 0;
        ctx.fillStyle = lit ? 'rgba(225,235,245,0.38)' : 'rgba(185,200,215,0.3)'; ctx.fillRect(px, top + 1, pw, h - 1);   // folded panels catch the light alternately
        ctx.fillStyle = '#e8ecf0'; ctx.fillRect(px, top + 1, 0.45, h - 1);                                   // aluminium stile
        ctx.fillStyle = '#b8bec6'; ctx.fillRect(px + 0.45, top + 1, 0.15, h - 1);
        ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(px + pw * 0.55, top + 1.5, 0.25, h - 2.5);
      }
      ctx.fillStyle = '#e8ecf0'; ctx.fillRect(x + w - 0.45, top + 1, 0.45, h - 1); ctx.fillRect(x, bot - 0.9, w, 0.9);   // bottom rail
      ctx.fillStyle = '#9aa1a9'; ctx.fillRect(x + w / 2 - 0.2, top + h * 0.5, 0.4, 1.6);                     // lock
    }
  }

  // ---------- main menu backdrop: a detailed dusk skyline over a river ----------
  // The static scene is painted once per screen size; twinkling windows, aviation lights, traffic and
  // a passing plane are drawn live on top.
  buildHomeScene(W, Hh) {
    const dpr = this.dpr;
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W * dpr, Hh * dpr) : Object.assign(document.createElement('canvas'), { width: W * dpr, height: Hh * dpr });
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    const rng = new Rng(20260);
    const horizon = Hh * 0.7, shore = Hh * 0.78;
    // Sky: deep indigo to violet to a warm band at the horizon.
    const sky = g.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#0a0f2c'); sky.addColorStop(0.45, '#2a2660'); sky.addColorStop(0.78, '#a2507a'); sky.addColorStop(0.93, '#f08a6c'); sky.addColorStop(1, '#ffc46b');
    g.fillStyle = sky; g.fillRect(0, 0, W, shore);
    for (let i = 0; i < 220; i++) { const y = rng.next() * horizon * 0.55; g.fillStyle = `rgba(255,255,255,${0.25 + rng.next() * 0.6 * (1 - y / (horizon * 0.55))})`; g.fillRect(rng.next() * W, y, rng.next() < 0.1 ? 1.6 : 1, rng.next() < 0.1 ? 1.6 : 1); }
    // Setting sun glow.
    const sunX = W * 0.68, glow = g.createRadialGradient(sunX, horizon, 0, sunX, horizon, Hh * 0.65);
    glow.addColorStop(0, 'rgba(255,214,140,0.9)'); glow.addColorStop(0.2, 'rgba(255,160,110,0.5)'); glow.addColorStop(0.55, 'rgba(220,110,140,0.18)'); glow.addColorStop(1, 'rgba(255,140,110,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, shore);
    g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(sunX, horizon + 4, Hh * 0.05, Math.PI, 0); g.fill();
    // Thin clouds catching the light.
    // Soft, long wisps of cloud lit from below by the sunset.
    for (let i = 0; i < 9; i++) {
      const y = horizon * (0.3 + rng.next() * 0.5), x = rng.next() * W, rx = 90 + rng.next() * 220, ry = 5 + rng.next() * 9;
      g.save(); g.translate(x, y); g.scale(1, ry / rx);
      const cg = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      const warm = y / horizon;
      cg.addColorStop(0, `rgba(255,${130 + warm * 70 | 0},${150 - warm * 30 | 0},${0.12 + warm * 0.16})`); cg.addColorStop(1, 'rgba(255,150,150,0)');
      g.fillStyle = cg; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore();
    }
    const haze = g.createLinearGradient(0, horizon - Hh * 0.25, 0, shore);
    haze.addColorStop(0, 'rgba(255,150,110,0)'); haze.addColorStop(0.7, 'rgba(255,160,110,0.28)'); haze.addColorStop(1, 'rgba(255,190,120,0.4)');
    g.fillStyle = haze; g.fillRect(0, horizon - Hh * 0.25, W, shore - horizon + Hh * 0.25);
    const lights = [], windows = [];
    // A row of buildings: colour, height range, window density and colours.
    const layer = (base, minH, maxH, minW, maxW, col, winP, winCols, landmarks = []) => {
      let x = -20;
      while (x < W + 20) {
        const bw = minW + rng.next() * (maxW - minW);
        let bh = minH + rng.next() * (maxH - minH);
        const lm = landmarks.find((l) => Math.abs(l.at * W - (x + bw / 2)) < bw);
        if (lm) bh = lm.h;
        const top = base - bh;
        g.fillStyle = col; g.fillRect(x, top, bw, bh);
        // Crown details: setbacks, spires, antennas.
        const kind = lm ? lm.kind : rng.next() < 0.18 ? 'antenna' : rng.next() < 0.15 ? 'step' : 'flat';
        if (kind === 'step' || kind === 'deco') { g.fillRect(x + bw * 0.15, top - bh * 0.06, bw * 0.7, bh * 0.06); g.fillRect(x + bw * 0.3, top - bh * 0.11, bw * 0.4, bh * 0.05); }
        if (kind === 'antenna' || kind === 'spire' || kind === 'deco') {
          const ah = kind === 'spire' ? bh * 0.35 : kind === 'deco' ? bh * 0.2 : bh * 0.12;
          const ax = x + bw / 2, at = top - (kind === 'deco' ? bh * 0.11 : 0);
          if (kind === 'spire') { g.beginPath(); g.moveTo(ax - bw * 0.18, at); g.lineTo(ax, at - ah); g.lineTo(ax + bw * 0.18, at); g.fill(); }
          else g.fillRect(ax - 1, at - ah, 2, ah);
          lights.push({ x: ax, y: at - ah, phase: rng.next() * 6 });
        }
        if (kind === 'slant') { g.beginPath(); g.moveTo(x, top); g.lineTo(x + bw, top - bh * 0.18); g.lineTo(x + bw, top); g.fill(); }
        // Windows: a grid, some lit in warm or cool light.
        const cw = 3, chh = 4, gx = 3, gy = 4;
        for (let wy = top + 6; wy < base - 6; wy += chh + gy) for (let wx = x + 4; wx < x + bw - 5; wx += cw + gx) {
          if (rng.next() < winP) { const colw = winCols[(rng.next() * winCols.length) | 0]; g.fillStyle = colw; g.fillRect(wx, wy, cw, chh); if (rng.next() < 0.04) windows.push({ x: wx, y: wy, w: cw, h: chh, c: colw, ph: rng.next() * 9 }); }
        }
        if (kind === 'glass') { const sh = g.createLinearGradient(x, 0, x + bw, 0); sh.addColorStop(0, 'rgba(160,190,255,0.0)'); sh.addColorStop(0.5, 'rgba(160,190,255,0.12)'); sh.addColorStop(1, 'rgba(160,190,255,0)'); g.fillStyle = sh; g.fillRect(x, top, bw, bh); }
        x += bw + (rng.next() < 0.3 ? rng.next() * 10 : 0);
      }
    };
    layer(horizon, Hh * 0.06, Hh * 0.2, 26, 60, '#3b3466', 0.08, ['rgba(255,214,140,0.55)', 'rgba(170,200,255,0.45)']);
    layer(horizon + Hh * 0.02, Hh * 0.12, Hh * 0.34, 34, 80, '#271f4a', 0.16, ['#ffd36b', '#ffe7a3', '#9fd0f5', '#ffb86b'],
      [{ at: 0.22, h: Hh * 0.5, kind: 'spire' }, { at: 0.46, h: Hh * 0.44, kind: 'deco' }, { at: 0.83, h: Hh * 0.48, kind: 'glass' }]);
    layer(shore, Hh * 0.08, Hh * 0.24, 46, 110, '#161130', 0.24, ['#ffd36b', '#ffe7a3', '#9fd0f5', '#ffc46b', '#fff1c4'],
      [{ at: 0.6, h: Hh * 0.36, kind: 'slant' }, { at: 0.1, h: Hh * 0.3, kind: 'antenna' }]);
    // Waterfront road and railing.
    g.fillStyle = '#0d0a1e'; g.fillRect(0, shore, W, 6);
    g.fillStyle = 'rgba(255,214,140,0.35)'; for (let x = 10; x < W; x += 46) { g.fillRect(x, shore - 14, 1.5, 14); g.fillRect(x - 2, shore - 15, 5, 2); }
    // River: dark water with the city's reflection broken into shimmering streaks.
    const water = g.createLinearGradient(0, shore + 6, 0, Hh);
    water.addColorStop(0, '#1d1740'); water.addColorStop(1, '#07061a');
    g.fillStyle = water; g.fillRect(0, shore + 6, W, Hh - shore - 6);
    for (let i = 0; i < 900; i++) {
      const x = rng.next() * W, y = shore + 8 + rng.next() * (Hh - shore - 8);
      const nearSun = Math.abs(x - sunX) < Hh * 0.12;
      g.fillStyle = nearSun ? `rgba(255,200,130,${0.2 + rng.next() * 0.4})` : rng.next() < 0.5 ? `rgba(255,214,140,${0.06 + rng.next() * 0.18})` : `rgba(150,180,255,${0.05 + rng.next() * 0.12})`;
      g.fillRect(x, y, 4 + rng.next() * 18, 1);
    }
    return { canvas: c, lights, windows, shore, horizon };
  }

  drawHomeScene() {
    const { ctx } = this;
    const W = this.w, Hh = this.h, key = `${W}x${Hh}x${this.dpr}`;
    if (!this.home || this.home.key !== key) this.home = { key, ...this.buildHomeScene(W, Hh) };
    const T = performance.now() / 1000, sc = this.home;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.drawImage(sc.canvas, 0, 0, W, Hh);
    // Windows switching on and off.
    for (const w of sc.windows) { if (Math.sin(T * 0.4 + w.ph) > 0.3) continue; ctx.fillStyle = '#1b1538'; ctx.fillRect(w.x, w.y, w.w, w.h); }
    // Red aviation lights blinking on the masts.
    for (const l of sc.lights) { const on = Math.sin(T * 2.2 + l.phase) > 0.2; ctx.fillStyle = on ? 'rgba(255,60,50,0.95)' : 'rgba(120,20,20,0.6)'; ctx.beginPath(); ctx.arc(l.x, l.y, on ? 2 : 1.3, 0, 7); ctx.fill(); }
    // Traffic along the waterfront: headlights one way, tail lights the other.
    for (let i = 0; i < 14; i++) {
      const dir = i % 2 ? 1 : -1, sp = 40 + (i * 13) % 30, x = ((T * sp * dir + i * 197) % (W + 60) + W + 60) % (W + 60) - 30;
      ctx.fillStyle = dir > 0 ? 'rgba(255,245,200,0.9)' : 'rgba(255,70,60,0.9)';
      ctx.fillRect(x, sc.shore + (dir > 0 ? 1.2 : 3.2), 3, 1.4);
    }
    // A plane drifting across, its lights blinking.
    const px = ((T * 22) % (W + 200)) - 100, py = sc.horizon * 0.22 + Math.sin(T * 0.1) * 6;
    ctx.fillStyle = Math.sin(T * 5) > 0.6 ? '#fff' : 'rgba(255,255,255,0.3)'; ctx.fillRect(px, py, 2, 2);
    ctx.fillStyle = Math.sin(T * 5 + 1.5) > 0.6 ? '#ff4d4d' : 'rgba(255,80,80,0.3)'; ctx.fillRect(px - 6, py + 1, 1.5, 1.5);
  }

  // Extension handles: a small arrow tab centred on the top and bottom edge of every elevator shaft.
  // Kept a constant size on screen so they stay grabbable at any zoom.
  handleRects(s) {
    const z = this.cam.zoom, hw = 7 / z, hh = 6 / z, cx = (s.x + s.w / 2) * U;
    const top = -(s.top + 1) * H, bot = -s.floor * H;
    return [
      { end: 'top', x: cx - hw, y: top - 2 * hh - 1 / z, w: 2 * hw, h: 2 * hh },
      { end: 'bottom', x: cx - hw, y: bot + 1 / z, w: 2 * hw, h: 2 * hh },
    ];
  }

  handleAt(sx, sy) {
    if (!this.game || !this.showHandles) return null;
    const p = this.toWorld(sx, sy), pad = 3 / this.cam.zoom;
    for (const s of this.game.entities.values()) {
      if (!isShaft(s)) continue;
      for (const r of this.handleRects(s))
        if (p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad) return { shaft: s, end: r.end };
    }
    return null;
  }

  drawHandles(view) {
    const { ctx } = this;
    const z = this.cam.zoom;
    for (const s of this.game.entities.values()) {
      if (!isShaft(s)) continue;
      if ((s.x + s.w) * U < view.x0 || s.x * U > view.x1) continue;
      for (const r of this.handleRects(s)) {
        if (r.y > view.y1 || r.y + r.h < view.y0) continue;
        const hot = this.hoverHandle && this.hoverHandle.shaft === s && this.hoverHandle.end === r.end;
        ctx.fillStyle = hot ? 'rgba(255,200,87,0.95)' : 'rgba(18,22,32,0.82)';
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(r.x, r.y, r.w, r.h, 2.5 / z) : ctx.rect(r.x, r.y, r.w, r.h);
        ctx.fill();
        ctx.strokeStyle = hot ? '#fff3cf' : 'rgba(160,190,230,0.7)';
        ctx.lineWidth = 1 / z;
        ctx.stroke();
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2, a = 3.2 / z;
        ctx.fillStyle = hot ? '#1a1406' : '#e9f0fa';
        ctx.beginPath();
        if (r.end === 'top') { ctx.moveTo(cx - a, cy + a * 0.6); ctx.lineTo(cx + a, cy + a * 0.6); ctx.lineTo(cx, cy - a * 0.7); }
        else { ctx.moveTo(cx - a, cy - a * 0.6); ctx.lineTo(cx + a, cy - a * 0.6); ctx.lineTo(cx, cy + a * 0.7); }
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  zoomAt(sx, sy, factor) {
    const before = this.toWorld(sx, sy);
    this.cam.zoom = Math.max(0.25, Math.min(5, this.cam.zoom * factor));
    const after = this.toWorld(sx, sy);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
  }

  draw(alpha = 1) {
    const { ctx, game } = this;
    if (this.homeScene) { this.drawHomeScene(); return; }
    if (!game) return;
    const m = game.minuteOfDay;
    const light = daylight(m);
    const dpr = this.dpr, z = this.cam.zoom;

    spriteFrame(); this.buildMs = 0;
    {   // what lighting will look like in 30 game-minutes (see the pre-painting in drawRoom)
      const m2 = (game.minuteOfDay + 30) % TICKS_PER_DAY, h2 = m2 / 60, day2 = Math.floor((game.tick + 30) / TICKS_PER_DAY) % 7;
      this.nightSoon = daylight(m2) < 0.5;
      this.workSoon = h2 >= 7 && h2 < 20 && day2 < 5;
    }
    if (!this.lastSprite) this.lastSprite = new WeakMap();   // each room's most recent picture (see drawRoom)
    // Sky (screen space)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const theme = themeOf(game);
    const [top, hor] = themeSky(theme, m);
    const groundY = this.h / 2 - this.cam.y * z;
    const g = ctx.createLinearGradient(0, 0, 0, Math.max(groundY, 1));
    g.addColorStop(0, top); g.addColorStop(1, hor);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.w, this.h);
    if (light < 0.6) {
      ctx.fillStyle = `rgba(255,255,255,${(0.6 - light) * 1.2})`;
      for (const s of this.stars) ctx.fillRect(s.x * this.w, s.y * this.h, s.r, s.r);
    }
    this.drawSun(m, groundY);
    this.drawClouds(light, game.tick, groundY);
    this.drawSkyline(groundY, light, game.tick);

    // World space
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (this.w / 2 - this.cam.x * z), dpr * (this.h / 2 - this.cam.y * z));
    ctx.imageSmoothingEnabled = false;
    const view = { x0: this.cam.x - this.w / 2 / z, x1: this.cam.x + this.w / 2 / z, y0: this.cam.y - this.h / 2 / z, y1: this.cam.y + this.h / 2 / z };
    this.drawGround(view, light);
    this.drawStreet(view, light, game.tick);
    this.drawLot(view);

    const night = light < 0.5;
    const labels = z * H >= 34;
    // Per-frame state for in-use animations: which staff hubs are busy, seat assignment, wall-clock time.
    this.anim = performance.now() / 1000;
    this.lastAlpha = alpha;
    this.seats = new Map();
    // How many people are inside each room right now (restroom doors animate while it's in use).
    this.occ = new Map();
    for (const a of game.agents) if (!a.dead && a.state === 'inRoom' && a.roomId) this.occ.set(a.roomId, (this.occ.get(a.roomId) || 0) + 1);
    if (!this.parkShown) this.parkShown = new Map();
    this.busy = new Map();
    for (const a of game.agents) if (!a.dead && a.job) this.busy.set(a.homeId, (this.busy.get(a.homeId) || 0) + 1);
    this.fireOn = game.jobs.some((j) => j.type === 'fire');
    // Any emergency (a fire burning or a bomb threat in progress) puts every security monitor into red alert.
    this.fireAny = this.fireOn || [...game.entities.values()].some((e) => e.fire);
    this.alertOn = this.fireAny || !!game.bombThreat;
    // Rooms first, then stairs/escalators standing in front of them.
    for (const pass of [false, true]) for (const e of game.entities.values()) {
      if (isShaft(e) || PEDESTRIAN.has(e.type) !== pass) continue;
      const x = e.x * U, y = -((e.top ?? e.floor) + 1) * H, w = e.w * U;
      if (x > view.x1 || x + w < view.x0 || y > view.y1 || -e.floor * H < view.y0) continue;
      this.drawRoom(e, x, y, w, night, labels);
    }
    for (const e of game.entities.values()) if (isShaft(e)) this.drawShaft(e, view, labels, alpha);
    if (this.showHandles) this.drawHandles(view);
    this.drawAgents(view, alpha);
    this.drawEscalatorRides(view);
    this.drawOverlay(view);
    this.drawGhost();
    if (this.selected && game.entities.has(this.selected.id)) this.drawSelection(this.selected);
  }

  drawSun(m, groundY) {
    const { ctx } = this;
    const h = m / 60;
    const isDay = h >= 6 && h <= 19.5;
    const t = isDay ? (h - 6) / 13.5 : ((h + 24 - 19.5) % 24) / 10.5;
    const x = this.w * (0.1 + 0.8 * t);
    const y = Math.min(groundY, this.h) - Math.sin(Math.PI * t) * Math.min(this.h * 0.7, Math.max(groundY, 200) * 0.85) + 10;
    ctx.beginPath();
    ctx.arc(x, y, isDay ? 16 : 11, 0, Math.PI * 2);
    ctx.fillStyle = isDay ? 'rgba(255,236,170,0.95)' : 'rgba(235,240,255,0.85)';
    ctx.shadowColor = isDay ? 'rgba(255,220,120,0.8)' : 'rgba(200,210,255,0.6)';
    ctx.shadowBlur = 30;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  drawSkyline(groundY, light, tick) {
    const key = this.game?.theme in { tropical: 1, desert: 1 } ? this.game.theme : 'city';
    (this.backdrops ||= {})[key] ||= makeBackdrop(key);
    drawBackdrop(this.ctx, key, this.backdrops[key], { w: this.w, groundY, light, tick, off: (this.cam.x * this.cam.zoom * 0.3) % 2400 });
  }

  drawGround(view, light) {
    const { ctx } = this, th = themeOf(this.game);
    ctx.fillStyle = dirtPattern(ctx, th.soil);
    ctx.fillRect(view.x0, 0, view.x1 - view.x0, Math.max(0, view.y1) + 10);
    if (light < 1) { ctx.fillStyle = `rgba(5,8,18,${(1 - light) * 0.45})`; ctx.fillRect(view.x0, 0, view.x1 - view.x0, Math.max(0, view.y1) + 10); }
    // Verge, kerb and pavement on the surface, in the backdrop's colours.
    ctx.fillStyle = mix(...th.verge, light); ctx.fillRect(view.x0, -2, view.x1 - view.x0, 2);
    ctx.fillStyle = mix(...th.kerb, light); ctx.fillRect(view.x0, 0, view.x1 - view.x0, 3);
    ctx.fillStyle = mix(...th.kerbEdge, light); ctx.fillRect(view.x0, 3, view.x1 - view.x0, 1);
  }

  // Street furniture outside the lot: trees (palms, cacti) and lamp posts, lit at night.
  drawStreet(view, light) {
    const key = this.game?.theme in { tropical: 1, desert: 1 } ? this.game.theme : 'city';
    drawStreetProps(this.ctx, key, view, light, this.game.lotWidth * U);
  }

  drawClouds(light, tick, groundY) {
    const { ctx } = this;
    const col = light > 0.5 ? 'rgba(255,255,255,0.85)' : `rgba(150,160,190,${0.15 + light * 0.4})`;
    const shadeCol = light > 0.5 ? 'rgba(210,225,240,0.9)' : 'rgba(90,100,130,0.3)';
    const span = this.w + 400, n = Math.ceil(this.clouds.length * themeOf(this.game).clouds);
    for (const c of this.clouds.slice(0, n)) {
      const x = ((c.x * span + tick * c.speed - this.cam.x * this.cam.zoom * 0.15) % span + span) % span - 200;
      const y = c.y * Math.max(120, Math.min(this.h, groundY) * 0.6);
      const s = c.s;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 60 * s, 10 * s); ctx.fillRect(x + 10 * s, y - 8 * s, 30 * s, 10 * s); ctx.fillRect(x + 30 * s, y - 13 * s, 18 * s, 8 * s);
      ctx.fillStyle = shadeCol; ctx.fillRect(x + 2 * s, y + 7 * s, 56 * s, 3 * s);
    }
  }

  drawLot(view) {
    const { ctx, game } = this;
    const t = TIERS[game.tier];
    const lw = game.lotWidth * U;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, 0, lw, -t.minFloor * H);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1 / this.cam.zoom;
    ctx.setLineDash([4 / this.cam.zoom, 4 / this.cam.zoom]);
    ctx.beginPath();
    for (const x of [0, lw]) { ctx.moveTo(x, -(t.maxFloor + 1) * H); ctx.lineTo(x, -t.minFloor * H); }
    ctx.moveTo(0, -(t.maxFloor + 1) * H); ctx.lineTo(lw, -(t.maxFloor + 1) * H);
    ctx.stroke();
    ctx.setLineDash([]);
    // Land for sale on either side: a faint marker, highlighted on hover.
    if (this.showHandles && !game.scenario.fixedLot && landStep(game) > 0) {
      const z = this.cam.zoom, sw = landStep(game) * U, yTop = -(t.maxFloor + 1) * H, yBot = -t.minFloor * H;
      for (const side of ['left', 'right']) {
        const x0 = side === 'left' ? -sw : lw, hot = this.landHover === side;
        if (hot) {
          ctx.fillStyle = 'rgba(255,200,87,0.16)'; ctx.fillRect(x0, yTop, sw, yBot - yTop);
          ctx.strokeStyle = 'rgba(255,200,87,0.9)'; ctx.lineWidth = 1.5 / z; ctx.setLineDash([5 / z, 4 / z]);
          ctx.strokeRect(x0, yTop, sw, yBot - yTop); ctx.setLineDash([]);
        }
        const fs = Math.min(9, 12 / z);
        ctx.font = `700 ${fs}px Inter, system-ui, sans-serif`;
        const label = hot ? `Buy ${landStep(game)} units · $${landCost(game).toLocaleString('en-US')}` : '+ Buy land';
        const tw = ctx.measureText(label).width, lx = x0 + sw / 2 - tw / 2, ly = -H * 1.2;
        ctx.fillStyle = hot ? 'rgba(255,200,87,0.95)' : 'rgba(20,24,34,0.55)';
        ctx.fillRect(lx - fs * 0.5, ly - fs * 1.1, tw + fs, fs * 1.6);
        ctx.fillStyle = hot ? '#1a1406' : 'rgba(255,255,255,0.8)';
        ctx.fillText(label, lx, ly);
      }
    }
    if (this.showGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      const f0 = Math.max(t.minFloor, Math.floor(-view.y1 / H) - 1), f1 = Math.min(t.maxFloor + 1, Math.ceil(-view.y0 / H) + 1);
      for (let f = f0; f <= f1; f++) { ctx.moveTo(0, -f * H); ctx.lineTo(lw, -f * H); }
      if (this.cam.zoom > 0.9) for (let x = 0; x <= game.lotWidth; x++) { ctx.moveTo(x * U, -f0 * H); ctx.lineTo(x * U, -(f1 + 1) * H); }
      ctx.stroke();
    }
  }

  // December: a garland of lights along the ceiling; lobbies get decorated trees with presents,
  // occupied homes a wreath and a small tree.
  drawXmas(e, x, y, w, hh, night, lobby) {
    const ctx = this.ctx, T = this.anim, fl = y + hh - 3.5;
    const cols = ['#ff3b3b', '#ffd23f', '#3bd16f', '#4fa8ff'];
    ctx.save();
    // Garland.
    ctx.strokeStyle = '#2f7a3a'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let gx = x + 1; gx < x + w - 1; gx += 10) { ctx.moveTo(gx, y + 2.6); ctx.quadraticCurveTo(gx + 5, y + 6, Math.min(gx + 10, x + w - 1), y + 2.6); }
    ctx.stroke();
    let i = 0;
    for (let gx = x + 3.5; gx < x + w - 2; gx += 5, i++) {
      const on = !night || Math.floor(T * 2 + i * 0.7) % 3 !== 0;
      const ly = y + 2.6 + Math.sin(((gx - x - 1) % 10) / 10 * Math.PI) * 2.6;
      ctx.fillStyle = on ? cols[i % 4] : '#555';
      ctx.beginPath(); ctx.arc(gx, ly + 0.6, 0.8, 0, Math.PI * 2); ctx.fill();
      if (on && night) { ctx.fillStyle = cols[i % 4] + '44'; ctx.beginPath(); ctx.arc(gx, ly + 0.6, 2.2, 0, Math.PI * 2); ctx.fill(); }
    }
    const tree = (cx, base, th) => {
      const tw = th * 0.62;
      ctx.fillStyle = '#6b4226'; ctx.fillRect(cx - th * 0.05, base - th * 0.12, th * 0.1, th * 0.12);
      for (let tier = 0; tier < 3; tier++) {
        const top = base - th + tier * th * 0.24, bot = base - th * 0.1 - (2 - tier) * th * 0.2, half = tw * (0.32 + tier * 0.18);
        const g = ctx.createLinearGradient(cx - half, 0, cx + half, 0); g.addColorStop(0, '#1f6b34'); g.addColorStop(0.5, '#2f9a4a'); g.addColorStop(1, '#17552a');
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx, top); ctx.lineTo(cx + half, bot); ctx.lineTo(cx - half, bot); ctx.closePath(); ctx.fill();
      }
      // Baubles in rows across the branches, wider toward the bottom.
      let k = 0;
      for (let row = 0; row < 4; row++) {
        const fy = base - th * (0.22 + row * 0.17), half = tw * 0.5 * (0.85 - row * 0.19), n = 4 - row;
        for (let j = 0; j < n; j++, k++) {
          const fx = cx - half + (n === 1 ? half : (2 * half * j) / (n - 1)) + ((row % 2) ? 0.6 : -0.6);
          const on = !night || Math.floor(T * 1.5 + k) % 4 !== 0;
          ctx.fillStyle = on ? cols[(k + row) % 4] : '#4a4a4a'; ctx.beginPath(); ctx.arc(fx, fy, Math.max(0.6, th * 0.035), 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.fillStyle = '#ffd23f'; ctx.beginPath();
      for (let p = 0; p < 10; p++) { const a = -Math.PI / 2 + p * Math.PI / 5, r = p % 2 ? th * 0.035 : th * 0.085; ctx.lineTo(cx + Math.cos(a) * r, base - th + Math.sin(a) * r); }
      ctx.closePath(); ctx.fill();
      if (night) { ctx.fillStyle = 'rgba(255,220,120,0.25)'; ctx.beginPath(); ctx.arc(cx, base - th, th * 0.14, 0, Math.PI * 2); ctx.fill(); }
    };
    const present = (px, base, s, col) => {
      ctx.fillStyle = col; ctx.fillRect(px, base - s, s * 1.2, s);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(px + s * 0.5, base - s, s * 0.2, s); ctx.fillRect(px, base - s * 0.6, s * 1.2, s * 0.18);
    };
    if (lobby) {
      const th = hh > H ? 34 : 17;
      for (let cx = x + Math.min(w / 2, 60); cx < x + w - 6; cx += 160) {
        tree(cx, fl, th);
        present(cx - th * 0.4, fl, 2.6, '#c8283a'); present(cx + th * 0.12, fl, 2.2, '#2f6fe4'); present(cx - th * 0.1, fl, 1.8, '#ffffff');
      }
    } else {
      // Wreath on the wall and a small tree by the window.
      const wx = x + 6, wy = y + 9;
      ctx.strokeStyle = '#2f7a3a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(wx, wy, 2.2, 0, Math.PI * 2); ctx.stroke();
      for (let k = 0; k < 5; k++) { ctx.fillStyle = '#d62f3a'; ctx.beginPath(); ctx.arc(wx + Math.cos(k * 1.26) * 2.2, wy + Math.sin(k * 1.26) * 2.2, 0.45, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = '#d62f3a'; ctx.beginPath(); ctx.moveTo(wx, wy + 2.2); ctx.lineTo(wx - 1.4, wy + 3.4); ctx.lineTo(wx + 1.4, wy + 3.4); ctx.closePath(); ctx.fill();
      if (w >= 40) { tree(x + w - 7, fl, 11); present(x + w - 11, fl, 1.8, '#c8283a'); }
    }
    ctx.restore();
  }

  drawRoom(e, x, y, w, night, labels) {
    const { ctx, game } = this;
    const def = ROOMS[e.type];
    const kind = def.kind;
    const t = game.tick;
    const leasable = kind === 'office' || kind === 'residential' || kind === 'datacenter';
    let hh = ((e.top ?? e.floor) - e.floor + 1) * H;
    // Stairs and escalators rise from their floor to the landing above: 1.5 storeys tall, drawn from mid-upper-floor.
    if (PEDESTRIAN.has(e.type)) { hh = H * 1.5; y -= H / 2; }
    const occupied = e.leased || !(leasable || kind === 'hotel');
    const hourNow = game.minuteOfDay / 60;
    const workHours = hourNow >= 7 && hourNow < 20 && (Math.floor(game.tick / TICKS_PER_DAY) % 7 < 5 || def.flex);
    const lit = e.powered !== false && occupied && !(kind === 'meeting' && !e.inUse) && !(kind === 'office' && !workHours) && !(kind === 'commercial' && !isOpenNow(game, def) && night);

    if (kind === 'solar') { this.drawSolar(e, x, y, w); return; }
    if (e.damaged) { e.bombed ? this.drawBombed(e, x, y, w, labels) : this.drawDamaged(e, x, y, w, labels); return; }

    ctx.imageSmoothingEnabled = true;
    const need = this.cam.zoom * (window.devicePixelRatio || 1);   // screen px per world px
    ctx.imageSmoothingQuality = need > SCALE ? 'high' : 'low';     // the mip level is already within 2× of the screen
    // Painting a new sprite costs a few ms. When many rooms change look at once (dusk, dawn, lights going off) the
    // work is spread over frames: past ~6 ms of painting in a frame, rooms keep their previous picture for a moment.
    const canBuild = this.buildMs < 6 || !this.lastSprite.has(e);
    const b0 = spriteStats.built, t0 = b0 === spriteStats.built && canBuild ? performance.now() : 0;
    let spr = roomSpriteAt(e, night, lit, need, canBuild);
    if (spriteStats.built !== b0) this.buildMs += performance.now() - t0;
    if (spr) this.lastSprite.set(e, spr); else spr = this.lastSprite.get(e);
    if (spr?.width) ctx.drawImage(spr, x, y, w, hh);   // a picture freed from the cache is 0×0: skip it for a frame
    // Pre-paint the look this room is about to switch to (night falling or lifting, office hours starting or
    // ending) in frames with time to spare, so the switch itself doesn't have to paint anything.
    if (this.buildMs < 3 && (this.nightSoon !== night || (kind === 'office' && this.workSoon !== workHours))) {
      const ws = kind === 'office' ? this.workSoon : workHours, ns = this.nightSoon;
      const litSoon = e.powered !== false && occupied && !(kind === 'meeting' && !e.inUse) && !(kind === 'office' && !ws) && !(kind === 'commercial' && !isOpenNow(game, def) && ns);
      const p0 = spriteStats.built, p1 = performance.now();
      roomSpriteAt(e, ns, litSoon, need, true);
      if (spriteStats.built !== p0) this.buildMs += performance.now() - p1;
    }
    if (game.isDecember && (kind === 'lobby' || (kind === 'residential' && e.leased))) this.drawXmas(e, x, y, w, hh, night, kind === 'lobby');

    // Live details on top of the cached sprite.
    const fy = y + H - 2;
    // Cafés and restaurants: staff behind the counter or on the floor while open.
    const grp = groupOf(e.type);
    if ((grp === 'cafe' || grp === 'restaurant') && isOpenNow(game, def) && e.powered !== false && !e.fire && this.cam.zoom * H >= 22) {
      const T = this.anim, fy0 = y + H - 2;
      if (grp === 'cafe') {
        const bx = x + w - 7;
        drawPerson(ctx, bx, fy0, 'barista', e.id * 7 + 3, 0, Math.floor(T * 1.5) % 2);
        for (let k = 0; k < 3; k++) {
          const ph = (T * 0.6 + k / 3) % 1;
          ctx.fillStyle = `rgba(255,255,255,${0.35 * (1 - ph)})`;
          ctx.beginPath(); ctx.arc(bx - 4 + Math.sin(ph * 6 + k) * 0.6, fy0 - 9 - ph * 6, 0.6 + ph * 0.8, 0, 7); ctx.fill();
        }
      } else {
        const span = Math.max(4, w - 20), ph = (T * 0.12 + e.id * 0.37) % 2;
        const wx = x + 8 + (ph < 1 ? ph : 2 - ph) * span;
        drawPerson(ctx, wx, fy0, 'waiter', e.id * 5 + 1, 0, Math.floor(T * 4) % 2);
        ctx.fillStyle = '#c9ced6'; ctx.fillRect(wx + 1.3, fy0 - 11.2, 3, 0.5); ctx.fillStyle = '#f5f5f5'; ctx.fillRect(wx + 1.9, fy0 - 12.2, 1.8, 1);
      }
    }
    // Taverns and country bars: a bartender pulling pints while open.
    if (grp === 'bar' && e.type !== 'eventhall' && isOpenNow(game, def) && e.powered !== false && !e.fire && this.cam.zoom * H >= 22) {
      drawPerson(ctx, x + w * ({ tavern: 0.72, countrybar: 0.22, hotelbar: 0.66, saturdays: 0.3 }[e.type] ?? 0.5), y + H - 2, 'barista', e.id * 11 + 5, 0, Math.floor(this.anim * 1.2) % 2);
    }
    // Flipped rooms: their live details (trucks, lights, bins …) are mirrored to match the sprite.
    const mirrored = !!e.flipped && FLIPPABLE.has(e.type);
    if (mirrored) { ctx.save(); ctx.translate(2 * x + w, 0); ctx.scale(-1, 1); }
    switch (e.type) {
      case 'escalator': {
        // Moving step edges gliding up the incline: a soft highlight on each tread (mirrored on odd floors like the sprite).
        const x0 = 4, x1 = w - 5, yb = H * 1.5 - 3.5, flip = Math.abs(e.floor) % 2 === 1;
        const n = Math.max(6, Math.round((x1 - x0) / 2.6)), sw = (x1 - x0) / n, ph = ((this.anim * 0.8) % 1);
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        for (let i = 0; i < n; i++) {
          const f = (i + ph) / n, px = x0 + f * (x1 - x0), py = yb - f * H - H / n;
          ctx.fillRect(x + (flip ? w - px - sw : px), y + py, sw, 0.22);
        }
        break;
      }
      case 'datacenter':
        if (e.leased && e.powered) for (let i = 0; i + 9 <= w - 2; i += 12) for (let k = 0; k < 5; k++) {
          ctx.fillStyle = ((t + i * 7 + k * 13) % 11) < 6 ? '#58f29a' : '#1f6b45';
          ctx.fillRect(x + 3 + i + 6, y + 7 + k * 3, 1, 1);
          ctx.fillStyle = ((t + i * 3 + k * 5) % 7) < 3 ? '#ffb347' : '#5a3a12';
          ctx.fillRect(x + 3 + i + 2, y + 8 + k * 3, 1, 1);
        }
        break;
      case 'parking': {
        // Cars belong to the people who drove in. New arrivals roll in two at a time, one wave per second,
        // into whichever stalls they took (random); a car disappears as soon as its driver leaves.
        const SW = STALL_W * U, slots = e.slots || [];
        let shown = this.parkShown.get(e.id);
        if (!shown) { shown = { set: new Set(), last: 0 }; this.parkShown.set(e.id, shown); }
        for (const i of [...shown.set]) if (!slots[i]) shown.set.delete(i);
        const pending = []; for (let i = 0; i < slots.length; i++) if (slots[i] && !shown.set.has(i)) pending.push(i);
        if (pending.length && this.anim - shown.last >= 1) {
          for (let k = 0; k < 2 && pending.length; k++) shown.set.add(pending.splice(Math.floor(Math.random() * pending.length), 1)[0]);
          shown.last = this.anim;
        }
        for (const i of shown.set) drawCarRear(ctx, x + i * SW + SW / 2, y + H - 3.6, ((slots[i] || 0) * 31 + e.id * 7 + i * 17) >>> 0, night);
        break;
      }
      case 'battery': {
        const p = game.power, frac = p.batteryCap ? p.stored / p.batteryCap : 0;
        for (let i = 1; i + 6 <= w; i += 8) { const hh = 15 * frac; ctx.fillStyle = frac > 0.2 ? '#9be37d' : '#e3b27d'; ctx.fillRect(x + i + 2, y + 22 - hh, 2, hh); }
        break;
      }
      case 'metro': {
        // A train calls every 3 hours: it glides in, stands with its doors open, then pulls away.
        const m = game.minuteOfDay + (this.lastAlpha || 0), cyc = 180, ph = ((m % cyc) + cyc) % cyc;
        const tl = Math.max(w + 40, 240), stopX = x + (w - tl) / 2, ty = y + H + 9.2;   // 14 tall, wheels on the rails
        let tx = null, doors = 0;
        if (ph < 8) { const u = ph / 8; tx = x - tl - 20 + (stopX - (x - tl - 20)) * (1 - (1 - u) * (1 - u)); }       // braking in
        else if (ph < 20) { tx = stopX; doors = Math.min(1, (ph - 8) / 1.5, (20 - ph) / 1.5); }                       // at the platform
        else if (ph < 28) { const u = (ph - 20) / 8; tx = stopX + (x + w + 20 - stopX) * u * u; }                       // pulling away
        if (tx != null) {
          ctx.save(); ctx.beginPath(); ctx.rect(x, y + H, w, H); ctx.clip();
          drawMetroTrain(ctx, tx, ty, tl, doors, night);
          ctx.restore();
        }
        break;
      }
      case 'ramp': {
        // Softly pulsing chevron lights set into the walls: green running up beside the up lane, amber running
        // down beside the down lane.
        const mid = w / 2, T = this.anim;
        const lane = (wx, up, col) => {
          for (let k = 0; k < 4; k++) {
            const phase = (T * 0.9 - (up ? k : 3 - k) * 0.28) % 1.6;
            const glow = Math.max(0, Math.sin(Math.max(0, phase) / 1.6 * Math.PI)) ** 2;
            const cy = y + 20 - k * 3.6;
            ctx.fillStyle = 'rgba(20,22,26,0.9)'; ctx.fillRect(x + wx - 1.1, cy - 1.1, 2.2, 2.2);
            ctx.globalAlpha = 0.25 + 0.75 * glow;
            ctx.fillStyle = col;
            ctx.beginPath();
            if (up) { ctx.moveTo(x + wx - 0.8, cy + 0.5); ctx.lineTo(x + wx, cy - 0.6); ctx.lineTo(x + wx + 0.8, cy + 0.5); }
            else { ctx.moveTo(x + wx - 0.8, cy - 0.5); ctx.lineTo(x + wx, cy + 0.6); ctx.lineTo(x + wx + 0.8, cy - 0.5); }
            ctx.closePath(); ctx.fill();
            ctx.globalAlpha = 0.12 * glow; ctx.beginPath(); ctx.arc(x + wx, cy, 2.4, 0, 7); ctx.fill();
            ctx.globalAlpha = 1;
          }
        };
        lane(3.5, true, '#5dff8a'); lane(mid - 10.5, true, '#5dff8a');
        lane(mid + 10.5, false, '#ffb02e'); lane(w - 7.5, false, '#ffb02e');
        break;
      }
      case 'shuttle': {
        // One numbered square per shuttle line on the wall (a new line with each upgrade).
        const lines = shuttleLevel(e) + 1, cols = ['#2f9e8f', '#e85d75', '#2f6fe4', '#f5a623', '#7a6fd0', '#21a36b'];
        for (let i = 0; i < lines; i++) {
          const sx = x + 4 + i * 5.2;
          ctx.fillStyle = cols[i]; ctx.fillRect(sx, y + 3.5, 4.2, 4.2);
          ctx.fillStyle = '#fff'; ctx.font = '800 3px Inter, system-ui, sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(String(i + 1), sx + 2.1, y + 6.8); ctx.textAlign = 'left';
        }
        // Buses come and go 06:00–23:30: more lines, more frequent service. Each drives in, waits, and pulls out.
        const m = game.minuteOfDay + (this.lastAlpha || 0);
        if (m >= 360 && m < 1410 && e.powered !== false && !e.fire) {
          const headway = Math.max(16, 72 / lines), k = Math.floor((m - 360) / headway), ph = ((m - 360) % headway) / headway;   // half the speed of before
          const bw = Math.min(70, w - 46), stop = x + 6, inEnd = 0.24, outStart = 0.62, outEnd = 0.86;   // driving in and out each take a quarter of the cycle
          let bx = null;
          if (ph < inEnd) bx = x - bw + (stop - x + bw) * (ph / inEnd);
          else if (ph < outStart) bx = stop;
          else if (ph < outEnd) bx = stop + (w - (stop - x)) * ((ph - outStart) / (outEnd - outStart));
          if (bx != null) {
            ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, H); ctx.clip();
            drawShuttleBus(ctx, bx, y, bw, (k % lines) + 1, cols[k % lines], night);
            ctx.restore();
          }
        }
        break;
      }
      case 'telecom':
        // A quarter of the port lights on the patch racks slowly pulse on and off.
        if (e.powered !== false) {
          const T = this.anim;
          for (const [rk, rx] of telecomRacks(w, telecomRackCount(e)).entries()) {
            let n = 0;
            for (let yy = 6.5; yy < 22; yy += 2.2) for (let k = 0; k < 5; k++, n++) {
              if ((n * 7 + rk * 3) % 4) continue;
              const glow = 0.5 + 0.5 * Math.sin(T * 1.1 + n * 0.9 + rk * 2);
              ctx.fillStyle = `rgba(${Math.round(43 + 80 * glow)},${Math.round(90 + 150 * glow)},${Math.round(58 + 102 * glow)},1)`;
              ctx.fillRect(x + rx + 1.2 + k * 1.25, y + yy + 0.45, 0.5, 0.5);
            }
          }
        }
        break;
      case 'recycling': {
        // Every morning from 06:00 to 07:00 a big metal recycling truck backs into the truck bay to collect.
        const m = game.minuteOfDay, fl = y + 51.5;
        // From 22:00 until the truck arrives at 06:00 the four bins overflow: lids propped open on heaps of
        // bags, boxes and bottles, with a few spilled onto the floor.
        if (m >= 1320 || m < 360) {
          const oval = (cx, cy, rx, ry, c, rot = 0) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2); ctx.fill(); };
          const bins = ['#3d7a45', '#2f6fa8', '#c9a227', '#a84a3d'];
          for (let i = 0; i < 4; i++) {
            const bx = x + 3 + i * 11, top = y + 40.5, seed = e.id * 7 + i * 13;
            // Heap above the rim.
            for (let k = 0; k < 7; k++) {
              const hx = bx + 1 + ((seed + k * 37) % 70) / 10, hy = top - 0.6 - ((k * 5 + seed) % 3) * 0.9 - (k > 3 ? 0.9 : 0);
              const t = (seed + k) % 4;
              if (t === 0) oval(hx, hy, 1.3, 1, '#1c1d21');                                                       // black bag
              else if (t === 1) { ctx.fillStyle = '#b8915a'; ctx.save(); ctx.translate(hx, hy); ctx.rotate(((k % 3) - 1) * 0.35); ctx.fillRect(-1.2, -0.8, 2.4, 1.6); ctx.restore(); }   // box
              else if (t === 2) oval(hx, hy, 1.1, 0.85, i === 0 ? '#4f9a52' : i === 1 ? '#6fa8c8' : '#2b2b2b');      // tinted bag
              else { ctx.fillStyle = ['#3d7a45', '#9fd0f5', '#c9a227'][k % 3]; ctx.save(); ctx.translate(hx, hy); ctx.rotate(0.9); ctx.fillRect(-0.3, -1, 0.6, 2); ctx.restore(); }   // bottle
            }
            // Lid pushed up and tilted back.
            ctx.save(); ctx.translate(bx + 0.2, top - 1.6); ctx.rotate(-0.55); ctx.fillStyle = bins[i]; ctx.fillRect(0, -1.4, 9.4, 1.4); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, -0.4, 9.4, 0.4); ctx.restore();
            // Spill on the floor beside the bin.
            if (i % 2 === 0) { oval(bx + 9.6, fl - 0.9, 1, 0.8, '#1c1d21'); ctx.fillStyle = '#b8915a'; ctx.fillRect(bx + 9.2, fl - 2.4, 1.8, 1.2); }
          }
        }
        for (const dx of (e.upgrades ? [w - 26, w - 52] : [w - 26])) if (m >= 360 && m < 420) {
          const open = Math.min(1, (m - 360) / 5, (420 - m) / 5);   // roller door rolls up, then down again
          const top = y + 26, bh = fl - top;
          ctx.fillStyle = '#101114'; ctx.fillRect(x + dx, top + bh * (1 - open), 22, bh * open);
          ctx.save(); ctx.beginPath(); ctx.rect(x + dx, top + bh * (1 - open), 22, bh * open); ctx.clip();
          const tx = x + dx + 0.6, tw = 20.8, ty = top + 1, th = fl - ty - 1.2;
          // Brushed-steel rear loader body with ribbed side panels.
          const steel = ctx.createLinearGradient(tx, 0, tx + tw, 0);
          steel.addColorStop(0, '#7c838c'); steel.addColorStop(0.25, '#c9cfd6'); steel.addColorStop(0.5, '#a9b0b8'); steel.addColorStop(0.8, '#d3d8de'); steel.addColorStop(1, '#727982');
          ctx.fillStyle = steel; ctx.fillRect(tx, ty, tw, th);
          ctx.fillStyle = 'rgba(0,0,0,0.12)'; for (let k = 1; k < 7; k++) ctx.fillRect(tx + k * (tw / 7), ty + 1, 0.35, th * 0.45);
          ctx.fillStyle = '#5d646d'; ctx.fillRect(tx, ty, tw, 1); ctx.fillRect(tx, ty + th * 0.47, tw, 0.8);
          // Green recycling band with the chasing-arrows mark.
          ctx.fillStyle = '#2f8a4a'; ctx.fillRect(tx, ty + th * 0.3, tw, 2.6);
          const cx = tx + tw / 2, cy = ty + th * 0.3 + 1.3;
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.35;
          for (let k = 0; k < 3; k++) { const a0 = k * 2.09 + 0.3; ctx.beginPath(); ctx.arc(cx, cy, 0.95, a0, a0 + 1.5); ctx.stroke(); }
          // Rear hopper: a dark loading mouth with the packer blade sweeping while the crew loads.
          const hy = ty + th * 0.55, hh = th * 0.3;
          ctx.fillStyle = '#4a5058'; ctx.fillRect(tx + 1.2, hy - 0.6, tw - 2.4, hh + 1.2);
          ctx.fillStyle = '#16181c'; ctx.fillRect(tx + 2, hy, tw - 4, hh);
          if (m >= 368 && m < 412) { const sweep = (Math.sin(this.anim * 1.6) + 1) / 2; ctx.fillStyle = '#8a9098'; ctx.fillRect(tx + 2, hy + sweep * (hh - 1.2), tw - 4, 1.2); }
          ctx.fillStyle = '#e8c22a'; for (let k = 0; k < 6; k++) ctx.fillRect(tx + 2 + k * ((tw - 4) / 6), hy + hh + 0.6, (tw - 4) / 12, 0.7);   // hazard lip
          // Hydraulic rams, lights, bumper, mud flaps and tyres.
          ctx.fillStyle = '#3a3f46'; ctx.fillRect(tx + 0.3, ty + th * 0.48, 0.8, th * 0.4); ctx.fillRect(tx + tw - 1.1, ty + th * 0.48, 0.8, th * 0.4);
          const blink = Math.floor(this.anim * 2) % 2;
          ctx.fillStyle = '#ffb02e'; ctx.fillRect(tx + 1, ty + 1.6, 1.4, 0.9); ctx.fillRect(tx + tw - 2.4, ty + 1.6, 1.4, 0.9);
          ctx.fillStyle = blink ? '#ff3b30' : '#8a1d17'; ctx.fillRect(tx + 0.6, fl - 4.8, 1.8, 1.5); ctx.fillRect(tx + tw - 2.4, fl - 4.8, 1.8, 1.5);
          ctx.fillStyle = '#2c3036'; ctx.fillRect(tx - 0.4, fl - 3.2, tw + 0.8, 1.3);
          ctx.fillStyle = '#111'; ctx.fillRect(tx + 1.2, fl - 1.9, 3.6, 1.9); ctx.fillRect(tx + tw - 4.8, fl - 1.9, 3.6, 1.9);
          ctx.fillStyle = '#1d1f23'; ctx.fillRect(tx + 1.6, fl - 1.9, 2.6, 1.6); ctx.fillRect(tx + tw - 4.2, fl - 1.9, 2.6, 1.6);
          ctx.restore();
        }
        break;
      }
      case 'restroom': {
        const vx = w - 16, users = this.occ?.get(e.id) || 0, T = this.anim;
        // Stall doors swing open and shut while people use the restroom: one active door per person inside.
        const stalls = []; for (let sx = 1; sx + 6.5 <= vx - 1; sx += 7) stalls.push(sx);
        for (let i = 0; i < Math.min(users, stalls.length); i++) {
          const sx = x + stalls[(i * 3 + e.id) % stalls.length], swing = Math.max(0, Math.sin(T * 0.9 + i * 2.1 + e.id));
          if (swing < 0.05) continue;
          ctx.fillStyle = '#1e2a32'; ctx.fillRect(sx + 0.3, y + 6.6, 5.9 * swing, 17.2);                 // dark stall interior behind the door
          ctx.fillStyle = '#e8eef1'; ctx.fillRect(sx + 0.6 + 4.4 * swing * 0.3, y + 15.5, 2.4 * swing, 1.6);   // toilet glimpse
          const dw = 6.5 * (1 - swing) + 1.2 * swing;                                                       // the door, foreshortened as it opens
          const g = ctx.createLinearGradient(sx, 0, sx + dw, 0); g.addColorStop(0, '#5a8aa2'); g.addColorStop(1, '#86b2c8');
          ctx.fillStyle = g; ctx.fillRect(sx, y + 6, dw, 18);
          ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(sx + dw - 0.3, y + 6, 0.3, 18);
        }
        // A grubby mirror after 25 uses, until housekeeping cleans it.
        if ((e.uses || 0) >= 25 && vx + 14 <= w) {
          const mx = x + vx + 1, my = y + 5, seed = e.id * 7;
          ctx.save(); ctx.beginPath(); ctx.rect(mx, my, 12, 6.6); ctx.clip();
          ctx.fillStyle = 'rgba(120,110,90,0.22)'; ctx.fillRect(mx, my, 12, 6.6);
          for (let k = 0; k < 9; k++) {
            ctx.fillStyle = `rgba(90,80,60,${0.25 + (k % 3) * 0.1})`;
            ctx.beginPath(); ctx.ellipse(mx + ((seed + k * 37) % 120) / 10, my + ((seed + k * 23) % 60) / 10, 0.8 + (k % 3) * 0.4, 0.5 + (k % 2) * 0.3, k, 0, Math.PI * 2); ctx.fill();
          }
          ctx.strokeStyle = 'rgba(80,70,55,0.35)'; ctx.lineWidth = 0.25;
          for (let k = 0; k < 4; k++) { const sx2 = mx + 1.5 + k * 3; ctx.beginPath(); ctx.moveTo(sx2, my + 0.5); ctx.lineTo(sx2 + 0.4, my + 6); ctx.stroke(); }   // drip streaks
          ctx.restore();
        }
        break;
      }
      case 'reception': {
        // Receptionists behind the desk: one per level.
        const n = e.staffCount ?? ROOMS[e.type].staff, dx = w * 0.25, dw = w * 0.5;
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, 15.5); ctx.clip();   // they stand behind the counter
        for (let i = 0; i < n; i++) drawPerson(ctx, x + dx + dw * (i + 1) / (n + 1), y + 23.5, 'waiter', e.id * 7 + i, 0, 0);
        ctx.restore();
        break;
      }
      case 'housekeeping':
        // Washers and dryers spin while the team is out cleaning.
        if (this.busy.get(e.id) && e.powered !== false) {
          const T = this.anim;
          for (let i = 0; i < 3 && 2 + i * 10 + 9 <= w - 2; i++) {
            const dx = x + 2 + i * 10 + 4.5;
            for (const [cy, sp] of [[y + 10, 7], [y + 20, -9]]) {
              const ang = T * sp + i;
              ctx.fillStyle = 'rgba(40,60,80,0.75)'; ctx.beginPath(); ctx.arc(dx + Math.cos(ang) * 1.2, cy + Math.sin(ang) * 1.2, 0.9, 0, 7); ctx.fill();
              ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(dx + Math.cos(ang + 3) * 1.4, cy + Math.sin(ang + 3) * 1.4, 0.45, 0, 7); ctx.fill();
            }
            ctx.fillStyle = (Math.floor(T * 2) + i) % 2 ? '#59e37d' : '#2e6b3c';
            ctx.fillRect(x + 2 + i * 10 + 6.5, y + 15.2, 1, 0.5);
            ctx.fillRect(x + 2 + i * 10 + 6.5, y + 5.2, 1, 0.5);
          }
        }
        break;
      case 'security':
        // CCTV wall comes alive while officers are on patrol; during a fire or bomb threat every screen
        // turns red and flashes.
        if ((this.busy.get(e.id) || this.alertOn) && e.powered !== false) {
          const T = this.anim, alert = this.alertOn, on = Math.floor(T * 3) % 2 === 0;
          const screens = [0, 1, 2, 3].map((i) => [x + 3.5 + (i % 2) * 11, y + 4.5 + Math.floor(i / 2) * 7]);
          if ((e.staffCount ?? 2) > 2) screens.push([x + w - 25, y + 4.5], [x + w - 25, y + 11.5]);
          for (let i = 0; i < screens.length; i++) {
            const [sx, sy] = screens[i];
            if (alert) {
              const g2 = ctx.createRadialGradient(sx + 4.5, sy + 2.5, 0.5, sx + 4.5, sy + 2.5, 5.5);
              g2.addColorStop(0, on ? '#ff5a4a' : '#7a1410'); g2.addColorStop(1, on ? '#d01e14' : '#3a0806');
              ctx.fillStyle = g2; ctx.fillRect(sx, sy, 9, 5);
              if (on) {
                ctx.fillStyle = '#fff2f0'; ctx.font = '800 2px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(this.fireAny ? 'FIRE' : 'BOMB', sx + 4.5, sy + 2.6);
                ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
                ctx.fillStyle = 'rgba(255,90,70,0.25)'; ctx.fillRect(sx - 1, sy - 1, 11, 7);   // glow onto the wall
              }
              continue;
            }
            const ly = sy + ((T * 3 + i * 1.3) % 5);
            ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(sx, ly, 9, 0.4);
            ctx.fillStyle = 'rgba(20,30,40,0.5)'; ctx.fillRect(sx + ((T * 4 + i * 3) % 7), sy + 2, 1.2, 2.2);   // someone on camera
          }
          ctx.fillStyle = Math.floor(T * 2) % 2 ? '#ff3b30' : '#5a1a16'; ctx.beginPath(); ctx.arc(x + 23.5, y + 5, 0.6, 0, 7); ctx.fill();
          ctx.fillStyle = Math.floor(T * 5) % 3 === 0 ? '#ffd36b' : '#3a3220'; ctx.fillRect(x + 25, y + 16, 1, 1);
        }
        break;
      case 'ballroom': {
        // An event in progress: guests in evening wear dancing and mingling across the floor.
        if (!e.inUse || this.cam.zoom * H < 14) break;
        const T = this.anim, floorY = y + hh - 2, n = Math.max(6, Math.floor(w / 9));
        for (let i = 0; i < n; i++) {
          const seed = e.id * 31 + i * 17, sway = Math.sin(T * 2.2 + i * 1.7) * 1.4;
          const px = x + 6 + ((i + 0.5) / n) * (w - 12) + sway;
          drawPerson(ctx, px, floorY - Math.abs(Math.sin(T * 3 + i)) * 0.6, ['guest', 'vip', 'resident', 'visitor'][seed % 4], seed, 0, Math.floor(T * 2 + i) % 2);
        }
        break;
      }
      case 'gamblingden': {
        // Chasing bulbs around each machine's topper while the den is open.
        if (!isOpenNow(game, def) || e.powered === false) break;
        const n = Math.max(1, Math.floor((w - 4) / 15)), mw = 11, gap = (w - n * mw) / (n + 1), T = this.anim;
        for (let i = 0; i < n; i++) {
          const mx = x + gap + i * (mw + gap);
          for (let b = 0; b < 6; b++) { ctx.fillStyle = (Math.floor(T * 8) + b + i) % 3 === 0 ? '#fff6c8' : 'rgba(255,214,120,0.35)'; ctx.fillRect(mx + 0.6 + b * 1.8, y + 8.1, 0.7, 0.7); }
        }
        break;
      }
      case 'countrybar': {
        // The mechanical bull: bucks and spins while the bar is open, with a rider hanging on when there are customers.
        const T = this.anim, open = isOpenNow(game, def) && e.powered !== false && !e.fire;
        const rx = x + w * 0.56, rw = w - w * 0.56 - 2, cx = rx + rw / 2, base = y + 23.4;
        const a = open ? Math.sin(T * 5.2) * 0.28 + Math.sin(T * 13) * 0.05 : 0;
        const lift = open ? Math.abs(Math.sin(T * 5.2)) * 0.9 : 0;
        ctx.fillStyle = '#2b2f3a'; ctx.beginPath(); ctx.ellipse(cx, base, 3.4, 0.9, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#4a505c'; ctx.fillRect(cx - 0.8, base - 5 - lift, 1.6, 5 + lift);
        ctx.save(); ctx.translate(cx, base - 6.8 - lift); ctx.rotate(a); ctx.scale(1.3, 1.3);
        const hide = '#3a2418', hide2 = '#5a3a24';
        ctx.fillStyle = hide; ctx.beginPath(); ctx.ellipse(0, 0, 5.6, 2.4, 0, 0, 7); ctx.fill();                         // body
        ctx.fillStyle = hide2; ctx.beginPath(); ctx.ellipse(-0.8, -0.8, 4, 1.1, 0, 0, 7); ctx.fill();                     // back sheen
        ctx.fillStyle = hide; ctx.beginPath(); ctx.ellipse(5.4, -0.9, 2.1, 1.6, 0.3, 0, 7); ctx.fill();                   // head
        ctx.fillStyle = '#f2e6cc'; ctx.beginPath(); ctx.moveTo(5.6, -2.2); ctx.quadraticCurveTo(7.8, -3.8, 8.4, -2.4); ctx.lineTo(7.6, -2.1); ctx.quadraticCurveTo(7.2, -3, 6, -1.6); ctx.fill();   // horn
        ctx.fillStyle = '#1a0f08'; ctx.beginPath(); ctx.ellipse(7.1, -0.5, 0.6, 0.45, 0, 0, 7); ctx.fill();            // muzzle
        ctx.strokeStyle = hide; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(-5.4, -0.4); ctx.quadraticCurveTo(-7.2, -1.2 + Math.sin(T * 9) * 0.8, -7.6, 0.6); ctx.stroke();   // tail
        ctx.fillStyle = '#c9a227'; ctx.fillRect(-1.6, -2.5, 3.2, 0.5);                                                   // saddle strap
        if (open && e.customers > 0) {
          // Rider: jeans, plaid shirt, hat, one arm up for balance.
          ctx.fillStyle = '#2f4f8a'; ctx.fillRect(-1.2, -3.4, 2.4, 1.6);
          ctx.fillStyle = '#c8243c'; ctx.fillRect(-1, -7, 2, 3.8);
          ctx.fillStyle = '#e8b896'; ctx.beginPath(); ctx.arc(0, -8.1, 1, 0, 7); ctx.fill();
          ctx.fillStyle = '#7a5230'; ctx.fillRect(-1.8, -9.1, 3.6, 0.5); ctx.fillRect(-0.9, -10.2, 1.8, 1.2);
          ctx.strokeStyle = '#c8243c'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(-0.6, -6.4); ctx.lineTo(-2.8, -9.4 + Math.sin(T * 6) * 0.8); ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case 'eventhall':
        if (isOpenNow(game, def)) for (let i = 0; i < 6; i++) {
          ctx.fillStyle = ['rgba(255,94,168,0.5)', 'rgba(94,225,255,0.5)', 'rgba(255,224,102,0.5)'][(i + (t >> 1)) % 3];
          ctx.beginPath(); const bx = x + 36 + i * ((w - 96) / 5), top = hh > H ? 13 : 9; ctx.moveTo(bx, y + top); ctx.lineTo(bx - 7, y + hh - 4); ctx.lineTo(bx + 7, y + hh - 4); ctx.fill();
        }
        break;
      case 'spire':
        ctx.fillStyle = '#5b6b80'; ctx.fillRect(x + w / 2 - 1.5, y - H * 3, 3, H * 3);
        ctx.fillRect(x + w / 2 - 6, y - 6, 12, 6);
        ctx.fillStyle = t % 40 < 20 ? '#ff4d4d' : '#992222'; ctx.fillRect(x + w / 2 - 1.5, y - H * 3 - 3, 3, 3);
        break;
    }
    if (mirrored) ctx.restore();

    if ((grp === 'shop' || grp === 'cafe' || grp === 'restaurant' || (grp === 'bar' && e.type !== 'eventhall') || e.type === 'bank' || e.type === 'printshop') && !isOpenNow(game, def)) this.drawShopShutter(x, y, w, e.id, night);   // closed: shutters down
    if (!occupied && leasable) { ctx.fillStyle = 'rgba(40,44,56,0.35)'; ctx.fillRect(x, y + 2, w, hh - 4); }
    if (night && !lit) { ctx.fillStyle = 'rgba(8,12,28,0.58)'; ctx.fillRect(x, y, w, hh); }
    if (e.powered === false) { ctx.fillStyle = 'rgba(10,10,20,0.55)'; ctx.fillRect(x, y, w, hh); }
    if (e.dirty && (kind === 'hotel' || e.overdue)) { ctx.fillStyle = '#7a5b2a'; for (let i = 0; i < 5; i++) ctx.fillRect(x + 6 + i * 5, fy - 1 - (i % 2), 2, 1); }
    if (e.pests) { ctx.fillStyle = '#2a1a0a'; for (let i = 0; i < e.w * 2; i++) ctx.fillRect(x + ((i * 37 + t) % (w - 2)), y + H - 4 - (i * 13 % 9), 1.6, 1); }
    if (e.fire) this.drawFire(x, y, w, t);

    this.drawFacade(e, x, y, w);

    // Rooms waiting for housekeeping get a red trash-can badge instead of a text label.
    const needsClean = !e.fire && !e.pests && ((kind === 'restroom' && e.full) || (e.dirty && (kind === 'hotel' || e.overdue)));
    const bs = Math.min(8, 16 / this.cam.zoom);
    if (needsClean && this.cam.zoom * H >= 18) drawCleanBadge(ctx, x + 2, y + 3, bs);
    // Maintenance hasn't been for 14+ days: a red wrench badge (beside the trash-can badge if both apply).
    const maintLate = !e.fire && needsMaintenance(e) && e.lastMaint != null && game.tick - e.lastMaint >= 14 * TICKS_PER_DAY;
    if (maintLate && this.cam.zoom * H >= 18) drawWrenchBadge(ctx, x + 2 + (needsClean ? bs + 1 : 0), y + 3, bs);
    if (labels) {
      let tag = '';
      if (leasable && !e.leased) tag = def.sale ? 'FOR SALE' : 'FOR LEASE';
      else if (e.fire) tag = 'FIRE!';
      else if (e.bomb && game.bombThreat) { const left = Math.max(0, game.bombThreat.deadline - game.tick); tag = `BOMB · ${Math.floor(left / 60)}h ${String(left % 60).padStart(2, '0')}m`; }
      else if (e.pests) tag = 'PESTS';
      else if (needsClean) tag = '';
      else if (e.powered === false) tag = 'NO POWER';
      else if (e.watered === false) tag = 'NO WATER';
      else if (e.connected === false) tag = 'NO DATA';
      else if (e.linked === false && (kind === 'parking' || kind === 'ramp' || kind === 'recycling')) tag = kind === 'ramp' ? 'NO STREET ACCESS' : kind === 'recycling' ? 'NO TRUCK ACCESS' : 'NO RAMP ACCESS';
      else if (e.accessible === false && !NO_ACCESS_NEEDED.has(kind)) tag = 'NO ACCESS';
      if (tag) {
        let fs = Math.min(5, 11 / this.cam.zoom);
        ctx.font = `700 ${fs}px Inter, system-ui, sans-serif`;
        let tw = ctx.measureText(tag).width;
        if (tw + fs * 0.8 > w - 4) { fs *= (w - 4) / (tw + fs * 0.8); ctx.font = `700 ${fs}px Inter, system-ui, sans-serif`; tw = ctx.measureText(tag).width; }
        ctx.fillStyle = tag.startsWith('FOR') ? 'rgba(20,24,34,0.75)' : 'rgba(150,20,20,0.85)';
        ctx.fillRect(x + 2, y + 4, tw + fs * 0.8, fs * 1.4);
        ctx.fillStyle = '#fff';
        ctx.fillText(tag, x + 2 + fs * 0.4, y + 4 + fs * 1.05);
      }
    }
  }

  // Exterior walls where a room meets open air, a parapet on exposed roofs, and a few rooftop props.
  drawFacade(e, x, y, w) {
    const { ctx, game } = this;
    const hh = ((e.top ?? e.floor) - e.floor + 1) * H;
    if (e.floor < 0) return;
    const r = game.grid.get(e.floor);
    const left = r ? r[e.x - 1] : 0, right = r ? r[e.x + e.w] : 0;
    ctx.fillStyle = '#8b919c';
    if (!left) { ctx.fillRect(x - 2, y, 2, hh); ctx.fillStyle = '#5d636e'; ctx.fillRect(x - 2, y, 1, hh); ctx.fillStyle = '#8b919c'; }
    if (!right) { ctx.fillRect(x + w, y, 2, hh); ctx.fillStyle = '#5d636e'; ctx.fillRect(x + w + 1, y, 1, hh); }
    let exposed = 0;
    for (let i = e.x; i < e.x + e.w; i++) {
      if (!this.cellAbove(e.top ?? e.floor, i)) {
        exposed++;
        ctx.fillStyle = '#9aa0aa'; ctx.fillRect(i * U, y - 3, U, 3);
        ctx.fillStyle = '#c3c8d0'; ctx.fillRect(i * U, y - 3, U, 1);
      }
    }
    if (exposed === e.w && e.w >= 6 && ROOMS[e.type].kind !== 'solar' && e.type !== 'spire') {
      const k = e.id % 5;
      const px = x + ((e.id * 13) % Math.max(1, w - 20)) + 4;
      if (k === 0) { ctx.fillStyle = '#7d848f'; ctx.fillRect(px, y - 9, 12, 6); ctx.fillStyle = '#5d636e'; ctx.fillRect(px + 2, y - 8, 8, 1); ctx.fillRect(px + 2, y - 6, 8, 1); }
      else if (k === 1) { ctx.fillStyle = '#6b4a2b'; ctx.fillRect(px, y - 14, 10, 8); ctx.fillStyle = '#5a3d22'; ctx.fillRect(px + 1, y - 6, 1, 3); ctx.fillRect(px + 8, y - 6, 1, 3); ctx.fillRect(px - 1, y - 15, 12, 1); }
      else if (k === 2) { ctx.fillStyle = '#9aa0aa'; ctx.fillRect(px + 3, y - 18, 1, 15); ctx.fillRect(px, y - 14, 7, 1); ctx.fillStyle = '#ff4d4d'; ctx.fillRect(px + 2.5, y - 19, 2, 1.5); }
    }
  }

  drawFire(x, y, w, t) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(255,90,20,0.35)'; ctx.fillRect(x, y, w, H);
    for (let i = 0; i < w; i += 5) {
      const h = 8 + ((i * 7 + t * 3) % 11);
      ctx.fillStyle = (i + t) % 3 ? '#ff8c1a' : '#ffd23f';
      ctx.beginPath(); ctx.moveTo(x + i, y + H - 2); ctx.lineTo(x + i + 2.5, y + H - 2 - h); ctx.lineTo(x + i + 5, y + H - 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(60,60,60,0.5)'; ctx.fillRect(x, y - 6, w, 6);
  }

  // Destroyed by a bomb: blackened walls, grey ash drifts, scorch streaks, a cracked slab and rubble.
  drawBombed(e, x, y, w, labels) {
    const { ctx } = this, hh = ((e.top ?? e.floor) - e.floor + 1) * H, seed = e.id * 9301;
    const g = ctx.createLinearGradient(0, y, 0, y + hh); g.addColorStop(0, '#141416'); g.addColorStop(0.6, '#26262a'); g.addColorStop(1, '#3a3a3e');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, hh);
    for (let i = 0; i < w / 4; i++) {
      const rx = x + ((seed + i * 37) % 1000) / 1000 * w, ry = y + 3 + ((seed * 3 + i * 53) % 1000) / 1000 * (hh - 8);
      ctx.fillStyle = `rgba(${150 + (i % 3) * 25},${150 + (i % 3) * 25},${155 + (i % 3) * 25},${0.12 + (i % 4) * 0.05})`;
      ctx.beginPath(); ctx.ellipse(rx, ry, 2 + (i % 5), 0.9 + (i % 3) * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 0.5;
    ctx.beginPath(); for (let i = 0; i < w; i += 11) { const s = ((seed + i * 17) % 7) - 3; ctx.moveTo(x + i, y + 2); ctx.lineTo(x + i + 3 + s, y + hh * 0.45); ctx.lineTo(x + i + 1, y + hh - 3); } ctx.stroke();
    ctx.fillStyle = '#4a4a50'; for (let i = 0; i < w; i += 3) { const rh = 1 + ((seed + i * 13) % 4); ctx.fillRect(x + i, y + hh - 2 - rh, 2.6, rh); }   // rubble
    ctx.fillStyle = '#8f8f96'; for (let i = 1; i < w; i += 5) ctx.fillRect(x + i, y + hh - 2.6 - ((seed + i) % 3), 1.2, 0.6);   // ash on the rubble
    ctx.fillStyle = '#2d3038'; ctx.fillRect(x, y + hh - 2, w, 2);
    if (labels) { ctx.font = '600 6px Inter, system-ui, sans-serif'; ctx.fillStyle = '#c9ced6'; ctx.fillText('DESTROYED: REBUILD', x + 3, y + 10); }
  }

  drawDamaged(e, x, y, w, labels) {
    const { ctx } = this;
    ctx.fillStyle = '#2b2622'; ctx.fillRect(x, y, w, H);
    ctx.strokeStyle = '#4a3f36'; ctx.lineWidth = 1;
    ctx.beginPath(); for (let i = 0; i < w; i += 9) { ctx.moveTo(x + i, y + H); ctx.lineTo(x + i + 6, y + 4); } ctx.stroke();
    ctx.fillStyle = '#2d3038'; ctx.fillRect(x, y + H - 2, w, 2);
    if (labels) { ctx.font = '600 6px Inter, system-ui, sans-serif'; ctx.fillStyle = '#ff8a5b'; ctx.fillText('BURNED OUT: REBUILD', x + 3, y + 10); }
  }

  cellAbove(floor, x) {
    const r = this.game.grid.get(floor + 1);
    return r ? r[x] : 0;
  }

  drawSolar(e, x, y, w) {
    const { ctx, game } = this;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // Shaded panels (something built above them) produce nothing: draw them greyed out.
    const shaded = !solarExposed(game, e);
    if (shaded) ctx.filter = 'grayscale(1) brightness(0.65)';
    ctx.drawImage(roomSprite(e, false, true), x, y, w, H);
    if (shaded) ctx.filter = 'none';
  }


  drawShaft(s, view, labels, alpha) {
    const { ctx, game } = this;
    const x = s.x * U, w = s.w * U;
    const yTop = -(s.top + 1) * H, yBot = -s.floor * H;
    if (x > view.x1 || x + w < view.x0 || yTop - H > view.y1 || yBot < view.y0) return;   // (includes the machine room above)
    // Express shafts share the standard elevator's metallic shaft, doors and cabs; only service shafts differ.
    const et = ROOMS[s.type].etype === 'service' ? 'service' : 'standard';
    const wall = et === 'service' ? '#2e2a26' : '#262a33';
    // The shaft runs in front of the rooms: a tinted glass enclosure, so whatever is built behind shows through.
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = wall;
    ctx.fillRect(x, yTop, w, yBot - yTop);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(200,225,245,0.08)'; ctx.fillRect(x + 2, yTop, 1.2, yBot - yTop);   // glass sheen
    // Guide rails and the machine room cap.
    ctx.fillStyle = '#4a505c'; ctx.fillRect(x + 1, yTop, 1, yBot - yTop); ctx.fillRect(x + w - 2, yTop, 1, yBot - yTop);
    // Machine room: one floor tall above the shaft, the same width, housing the traction drive.
    {
      const my = yTop - H, mh = H;
      const lg = (x0, y0, x1, y1, st) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); st.forEach(([k, c]) => g.addColorStop(k, c)); return g; };
      ctx.fillStyle = lg(0, my, 0, yTop, [[0, '#7d828a'], [1, '#5d636c']]); ctx.fillRect(x, my, w, mh);              // concrete housing
      ctx.fillStyle = 'rgba(0,0,0,0.12)'; for (let yy = my + 4; yy < yTop - 1; yy += 4) ctx.fillRect(x, yy, w, 0.25);
      ctx.fillStyle = '#3a3f48'; ctx.fillRect(x - 1, my - 1, w + 2, 2);              // roof slab
      ctx.fillStyle = '#2d3038'; ctx.fillRect(x - 1, yTop - 1, w + 2, 1.2);                                       // floor slab
      ctx.fillStyle = '#3a3f48'; ctx.fillRect(x + 2, my + 3, w * 0.4, 5);                                         // louvred vent
      ctx.fillStyle = '#9aa0aa'; for (let yy = my + 3.6; yy < my + 7.6; yy += 1) ctx.fillRect(x + 2.3, yy, w * 0.4 - 0.6, 0.35);
      const cw = Math.min(8, w * 0.28), cx0 = x + w - cw - 1.5;                                                  // controller cabinet
      ctx.fillStyle = lg(cx0, 0, cx0 + cw, 0, [[0, '#c4cad1'], [0.5, '#e1e5e9'], [1, '#9aa1aa']]); ctx.fillRect(cx0, my + 4, cw, mh - 6);
      ctx.fillStyle = '#7f868f'; ctx.fillRect(cx0 + cw / 2 - 0.1, my + 4, 0.2, mh - 6);
      ctx.fillStyle = Math.floor(this.anim * 2) % 2 ? '#59e37d' : '#2e6b3c'; ctx.fillRect(cx0 + 1, my + 6, 0.8, 0.8);
      ctx.fillStyle = '#ffb02e'; ctx.fillRect(cx0 + 2.2, my + 6, 0.8, 0.8);
      ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.moveTo(cx0 + cw / 2 + 1.6, my + 9.5); ctx.lineTo(cx0 + cw / 2 + 3.2, my + 12.2); ctx.lineTo(cx0 + cw / 2, my + 12.2); ctx.closePath(); ctx.fill();
      // Traction motor and gearbox on a plinth, driving the sheave.
      const sx = x + w * 0.42, sy = yTop - 8.5;
      ctx.fillStyle = '#4a505c'; ctx.fillRect(x + 2, yTop - 4, w * 0.62, 3);
      ctx.fillStyle = lg(0, sy - 3, 0, sy + 3, [[0, '#5a8fc6'], [1, '#2a4c70']]); ctx.fillRect(x + 2.4, sy - 3, w * 0.22, 6.5);
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; for (let fx = x + 3; fx < x + 2.4 + w * 0.22; fx += 1) ctx.fillRect(fx, sy - 2.6, 0.35, 5.8);
      ctx.fillStyle = '#e0b14a'; ctx.fillRect(x + 2.4 + w * 0.22, sy - 1.6, 1.4, 3.4);
      const moving = s.cars.some((c) => c.moving), rad = Math.min(4, w * 0.13);
      ctx.fillStyle = '#3a3f48'; ctx.beginPath(); ctx.arc(sx + rad, sy, rad, 0, 7); ctx.fill();
      ctx.fillStyle = '#6f767e'; ctx.beginPath(); ctx.arc(sx + rad, sy, rad * 0.75, 0, 7); ctx.fill();
      ctx.strokeStyle = '#c4cad1'; ctx.lineWidth = 0.4;
      const ang = moving ? game.tick * 0.9 + this.anim * 4 : 0;
      ctx.beginPath(); for (let k = 0; k < 3; k++) { const a2 = ang + (k * Math.PI) / 3; ctx.moveTo(sx + rad - Math.cos(a2) * rad * 0.7, sy - Math.sin(a2) * rad * 0.7); ctx.lineTo(sx + rad + Math.cos(a2) * rad * 0.7, sy + Math.sin(a2) * rad * 0.7); } ctx.stroke();
      ctx.fillStyle = '#1d1f24'; ctx.beginPath(); ctx.arc(sx + rad, sy, 0.6, 0, 7); ctx.fill();
      ctx.fillStyle = '#6b717c'; ctx.fillRect(sx + rad * 0.3, sy, 0.3, yTop - sy); ctx.fillRect(sx + rad * 1.7, sy, 0.3, yTop - sy);   // hoist ropes into the shaft
    }
    for (let f = s.floor; f <= s.top; f++) {
      const fy = -(f + 1) * H;
      ctx.fillStyle = '#2d3038'; ctx.fillRect(x, -f * H - 2, w, 2);
      if (!s.served[f] && canStop(s, f)) {
        // A floor this elevator skips: its number stays faintly visible, struck through; click it to switch the stop back on.
        const L = this.shaftLabel(s, f);
        if (L) {
          ctx.font = `800 ${L.fs}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = Math.max(0.35, L.fs * 0.12); ctx.strokeStyle = 'rgba(20,22,28,0.5)'; ctx.strokeText(L.label, L.cx, L.cy);
          ctx.fillStyle = 'rgba(190,198,210,0.6)'; ctx.fillText(L.label, L.cx, L.cy);
          const tw = ctx.measureText(L.label).width / 2 + 0.8;
          ctx.strokeStyle = 'rgba(255,110,90,0.9)'; ctx.lineWidth = Math.max(0.35, L.fs * 0.1);
          ctx.beginPath(); ctx.moveTo(L.cx - tw, L.cy + L.fs * 0.3); ctx.lineTo(L.cx + tw, L.cy - L.fs * 0.3); ctx.stroke();
          ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        }
      }
      if (s.served[f]) {
        const q = s.queues[f];
        const calling = q && (q.up.length || q.down.length);
        ctx.fillStyle = calling ? '#ffb347' : '#7fd1ff'; ctx.fillRect(x - 2, fy + 12, 1.5, 2);
      }
    }
    // Landing doors and floor plates on every served floor.
    const big = this.cam.zoom * H >= 40;
    for (let f = s.floor; f <= s.top; f++) {
      if (!s.served[f]) continue;
      const fy = -(f + 1) * H;
      // Frame: dark steel surround with a bright bevel.
      ctx.fillStyle = '#2c3038'; ctx.fillRect(x + 1.5, fy + 6, w - 3, H - 8);
      ctx.fillStyle = '#6a707b'; ctx.fillRect(x + 1.5, fy + 6, w - 3, 0.35);
      ctx.fillStyle = '#1c1f25'; ctx.fillRect(x + 2, fy + 6.5, w - 4, H - 9);
      // Two dark grey leaves with a brushed-metal finish: a soft sheen band, fine vertical grain, polished edges.
      const dh = H - 10, lw = (w - 5) / 2 - 0.25;
      for (const lx of [x + 2.5, x + w / 2 + 0.25]) {
        const g2 = ctx.createLinearGradient(lx, 0, lx + lw, 0);
        g2.addColorStop(0, '#3f444d'); g2.addColorStop(0.35, '#5d636d'); g2.addColorStop(0.55, '#4a4f58'); g2.addColorStop(0.8, '#565c66'); g2.addColorStop(1, '#3a3e46');
        ctx.fillStyle = g2; ctx.fillRect(lx, fy + 7, lw, dh);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        for (let gx = lx + 0.6; gx < lx + lw - 0.3; gx += 0.9) ctx.fillRect(gx, fy + 7, 0.15, dh);
        const sheen = ctx.createLinearGradient(0, fy + 7, 0, fy + 7 + dh);
        sheen.addColorStop(0, 'rgba(255,255,255,0.12)'); sheen.addColorStop(0.4, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(0,0,0,0.18)');
        ctx.fillStyle = sheen; ctx.fillRect(lx, fy + 7, lw, dh);
        ctx.fillStyle = 'rgba(210,216,226,0.35)'; ctx.fillRect(lx, fy + 7, 0.3, dh);
      }
      ctx.fillStyle = '#15171c'; ctx.fillRect(x + w / 2 - 0.25, fy + 7, 0.5, dh);
      ctx.fillStyle = '#1a1d24'; ctx.fillRect(x + w / 2 - 3, fy + 3, 6, 2.5);
      if (big) { ctx.font = '700 2.2px Inter, system-ui, sans-serif'; ctx.fillStyle = '#ffb347'; ctx.textAlign = 'center'; ctx.fillText(floorLabel(f), x + w / 2, fy + 5); ctx.textAlign = 'left'; }
      // The floor number painted large across the landing doors, readable at normal zoom.
      const L = this.shaftLabel(s, f);
      if (L) {
        const { label, fs } = L;
        ctx.font = `800 ${fs}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const cy = fy + 7 + (H - 10) * 0.42;
        ctx.lineWidth = Math.max(0.35, fs * 0.12); ctx.strokeStyle = 'rgba(20,22,28,0.55)';
        ctx.strokeText(label, x + w / 2, cy);
        ctx.fillStyle = 'rgba(238,242,248,0.92)';
        ctx.fillText(label, x + w / 2, cy);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      }
    }
    // Every car uses the full shaft width: extra cars share the column and stack above and below each other.
    const cw = w - 4;
    const atFloor = new Map();
    for (const c of s.cars) { const k = Math.round(c.floor * 2); atFloor.set(k, (atFloor.get(k) || 0) + 1); }
    const order = s.cars.map((c, i) => [c, i]).sort((p, q) => q[0].floor - p[0].floor);   // draw top-down
    order.forEach(([c], rank) => {
      const fl = c.prev != null ? c.prev + (c.floor - c.prev) * alpha : c.floor;
      const cx = x + 2, cy = -(fl + 1) * H + 3, ch = H - 5;
      // Hoist cables run from the machine room to the highest car; the counterweight rides beside it.
      if (rank === 0) {
        ctx.fillStyle = '#6b717c'; ctx.fillRect(cx + cw / 2 - 0.4, yTop, 0.3, cy - yTop); ctx.fillRect(cx + cw / 2 + 0.1, yTop, 0.3, cy - yTop);
        const cwY = yTop + (yBot - cy - ch) * 0.98;
        ctx.fillStyle = '#4a4f59'; ctx.fillRect(cx + cw - 1.6, Math.min(cwY, yBot - 8), 1.2, 7);
        ctx.fillStyle = '#6b717c'; ctx.fillRect(cx + cw - 1.15, yTop, 0.3, Math.max(0, Math.min(cwY, yBot - 8) - yTop));
      }
      const body = et === 'service' ? '#8a7a66' : '#b8bec8';
      // Cab: a cutaway of the inside of the car, so riders are always visible.
      ctx.fillStyle = shade(body, -0.55); ctx.fillRect(cx + 0.25, cy - 1, cw - 0.5, ch + 1.5);   // frame
      ctx.fillStyle = shade(body, -0.2); ctx.fillRect(cx + 0.25, cy - 1, cw - 0.5, 1.2);          // crosshead
      const ix = cx + 1, iw = cw - 2, iy = cy + 1.5, ih = ch - 2.5;
      // Back wall panels: brushed steel (standard and express), padded quilts (service).
      const wall = et === 'service' ? ['#7c7462', '#8a826f', '#5b5446'] : ['#aab1bb', '#bcc3cc', '#8d949e'];
      ctx.fillStyle = wall[0]; ctx.fillRect(ix, iy, iw, ih);
      const pw = iw / Math.max(2, Math.round(iw / 6));
      for (let px = ix; px < ix + iw - 0.1; px += pw) {
        ctx.fillStyle = wall[1]; ctx.fillRect(px + 0.35, iy + 2.2, pw - 0.7, ih - 4.2);
        if (et === 'service') { ctx.fillStyle = 'rgba(0,0,0,0.12)'; for (let qy = iy + 4; qy < iy + ih - 2.5; qy += 2.5) ctx.fillRect(px + 0.35, qy, pw - 0.7, 0.2); }
        else { ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(px + 0.5, iy + 2.2, 0.3, ih - 4.2); }
        ctx.fillStyle = wall[2]; ctx.fillRect(px, iy + 2.2, 0.3, ih - 4.2);
      }
      // Ceiling with a light panel, and a warm pool of light falling on the wall.
      ctx.fillStyle = shade(body, -0.35); ctx.fillRect(ix, iy, iw, 1.8);
      ctx.fillStyle = '#fff6d8'; ctx.fillRect(ix + iw * 0.2, iy + 1.2, iw * 0.6, 0.6);
      const pool = ctx.createLinearGradient(0, iy + 1.8, 0, iy + ih);
      pool.addColorStop(0, 'rgba(255,240,200,0.35)'); pool.addColorStop(0.6, 'rgba(255,240,200,0.06)'); pool.addColorStop(1, 'rgba(0,0,0,0.12)');
      ctx.fillStyle = pool; ctx.fillRect(ix, iy + 1.8, iw, ih - 1.8);
      // Handrail across the back wall, and a call-button panel by the door.
      ctx.fillStyle = '#d9dde3'; ctx.fillRect(ix + 0.4, iy + ih - 7.2, iw - 0.8, 0.45);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(ix + 0.4, iy + ih - 6.75, iw - 0.8, 0.2);
      ctx.fillStyle = '#2d3139'; ctx.fillRect(ix + iw - 1.6, iy + ih - 11, 1.1, 3.6);
      ctx.fillStyle = '#ffd98a'; for (let by = 0; by < 3; by++) ctx.fillRect(ix + iw - 1.3, iy + ih - 10.5 + by * 1.1, 0.5, 0.5);
      // Floor.
      ctx.fillStyle = et === 'service' ? '#4a4c50' : '#5a5f68'; ctx.fillRect(ix, iy + ih - 1, iw, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(ix, iy + ih - 1, iw, 0.2);
      // Riders, facing out.
      const shown = Math.max(0, Math.min(Math.floor((iw - 2) / 3.6), c.passengers.length));
      for (let k = 0; k < shown; k++) { const a = c.passengers[k]; drawPerson(ctx, ix + 2 + k * 3.6, iy + ih - 0.8, a.look || a.kind, a.id, a.stress, 0); }
      // Door leaves pocketed at each side; while the car travels they close to a thin seam of glass.
      const open = c.door > 0 ? 1 : 0;
      const jw = 0.9 + (1 - open) * 0.5;
      ctx.fillStyle = shade(body, -0.25); ctx.fillRect(ix, iy, jw, ih); ctx.fillRect(ix + iw - jw, iy, jw, ih);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(ix + jw - 0.2, iy, 0.2, ih); ctx.fillRect(ix + iw - jw, iy, 0.2, ih);
      if (!open) {
        const glass = ctx.createLinearGradient(ix, iy, ix + iw, iy + ih);
        glass.addColorStop(0, 'rgba(190,215,240,0.10)'); glass.addColorStop(0.45, 'rgba(255,255,255,0.03)'); glass.addColorStop(0.5, 'rgba(255,255,255,0.14)'); glass.addColorStop(0.56, 'rgba(255,255,255,0.03)'); glass.addColorStop(1, 'rgba(190,215,240,0.10)');
        ctx.fillStyle = glass; ctx.fillRect(ix, iy, iw, ih);
      }
      ctx.fillStyle = shade(body, -0.5); ctx.fillRect(cx + 0.25, cy + ch - 0.5, cw - 0.5, 1);
      // Direction display above the doors.
      ctx.fillStyle = '#111'; ctx.fillRect(cx + cw / 2 - 1.5, cy - 0.75, 3, 1.25);
      ctx.fillStyle = c.dir ? '#ffb347' : '#7fe08a';
      if (c.dir > 0) { ctx.fillRect(cx + cw / 2 - 0.25, cy - 0.6, 0.5, 0.3); ctx.fillRect(cx + cw / 2 - 0.75, cy - 0.3, 1.5, 0.3); }
      else if (c.dir < 0) { ctx.fillRect(cx + cw / 2 - 0.75, cy - 0.6, 1.5, 0.3); ctx.fillRect(cx + cw / 2 - 0.25, cy - 0.3, 0.5, 0.3); }
      else ctx.fillRect(cx + cw / 2 - 0.5, cy - 0.55, 1, 0.5);
      // Several cars waiting at the same floor share one spot: show how many.
      const same = atFloor.get(Math.round(c.floor * 2));
      if (same > 1 && order.findIndex(([d]) => Math.round(d.floor * 2) === Math.round(c.floor * 2)) === rank) {
        ctx.fillStyle = 'rgba(20,24,34,0.85)'; ctx.fillRect(cx + cw - 5, cy + 1, 4.6, 3);
        ctx.fillStyle = '#ffd36b'; ctx.font = '700 2.4px Inter, system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(`×${same}`, cx + cw - 2.7, cy + 3.2); ctx.textAlign = 'left';
      }
    });
    for (const key in s.queues) {
      const q = s.queues[key];
      const count = q.up.length + q.down.length;
      if (!count) continue;
      const f = +key, fy = -f * H - 2;
      // The queue grows along the floor with everyone waiting; long waits get an orange, then red, dot overhead.
      const shown = Math.min(count, 150);
      for (let k = 0; k < shown; k++) {
        const a = (k < q.up.length ? q.up : q.down)[k < q.up.length ? k : k - q.up.length];
        if (!a) continue;
        const px = x - 3 - k * 3.6;
        drawPerson(ctx, px, fy, a.look || a.kind, a.id, a.stress, 0);
        const waited = game.tick - a.waitStart;
        if (waited > WAIT_WARN) {
          ctx.fillStyle = waited > WAIT_BAD ? '#ff3b30' : '#ff9f1a';
          ctx.beginPath(); ctx.arc(px, fy - 19.2, 1.1, 0, 7); ctx.fill();
          ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 0.3; ctx.stroke();
        }
      }
      if (count > shown && labels) {
        ctx.font = '700 6px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#ff6b6b';
        ctx.fillText('+' + (count - shown), x - 5 - shown * 3.6 - 10, fy - 6);
      }
    }
  }

  drawAgents(view, alpha) {
    const { ctx, game } = this;
    const f0 = Math.floor(-view.y1 / H) - 1, f1 = Math.ceil(-view.y0 / H) + 1;
    const x0 = view.x0 / U - 2, x1 = view.x1 / U + 2;
    const showInside = this.cam.zoom * H >= 22;
    for (const a of game.agents) {
      if (a.dead || a.floor < f0 || a.floor > f1) continue;
      if (a.state === 'walking') {
        const x = a.pf === a.floor && a.px != null ? a.px + (a.x - a.px) * alpha : a.x;
        if (x < x0 || x > x1) continue;
        drawPerson(ctx, x * U, -a.floor * H - 2, a.look || a.kind, a.id, a.stress, Math.floor(x * 1.5) % 2);
      } else if (showInside && a.state === 'inRoom' && a.roomId) {
        if (a.x < x0 || a.x > x1) continue;
        const room = game.entities.get(a.roomId);
        if (!room || room.fire || room.damaged) continue;
        const kind = ROOMS[room.type].kind;
        if (kind === 'parking' || kind === 'battery' || kind === 'recycling') continue;
        // Residents and guests sleep at night: don't draw them in their rooms.
        const m = game.minuteOfDay;
        if ((kind === 'residential' || kind === 'hotel') && (m < 360 || m > 1380)) continue;
        // Office workers sit at their desks typing, with their screens scrolling; extras stand as if in a meeting.
        if (kind === 'office' && a.homeId === room.id) {
          const seats = officeSeats(room);
          const idx = this.seats.get(room.id) || 0;
          if (idx < seats.length) {
            this.seats.set(room.id, idx + 1);
            const st = seats[idx], rx = room.x * U, ry = -(room.floor + 1) * H;
            const [mx, my, mw, mh] = st.mon;
            for (let k = 0; k < 3; k++) {
              const ly = my + ((this.anim * 1.6 + k * 1.3 + a.id * 0.7) % mh);
              ctx.fillStyle = 'rgba(225,242,255,0.7)';
              ctx.fillRect(rx + mx + 0.4, ry + ly, mw * (0.35 + ((a.id + k * 3) % 5) * 0.1), 0.3);
            }
            drawSeated(ctx, rx + st.x, -a.floor * H - 2, a.look || a.kind, a.id, Math.floor(this.anim * 7 + a.id) % 2 ? 'type1' : 'type0', st.facing);
            continue;
          }
        }
        // Café and restaurant customers sit at tables in pairs, now and then lifting a cup or fork.
        const g2 = groupOf(room.type);
        if (kind === 'commercial' && (g2 === 'cafe' || g2 === 'restaurant')) {
          const idx = this.seats.get(room.id) || 0;
          this.seats.set(room.id, idx + 1);
          const pair = Math.floor(idx / 2), sx = room.x * U + 5 + pair * 9 + (idx % 2) * 5;
          if (sx > room.x * U + room.w * U - (g2 === 'cafe' ? 12 : 6)) continue;   // the room is full: the rest are queueing
          const fyy = -a.floor * H - 2;
          if (idx % 2 === 0) {   // a small table between each pair of seats, with a cup or plate on it
            const tx = sx + 2.2;
            if (g2 === 'cafe') {   // restaurant tables are part of the room art; café tables appear with their customers
              ctx.fillStyle = '#8a6a4a'; ctx.fillRect(tx, fyy - 6.4, 3.6, 0.7);
              ctx.fillStyle = '#4a3a2a'; ctx.fillRect(tx + 1.55, fyy - 5.7, 0.5, 5.7); ctx.fillRect(tx + 0.6, fyy - 0.4, 2.4, 0.4);
            }
            ctx.fillStyle = g2 === 'cafe' ? '#f5f5f5' : '#e8d9b0'; ctx.fillRect(tx + 1, fyy - 7.1, g2 === 'cafe' ? 0.9 : 1.6, 0.7);
          }
          drawSeated(ctx, sx, fyy, a.look || a.kind, a.id, (this.anim * 0.7 + a.id * 0.13) % 4 < 0.6, idx % 2 ? -1 : 1);
          continue;
        }
        drawPerson(ctx, a.x * U, -a.floor * H - 2, a.look || a.kind, a.id, a.stress, 0);
        if (a.awaitingCheckin && a.queuedAt != null && a.checkinUntil == null) {   // long waits at the front desk: orange, then red
          const waited = game.tick - a.queuedAt;
          if (waited > WAIT_WARN) { ctx.fillStyle = waited > WAIT_BAD ? '#ff3b30' : '#ff9f1a'; ctx.beginPath(); ctx.arc(a.x * U, -a.floor * H - 2 - 19.2, 1.1, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 0.3; ctx.stroke(); }
        }
      }
    }
  }

  // People riding escalators: rides the simulation logged are replayed as a figure gliding along the treads
  // (up from the escalator's floor to the next, or down), standing still as the steps carry them.
  drawEscalatorRides(view) {
    const { ctx, game } = this, now = this.anim, DUR = 0.8;
    this.rides ||= [];
    if (game.escRides?.length) {
      // One rider on screen per escalator stands in for everyone using it: a new ride only starts once the last ends.
      const busy = new Set(this.rides.filter((r) => now - r.start < DUR).map((r) => r.id));
      for (const r of game.escRides) {
        if (busy.has(r.id)) continue;
        busy.add(r.id);
        this.rides.push({ ...r, start: now });
      }
      game.escRides.length = 0;
    }
    this.rides = this.rides.filter((r) => now - r.start < DUR && game.entities.has(r.id));
    if (this.cam.zoom * H < 14) return;   // too small to make out
    for (const r of this.rides) {
      const t = (now - r.start) / DUR;
      if (t < 0) continue;
      const e = game.entities.get(r.id);
      const x = e.x * U, w = e.w * U, y = -((e.top ?? e.floor) + 1) * H - H / 2;
      if (x > view.x1 || x + w < view.x0 || y > view.y1 || y + H * 1.5 < view.y0) continue;
      const p = r.up ? t : 1 - t, x0 = 4, x1 = w - 5, flip = Math.abs(e.floor) % 2 === 1;
      const px = x0 + p * (x1 - x0);
      drawPerson(ctx, x + (flip ? w - px : px), y + H * 1.5 - 3.5 - p * H + 1.5, r.look, r.agentId, r.stress, 0);
    }
  }

  drawOverlay(view) {
    const { ctx, game } = this;
    const ov = this.overlay;
    if (ov === 'none') return;
    for (const e of game.entities.values()) {
      if (isShaft(e)) {
        if (ov !== 'traffic') continue;
        const wc = waitingCount(e);
        ctx.fillStyle = `rgba(255,80,80,${Math.min(0.7, wc / 40)})`;
        ctx.fillRect(e.x * U, -(e.top + 1) * H, e.w * U, (e.top - e.floor + 1) * H);
        continue;
      }
      if (PEDESTRIAN.has(e.type)) continue;
      const def = ROOMS[e.type];
      const x = e.x * U, y = -((e.top ?? e.floor) + 1) * H, w = e.w * U, hh = ((e.top ?? e.floor) - e.floor + 1) * H;
      if (x > view.x1 || x + w < view.x0 || y > view.y1 || y + H < view.y0) continue;
      let color = null;
      if (ov === 'satisfaction') {
        if (['office', 'residential', 'hotel'].includes(def.kind) && (e.leased || def.kind === 'hotel')) color = satColor(e.sat);
        else color = 'rgba(30,30,40,0.6)';
      } else if (ov === 'power') {
        if (def.kind === 'solar') color = solarExposed(game, e) ? 'rgba(255,214,0,0.8)' : 'rgba(120,120,120,0.7)';
        else if (def.kind === 'battery') color = 'rgba(120,230,140,0.7)';
        else if (e.powered === false) color = 'rgba(230,40,40,0.75)';
        else if (def.power) color = `rgba(255,190,60,${Math.min(0.7, 0.1 + def.power / 40)})`;
        else color = 'rgba(30,30,40,0.5)';
      } else if (ov === 'water') {
        if (def.kind === 'pump') color = e.powered === false ? 'rgba(230,40,40,0.8)' : 'rgba(60,170,255,0.9)';
        else if (e.watered === false) color = 'rgba(230,40,40,0.75)';
        else if (e.watered) color = 'rgba(90,190,255,0.5)';
        else color = 'rgba(30,30,40,0.5)';
      } else if (ov === 'traffic') {
        color = e.accessible === false ? 'rgba(230,40,40,0.7)' : 'rgba(20,25,40,0.45)';
      }
      if (color) {
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, hh - 2);
        ctx.globalAlpha = 1;
      }
    }
  }

  drawGhost() {
    const gh = this.ghost;
    if (!gh) return;
    const { ctx } = this;
    const lo = Math.min(gh.floor, gh.top ?? gh.floor), hi = Math.max(gh.floor, gh.top ?? gh.floor);
    const x = gh.x * U, y = -(hi + 1) * H, w = gh.w * U, h = (hi - lo + 1) * H;
    ctx.fillStyle = gh.remove ? 'rgba(255,170,60,0.35)' : gh.ok ? 'rgba(90,220,140,0.30)' : 'rgba(240,80,80,0.30)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = gh.remove ? '#ffaa3c' : gh.ok ? '#5adc8c' : '#f05050';
    ctx.lineWidth = 1.5 / this.cam.zoom;
    ctx.strokeRect(x, y, w, h);
    const z = this.cam.zoom;
    ctx.font = `600 ${11 / z}px Inter, system-ui, sans-serif`;
    const text = gh.label || (gh.ok ? `$${gh.cost.toLocaleString('en-US')}` : gh.reason);
    const tw = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(12,14,20,0.85)';
    ctx.fillRect(x, y - 18 / z, tw + 10 / z, 15 / z);
    ctx.fillStyle = gh.remove ? '#ffd9a8' : gh.ok ? '#bff5d2' : '#ffb3b3';
    ctx.fillText(text, x + 5 / z, y - 7 / z);
  }

  drawSelection(e) {
    const { ctx } = this;
    const top = e.top ?? e.floor;
    // A selected mailroom lightly shades every unit whose mailbox it holds.
    if (e.type === 'mailroom') {
      const served = mailAssignments(this.game);
      ctx.fillStyle = 'rgba(255, 240, 170, 0.16)';
      ctx.strokeStyle = 'rgba(255, 240, 170, 0.45)';
      ctx.lineWidth = 1 / this.cam.zoom;
      for (const [id, by] of served) {
        if (by !== e.id) continue;
        const u = this.game.entities.get(id), ut = u.top ?? u.floor;
        ctx.fillRect(u.x * U, -(ut + 1) * H, u.w * U, (ut - u.floor + 1) * H);
        ctx.strokeRect(u.x * U, -(ut + 1) * H, u.w * U, (ut - u.floor + 1) * H);
      }
    }
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 2 / this.cam.zoom;
    ctx.setLineDash([5 / this.cam.zoom, 3 / this.cam.zoom]);
    ctx.strokeRect(e.x * U, -(top + 1) * H, e.w * U, (top - e.floor + 1) * H);
    ctx.setLineDash([]);
  }
}

