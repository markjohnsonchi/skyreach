// Procedural pixel-art room interiors, painted once per (type, width, state) and cached.
// Art is authored in world units (1 unit = 1 world px) but painted at SCALE× density, so half-pixel
// details (bevels, mullions, faces, wallpaper) survive when the renderer zooms in.
import { UNIT_W as U, FLOOR_H as H, STALL_W, ROOMS, FLIPPABLE, telecomRackCount } from './config.js';
import { Rng } from './rng.js';

export const SCALE = 7.5;   // art density: 20% finer again than 6.25× (itself up from the original 4× in steps)
const cache = new Map();
export const spriteStats = { built: 0 };   // how many room sprites have been painted (profiling aid)

// ---------- colour helpers ----------
function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
// Memoised: it runs thousands of times a frame (people, live room details) with a small set of inputs.
const SHADES = new Map();
export function shade(hex, amt) {
  const key = hex + amt;
  let out = SHADES.get(key);
  if (out) return out;
  const [r, g, b] = rgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  out = `#${[f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  if (SHADES.size > 50000) SHADES.clear();
  SHADES.set(key, out);
  return out;
}

function painter(c, S) {
  const r = (x, y, w, h, col) => {
    c.fillStyle = col;
    const X = Math.round(x * S), Y = Math.round(y * S);
    c.fillRect(X, Y, Math.max(1, Math.round((x + w) * S) - X), Math.max(1, Math.round((y + h) * S) - Y));
  };
  // Furniture and fixtures: soft vertical gradient plus thin bevels, like light from the ceiling.
  const box = (x, y, w, h, col) => {
    const X = Math.round(x * S), Y = Math.round(y * S);
    const Wd = Math.max(1, Math.round((x + w) * S) - X), Hd = Math.max(1, Math.round((y + h) * S) - Y);
    const g = c.createLinearGradient(0, Y, 0, Y + Hd);
    g.addColorStop(0, shade(col, 0.16)); g.addColorStop(0.5, col); g.addColorStop(1, shade(col, -0.24));
    c.fillStyle = g; c.fillRect(X, Y, Wd, Hd);
    const hg = c.createLinearGradient(X, 0, X + Wd, 0);
    hg.addColorStop(0, 'rgba(255,255,255,0.06)'); hg.addColorStop(0.7, 'rgba(0,0,0,0)'); hg.addColorStop(1, 'rgba(0,0,0,0.12)');
    c.fillStyle = hg; c.fillRect(X, Y, Wd, Hd);
    r(x, y, w, 0.25, shade(col, 0.38)); r(x, y + h - 0.25, w, 0.25, shade(col, -0.45)); r(x + w - 0.25, y, 0.25, h, shade(col, -0.3));
    // contact shadow on the floor
    if (y + h >= 23.5 && y + h <= 25) { c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(X - S * 0.5, Math.round((y + h) * S) - 1, Wd + S, Math.round(0.6 * S)); }
  };
  const circ = (cx, cy, rad, col) => { c.fillStyle = col; c.beginPath(); c.arc(cx * S, cy * S, rad * S, 0, 7); c.fill(); };
  return { r, box, circ, c, S };
}

// Shared shell: ceiling slab + cornice, textured back wall with wainscot, skirting and floor slab.
function shell(p, W, wall, opts = {}) {
  const { r } = p;
  r(0, 0, W, 2, '#5a5f69'); r(0, 0, W, 0.5, '#757b86'); r(0, 1.5, W, 0.5, '#41454d');
  r(0, 2, W, 21.5, wall);
  r(0, 2, W, 0.5, shade(wall, -0.35)); r(0, 2.5, W, 0.5, shade(wall, 0.2));
  if (opts.texture !== false) for (let x = 1.5; x < W; x += 3) r(x, 3, 0.5, 14, shade(wall, -0.04));
  if (opts.wainscot !== false) {
    r(0, 17, W, 6.5, shade(wall, -0.13)); r(0, 17, W, 0.5, shade(wall, 0.25)); r(0, 17.5, W, 0.5, shade(wall, -0.25));
    for (let x = 6; x < W - 2; x += 12) { r(x, 18.5, 8, 0.5, shade(wall, -0.22)); r(x, 18.5, 0.5, 4, shade(wall, -0.22)); r(x, 22, 8, 0.5, shade(wall, 0.02)); }
  }
  const floor = opts.floor || shade(wall, -0.45);
  r(0, 23.5, W, 1, shade(floor, -0.15)); r(0, 23.5, W, 0.5, shade(floor, 0.2));
  r(0, 24.5, W, 1.5, floor);
  for (let x = 0; x < W; x += 6) r(x, 24.5, 0.5, 1.5, shade(floor, -0.2));
  r(0, 26, W, 2, '#2d3038'); r(0, 26, W, 0.5, '#454a55');
}

function windows(p, W, night, every = 24, y = 5, h = 8, start = 6, solid = false, frame = '#f0f0f0') {
  const { r } = p;
  for (let x = start; x + 10 <= W - 2; x += every) {
    r(x - 1, y - 1, 12, h + 2, frame); r(x - 1, y - 1, 12, 0.5, shade(frame, 0.3)); r(x - 1, y + h + 0.5, 12, 0.5, shade(frame, -0.25));
    r(x, y, 10, h, night ? '#16213f' : '#8cc4ee');
    r(x, y, 10, h / 3, night ? '#1d2a52' : '#b6dcf7');
    if (night) { r(x + 1, y + 1, 1, 0.5, '#e6e9ff'); r(x + 7, y + 2, 0.5, 0.5, '#e6e9ff'); }
    else if (!solid) { r(x + 6, y + 1, 0.5, 2, '#ffffff'); r(x + 6.5, y + 3, 0.5, 2, '#ffffff'); r(x + 1, y + h - 2, 2, 0.5, '#d9efff'); }
    if (solid) { if (!night) { r(x + 1.5, y + h - 3.5, 3, 0.4, 'rgba(255,255,255,0.55)'); r(x + 2.5, y + h - 2.6, 2, 0.4, 'rgba(255,255,255,0.4)'); } }   // one pane of glass
    else { r(x + 4.75, y, 0.5, h, '#e2e2e2'); r(x, y + h / 2, 10, 0.5, '#e2e2e2'); }
    r(x - 1.5, y + h + 1, 13, 1, shade(frame, -0.12)); r(x - 1.5, y + h + 1.5, 13, 0.5, shade(frame, -0.3));
  }
}

function lamps(p, W, lit, every = 16, start = 6) {
  const { r } = p;
  for (let x = start; x < W - 4; x += every) {
    r(x, 2, 4, 1, '#d6dae1'); r(x, 2.5, 4, 0.5, '#aeb3bc');
    if (lit) { r(x + 0.5, 3, 3, 0.5, '#fff6cf'); r(x - 1, 3.5, 6, 1, 'rgba(255,240,180,0.45)'); r(x - 2, 4.5, 8, 2, 'rgba(255,240,180,0.15)'); }
  }
}

function pendant(p, x, lit, col = '#2b2f3a', drop = 4) {
  const { r } = p;
  r(x + 1.75, 2, 0.5, drop, '#444');
  r(x, 2 + drop, 4, 2, col); r(x + 0.5, 2 + drop, 3, 0.5, shade(col, 0.3));
  if (lit) { r(x + 0.5, 4 + drop, 3, 0.5, '#fff1b8'); r(x - 1, 4.5 + drop, 6, 2, 'rgba(255,230,150,0.25)'); }
}

function plant(p, x, y = 24.5, big = false) {
  const { r, box } = p;
  const h = big ? 7 : 5;
  box(x, y - h + 1, 5, h - 1, '#b5653a'); r(x - 0.5, y - h + 1, 6, 1, '#c8774a');
  // Rounded, leafy foliage: overlapping clumps shaded dark underneath and catching light on top.
  const { circ } = p, cx = x + 2.5, top = y - h;
  const clumps = [[-2.2, -2.2, 2.3], [2.2, -2.4, 2.3], [0, -4.2, 2.6], [-1.4, -6.2, 2], [1.6, -6.4, 2.1], [0.1, -8.1, 1.7]];
  for (const [dx, dy, rad] of clumps) circ(cx + dx, top + dy + 0.4, rad, '#2e6e37');
  for (const [dx, dy, rad] of clumps) circ(cx + dx, top + dy, rad * 0.88, '#3f8f4a');
  for (const [dx, dy, rad] of clumps) circ(cx + dx - rad * 0.25, top + dy - rad * 0.3, rad * 0.5, '#56aa5f');
  for (const [dx, dy] of [[-2.8, -3], [1.4, -5.2], [-0.8, -7.4], [2.6, -2.6]]) circ(cx + dx, top + dy, 0.45, '#7fcd88');
}

function chair(p, x, col = '#3a4a6a', facing = 1) {
  const { r } = p;
  r(x, 20, 3, 1, col); r(x + (facing > 0 ? 0 : 2.5), 16.5, 0.5, 4, shade(col, -0.2));
  r(x + 0.5, 21, 0.5, 3.5, '#333'); r(x + 2, 21, 0.5, 3.5, '#333');
}

function table(p, x, w, top, cloth) {
  const { r } = p;
  r(x, 18.5, w, 1, cloth || top); r(x, 18.5, w, 0.5, shade(cloth || top, 0.35));
  if (cloth) r(x, 19.5, w, 2, shade(cloth, -0.08));
  r(x + w / 2 - 0.5, 19.5, 1, 5, '#4a3a2a'); r(x + w / 2 - 2, 24, 4, 0.5, '#4a3a2a');
}

function counter(p, x, w, col, top = '#d9d2c4') {
  const { box, r } = p;
  box(x, 16, w, 8.5, col); r(x - 0.5, 15.5, w + 1, 1, top); r(x - 0.5, 15.5, w + 1, 0.5, shade(top, 0.3));
  for (let i = x + 2; i < x + w - 2; i += 5) r(i, 17.5, 3, 5, shade(col, -0.12));
}

function menuBoard(p, x, y, w, h, bg = '#2b2b2b', ink = '#f5f5f5', lit = false) {
  const { box, r } = p;
  box(x, y, w, h, bg);
  for (let i = 0; i < Math.floor((h - 2) / 1.5); i++) r(x + 1, y + 1 + i * 1.5, (w - 2) * (0.5 + ((i * 37) % 5) / 10), 0.5, ink);
  if (lit) r(x - 0.5, y - 0.5, w + 1, 0.5, 'rgba(255,255,255,0.4)');
}

function shelfWall(p, x, w, colors, rnd, rows = [6, 10.5, 15]) {
  const { r } = p;
  for (const y of rows) {
    r(x, y + 3.5, w, 0.5, '#6b4a2b'); r(x, y + 4, w, 0.5, '#4a3320');
    for (let i = x + 0.5; i < x + w - 1; i += 1.5) { const c = rnd.pick(colors); r(i, y + 3.5 - rnd.range(2, 3.5), 1, 3.5, c); }
  }
}

// ---------- room painters (p, W, opts{night, lit, leased, rnd}) ----------
const ROOM_ART = {
  lobby(p, W, o) { grandLobby(p, W, o, 28); },
  lobby2(p, W, o) { grandLobby(p, W, o, 56); },
  skylobby(p, W, o) {
    // Floor-to-ceiling glass: the city far below and the sky beyond, framed by slim steel mullions.
    const k = kit(p), fl = 24.5, rnd = o.rnd;
    k.F(0, 0, W, 2, '#4a515c'); k.F(0, 0, W, 0.5, '#6a727e');
    const sky = o.night ? [[0, '#0b1230'], [0.7, '#1f2d5c'], [1, '#3a3f6e']] : [[0, '#5ea4e0'], [0.7, '#a9d3f2'], [1, '#e3f1fb']];
    k.F(0, 2, W, fl - 2, k.lg(0, 2, 0, fl, sky));
    if (o.night) for (let i = 0; i < W / 3; i++) k.ell((i * 37.3) % W, 3 + ((i * 13.7) % 9), 0.12, 0.12, 'rgba(230,235,255,0.8)');
    else for (let i = 0; i < W / 30; i++) { const cx = (i * 47 + 11) % W, cy = 5 + (i % 3) * 2.2; k.ell(cx, cy, 4, 0.9, 'rgba(255,255,255,0.75)'); k.ell(cx + 2, cy - 0.5, 2.4, 0.8, 'rgba(255,255,255,0.75)'); }
    // Distant towers far below, hazy toward the horizon.
    for (let x = -2; x < W; ) {
      const bw = 3 + rnd.next() * 5, bh = 3 + rnd.next() * 6, by = fl - bh;
      k.F(x, by, bw, bh, o.night ? 'rgba(40,52,90,0.95)' : 'rgba(120,150,180,0.55)');
      if (o.night) for (let wy = by + 0.8; wy < fl - 0.5; wy += 1.3) for (let wx = x + 0.6; wx < x + bw - 0.6; wx += 1.2) if (rnd.next() < 0.45) k.F(wx, wy, 0.5, 0.5, '#ffd98a');
      x += bw + 0.6 + rnd.next() * 1.5;
    }
    k.F(0, fl - 5, W, 5, o.night ? 'rgba(30,40,80,0.25)' : 'rgba(230,240,250,0.35)');   // haze
    // Mullions, a slim transom rail and glass reflections.
    for (let x = 0; x <= W; x += 10) { k.F(x - 0.3, 2, 0.6, fl - 2, k.lg(x - 0.3, 0, x + 0.3, 0, [[0, '#7d8792'], [0.5, '#d4dae0'], [1, '#6e7782']])); }
    k.F(0, 2, W, 0.5, '#8a939e');
    for (let x = 3; x < W; x += 10) k.P([[x, 2.5], [x + 2.2, 2.5], [x - 2, fl], [x - 4.2, fl]], 'rgba(255,255,255,0.10)');
    // Glass balustrade along the window.
    k.F(0, fl - 4.5, W, 4.5, 'rgba(200,230,245,0.18)'); k.F(0, fl - 4.7, W, 0.35, '#c9d2da');
    if (o.lit) for (let x = 5; x < W; x += 10) { k.ell(x, 2.4, 1, 0.22, '#fff6d8'); k.glow(x, 4, 5, 'rgba(255,245,210,0.18)'); }
    // Low white benches and tall planters.
    for (let x = 8; x + 10 <= W - 2; x += 30) {
      k.rr(x, fl - 2.6, 10, 1.2, 0.4, '#f2f2f0'); k.F(x + 1, fl - 1.4, 0.6, 1.4, '#9aa1ab'); k.F(x + 8.4, fl - 1.4, 0.6, 1.4, '#9aa1ab');
      const px = x + 16;
      if (px + 3 < W) {
        k.rr(px, fl - 3.2, 3, 3.2, 0.3, k.lg(px, 0, px + 3, 0, [[0, '#3a3f46'], [1, '#1f2328']]));
        for (let l = 0; l < 7; l++) k.ell(px + 1.5 + Math.cos(l) * 1.2, fl - 5 - (l % 3) * 1.6, 0.9, 1.8, l % 2 ? '#4f9a52' : '#3d8a46', Math.cos(l) * 0.5);
      }
    }
    // Wayfinding totem in the middle of wider lobbies.
    if (W >= 40) {
      const cx = W / 2;
      k.rr(cx - 3.2, fl - 12, 6.4, 12, 0.4, '#1f2937'); k.F(cx - 3.2, fl - 12, 6.4, 0.6, '#6fb3ff');
      k.text('SKY', cx, fl - 9.6, 1.7, '#ffffff', '800'); k.text('LOBBY', cx, fl - 7.7, 1.5, '#cfe3ff', '700');
      for (let i = 0; i < 3; i++) k.F(cx - 2.2, fl - 5.6 + i * 1.3, 4.4, 0.5, ['#e63946', '#2f6fe4', '#21a36b'][i]);
    }
    // Polished dark stone floor with a sheen of reflected sky.
    k.F(0, fl, W, 1.5, k.lg(0, fl, 0, fl + 1.5, [[0, '#3a414c'], [1, '#262b33']]));
    k.F(0, fl, W, 0.4, o.night ? 'rgba(120,140,200,0.25)' : 'rgba(200,225,245,0.45)');
    k.F(0, 26, W, 2, '#2d3038'); k.F(0, 26, W, 0.5, '#454a55');
  },
  skybridge(p, W, o) {
    // All-glass walkway between two towers: sky and the city far below seen straight through, braced by a
    // brushed-aluminium Warren truss (top and bottom chords, posts and alternating diagonals) with bolted gussets.
    const k = kit(p), fl = 24.5, rnd = o.rnd;
    const sky = o.night ? [[0, '#0b1230'], [0.7, '#1f2d5c'], [1, '#3a3f6e']] : [[0, '#5ea4e0'], [0.7, '#a9d3f2'], [1, '#e3f1fb']];
    k.F(0, 0, W, 26, k.lg(0, 0, 0, 26, sky));
    if (o.night) for (let i = 0; i < W / 3; i++) k.ell((i * 37.3) % W, 3 + ((i * 13.7) % 9), 0.12, 0.12, 'rgba(230,235,255,0.8)');
    else for (let i = 0; i < W / 30; i++) { const cx = (i * 47 + 19) % W, cy = 6 + (i % 3) * 2.2; k.ell(cx, cy, 4, 0.9, 'rgba(255,255,255,0.7)'); k.ell(cx + 2, cy - 0.5, 2.4, 0.8, 'rgba(255,255,255,0.7)'); }
    for (let x = -2; x < W; ) {
      const bw = 3 + rnd.next() * 5, bh = 2 + rnd.next() * 5, by = fl - bh;
      k.F(x, by, bw, bh, o.night ? 'rgba(40,52,90,0.9)' : 'rgba(120,150,180,0.45)');
      if (o.night) for (let wy = by + 0.8; wy < fl - 0.5; wy += 1.3) for (let wx = x + 0.6; wx < x + bw - 0.6; wx += 1.2) if (rnd.next() < 0.4) k.F(wx, wy, 0.5, 0.5, '#ffd98a');
      x += bw + 0.8 + rnd.next() * 2;
    }
    // Glass skin: a tinted roof light, slim glazing bars and diagonal reflections.
    k.F(0, 0, W, 26, o.night ? 'rgba(90,140,200,0.10)' : 'rgba(200,235,250,0.16)');
    k.F(0, 0.6, W, 1.4, 'rgba(170,210,235,0.45)');
    for (let x = 4; x <= W; x += 8) k.F(x - 0.15, 2, 0.3, fl - 2, 'rgba(210,225,235,0.55)');
    for (let x = 2; x < W; x += 8) k.P([[x, 2.5], [x + 1.6, 2.5], [x - 1.4, fl], [x - 3, fl]], 'rgba(255,255,255,0.12)');
    if (o.lit) for (let x = 4; x < W; x += 16) { k.ell(x, 2.6, 0.9, 0.2, '#fff6d8'); k.glow(x, 4, 4, 'rgba(255,245,210,0.16)'); }
    // Aluminium truss.
    const al = (x0, x1) => k.lg(x0, 0, x1, 0, [[0, '#8e98a3'], [0.5, '#e6ebf0'], [1, '#7b8590']]);
    const alH = (y0, y1) => k.lg(0, y0, 0, y1, [[0, '#eef2f5'], [0.5, '#b9c2cb'], [1, '#7b8590']]);
    const top = 2, bot = fl - 1.2, n = Math.max(1, Math.round(W / 8)), pw = W / n;
    for (let i = 0; i < n; i++) {
      const x0 = i * pw, x1 = x0 + pw;
      const [a, b] = i % 2 ? [[x0, top + 1], [x1, bot]] : [[x0, bot], [x1, top + 1]];
      k.ln([a, b], '#7b8590', 0.9); k.ln([a, b], '#dfe5ea', 0.45);
    }
    for (let i = 0; i <= n; i++) { const x = Math.min(W - 0.6, Math.max(0, i * pw - 0.45)); k.F(x, top, 0.9, bot - top, al(x, x + 0.9)); }
    k.F(0, top, W, 1.3, alH(top, top + 1.3)); k.F(0, bot - 0.2, W, 1.4, alH(bot - 0.2, bot + 1.2));
    for (let i = 0; i <= n; i++) for (const gy of [top + 0.65, bot + 0.5]) {
      const gx = Math.min(W - 1, Math.max(1, i * pw));
      k.P([[gx - 1.4, gy - 0.9], [gx + 1.4, gy - 0.9], [gx + 1.4, gy + 0.9], [gx - 1.4, gy + 0.9]], 'rgba(120,130,140,0.55)');
      k.ell(gx - 0.8, gy, 0.18, 0.18, '#4a525c'); k.ell(gx + 0.8, gy, 0.18, 0.18, '#4a525c');
    }
    // Walkway: a glass balustrade, a pale stone deck and an aluminium fascia over open air.
    k.F(0, fl - 4.4, W, 4.4, 'rgba(200,230,245,0.14)'); k.F(0, fl - 4.6, W, 0.3, '#c9d2da');
    k.F(0, fl, W, 1.5, k.lg(0, fl, 0, fl + 1.5, [[0, '#d8dde2'], [1, '#9aa3ad']]));
    k.F(0, fl, W, 0.3, o.night ? 'rgba(120,140,200,0.3)' : 'rgba(255,255,255,0.6)');
    k.F(0, 26, W, 2, alH(26, 28)); k.F(0, 27.6, W, 0.4, 'rgba(0,0,0,0.25)');
  },
  // Offices come in four designs, rotated as they are placed (o.look): classic, open studio, executive,
  // creative studio. All office types use tall single-pane windows.
  hotel(p, W, o) { hotelRoom(p, W, o, 1); },
  twin(p, W, o) { hotelRoom(p, W, o, 2); },
  suite(p, W, o) { hotelRoom(p, W, o, 3); },

  // ---- Shops ----
  shop(p, W, o) {
    // Fashion boutique: chrome rails of hanging shirts, dresses and coats (shaped, shaded fabric with seams and
    // folds), shoes beneath, a dressed mannequin and the till.
    const { r, box, circ, c, S } = p;
    shell(p, W, '#f6e3e8', { floor: '#ece8e4', wainscot: false });
    for (let x = 1; x < W; x += 9) { r(x, 4, 7, 0.2, '#e8cdd4'); r(x, 4, 0.2, 18, '#ecd3d9'); }               // wall panel moulding
    lamps(p, W, o.lit, 12);
    const P = (pts, fill) => { c.fillStyle = fill; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x * S, y * S) : c.moveTo(x * S, y * S))); c.closePath(); c.fill(); };
    const fabric = (x0, x1, col) => { const g = c.createLinearGradient(x0 * S, 0, x1 * S, 0); g.addColorStop(0, shade(col, -0.22)); g.addColorStop(0.35, shade(col, 0.12)); g.addColorStop(0.7, col); g.addColorStop(1, shade(col, -0.3)); return g; };
    const line = (pts, col, wd = 0.18) => { c.strokeStyle = col; c.lineWidth = wd * S; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x * S, y * S) : c.moveTo(x * S, y * S))); c.stroke(); };
    const hanger = (cx, y) => { c.strokeStyle = '#9aa0a8'; c.lineWidth = 0.18 * S; c.beginPath(); c.arc(cx * S, (y - 0.55) * S, 0.4 * S, Math.PI, 0.2); c.stroke(); line([[cx - 1.5, y + 0.6], [cx, y], [cx + 1.5, y + 0.6]], '#c7a86a', 0.22); };
    const shirt = (cx, y, col) => {
      const g = fabric(cx - 2, cx + 2, col);
      P([[cx - 1.5, y + 0.6], [cx - 2.3, y + 1.2], [cx - 2.6, y + 4.6], [cx - 1.9, y + 4.7], [cx - 1.6, y + 2.6], [cx - 1.5, y + 7.4], [cx + 1.5, y + 7.4], [cx + 1.6, y + 2.6], [cx + 1.9, y + 4.7], [cx + 2.6, y + 4.6], [cx + 2.3, y + 1.2], [cx + 1.5, y + 0.6]], g);
      P([[cx - 0.6, y + 0.5], [cx, y + 1.4], [cx + 0.6, y + 0.5]], shade(col, -0.35));                       // collar
      line([[cx, y + 1.4], [cx, y + 7.3]], shade(col, -0.25), 0.12);                                          // placket
      for (let k = 0; k < 4; k++) circ(cx + 0.25, y + 2 + k * 1.35, 0.12, shade(col, 0.45));
      line([[cx - 1.5, y + 7.1], [cx + 1.5, y + 7.1]], shade(col, -0.3), 0.15);                              // hem
    };
    const dress = (cx, y, col) => {
      const g = fabric(cx - 2.4, cx + 2.4, col);
      P([[cx - 1.1, y + 0.6], [cx - 1.3, y + 3.6], [cx - 2.4, y + 10.2], [cx + 2.4, y + 10.2], [cx + 1.3, y + 3.6], [cx + 1.1, y + 0.6], [cx + 0.4, y + 1.4], [cx - 0.4, y + 1.4]], g);
      line([[cx - 1.3, y + 3.6], [cx + 1.3, y + 3.6]], shade(col, -0.4), 0.22);                              // waist seam
      for (const dx of [-1.2, -0.2, 0.9]) line([[cx + dx * 0.5, y + 3.8], [cx + dx, y + 10.1]], shade(col, -0.18), 0.12);   // skirt folds
      line([[cx - 2.4, y + 10.1], [cx + 2.4, y + 10.1]], shade(col, 0.25), 0.15);
    };
    const coat = (cx, y, col) => {
      const g = fabric(cx - 2.1, cx + 2.1, col);
      P([[cx - 1.6, y + 0.6], [cx - 2.2, y + 1.3], [cx - 2.4, y + 9.4], [cx + 2.4, y + 9.4], [cx + 2.2, y + 1.3], [cx + 1.6, y + 0.6]], g);
      P([[cx - 0.7, y + 0.6], [cx - 0.1, y + 4.2], [cx - 1.3, y + 2.2]], shade(col, -0.3));                   // lapels
      P([[cx + 0.7, y + 0.6], [cx + 0.1, y + 4.2], [cx + 1.3, y + 2.2]], shade(col, -0.3));
      line([[cx, y + 4.2], [cx, y + 9.3]], shade(col, -0.35), 0.13);
      for (let k = 0; k < 3; k++) circ(cx + 0.45, y + 5 + k * 1.4, 0.16, '#2b2b2b');
      for (const sx of [-1.5, 1.5]) line([[cx + sx - 0.7, y + 6.6], [cx + sx + 0.7, y + 6.6]], shade(col, -0.35), 0.15);   // pockets
      line([[cx - 2.2, y + 1.4], [cx - 2.35, y + 8.5]], shade(col, -0.45), 0.12); line([[cx + 2.2, y + 1.4], [cx + 2.35, y + 8.5]], shade(col, -0.45), 0.12);
    };
    const palette = ['#c8385a', '#2f5d8a', '#e7b94c', '#3a8f7a', '#2e2f3a', '#e68a6b', '#8a5bb0', '#f2efe8', '#6b4a3a', '#9cc3d9'];
    const kinds = [shirt, dress, coat];
    for (let x = 3, rack = 0; x + 12 <= W - 14; x += 15, rack++) {
      // Chrome rail on two posts with splayed feet.
      r(x, 6.6, 12, 0.45, '#b9bfc7'); r(x, 6.6, 12, 0.15, '#eef1f4');
      for (const px of [x, x + 11.6]) { r(px, 6.6, 0.4, 17.4, '#a3a9b1'); r(px - 1, 24, 2.4, 0.4, '#8d939b'); }
      for (let k = 0; k < 3; k++) {
        const cx = x + 2.4 + k * 3.6, col = o.rnd.pick(palette), kind = kinds[(rack + k) % 3];
        hanger(cx, 7.3); kind(cx, 7.3, col);
      }
      // A pair of shoes under each rail.
      for (const sx of [x + 3, x + 7.5]) { const sc = o.rnd.pick(['#2b2b2b', '#8a3b2b', '#d8c7a8', '#c8385a']); P([[sx, 24.5], [sx, 23.4], [sx + 1, 23.2], [sx + 2.6, 23.9], [sx + 2.6, 24.5]], sc); P([[sx + 0.4, 23.3], [sx + 1, 23.2], [sx + 1.2, 23.6]], shade(sc, 0.3)); }
    }
    // Mannequin in a belted dress, on a stand.
    const mx = W - 15;
    circ(mx, 8.6, 1.05, '#efe7dc'); r(mx - 0.3, 9.5, 0.6, 0.8, '#e5dccf');
    dress(mx, 9.6, '#1f3a5f'); line([[mx - 1.3, 13.3], [mx + 1.3, 13.3]], '#c9a24a', 0.3);
    r(mx - 0.2, 19.8, 0.4, 4.2, '#7a7f87'); r(mx - 1.6, 24, 3.2, 0.5, '#5d636d');
    // Counter with the till and a shopping bag.
    box(W - 12, 17, 10, 7.5, '#b85c7a'); r(W - 12, 17, 10, 0.6, '#f2e6ea');
    box(W - 10, 14.2, 4.6, 2.8, '#2b2f3a'); r(W - 9.5, 14.6, 3.6, 1.2, o.lit ? '#9ed8ff' : '#3a4558');
    P([[W - 4.8, 17], [W - 4.5, 13.8], [W - 2.4, 13.8], [W - 2.1, 17]], '#f2c7d3'); c.strokeStyle = '#8a3b55'; c.lineWidth = 0.15 * S; c.beginPath(); c.arc((W - 3.45) * S, 13.8 * S, 0.7 * S, Math.PI, 0); c.stroke();
  },
  // Square stalls (STALL_W units = 24 px wide, 24 px clear height), seen end-on. Cars are drawn live by the renderer.
  parking(p, W) {
    const { r, box, c, S } = p;
    shell(p, W, '#6f747b', { floor: '#3f4349', wainscot: false, texture: false });
    const SW = STALL_W * U, CW = 2.6;   // half-column width at each side of a stall
    // A half-round concrete column: shaded like a cylinder, with a yellow safety band around its middle.
    const halfCol = (x0, facing) => {
      const g = c.createLinearGradient(x0 * S, 0, (x0 + CW) * S, 0);
      if (facing > 0) { g.addColorStop(0, '#d7d6d1'); g.addColorStop(0.35, '#bdbcb6'); g.addColorStop(1, '#7c7b77'); }
      else { g.addColorStop(0, '#7c7b77'); g.addColorStop(0.65, '#bdbcb6'); g.addColorStop(1, '#d7d6d1'); }
      c.fillStyle = g; c.fillRect(x0 * S, 3 * S, CW * S, 21.5 * S);
      const yb = c.createLinearGradient(x0 * S, 0, (x0 + CW) * S, 0);
      if (facing > 0) { yb.addColorStop(0, '#ffe08a'); yb.addColorStop(0.4, '#f0c94a'); yb.addColorStop(1, '#9c7f25'); }
      else { yb.addColorStop(0, '#9c7f25'); yb.addColorStop(0.6, '#f0c94a'); yb.addColorStop(1, '#ffe08a'); }
      c.fillStyle = yb; c.fillRect(x0 * S, 12 * S, CW * S, 2.6 * S);
      r(x0, 3, CW, 0.5, '#5c5f63');                       // where it meets the slab above
      r(x0, 23.8, CW, 0.7, 'rgba(0,0,0,0.3)');            // contact shadow
    };
    for (let i = 0, x = 0; x + SW <= W + 0.01; i++, x += SW) {
      r(x + CW, 3.5, SW - 2 * CW, 20, '#646970');
      // Painted lower wall with a blue level stripe, water stains from the slab, and form-tie holes.
      c.fillStyle = '#545960'; c.fillRect((x + CW) * S, 15.5 * S, (SW - 2 * CW) * S, 8 * S);
      r(x + CW, 15, SW - 2 * CW, 0.55, '#2b4a7a'); r(x + CW, 15.55, SW - 2 * CW, 0.15, 'rgba(255,255,255,0.15)');
      for (let d = 0; d < 3; d++) { const dx = x + CW + 2 + ((i * 7 + d * 5) % Math.max(1, SW - 2 * CW - 4)); const g = c.createLinearGradient(0, 3.5 * S, 0, (8 + d * 2) * S); g.addColorStop(0, 'rgba(40,36,30,0.18)'); g.addColorStop(1, 'rgba(40,36,30,0)'); c.fillStyle = g; c.fillRect(dx * S, 3.5 * S, (0.6 + d * 0.3) * S, (4.5 + d * 2) * S); }
      for (let fx = x + CW + 2.5; fx < x + SW - CW - 1; fx += 4) for (const fy of [10.5, 19]) { r(fx, fy, 0.45, 0.45, 'rgba(0,0,0,0.3)'); r(fx + 0.1, fy + 0.1, 0.2, 0.2, 'rgba(255,255,255,0.08)'); }
      r(x + CW, 3.5, SW - 2 * CW, 0.8, 'rgba(0,0,0,0.18)');
      if (i % 3 === 1) {   // fire extinguisher cabinet beside the column
        const ex = x + SW - CW - 4.2;
        r(ex, 9.6, 3, 4.6, '#a8232a'); r(ex + 0.3, 9.9, 2.4, 4, '#c9353a'); r(ex + 0.5, 10.2, 2, 2.2, 'rgba(255,255,255,0.18)');
        r(ex + 1.05, 10.6, 0.9, 2.8, '#e04a3a'); r(ex + 1.25, 10.2, 0.5, 0.5, '#222'); r(ex + 0.6, 14.5, 1.8, 0.5, '#f2f2f2');
      }
      // Stall number painted on the back wall.
      box(x + SW / 2 - 3, 5, 6, 4, '#2b4a7a'); r(x + SW / 2 - 2.2, 5.8, 1.2, 2.4, '#ffffff'); r(x + SW / 2 - 1, 5.8, 0.6, 1, '#ffffff');
      const num = String(i + 1);
      for (let k = 0; k < num.length; k++) r(x + SW / 2 + 0.2 + k * 1.1, 6, 0.8, 2, '#ffffff');
      r(x + 3, 23.6, SW - 6, 0.4, 'rgba(0,0,0,0.25)');
      r(x + 4, 22.8, 1.5, 1.6, '#4a4e54'); r(x + SW - 5.5, 22.8, 1.5, 1.6, '#4a4e54');   // wheel stops
      r(x + CW + 0.4, 23.5, 0.5, 1, '#e8e8e8'); r(x + SW - CW - 0.9, 23.5, 0.5, 1, '#e8e8e8');   // painted stall lines
      halfCol(x, 1);                // right half of the column at the stall's left edge
      halfCol(x + SW - CW, -1);     // left half of the column at its right edge
    }
    // Ceiling services: a ventilation duct, a red sprinkler main with heads, and a cable tray.
    const duct = c.createLinearGradient(0, 2.1 * S, 0, 3.3 * S); duct.addColorStop(0, '#b9bcc0'); duct.addColorStop(0.5, '#8d9196'); duct.addColorStop(1, '#5f6368');
    c.fillStyle = duct; c.fillRect(0, 2.1 * S, W * S, 1.2 * S);
    for (let x = 4; x < W; x += 9) r(x, 2.1, 0.3, 1.2, 'rgba(0,0,0,0.25)');
    r(0, 3.5, W, 0.45, '#b4282e'); r(0, 3.5, W, 0.12, '#e0605a');
    for (let x = 3; x < W; x += 7.5) { r(x, 3.95, 0.3, 0.6, '#9a9da2'); r(x - 0.35, 4.5, 1, 0.25, '#c8c2a0'); }
    r(0, 4.1, W, 0.18, '#3a3d42');
    lamps(p, W, true, STALL_W * U, STALL_W * U / 2 - 2);
  },
  security(p, W, o) {
    const { r, box } = p;
    // Board-formed concrete walls, like the Shuttle Stop: panel joints, form-tie holes and weathering.
    shell(p, W, '#a3a19b', { floor: '#47566a', wainscot: false, texture: false });
    for (let x = 0; x < W; x += 16) r(x, 3, 0.3, 20.5, 'rgba(0,0,0,0.16)');
    for (const y of [9.5, 16.5]) r(0, y, W, 0.25, 'rgba(0,0,0,0.12)');
    for (let x = 4; x < W; x += 8) for (const y of [6.2, 13, 20]) r(x, y, 0.5, 0.5, 'rgba(0,0,0,0.28)');
    for (let i = 0; i < 14; i++) { const x = (i * 37) % W, y = 4 + ((i * 13) % 17); r(x, y, 3 + (i % 3), 2 + (i % 4), 'rgba(80,76,68,0.07)'); }
    // Two more CCTV monitors beside the lockers once the team grows past its first two officers.
    if (o.look2) for (let i = 0; i < 2; i++) { const sx = W - 25.5, sy = 4 + i * 7; box(sx, sy, 10, 6, '#1d2433'); r(sx + 0.5, sy + 0.5, 9, 5, o.lit ? ['#9be37d', '#7fd1ff'][i] : '#2e3a52'); if (o.lit) r(sx + 1, sy + 1, 3, 2, 'rgba(255,255,255,0.3)'); }
    for (let i = 0; i < 4; i++) { const sx = 3 + (i % 2) * 11, sy = 4 + Math.floor(i / 2) * 7; box(sx, sy, 10, 6, '#1d2433'); r(sx + 0.5, sy + 0.5, 9, 5, o.lit ? ['#7fd1ff', '#9be37d', '#7fd1ff', '#c3d9f5'][i] : '#2e3a52'); if (o.lit) r(sx + 1, sy + 1, 3, 2, 'rgba(255,255,255,0.3)'); }
    box(2, 18, 22, 6.5, '#3d4a5c'); r(5, 17, 4, 1, '#222'); r(14, 17, 5, 1, '#222');
    box(W - 14, 6, 12, 18.5, '#6b7a8c'); r(W - 8.25, 6, 0.5, 18.5, '#4d5a6a'); r(W - 10, 14, 0.5, 2, '#ccc'); r(W - 6, 14, 0.5, 2, '#ccc');
    // Gold badge under the SECURITY sign (the sign itself is drawn by drawRoomSign), a site-plan board and a
    // radio charging rack in the middle of the room.
    const mx = W / 2;
    r(mx - 2.2, 11.6, 4.4, 3.2, '#d4a933'); r(mx - 1.6, 14.8, 3.2, 1, '#d4a933'); r(mx - 0.8, 15.8, 1.6, 0.8, '#d4a933'); r(mx - 0.8, 12.4, 1.6, 1.6, '#1d3557');
    box(mx + 7, 11, 14, 8, '#e8e2d4'); r(mx + 8, 12, 12, 6, '#cfd8c8');
    for (let k = 0; k < 4; k++) r(mx + 8.5 + k * 2.8, 12.6 + (k % 2) * 2.4, 2.2, 1.8, ['#9fb7d6', '#d6b49f', '#b7d69f', '#d69fb7'][k]);
    r(mx + 13, 14.5, 0.8, 0.8, '#d23b2e');
    box(mx - 22, 16, 12, 2.2, '#3a4150');
    for (let k = 0; k < 5; k++) { r(mx - 21 + k * 2.3, 13, 1.1, 3, '#222'); r(mx - 20.8 + k * 2.3, 12.6, 0.4, 0.5, '#222'); r(mx - 20.8 + k * 2.3, 16.6, 0.6, 0.4, o.lit ? '#59e37d' : '#2e6b3c'); }
  },
  // Medical Clinic: a small waiting lobby with reception on the left, a big red cross on the wall in the
  // centre, and a private patient room behind a glass partition at the far end.
  // Recycling Center: a double-height sorting hall with a conveyor, a baler and a truck bay with bins.
  garden(p, W, o) {
    // Sky Garden: a glazed winter garden. Sky and neighbouring towers through the glazing; trees with layered,
    // leafy canopies; stone planters with clipped hedges and flowers; a slatted bench, lamp posts and a gravel path.
    const k = kit(p), rnd = o.rnd, n = o.night, fl = 24.5;
    k.F(0, 0, W, 2, '#4a505b'); k.F(0, 0, W, 0.5, '#6b727e'); k.F(0, 1.6, W, 0.4, '#2e333b');
    k.F(0, 2, W, fl - 2, k.lg(0, 2, 0, fl, n ? [[0, '#0a1028'], [1, '#26345e']] : [[0, '#7fb8e8'], [1, '#d8eef8']]));
    if (n) for (let i = 0; i < 30; i++) k.F(rnd.next() * W, 2.5 + rnd.next() * 6, 0.16, 0.16, 'rgba(255,255,255,0.7)');
    else for (let i = 0; i < 3; i++) { const cx = rnd.next() * W, cy = 4 + rnd.next() * 3; for (let j = 0; j < 4; j++) k.ell(cx + j * 1.6, cy - (j % 2) * 0.5, 2, 0.9, 'rgba(255,255,255,0.7)'); }
    // Neighbouring towers seen through the glass.
    for (let x = -2; x < W;) {
      const bw = 6 + rnd.next() * 8, bh = 6 + rnd.next() * 11, col = n ? shade('#121a36', rnd.next() * 0.1) : shade('#9db4c8', (rnd.next() - 0.5) * 0.14);
      k.F(x, fl - 4 - bh, bw, bh + 4, col); k.F(x, fl - 4 - bh, bw, 0.3, n ? 'rgba(140,160,220,0.25)' : 'rgba(255,255,255,0.4)');
      for (let wy = fl - 3.4 - bh; wy < fl - 4; wy += 1.2) for (let wx = x + 0.6; wx < x + bw - 0.6; wx += 1.1)
        k.F(wx, wy, 0.5, 0.6, n ? (rnd.next() < 0.35 ? '#ffd98a' : 'rgba(255,255,255,0.04)') : 'rgba(255,255,255,0.22)');
      x += bw + 1 + rnd.next() * 3;
    }
    if (!n) k.F(0, 2, W, fl - 2, 'rgba(235,245,250,0.16)');                                   // atmospheric haze
    // Glazing grid: white mullions and a transom, with a soft reflection across the panes.
    for (let x = 0; x <= W; x += 8) { k.F(x - 0.25, 2, 0.5, fl - 2, '#e8eef2'); k.F(x + 0.1, 2, 0.15, fl - 2, '#9fb0bd'); }
    k.F(0, 7.8, W, 0.4, '#e8eef2'); k.F(0, 8.1, W, 0.12, '#9fb0bd');
    for (let x = 2; x < W; x += 24) k.P([[x, 2], [x + 4, 2], [x - 2, fl - 3], [x - 6, fl - 3]], n ? 'rgba(140,170,230,0.05)' : 'rgba(255,255,255,0.12)');
    // Trees: a tapered trunk with branches and a canopy built from many leaf clusters, lit from the top left.
    const tree = (cx, h, s) => {
      const top = fl - 3 - h;
      k.P([[cx - 0.8, fl - 3], [cx - 0.35, top + 3], [cx + 0.35, top + 3], [cx + 0.9, fl - 3]], k.lg(cx - 0.9, 0, cx + 0.9, 0, [[0, '#3a2618'], [0.45, '#7a5a40'], [1, '#3a2618']]));
      k.ln([[cx, top + 5.5], [cx - 2.6 * s, top + 2.2]], '#5a4030', 0.35); k.ln([[cx, top + 4.4], [cx + 2.4 * s, top + 1.4]], '#5a4030', 0.3); k.ln([[cx, top + 6.4], [cx + 1.8 * s, top + 3.8]], '#5a4030', 0.25);
      const greens = n ? ['#10281a', '#173822', '#1f4a2b', '#2a5a35'] : ['#24572c', '#357a3b', '#4f9a4c', '#78bb66'];
      for (let pass = 0; pass < greens.length; pass++) for (let i = 0; i < 30; i++) {
        const a = rnd.next() * Math.PI * 2, rr = Math.sqrt(rnd.next()) * (1 - pass * 0.14);
        const lx = cx + Math.cos(a) * 4.4 * s * rr - pass * 0.35, ly = top + 1.6 - Math.sin(a) * 3.2 * s * rr - pass * 0.45;
        k.ell(lx, ly, (1.05 - pass * 0.16) * s, (0.8 - pass * 0.12) * s, greens[pass], rnd.next());
      }
      if (!n) for (let i = 0; i < 8; i++) k.ell(cx - 2 * s + rnd.next() * 2.6 * s, top - 0.6 - rnd.next() * 2 * s, 0.25, 0.2, '#a9dc8c');
    };
    const big = Math.max(1, Math.round(W / 34));
    for (let i = 0; i < big; i++) tree(W * (i + 0.5) / big + (i % 2 ? 3 : -3), 13 + (i % 2) * 1.5, 1.05);
    for (let i = 0; i < big - 1; i++) tree(W * (i + 1) / big, 8.5, 0.62);
    // Stone planter along the back with a clipped hedge and a strip of flowers.
    k.F(0, fl - 3, W, 3, k.lg(0, fl - 3, 0, fl, [[0, '#cfc8ba'], [1, '#9a9284']])); k.F(0, fl - 3, W, 0.45, '#e6e0d4'); k.F(0, fl - 2.55, W, 0.2, 'rgba(0,0,0,0.18)');
    for (let x = 0; x < W; x += 10) k.F(x, fl - 2.5, 0.15, 2.5, 'rgba(0,0,0,0.2)');
    const hedge = n ? ['#123020', '#1a4029', '#245234'] : ['#2b6a33', '#3c8541', '#5aa452'];
    for (let pass = 0; pass < 3; pass++) for (let x = -0.5; x < W + 1; x += 1.3) k.ell(x + pass * 0.2, fl - 3.6 - pass * 0.25 + Math.sin(x * 2.1) * 0.12, 1.1 - pass * 0.25, 0.95 - pass * 0.2, hedge[pass]);
    for (let x = 0.6; x < W; x += 0.9 + rnd.next() * 0.6) {
      const fy = fl - 4.7 - rnd.next() * 0.5, col = rnd.pick(['#ff6b8b', '#ffd166', '#ffffff', '#c77dff', '#ff9f43', '#f2a7b8']);
      k.ln([[x, fy + 0.3], [x, fl - 3.8]], '#3f7f3a', 0.08);
      for (let a = 0; a < 5; a++) k.ell(x + Math.cos(a * 1.257) * 0.22, fy + Math.sin(a * 1.257) * 0.22, 0.17, 0.17, n ? shade(col, -0.55) : col);
      k.ell(x, fy, 0.09, 0.09, '#f5c518');
    }
    // Slatted bench with cast-iron ends in the middle of the path.
    const bx = W / 2 - 6;
    for (let i = 0; i < 3; i++) k.rr(bx, 18.4 + i * 0.95, 12, 0.6, 0.15, k.lg(0, 18.4 + i, 0, 19 + i, [[0, '#b07a46'], [1, '#7a5030']]));
    k.rr(bx - 0.4, 21.3, 12.8, 0.8, 0.2, k.lg(0, 21.3, 0, 22.1, [[0, '#b98250'], [1, '#7a5030']]));
    for (const lx of [bx + 0.4, bx + 10.8]) { k.ln([[lx, 18.2], [lx + 0.2, 21.3], [lx - 0.3, fl]], '#23262b', 0.35); k.ln([[lx + 0.2, 22.1], [lx + 0.9, fl]], '#23262b', 0.3); }
    // Lamp posts with lanterns, glowing at night.
    for (const lx of [W * 0.25, W * 0.75]) {
      k.F(lx - 0.25, 12.6, 0.5, fl - 12.6, '#2b2f36'); k.F(lx - 0.6, fl - 1.2, 1.2, 1.2, '#2b2f36');
      k.P([[lx - 1.1, 11], [lx + 1.1, 11], [lx + 0.7, 12.8], [lx - 0.7, 12.8]], '#2b2f36'); k.P([[lx - 0.6, 10.2], [lx + 0.6, 10.2], [lx + 1.1, 11], [lx - 1.1, 11]], '#3a3f48');
      k.F(lx - 0.6, 11.2, 1.2, 1.4, n || o.lit ? (n ? '#ffe6a0' : '#f4ead0') : '#cfd6dc');
      if (n && o.lit) k.glow(lx, 11.9, 6, 'rgba(255,220,140,0.4)');
    }
    // Gravel path with scattered stones, then the slab.
    k.F(0, fl, W, 1.5, k.lg(0, fl, 0, fl + 1.5, [[0, '#c9bfa8'], [1, '#a3987f']]));
    for (let i = 0; i < W * 3; i++) k.F(rnd.next() * W, fl + 0.1 + rnd.next() * 1.3, 0.18, 0.12, rnd.pick(['#8a806a', '#e2d9c4', '#b0a58c']));
    k.F(0, 26, W, 2, '#2d3038'); k.F(0, 26, W, 0.5, '#454a55');
  },
  spire(p, W, o) {
    // Sky Spire observation deck: raked floor-to-ceiling glazing onto the sky and the city far below, a glass
    // balustrade, coin telescopes, benches, info plaques and a small SKY DECK kiosk. The mast is drawn live.
    const k = kit(p), rnd = o.rnd, n = o.night, fl = 24.5, hz = 12.5;
    k.F(0, 0, W, 2, '#4a505b'); k.F(0, 0, W, 0.5, '#6b727e'); k.F(0, 1.6, W, 0.4, '#2e333b');
    k.F(0, 2, W, hz - 2, k.lg(0, 2, 0, hz, n ? [[0, '#060a1c'], [1, '#1c2752']] : [[0, '#4f93db'], [1, '#cfe6f6']]));
    if (n) for (let i = 0; i < 90; i++) k.F(rnd.next() * W, 2.4 + rnd.next() * 8, 0.18, 0.18, `rgba(255,255,255,${(0.35 + rnd.next() * 0.6).toFixed(2)})`);
    else for (let i = 0; i < 7; i++) { const cx = rnd.next() * W, cy = 4 + rnd.next() * 5, s = 1.6 + rnd.next() * 2.4; for (let j = 0; j < 5; j++) k.ell(cx + (j - 2) * s * 0.7, cy + Math.abs(j - 2) * 0.3, s * (1 - Math.abs(j - 2) * 0.18), s * 0.42, 'rgba(255,255,255,0.78)'); }
    // The city far below: a hazy ridge on the horizon, then rows of rooftops growing larger toward the bottom.
    k.F(0, hz, W, fl - hz, k.lg(0, hz, 0, fl, n ? [[0, '#1a2044'], [1, '#090c1e']] : [[0, '#c4d4e0'], [1, '#7f97aa']]));
    k.P([[0, hz], [W * 0.15, hz - 0.8], [W * 0.3, hz - 0.2], [W * 0.5, hz - 1.1], [W * 0.7, hz - 0.3], [W * 0.85, hz - 0.9], [W, hz - 0.2], [W, hz + 0.6], [0, hz + 0.6]], n ? '#121834' : '#a5b8c8');
    for (let row = 0; row < 4; row++) {
      const yb = hz + 1.4 + row * 2.6, sc = 0.55 + row * 0.42;
      for (let x = -2 + rnd.next() * 3; x < W;) {
        const bw = (1.4 + rnd.next() * 2.4) * sc, bh = (0.8 + rnd.next() * 2.2) * sc;
        const col = n ? shade('#1a2140', rnd.next() * 0.12 - row * 0.08) : shade('#7a8ea2', (rnd.next() - 0.5) * 0.14 - row * 0.06);
        k.F(x, yb - bh, bw, bh + 3, col);
        k.F(x, yb - bh, bw, 0.2 * sc, n ? 'rgba(120,140,200,0.3)' : 'rgba(255,255,255,0.4)');
        if (n) { for (let wy = yb - bh + 0.4; wy < yb + 2; wy += 0.7 * sc) for (let wx = x + 0.3; wx < x + bw - 0.3; wx += 0.6 * sc) if (rnd.next() < 0.3) k.F(wx, wy, 0.22 * sc, 0.22 * sc, rnd.pick(['#ffd98a', '#ffe9b8', '#bfe0ff'])); }
        else for (let wy = yb - bh + 0.5; wy < yb + 2; wy += 0.7 * sc) k.F(x + 0.25, wy, bw - 0.5, 0.12 * sc, 'rgba(255,255,255,0.14)');
        x += bw + 0.3 * sc;
      }
      if (!n) k.F(0, yb - 3, W, 3, `rgba(220,232,242,${(0.22 - row * 0.05).toFixed(2)})`);
    }
    // Raked mullions (the glass leans outward), a transom and broad reflections.
    for (let x = 0; x <= W; x += 10) { k.P([[x - 0.5, 2], [x + 0.5, 2], [x + 1.3, fl], [x + 0.3, fl]], '#363d48'); k.P([[x - 0.5, 2], [x - 0.15, 2], [x + 0.65, fl], [x + 0.3, fl]], '#7a8492'); }
    k.F(0, 8.6, W, 0.5, '#363d48'); k.F(0, 8.6, W, 0.15, '#7a8492');
    for (let x = 4; x < W; x += 22) k.P([[x, 2], [x + 3.5, 2], [x - 1.5, fl], [x - 5, fl]], n ? 'rgba(120,150,220,0.05)' : 'rgba(255,255,255,0.12)');
    // LED cove along the ceiling.
    k.F(0, 2, W, 0.55, o.lit ? '#fff3d6' : '#cfd4da'); if (o.lit) for (let x = 8; x < W; x += 16) k.glow(x, 2.6, 5, 'rgba(255,240,210,0.22)');
    // Glass balustrade with a brushed-steel handrail.
    k.F(0, 18.2, W, fl - 18.2, n ? 'rgba(150,180,230,0.1)' : 'rgba(210,235,248,0.22)');
    for (let x = 0; x < W; x += 5) k.F(x, 18.4, 0.25, fl - 18.4, 'rgba(150,165,180,0.75)');
    k.F(0, 17.8, W, 0.6, k.lg(0, 17.8, 0, 18.4, [[0, '#eef1f4'], [1, '#858d97']]));
    // Coin telescopes on pedestals.
    const scope = (x) => {
      k.F(x - 0.35, 18, 0.7, fl - 18, k.lg(x - 0.35, 0, x + 0.35, 0, [[0, '#2a2e35'], [0.5, '#5a606a'], [1, '#2a2e35']])); k.rr(x - 1.6, fl - 0.7, 3.2, 0.7, 0.3, '#2b2f36');
      k.rr(x - 1.3, 16.8, 2.6, 1.5, 0.4, '#226b5d');
      k.P([[x - 2.6, 14.4], [x + 2.4, 13.3], [x + 2.9, 15.4], [x - 2.1, 16.5]], k.lg(0, 13.3, 0, 16.5, [[0, '#5cc2ae'], [1, '#1f5e52']]));
      k.ell(x + 2.65, 14.35, 0.45, 1.05, '#121417', -0.22); k.ell(x + 2.7, 14.1, 0.18, 0.35, 'rgba(160,200,255,0.6)', -0.22);
      k.rr(x - 3.5, 14.9, 1.2, 1.1, 0.3, '#16181c');
      k.F(x - 0.7, 17.2, 1.4, 0.5, '#d4b04a');
    };
    // Benches, information plaques and potted plants.
    const bench = (x) => { k.rr(x, 20.6, 12, 1, 0.3, k.lg(0, 20.6, 0, 21.6, [[0, '#a8743e'], [1, '#6b4426']])); for (const lx of [x + 1, x + 10.4]) k.F(lx, 21.6, 0.6, fl - 21.6, '#3a3f48'); };
    const plaque = (x) => { k.F(x - 0.15, 18.6, 0.3, fl - 18.6, '#3a3f48'); k.P([[x - 2.2, 17.4], [x + 2.2, 17.4], [x + 2.2, 19.6], [x - 2.2, 20.2]], '#1f2a36'); for (let i = 0; i < 3; i++) k.F(x - 1.7, 17.9 + i * 0.6, 3.4 - i * 0.6, 0.18, '#c9d6e2'); };
    const cx = W / 2;
    for (const x of [12, cx - 28, cx + 28, W - 12]) scope(x);
    for (const x of [22, W - 34]) bench(x);
    for (const x of [cx - 38, cx + 38]) plaque(x);
    plant(p, 1.5, fl, true); plant(p, W - 6.5, fl, true);
    // SKY DECK kiosk: a curved counter, an espresso machine, a menu screen and a hanging sign.
    k.F(cx - 7, 2.55, 0.25, 1.6, '#3a3f48'); k.F(cx + 6.75, 2.55, 0.25, 1.6, '#3a3f48');
    k.rr(cx - 9, 4, 18, 3.2, 0.4, '#1f2a36'); k.text('SKY DECK', cx, 5.7, 2, o.lit ? '#ffe2a8' : '#c9b58a', '800');
    if (o.lit) k.glow(cx, 5.6, 9, 'rgba(255,220,150,0.18)');
    k.rr(cx - 6, 10, 12, 4.4, 0.3, '#16181c'); k.F(cx - 5.5, 10.5, 11, 3.4, o.lit ? k.lg(cx - 5.5, 10.5, cx + 5.5, 13.9, [[0, '#2a4a7a'], [1, '#1a2a4a']]) : '#202632');
    if (o.lit) for (let i = 0; i < 4; i++) { k.F(cx - 4.8, 11 + i * 0.75, 6 - (i % 2) * 2, 0.25, '#e6eefc'); k.F(cx + 2.6, 11 + i * 0.75, 1.6, 0.25, '#ffd36b'); }
    k.rr(cx - 3.5, 13.2 + 2, 3.6, 2.4, 0.3, '#c3c8cf'); k.F(cx - 3.1, 15.6, 2.8, 0.5, '#2b2f36'); k.F(cx - 2.4, 16.6, 0.3, 0.6, '#555'); k.F(cx - 1.1, 16.6, 0.3, 0.6, '#555');
    for (let i = 0; i < 3; i++) mug(k, cx + 1.4 + i * 1.6, 17.6, ['#f4f1ea', '#2f9e8f', '#f4f1ea'][i], 1);
    counterRich(k, cx - 10, 20, '#2f3a48', '#e8e4dc', 17.6, fl);
    k.F(cx - 10, 19.2, 20, 0.25, o.lit ? 'rgba(255,214,140,0.7)' : 'rgba(255,214,140,0.2)');
    // Polished stone floor with a reflection, then the slab.
    k.F(0, fl, W, 1.5, k.lg(0, fl, 0, fl + 1.5, [[0, '#d2d5d9'], [1, '#8f949a']]));
    for (let x = 0; x < W; x += 8) k.F(x, fl, 0.1, 1.5, 'rgba(0,0,0,0.18)');
    k.F(0, fl, W, 0.25, 'rgba(255,255,255,0.35)');
    k.F(0, 26, W, 2, '#2d3038'); k.F(0, 26, W, 0.5, '#454a55');
  },
  // Parking ramp seen head-on: the left lane climbs away (up), the right lane drops away (down).
  // The street-level ramp (B1) also has a barrier gate and pay station on its up lane.
  ramp(p, W, o) {
    // Seen head-on: two curved tunnel lanes either side of a round concrete pier. The left lane's road climbs and
    // curves away out of sight (up to the level above); the right lane's ceiling sweeps down as the road curves
    // away below (down to the level beneath). Dark walls with lit vertical strips recede round each curve.
    const { r, c, S } = p;
    shell(p, W, '#7c7f86', { floor: '#3f4248', wainscot: false, texture: false });
    const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x * S, y * S) : c.moveTo(x * S, y * S))); c.closePath(); c.fill(); };
    const grad = (x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0 * S, y0 * S, x1 * S, y1 * S); for (const [k, col] of stops) g.addColorStop(k, col); return g; };
    const mid = W / 2, yb = 24.5, top = 3.5, pr = 9;            // pier half-width
    const L0 = 2, L1 = mid - pr, R0 = mid + pr, R1 = W - 6;     // lane extents
    const strip = o.lit ? '#bfe8cf' : '#7d9a88';
    // Tunnel walls: dark, with vertical light strips that bunch up as the wall curves away.
    const walls = (x0, x1, towards) => {
      c.fillStyle = grad(x0, 0, x1, 0, towards > 0 ? [[0, '#3b3e44'], [1, '#1f2125']] : [[0, '#1f2125'], [1, '#3b3e44']]);
      c.fillRect(x0 * S, top * S, (x1 - x0) * S, (yb - top) * S);
      for (let k = 0; k < 9; k++) {
        const t = Math.pow(k / 9, 1.6), x = towards > 0 ? x0 + 2 + t * (x1 - x0 - 4) : x1 - 2 - t * (x1 - x0 - 4);
        const h = (yb - top) * (0.55 - 0.25 * t), yc = (top + yb) / 2 - 1;
        r(x, yc - h / 2, 0.5 - 0.25 * t, h, strip);
        r(x - 0.6, yc - h / 2, 1.7 - 0.6 * t, h, `rgba(190,232,207,${o.lit ? 0.12 : 0.05})`);
        r(x + 0.8, top + 0.5, 0.25, yb - top - 1, 'rgba(0,0,0,0.25)');                                   // panel seam
      }
    };
    walls(L0, L1, -1);   // left lane recedes toward the outer (left) side
    walls(R0, R1, 1);    // right lane recedes toward the outer (right) side
    // UP lane: the road surface rises and curves away toward the left wall.
    c.fillStyle = grad(0, yb, 0, yb - 11, [[0, '#9a9da3'], [1, '#c9ccd1']]);
    c.beginPath(); c.moveTo(L1 * S, yb * S); c.lineTo(L0 * S, yb * S); c.lineTo(L0 * S, (yb - 10.5) * S);
    c.quadraticCurveTo((L0 + (L1 - L0) * 0.45) * S, (yb - 6.8) * S, L1 * S, (yb - 1.2) * S); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 0.3 * S;
    c.beginPath(); c.moveTo(L0 * S, (yb - 10.5) * S); c.quadraticCurveTo((L0 + (L1 - L0) * 0.45) * S, (yb - 6.8) * S, L1 * S, (yb - 1.2) * S); c.stroke();
    c.setLineDash([1.2 * S, 1 * S]); c.strokeStyle = '#f2c230'; c.lineWidth = 0.4 * S;
    c.beginPath(); c.moveTo(L0 * S, (yb - 5) * S); c.quadraticCurveTo((L0 + (L1 - L0) * 0.5) * S, (yb - 2.6) * S, L1 * S, (yb - 0.4) * S); c.stroke(); c.setLineDash([]);
    // DOWN lane: a pale ceiling sweeps down toward the far wall as the road drops away below.
    c.fillStyle = grad(0, top, 0, top + 9, [[0, '#d5d8dd'], [1, '#a7abb2']]);
    c.beginPath(); c.moveTo(R0 * S, top * S); c.lineTo(R1 * S, top * S); c.lineTo(R1 * S, (top + 3.2) * S);
    c.quadraticCurveTo((R0 + (R1 - R0) * 0.55) * S, (top + 6) * S, R0 * S, (top + 9) * S); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 0.3 * S;
    c.beginPath(); c.moveTo(R1 * S, (top + 3.2) * S); c.quadraticCurveTo((R0 + (R1 - R0) * 0.55) * S, (top + 6) * S, R0 * S, (top + 9) * S); c.stroke();
    c.fillStyle = grad(0, yb - 2.5, 0, yb, [[0, '#55585e'], [1, '#8d9096']]); c.fillRect(R0 * S, (yb - 2.2) * S, (R1 - R0) * S, 2.2 * S);   // road dropping away
    // Ceiling lights and lane signs hanging near the pier.
    const lamp = (x, col) => { r(x - 2.2, top + 0.2, 4.4, 1, '#2a2c31'); r(x - 1.6, top + 0.5, 3.2, 0.6, o.lit ? col : shade(col, -0.5)); if (o.lit) r(x - 3, top + 1.1, 6, 1.6, 'rgba(255,255,255,0.08)'); };
    lamp(L0 + (L1 - L0) * 0.55, '#5dff8a'); lamp(R0 + (R1 - R0) * 0.45, '#ffb02e');
    const sign = (x, label) => { r(x - 5, top + 2.2, 10, 3, '#1f2228'); c.fillStyle = '#f2f2f2'; c.font = `700 ${2 * S}px Inter, system-ui, sans-serif`; c.textAlign = 'center'; c.fillText(label, x * S, (top + 4.6) * S); c.textAlign = 'left'; };
    sign(L1 - 7, o.gate ? 'EXIT ↑' : 'UP ↑'); sign(R0 + 7, 'DOWN ↓');
    // The round concrete pier: cylinder shading, a sign plate and a hazard band at its foot.
    const pier = (x0, x1) => {
      c.fillStyle = grad(x0, 0, x1, 0, [[0, '#8a8d93'], [0.3, '#e1e3e6'], [0.55, '#c8cbcf'], [1, '#7a7d83']]);
      c.fillRect(x0 * S, top * S, (x1 - x0) * S, (yb - top) * S);
      for (let x = x0 + 1; x < x1; x += 1.4) r(x, top, 0.12, yb - top, 'rgba(0,0,0,0.06)');                // brushed formwork
      c.save(); c.beginPath(); c.rect(x0 * S, (yb - 3.4) * S, (x1 - x0) * S, 3.4 * S); c.clip();
      c.fillStyle = '#1e1e1e'; c.fillRect(x0 * S, (yb - 3.4) * S, (x1 - x0) * S, 3.4 * S);
      c.fillStyle = '#f2c230';
      for (let x = x0 - 4; x < x1 + 4; x += 2) { c.beginPath(); c.moveTo(x * S, yb * S); c.lineTo((x + 1) * S, yb * S); c.lineTo((x + 4.4) * S, (yb - 3.4) * S); c.lineTo((x + 3.4) * S, (yb - 3.4) * S); c.closePath(); c.fill(); }
      c.restore();
      r(x0, yb - 3.6, x1 - x0, 0.25, 'rgba(255,255,255,0.4)');
    };
    pier(mid - pr, mid + pr);
    pier(W - 6, W);
    // Sign on the main pier: the blue P (with a red top bar at the street entrance).
    const sx = mid - 4.5;
    r(sx - 0.4, 6.6, 9.8, 9, 'rgba(0,0,0,0.25)');
    r(sx, 6.2, 9, 9, '#2050c8'); if (o.gate) r(sx, 6.2, 9, 0.9, '#e0453a');
    c.fillStyle = '#fff'; c.font = `800 ${6.6 * S}px Inter, system-ui, sans-serif`; c.textAlign = 'center'; c.fillText('P', (sx + 4.5) * S, 13.8 * S); c.textAlign = 'left';
    r(0, top, L0, yb - top, '#6c6f76');
    if (o.gate) {
      // Barrier across the entrance: two posts and a hazard-striped boom.
      for (const x of [L0 + 0.6, L1 - 2.2]) { r(x, 13, 1.6, yb - 13, '#7a5236'); r(x, 13, 1.6, 0.5, '#9a7050'); }
      const by = 15.5;
      c.save(); c.beginPath(); c.rect((L0 + 2.2) * S, by * S, (L1 - L0 - 4.4) * S, 2 * S); c.clip();
      c.fillStyle = '#1e1e1e'; c.fillRect((L0 + 2.2) * S, by * S, (L1 - L0 - 4.4) * S, 2 * S);
      c.fillStyle = '#f2c230';
      for (let x = L0; x < L1 + 2; x += 1.6) { c.beginPath(); c.moveTo(x * S, (by + 2) * S); c.lineTo((x + 0.8) * S, (by + 2) * S); c.lineTo((x + 2.8) * S, by * S); c.lineTo((x + 2) * S, by * S); c.closePath(); c.fill(); }
      c.restore();
    }
  },
  // Shuttle Stop: a covered bay in the garage with a parked shuttle bus, shelter, bench and timetable.
  shuttle(p, W, o) {
    const { r, box, circ, c, S } = p;
    shell(p, W, '#a3a19b', { floor: '#4f555c', wainscot: false, texture: false });
    // Board-formed concrete wall: panel joints and form-tie holes.
    for (let x = 0; x < W; x += 16) r(x, 3, 0.3, 20.5, 'rgba(0,0,0,0.16)');
    for (const y of [9.5, 16.5]) r(0, y, W, 0.25, 'rgba(0,0,0,0.12)');
    for (let x = 4; x < W; x += 8) for (const y of [6.2, 13, 20]) r(x, y, 0.5, 0.5, 'rgba(0,0,0,0.28)');
    for (let i = 0; i < 18; i++) { const x = (i * 37) % W, y = 4 + ((i * 13) % 17); r(x, y, 3 + (i % 3), 2 + (i % 4), 'rgba(80,76,68,0.07)'); }
    // Steel I-beam columns standing in front of the wall.
    for (let x = 10; x < W - 4; x += 30) {
      r(x - 1.4, 3, 2.8, 20.6, '#4c5866'); r(x - 2, 3, 4, 0.8, '#5d6a79'); r(x - 2, 22.8, 4, 0.8, '#3b4550');
      r(x - 1.4, 3, 0.5, 20.6, '#6f7d8d'); r(x + 0.9, 3, 0.5, 20.6, '#36404b');
      for (let y = 5; y < 22; y += 4) { r(x - 0.4, y, 0.5, 0.5, '#8e9aa8'); }
      r(x - 2.4, 23.4, 4.8, 0.4, 'rgba(0,0,0,0.3)');
    }
    // TRANSIT in big raised letters on the concrete.
    c.save();
    c.font = `800 ${4.6 * S}px Inter, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const tx = Math.min(54, W * 0.42) * S, ty = 6.2 * S;
    if (c.letterSpacing !== undefined) c.letterSpacing = `${0.6 * S}px`;
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillText('TRANSIT', tx + 0.3 * S, ty + 0.35 * S);
    c.fillStyle = o.lit ? '#f4f1e8' : '#d9d5ca'; c.fillText('TRANSIT', tx, ty);
    c.restore();
    r(0, 23.6, W, 0.9, '#f2c230'); for (let x = 0; x < W; x += 4) r(x, 23.6, 2, 0.9, '#2b2b2b');                     // kerb
    {
      const k = kit(p);
      // Ceiling services: duct, sprinkler main, cable tray.
      k.F(0, 2.1, W, 1.1, k.lg(0, 2.1, 0, 3.2, [[0, '#b9bcc0'], [0.5, '#8d9196'], [1, '#5f6368']])); for (let x = 4; x < W; x += 9) k.F(x, 2.1, 0.3, 1.1, 'rgba(0,0,0,0.25)');
      k.F(0, 3.35, W, 0.4, '#b4282e'); for (let x = 3; x < W; x += 7.5) { k.F(x, 3.75, 0.3, 0.5, '#9a9da2'); k.F(x - 0.35, 4.2, 1, 0.22, '#c8c2a0'); }
      // Route map panel between the TRANSIT letters and the shelter.
      const mx = o.look2 ? 44 : 72;   // between steel columns, clear of the second shelter
      if (mx + 22 < W - 36) {
        k.rr(mx, 9, 22, 9, 0.4, '#2b3038'); k.F(mx + 0.5, 9.5, 21, 8, '#f4f2ec');
        k.text('ROUTES', mx + 4.2, 10.6, 1.2, '#1d3557', '800');
        const lineCols = ['#2f9e8f', '#e85d75', '#2f6fe4', '#f5a623'];
        lineCols.forEach((col, li) => { const y0 = 12 + li * 1.4; k.ln([[mx + 1.5, y0], [mx + 8, y0], [mx + 11, y0 + (li % 2 ? 1 : -0.6)], [mx + 20.5, y0 + (li % 2 ? 1 : -0.6)]], col, 0.32); });
        for (let s2 = 0; s2 < 5; s2++) { const sx2 = mx + 2.5 + s2 * 4.3; k.ell(sx2, 14.1, 0.4, 0.4, '#fff'); k.arc(sx2, 14.1, 0.4, 0, 7, '#333', 0.1); }
        if (o.lit) k.glow(mx + 11, 13.5, 9, 'rgba(255,250,235,0.18)');
      }
      // Hanging LED departures board in front of the shelter.
      const dx = W - 33;
      k.F(dx + 4, 4.3, 0.2, 0.5, '#333'); k.F(dx + 15.8, 4.3, 0.2, 0.5, '#333');
      k.rr(dx, 4.7, 20, 2.1, 0.3, '#16181c'); k.F(dx + 0.3, 4.95, 19.4, 1.6, '#0b0d10');
      if (o.lit) { k.text('NEXT SHUTTLE', dx + 7, 5.8, 1.05, '#ffb02e', '700', 'ui-monospace, Menlo, monospace'); k.text('2 MIN', dx + 16.6, 5.8, 1.05, '#59e37d', '700', 'ui-monospace, Menlo, monospace'); }
      // Caged bulkhead lights on the concrete.
      for (const x of o.look2 ? [25] : [25, 55]) { k.rr(x - 1.2, 9.6, 2.4, 1.6, 0.6, '#2b2f36'); k.rr(x - 0.9, 9.85, 1.8, 1.1, 0.5, o.lit ? '#fff1c8' : '#9aa0a8'); k.ln([[x, 9.7], [x, 11.1]], '#2b2f36', 0.1); if (o.lit) k.glow(x, 10.4, 5, 'rgba(255,236,190,0.3)'); }
    }
    // The shuttle bus itself is drawn live (it comes and goes); see drawShuttleBus.
    // Shelter with a bench, a timetable and a stop sign.
    const shelter = (sx) => {
      r(sx, 7, 26, 1.2, '#3a4150'); r(sx + 1, 8.2, 0.8, 15.4, '#3a4150'); r(sx + 24.2, 8.2, 0.8, 15.4, '#3a4150');
      r(sx + 1.8, 8.2, 22.4, 13, 'rgba(185,220,240,0.25)');
      box(sx + 4, 19, 14, 1.2, '#7a5236'); r(sx + 5, 20.2, 0.6, 3.4, '#333'); r(sx + 16.4, 20.2, 0.6, 3.4, '#333');
    };
    const sx = W - 36;
    shelter(sx);
    if (o.look2) shelter(sx - 28);   // a second shelter and bench once the stop reaches level 2
    box(sx + 19, 11, 4, 6, '#f5f5f5'); for (let y = 12; y < 16.5; y += 1.1) r(sx + 19.6, y, 2.8, 0.4, '#8a8f97');
    r(W - 6, 6, 0.8, 17.6, '#555'); circ(W - 5.6, 6.5, 2.4, '#2f9e8f'); r(W - 7, 6, 2.8, 1, '#fff');
  },
  // Reception: a long marble-topped front desk, key-card rack, bell, lounge chairs and a backlit sign.
  reception(p, W, o) {
    // Hotel reception: panelled cream walls, a walnut slat feature wall with backlit brass RECEPTION letters,
    // world clocks and key cubbies; a marble-topped desk with brass inlays, monitors, a bell and flowers;
    // lounge armchairs with lamps, palms, a bellhop's luggage cart and a herringbone floor. The desk spans
    // the middle half and its top is at y 15.5: the renderer draws receptionists behind it.
    const k = kit(p), rnd = o.rnd, fl = 24.5;
    shell(p, W, '#ece2cf', { floor: '#8a6a4a', wainscot: false, texture: false });
    k.F(0, 2.5, W, 1, k.lg(0, 2.5, 0, 3.5, [[0, '#fbf6ec'], [1, '#d9ccb2']])); k.F(0, 3.5, W, 0.2, 'rgba(0,0,0,0.18)');
    for (let x = 0; x < W; x += 1.1) k.F(x, 3.7, 0.55, 0.4, '#e2d6bf');                                                       // dentils
    // Wall panel mouldings and a wainscot.
    for (let x = 2; x < W - 6; x += 12) { k.ln([[x, 5.4], [x + 10, 5.4], [x + 10, 15], [x, 15], [x, 5.4]], 'rgba(160,140,105,0.35)', 0.14); k.F(x + 0.2, 5.55, 9.6, 0.12, 'rgba(255,255,255,0.5)'); }
    k.F(0, 16.4, W, 8.1, k.lg(0, 16.4, 0, fl, [[0, '#ddd0b6'], [1, '#c4b498']])); k.F(0, 16.2, W, 0.4, '#c9a24a');
    for (let x = 1.5; x < W - 4; x += 7.5) { k.F(x, 17.6, 6, 5.6, 'rgba(255,255,255,0.1)'); k.F(x, 23, 6, 0.2, 'rgba(0,0,0,0.12)'); }
    // Feature wall behind the desk.
    const dx = W * 0.25, dw = W * 0.5, cx = dx + dw / 2;
    k.F(dx - 3, 3.7, dw + 6, 12, '#2a1a10');
    for (let x = dx - 2.8; x < dx + dw + 3; x += 1) k.F(x, 3.7, 0.72, 12, k.lg(x, 0, x + 0.72, 0, [[0, '#8a5a36'], [0.5, '#7a4e2e'], [1, '#5a3820']]));
    if (o.lit) k.F(dx - 3, 3.7, dw + 6, 1.4, k.lg(0, 3.7, 0, 5.1, [[0, 'rgba(255,220,160,0.45)'], [1, 'rgba(255,220,160,0)']]));
    k.rr(cx - 15, 4.6, 30, 4.4, 0.3, '#1e140c');
    if (o.lit) k.glow(cx, 6.8, 14, 'rgba(255,214,140,0.28)');
    k.text('RECEPTION', cx, 6.95, 2.8, o.lit ? '#ffe2a8' : '#c9a96a', '700', "Georgia, 'Times New Roman', serif");
    k.F(cx - 11, 8.3, 22, 0.15, o.lit ? '#e8c47a' : '#9a7a4a');
    // World clocks with city labels.
    ['NYC', 'LDN', 'TYO'].forEach((city, i) => {
      const x = dx + 4.5 + i * 5.2, y = 11.4, hr = [10, 3, 12][i];
      k.ell(x, y, 1.6, 1.6, '#c9a24a'); k.ell(x, y, 1.35, 1.35, '#f7f3ea');
      const a = (hr / 12) * Math.PI * 2 - Math.PI / 2; k.ln([[x, y], [x + Math.cos(a) * 0.75, y + Math.sin(a) * 0.75]], '#222', 0.14); k.ln([[x, y], [x, y - 1.05]], '#222', 0.1);
      k.text(city, x, y + 2.3, 0.75, '#e8d2a8', '700');
    });
    // Key cubbies: a pigeonhole grid with keys and the odd envelope.
    const kx = dx + dw - 17;
    k.F(kx - 0.4, 9.6, 14.8, 5.4, '#3a2416');
    for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) {
      const x = kx + i * 1.8, y = 9.9 + j * 1.7;
      k.F(x, y, 1.6, 1.5, '#1e120a');
      if ((i * 3 + j * 5) % 4) { k.ell(x + 0.8, y + 0.5, 0.22, 0.22, '#d4b04a'); k.F(x + 0.72, y + 0.6, 0.16, 0.6, '#d4b04a'); }
      else if ((i + j) % 3 === 0) k.F(x + 0.2, y + 0.6, 1.2, 0.8, '#f2ece0');
    }
    // Pendant lights over the desk and chandeliers over the lounges.
    for (const px of [dx + dw * 0.25, dx + dw * 0.75]) pendant2(k, px, 3.2, '#c9a24a', o.lit);
    for (const ch of [W * 0.11, W * 0.89]) {
      k.ln([[ch, 2.5], [ch, 5.5]], '#b8954a', 0.15); k.ell(ch, 6.2, 3, 0.6, '#c9a24a');
      for (let d = -2.6; d <= 2.6; d += 0.65) k.ell(ch + d, 7.2 + (Math.abs(d) < 1.3 ? 0.4 : 0), 0.16, 0.26, 'rgba(235,245,255,0.95)');
      for (let d = -2.4; d <= 2.4; d += 1.2) { k.F(ch + d - 0.1, 5.2, 0.2, 0.9, '#f6efe0'); if (o.lit) k.ell(ch + d, 5.1, 0.16, 0.26, '#ffe9a8'); }
      if (o.lit) k.glow(ch, 6.6, 8, 'rgba(255,225,150,0.25)');
    }
    // The desk: walnut front with brass inlay and LED kick light, a veined cream marble top.
    k.F(dx, 16.9, dw, fl - 16.9, k.lg(0, 16.9, 0, fl, [[0, '#6b4630'], [1, '#3e2818']]));
    for (let x = dx + 2; x + 6 < dx + dw - 1; x += 8) { k.F(x, 18.4, 6, 4.4, k.lg(0, 18.4, 0, 22.8, [[0, '#7a5236'], [1, '#55361f']])); k.ln([[x, 18.4], [x + 6, 18.4], [x + 6, 22.8], [x, 22.8], [x, 18.4]], '#c9a24a', 0.12); }
    k.F(dx, fl - 0.7, dw, 0.25, o.lit ? '#ffd88a' : '#7a6040');
    k.F(dx - 0.6, 15.5, dw + 1.2, 1.4, k.lg(0, 15.5, 0, 16.9, [[0, '#fbf7ef'], [1, '#d6cdbd']]));
    for (let i = 0; i < dw / 4; i++) k.ln([[dx + i * 4.2, 15.7], [dx + 1.4 + i * 4.2, 16.3], [dx + 3 + i * 4.2, 15.9]], 'rgba(150,135,115,0.4)', 0.07);
    k.F(dx - 0.6, 16.9, dw + 1.2, 0.3, '#c9a24a');
    // Desk-top props: monitors (backs), a check-in tablet, the bell, a brochure stand and an orchid arrangement.
    for (const mx of [dx + dw * 0.3, dx + dw * 0.62]) { k.rr(mx - 2, 12.6, 4, 2.6, 0.3, '#1c1f26'); k.F(mx - 0.3, 15.1, 0.6, 0.4, '#2b2f38'); k.ell(mx, 15.5, 1, 0.15, '#2b2f38'); }
    k.rr(dx + 6, 14.2, 3, 1.3, 0.2, '#2b2f38'); k.F(dx + 6.25, 14.4, 2.5, 0.9, o.lit ? '#8fd0ff' : '#3a4a5a');
    k.ell(dx + dw - 6, 15.1, 1, 0.75, '#e2c060', 0, Math.PI, 0); k.F(dx + dw - 7.1, 15.15, 2.2, 0.35, '#8a6a2a'); k.ell(dx + dw - 6, 14.25, 0.18, 0.18, '#f2dc90');
    k.F(dx + dw - 11, 13, 2.6, 2.5, '#d9cfbd'); for (let i = 0; i < 3; i++) k.F(dx + dw - 10.8 + i * 0.8, 13.4, 0.6, 1.8, ['#2f6fa0', '#c8385a', '#3f8f4a'][i]);
    k.rr(dx + dw - 2.6, 13.3, 1.6, 2.2, 0.4, '#f4f1ea'); for (const [ox, oy] of [[-0.4, 11.4], [0.4, 10.8], [0.8, 11.8], [-0.1, 12.3]]) k.ell(dx + dw - 1.8 + ox, oy, 0.55, 0.45, '#f6dceb');
    k.ln([[dx + dw - 1.8, 13.3], [dx + dw - 1.6, 11]], '#3f7f3a', 0.12);
    // Lounge armchairs with side tables and lamps, palms, framed art, and the luggage cart.
    const armchair = (x, facing) => {
      const back = facing > 0 ? x : x + 7.4;
      k.rr(back - 0.2, 15.6, 1.8, 7.4, 0.8, k.lg(back, 0, back + 1.8, 0, [[0, '#4d2f6a'], [1, '#6b4a8a']]));
      k.rr(x, 19.4, 9, 3, 1, k.lg(0, 19.4, 0, 22.4, [[0, '#7a5a9a'], [1, '#4d3366']]));
      k.rr(x + (facing > 0 ? 6.6 : 0), 18.4, 2.4, 4, 0.9, '#5d3f7a');
      k.F(x + 1, 22.4, 0.5, 2.1, '#2b1a12'); k.F(x + 7.5, 22.4, 0.5, 2.1, '#2b1a12');
    };
    const sideTable = (x) => {
      k.ell(x + 1.8, 19.6, 2.1, 0.45, '#5a3a24'); k.F(x + 1.55, 19.9, 0.5, 4.6, '#3a2418'); k.ell(x + 1.8, 24.4, 1.2, 0.2, '#3a2418');
      k.F(x + 1.65, 16.4, 0.3, 3.2, '#c9a24a'); k.ell(x + 1.8, 19.5, 0.7, 0.18, '#c9a24a');
      k.P([[x + 0.4, 16.6], [x + 3.2, 16.6], [x + 2.7, 14.4], [x + 0.9, 14.4]], o.lit ? '#ffe6a8' : '#e8dcc0'); if (o.lit) k.glow(x + 1.8, 15.6, 4.5, 'rgba(255,214,140,0.35)');
    };
    const palm = (x) => {
      k.P([[x - 1.8, fl], [x + 1.8, fl], [x + 2.3, fl - 4.4], [x - 2.3, fl - 4.4]], k.lg(x - 2.3, 0, x + 2.3, 0, [[0, '#9a7a3a'], [0.4, '#e3c27a'], [1, '#8a6a2a']])); k.F(x - 2.5, fl - 4.7, 5, 0.5, '#c9a24a');
      k.ln([[x, fl - 4.6], [x - 0.3, fl - 10]], '#5a4030', 0.3);
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + (i - 4) * 0.36, len = 4.6 - Math.abs(i - 4) * 0.25, bx = x - 0.3, by = fl - 10;
        const ex = bx + Math.cos(a) * len, ey = by + Math.sin(a) * len * 0.8 + Math.abs(i - 4) * 0.55;
        k.P([[bx, by], [bx + (ex - bx) * 0.5 - 0.6, by + (ey - by) * 0.5 - 0.5], [ex, ey], [bx + (ex - bx) * 0.5 + 0.6, by + (ey - by) * 0.5 + 0.5]], i % 2 ? '#3d8a43' : '#2c6b34');
        k.ln([[bx, by], [ex, ey]], '#5aa556', 0.06);
      }
    };
    palm(3.2); palm(W - 3.2);
    armchair(7, 1); sideTable(17.5); armchair(W - 16, -1); sideTable(W - 21.3);
    painting(k, 9, 8.6, 8, 4.6, rnd); painting(k, W - 17, 8.6, 8, 4.6, rnd);
    // Bellhop's luggage cart with two cases.
    const lx = dx - 13;
    k.ln([[lx, fl - 0.8], [lx + 9, fl - 0.8]], '#c9a24a', 0.35); k.ln([[lx + 0.4, fl - 0.8], [lx + 0.4, 13.5], [lx + 8.6, 13.5], [lx + 8.6, fl - 0.8]], '#c9a24a', 0.3);
    k.rr(lx + 1, 18.6, 4.6, 5.2, 0.4, '#2f5d8a'); k.F(lx + 1, 20.6, 4.6, 0.3, '#1f3f5f'); k.rr(lx + 2.6, 18, 1.4, 0.6, 0.2, '#222');
    k.rr(lx + 5.8, 20.2, 2.6, 3.6, 0.3, '#8a3a2a'); k.F(lx + 5.8, 21.6, 2.6, 0.25, '#5a2418');
    for (const wx of [lx + 1, lx + 8]) k.ell(wx, fl - 0.4, 0.45, 0.45, '#222');
    // Herringbone oak floor with a runner in front of the desk.
    k.F(0, fl, W, 1.5, '#8a6a4a');
    for (let x = 0, i = 0; x < W; x += 1.4, i++) k.P([[x, fl], [x + 1.4, fl], [x + 1.4 + (i % 2 ? 0.45 : -0.45), fl + 1.5], [x + (i % 2 ? 0.45 : -0.45), fl + 1.5]], i % 2 ? '#a07a52' : '#8a6542');
    k.F(0, fl, W, 0.3, 'rgba(255,255,255,0.2)');
    k.F(dx - 2, fl, dw + 4, 0.55, '#8a2a2a'); for (let x = dx - 1.5; x < dx + dw + 1.5; x += 1.4) k.F(x, fl + 0.15, 0.6, 0.22, '#c9a24a');
  },
  // ---------- Floor panels ----------
  floorpanel(p, W, o) {
    const { r } = p;
    shell(p, W, '#d9d4ca', { floor: '#8f8a80' });
    lamps(p, W, o.lit, 16, 4);
    // Discreet skirting vents and a fire-exit sign now and then, so long stretches don't look empty.
    for (let x = 10; x < W - 6; x += 24) r(x, 22, 4, 0.8, '#b3ada2');
    for (let x = 30; x < W - 6; x += 64) { r(x, 6, 5, 2.4, '#2f9a5a'); r(x + 0.6, 6.6, 3.8, 1.2, '#e9fff0'); }
  },
  decorplants(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#e6e1d3', { floor: '#9a8f78' });
    lamps(p, W, o.lit, 16, 4);
    // One planter every 14 px with open floor between them.
    for (let x = Math.min(4, (W - 6) / 2), i = 0; x + 6 <= W; x += 14, i++) {
      box(x, 18, 6, 6.5, '#8c6a4a'); r(x, 18, 6, 0.6, '#a9845f');
      r(x + 0.5, 17.4, 5, 0.8, '#4a3626');
      if (i % 2 === 0) { r(x + 2.5, 9, 1, 8.5, '#6b4b2e'); r(x - 0.5, 4, 7, 6, '#3f8f4a'); r(x + 0.5, 3, 5, 2, '#56aa5f'); r(x + 1.5, 6, 1.5, 1.5, '#2e6e37'); }
      else { r(x + 0.5, 11, 5, 6.5, '#4a9c54'); r(x + 1, 9.5, 4, 2, '#5cb067'); r(x + 2, 12.5, 1, 1, '#f2d16b'); r(x + 3.8, 14, 1, 1, '#e27b9a'); }
    }
  },
  decorart(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#ece6da', { floor: '#6b5a48' });
    const pal = ['#c0504d', '#4f81bd', '#e2b34a', '#5b9a68', '#8064a2', '#f08a6c'];
    for (let x = 2, i = 0; x + 10 <= W; x += 14, i++) {
      const fw = 10, fh = i % 2 ? 9 : 7, fy = 6 + (i % 2 ? 0 : 1);
      box(x, fy, fw, fh, '#2b2620');
      r(x + 0.8, fy + 0.8, fw - 1.6, fh - 1.6, pal[i % pal.length]);
      r(x + 0.8, fy + fh - 3, fw - 1.6, 2.2, shade(pal[(i + 2) % pal.length], -0.1));
      r(x + 2 + (i % 3), fy + 1.6, 2, 2, pal[(i + 3) % pal.length]);
      if (o.lit) { r(x + fw / 2 - 1.5, 2.5, 3, 1, '#3a3a3a'); r(x + 1, fy - 1, fw - 2, 1.2, 'rgba(255,236,190,0.35)'); }
      // bench every other frame
      if (i % 2 === 0) { box(x + 1, 20.5, 8, 1.4, '#7a5236'); r(x + 2, 21.9, 0.6, 2.6, '#3a2a1e'); r(x + 7.4, 21.9, 0.6, 2.6, '#3a2a1e'); }
    }
  },
  decorwater(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#d7dde0', { floor: '#7d8790', wainscot: false });
    lamps(p, W, o.lit, 16, 4);
    // Slate wall fountains every 26 px, each sheeting water into a basin, with open wall between.
    for (let x = Math.min(4, (W - 11) / 2); x + 11 <= W; x += 26) {
      box(x, 5, 11, 14, '#4f5961');
      for (let k = 0; k < 5; k++) r(x + 1 + k * 2, 6, 1, 12.5, k % 2 ? 'rgba(150,205,240,0.55)' : 'rgba(200,235,255,0.7)');
      r(x, 5, 11, 0.6, '#7d8790');
      box(x - 0.5, 19, 12, 5.5, '#9aa4ad');
      r(x + 0.5, 19.6, 10, 1.6, '#5fa8d3'); r(x + 1, 19.8, 3, 0.4, '#d9f0ff'); r(x + 6, 20.4, 3, 0.4, '#d9f0ff');
    }
  },
  decorlounge(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#e3d9cc', { floor: '#8a6e55' });
    for (let x = 1; x + 15 <= W; x += 16) {
      r(x, 23.6, 15, 0.9, '#9c5b4a'); r(x + 1, 23.8, 13, 0.4, '#c98a6e');                // rug
      box(x + 1, 17.5, 4.5, 6, '#5c6f8f'); r(x + 1, 15, 1.2, 8.5, '#4a5b77');            // armchair
      box(x + 9.5, 17.5, 4.5, 6, '#5c6f8f'); r(x + 12.8, 15, 1.2, 8.5, '#4a5b77');
      box(x + 6, 20.5, 3, 1, '#7a5236'); r(x + 7.2, 21.5, 0.6, 3, '#3a2a1e');            // side table
      r(x + 7, 19.2, 1.5, 1.3, '#e8e2d0');                                               // cup
      r(x + 7.4, 7, 0.4, 8, '#333'); r(x + 5.8, 5.5, 3.6, 2, o.lit ? '#ffe2a8' : '#d8cfb8'); // floor lamp
      if (o.lit) r(x + 4, 7.5, 7, 6, 'rgba(255,220,150,0.18)');
      r(x + 1, 6, 4, 6, '#b88b5a'); r(x + 1.6, 6.6, 2.8, 4.8, '#e8dcc2');                // small painting
    }
  },
  decorwall(p, W, o) {
    const { r } = p;
    shell(p, W, '#cfd6cc', { floor: '#6e6a5e', wainscot: false });
    lamps(p, W, o.lit, 16, 4);
    const greens = ['#2e6e37', '#3f8f4a', '#4a9c54', '#56aa5f', '#6fc07a', '#355f3a'];
    let n = 7;
    for (let y = 4; y < 22; y += 1.5) for (let x = 0; x < W; x += 1.5) {
      n = (n * 1103515245 + 12345) >>> 0;
      r(x, y, 1.6, 1.6, greens[(n >>> 16) % greens.length]);
      if (((n >>> 8) & 63) === 0) r(x + 0.4, y + 0.4, 0.8, 0.8, '#f2d16b');
    }
    r(0, 22, W, 2.5, '#5a5448'); r(0, 22, W, 0.5, '#7a7366');                          // planter trough
  },
  // Stairs and escalators are free-standing overlays drawn in front of the room behind them,
  // so they have no back wall: everything outside the structure stays transparent.
  stairs(p, W, o) {
    const { r, c, S } = p;
    const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x * S, y * S) : c.moveTo(x * S, y * S))); c.closePath(); c.fill(); };
    // Floor surface of this floor at yb, landing on the floor above at yt (one storey higher).
    const HH = o.HH || 42, yb = HH - 3.5, yt = yb - H, x0 = 1, x1 = W - 4, n = 12;
    poly([[x0 + 1.5, yb + 1], [x1 + 1.5, yt + 2], [x1 + 1.5, yt + 5], [x0 + 4, yb + 1]], 'rgba(0,0,0,0.16)');
    poly([[x0, yb], [x1, yt], [x1, yt + 3], [x0 + 3, yb]], '#3d434c');                    // steel stringer
    poly([[x0, yb], [x1, yt], [x1, yt + 0.8], [x0 + 0.9, yb]], '#6b737e');
    for (let i = 0; i < n; i++) {
      const sx = x0 + (i * (x1 - x0)) / n, sw = (x1 - x0) / n, sy = yb - ((i + 1) * (yb - yt)) / n;
      r(sx, sy, sw + 0.3, 0.9, '#b9bfc7'); r(sx, sy, sw + 0.3, 0.3, '#e3e7ec');
      r(sx, sy + 0.9, 0.4, (yb - yt) / n - 0.9, '#545b65');
    }
    // Landing on the upper floor and a plinth at the foot.
    r(x1, yt - 0.2, W - x1, 1.2, '#b9bfc7'); r(x1, yt - 0.2, W - x1, 0.3, '#e3e7ec'); r(x1, yt + 1, W - x1, 2.3, '#3d434c');
    r(x0 - 1, yb, 4, 0.8, '#545b65');
    // Glass balustrade and timber handrail, rising halfway into the upper floor.
    poly([[x0, yb - 0.5], [x1, yt - 0.5], [x1, yt - 6.5], [x0, yb - 6.5]], 'rgba(185,220,240,0.28)');
    r(x1, yt - 6.5, W - x1, 6, 'rgba(185,220,240,0.28)');
    for (let i = 0; i <= n; i += 3) { const t = i / n; const px = x0 + t * (x1 - x0), py = yb - t * (yb - yt); r(px, py - 7, 0.5, 6.5, '#7d858f'); }
    r(W - 0.6, yt - 7, 0.5, 6.5, '#7d858f');
    for (let i = 0; i < 60; i++) { const t = i / 60; r(x0 + t * (x1 - x0), yb - 7 - t * (yb - yt), (x1 - x0) / 60 + 0.2, 0.7, '#7a5236'); }
    r(x1, yt - 7, W - x1, 0.7, '#7a5236');
  },
  escalator(p, W, o) {
    // Smooth, modern escalator: a brushed-steel truss, a sawtooth band of steps, comb plates at both landings,
    // glass balustrades with reflections, and a rounded black handrail looping over a newel at each end.
    const k = kit(p);
    const HH = o.HH || 42, yb = HH - 3.5, yt = yb - H, x0 = 4, x1 = W - 5;
    const at = (t) => [x0 + t * (x1 - x0), yb - t * (yb - yt)];   // a point along the incline
    // Soft shadow under the truss.
    k.P([[x0 + 2, yb + 1.6], [x1 + 3, yt + 3.4], [x1 + 3, yt + 7.5], [x0 + 5, yb + 1.6]], 'rgba(0,0,0,0.14)');
    // Truss side cladding (brushed steel) with a darker lower skirt and a bright top edge.
    k.P([[0, yb], [x0, yb], [x1, yt], [W, yt], [W, yt + 4], [x1 + 1.2, yt + 4], [x0 + 3.6, yb + 1], [0, yb + 1]],
      k.lg(0, yt, 0, yb + 1, [[0, '#c7ced6'], [0.5, '#9aa4af'], [1, '#7b8591']]));
    k.P([[x0 + 3.6, yb + 1], [x1 + 1.2, yt + 4], [x1 + 1.2, yt + 4.8], [x0 + 4.6, yb + 1]], '#5d6672');
    for (let t = 0.12; t < 0.95; t += 0.16) { const [px, py] = at(t); k.ln([[px + 1.2, py + 0.9], [px + 1.6, py + 2.6]], 'rgba(255,255,255,0.22)', 0.12); }
    // Steps: alternating treads and risers along the incline, with a yellow safety edge on each tread.
    const n = Math.max(6, Math.round((x1 - x0) / 2.6));
    for (let s2 = 0; s2 < n; s2++) {
      const [ax, ay] = at(s2 / n), [bx, by] = at((s2 + 1) / n);
      k.P([[ax, ay], [ax, by], [bx, by], [bx, by + 0.5], [ax, ay + 0.5]], '#3b4049');
      k.F(ax, by - 0.05, bx - ax, 0.45, k.lg(0, by, 0, by + 0.45, [[0, '#d7dce2'], [1, '#8d959f']]));
      k.F(bx - 0.5, by - 0.05, 0.5, 0.3, '#e8c22a');
    }
    // Landing comb plates.
    for (const [lx, ly, lw] of [[0, yb - 0.3, x0 + 0.5], [x1 - 0.5, yt - 0.3, W - x1 + 0.5]]) {
      k.F(lx, ly, lw, 0.8, k.lg(0, ly, 0, ly + 0.8, [[0, '#e6eaee'], [1, '#9aa3ad']]));
      for (let gx = lx + 0.4; gx < lx + lw; gx += 0.7) k.F(gx, ly + 0.1, 0.15, 0.6, 'rgba(60,66,75,0.45)');
    }
    // Glass balustrade with a gentle tint, top and bottom edges, and diagonal reflections.
    const gh = 6.6;
    k.P([[0, yb - 0.8], [x0, yb - 0.8], [x1, yt - 0.8], [W, yt - 0.8], [W, yt - gh], [x1, yt - gh], [x0, yb - gh], [0, yb - gh]],
      k.lg(0, yt - gh, 0, yb, [[0, 'rgba(200,230,248,0.36)'], [1, 'rgba(160,200,230,0.22)']]));
    for (let t = 0.08; t < 1; t += 0.22) { const [px, py] = at(t); k.P([[px, py - gh + 0.4], [px + 1.4, py - gh + 0.4 - 1.4 * (yb - yt) / (x1 - x0)], [px - 0.6, py - 1], [px - 2, py - 1 + 1.4 * (yb - yt) / (x1 - x0)]], 'rgba(255,255,255,0.13)'); }
    k.ln([[0, yb - 0.8], [x0, yb - 0.8], [x1, yt - 0.8], [W, yt - 0.8]], '#c3ccd5', 0.35);
    // Handrail: a thick rounded rubber band along the top of the glass, curling over a newel at each end.
    const hy = gh + 0.4, rail = [[1.6, yb - hy], [x0, yb - hy], [x1, yt - hy], [W - 1.6, yt - hy]];
    k.ln(rail, '#15171c', 1.15);
    k.ln(rail.map(([px, py]) => [px, py - 0.25]), 'rgba(255,255,255,0.28)', 0.22);
    k.arc(1.6, yb - hy + 1.5, 1.5, Math.PI * 0.5, Math.PI * 1.5, '#15171c', 1.15);
    k.arc(W - 1.6, yt - hy + 1.5, 1.5, -Math.PI * 0.5, Math.PI * 0.5, '#15171c', 1.15);
    k.F(0.6, yb - hy + 2.6, 1.6, hy - 2.6, k.lg(0.6, 0, 2.2, 0, [[0, '#8d959f'], [0.5, '#dfe4e9'], [1, '#7b8591']]));
    k.F(W - 2.2, yt - hy + 2.6, 1.6, hy - 2.6, k.lg(W - 2.2, 0, W - 0.6, 0, [[0, '#8d959f'], [0.5, '#dfe4e9'], [1, '#7b8591']]));
  },


};
ROOM_ART.officelg = ROOM_ART.office;

// ---------- Rich detail kit: shops, cafés and restaurants ----------
// Drawn with canvas paths and gradients at full sprite density (curves, shading, highlights), not blocky rects.
function kit(p) {
  const { c, S } = p;
  const path = (pts) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x * S, y * S) : c.moveTo(x * S, y * S))); };
  const P = (pts, fill) => { c.fillStyle = fill; path(pts); c.closePath(); c.fill(); };
  const lg = (x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0 * S, y0 * S, x1 * S, y1 * S); stops.forEach(([k, col]) => g.addColorStop(k, col)); return g; };
  const F = (x, y, w, h, fill) => { c.fillStyle = fill; c.fillRect(x * S, y * S, w * S, h * S); };
  const ell = (cx, cy, rx, ry, fill, rot = 0, a0 = 0, a1 = Math.PI * 2) => { c.fillStyle = fill; c.beginPath(); c.ellipse(cx * S, cy * S, Math.max(0.01, rx * S), Math.max(0.01, ry * S), rot, a0, a1); c.fill(); };
  const rr = (x, y, w, h, rad, fill) => { c.fillStyle = fill; c.beginPath(); if (c.roundRect) c.roundRect(x * S, y * S, w * S, h * S, rad * S); else c.rect(x * S, y * S, w * S, h * S); c.fill(); };
  const ln = (pts, col, wd = 0.15) => { c.strokeStyle = col; c.lineWidth = wd * S; c.lineCap = 'round'; path(pts); c.stroke(); };
  const arc = (cx, cy, rad, a0, a1, col, wd = 0.15) => { c.strokeStyle = col; c.lineWidth = wd * S; c.beginPath(); c.arc(cx * S, cy * S, rad * S, a0, a1); c.stroke(); };
  const glow = (x, y, rad, col) => { const g = c.createRadialGradient(x * S, y * S, 0, x * S, y * S, rad * S); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect((x - rad) * S, (y - rad) * S, 2 * rad * S, 2 * rad * S); };
  // In a mirrored (flipped) room the art is drawn through a mirror transform; lettering is un-mirrored in place so it still reads.
  const text = (s, x, y, size, col, weight = '700', font = 'Inter, system-ui, sans-serif') => { c.save(); c.translate(x * S, y * S); if (p.mirror) c.scale(-1, 1); c.fillStyle = col; c.font = `${weight} ${size * S}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 0, 0); c.restore(); };
  return { P, lg, F, ell, rr, ln, arc, glow, text, c, S };
}

// Wood planks with soft shading and grain.
function planks(k, x, y, w, h, col, step = 2.4, rnd = null) {
  k.F(x, y, w, h, col);
  for (let px = x, i = 0; px < x + w - 0.01; px += step, i++) {
    const pw = Math.min(step, x + w - px), tone = ((i * 37) % 5 - 2) * 0.03;
    k.F(px, y, pw, h, k.lg(px, 0, px + pw, 0, [[0, shade(col, tone + 0.06)], [1, shade(col, tone - 0.06)]]));
    k.F(px, y, 0.12, h, shade(col, -0.3));
    for (let g = 0; g < 2; g++) { const gx = px + pw * (0.3 + g * 0.35); k.ln([[gx, y + 0.3], [gx + 0.15, y + h * 0.5], [gx - 0.1, y + h - 0.3]], shade(col, -0.12), 0.06); }
  }
}

// Tiles (subway bond by default).
function tiles(k, x, y, w, h, col, grout, tw = 2, th = 1, bond = true) {
  k.F(x, y, w, h, grout);
  for (let ty = y, row = 0; ty < y + h - 0.01; ty += th, row++) {
    for (let tx = x - (bond && row % 2 ? tw / 2 : 0); tx < x + w; tx += tw) {
      const x0 = Math.max(x, tx + 0.08), x1 = Math.min(x + w, tx + tw - 0.08);
      if (x1 <= x0) continue;
      const hh = Math.min(th - 0.12, y + h - ty - 0.06);
      k.F(x0, ty + 0.06, x1 - x0, hh, k.lg(0, ty, 0, ty + th, [[0, shade(col, 0.1)], [1, shade(col, -0.06)]]));
    }
  }
}

// A wooden shelf board with a shaded front edge and a shadow beneath.
function shelfBoard(k, x, y, w, col = '#7a5236') {
  k.F(x, y, w, 0.55, k.lg(0, y, 0, y + 0.55, [[0, shade(col, 0.25)], [1, shade(col, -0.2)]]));
  k.F(x, y + 0.55, w, 0.5, 'rgba(0,0,0,0.18)');
}

// A row of books standing on a shelf at `y` (bottom), up to `h` tall.
function bookRow(k, x, y, w, h, rnd, pal) {
  let bx = x + 0.2;
  while (bx < x + w - 1) {
    if (rnd.next() < 0.08 && bx < x + w - 4) {           // a small horizontal stack
      for (let s = 0; s < 3; s++) { const col = rnd.pick(pal), bw = 3.2 - s * 0.3; k.rr(bx, y - 0.75 * (s + 1), bw, 0.7, 0.1, k.lg(0, 0, 0, 1, [[0, col], [1, col]])); k.F(bx + 0.15, y - 0.75 * (s + 1) + 0.25, bw - 0.3, 0.12, shade(col, 0.35)); }
      bx += 3.6; continue;
    }
    const bw = 0.65 + rnd.next() * 0.55, bh = h * (0.72 + rnd.next() * 0.28), col = rnd.pick(pal);
    k.F(bx, y - bh, bw, bh, k.lg(bx, 0, bx + bw, 0, [[0, shade(col, 0.2)], [0.5, col], [1, shade(col, -0.3)]]));
    k.F(bx, y - bh + 0.5, bw, 0.14, shade(col, 0.45)); k.F(bx, y - 0.7, bw, 0.14, shade(col, 0.45));    // spine bands
    if (bw > 0.9) k.F(bx + bw * 0.3, y - bh + 1.2, bw * 0.4, bh * 0.3, shade(col, 0.25));                 // title panel
    bx += bw + 0.06;
  }
}

// Glass bottle: body, shoulder, neck, label and highlight.
function bottle(k, x, yb, h, col, label = '#efe6d2') {
  const w = h * 0.3;
  k.P([[x, yb], [x, yb - h * 0.62], [x + w * 0.28, yb - h * 0.78], [x + w * 0.32, yb - h], [x + w * 0.68, yb - h], [x + w * 0.72, yb - h * 0.78], [x + w, yb - h * 0.62], [x + w, yb]], k.lg(x, 0, x + w, 0, [[0, shade(col, -0.2)], [0.35, shade(col, 0.25)], [1, shade(col, -0.35)]]));
  k.F(x + 0.05, yb - h * 0.45, w - 0.1, h * 0.22, label);
  k.F(x + w * 0.2, yb - h * 0.6, 0.12, h * 0.5, 'rgba(255,255,255,0.35)');
}

// A mug or cup with a handle.
function mug(k, x, yb, col, h = 1.3) {
  k.rr(x, yb - h, 1.2, h, 0.2, k.lg(x, 0, x + 1.2, 0, [[0, shade(col, 0.2)], [1, shade(col, -0.25)]]));
  k.arc(x + 1.25, yb - h / 2, 0.35, -1.4, 1.4, shade(col, -0.15), 0.18);
}

// A pendant light: cord, domed shade, bulb and a pool of light.
function pendant2(k, x, drop, col, lit) {
  k.ln([[x, 2], [x, 2 + drop]], '#3a3a3a', 0.1);
  const y = 2 + drop;
  k.P([[x - 0.5, y], [x + 0.5, y], [x + 1.9, y + 1.8], [x - 1.9, y + 1.8]], k.lg(x - 1.9, 0, x + 1.9, 0, [[0, shade(col, -0.25)], [0.4, shade(col, 0.25)], [1, shade(col, -0.3)]]));
  k.ell(x, y + 1.8, 1.9, 0.3, shade(col, -0.35));
  if (lit) { k.ell(x, y + 1.9, 0.7, 0.35, '#fff3c4'); k.glow(x, y + 3.5, 6, 'rgba(255,225,150,0.3)'); }
}

// A gilt frame holding a small landscape painting.
function painting(k, x, y, w, h, rnd) {
  k.F(x - 0.5, y - 0.5, w + 1, h + 1, k.lg(x, y, x + w, y + h, [[0, '#e3c27a'], [0.5, '#a8853a'], [1, '#d9b766']]));
  const sky = rnd.pick([['#9fc6e8', '#f2d9b6'], ['#f0a878', '#f7dcae'], ['#5d7fb0', '#c9b8d8']]);
  k.F(x, y, w, h, k.lg(0, y, 0, y + h, [[0, sky[0]], [1, sky[1]]]));
  k.P([[x, y + h], [x, y + h * 0.6], [x + w * 0.3, y + h * 0.4], [x + w * 0.55, y + h * 0.62], [x + w * 0.8, y + h * 0.45], [x + w, y + h * 0.58], [x + w, y + h]], rnd.pick(['#5f7f4a', '#4a6b5a', '#7a6a4a']));
  k.P([[x, y + h], [x, y + h * 0.78], [x + w * 0.5, y + h * 0.7], [x + w, y + h * 0.82], [x + w, y + h]], rnd.pick(['#3f5f3a', '#5a4a32']));
}

// A shop counter: shaded front with recessed panels and a polished top.
function counterRich(k, x, w, front, top, y = 15.6, floor = 24.5) {
  k.F(x, y + 0.9, w, floor - y - 0.9, k.lg(0, y, 0, floor, [[0, shade(front, 0.08)], [1, shade(front, -0.25)]]));
  for (let px = x + 1.2; px + 3.2 <= x + w - 0.8; px += 4.4) { k.F(px, y + 2.4, 3.2, floor - y - 4, shade(front, -0.12)); k.F(px, y + 2.4, 3.2, 0.2, shade(front, -0.35)); k.F(px, floor - 1.8, 3.2, 0.2, shade(front, 0.18)); }
  k.F(x - 0.4, y, w + 0.8, 0.9, k.lg(0, y, 0, y + 0.9, [[0, shade(top, 0.3)], [1, shade(top, -0.15)]]));
  k.F(x - 0.4, y + 0.9, w + 0.8, 0.3, 'rgba(0,0,0,0.25)');
}

// A bar stool with a round seat.
function stool(k, x, seat, legCol = '#3a3a3a') {
  k.ell(x, 19.6, 1.5, 0.55, k.lg(x - 1.5, 0, x + 1.5, 0, [[0, shade(seat, -0.2)], [0.4, shade(seat, 0.25)], [1, shade(seat, -0.3)]]));
  k.F(x - 0.15, 20, 0.3, 4.3, legCol); k.ln([[x - 1, 22.6], [x + 1, 22.6]], legCol, 0.15); k.ell(x, 24.4, 1.2, 0.2, legCol);
}

// Flowers: a bunch in a bucket or vase.
function flowerBunch(k, cx, yTop, kind, rnd) {
  for (let i = 0; i < 6; i++) { const sx = cx - 1.6 + i * 0.64; k.ln([[sx, yTop + 4.5], [sx + (rnd.next() - 0.5) * 0.8, yTop + 0.8]], '#3f7f3a', 0.12); }
  for (let i = 0; i < 6; i++) {
    const fx = cx - 1.9 + rnd.next() * 3.8, fy = yTop + rnd.next() * 1.6;
    if (kind === 'rose') { const col = rnd.pick(['#c8243c', '#e85d75', '#f2a7b8']); k.ell(fx, fy, 0.75, 0.65, col); k.arc(fx, fy, 0.35, 0, 4.5, shade(col, -0.35), 0.1); }
    else if (kind === 'tulip') { const col = rnd.pick(['#ff6b6b', '#ffd166', '#c77dff', '#ff9f43']); k.P([[fx - 0.6, fy - 0.7], [fx - 0.2, fy - 0.3], [fx, fy - 0.8], [fx + 0.2, fy - 0.3], [fx + 0.6, fy - 0.7], [fx + 0.55, fy + 0.4], [fx - 0.55, fy + 0.4]], col); }
    else if (kind === 'sunflower') { for (let a = 0; a < 8; a++) k.ell(fx + Math.cos(a * 0.785) * 0.6, fy + Math.sin(a * 0.785) * 0.6, 0.38, 0.2, '#f5c518', a * 0.785); k.ell(fx, fy, 0.42, 0.42, '#6b3e1e'); }
    else if (kind === 'daisy') { for (let a = 0; a < 8; a++) k.ell(fx + Math.cos(a * 0.785) * 0.5, fy + Math.sin(a * 0.785) * 0.5, 0.32, 0.14, '#ffffff', a * 0.785); k.ell(fx, fy, 0.25, 0.25, '#f5c518'); }
    else { for (let d = 0; d < 5; d++) k.ell(fx, fy - d * 0.35, 0.22, 0.2, d % 2 ? '#9b7fd1' : '#b49be0'); }   // lavender
  }
}

// Restaurant dining sets, drawn into the room art so tables and chairs are there even when nobody is eating.
// Positions match the seats the renderer puts customers in (pairs every 9 units from x = 5; feet at y = 26).
export function diningSets(p, W) {
  const k = kit(p), fy = 26;
  for (let pair = 0; 5 + pair * 9 <= W - 6; pair++) {
    const s1 = 5 + pair * 9, s2 = s1 + 5, tx = s1 + 2.2;
    for (const [sx, dir] of [[s1, 1], [s2, -1]]) {
      if (sx > W - 6) continue;
      const F = (a) => sx + dir * a;
      k.rr(Math.min(F(-1.6), F(2)), fy - 5.2, 3.6, 0.6, 0.25, '#5a2e1e');
      k.rr(Math.min(F(-1.6), F(-1)), fy - 9.6, 0.6, 4.4, 0.25, '#4a2416');
      k.F(Math.min(F(-1.2), F(-0.8)), fy - 4.6, 0.4, 4.6, '#2a1e16'); k.F(Math.min(F(1.5), F(1.9)), fy - 4.6, 0.4, 4.6, '#2a1e16');
    }
    // Round table with a white cloth, a pedestal, a candle and a small vase.
    k.F(tx + 1.55, fy - 5.8, 0.5, 5.6, '#3a2a20'); k.ell(tx + 1.8, fy - 0.2, 1.3, 0.25, '#3a2a20');
    k.P([[tx - 0.3, fy - 6.4], [tx + 3.9, fy - 6.4], [tx + 4.1, fy - 4.6], [tx - 0.5, fy - 4.6]], k.lg(tx, 0, tx + 3.6, 0, [[0, '#e8e4dc'], [0.4, '#ffffff'], [1, '#d9d4ca']]));
    k.F(tx - 0.5, fy - 4.75, 4.6, 0.15, '#cfc9bd');
    k.F(tx + 2.8, fy - 7.4, 0.25, 1, '#f2efe8');
  }
}

const COMMERCE_ART = {
  sportshop(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#e2efe8', { floor: '#3a6b52', wainscot: false });
    k.F(0, 3, W, 0.6, '#21a36b'); k.F(0, 3.6, W, 0.25, '#ffffff');
    // A road bike hung on the wall.
    const bx = 4, by = 9.5;
    for (const wx of [bx + 2.6, bx + 11]) { k.arc(wx, by, 2.6, 0, 6.3, '#1a1a1a', 0.45); k.arc(wx, by, 2.15, 0, 6.3, '#b8bec8', 0.08); for (let s = 0; s < 6; s++) k.ln([[wx, by], [wx + Math.cos(s * 1.05) * 2.1, by + Math.sin(s * 1.05) * 2.1]], '#9aa1ab', 0.05); k.ell(wx, by, 0.3, 0.3, '#555'); }
    k.ln([[bx + 2.6, by], [bx + 6, by - 3.2], [bx + 10.2, by - 3.2], [bx + 11, by], [bx + 6.6, by], [bx + 6, by - 3.2]], '#e63946', 0.4);
    k.ln([[bx + 6.6, by], [bx + 2.6, by]], '#e63946', 0.3); k.ln([[bx + 10.2, by - 3.2], [bx + 10.6, by - 4.3], [bx + 11.6, by - 4.1]], '#222', 0.25);
    k.ln([[bx + 5.4, by - 3.8], [bx + 7, by - 3.8]], '#222', 0.35); k.ln([[bx + 6, by - 3.2], [bx + 6, by - 3.8]], '#555', 0.2);
    k.ln([[bx + 2, 4.4], [bx + 2.6, by - 2.6]], '#777', 0.1); k.ln([[bx + 11.6, 4.4], [bx + 11, by - 2.6]], '#777', 0.1);
    // Jersey rail: shaped tops with stripes and numbers.
    const rail0 = 20, rail1 = W - 16;
    k.ln([[rail0, 4.6], [rail1, 4.6]], '#a3a9b1', 0.3);
    for (let x = rail0 + 2, i = 0; x + 2 < rail1; x += 4, i++) {
      const col = ['#118ab2', '#e63946', '#ffd166', '#06d6a0', '#2b2f3a'][i % 5];
      k.arc(x, 4.9, 0.3, Math.PI, 0.2, '#9aa0a8', 0.1);
      k.P([[x - 1.3, 5.3], [x - 2, 6], [x - 1.8, 7.6], [x - 1.3, 7.3], [x - 1.2, 10.6], [x + 1.2, 10.6], [x + 1.3, 7.3], [x + 1.8, 7.6], [x + 2, 6], [x + 1.3, 5.3], [x + 0.5, 5.6], [x - 0.5, 5.6]], k.lg(x - 2, 0, x + 2, 0, [[0, shade(col, -0.2)], [0.4, shade(col, 0.15)], [1, shade(col, -0.25)]]));
      k.F(x - 1.2, 7.6, 2.4, 0.35, '#ffffff'); k.text(String((i * 7 + 3) % 30 + 1), x, 9.1, 1.3, col === '#ffd166' ? '#2b2f3a' : '#ffffff', '800');
    }
    // Shoe wall: sneakers on shelves.
    for (let y = 14.5; y < 24; y += 3.2) {
      shelfBoard(k, 2, y, 17, '#8a6a4a');
      for (let x = 2.8; x + 3 < 19; x += 3.8) {
        const col = rnd.pick(['#ffffff', '#222222', '#e63946', '#2f6fe4', '#06d6a0']);
        k.P([[x, y], [x, y - 1.1], [x + 0.8, y - 1.6], [x + 1.6, y - 1.5], [x + 2.2, y - 0.9], [x + 3.1, y - 0.6], [x + 3.1, y]], col);
        k.F(x, y - 0.35, 3.1, 0.35, '#f2f2f2'); k.ln([[x + 0.9, y - 1.2], [x + 1.9, y - 0.7]], shade(col, -0.4), 0.1);
      }
    }
    // Checkout counter in the middle of the floor: register, card reader, a branded bag and a water-bottle display.
    const cx = W / 2 - 2;
    counterRich(k, cx - 9, 18, '#1f6b4a', '#eef1f4');
    k.F(cx - 9, 18.6, 18, 0.6, '#21a36b');
    k.rr(cx - 6.5, 12.6, 5, 3, 0.3, '#2b2f3a'); k.F(cx - 6.1, 13, 4.2, 2, '#79c7ff'); k.F(cx - 4.4, 15.6, 0.8, 0.6, '#2b2f3a');
    k.rr(cx - 7.2, 15.2, 6.4, 0.6, 0.2, '#1c1f26');
    k.rr(cx - 0.4, 14.2, 1.6, 1.4, 0.25, '#111'); k.F(cx - 0.2, 14.4, 1.2, 0.5, '#9be37d');
    k.P([[cx + 2.4, 15.6], [cx + 5.6, 15.6], [cx + 5.2, 12.4], [cx + 2.8, 12.4]], '#f2f2f2'); k.arc(cx + 4, 12.4, 0.9, Math.PI, 0, '#21a36b', 0.2); k.ell(cx + 4, 14, 0.7, 0.7, '#21a36b');
    for (let i = 0; i < 3; i++) { const bx2 = cx + 6.4 + i * 1; k.rr(bx2, 13.4, 0.8, 2.2, 0.3, ['#4fd1ff', '#e63946', '#ffd166'][i]); k.F(bx2 + 0.15, 13, 0.5, 0.5, '#2b2b2b'); }
    // Basketballs in a bin, a football and a yoga-mat rack.
    k.P([[W - 14, 18.5], [W - 7, 18.5], [W - 7.5, 24.5], [W - 13.5, 24.5]], '#6b7a8c');
    for (const [cx, cy] of [[W - 12.2, 17.6], [W - 9, 17.4], [W - 10.6, 15.8]]) { k.ell(cx, cy, 1.5, 1.5, '#e8732a'); k.arc(cx, cy, 1.5, 1.2, 2, '#3a1e0e', 0.1); k.ln([[cx - 1.5, cy], [cx + 1.5, cy]], '#3a1e0e', 0.1); k.ln([[cx, cy - 1.5], [cx, cy + 1.5]], '#3a1e0e', 0.1); }
    for (let i = 0; i < 4; i++) { const col = ['#9c6bff', '#06d6a0', '#ff8fab', '#4fd1ff'][i]; k.rr(W - 5.5 + (i % 2) * 1.6, 13 + Math.floor(i / 2) * 0.4, 1.4, 11.2, 0.6, col); }
  },

  restroom(p, W) {
    // Large-format veined porcelain walls, chrome-railed cubicles on pedestal feet, a floating stone vanity
    // with vessel basins under a backlit mirror, and big grey floor tiles. Stall positions and the mirror
    // rectangle are fixed: the renderer swings the doors and smears the mirror on top.
    const k = kit(p);
    shell(p, W, '#e9eef0', { floor: '#7d8a91', wainscot: false, texture: false });
    k.F(0, 3, W, 21.5, k.lg(0, 3, 0, 24.5, [[0, '#f4f6f6'], [1, '#e2e7e9']]));
    for (let x = 0; x < W; x += 6) k.F(x, 3, 0.12, 21.5, 'rgba(120,135,145,0.35)');
    for (let y = 3; y < 24.5; y += 6) k.F(0, y, W, 0.12, 'rgba(120,135,145,0.35)');
    for (let i = 0; i < W / 3; i++) { const x = (i * 41) % W, y = 4 + ((i * 17) % 19); k.ln([[x, y], [x + 1.6, y + 1.1], [x + 3.4, y + 0.6], [x + 4.6, y + 1.8]], 'rgba(150,160,170,0.22)', 0.07); }
    k.F(0, 2.6, W, 0.4, '#d5dde1');
    for (let x = 4; x < W; x += 10) { k.ell(x, 2.85, 0.8, 0.2, '#fffbe8'); k.glow(x, 3.6, 3.5, 'rgba(255,248,225,0.3)'); }
    const vx = W - 16;
    // Cubicles: a chrome headrail across the top, flush doors and partitions on chrome feet.
    for (let x = 1; x + 6.5 <= vx - 1; x += 7) {
      k.F(x, 6, 6.5, 17.6, k.lg(x, 0, x + 6.5, 0, [[0, '#6f9fb6'], [0.5, '#86b4c9'], [1, '#5a8aa2']]));
      k.F(x, 6, 6.5, 0.35, '#a7cfe0'); k.F(x + 6.2, 6, 0.3, 17.6, '#4f7f96'); k.F(x, 23.3, 6.5, 0.3, '#4f7f96');
      k.F(x + 0.5, 6.6, 0.12, 16.4, 'rgba(255,255,255,0.2)');
      k.rr(x + 4.9, 14.2, 1.2, 0.45, 0.2, '#e6eaee'); k.rr(x + 4.95, 12.2, 1, 0.9, 0.2, '#e6eaee'); k.F(x + 5.05, 12.35, 0.8, 0.6, '#2f9e5a');   // handle + vacant indicator
      k.ell(x + 3.2, 7.6, 0.25, 0.25, '#e6eaee');                                                                                         // coat hook
      for (const lx of [x + 0.4, x + 5.8]) { k.F(lx, 23.6, 0.35, 0.9, k.lg(lx, 0, lx + 0.35, 0, [[0, '#9aa3aa'], [0.5, '#f2f4f6'], [1, '#8a939a']])); k.F(lx - 0.15, 24.3, 0.65, 0.2, '#b8c2c8'); }
      k.F(x + 0.3, 24.3, 5.9, 0.25, 'rgba(0,0,0,0.18)');
    }
    k.F(0.6, 5.3, vx - 1.4, 0.45, k.lg(0, 5.3, 0, 5.75, [[0, '#f4f6f8'], [1, '#8f989f']]));                         // headrail
    if (vx + 14 <= W) {
      // Backlit mirror, floating stone vanity with two vessel basins and taps, soap, an orchid and a bin.
      k.glow(vx + 7, 8.3, 9, 'rgba(255,250,235,0.35)');
      k.rr(vx + 0.5, 4.5, 13, 7.6, 0.8, '#fbfdff'); k.rr(vx + 1, 5, 12, 6.6, 0.6, k.lg(vx, 5, vx + 13, 11.6, [[0, '#cfe4f0'], [0.5, '#eaf4fa'], [1, '#b9d4e3']]));
      k.P([[vx + 2, 5], [vx + 4.5, 5], [vx + 2, 9]], 'rgba(255,255,255,0.45)'); k.P([[vx + 8, 5], [vx + 9, 5], [vx + 6, 11.6], [vx + 5, 11.6]], 'rgba(255,255,255,0.18)');
      k.F(vx, 15, 14, 1.3, k.lg(0, 15, 0, 16.3, [[0, '#f4efe8'], [1, '#bdb5aa']]));
      for (let i = 0; i < 4; i++) k.ln([[vx + i * 3.6, 15.2], [vx + 1.5 + i * 3.6, 15.9], [vx + 3 + i * 3.6, 15.4]], 'rgba(140,130,120,0.35)', 0.06);
      k.F(vx + 0.5, 16.3, 13, 2.4, k.lg(0, 16.3, 0, 18.7, [[0, '#7a5a40'], [1, '#5a4030']])); for (let x = vx + 1; x < vx + 13; x += 0.8) k.F(x, 16.4, 0.08, 2.2, 'rgba(0,0,0,0.12)');
      k.F(vx + 0.5, 18.7, 13, 0.5, 'rgba(255,240,210,0.55)'); k.F(vx + 0.5, 19.2, 13, 2.2, k.lg(0, 19.2, 0, 21.4, [[0, 'rgba(255,240,210,0.25)'], [1, 'rgba(255,240,210,0)']]));   // LED under-glow
      for (const bx of [vx + 3.5, vx + 10.5]) {
        k.ell(bx, 14.5, 1.8, 0.75, '#ffffff', 0, 0, Math.PI); k.ell(bx, 14.4, 1.8, 0.3, '#e3edf2'); k.ell(bx - 0.6, 14.9, 0.5, 0.2, 'rgba(255,255,255,0.8)');
        k.ln([[bx + 1.4, 15], [bx + 1.4, 12.8], [bx + 0.6, 12.8]], '#c3ccd2', 0.25); k.ell(bx + 1.4, 12.6, 0.3, 0.15, '#e6eaee');
      }
      k.rr(vx + 6.4, 13.4, 0.9, 1.6, 0.25, '#e8b84a'); k.F(vx + 6.7, 12.9, 0.3, 0.6, '#c3ccd2');                           // soap pump
      k.rr(vx + 7.7, 14.2, 1.2, 0.8, 0.2, '#f4f1ea'); k.ln([[vx + 8.3, 14.2], [vx + 8.6, 12], [vx + 9.4, 11.2]], '#3f7f3a', 0.12);
      for (const [dx, dy] of [[9.4, 11.2], [8.9, 11.7], [9.8, 11.9]]) k.ell(vx + dx, dy, 0.42, 0.32, '#f4d6ea');           // orchid
      k.rr(vx + 5.6, 21.2, 2.8, 3.3, 0.4, k.lg(vx + 5.6, 0, vx + 8.4, 0, [[0, '#9aa3aa'], [0.5, '#e8ecef'], [1, '#8a939a']]));   // bin
    }
    // Pictogram sign: man and woman.
    k.rr(1.2, 2.4, 5.4, 3.4, 0.4, '#2b3a4a');
    k.ell(2.6, 3.1, 0.35, 0.35, '#fff'); k.F(2.25, 3.5, 0.7, 1.4, '#fff');
    k.ell(5.2, 3.1, 0.35, 0.35, '#fff'); k.P([[4.75, 4.9], [5.0, 3.5], [5.4, 3.5], [5.65, 4.9]], '#fff');
    k.F(3.85, 2.8, 0.1, 2.4, 'rgba(255,255,255,0.5)');
  },

  housekeeping(p, W, o) {
    const k = kit(p);
    shell(p, W, '#a3865f', { floor: '#5e4632' });
    tiles(k, 0, 15, 32, 9.5, '#efe9df', '#c9bfa8', 2, 1);
    // Three stacked dryer-over-washer towers (the render animates the drums and status lights).
    for (let i = 0, x = 2; i < 3 && x + 9 <= W - 2; i++, x += 10) {
      for (const [y0, h, led] of [[4.5, 9.6, '#e3a72f'], [14.5, 10, '#21a36b']]) {
        k.rr(x, y0, 9, h, 0.5, k.lg(x, 0, x + 9, 0, [[0, '#d9dee2'], [0.3, '#f7f9fa'], [1, '#c4cbd0']]));
        k.F(x + 0.4, y0 + 0.4, 8.2, 1.6, '#e4e8eb'); k.rr(x + 1, y0 + 0.7, 3, 0.6, 0.2, '#8a9aa0');
        k.F(x + 6.5, y0 + 0.7, 1, 0.5, led); k.ell(x + 5.3, y0 + 1, 0.4, 0.4, '#9aa3aa');
        const cy = y0 + (h > 9.8 ? 5.5 : 5.5);
        k.ell(x + 4.5, cy, 3.1, 3.1, '#b8c2c8'); k.ell(x + 4.5, cy, 2.6, 2.6, '#5d6b72');
        k.ell(x + 4.5, cy, 2.3, 2.3, k.lg(x + 2, cy - 2, x + 7, cy + 2, [[0, '#cfe9f8'], [1, '#7fb6d6']]));
        k.ell(x + 3.7, cy - 0.9, 0.8, 0.5, 'rgba(255,255,255,0.55)', -0.5);
      }
      k.F(x, 14.1, 9, 0.4, '#9aa3aa');
    }
    // Folding table with towel stacks, a shelf of linens, and a laundry cart.
    const tx = 33, tw = Math.min(18, W - tx - 12);
    if (tw > 8) {
      k.F(tx, 16, tw, 1, k.lg(0, 16, 0, 17, [[0, '#e0cfa8'], [1, '#b8a47c']])); k.F(tx + 1, 17, 0.7, 7.5, '#6b5a48'); k.F(tx + tw - 1.7, 17, 0.7, 7.5, '#6b5a48');
      const towels = ['#ffffff', '#cde8f6', '#f6d9e3', '#fff3c4'];
      for (let kk = 0, x = tx + 1.5; x + 4 <= tx + tw - 1; kk++, x += 5) for (let h = 0; h < 2 + (kk % 2); h++) { const col = towels[(kk + h) % 4]; k.rr(x, 14.8 - h * 1.2, 4, 1.15, 0.45, col); k.F(x + 0.3, 15.55 - h * 1.2, 3.4, 0.12, shade(col, -0.15)); }
      shelfBoard(k, tx, 9.8, tw, '#8a6a4a');
      for (let x = tx + 1, i = 0; x + 3 <= tx + tw; x += 4, i++) { const col = towels[i % 3]; k.rr(x, 6.8, 3, 3, 0.6, col); k.F(x + 0.2, 8.3, 2.6, 0.12, shade(col, -0.15)); }
    }
    // Laundry carts: one, plus a second once the team grows past its first two housekeepers.
    for (const cx of o.look2 ? [W - 20, W - 10] : [W - 10]) {
      k.rr(cx, 15, 8, 7.6, 0.6, '#5d6f7c'); k.F(cx - 0.3, 14.6, 8.6, 0.6, '#8a9aa6');
      for (let i = 0; i < 3; i++) k.ell(cx + 2 + i * 2, 14.4, 1.3, 0.9, ['#ffffff', '#cde8f6', '#f6d9e3'][i]);
      for (const wx of [cx + 1.2, cx + 6.8]) k.ell(wx, 23.6, 0.8, 0.8, '#222');
    }
    // Fully staffed: a supply shelf of cleaning products and a wall clock above the carts.
    if (o.look3) {
      const sx = W - 21, sw = 19;
      // wall clock
      const ccx = sx + 4, ccy = 8.4;
      k.ell(ccx + 0.15, ccy + 0.2, 2.6, 2.6, 'rgba(0,0,0,0.18)');
      k.ell(ccx, ccy, 2.6, 2.6, k.lg(ccx - 2.6, 0, ccx + 2.6, 0, [[0, '#3a3f45'], [0.5, '#6b737c'], [1, '#2c3036']]));
      k.ell(ccx, ccy, 2.2, 2.2, '#fbfaf6');
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r0 = i % 3 ? 1.85 : 1.6; k.ln([[ccx + Math.sin(a) * r0, ccy - Math.cos(a) * r0], [ccx + Math.sin(a) * 2.0, ccy - Math.cos(a) * 2.0]], '#2a2d33', i % 3 ? 0.08 : 0.16); }
      k.ln([[ccx, ccy], [ccx + Math.sin(5.2) * 1.05, ccy - Math.cos(5.2) * 1.05]], '#1d2026', 0.2);
      k.ln([[ccx, ccy], [ccx + Math.sin(1.05) * 1.55, ccy - Math.cos(1.05) * 1.55]], '#1d2026', 0.13);
      k.ln([[ccx - Math.sin(2.4) * 0.5, ccy + Math.cos(2.4) * 0.5], [ccx + Math.sin(2.4) * 1.7, ccy - Math.cos(2.4) * 1.7]], '#c8323a', 0.06);
      k.ell(ccx, ccy, 0.22, 0.22, '#c8323a');
      k.P([[ccx - 1.6, ccy - 0.9], [ccx - 0.4, ccy - 1.9], [ccx - 1.9, ccy + 0.2]], 'rgba(255,255,255,0.35)');
      // shelf with cleaning products
      const bx = sx + 8, bw = sw - 8, by = 11.7;
      shelfBoard(k, bx, by, bw, '#8a6a4a');
      shelfBoard(k, bx, by - 4.4, bw, '#8a6a4a');
      const spray = (x, y, col) => {   // trigger spray bottle
        k.rr(x, y - 2.8, 1.5, 2.8, 0.35, col); k.F(x + 0.2, y - 2, 1.1, 1, 'rgba(255,255,255,0.75)'); k.F(x + 0.3, y - 1.75, 0.9, 0.15, shade(col, -0.2));
        k.F(x + 0.45, y - 3.3, 0.6, 0.5, '#f2f2f2'); k.P([[x + 0.35, y - 3.8], [x + 1.6, y - 3.8], [x + 1.9, y - 3.4], [x + 0.35, y - 3.3]], '#2a2d33');
        k.F(x + 0.95, y - 3.3, 0.18, 0.7, '#2a2d33');
      };
      const jug = (x, y, col, cap) => {   // detergent jug with handle
        k.rr(x, y - 3, 2.4, 3, 0.45, col); k.rr(x + 1.5, y - 3.4, 0.9, 1.6, 0.35, shade(col, -0.12)); k.rr(x + 1.7, y - 3.1, 0.5, 0.9, 0.2, '#efe9df');
        k.F(x + 0.3, y - 3.6, 0.8, 0.6, cap); k.F(x + 0.3, y - 2.1, 1.8, 1.2, 'rgba(255,255,255,0.8)'); k.F(x + 0.5, y - 1.7, 1.4, 0.2, shade(col, -0.25));
      };
      const bottle = (x, y, col, h = 2.4) => { k.rr(x, y - h, 1, h, 0.3, col); k.F(x + 0.3, y - h - 0.5, 0.4, 0.5, '#f4f4f4'); k.F(x + 0.15, y - h * 0.6, 0.7, 0.6, 'rgba(255,255,255,0.7)'); };
      // top shelf: sprays and bottles
      spray(bx + 0.8, by - 4.4, '#3aa0e0'); spray(bx + 2.8, by - 4.4, '#ec6aa0'); spray(bx + 4.8, by - 4.4, '#58c46a');
      bottle(bx + 7, by - 4.4, '#f2c43a'); bottle(bx + 8.3, by - 4.4, '#7c5ac9', 2.1); bottle(bx + 9.6, by - 4.4, '#f2c43a');
      // lower shelf: detergent jugs, a stack of sponges and rolls of paper towel
      jug(bx + 0.6, by, '#2f7fd0', '#f2f2f2'); jug(bx + 3.4, by, '#e8833a', '#2f7fd0');
      for (let i = 0; i < 3; i++) { k.F(bx + 6.3, by - 0.7 - i * 0.7, 1.8, 0.45, '#f2d34a'); k.F(bx + 6.3, by - 0.25 - i * 0.7, 1.8, 0.25, '#3aa66a'); }
      for (const rx of [bx + 8.6, bx + 9.9]) { k.rr(rx, by - 2.6, 1.2, 2.6, 0.2, '#fbfbf8'); k.F(rx, by - 1.6, 1.2, 0.12, '#d8d2c4'); k.ell(rx + 0.6, by - 2.6, 0.6, 0.18, '#e9e4d8'); k.ell(rx + 0.6, by - 2.6, 0.18, 0.08, '#b8ad96'); }
    }
  },

  maintenance(p, W) {
    // Workshop: painted block walls under fluorescent tubes; a pegboard of outlined tools; a rolling red tool
    // chest and a step ladder; a workbench with a vice, bench grinder and toolbox; an electrical panel, safety
    // poster, parts cabinet, paint cans and an epoxy floor with a hazard edge.
    const k = kit(p);
    shell(p, W, '#cfcabc', { floor: '#4f5256', wainscot: false, texture: false });
    // Concrete block wall, painted grey-green below a yellow stripe.
    for (let y = 3, row = 0; y < 23.5; y += 2, row++) for (let x = row % 2 ? -2 : 0; x < W; x += 4) { k.F(x + 0.08, y + 0.08, 3.84, 1.84, y > 15 ? '#8c9a8f' : '#d6d1c3'); k.F(x + 0.08, y + 0.08, 3.84, 0.2, 'rgba(255,255,255,0.12)'); }
    for (let y = 3; y < 23.5; y += 2) k.F(0, y, W, 0.08, 'rgba(0,0,0,0.12)');
    k.F(0, 15.6, W, 0.6, '#e0b14a');
    for (let x = 6; x < W - 6; x += 20) { k.rr(x, 2.2, 10, 0.9, 0.3, '#e8eaec'); k.F(x + 0.4, 2.9, 9.2, 0.35, '#fffef4'); k.glow(x + 5, 3.4, 6, 'rgba(240,250,255,0.25)'); }
    // Pegboard with outlined tools.
    k.F(3, 4.5, 24, 10.6, '#b89a6e'); k.F(3, 4.5, 24, 0.35, '#d8bd8e'); k.F(3, 15.1, 24, 0.3, 'rgba(0,0,0,0.3)');
    for (let x = 4; x < 27; x += 1.5) for (let y = 5.5; y < 15; y += 1.5) k.ell(x, y, 0.15, 0.15, '#8a7048');
    const outline = (pts) => k.ln(pts, 'rgba(60,40,20,0.35)', 0.12);
    outline([[4.1, 5.8], [7, 5.8], [7, 7.4], [6, 7.4], [6, 12.3], [5, 12.3], [5, 7.4], [4.1, 7.4], [4.1, 5.8]]);
    k.F(5.2, 6.5, 0.6, 5.5, '#c0392b'); k.rr(4.2, 6, 2.6, 1.2, 0.2, '#7f8c8d');                                                // hammer
    k.F(9, 6, 0.5, 4.5, '#2c3e50'); k.rr(8.6, 10.3, 1.3, 3.2, 0.4, '#e67e22');                                                  // screwdriver
    k.F(10.6, 6, 0.4, 4, '#2c3e50'); k.rr(10.3, 9.8, 1, 2.6, 0.35, '#2a6fdb');
    k.ln([[12.4, 6.2], [13.2, 12.6]], '#9aa3aa', 0.5); k.ln([[14.4, 6.2], [13.6, 12.6]], '#9aa3aa', 0.5); k.ell(13.4, 9.4, 0.4, 0.4, '#555'); k.rr(11.8, 11.5, 1, 2.2, 0.3, '#c0392b'); k.rr(14, 11.5, 1, 2.2, 0.3, '#c0392b');   // pliers
    k.ln([[17.5, 6.5], [17.5, 13]], '#b8c2c8', 0.55); k.arc(17.5, 6.5, 0.9, 3.6, 5.8, '#b8c2c8', 0.5);                       // wrench
    k.ln([[19, 6.5], [19, 12]], '#b8c2c8', 0.45); k.arc(19, 6.5, 0.7, 3.6, 5.8, '#b8c2c8', 0.4);
    k.rr(20.5, 7, 5, 3.6, 0.4, '#f2c230'); k.F(21, 7.6, 2.2, 1.6, '#2b2b2b'); k.rr(24, 10.4, 1.2, 3, 0.4, '#2b2b2b'); k.F(25.5, 8.4, 1, 0.4, '#9aa3aa');   // drill
    k.ell(23.4, 13.6, 1.1, 1.1, '#f2c230'); k.ell(23.4, 13.6, 0.5, 0.5, '#2b2b2b');                                              // tape measure
    k.rr(4, 13.6, 7, 0.9, 0.2, '#2f9e5a'); k.ell(7.5, 14.05, 0.4, 0.25, '#bff5a0');                                             // spirit level
    // Rolling tool chest and a step ladder below the pegboard.
    k.rr(3.5, 16.6, 10, 7, 0.4, k.lg(3.5, 0, 13.5, 0, [[0, '#a8232a'], [0.4, '#d8393f'], [1, '#8a1d22']]));
    for (let i = 0; i < 5; i++) { const y = 17.2 + i * 1.3; k.F(4, y, 9, 1.1, 'rgba(0,0,0,0.12)'); k.F(6.5, y + 0.4, 4, 0.3, '#d9dee2'); }
    k.F(3.2, 16.2, 10.6, 0.5, '#5a5f66'); for (const wx of [4.6, 12.4]) k.ell(wx, 24, 0.55, 0.55, '#1a1a1a');
    for (const dx of [0, 4.6]) k.ln([[16 + dx * 0.4, 24.4], [18.2 + dx, 13.6]], '#c9ced6', 0.35);
    for (let t = 0.15; t < 0.95; t += 0.2) k.ln([[16 + 2.2 * t, 24.4 - 10.8 * t], [17.84 + 3.4 * t + 2.0, 24.4 - 10.8 * t]], '#9aa3aa', 0.3);
    k.rr(18, 13.2, 5, 0.7, 0.2, '#f2c230');
    // Electrical panel and a safety poster above the bench.
    k.rr(29.5, 4.4, 7, 9.2, 0.3, k.lg(29.5, 0, 36.5, 0, [[0, '#9aa3aa'], [0.5, '#c9ced6'], [1, '#848d95']]));
    k.F(30.2, 5.2, 5.6, 7.6, '#5d6670'); for (let y = 5.8; y < 12.4; y += 0.9) for (let x = 30.6; x < 35.4; x += 1.2) k.F(x, y, 0.8, 0.55, '#1f2328');
    k.P([[32, 13.4], [34, 13.4], [33, 12.2]], '#f2c230');
    k.rr(38.5, 4.6, 8, 9.4, 0.2, '#f4f1e8'); k.F(38.5, 4.6, 8, 2, '#1f6f3a'); k.text('SAFETY', 42.5, 5.6, 1.1, '#fff', '800');
    k.P([[40.4, 11.2], [42.5, 7.4], [44.6, 11.2]], '#f2c230'); k.text('!', 42.5, 10, 1.6, '#1d1d1d', '900');
    k.F(39.4, 12, 6.2, 0.3, '#888'); k.F(39.4, 12.7, 4.6, 0.3, '#888');
    // Workbench: butcher-block top, a vice, a bench grinder, a toolbox and a shelf underneath.
    const bx0 = 29, bx1 = W - 12;
    k.F(bx0, 16.5, bx1 - bx0, 1.3, k.lg(0, 16.5, 0, 17.8, [[0, '#c29a6a'], [1, '#7a5a3a']])); for (let x = bx0; x < bx1; x += 1.2) k.F(x, 16.5, 0.08, 1.3, 'rgba(0,0,0,0.15)');
    for (const lx of [bx0 + 1, bx1 - 1.8]) k.F(lx, 17.8, 0.8, 6.7, '#4b3b2b');
    k.F(bx0 + 1, 21.3, bx1 - bx0 - 2, 0.5, '#4b3b2b');
    k.rr(bx0 + 0.6, 14.4, 3.6, 2.1, 0.3, '#2f5f9a'); k.F(bx0 - 0.6, 15, 1.4, 0.9, '#2f5f9a'); k.ln([[bx0 - 0.8, 14.3], [bx0 - 0.8, 16.6]], '#9aa3aa', 0.25);   // vice
    k.ell(bx0 + 8.5, 14.7, 1.6, 1.6, '#7f8c8d'); k.ell(bx0 + 8.5, 14.7, 1.1, 1.1, '#bfc5ca'); k.rr(bx0 + 9.6, 14, 2.6, 1.6, 0.5, '#2f6b3a'); k.ell(bx0 + 13.3, 14.7, 1.6, 1.6, '#7f8c8d'); k.ell(bx0 + 13.3, 14.7, 1.1, 1.1, '#bfc5ca'); k.F(bx0 + 9.8, 15.7, 2.2, 0.8, '#3a3f44');   // grinder
    k.rr(bx0 + 15.5, 14.1, 6.5, 2.4, 0.4, '#c0392b'); k.F(bx0 + 15.5, 15, 6.5, 0.3, '#8a2a1f'); k.rr(bx0 + 17.9, 13.4, 1.8, 0.8, 0.3, '#333');   // toolbox
    for (let i = 0; i < 3; i++) { const cx = bx0 + 3 + i * 3.6; k.rr(cx, 18.8, 3, 2.5, 0.3, ['#3a6fb0', '#e8e4dc', '#b0503a'][i]); k.F(cx, 18.8, 3, 0.4, '#9aa3aa'); k.F(cx + 0.4, 19.6, 2.2, 0.7, 'rgba(255,255,255,0.5)'); }   // paint cans
    k.rr(bx0 + 14, 18.6, 4.5, 5.8, 1, '#f2c230'); k.F(bx0 + 14.4, 19.2, 3.7, 0.4, '#2b2b2b'); k.ln([[bx0 + 16.2, 18.6], [bx0 + 17.5, 16.9]], '#2b2b2b', 0.3);   // shop vac
    // Tall parts cabinet with labelled drawers, a coiled hose and a fire extinguisher.
    k.rr(W - 10, 7.5, 8, 17, 0.4, k.lg(W - 10, 0, W - 2, 0, [[0, '#6f7d8a'], [0.4, '#93a1ad'], [1, '#5d6b78']]));
    for (let y = 8.6; y < 23.5; y += 2.4) { k.F(W - 9.3, y, 6.6, 2, '#7f8d99'); k.F(W - 7, y + 0.8, 2, 0.35, '#c9ced6'); k.F(W - 8.8, y + 0.3, 1.3, 0.6, '#f2efe8'); }
    k.arc(W - 13.5, 10, 1.4, 0, 6.3, '#2f6b3a', 0.45); k.arc(W - 13.5, 10, 0.8, 0, 6.3, '#2f6b3a', 0.35); k.F(W - 13.7, 7.8, 0.4, 0.9, '#555');
    k.rr(W - 12, 18.4, 1.6, 4, 0.6, '#c0392b'); k.F(W - 11.6, 17.8, 0.8, 0.7, '#2b2b2b'); k.F(W - 11.9, 19.4, 1.4, 1, '#f2efe8');
    // Epoxy floor with a sheen, under the hazard edge.
    for (let x = 0; x < W; x += 4) { k.F(x, 24.5, 2, 1.5, '#e0b14a'); k.F(x + 2, 24.5, 2, 1.5, '#222'); }
    k.F(0, 24.5, W, 0.3, 'rgba(255,255,255,0.25)');
  },
  // ---- Shops ----
  bookshop(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#efe2c9', { floor: '#6b4a2b', wainscot: false });
    const pal = ['#7a2e2e', '#2e4a6b', '#3f6b3a', '#b8862f', '#5a3d6b', '#8a5a3a', '#c9b48a', '#2b2b2b', '#a33b3b', '#2f6b6b', '#d9c7a0'];
    for (let cx = 2; cx + 22 <= 50; cx += 24) {
      k.F(cx, 3, 22, 21.5, k.lg(cx, 0, cx + 22, 0, [[0, '#4a2e1c'], [0.5, '#6b4630'], [1, '#4a2e1c']]));
      k.F(cx + 1, 3.8, 20, 20.2, '#2e1c12');
      for (const sy of [8.4, 13.4, 18.4, 23.4]) { bookRow(k, cx + 1, sy, 20, 4.2, rnd, pal); shelfBoard(k, cx + 1, sy, 20, '#6b4630'); }
      k.F(cx, 3, 22, 0.8, '#7a5236'); k.F(cx, 3.6, 22, 0.2, 'rgba(0,0,0,0.3)');
    }
    // Rolling library ladder on a brass rail.
    k.ln([[2, 4.5], [48, 4.5]], '#c9a24a', 0.25);
    for (const dx of [0, 2.4]) k.ln([[40 + dx, 4.5], [44 + dx, 24.3]], '#8a5a3a', 0.35);
    for (let t = 0.12; t < 1; t += 0.13) k.ln([[40 + t * 4, 4.5 + t * 19.8], [42.4 + t * 4, 4.5 + t * 19.8]], '#a87a4a', 0.22);
    // Reading nook: wing chair, side table with books, standing lamp and a rug.
    k.ell(64, 24.4, 13, 0.7, '#7a2e3a'); k.ell(64, 24.4, 11.5, 0.45, '#9a3e4a');
    k.rr(57.5, 15.5, 9, 7.2, 1.6, k.lg(57.5, 0, 66.5, 0, [[0, '#5a6b3a'], [0.5, '#7a8f4a'], [1, '#4a5a30']]));
    k.rr(56.5, 18.5, 2.6, 4.5, 1, '#5a6b3a'); k.rr(65, 18.5, 2.6, 4.5, 1, '#4a5a30'); k.rr(58.5, 20.2, 7, 2.6, 0.8, '#8a9f5a');
    k.F(58, 23, 0.5, 1.5, '#3a2a1a'); k.F(66, 23, 0.5, 1.5, '#3a2a1a');
    k.rr(69, 19.5, 5, 0.6, 0.2, '#6b4630'); k.F(71.2, 20.1, 0.5, 4.3, '#5a3a24');
    bookRow(k, 69.3, 19.5, 4.5, 2, rnd, pal);
    k.ln([[76.5, 24.3], [76.5, 9]], '#2b2b2b', 0.25); k.P([[74.6, 9], [78.4, 9], [77.6, 6.6], [75.4, 6.6]], '#e8d8b0');
    if (o.lit) k.glow(76.5, 10, 6, 'rgba(255,220,150,0.35)');
    k.rr(56, 5, 14, 4, 0.3, '#2b2b2b'); k.text('NEW BOOKS', 63, 7, 1.7, '#f2e6c8', '800');
    pendant2(k, 14, 1.2, '#2e4a3a', o.lit); pendant2(k, 38, 1.2, '#2e4a3a', o.lit);
  },

  electronics(p, W, o) {
    const k = kit(p), lit = o.lit;
    shell(p, W, '#171a21', { floor: '#3b404b', wainscot: false, texture: false });
    // Matte graphite wall in large seamless panels, a cool-white cove light and recessed linear ceiling lights.
    for (let x = 0; x < W; x += 8) { k.F(x, 3, 8, 20.5, k.lg(x, 0, x + 8, 0, [[0, '#1b1f27'], [0.5, '#20242d'], [1, '#191c23']])); k.F(x, 3, 0.08, 20.5, '#0e1015'); }
    k.F(0, 2.5, W, 0.45, lit ? '#e8f4ff' : '#4a5260');
    if (lit) k.F(0, 2.95, W, 2.2, k.lg(0, 2.95, 0, 5.2, [[0, 'rgba(200,230,255,0.22)'], [1, 'rgba(200,230,255,0)']]));
    k.F(0, 23.2, W, 0.3, lit ? 'rgba(120,200,255,0.55)' : '#232833');   // LED kick strip along the floor
    // Polished concrete floor that picks up a soft reflection.
    k.F(0, 24.5, W, 1.5, k.lg(0, 24.5, 0, 26, [[0, '#4a505c'], [1, '#2f343e']]));
    for (let x = 0; x < W; x += 16) k.F(x, 24.5, 0.06, 1.5, 'rgba(0,0,0,0.25)');

    // ---- Left: backlit wall shelving with boxed devices, cameras and a drone.
    const sx = 3, sw = 19;
    k.F(sx - 0.4, 3.6, sw + 0.8, 10.4, '#0f1116');
    k.F(sx, 3.9, sw, 9.8, lit ? k.lg(0, 3.9, 0, 13.7, [[0, '#dfe8f2'], [1, '#b9c4d2']]) : '#2a2f39');
    for (const sy of [7.4, 10.5, 13.7]) { k.F(sx - 0.2, sy, sw + 0.4, 0.35, '#e9edf2'); k.F(sx - 0.2, sy + 0.35, sw + 0.4, 0.15, '#8f98a6'); }
    // top shelf: product boxes with a printed device picture
    for (let i = 0; i < 5; i++) {
      const bx = sx + 0.8 + i * 3.6, bh = i % 2 ? 2.6 : 3.1, by = 7.4 - bh;
      k.F(bx, by, 2.8, bh, i === 2 ? '#1c1f26' : '#f7f8fa'); k.F(bx + 2.8, by + 0.15, 0.25, bh - 0.15, i === 2 ? '#101217' : '#c9ced6');
      k.rr(bx + 0.75, by + 0.5, 1.3, bh - 1.1, 0.2, i === 2 ? '#3a4150' : '#20232b');
      k.F(bx + 0.85, by + 0.65, 1.1, bh - 1.4, k.lg(bx, by, bx + 2, by + bh, [[0, '#3c7be0'], [1, '#8a5cf0']]));
    }
    // middle shelf: mirrorless cameras with lenses and a compact drone
    k.c.save(); k.c.translate(0, -1.3 * k.S);
    for (let i = 0; i < 3; i++) {
      const cx = sx + 1 + i * 4.4;
      k.rr(cx, 9.6, 3.4, 2.2, 0.3, '#1b1d22'); k.F(cx + 0.3, 9.3, 1, 0.4, '#1b1d22');
      k.F(cx, 10.4, 3.4, 0.25, '#2c2f36');
      k.ell(cx + 2, 10.8, 1.05, 1.05, '#0c0d10'); k.ell(cx + 2, 10.8, 0.75, 0.75, '#2a3040'); k.ell(cx + 2, 10.8, 0.4, 0.4, lit ? '#4a6ab0' : '#1a2030');
      k.ell(cx + 1.8, 10.6, 0.14, 0.14, 'rgba(255,255,255,0.6)'); k.F(cx + 0.4, 9.8, 0.5, 0.25, '#c9ced6');
    }
    { const dx = sx + 14.4, dy = 10.6;
      k.ln([[dx, dy], [dx + 4, dy]], '#2a2d33', 0.3); k.rr(dx + 1.1, dy - 0.5, 1.8, 1.1, 0.3, '#e9ecf0');
      for (const ax of [dx, dx + 4]) { k.F(ax - 0.1, dy - 0.8, 0.2, 0.8, '#2a2d33'); k.ell(ax, dy - 0.85, 1.1, 0.12, 'rgba(40,44,52,0.85)'); }
      k.ell(dx + 2, dy + 0.75, 0.35, 0.35, '#111'); k.ell(dx + 2, dy + 0.75, 0.15, 0.15, '#3a5a9a'); }
    k.c.restore();
    // bottom shelf: smart speakers, a game console and controllers
    k.c.save(); k.c.translate(0, -1.6 * k.S);
    k.rr(sx + 1, 12.6, 1.8, 2.7, 0.8, '#2a2d34'); k.F(sx + 1.4, 12.9, 1, 0.15, lit ? '#7fd0ff' : '#333');
    k.rr(sx + 3.6, 13.4, 2.2, 1.9, 1, '#e6e8ec'); k.ell(sx + 4.7, 13.6, 0.8, 0.15, lit ? '#78c8ff' : '#999');
    k.F(sx + 7, 12.4, 4.2, 2.9, '#f2f3f5'); k.F(sx + 7, 12.4, 0.5, 2.9, '#1b1d22'); k.F(sx + 10.7, 12.4, 0.5, 2.9, '#1b1d22'); k.F(sx + 7.6, 14.8, 3, 0.12, lit ? '#5ab4ff' : '#555');
    for (const gx of [sx + 12.6, sx + 15.6]) { k.rr(gx, 14.1, 2.6, 1.2, 0.55, '#22252b'); k.ell(gx + 0.7, 14.6, 0.25, 0.25, '#3a3d44'); k.ell(gx + 1.9, 14.6, 0.25, 0.25, '#3a3d44'); }

    k.c.restore();

    // ---- Centre: a seamless LED video wall in thin-bezel tiles, playing an abstract product reel.
    const vx = 25, vy = 4.2, vw = 46, vh = 10.2;
    k.F(vx - 0.5, vy - 0.5, vw + 1, vh + 1, '#07080b');
    if (lit) {
      k.F(vx, vy, vw, vh, k.lg(vx, vy, vx + vw, vy + vh, [[0, '#060b1e'], [0.5, '#0d1338'], [1, '#14082a']]));
      k.glow(vx + vw * 0.62, vy + vh * 0.5, 12, 'rgba(120,90,255,0.35)');
      k.glow(vx + vw * 0.25, vy + vh * 0.7, 10, 'rgba(40,170,255,0.3)');
      // flowing light ribbons
      const { c, S } = k;
      for (let r = 0; r < 7; r++) {
        c.strokeStyle = `rgba(${90 + r * 20},${200 - r * 14},255,${0.55 - r * 0.05})`; c.lineWidth = (0.18 + (r % 3) * 0.08) * S;
        c.beginPath(); c.moveTo(vx * S, (vy + vh * 0.75 - r * 0.35) * S);
        c.bezierCurveTo((vx + vw * 0.3) * S, (vy + vh * (0.15 + r * 0.03)) * S, (vx + vw * 0.55) * S, (vy + vh * (1.0 - r * 0.04)) * S, (vx + vw) * S, (vy + vh * (0.3 + r * 0.05)) * S);
        c.stroke();
      }
      // floating phone render with a lit edge
      const px = vx + vw * 0.62;
      k.rr(px - 2.2, vy + 1.3, 4.4, 7.8, 0.7, '#0a0b10'); k.rr(px - 1.95, vy + 1.55, 3.9, 7.3, 0.55, k.lg(px - 2, vy + 1.5, px + 2, vy + 9, [[0, '#2f6bff'], [0.5, '#7b4dff'], [1, '#ff4fa3']]));
      k.rr(px - 0.6, vy + 1.8, 1.2, 0.35, 0.17, '#05060a');
      k.ln([[px - 2.2, vy + 2], [px - 2.2, vy + 8.4]], 'rgba(220,235,255,0.7)', 0.08);
      k.text('NEW', vx + 7, vy + 3.2, 1.3, 'rgba(160,210,255,0.85)', '300');
      k.text('ULTRA', vx + 7, vy + 5, 2.1, '#ffffff', '200');
      k.F(vx + 3.4, vy + 6.4, 7.2, 0.12, 'rgba(255,255,255,0.4)');
      k.rr(vx + 4.6, vy + 7.3, 4.8, 1.3, 0.65, 'rgba(255,255,255,0.12)'); k.text('Learn more', vx + 7, vy + 7.95, 0.8, '#d8e6ff', '400');
    } else {
      k.F(vx, vy, vw, vh, '#0c0e13');
      k.P([[vx, vy], [vx + 14, vy], [vx, vy + vh * 0.8]], 'rgba(255,255,255,0.04)');
    }
    for (let i = 1; i < 4; i++) k.F(vx + vw * i / 4 - 0.04, vy, 0.08, vh, 'rgba(0,0,0,0.35)');
    k.F(vx, vy + vh / 2 - 0.04, vw, 0.08, 'rgba(0,0,0,0.35)');

    // ---- Right: pegwall of headphones and earbuds above two slim tower speakers.
    const hx = 74.5, hw = 19;
    k.F(hx, 4.3, hw, 8.6, lit ? k.lg(0, 4.3, 0, 12.9, [[0, '#3a414d'], [1, '#2a2f38']]) : '#22262e');
    for (let gy = 4.9; gy < 12.8; gy += 0.9) for (let gx = hx + 0.5; gx < hx + hw; gx += 0.9) k.F(gx, gy, 0.14, 0.14, '#171a20');
    if (lit) k.F(hx, 4.3, hw, 0.6, 'rgba(210,235,255,0.15)');
    const cans = [['#0d0e11', '#d4d8de'], ['#e8e6e1', '#b9a27a'], ['#2b3a55', '#9fb3d1']];
    cans.forEach(([band, cup], i) => {
      const cx = hx + 3.2 + i * 6.2, cy = 6.8;
      k.F(cx - 0.1, 4.9, 0.2, 0.9, '#8f98a6');
      k.arc(cx, cy, 1.9, Math.PI * 1.05, Math.PI * 1.95, band, 0.42);
      for (const s of [-1, 1]) { k.rr(cx + s * 1.95 - 0.7, cy - 0.2, 1.4, 2.4, 0.6, band); k.rr(cx + s * 1.95 - 0.45, cy + 0.15, 0.9, 1.7, 0.4, cup); }
    });
    for (let i = 0; i < 4; i++) {   // earbud cases on hooks
      const ex = hx + 2 + i * 4.6;
      k.F(ex + 0.55, 9.9, 0.14, 0.6, '#8f98a6');
      k.rr(ex, 10.5, 1.4, 1.9, 0.35, i % 2 ? '#1c1e23' : '#f5f6f8'); k.F(ex + 0.6, 10.75, 0.25, 0.25, lit ? '#6fe08a' : '#666');
    }
    for (const tx of [hx + 2, hx + hw - 5.4]) {
      k.rr(tx, 13.8, 3.4, 9.6, 0.6, k.lg(tx, 0, tx + 3.4, 0, [[0, '#17191e'], [0.5, '#2c3038'], [1, '#141619']]));
      k.F(tx + 0.3, 14.3, 2.8, 8.7, '#1b1e24');
      for (const [cy, rad] of [[15.4, 0.6], [17.8, 1.15], [20.9, 1.15]]) { k.ell(tx + 1.7, cy, rad, rad, '#0b0c0f'); k.ell(tx + 1.7, cy, rad * 0.55, rad * 0.55, '#3a3f49'); k.ell(tx + 1.7, cy, rad * 0.18, rad * 0.18, '#6a717d'); }
    }
    { const tx = hx + 7.4; k.F(tx, 18.6, 4.8, 4.8, '#e9ecf0'); k.F(tx, 18.6, 4.8, 0.3, '#ffffff');   // plinth with a smart display
      k.rr(tx + 0.5, 15.2, 3.8, 2.7, 0.3, '#15171c'); k.F(tx + 0.8, 15.5, 3.2, 2.1, lit ? k.lg(tx, 15.5, tx + 4, 17.6, [[0, '#ffb35a'], [1, '#ff5f8a']]) : '#1d2230');
      k.P([[tx + 1.6, 17.9], [tx + 3.2, 17.9], [tx + 3.6, 18.6], [tx + 1.2, 18.6]], '#c9ced6'); }

    // ---- Front: light-oak display tables on white pedestals.
    const tables = [[3.5, 30], [40, 31]];
    for (const [tx, tw] of tables) {
      for (const lx of [tx + 2, tx + tw - 4.5]) { k.F(lx, 19.4, 2.5, 4.4, k.lg(lx, 0, lx + 2.5, 0, [[0, '#f4f5f7'], [1, '#c8cdd4']])); }
      k.F(tx + 4.5, 20.6, tw - 9, 0.35, '#d3d7dd');
      k.F(tx, 18.6, tw, 0.8, k.lg(0, 18.6, 0, 19.4, [[0, '#e3c9a2'], [1, '#b8966a']]));
      k.F(tx, 18.6, tw, 0.12, '#f1dfc2');
      if (lit) k.F(tx + 1, 19.4, tw - 2, 0.6, 'rgba(0,0,0,0.25)');
      k.F(tx + 1, 25.2, tw - 2, 0.4, 'rgba(255,255,255,0.05)');   // reflection in the floor
    }
    const laptop = (lx) => {   // thin aluminium laptop with a desktop and windows on screen
      k.P([[lx - 0.4, 18.6], [lx + 6.4, 18.6], [lx + 6, 18.25], [lx, 18.25]], '#c4c9d0');
      k.F(lx + 2.4, 18.45, 1.2, 0.12, '#9aa1ab');
      k.P([[lx + 0.1, 18.25], [lx + 5.9, 18.25], [lx + 6.2, 14.4], [lx - 0.2, 14.4]], '#b9bfc7');
      k.P([[lx + 0.3, 18.05], [lx + 5.7, 18.05], [lx + 5.95, 14.6], [lx + 0.05, 14.6]], '#0b0c10');
      if (lit) {
        k.P([[lx + 0.45, 17.9], [lx + 5.55, 17.9], [lx + 5.78, 14.75], [lx + 0.22, 14.75]], k.lg(lx, 14.75, lx + 6, 17.9, [[0, '#1f4fb8'], [0.6, '#5b3fc4'], [1, '#c2477d']]));
        k.F(lx + 0.9, 15.3, 2.6, 1.7, 'rgba(245,248,255,0.92)'); k.F(lx + 0.9, 15.3, 2.6, 0.3, '#d9dee6');
        for (let r = 0; r < 3; r++) k.F(lx + 1.1, 15.8 + r * 0.35, 2.2 - r * 0.5, 0.12, '#9aa6b8');
        k.F(lx + 3, 16.1, 2.2, 1.3, 'rgba(25,28,36,0.92)'); k.F(lx + 3.2, 16.4, 1.2, 0.1, '#6fe0ff'); k.F(lx + 3.2, 16.7, 1.6, 0.1, '#8b93a3');
        k.rr(lx + 1.6, 17.45, 2.8, 0.3, 0.15, 'rgba(255,255,255,0.35)');
      }
      k.P([[lx + 0.3, 14.6], [lx + 2.3, 14.6], [lx + 0.3, 16.2]], 'rgba(255,255,255,0.08)');
    };
    const phones = (x0, n) => { for (let i = 0; i < n; i++) {   // phones upright in clear stands
      const px = x0 + i * 1.9;
      k.rr(px, 16, 1.25, 2.4, 0.3, '#16181d'); k.F(px + 0.12, 16.15, 1.01, 2.1, lit ? k.lg(px, 16, px + 1.2, 18.3, [[0, ['#3a7bff', '#ff6a4d', '#36c98a', '#a05cff'][i % 4]], [1, '#101320']]) : '#151a24');
      if (lit) for (let a = 0; a < 3; a++) k.F(px + 0.22 + a * 0.3, 16.5, 0.2, 0.2, 'rgba(255,255,255,0.7)');
      k.P([[px + 0.2, 18.6], [px + 1.05, 18.6], [px + 0.85, 18.3], [px + 0.4, 18.3]], 'rgba(220,235,255,0.35)');
    } };
    // table 1: laptops and phones
    laptop(5.2); laptop(13.2); phones(21.6, 6);
    // table 2: tablets on stands, smartwatches, a VR headset and a mirrorless camera
    for (const tx of [41.5, 47.3]) {
      k.P([[tx + 1.6, 18.6], [tx + 2.8, 18.6], [tx + 2.4, 17.4], [tx + 2, 17.4]], '#aab1bb');
      k.rr(tx, 13.9, 4.4, 3.6, 0.35, '#15171c');
      k.F(tx + 0.25, 14.15, 3.9, 3.1, lit ? k.lg(tx, 14, tx + 4, 17.3, [[0, '#0f7a8a'], [0.5, '#1a9bd1'], [1, '#2a4fd9']]) : '#151a24');
      if (lit) { for (let r = 0; r < 2; r++) for (let cI = 0; cI < 4; cI++) k.rr(tx + 0.6 + cI * 0.85, 14.5 + r * 0.9, 0.55, 0.55, 0.15, `rgba(255,255,255,${0.55 + (cI + r) % 3 * 0.12})`); k.F(tx + 0.6, 16.5, 3.1, 0.35, 'rgba(255,255,255,0.25)'); }
    }
    for (let i = 0; i < 3; i++) {   // smartwatches on pucks
      const wx = 54 + i * 2.2;
      k.F(wx, 18.1, 1.5, 0.5, '#e9ecf0'); k.F(wx + 0.45, 16.5, 0.6, 1.6, ['#1c1e23', '#d36b5a', '#3a5a8a'][i]);
      k.rr(wx + 0.15, 16.75, 1.2, 1.25, 0.3, '#0b0c0f'); if (lit) { k.ell(wx + 0.75, 17.37, 0.38, 0.38, ['#36c98a', '#ff9f3f', '#4fb4ff'][i]); k.ell(wx + 0.75, 17.37, 0.22, 0.22, '#0b0c0f'); }
    }
    { const vx2 = 61.4; k.rr(vx2, 16.6, 4.4, 2, 0.8, '#f1f2f4'); k.rr(vx2 + 0.3, 16.9, 3.8, 1.1, 0.5, '#15171c');   // VR headset
      if (lit) k.F(vx2 + 0.6, 17.2, 3.2, 0.12, 'rgba(120,200,255,0.6)'); k.F(vx2 + 4.3, 17.4, 0.9, 0.5, '#c9ced6'); k.F(vx2 - 0.3, 18.3, 5, 0.3, '#d8dce2'); }
    { const cx = 67.3; k.rr(cx, 16.6, 2.6, 2, 0.3, '#1b1d22'); k.ell(cx + 1.5, 17.7, 0.85, 0.85, '#0b0c0f'); k.ell(cx + 1.5, 17.7, 0.5, 0.5, lit ? '#3c5aa0' : '#1a2030'); k.F(cx + 0.3, 16.35, 0.7, 0.3, '#1b1d22'); }
    // a slim interactive kiosk between the tables
    k.F(35.4, 13.8, 3, 9.6, k.lg(35.4, 0, 38.4, 0, [[0, '#e6e9ee'], [1, '#b8bec7']]));
    k.F(35.7, 14.3, 2.4, 4, '#0b0c10'); if (lit) { k.F(35.85, 14.45, 2.1, 3.7, k.lg(0, 14.4, 0, 18.2, [[0, '#2a6bff'], [1, '#12204a']])); k.text('?', 36.9, 16.2, 1.6, '#ffffff', '300'); }
    // recessed linear ceiling lights with soft downlight cones
    for (const lx of [12, 48, 84]) {
      k.F(lx - 5, 2, 10, 0.25, lit ? '#f4fbff' : '#545b66');
      if (lit) k.P([[lx - 5, 2.25], [lx + 5, 2.25], [lx + 8, 9], [lx - 8, 9]], 'rgba(220,240,255,0.05)');
    }
  },

  salon(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#f4e6ec', { floor: '#2b2b2b', wainscot: false });
    for (let x = 0; x < W; x += 2) k.F(x, 24.5, 2, 1.5, (x / 2) % 2 ? '#f2f2f2' : '#1e1e1e');   // checkerboard floor
    k.F(0, 2, W, 1.2, '#e2c9d3');
    k.rr(W - 16, 3, 14, 3.4, 0.4, '#2a2230'); k.text('SALON', W - 9, 4.8, 2.3, '#f0c3d6', '800');
    // Wash basin with a reclined chair on the left.
    k.rr(2, 13.5, 6, 2.2, 0.8, k.lg(2, 0, 8, 0, [[0, '#2f2f35'], [1, '#55555e']])); k.ell(5, 13.6, 2.4, 0.7, '#d9dde2');
    k.ln([[5, 13.4], [5, 11.8], [6.4, 11.8]], '#b9c0c8', 0.3);
    k.P([[2.6, 18], [10, 18], [11, 21], [3, 21]], '#1d1d22'); k.P([[2, 15.6], [3.4, 15.6], [3.8, 18], [2.6, 18]], '#1d1d22');
    k.F(4, 21, 0.6, 3.5, '#8a8f97'); k.F(8.4, 21, 0.6, 3.5, '#8a8f97');
    // Styling stations: round mirror, shelf of products, hydraulic chair.
    const n = Math.max(1, Math.floor((W - 30) / 16));
    for (let i = 0; i < n; i++) {
      const cx = 20 + i * 16;
      k.ell(cx, 10, 4.2, 4.6, k.lg(cx - 4, 0, cx + 4, 0, [[0, '#c9ced6'], [0.5, '#f4f6f8'], [1, '#aeb4bc']]));
      k.ell(cx, 10, 3.6, 4, k.lg(cx - 3, 6, cx + 3, 14, [[0, '#dce9f2'], [0.6, '#b9cfe0'], [1, '#e9f1f7']]));
      k.P([[cx - 1.6, 6.6], [cx - 0.4, 6.4], [cx - 2.6, 13], [cx - 3.2, 12]], 'rgba(255,255,255,0.45)');
      if (o.lit) k.glow(cx, 9, 6, 'rgba(255,240,220,0.18)');
      shelfBoard(k, cx - 4.5, 15.6, 9, '#2a2230');
      for (let b = 0; b < 4; b++) { const bx = cx - 3.6 + b * 2.2, col = rnd.pick(['#e85d9c', '#7a6fd0', '#2bb3a3', '#f5a623', '#f2f2f2']); k.rr(bx, 13.3 - (b % 2) * 0.6, 1.2, 2.3 + (b % 2) * 0.6, 0.3, col); k.F(bx + 0.35, 12.8 - (b % 2) * 0.6, 0.5, 0.5, '#333'); }
      k.P([[cx - 2.4, 17], [cx + 2.4, 17], [cx + 2.8, 20.2], [cx - 2.8, 20.2]], k.lg(cx - 3, 0, cx + 3, 0, [[0, '#1b1b20'], [0.5, '#3a3a44'], [1, '#18181c']]));
      k.rr(cx - 3.2, 19.6, 6.4, 1.6, 0.5, '#26262c'); k.F(cx - 0.4, 21.2, 0.8, 2.4, '#9aa1ab'); k.ell(cx, 24.1, 2.6, 0.45, '#b9c0c8');
      k.F(cx - 3.6, 18.4, 0.8, 2, '#2e2e35'); k.F(cx + 2.8, 18.4, 0.8, 2, '#2e2e35');
    }
    // Hood dryer and reception desk on the right.
    const rx = W - 10;
    k.ell(rx - 3, 14.5, 2.4, 2, k.lg(rx - 5, 0, rx - 1, 0, [[0, '#f1d4e0'], [1, '#c99aae']])); k.F(rx - 3.3, 16.5, 0.6, 8, '#9aa1ab');
    counterRich(k, rx, 9, '#2a2230', '#f0c3d6');
    k.rr(rx + 1.5, 12.6, 3, 2.4, 0.3, '#222'); k.F(rx + 1.8, 12.9, 2.4, 1.6, o.lit ? '#8fd3ff' : '#2a3a52');
    k.P([[rx + 6, 15.6], [rx + 7.6, 15.6], [rx + 7.3, 13.4], [rx + 6.3, 13.4]], '#e85d9c'); k.ell(rx + 6.8, 12.8, 1.3, 1, '#f5f5f5');
  },

  petshop(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#e6f0dc', { floor: '#9a7a58', wainscot: false });
    planks(k, 0, 16, W, 8.5, '#dfe9d2', 3);
    const paw = (x, y, c) => { k.ell(x, y, 0.9, 0.75, c); for (const [dx, dy] of [[-1, -1.1], [-0.35, -1.5], [0.35, -1.5], [1, -1.1]]) k.ell(x + dx, y + dy, 0.32, 0.38, c); };
    // Aquarium wall: two rows of tanks with fish, plants and bubbles.
    const aw = Math.min(26, W * 0.35);
    const signX = aw + 12 + Math.max(6, W - aw - 26) / 2;
    k.rr(signX - 8, 3, 16, 3.6, 0.5, '#2f7a4a'); k.text('PETS', signX + 1.5, 4.9, 2.4, '#ffffff', '800'); paw(signX - 5.5, 5.2, '#ffffff');
    for (const ty of [7.5, 15]) {
      k.rr(1.5, ty, aw, 6.4, 0.3, '#2a2f36');
      k.F(2.2, ty + 0.7, aw - 1.4, 5, k.lg(0, ty, 0, ty + 6, [[0, '#7fd1f0'], [1, '#2a7fb8']]));
      for (let x = 3; x < aw; x += 2.6) { k.ln([[x, ty + 5.7], [x + 0.4, ty + 4], [x - 0.2, ty + 2.8]], '#3f9a52', 0.3); }
      k.F(2.2, ty + 5.1, aw - 1.4, 0.6, '#d9c08a');
      for (let f = 0; f < aw / 4; f++) { const fx = 4 + rnd.next() * (aw - 6), fy = ty + 1.8 + rnd.next() * 2.6, col = rnd.pick(['#ff8c2e', '#ffd23f', '#e63946', '#4fd1ff', '#ffffff']); k.ell(fx, fy, 0.9, 0.5, col); k.P([[fx - 0.8, fy], [fx - 1.6, fy - 0.5], [fx - 1.6, fy + 0.5]], col); }
      for (let b = 0; b < 4; b++) k.ell(aw - 1 - b * 0.2, ty + 4.6 - b * 1.1, 0.25, 0.25, 'rgba(255,255,255,0.7)');
      if (o.lit) k.F(2.2, ty + 0.7, aw - 1.4, 0.5, 'rgba(255,255,255,0.5)');
    }
    // Hanging bird cage.
    const bx = aw + 7;
    k.ln([[bx, 2], [bx, 5]], '#8a8f97', 0.15);
    k.ell(bx, 6.2, 2.6, 1.4, '#c9a24a', 0, Math.PI, 0); for (let c = -2.4; c <= 2.4; c += 0.8) k.F(bx + c - 0.05, 6.2, 0.1, 4.6, '#c9a24a');
    k.F(bx - 2.7, 10.6, 5.4, 0.4, '#c9a24a'); k.F(bx - 1.8, 8.6, 3.6, 0.15, '#8a5a3a');
    k.ell(bx - 0.4, 7.8, 0.75, 0.6, '#5ec26a'); k.ell(bx + 0.1, 7.3, 0.45, 0.42, '#ffd23f'); k.P([[bx + 0.5, 7.3], [bx + 0.95, 7.4], [bx + 0.5, 7.55]], '#e08a2a');
    // Shelves of pet food bags and toys.
    const sx = aw + 12, sw = W - sx - 14;
    for (const sy of [13, 18.6]) {
      if (sw < 6) break;
      shelfBoard(k, sx, sy, sw, '#a87a4a');
      for (let x = sx + 0.6; x + 2.6 <= sx + sw; x += 3.2) {
        const col = rnd.pick(['#e85d3c', '#2f6fe4', '#f5a623', '#3f9a52', '#9c5ce0']);
        k.P([[x, sy], [x + 2.6, sy], [x + 2.4, sy - 4.2], [x + 0.2, sy - 4.2]], k.lg(x, 0, x + 2.6, 0, [[0, shade(col, 0.15)], [1, shade(col, -0.2)]]));
        k.F(x + 0.2, sy - 4.4, 2.2, 0.4, shade(col, -0.35)); paw(x + 1.3, sy - 1.6, 'rgba(255,255,255,0.85)');
      }
    }
    // Puppy pen on the floor with a sleepy dog.
    const px = aw + 1;
    k.F(px, 20.4, 9, 4.1, 'rgba(0,0,0,0.06)');
    k.ell(px + 4.6, 23.2, 2.6, 1.2, '#c98a4a'); k.ell(px + 2.4, 22.6, 1.2, 1, '#c98a4a'); k.ell(px + 1.7, 22, 0.5, 0.8, '#8a5a2e', -0.4);
    k.ell(px + 1.9, 22.7, 0.12, 0.12, '#222'); k.ell(px + 7, 23.4, 0.9, 0.3, '#c98a4a', 0.4);
    for (let x = px; x <= px + 9; x += 1.5) k.F(x, 19.8, 0.25, 4.7, '#b9c0c8'); k.F(px, 19.8, 9.2, 0.3, '#b9c0c8'); k.F(px, 22, 9.2, 0.2, '#b9c0c8');
    // Counter with a register and a jar of treats.
    counterRich(k, W - 12, 11, '#2f7a4a', '#e6d3a8');
    k.rr(W - 10.5, 13, 3.4, 2.6, 0.3, '#2b2b2b'); k.F(W - 10.2, 13.3, 2.8, 1.2, o.lit ? '#8fe3a8' : '#2a4a3a');
    k.rr(W - 5.2, 13.2, 2.6, 2.4, 0.6, 'rgba(220,235,245,0.75)'); for (let t = 0; t < 4; t++) k.ell(W - 4.6 + (t % 2) * 1.2, 14.2 + (t >> 1) * 0.8, 0.45, 0.25, '#b8743a');
  },

  quickmart(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#eef2ee', { floor: '#c9cfd4', wainscot: false, texture: false });
    // Red-and-green fascia with an "OPEN" light.
    k.F(0, 2.6, W, 2.4, '#2f9e5a'); k.F(0, 4.6, W, 0.5, '#d6243a');
    k.text('QUICK MART', W * 0.4, 3.8, 1.15, '#ffffff', '900');
    k.rr(W - 9, 5.8, 7, 2.4, 0.5, '#14060c'); k.text('OPEN', W - 5.5, 7, 1.1, o.lit ? '#ff4d4d' : '#6a2a2a', '900');
    if (o.lit) k.glow(W - 5.5, 7, 4, 'rgba(255,77,77,0.3)');
    // Glass-door drink coolers along the back wall.
    const cw = W * 0.42;
    k.F(1.5, 5.6, cw, 18.9, '#2b2f36');
    for (let d = 0; d < 2; d++) {
      const dx = 2 + d * (cw / 2);
      k.F(dx, 6.2, cw / 2 - 1, 17.6, o.lit ? 'rgba(200,235,255,0.55)' : 'rgba(150,170,190,0.4)');
      for (let sy = 9.5; sy < 23; sy += 3.4) {
        k.F(dx, sy, cw / 2 - 1, 0.3, '#8a929e');
        for (let x = dx + 0.4; x + 0.8 < dx + cw / 2 - 1; x += 1.1) k.rr(x, sy - 2.4, 0.8, 2.4, 0.3, rnd.pick(['#d6243a', '#2f6fe4', '#ffd23f', '#2fb57a', '#ff8c42', '#f5f5f5']));
      }
      k.F(dx + cw / 2 - 2, 13, 0.4, 3, '#c8ccd2');   // handle
    }
    if (o.lit) k.glow(1.5 + cw / 2, 10, cw * 0.6, 'rgba(200,240,255,0.18)');
    // Snack shelving: chip bags and candy.
    const sx = cw + 3;
    for (const sy of [12.4, 16.2]) {
      shelfBoard(k, sx, sy, W - sx - 10, '#9aa0a8');
      for (let x = sx + 0.4; x + 1.4 < W - 10; x += 1.7) k.rr(x, sy - 2.6, 1.4, 2.6, 0.3, rnd.pick(['#ffd23f', '#d6243a', '#2f6fe4', '#ff8c42', '#9b59b6', '#2fb57a']));
    }
    // A slushie machine and the till on the counter.
    counterRich(k, sx, W - sx - 1.5, '#2f9e5a', '#e8eaee', 17.6);
    k.rr(W - 8.5, 12.8, 3.2, 4.8, 0.4, '#d8dde4');
    k.rr(W - 8.1, 13.2, 1.1, 2.4, 0.3, o.lit ? '#38a0ff' : '#5a7a9a'); k.rr(W - 6.8, 13.2, 1.1, 2.4, 0.3, o.lit ? '#ff3e7a' : '#9a5a6a');
    k.rr(sx + 1, 15.6, 3.4, 2, 0.3, '#2b2f36'); k.F(sx + 1.4, 16, 1.6, 0.8, o.lit ? '#7dff9a' : '#2a4a32');   // register
  },

  florist(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#e3ecdc', { floor: '#8a7560', wainscot: false });
    planks(k, 0, 16, W, 8.5, '#d9e3d0', 3);
    // Macramé hanging planters with trailing vines.
    for (const hx of [8, 24, 40]) {
      if (hx > W - 4) continue;
      k.ln([[hx, 2], [hx - 1.3, 6.5]], '#c9b48a', 0.1); k.ln([[hx, 2], [hx + 1.3, 6.5]], '#c9b48a', 0.1); k.ln([[hx, 2], [hx, 6.5]], '#c9b48a', 0.1);
      k.P([[hx - 1.6, 6.5], [hx + 1.6, 6.5], [hx + 1.2, 8.6], [hx - 1.2, 8.6]], k.lg(hx - 1.6, 0, hx + 1.6, 0, [[0, '#a85a3a'], [0.4, '#d07a4f'], [1, '#8a4a2e']]));
      for (const [dx, dy, r0] of [[-1.2, 6.3, 1.2], [0.6, 5.9, 1.3], [1.7, 6.6, 0.9]]) k.ell(hx + dx, dy, r0, r0 * 0.8, '#4f9a52');
      for (const vx of [-1.4, 0.2, 1.4]) { k.ln([[hx + vx, 8.4], [hx + vx - 0.4, 10.8], [hx + vx + 0.2, 13]], '#3f8a42', 0.1); for (let t = 0; t < 3; t++) k.ell(hx + vx - 0.2 + (t % 2) * 0.4, 9.2 + t * 1.3, 0.45, 0.3, '#56aa5f', 0.5); }
    }
    // A shelf of small potted succulents.
    shelfBoard(k, 2, 13.6, W - 18, '#a87a4a');
    for (let sx = 3; sx + 2.4 <= W - 16; sx += 3.6) {
      k.P([[sx, 13.6], [sx + 2.4, 13.6], [sx + 2.1, 11.9], [sx + 0.3, 11.9]], k.lg(sx, 0, sx + 2.4, 0, [[0, '#f2ede3'], [1, '#c9c2b4']]));
      for (let l = 0; l < 5; l++) k.ell(sx + 1.2 + Math.cos(l * 1.26 + 1.6) * 0.5, 11.6 + Math.sin(l * 1.26 + 1.6) * 0.3 - 0.3, 0.45, 0.28, rnd.pick(['#6fa87a', '#8fbf9a', '#5a8f6a']), l * 1.26);
    }
    // Galvanised buckets of cut flowers.
    const kinds = ['rose', 'tulip', 'sunflower', 'daisy', 'lavender'];
    for (let bx = 2.5, i = 0; bx + 5 <= W - 15; bx += 6, i++) {
      flowerBunch(k, bx + 2.5, 14.2, kinds[(i + (o.look || 0)) % kinds.length], rnd);
      k.P([[bx, 19], [bx + 5, 19], [bx + 4.5, 24.5], [bx + 0.5, 24.5]], k.lg(bx, 0, bx + 5, 0, [[0, '#8a939e'], [0.35, '#d4dae0'], [0.7, '#a7b0ba'], [1, '#79828c']]));
      k.F(bx - 0.2, 19, 5.4, 0.45, '#c4cbd3'); k.F(bx + 0.3, 21.6, 4.4, 0.2, 'rgba(0,0,0,0.15)');
    }
    // Wrapping counter with kraft paper and a ready bouquet.
    counterRich(k, W - 14, 12.5, '#8a6a4a', '#d9c7a0');
    k.ell(W - 11.5, 14.7, 1.2, 0.9, '#c9a87a'); k.F(W - 12.7, 14, 2.4, 1.6, '#c9a87a');
    k.P([[W - 7.2, 15.6], [W - 4.2, 15.6], [W - 3.2, 11.6], [W - 8.2, 11.6]], '#d8b98a');
    flowerBunch(k, W - 5.7, 10.2, 'rose', rnd);
  },

  toystore(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#fff1d6', { floor: '#7fc8e8', wainscot: false });
    for (let x = 0; x < W; x += 4) k.F(x, 3, 2, 21.5, 'rgba(255,190,200,0.18)');
    // Bunting.
    k.ln([[0, 3.2], [W / 2, 4.4], [W, 3.2]], '#888', 0.08);
    for (let x = 1, i = 0; x < W - 1; x += 3, i++) { const y = 3.2 + 1.2 * (1 - Math.abs(x - W / 2) / (W / 2)); k.P([[x, y], [x + 2.2, y], [x + 1.1, y + 1.8]], ['#e63946', '#ffd166', '#06d6a0', '#118ab2', '#9c5ce0'][i % 5]); }
    // Shelves of toys: boxed toys, teddies, cars, rockets, ducks and blocks.
    const toys = [
      (x, y) => { const col = rnd.pick(['#e63946', '#118ab2', '#9c5ce0', '#06d6a0']); k.rr(x, y - 4, 3.4, 4, 0.2, k.lg(x, 0, x + 3.4, 0, [[0, shade(col, 0.15)], [1, shade(col, -0.25)]])); k.rr(x + 0.5, y - 3.4, 2.4, 2.6, 0.2, 'rgba(220,240,255,0.7)'); k.ell(x + 1.7, y - 2.6, 0.5, 0.5, '#f1c9a5'); k.F(x + 1.3, y - 2.1, 0.8, 1.2, rnd.pick(['#ffd166', '#2f6fe4'])); },
      (x, y) => { const col = rnd.pick(['#a0522d', '#c9a27a', '#e8d8c0']); k.ell(x + 1.7, y - 1.2, 1.5, 1.2, col); k.ell(x + 1.7, y - 3, 1.1, 1, col); k.ell(x + 0.8, y - 3.8, 0.45, 0.45, col); k.ell(x + 2.6, y - 3.8, 0.45, 0.45, col); k.ell(x + 1.7, y - 2.7, 0.5, 0.35, shade(col, 0.3)); k.ell(x + 1.35, y - 3.2, 0.12, 0.12, '#111'); k.ell(x + 2.05, y - 3.2, 0.12, 0.12, '#111'); },
      (x, y) => { const col = rnd.pick(['#e63946', '#2f6fe4', '#ffd166']); k.rr(x, y - 1.6, 3.4, 1.1, 0.4, col); k.rr(x + 0.7, y - 2.4, 1.8, 0.9, 0.3, shade(col, 0.2)); k.F(x + 1, y - 2.2, 1.2, 0.5, '#bfe6ff'); k.ell(x + 0.8, y - 0.45, 0.45, 0.45, '#222'); k.ell(x + 2.6, y - 0.45, 0.45, 0.45, '#222'); },
      (x, y) => { k.P([[x + 1.7, y - 4.4], [x + 2.6, y - 2.8], [x + 2.6, y - 0.8], [x + 0.8, y - 0.8], [x + 0.8, y - 2.8]], '#eef1f5'); k.P([[x + 1.7, y - 4.4], [x + 2.4, y - 3.2], [x + 1, y - 3.2]], '#e63946'); k.ell(x + 1.7, y - 2.4, 0.4, 0.4, '#4fd1ff'); k.P([[x + 0.8, y - 1.8], [x + 0.2, y], [x + 0.8, y - 0.8]], '#e63946'); k.P([[x + 2.6, y - 1.8], [x + 3.2, y], [x + 2.6, y - 0.8]], '#e63946'); },
      (x, y) => { k.ell(x + 1.6, y - 0.9, 1.4, 0.9, '#ffd23f'); k.ell(x + 2.3, y - 2.2, 0.8, 0.75, '#ffd23f'); k.P([[x + 3, y - 2.3], [x + 3.7, y - 2.1], [x + 3, y - 1.9]], '#f28c28'); k.ell(x + 2.45, y - 2.45, 0.12, 0.12, '#111'); },
      (x, y) => { for (const [bx, by, col, ch] of [[0, -1.6, '#e63946', 'A'], [1.7, -1.6, '#118ab2', 'B'], [0.85, -3.2, '#06d6a0', 'C']]) { k.rr(x + bx, y + by, 1.6, 1.6, 0.15, col); k.text(ch, x + bx + 0.8, y + by + 0.85, 1.1, '#ffffff', '800'); } },
    ];
    for (const sy of [10.6, 16.4]) {
      shelfBoard(k, 2, sy, W - 28, '#e8a24a');
      for (let x = 3, i = 0; x + 3.4 <= W - 27; x += 4.2, i++) toys[(i + (sy > 12 ? 3 : 0) + (o.look || 0)) % toys.length](x, sy);
    }
    // Balloons.
    for (const [bx, by, col] of [[W - 20, 6, '#e63946'], [W - 16.5, 5, '#ffd166'], [W - 13, 6.5, '#118ab2']]) {
      k.ln([[bx, by + 1.8], [bx + 0.3, by + 5], [W - 16.5, 13]], '#666', 0.06);
      k.ell(bx, by, 1.5, 1.8, k.lg(bx - 1.5, by - 1.8, bx + 1.5, by + 1.8, [[0, shade(col, 0.4)], [0.5, col], [1, shade(col, -0.3)]]));
    }
    // Rocking horse and a giant teddy bear.
    const hx = W - 22;
    k.arc(hx + 4, 13.5, 10.6, 1.22, 1.92, '#8a4a2e', 0.6);                                   // curved rocker
    for (const lx of [hx + 1.6, hx + 2.6, hx + 5.4, hx + 6.4]) k.ln([[lx, 19.4], [lx + (lx < hx + 4 ? -0.4 : 0.4), 23.6]], '#f2efe8', 0.45);
    k.ell(hx + 4, 18.8, 3.4, 1.5, k.lg(0, 17.3, 0, 20.3, [[0, '#ffffff'], [1, '#d9d4c8']]));       // body
    k.P([[hx + 6.2, 18.4], [hx + 7.2, 15.4], [hx + 8.2, 15.2], [hx + 7.6, 18.6]], '#f2efe8');         // neck
    k.ell(hx + 8.4, 15.4, 1.3, 0.75, '#f2efe8', 0.35); k.ell(hx + 8.9, 15.1, 0.12, 0.12, '#222');      // head and eye
    k.P([[hx + 6.6, 17.6], [hx + 7.2, 15], [hx + 7.8, 14.6], [hx + 7.2, 17.8]], '#c8385a');            // mane
    k.P([[hx + 0.8, 18.2], [hx - 0.6, 19.6], [hx + 0.2, 20.2], [hx + 1, 18.9]], '#c8385a');            // tail
    k.ell(hx + 3.8, 17.6, 1.4, 0.5, '#c8385a'); k.F(hx + 3.6, 18, 0.4, 1.4, '#e8c22a');                 // saddle and stirrup
    const tx = W - 7.5;
    k.ell(tx, 21.5, 3.4, 3, '#b07a4a'); k.ell(tx, 16.6, 2.6, 2.4, '#b07a4a'); k.ell(tx - 2, 14.6, 0.9, 0.9, '#b07a4a'); k.ell(tx + 2, 14.6, 0.9, 0.9, '#b07a4a');
    k.ell(tx, 17.4, 1.1, 0.8, '#e0b88a'); k.ell(tx, 21.8, 2, 1.8, '#e0b88a'); k.ell(tx - 0.9, 16.2, 0.25, 0.25, '#111'); k.ell(tx + 0.9, 16.2, 0.25, 0.25, '#111'); k.ell(tx, 17.1, 0.35, 0.25, '#111');
    k.P([[tx - 1.2, 18.8], [tx + 1.2, 18.8], [tx, 19.8]], '#e63946');
    // A toy train on a loop of track along the floor.
    k.F(3, 23.9, W - 30, 0.25, '#6b4a2b'); for (let x = 3; x < W - 27; x += 1.2) k.F(x, 23.7, 0.6, 0.7, '#8a6a4a');
    k.rr(6, 21.6, 3.4, 2.2, 0.3, '#e63946'); k.F(8.2, 20.4, 1, 1.4, '#222'); k.rr(6.4, 20.8, 1.6, 1, 0.2, '#ffd166');
    k.rr(10, 22, 3, 1.8, 0.3, '#118ab2'); k.rr(13.4, 22, 3, 1.8, 0.3, '#06d6a0');
    for (const wx of [6.8, 8.8, 10.8, 12.4, 14.2, 15.8]) k.ell(wx, 23.9, 0.4, 0.4, '#222');
  },

  // ---- Café & quick eats ----
  cafe(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#f1e2c8', { floor: '#3d2b22', wainscot: false });
    for (let x = 0; x < W; x += 2) k.F(x, 24.5, 1, 1.5, (x / 2) % 2 ? '#2a1d17' : '#efe5d4');
    planks(k, 0, 17.5, 38, 7, '#6b4630', 2.4);
    // Chalk menu, framed prints and pendant lamps over the seating.
    k.F(3, 7, 18, 8, '#5a3a24'); k.F(3.5, 7.5, 17, 7, '#262a28');
    k.text('MENU', 12, 8.6, 1.4, '#f2efe8', '800');
    for (let i = 0; i < 4; i++) { k.ln([[4.5, 10 + i * 1.1], [4.5 + 8 + ((i * 3) % 4), 10 + i * 1.1]], 'rgba(240,240,235,0.75)', 0.14); k.ln([[17, 10 + i * 1.1], [19, 10 + i * 1.1]], 'rgba(255,214,140,0.85)', 0.14); }
    painting(k, 24, 7.5, 5, 4, rnd); painting(k, 31, 8.5, 4, 3, rnd);
    for (const px of [8, 20, 32]) pendant2(k, px, 0.8, '#2f4a3a', o.lit);
    // Coffee bar: tiled backsplash, open shelves of mugs and beans, espresso machine and grinder.
    tiles(k, 38, 3, W - 38, 12.6, '#f4f1ea', '#cfc6b8', 2, 1);
    shelfBoard(k, 40, 7.2, W - 42, '#6b4630');
    for (let x = 41; x < W - 3; x += 2.2) { if ((x | 0) % 3) mug(k, x, 7.2, rnd.pick(['#f5f5f5', '#2f4a3a', '#c8774a', '#e9e2d3'])); else { k.rr(x, 4.6, 1.6, 2.6, 0.2, rnd.pick(['#8a5a3a', '#3a2418', '#c9a27a'])); k.F(x + 0.2, 5.6, 1.2, 0.6, '#efe6d2'); } }
    counterRich(k, 38, W - 40, '#6d3d26', '#d9cfc0');
    // Grinder.
    k.P([[38.6, 11.2], [41, 11.2], [40.3, 13.2], [39.3, 13.2]], 'rgba(120,80,50,0.85)'); k.rr(39, 13.2, 1.7, 2.4, 0.2, '#2b2b2b');
    // Espresso machine.
    k.rr(42, 11, 9.5, 4.6, 0.4, k.lg(42, 0, 51.5, 0, [[0, '#8f969e'], [0.3, '#e9edf1'], [0.6, '#b8bfc7'], [1, '#7c838b']]));
    k.F(42, 11, 9.5, 0.4, '#5d646d'); k.ell(46.75, 12.2, 0.6, 0.6, '#f5f5f5'); k.arc(46.75, 12.2, 0.6, 0, 6.3, '#444', 0.08);
    for (const gx of [44, 49.5]) { k.F(gx - 0.6, 13.6, 1.2, 0.6, '#3a3a3a'); k.F(gx - 1.4, 14.2, 2.8, 0.3, '#222'); mug(k, gx - 0.5, 15.6, '#f5f5f5', 0.9); }
    for (let x = 42.6; x < 51; x += 1.6) mug(k, x, 11, '#f5f5f5', 0.7);
    // Tip jar and cake dome on the counter's far end.
    k.rr(W - 5.5, 13.4, 1.8, 2.2, 0.3, 'rgba(210,235,250,0.55)');
    plant(p, 34.5, 24.5);
  },

  bakery(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#fbeedd', { floor: '#c9a27a', wainscot: false });
    // Striped awning with a scalloped edge.
    for (let x = 0, i = 0; x < W; x += 3, i++) { k.F(x, 2.4, 3, 2, i % 2 ? '#ffffff' : '#d94b4b'); k.ell(x + 1.5, 4.4, 1.5, 0.8, i % 2 ? '#ffffff' : '#d94b4b', 0, 0, Math.PI); }
    // Bread racks: boules, baguettes in baskets, croissants and braided loaves.
    const rackW = W - 26;
    k.F(2, 5.5, rackW, 9.6, '#8a5a3c'); k.F(2.5, 6, rackW - 1, 8.6, '#5a3a24');
    for (const sy of [10.2, 14.6]) shelfBoard(k, 2.5, sy, rackW - 1, '#a87a4a');
    const crust = ['#c9853f', '#b06a2a', '#d9a066', '#a8642a'];
    for (let x = 3.5; x + 2.6 < rackW + 1; x += 3.2) {
      const col = rnd.pick(crust);
      k.ell(x + 1.3, 9.2, 1.4, 1, k.lg(x, 8.2, x, 10.2, [[0, shade(col, 0.25)], [1, shade(col, -0.2)]])); k.arc(x + 1.3, 9.6, 0.9, 3.6, 5.8, shade(col, 0.4), 0.12);
    }
    for (let x = 3.5, i = 0; x + 2.6 < rackW + 1; x += 3.2, i++) {
      if (i % 2) { k.P([[x, 14.6], [x + 0.6, 13.5], [x + 1.4, 13.2], [x + 2.2, 13.5], [x + 2.8, 14.6], [x + 2.1, 14.1], [x + 1.4, 13.9], [x + 0.7, 14.1]], '#d99a4f'); }
      else { k.rr(x, 13.2, 2.8, 1.4, 0.6, '#c9853f'); for (let b = 0; b < 3; b++) k.ell(x + 0.6 + b * 0.8, 13.7, 0.45, 0.4, '#d9a066'); }
    }
    // Baguettes standing in a wicker basket.
    const bkx = rackW + 3.5;
    for (let b = 0; b < 4; b++) k.rr(bkx + b * 0.9, 6 + (b % 2), 0.8, 8, 0.4, k.lg(bkx, 0, bkx + 4, 0, [[0, '#c9853f'], [1, '#e2ac62']]));
    k.P([[bkx - 0.4, 11.5], [bkx + 4.2, 11.5], [bkx + 3.8, 15.1], [bkx, 15.1]], '#a87a4a'); for (let y = 12; y < 15; y += 0.8) k.ln([[bkx - 0.2, y], [bkx + 4, y]], '#8a5a3a', 0.1);
    // Brick bread oven with glowing mouth.
    const ox = W - 19;
    tiles(k, ox, 5.5, 16, 10, '#b05a34', '#7a3b22', 2, 1);
    k.ell(ox + 8, 11.5, 4, 3, '#1a1010', 0, Math.PI, 0); k.F(ox + 4, 11.5, 8, 2.6, '#1a1010');
    if (o.lit) { k.F(ox + 4.5, 12.4, 7, 1.7, k.lg(0, 12.4, 0, 14.1, [[0, '#ff9a3c'], [1, '#ffd23f']])); k.glow(ox + 8, 12.6, 6, 'rgba(255,150,60,0.35)'); }
    k.F(ox + 3.4, 14.1, 9.2, 0.6, '#6b3a22');
    // Glass display case of pastries.
    const cw = W - 22;
    k.F(3, 19.6, cw, 4.9, k.lg(0, 19.6, 0, 24.5, [[0, '#efe5d4'], [1, '#c9b89a']]));
    k.F(3, 15.6, cw, 4, 'rgba(210,235,250,0.35)'); k.F(3, 15.4, cw, 0.3, '#e8eef2'); k.P([[4, 15.7], [8, 15.7], [5, 19.4], [4, 19.4]], 'rgba(255,255,255,0.35)');
    for (let x = 5, i = 0; x + 2 < cw + 2; x += 3.4, i++) {
      if (i % 3 === 0) { k.P([[x, 19.5], [x + 2.4, 19.5], [x + 2.1, 18.2], [x + 0.3, 18.2]], '#f2f2f2'); k.ell(x + 1.2, 17.8, 1.2, 0.8, rnd.pick(['#f6c1d0', '#fff3e4', '#c8e6f5'])); k.ell(x + 1.2, 17, 0.25, 0.25, '#e63946'); }
      else if (i % 3 === 1) { k.ell(x + 1.2, 18.8, 1.2, 0.7, '#d99a4f'); k.ell(x + 1.2, 18.6, 0.4, 0.25, '#7a4a22'); k.ell(x + 1.2, 18.6, 1.1, 0.5, rnd.pick(['rgba(255,190,210,0.8)', 'rgba(110,70,40,0.8)']), 0, Math.PI, 0); }
      else { k.ell(x + 1.2, 19, 1.3, 0.6, '#e2b46a'); k.ell(x + 0.6, 18.8, 0.3, 0.25, '#c8243c'); k.ell(x + 1.5, 18.7, 0.3, 0.25, '#4a2a6b'); }
    }
    counterRich(k, W - 18, 16, '#8a5a3c', '#efe5d4');
    k.P([[W - 9, 15.6], [W - 6.5, 15.6], [W - 6.8, 12.8], [W - 8.7, 12.8]], '#d8b98a'); k.ln([[W - 8.7, 13.3], [W - 6.8, 13.3]], '#a87a4a', 0.1);
  },

  sandwich(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#f4f1e6', { floor: '#2f5d46', wainscot: false, texture: false });
    tiles(k, 0, 3, W, 12.6, '#ffffff', '#d6ddd8', 1.6, 0.9, true);   // white subway tile
    // Green-and-cream striped awning.
    for (let x = 0, i = 0; x < W; x += 3, i++) { const c = i % 2 ? '#f4f1e6' : '#2e8b57'; k.F(x, 2.4, 3, 2, c); k.ell(x + 1.5, 4.4, 1.5, 0.8, c, 0, 0, Math.PI); }
    // Chalkboard menu.
    const mw = Math.min(26, W - 24);
    k.rr(2.5, 5.2, mw, 6.2, 0.5, '#6b4a2b'); k.rr(3, 5.7, mw - 1, 5.2, 0.4, '#25302b');
    k.text('SUBS & WRAPS', 2.5 + mw / 2, 6.7, 1.05, '#f4f1e6', '800');
    for (let i = 0; i < 3; i++) { const ly = 8 + i * 1; k.ln([[4, ly], [4 + mw * 0.45 + (i % 2) * 2, ly]], 'rgba(244,241,230,0.7)', 0.14); k.ln([[mw - 2.5, ly], [mw + 0.8, ly]], '#ffd23f', 0.14); }
    // Bread shelf: rolls and baguettes behind the counter.
    const bx = mw + 5, bw = W - bx - 3;
    shelfBoard(k, bx, 9.6, bw, '#a87a4a'); shelfBoard(k, bx, 13.4, bw, '#a87a4a');
    for (let x = bx + 0.6; x + 2.2 <= bx + bw; x += 2.7) k.ell(x + 1.1, 8.8, 1.2, 0.8, k.lg(x, 8, x, 9.6, [[0, '#e2ac62'], [1, '#b06a2a']]));
    for (let x = bx + 0.4; x + 4.6 <= bx + bw; x += 5) { k.rr(x, 11.9, 4.6, 1.3, 0.6, k.lg(0, 11.9, 0, 13.2, [[0, '#e2ac62'], [1, '#c9853f']])); for (let s = 0; s < 3; s++) k.ln([[x + 0.9 + s * 1.3, 12.2], [x + 1.4 + s * 1.3, 12.9]], '#a8642a', 0.12); }
    // Hanging salamis.
    for (let i = 0; i < 3; i++) { const hx = bx + 2 + i * 3; k.ln([[hx, 2.9], [hx, 4.4]], '#7a5a3a', 0.12); k.rr(hx - 0.55, 4.3, 1.1, 3.4, 0.55, rnd.pick(['#9c2f2f', '#7a2424', '#b5483a'])); k.ell(hx - 0.1, 5.2, 0.15, 0.15, '#f2d0c0'); }
    // Counter, with a glass deli case of fillings set into its front.
    const cw = W - 5;
    counterRich(k, 2.5, cw, '#2e6b4a', '#e8e2d2', 15.6);
    k.F(2.5, 19.6, cw * 0.62, 4.9, k.lg(0, 19.6, 0, 24.5, [[0, '#e9efe9'], [1, '#b9c5bc']]));
    k.F(2.5, 15.6, cw * 0.62, 4, 'rgba(210,235,250,0.35)'); k.F(2.5, 15.4, cw * 0.62, 0.3, '#e8eef2'); k.P([[3.5, 15.7], [7.5, 15.7], [4.5, 19.4], [3.5, 19.4]], 'rgba(255,255,255,0.35)');
    const fill = [['#f2a7a0', '#e58f88'], ['#ffd54a', '#e8b92e'], ['#7cc35a', '#5aa53e'], ['#e63946', '#c22a37'], ['#f6efe0', '#ddd2bb'], ['#c98a5a', '#a86a3e']];
    for (let x = 3.6, i = 0; x + 4 <= 2.5 + cw * 0.62; x += 4.6, i++) {
      const [a, b] = fill[i % fill.length];
      k.F(x, 18.4, 4, 1.1, '#cfd6d2'); k.F(x + 0.3, 17.8, 3.4, 1, k.lg(0, 17.8, 0, 18.8, [[0, a], [1, b]]));
      if (i % 6 === 3) for (let t = 0; t < 3; t++) k.ell(x + 0.9 + t * 1.1, 17.9, 0.55, 0.4, '#e63946');
    }
    // A giant sub on display on the counter, and a panini press.
    const sx = 6;
    k.rr(sx, 13.9, 12, 1.4, 0.7, '#d99a4f');
    k.F(sx + 0.4, 13.4, 11.2, 0.6, '#7cc35a'); for (let t = 0; t < 4; t++) k.ell(sx + 1.6 + t * 2.8, 13.4, 1, 0.35, '#e63946');
    k.F(sx + 0.6, 12.9, 10.8, 0.5, '#ffd54a');
    k.rr(sx, 11.7, 12, 1.4, 0.7, k.lg(0, 11.7, 0, 13.1, [[0, '#e9b46a'], [1, '#c9853f']])); for (let s = 0; s < 4; s++) k.ln([[sx + 2 + s * 2.6, 12], [sx + 2.6 + s * 2.6, 12.7]], '#a8642a', 0.12);
    const px = W - 12;
    k.rr(px, 13.2, 7, 2.4, 0.4, '#3a3f48'); k.rr(px - 0.2, 12.3, 7.4, 1.2, 0.4, '#5a606c'); k.ln([[px + 7, 12.9], [px + 8.6, 11.8]], '#2b2f3a', 0.3);
    if (o.lit) { k.F(px + 0.6, 13.5, 5.8, 0.25, '#ff9a3c'); k.glow(px + 3.5, 13.6, 3, 'rgba(255,150,60,0.3)'); }
  },

  tavern(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#3a2418', { floor: '#2a1a10', wainscot: false, texture: false });
    planks(k, 0, 3, W, 21.5, '#5a3a24', 2.2);
    k.F(0, 15, W, 0.6, '#2a1a10');   // dado rail
    // Back bar: mirror, shelves of bottles and a sign.
    const bx = W * 0.38, bw = W * 0.58;
    k.F(bx, 3.6, bw, 11, '#24160e'); k.F(bx + 0.6, 4.2, bw - 1.2, 9.8, k.lg(bx, 0, bx + bw, 0, [[0, '#4a5a66'], [0.5, '#7a8a96'], [1, '#4a5a66']]));
    k.P([[bx + 2, 4.2], [bx + 5, 4.2], [bx + 3, 14], [bx + 1, 14]], 'rgba(255,255,255,0.12)');
    k.rr(bx + bw / 2 - 9, 4.6, 18, 2.6, 0.4, '#1a120c'); k.text('THE TAVERN', bx + bw / 2, 5.95, 1.25, o.lit ? '#ffcf6b' : '#a8803a', '800');
    for (const sy of [10.2, 14]) {
      shelfBoard(k, bx + 0.6, sy, bw - 1.2, '#8a5a3a');
      for (let x = bx + 1.2; x + 1 < bx + bw - 1; x += 1.5) bottle(k, x, sy, rnd.int(25, 34) / 10, rnd.pick(['#2f5d3a', '#6b3a1f', '#c9a227', '#7a1f2a', '#dfe6ea', '#3a5a8a']));
    }
    // Dartboard and a chalk scoreboard on the left wall.
    const dx = 7, dy = 8;
    k.ell(dx, dy, 3.4, 3.4, '#1a1a1a');
    for (let i = 0; i < 20; i++) k.P([[dx, dy], [dx + Math.cos(i * 0.314) * 3, dy + Math.sin(i * 0.314) * 3], [dx + Math.cos((i + 1) * 0.314) * 3, dy + Math.sin((i + 1) * 0.314) * 3]], i % 2 ? '#efe2c0' : '#1f1f1f');
    k.arc(dx, dy, 2, 0, 7, '#c8243c', 0.35); k.arc(dx, dy, 2.95, 0, 7, '#2f8a4a', 0.3); k.ell(dx, dy, 0.5, 0.5, '#c8243c');
    k.rr(dx + 5, 4.6, 8, 6.4, 0.3, '#6b4a2b'); k.F(dx + 5.5, 5.1, 7, 5.4, '#24302b');
    for (let i = 0; i < 4; i++) k.ln([[dx + 6.3, 6.2 + i * 1.2], [dx + 9 + (i % 2) * 2, 6.2 + i * 1.2]], 'rgba(244,241,230,0.7)', 0.14);
    // A small round table with stools.
    k.ell(10, 18.6, 4.4, 0.8, '#6b3a1f'); k.F(9.6, 19.2, 0.8, 5, '#4a2a16'); k.ell(10, 24.3, 2.4, 0.3, '#3a2010');
    for (const [mx, c] of [[8, '#e8b13a'], [11.5, '#3a1a0a']]) { k.rr(mx, 16.6, 1.3, 2, 0.2, 'rgba(220,235,245,0.55)'); k.F(mx + 0.1, 17.1, 1.1, 1.4, c); k.F(mx + 0.1, 16.8, 1.1, 0.4, '#fff8e8'); }
    stool(k, 4.5, '#7a2a1f'); stool(k, 15.5, '#7a2a1f');
    // The bar: brass foot rail, beer taps and pints.
    const cx = W * 0.4, cw = W * 0.56;
    counterRich(k, cx, cw, '#6b3a1f', '#9a6a3a', 15.6);
    k.F(cx, 22.6, cw, 0.4, '#c9a227');
    for (let i = 0; i < 4; i++) { const tx = cx + 3 + i * 2.2; k.F(tx, 12.4, 0.5, 3.2, '#d9b45a'); k.rr(tx - 0.35, 11.4, 1.2, 1.4, 0.3, rnd.pick(['#7a1f2a', '#1d3557', '#2f5d3a', '#c9a227'])); }
    for (let x = cx + 14; x + 1.4 < cx + cw - 1; x += 4.2) { k.rr(x, 13.4, 1.4, 2.2, 0.2, 'rgba(220,235,245,0.55)'); k.F(x + 0.1, 13.9, 1.2, 1.6, rnd.pick(['#e8b13a', '#3a1a0a', '#c96a1f'])); k.F(x + 0.1, 13.6, 1.2, 0.4, '#fff8e8'); }
    for (let x = cx + 3; x < cx + cw; x += 6) stool(k, x, '#7a2a1f');
    pendant2(k, 10, 4.5, '#2f3a2a', o.lit); pendant2(k, W * 0.6, 2.5, '#2f3a2a', o.lit); pendant2(k, W * 0.85, 2.5, '#2f3a2a', o.lit);
  },

  countrybar(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#5a3a22', { floor: '#3a2614', wainscot: false, texture: false });
    planks(k, 0, 3, W, 21.5, '#7a5230', 2.6);
    // String lights across the ceiling.
    for (let x = 1; x < W; x += 3.2) { const sag = 3.4 + Math.sin((x / W) * Math.PI * 3) * 0.8; k.ell(x, sag, 0.45, 0.55, o.lit ? rnd.pick(['#ffe08a', '#ff9a6b', '#8ad1ff', '#ffd23f']) : '#8a7a5a'); if (o.lit) k.glow(x, sag, 1.6, 'rgba(255,220,140,0.25)'); }
    // Neon "RODEO" sign with a horseshoe.
    const nx = W * 0.2;
    k.rr(nx - 10, 5.4, 20, 5.2, 0.6, '#1e140c');
    k.text('RODEO', nx, 8, 2.4, o.lit ? '#ff5ea8' : '#8a3a5a', '900');
    if (o.lit) k.glow(nx, 8, 9, 'rgba(255,94,168,0.22)');
    k.arc(nx + 12.5, 8, 1.6, Math.PI * 0.15, Math.PI * 1.85, o.lit ? '#ffe066' : '#8a7a3a', 0.45);
    // Bar along the left: bottles on a shelf, taps, stools.
    const bw = W * 0.4;
    shelfBoard(k, 2, 13.2, bw - 4, '#a87a4a');
    for (let x = 2.6; x + 1 < bw - 2; x += 1.6) bottle(k, x, 13.2, rnd.int(26, 34) / 10, rnd.pick(['#6b3a1f', '#c9a227', '#2f5d3a', '#7a1f2a', '#dfe6ea']));
    counterRich(k, 1.5, bw, '#6b3a1f', '#b07a40', 15.6);
    for (let i = 0; i < 3; i++) { const tx = 4 + i * 2.4; k.F(tx, 12.6, 0.5, 3, '#d9b45a'); k.rr(tx - 0.35, 11.6, 1.2, 1.3, 0.3, rnd.pick(['#7a1f2a', '#c9a227', '#2f5d3a'])); }
    for (let x = 12; x + 1.4 < bw - 1; x += 4.6) { k.rr(x, 13.6, 1.4, 2, 0.2, 'rgba(220,235,245,0.55)'); k.F(x + 0.1, 14.1, 1.2, 1.4, '#e8b13a'); }
    for (let x = 4; x < bw; x += 5.5) stool(k, x, '#8a2a1f', '#2b1a10');
    // Hay bales between the bar and the ring.
    const hx = bw + 2;
    for (const [x, y] of [[hx, 20.6], [hx + 4.6, 20.6], [hx + 2.3, 16.8]]) { k.rr(x, y, 4.4, 3.8, 0.6, k.lg(0, y, 0, y + 3.8, [[0, '#e8c86a'], [1, '#b8923a']])); k.ln([[x + 1.3, y], [x + 1.3, y + 3.8]], '#8a6a2a', 0.18); k.ln([[x + 3.1, y], [x + 3.1, y + 3.8]], '#8a6a2a', 0.18); }
    // The bull-riding ring: a padded mat and a low rail fence (the bull itself is animated by the renderer).
    const rx = W * 0.56, rw = W - rx - 2, rcx = rx + rw / 2;
    k.ell(rcx, 23.6, rw / 2, 1.6, k.lg(rx, 0, rx + rw, 0, [[0, '#a8231e'], [0.5, '#d83a2e'], [1, '#a8231e']]));
    k.ell(rcx, 23.4, rw / 2 - 2.5, 1, '#c22f26');
    for (const fx of [rx, rx + rw - 0.6]) { k.F(fx, 18.4, 0.6, 6, '#6b4220'); }
    k.F(rx, 19, rw, 0.5, '#8a5a2a'); k.F(rx, 21.2, rw, 0.5, '#8a5a2a');
    k.rr(rx + 1, 9.6, 12, 3.2, 0.4, '#1e140c'); k.text('RIDE THE BULL', rx + 7, 11.2, 1.15, o.lit ? '#ffe066' : '#9a8a4a', '800');
  },

  hotelbar(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#2a1a16', { floor: '#1e1410', wainscot: false, texture: false });
    planks(k, 0, 3, W, 21.5, '#3e2620', 3.2);                                   // walnut panelling
    k.F(0, 14.6, W, 0.5, '#c9a24a');                                            // brass picture rail
    // Back bar: a glowing onyx panel behind glass shelves of bottles, flanked by mirrors.
    const bx = W * 0.48, bw = W * 0.46;
    k.F(bx, 3.6, bw, 11, '#14100c');
    k.F(bx + 0.6, 4.2, bw - 1.2, 9.8, o.lit ? k.lg(bx, 0, bx + bw, 0, [[0, '#7a4a1e'], [0.5, '#f0b860'], [1, '#7a4a1e']]) : '#4a3424');
    if (o.lit) k.glow(bx + bw / 2, 9, bw * 0.45, 'rgba(255,190,100,0.22)');
    for (const sy of [8, 11.6]) {
      k.F(bx + 0.8, sy, bw - 1.6, 0.25, 'rgba(230,240,255,0.7)');
      for (let x = bx + 1.4; x + 1 < bx + bw - 1; x += 1.7) bottle(k, x, sy, rnd.int(22, 30) / 10, rnd.pick(['#2f5d3a', '#7a1f2a', '#c9a227', '#dfe6ea', '#3a2a5a']));
    }
    // Crystal chandelier.
    const cx = W * 0.24;
    k.ln([[cx, 2], [cx, 4]], '#c9a24a', 0.15);
    k.ell(cx, 5, 3.6, 0.6, '#c9a24a');
    for (let i = -3; i <= 3; i++) { k.ln([[cx + i, 5.3], [cx + i * 1.1, 7.4 - Math.abs(i) * 0.3]], 'rgba(230,240,255,0.8)', 0.12); k.ell(cx + i * 1.1, 7.6 - Math.abs(i) * 0.3, 0.3, 0.45, o.lit ? '#fff6d8' : '#cfd6e0'); }
    if (o.lit) k.glow(cx, 6.5, 8, 'rgba(255,236,190,0.3)');
    // A burgundy velvet booth and a small round marble table.
    k.rr(2, 15.4, 14, 5.4, 1.6, k.lg(0, 15.4, 0, 20.8, [[0, '#9a2a3a'], [1, '#5e1622']]));
    for (let x = 3.6; x < 15; x += 2.6) k.ln([[x, 15.8], [x, 20.2]], 'rgba(0,0,0,0.25)', 0.18);   // tufting
    k.rr(1.6, 19.8, 15, 4.6, 1, k.lg(0, 19.8, 0, 24.4, [[0, '#7a1f2c'], [1, '#4a121c']]));
    k.ell(20, 18.6, 3.2, 0.7, k.lg(16.8, 0, 23.2, 0, [[0, '#e8e4dc'], [0.5, '#ffffff'], [1, '#cfc8bc']])); k.F(19.7, 19.2, 0.6, 5, '#c9a24a'); k.ell(20, 24.3, 1.8, 0.3, '#c9a24a');
    for (const gx of [19, 21]) { k.P([[gx - 0.7, 16.6], [gx + 0.7, 16.6], [gx, 17.6]], 'rgba(220,240,255,0.6)'); k.F(gx - 0.05, 17.6, 0.1, 0.9, 'rgba(220,240,255,0.7)'); k.ell(gx, 16.9, 0.25, 0.15, '#7dbf4a'); }   // martinis
    // Marble bar with a brass foot rail and glasses.
    const ux = W * 0.46, uw = W * 0.5;
    counterRich(k, ux, uw, '#3a2018', '#eae6de', 15.6);
    k.F(ux, 22.6, uw, 0.4, '#c9a24a');
    for (let x = ux + 3; x + 1.4 < ux + uw - 1; x += 5) { k.P([[x, 13.8], [x + 1.4, 13.8], [x + 0.7, 14.8]], 'rgba(220,240,255,0.65)'); k.F(x + 0.65, 14.8, 0.1, 0.8, 'rgba(220,240,255,0.7)'); }
    for (let x = ux + 2.5; x < ux + uw; x += 6.5) stool(k, x, '#7a1f2c', '#c9a24a');
  },

  saturdays(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#3a3e46', { floor: '#2a2d33', wainscot: false, texture: false });
    // Polished concrete wall with form-tie dots.
    k.F(0, 3, W, 21.5, k.lg(0, 3, 0, 24.5, [[0, '#5a5f68'], [1, '#43474f']]));
    for (let x = 4; x < W; x += 8) for (let y = 6; y < 22; y += 6) k.ell(x, y, 0.25, 0.25, '#3a3e46');
    // LED strips along the ceiling and under the bar.
    k.F(0, 3, W, 0.5, o.lit ? '#38e1ff' : '#3a5a66'); if (o.lit) k.F(0, 3.5, W, 1.4, 'rgba(56,225,255,0.18)');
    // Neon script sign.
    const sx = W * 0.28;
    k.rr(sx - 13, 5.4, 26, 5.4, 0.8, 'rgba(10,12,16,0.75)');
    k.text("Saturday's", sx, 8.2, 2.5, o.lit ? '#ff5ea8' : '#8a4a66', '800', 'Georgia, serif');
    if (o.lit) k.glow(sx, 8, 12, 'rgba(255,94,168,0.22)');
    // A row of TVs showing the game.
    for (let i = 0; i < 3; i++) {
      const tx = W * 0.56 + i * 12.2;
      if (tx + 10.4 > W - 1) break;
      k.rr(tx, 4.8, 10.4, 6.4, 0.3, '#0c0d10');
      k.F(tx + 0.5, 5.3, 9.4, 5.4, o.lit ? k.lg(0, 5.3, 0, 10.7, [[0, '#3fa04a'], [1, '#2a7a36']]) : '#1a1f28');
      if (o.lit) { k.F(tx + 0.5, 7.9, 9.4, 0.15, 'rgba(255,255,255,0.7)'); k.arc(tx + 5.2, 8, 1.2, 0, 7, 'rgba(255,255,255,0.7)', 0.12); k.F(tx + 0.5, 9.8, 9.4, 0.9, 'rgba(10,20,40,0.85)'); k.F(tx + 1, 10, 2.4, 0.5, '#ffd23f'); k.F(tx + 6.4, 10, 2.4, 0.5, '#38e1ff'); }
    }
    // Floating shelves of bottles over a glossy black bar with a white LED edge.
    const bx = 2, bw = W * 0.5;
    k.F(bx + 1, 12.4, bw - 2, 0.5, '#1a1c20');
    for (let x = bx + 1.6; x + 1 < bx + bw - 1.5; x += 1.7) bottle(k, x, 12.4, rnd.int(22, 30) / 10, rnd.pick(['#dfe6ea', '#c9a227', '#2f5d3a', '#7a1f2a', '#38e1ff']));
    counterRich(k, bx, bw, '#16181c', '#2a2d33', 15.6);
    k.F(bx - 0.4, 15.6, bw + 0.8, 0.3, o.lit ? '#e8f8ff' : '#6a7078');
    if (o.lit) k.F(bx, 23.6, bw, 0.6, 'rgba(56,225,255,0.5)');
    for (let i = 0; i < 4; i++) { const tx = bx + 3 + i * 2.3; k.F(tx, 12.9, 0.45, 2.7, '#c8ccd2'); k.rr(tx - 0.3, 12.1, 1.05, 1.1, 0.3, rnd.pick(['#ff5ea8', '#38e1ff', '#ffd23f'])); }
    for (let x = bx + 3; x < bx + bw; x += 5.5) stool(k, x, '#ff5ea8', '#c8ccd2');
    // High-top tables with stools.
    for (const hx of [W * 0.66, W * 0.86]) {
      k.ell(hx, 16.4, 3, 0.55, '#e8eaee'); k.F(hx - 0.3, 16.9, 0.6, 7.4, '#2a2d33'); k.ell(hx, 24.3, 1.8, 0.3, '#2a2d33');
      k.rr(hx - 0.7, 15.2, 1.4, 1.2, 0.3, 'rgba(255,214,120,0.8)');
      stool(k, hx - 4, '#38e1ff', '#c8ccd2'); stool(k, hx + 4, '#38e1ff', '#c8ccd2');
    }
  },

  gamblingden(p, W, o) {
    const k = kit(p);
    shell(p, W, '#2a0e18', { floor: '#3a0a14', wainscot: false, texture: false });
    // Diamond-pattern wallpaper and a patterned casino carpet.
    for (let x = 0; x < W; x += 4) for (let y = 4; y < 22; y += 4) k.P([[x + 2, y], [x + 4, y + 2], [x + 2, y + 4], [x, y + 2]], (x / 4 + y / 4) % 2 ? '#3a1220' : '#311019');
    for (let x = 0; x < W; x += 3) k.ell(x + 1.5, 24.9, 0.7, 0.35, x % 2 ? '#c9a24a' : '#1f6a5a');
    // Flashing "SLOTS" sign.
    k.rr(W / 2 - 11, 3.2, 22, 4.4, 0.6, '#14060c');
    k.text('SLOTS', W / 2, 5.5, 2.4, o.lit ? '#ffd23f' : '#8a6a2a', '900');
    if (o.lit) k.glow(W / 2, 5.4, 12, 'rgba(255,210,63,0.25)');
    // A row of slot machines: lit topper, three reels, a pull handle and a coin tray, each with a stool.
    const n = Math.max(1, Math.floor((W - 4) / 15)), mw = 11, gap = (W - n * mw) / (n + 1);
    const tops = ['#ff3ea5', '#38e1ff', '#ffd23f', '#7dff9a'];
    for (let i = 0; i < n; i++) {
      const x = gap + i * (mw + gap);
      k.rr(x, 8.4, mw, 2.6, 1, o.lit ? tops[i % 4] : '#4a3a42');                                       // topper
      if (o.lit) k.glow(x + mw / 2, 9.6, 6, 'rgba(255,255,255,0.14)');
      k.rr(x - 0.2, 10.8, mw + 0.4, 13.7, 0.8, k.lg(x, 0, x + mw, 0, [[0, '#7a7f8a'], [0.5, '#d8dde4'], [1, '#6a6f78']]));   // chrome cabinet
      k.F(x + 0.8, 11.6, mw - 1.6, 4.6, '#1a0a12');
      for (let r = 0; r < 3; r++) {                                                                      // reels
        const rx = x + 1.3 + r * 2.9;
        k.F(rx, 12, 2.5, 3.8, '#fff8e6');
        const sym = (i * 3 + r) % 4;
        if (sym === 0) { k.ell(rx + 0.8, 14.3, 0.55, 0.55, '#d6243a'); k.ell(rx + 1.7, 14.4, 0.55, 0.55, '#d6243a'); k.ln([[rx + 0.8, 13.8], [rx + 1.4, 12.8], [rx + 1.7, 13.9]], '#2f8a3a', 0.18); }
        else if (sym === 1) k.text('7', rx + 1.25, 14, 2.4, '#d6243a', '900');
        else if (sym === 2) { k.F(rx + 0.3, 13.4, 1.9, 1.2, '#1a1a1a'); k.text('BAR', rx + 1.25, 14, 0.6, '#fff8e6', '800'); }
        else { k.P([[rx + 1.25, 12.6], [rx + 2.1, 14], [rx + 1.25, 15.4], [rx + 0.4, 14]], '#38a0e8'); }
      }
      k.F(x + 0.8, 13.7, mw - 1.6, 0.18, 'rgba(214,36,58,0.7)');                                        // pay line
      k.F(x + 0.8, 16.8, mw - 1.6, 1.4, '#2a1420'); k.F(x + 1.2, 17.1, 2, 0.8, '#ffd23f'); k.F(x + 3.6, 17.1, 2, 0.8, '#d6243a');   // buttons
      k.F(x + 1.6, 21.2, mw - 3.2, 1.5, '#2a2d33'); k.ell(x + mw / 2, 21.6, 1.2, 0.35, '#c9a24a');          // coin tray
      k.F(x + mw + 0.2, 12.4, 0.5, 5, '#c8ccd2'); k.ell(x + mw + 0.45, 12.2, 0.8, 0.8, '#d6243a');           // pull handle
    }
  },

  juicebar(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#e6f5d8', { floor: '#2f6f3a', wainscot: false, texture: false });
    tiles(k, 0, 3, W, 12.6, '#d6efc0', '#b8dca0', 1.5, 1.5, false);
    // Bright menu board with fruit icons.
    k.rr(3, 3.6, W - 6, 4.6, 0.5, '#ff8c42'); k.text('FRESH JUICE', W / 2, 5, 1.3, '#ffffff', '800');
    for (let i = 0; i < 4; i++) { const fx = 6 + i * ((W - 12) / 3.4); k.ell(fx, 7, 0.6, 0.6, ['#ffd23f', '#e63946', '#9be37d', '#ff8c42'][i]); k.ln([[fx + 1, 7], [fx + 4, 7]], '#fff3e4', 0.15); }
    // Fruit crates on a shelf: oranges, lemons, apples and limes.
    shelfBoard(k, 2, 12.2, W - 4, '#a87a4a');
    for (let cx = 2.5, i = 0; cx + 6 <= W - 2; cx += 7, i++) {
      const col = ['#ff8c42', '#ffd23f', '#d62828', '#7fc04a'][i % 4];
      for (let f = 0; f < 5; f++) { const fx = cx + 0.9 + (f % 3) * 1.8 + (f > 2 ? 0.9 : 0), fy = f > 2 ? 9.4 : 10.7; k.ell(fx, fy, 0.9, 0.9, k.lg(fx - 0.9, fy - 0.9, fx + 0.9, fy + 0.9, [[0, shade(col, 0.35)], [1, shade(col, -0.2)]])); }
      k.F(cx, 10.7, 6, 1.5, '#c9a27a'); for (let s = 0; s < 3; s++) k.F(cx, 10.9 + s * 0.45, 6, 0.12, '#a87a4a');
    }
    counterRich(k, 2, W - 4, '#4f9a52', '#f5f5f5');
    // Blenders and cups with straws.
    for (const [bx, col] of [[4.5, '#ff8c42'], [9, '#9be37d']]) {
      k.rr(bx - 1, 14.2, 2.4, 1.4, 0.2, '#2b2f3a');
      k.P([[bx - 1, 14.2], [bx + 1.4, 14.2], [bx + 1.7, 10], [bx - 1.3, 10]], 'rgba(220,240,250,0.55)');
      k.P([[bx - 0.9, 14], [bx + 1.3, 14], [bx + 1.5, 11.6], [bx - 1.1, 11.6]], col); k.F(bx - 1.4, 9.6, 3.2, 0.5, '#2b2f3a');
    }
    for (let x = 14; x + 1.6 <= W - 4; x += 3) {
      const col = rnd.pick(['#ff8c42', '#e63946', '#9be37d', '#ffd23f', '#c77dff']);
      k.P([[x, 15.6], [x + 1.6, 15.6], [x + 1.9, 12.8], [x - 0.3, 12.8]], 'rgba(230,245,255,0.6)'); k.P([[x + 0.05, 15.4], [x + 1.55, 15.4], [x + 1.75, 13.4], [x - 0.15, 13.4]], col);
      k.ln([[x + 1, 13], [x + 1.6, 11.4]], rnd.pick(['#e63946', '#118ab2', '#ffffff']), 0.14);
    }
  },

  noodlebar(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#3a1f1a', { floor: '#2a1712', wainscot: false });
    planks(k, 0, 3, W, 21.5, '#4a2a20', 2);
    // Noren curtain at the kitchen pass.
    for (let x = W - 30, i = 0; x < W - 2; x += 5.6, i++) { k.F(x, 2.6, 5.3, 5.5, k.lg(x, 0, x + 5.3, 0, [[0, '#1d3557'], [0.5, '#2a4a75'], [1, '#1d3557']])); if (i % 2 === 0) k.ell(x + 2.65, 5.3, 1.3, 1.3, '#f2efe8'); }
    k.F(W - 30, 2.4, 28.5, 0.4, '#8a6a4a');
    // Shelves of bowls and sake bottles; vertical wooden menu tags.
    shelfBoard(k, 3, 8.4, 36, '#8a5a3a');
    for (let x = 4; x < 38; x += 3) { if ((x | 0) % 2) { k.ell(x + 1, 7.6, 1.2, 0.8, '#f2efe8', 0, 0, Math.PI); k.ell(x + 1, 7.4, 1.2, 0.3, '#b03a2e'); } else bottle(k, x + 0.3, 8.4, 3.2, rnd.pick(['#f2efe8', '#2f5d3a', '#6b4a2b'])); }
    for (let x = 4, i = 0; x < 38; x += 2.4, i++) { k.F(x, 10.2, 1.8, 4.4, '#d9c39a'); for (let m = 0; m < 4; m++) k.F(x + 0.6, 10.7 + m * 0.95, 0.6, 0.5, '#2b1a12'); }
    // Paper lanterns.
    for (const lx of [10, 26, 42]) {
      k.ln([[lx, 2], [lx, 9.5]], '#222', 0.1);
      k.ell(lx, 12, 2.2, 2.6, k.lg(lx - 2.2, 0, lx + 2.2, 0, [[0, '#9c1f1a'], [0.45, o.lit ? '#ff5a3c' : '#d6332a'], [1, '#8a1a16']]));
      for (const dy of [-1.6, -0.5, 0.6, 1.7]) k.ln([[lx - 2.1 * Math.cos(dy / 2.6), 12 + dy], [lx + 2.1 * Math.cos(dy / 2.6), 12 + dy]], 'rgba(60,10,10,0.5)', 0.08);
      k.rr(lx - 1, 9.3, 2, 0.6, 0.2, '#e8b84a'); k.rr(lx - 1, 14.4, 2, 0.6, 0.2, '#e8b84a');
      if (o.lit) k.glow(lx, 12, 6, 'rgba(255,90,60,0.25)');
    }
    // Kitchen pass: stock pots steaming on the range.
    for (const [px, ph] of [[W - 26, 3], [W - 19, 3.8], [W - 12, 2.6]]) {
      k.rr(px, 15.6 - ph, 5, ph, 0.3, k.lg(px, 0, px + 5, 0, [[0, '#8f969e'], [0.35, '#e1e5ea'], [1, '#6f767e']])); k.F(px - 0.4, 15.6 - ph, 5.8, 0.4, '#5d646d');
      for (let s = 0; s < 3; s++) k.ell(px + 1.5 + s, 15.6 - ph - 1.2 - s * 0.8, 0.8, 0.6, 'rgba(255,255,255,0.25)');
    }
    counterRich(k, 2, W - 4, '#7a3b2a', '#c9a27a');
    for (let x = 6; x < W - 32; x += 8) { k.ell(x + 1.5, 15.4, 1.6, 0.9, '#f2efe8', 0, 0, Math.PI); k.ell(x + 1.5, 15.3, 1.5, 0.3, '#d9a04a'); k.ln([[x + 2.4, 13.6], [x + 3.6, 15.4]], '#c9a27a', 0.12); k.ln([[x + 2.8, 13.6], [x + 3.9, 15.4]], '#c9a27a', 0.12); }
    for (let x = 6; x < W - 4; x += 9) stool(k, x + 1.5, '#8a5a3a');
  },

  burger(p, W, o) {
    const k = kit(p);
    shell(p, W, '#fff4dc', { floor: '#e9e2d3', wainscot: false });
    for (let x = 0; x < W; x += 2) k.F(x, 24.5, 1, 1.5, (x / 2) % 2 ? '#1c1c1c' : '#f5f5f5');
    k.F(0, 2.5, W, 2.4, '#d62828'); k.F(0, 4.9, W, 0.6, '#fcbf49'); k.F(0, 5.5, W, 0.25, '#c9ced6');
    // Backlit menu boards with burger illustrations.
    for (let x = 4, i = 0; x + 14 <= 54; x += 16, i++) {
      k.rr(x, 6.6, 14, 6.4, 0.3, '#1c1c1c'); k.F(x + 0.4, 7, 13.2, 5.6, o.lit ? '#fff3cf' : '#c9b88a');
      const bx = x + 3.6, by = 10.2;
      k.ell(bx, by - 1, 2.4, 1.3, '#e2a24a', 0, Math.PI, 0); for (const sx of [-1, 0, 1]) k.ell(bx + sx, by - 1.6, 0.15, 0.1, '#fff3cf');
      k.F(bx - 2.5, by - 1, 5, 0.4, '#5fae3a'); k.F(bx - 2.3, by - 0.6, 4.6, 0.3, '#ffd23f'); k.rr(bx - 2.3, by - 0.3, 4.6, 0.8, 0.3, '#6b3a22'); k.rr(bx - 2.4, by + 0.5, 4.8, 0.8, 0.3, '#d99a4f');
      for (let l = 0; l < 3; l++) { k.ln([[x + 7.5, 8 + l * 1.4], [x + 11.3, 8 + l * 1.4]], '#5a3a24', 0.18); k.ln([[x + 12, 8 + l * 1.4], [x + 13, 8 + l * 1.4]], '#d62828', 0.18); }
    }
    counterRich(k, 2, 52, '#d62828', '#eeeeee');
    k.F(2, 17, 52, 0.35, '#e9edf1'); k.F(2, 22.6, 52, 0.35, '#e9edf1');
    // Soda fountain and milkshake mixer on the counter.
    k.rr(34, 11.4, 6, 4.2, 0.4, k.lg(34, 0, 40, 0, [[0, '#a9b0b8'], [0.4, '#eef1f4'], [1, '#8f969e']])); for (const t of [35.4, 37, 38.6]) k.F(t, 14.2, 0.4, 0.8, '#3a3a3a');
    k.F(42, 12, 1, 3.6, '#c8385a'); k.rr(41.4, 11.4, 2.2, 1, 0.3, '#c8385a'); k.P([[41.6, 15.6], [43.4, 15.6], [43.7, 13.4], [41.3, 13.4]], '#e8eef2');
    for (let x = 6; x < 52; x += 8) stool(k, x + 1, '#d62828', '#b8bec8');
    // Booths with tables, ketchup and mustard.
    for (let bx = 58; bx + 18 <= W - 1; bx += 20) {
      for (const sx of [bx, bx + 14]) { k.rr(sx, 13.6, 3.6, 10.9, 0.8, k.lg(sx, 0, sx + 3.6, 0, [[0, '#a81e1e'], [0.4, '#e63946'], [1, '#8a1818']])); for (let ty = 15; ty < 20; ty += 1.8) k.ell(sx + 1.8, ty, 0.18, 0.18, '#7a1414'); }
      k.F(bx + 3.6, 19.6, 10.4, 1.6, '#b02020');
      k.F(bx + 4, 17.6, 9.6, 0.7, '#f5f5f5'); k.F(bx + 4, 18.3, 9.6, 0.25, '#b8bec8'); k.F(bx + 8.5, 18.55, 0.6, 5.8, '#9aa1ab');
      k.rr(bx + 5, 16, 0.8, 1.6, 0.3, '#d62828'); k.rr(bx + 6.1, 16, 0.8, 1.6, 0.3, '#f2c230');
    }
    // OPEN neon.
    k.rr(W - 18, 6.4, 12, 4.4, 0.6, '#151515'); k.text('OPEN', W - 12, 8.7, 2.4, o.lit ? '#ff5ab4' : '#7a3a5a', '800');
    if (o.lit) k.glow(W - 12, 8.6, 7, 'rgba(255,90,180,0.25)');
  },

  tearoom(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#e7dcf2', { floor: '#8f7fae' });
    for (let y = 4.5, row = 0; y < 15.5; y += 3, row++) for (let x = 1.5 + (row % 2) * 2; x < W; x += 4) { k.ell(x, y, 0.55, 0.9, 'rgba(160,130,200,0.35)'); k.ell(x, y, 0.2, 0.3, 'rgba(255,255,255,0.4)'); }
    k.F(0, 16, W, 8.5, '#f6f2fa'); for (let x = 1; x < W - 3; x += 6) { k.F(x, 17, 5, 6.5, '#ede6f5'); k.F(x, 17, 5, 0.2, '#ffffff'); k.F(x, 23.3, 5, 0.2, '#c9bfd9'); }
    k.F(0, 15.6, W, 0.5, '#c9bfd9');
    // Shelf of teapots and tea tins.
    shelfBoard(k, 2, 9.5, 22, '#8a6a9a');
    for (let x = 3, i = 0; x < 23; x += 4.2, i++) {
      if (i % 2 === 0) { const col = rnd.pick(['#ffffff', '#f6d9e3', '#cde8f6']); k.ell(x + 1.5, 8.1, 1.5, 1.3, col); k.P([[x + 2.8, 7.6], [x + 4, 6.6], [x + 3.2, 8.4]], col); k.arc(x - 0.1, 8, 0.7, 1.6, 4.7, col, 0.25); k.ell(x + 1.5, 6.8, 0.4, 0.3, shade(col, -0.2)); k.F(x + 0.5, 8.4, 2, 0.2, '#c9a24a'); }
      else { const col = rnd.pick(['#2f5d8a', '#c8385a', '#3a8f7a', '#e7b94c']); k.rr(x + 0.4, 6.6, 2.2, 2.9, 0.2, col); k.F(x + 0.4, 7.4, 2.2, 1, '#f2e6c8'); }
    }
    painting(k, 28, 5.5, 6, 4.5, rnd);
    chandelier(p, W / 2 + 4, o.lit);
    // Counter with a tiered cake stand and a teapot.
    counterRich(k, W - 24, 22, '#a77fd0', '#f6f2fa');
    const cx = W - 17;
    k.F(cx - 0.15, 10.4, 0.3, 5.2, '#c9a24a');
    for (const [ty, tw] of [[15.2, 3.4], [13, 2.6], [11, 1.8]]) { k.ell(cx, ty, tw, 0.35, '#f5f5f5'); for (let i = -1; i <= 1; i++) k.ell(cx + i * tw * 0.5, ty - 0.55, 0.45, 0.4, rnd.pick(['#f6c1d0', '#fff3e4', '#c9a27a', '#b8e0c8'])); }
    k.ell(W - 8, 14.4, 1.6, 1.3, '#ffffff'); k.P([[W - 6.6, 14], [W - 5.4, 13], [W - 6.2, 14.8]], '#ffffff'); k.ell(W - 8, 13, 0.4, 0.3, '#c9a24a');
  },

  // ---- Restaurants ----
  restaurant(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#7a2e34', { floor: '#3b2a20' });
    for (let x = 0; x < W; x += 3) k.F(x, 3, 1.5, 12, 'rgba(0,0,0,0.06)');
    planks(k, 0, 15.5, W, 9, '#4a2c1e', 3);
    k.F(0, 15.2, W, 0.5, '#c9a24a');
    // Wine wall: a lattice of bottle ends.
    k.F(2, 3.6, 13, 20.9, '#3a2418');
    for (let y = 4.6; y < 23.5; y += 1.6) for (let x = 3.2 + ((y * 10 | 0) % 2 ? 0.8 : 0); x < 14.3; x += 1.6) { const col = rnd.pick(['#2f5d3a', '#5a1e2a', '#1f3a2a', '#8a6a2a']); k.ell(x, y, 0.6, 0.6, col); k.ell(x - 0.15, y - 0.15, 0.2, 0.2, 'rgba(255,255,255,0.4)'); }
    // Gilt-framed paintings and wall sconces.
    painting(k, 22, 5.5, 9, 6, rnd); painting(k, 58, 5.5, 9, 6, rnd);
    for (const sx of [40, 76]) { k.F(sx - 0.3, 8, 0.6, 2, '#c9a24a'); k.P([[sx - 1.2, 6.8], [sx + 1.2, 6.8], [sx + 0.8, 8.2], [sx - 0.8, 8.2]], '#f2e6c8'); if (o.lit) k.glow(sx, 7.5, 4.5, 'rgba(255,214,140,0.35)'); }
    for (let x = 30; x < W - 8; x += 36) chandelier(p, x, o.lit);
    // Tufted leather banquette along the wall.
    k.rr(18, 16.4, W - 20, 5, 0.8, k.lg(0, 16.4, 0, 21.4, [[0, '#8a2430'], [1, '#5a141e']]));
    for (let x = 20; x < W - 3; x += 2.4) for (const y of [17.6, 19.6]) k.ell(x + (y > 18 ? 1.2 : 0), y, 0.15, 0.15, '#3a0a10');
    k.F(18, 21.4, W - 20, 3.1, '#4a1018');
  },

  steakhouse(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#4a2e1c', { floor: '#2a1b12' });
    planks(k, 0, 3, W, 21.5, '#5a3a24', 3);
    // Open grill in a brick surround, under a steel hood.
    tiles(k, 2, 3.5, 24, 21, '#8c4632', '#5a2a1a', 2.4, 1.1);
    k.P([[4, 3.5], [24, 3.5], [22, 9], [6, 9]], k.lg(4, 0, 24, 0, [[0, '#6f767e'], [0.4, '#c4cad1'], [1, '#5d646d']]));
    k.F(6, 9, 16, 0.5, '#3a3f46');
    k.F(5, 13, 18, 8, '#1a1210');
    if (o.lit) { k.F(5.5, 17.5, 17, 3.2, k.lg(0, 17.5, 0, 20.7, [[0, '#ff7a1a'], [1, '#ffd23f']])); for (let i = 0; i < 7; i++) k.P([[6 + i * 2.4, 17.8], [7.2 + i * 2.4, 14.6 + (i % 3)], [8.4 + i * 2.4, 17.8]], i % 2 ? '#ff9a3c' : '#ffd23f'); k.glow(14, 16, 10, 'rgba(255,140,50,0.3)'); }
    for (let x = 5.5; x < 23; x += 1.2) k.F(x, 15.6, 0.2, 1.6, '#555');
    k.F(5, 15.5, 18, 0.3, '#666');
    for (const sx of [7.5, 13, 18.5]) { k.ell(sx, 15.3, 2.2, 0.9, k.lg(sx - 2, 0, sx + 2, 0, [[0, '#5a2a1a'], [0.5, '#8a3a22'], [1, '#4a1e12']])); for (let m = -1; m <= 1; m++) k.ln([[sx + m - 0.6, 14.8], [sx + m + 0.4, 15.8]], '#2a1008', 0.14); }
    // Whiskey shelf and leather booths under Edison bulbs.
    shelfBoard(k, 30, 7.8, W - 34, '#3a2418');
    for (let x = 31; x < W - 5; x += 2.6) bottle(k, x, 7.8, 3.8, rnd.pick(['#b8862f', '#8a5a22', '#5a3a1a', '#c9a24a']), '#efe6d2');
    for (let bx = 30; bx + 22 <= W - 2; bx += 24) {
      for (const sx of [bx, bx + 18]) { k.rr(sx, 13.4, 4, 11.1, 0.8, k.lg(sx, 0, sx + 4, 0, [[0, '#3a2014'], [0.45, '#6b3a22'], [1, '#2e180e']])); for (let ty = 15; ty < 21; ty += 1.6) k.ell(sx + 2, ty, 0.16, 0.16, '#1e0e06'); }
      k.F(bx + 4, 17.8, 14, 0.8, '#3a2418'); k.F(bx + 10.6, 18.6, 0.8, 5.9, '#2a180e');
      k.ln([[bx + 11, 2], [bx + 11, 9.5]], '#222', 0.1); k.ell(bx + 11, 10.4, 0.8, 1.1, o.lit ? '#ffcf7a' : '#8a7050');
      if (o.lit) { k.glow(bx + 11, 10.4, 5, 'rgba(255,190,100,0.35)'); k.ln([[bx + 10.7, 10.8], [bx + 11, 9.8], [bx + 11.3, 10.8]], '#ff8a2a', 0.08); }
    }
  },

  sushibar(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#efe5cf', { floor: '#b89a6a', wainscot: false });
    planks(k, 0, 3, W, 12.5, '#e4d4b0', 3.2);
    // Noren with a wave motif.
    for (let x = 2, i = 0; x < W - 2; x += 6.2, i++) { k.F(x, 2.6, 5.9, 5, '#1d3557'); k.arc(x + 3, 6.8, 2, Math.PI, 0, '#f2efe8', 0.25); k.arc(x + 3, 6.8, 1.2, Math.PI, 0, '#f2efe8', 0.2); }
    k.F(2, 2.4, W - 4, 0.4, '#6b4a2b');
    // Shelf of sake bottles and stacked bowls; paper lanterns.
    shelfBoard(k, 4, 11.6, W - 8, '#8a6a4a');
    for (let x = 5, i = 0; x < W - 6; x += 3.4, i++) { if (i % 3 === 2) { for (let b = 0; b < 3; b++) k.ell(x + 1.2, 11.2 - b * 0.6, 1.3 - b * 0.1, 0.35, '#f2efe8'); } else bottle(k, x, 11.6, 3.4, rnd.pick(['#f2efe8', '#2f5d3a', '#1d3557', '#c9a27a']), '#e8d8b0'); }
    for (const lx of [W * 0.25, W * 0.75]) { k.ln([[lx, 7.6], [lx, 8.4]], '#333', 0.1); k.rr(lx - 1.4, 8.4, 2.8, 2.6, 0.9, o.lit ? '#fff3d6' : '#e8dcc0'); k.F(lx - 1.4, 8.4, 2.8, 0.3, '#2b2b2b'); k.F(lx - 1.4, 10.7, 2.8, 0.3, '#2b2b2b'); if (o.lit) k.glow(lx, 9.7, 4, 'rgba(255,230,170,0.35)'); }
    // Refrigerated neta case on the counter: salmon, tuna, white fish and tamago.
    counterRich(k, 2, W - 4, '#c9a27a', '#f2e6cc');
    k.F(4, 12.6, W - 8, 3, 'rgba(210,235,250,0.45)'); k.F(4, 12.4, W - 8, 0.25, '#e8eef2');
    for (let x = 5, i = 0; x + 4 < W - 4; x += 5, i++) {
      const col = ['#f28c5a', '#c8243c', '#f2efe8', '#f2c230'][i % 4];
      k.rr(x, 14, 4, 1.4, 0.3, k.lg(0, 14, 0, 15.4, [[0, shade(col, 0.2)], [1, shade(col, -0.15)]]));
      if (i % 4 === 0) for (let s = 0; s < 4; s++) k.ln([[x + 0.6 + s * 0.9, 14.1], [x + 0.2 + s * 0.9, 15.3]], '#ffe8d8', 0.1);
    }
    // Plates of nigiri along the counter edge.
    for (let x = 6, i = 0; x < W - 6; x += 7, i++) {
      k.ell(x, 16.2, 2, 0.35, ['#e63946', '#2f6fe4', '#f2efe8'][i % 3]);
      for (const dx of [-0.8, 0.8]) { k.ell(x + dx, 15.85, 0.7, 0.4, '#fbfbf6'); k.ell(x + dx, 15.6, 0.75, 0.3, rnd.pick(['#f28c5a', '#c8243c', '#f2c230'])); }
    }
    for (let x = 6; x < W - 4; x += 9) stool(k, x + 1.5, '#6b4a2b', '#4a3220');
    // Bamboo in the corner.
    for (const bx of [W - 3, W - 1.8]) { k.F(bx, 3, 0.6, 12.5, '#7fae5a'); for (let y = 5; y < 15; y += 2.4) k.F(bx - 0.05, y, 0.7, 0.2, '#5a8a3a'); }
  },

  pizzeria(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#f5e6cc', { floor: '#8a5a3c' });
    tiles(k, 0, 16, W, 8.5, '#f2f2ea', '#c9c2b4', 1.6, 1.6, false);
    for (let x = 0; x < W; x += 3.2) for (let y = 16; y < 24.5; y += 3.2) k.F(x, y, 1.6, 1.6, '#2e7d32');
    k.F(0, 15.6, W, 0.5, '#8a5a3c');
    // Brick dome oven with fire and logs; a pizza peel leaning beside it.
    k.ell(13, 15.6, 11, 11.5, '#9c4a2a', 0, Math.PI, 0);
    for (let ring = 0; ring < 5; ring++) { const rad = 11 - ring * 2; for (let a = Math.PI; a < Math.PI * 2; a += 0.38 - ring * 0.02) k.arc(13, 15.6, rad, a, a + 0.32 - ring * 0.02, ring % 2 ? '#b05a34' : '#c06a3e', 1.6); }
    k.ell(13, 15.6, 4.6, 4.4, '#1a1010', 0, Math.PI, 0); k.F(8.4, 15.6, 9.2, 0.3, '#1a1010');
    if (o.lit) { k.ell(13, 15.6, 3.8, 2.6, k.lg(0, 13, 0, 15.6, [[0, '#ffd23f'], [1, '#ff7a1a']]), 0, Math.PI, 0); k.glow(13, 13.5, 8, 'rgba(255,150,60,0.3)'); }
    k.F(2, 15.6, 22, 0.8, '#6b3a22');
    for (let l = 0; l < 6; l++) k.ell(4 + (l % 3) * 1.6 + (l > 2 ? 0.8 : 0), l > 2 ? 21.4 : 22.6, 0.8, 0.6, '#7a4a2a');
    k.ln([[25, 24.3], [27.5, 9]], '#c9a27a', 0.3); k.ell(27.8, 8, 1.6, 1.9, '#d9b98a');
    // Hanging garlic and chillies.
    for (const [gx, col] of [[30, '#f2efe8'], [32.2, '#d62828']]) { k.ln([[gx, 2], [gx, 12]], '#a87a4a', 0.1); for (let y = 4; y < 12; y += 1.3) k.ell(gx, y, col === '#d62828' ? 0.35 : 0.6, col === '#d62828' ? 0.6 : 0.55, col); }
    // Shelf of olive oil, tomato cans and herbs; green pendant shades.
    shelfBoard(k, 62, 9.8, W - 64, '#8a5a3c');
    for (let x = 63, i = 0; x < W - 3; x += 2.6, i++) { if (i % 3 === 1) { k.rr(x, 7.8, 1.8, 2, 0.2, '#d62828'); k.F(x, 8.4, 1.8, 0.8, '#f2efe8'); } else bottle(k, x, 9.8, 3.6, i % 3 ? '#6b7a2a' : '#8a9a3a', '#f2e6c8'); }
    for (const px of [40, 56, 72, 88]) if (px < W - 3) pendant2(k, px, 1.5, '#2e7d32', o.lit);
  },

  taqueria(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#f6d9b0', { floor: '#2bb3a3', wainscot: false });
    for (let i = 0; i < 40; i++) k.ell((i * 37) % W, 4 + ((i * 13) % 11), 1.5, 0.8, 'rgba(200,140,80,0.08)');   // adobe texture
    // Talavera tiles on the lower wall.
    for (let x = 0; x < W; x += 2.8) for (let y = 16; y < 24.5; y += 2.8) {
      k.F(x + 0.1, y + 0.1, 2.6, 2.6, '#f7f3ea');
      const col = ((x / 2.8 + y / 2.8) | 0) % 2 ? '#1f5fae' : '#e8a020';
      k.ell(x + 1.4, y + 1.4, 0.8, 0.8, col); for (let a = 0; a < 4; a++) k.ell(x + 1.4 + Math.cos(a * 1.57) * 1, y + 1.4 + Math.sin(a * 1.57) * 1, 0.3, 0.3, '#1f5fae');
    }
    k.F(0, 15.6, W, 0.5, '#c8774a');
    // Papel picado banners and a string of lights.
    k.ln([[0, 3], [W, 3]], '#666', 0.08);
    for (let x = 0.5, i = 0; x < W - 2; x += 3.2, i++) {
      const col = ['#e63946', '#f2a541', '#2bb3a3', '#9c5ce0', '#ffd166', '#ff5ab4'][i % 6];
      k.P([[x, 3], [x + 2.8, 3], [x + 2.8, 5.6], [x + 2.45, 6], [x + 2.1, 5.6], [x + 1.75, 6], [x + 1.4, 5.6], [x + 1.05, 6], [x + 0.7, 5.6], [x + 0.35, 6], [x, 5.6]], col);
      k.ell(x + 1.4, 4.2, 0.4, 0.4, 'rgba(255,255,255,0.75)'); k.ell(x + 0.7, 5, 0.18, 0.18, 'rgba(255,255,255,0.6)'); k.ell(x + 2.1, 5, 0.18, 0.18, 'rgba(255,255,255,0.6)');
    }
    k.ln([[0, 13.6], [W * 0.25, 14.4], [W * 0.5, 13.6], [W * 0.75, 14.4], [W, 13.6]], '#444', 0.08);
    for (let x = 2; x < W; x += 4) { const y = 13.6 + 0.8 * Math.abs(Math.sin((x / W) * Math.PI * 2)); k.ell(x, y + 0.5, 0.35, 0.45, o.lit ? '#ffe08a' : '#c9b06a'); if (o.lit) k.glow(x, y + 0.5, 1.6, 'rgba(255,224,138,0.4)'); }
    // Cacti in clay pots and a shelf of hot sauces.
    const cactus = (x, h) => {
      k.rr(x - 0.9, 24.5 - h, 1.8, h - 2, 0.9, '#3f8f4a'); k.rr(x - 2.4, 24.5 - h * 0.6, 1.2, h * 0.3, 0.6, '#3f8f4a'); k.rr(x + 1.2, 24.5 - h * 0.75, 1.2, h * 0.35, 0.6, '#3f8f4a');
      k.F(x - 2.4, 24.5 - h * 0.35, 1.5, 0.8, '#3f8f4a'); k.F(x + 0.9, 24.5 - h * 0.45, 1.5, 0.8, '#3f8f4a');
      k.P([[x - 1.6, 22.4], [x + 1.6, 22.4], [x + 1.2, 24.5], [x - 1.2, 24.5]], '#c8774a');
    };
    cactus(3.5, 10);
    shelfBoard(k, W - 18, 9.6, 15, '#8a5a3c');
    for (let x = W - 17; x < W - 3.5; x += 2.2) bottle(k, x, 9.6, 3.2, rnd.pick(['#d62828', '#f28c28', '#5a8f3a', '#8a1a16']), '#f7f3ea');
    plant(p, W - 5, 24.5);
  },

  finedining(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#2b2636', { floor: '#1d1a26' });
    // Gold-trimmed wall panels.
    const wins = [16, 52].filter((wx) => wx + 10 <= W - 34);
    for (let x = 3; x + 9 <= W - 32; x += 12) {
      if (wins.some((wx) => x + 9 > wx - 3.5 && x < wx + 13.5)) continue;                           // no panel behind the drapes
      k.F(x, 4, 9, 11, 'rgba(255,255,255,0.03)'); k.ln([[x, 4], [x + 9, 4], [x + 9, 15], [x, 15], [x, 4]], '#b8954a', 0.12);
    }
    k.F(0, 16, W, 0.3, '#b8954a'); k.F(0, 16.3, W, 8.2, '#24202e');
    // Tall windows onto the night city, framed by velvet drapes.
    for (const wx of wins) {
      k.F(wx, 3.6, 10, 12, k.lg(0, 3.6, 0, 15.6, [[0, '#0e1430'], [1, '#2a3666']]));
      for (let i = 0; i < 16; i++) k.F(wx + 0.5 + (i * 2.3) % 9, 9 + (i * 1.7) % 6, 0.35, 0.35, i % 3 ? '#ffd98a' : '#bfe0ff');
      k.F(wx + 4.85, 3.6, 0.3, 12, '#3a3448');
      for (const [dx, dir] of [[-2.6, 1], [10, -1]]) {
        k.P([[wx + dx, 3], [wx + dx + 3.2, 3], [wx + dx + 3.2 - (dir > 0 ? 0 : 1.2), 16], [wx + dx + (dir > 0 ? 1.2 : 0), 16]], k.lg(wx + dx, 0, wx + dx + 3.2, 0, [[0, '#4a1428'], [0.3, '#7a2440'], [0.6, '#5a1a30'], [1, '#3a0e20']]));
      }
      k.F(wx - 3, 2.6, 16.2, 0.6, '#b8954a');
    }
    for (let x = 30; x < W - 36; x += 36) chandelier(p, x, o.lit);
    // Grand piano.
    const px = W - 32;
    k.P([[px, 16.5], [px + 18, 16.5], [px + 24, 15.4], [px + 28, 16.5], [px + 28, 18.8], [px, 18.8]], k.lg(0, 15, 0, 19, [[0, '#2e2e34'], [1, '#08080a']]));
    k.P([[px + 3, 16.4], [px + 26, 11.2], [px + 27.6, 15.6], [px + 20, 16.4]], k.lg(px + 3, 0, px + 27, 0, [[0, '#121216'], [0.6, '#2a2a32'], [1, '#141418']]));   // lid, propped open
    k.ln([[px + 3, 16.4], [px + 26, 11.2]], '#5a5a66', 0.15); k.ln([[px + 18, 16.4], [px + 19, 13]], '#8a8a96', 0.1);
    k.F(px, 18.8, 9, 0.9, '#f2f2f2'); for (let i = 0; i < 9; i += 0.9) if (((i / 0.9) | 0) % 7 !== 2 && ((i / 0.9) | 0) % 7 !== 6) k.F(px + i + 0.55, 18.8, 0.4, 0.55, '#111');
    for (const lx of [px + 1.5, px + 25.5]) { k.F(lx, 19.7, 0.9, 4.6, '#111'); k.ell(lx + 0.45, 24.3, 0.7, 0.25, '#b8954a'); }
    k.F(px + 13, 18.8, 0.7, 5.5, '#111');
    // Candle sconces.
    for (let x = 9; x < W - 34; x += 24) { k.F(x - 0.2, 9, 0.4, 2, '#b8954a'); k.F(x - 0.3, 7.4, 0.6, 1.6, '#f2efe8'); if (o.lit) { k.ell(x, 7, 0.25, 0.45, '#ffcf6a'); k.glow(x, 7.2, 4, 'rgba(255,200,110,0.3)'); } }
  },
};

Object.assign(ROOM_ART, COMMERCE_ART);

// ---------- Offices and utilities (detailed) ----------
// A window onto the city: sky, two layers of distant towers (lit at night), a pane reflection, frame and sill.
function cityWindow(k, x, y, w, h, night, frame, seed) {
  k.F(x - 0.8, y - 0.8, w + 1.6, h + 1.6, frame); k.F(x - 0.8, y - 0.8, w + 1.6, 0.3, shade(frame, 0.3));
  k.F(x, y, w, h, k.lg(0, y, 0, y + h, night ? [[0, '#0d1430'], [1, '#2a3a6e']] : [[0, '#6fa8de'], [1, '#d4ebf8']]));
  for (let layer = 0; layer < 2; layer++) {
    const col = night ? (layer ? '#141b36' : '#1d2648') : (layer ? '#8fb0cc' : '#a9c4da');
    for (let bx = x, i = 0; bx < x + w; i++) {
      const bw = 1.4 + ((seed + i * 7 + layer * 3) % 4) * 0.6, bh = h * (0.25 + ((seed * 3 + i * 11 + layer * 5) % 7) / (layer ? 14 : 10));
      const ww = Math.min(bw, x + w - bx);
      k.F(bx, y + h - bh, ww, bh, col);
      if (night && layer) for (let wy = y + h - bh + 0.5; wy < y + h - 0.4; wy += 0.9) for (let wx = bx + 0.3; wx < bx + ww - 0.3; wx += 0.7) if ((wx * 7 + wy * 13 + seed) % 5 < 1.3) k.F(wx, wy, 0.3, 0.35, '#ffd98a');
      bx += bw + 0.2;
    }
  }
  if (!night) k.P([[x + w * 0.55, y], [x + w * 0.75, y], [x + w * 0.35, y + h], [x + w * 0.15, y + h]], 'rgba(255,255,255,0.16)');
  k.F(x - 1.2, y + h + 0.8, w + 2.4, 0.9, shade(frame, -0.1)); k.F(x - 1.2, y + h + 1.7, w + 2.4, 0.3, 'rgba(0,0,0,0.2)');
}
function officeWindows(k, W, night, every, y, h, start, frame) {
  for (let x = start, i = 0; x + 10 <= W - 2; x += every, i++) cityWindow(k, x, y, 10, h, night, frame, i * 5 + 3);
}
// Recessed LED ceiling panels.
function ceilingPanels(k, W, lit, every = 14, start = 6) {
  for (let x = start; x < W - 4; x += every) { k.rr(x, 2.1, 5, 0.7, 0.2, lit ? '#f8f6ee' : '#c9cdd3'); if (lit) k.glow(x + 2.5, 3.5, 5.5, 'rgba(255,248,225,0.25)'); }
}
// A monitor whose screen fills (sx, sy, sw, sh); the renderer scrolls text over that same rectangle.
function monitor(k, sx, sy, sw, sh, lit, tint) {
  k.rr(sx - 0.45, sy - 0.45, sw + 0.9, sh + 0.9, 0.3, '#16181d');
  k.F(sx, sy, sw, sh, lit ? k.lg(sx, sy, sx + sw, sy + sh, [[0, shade(tint, 0.25)], [1, tint]]) : '#2a3240');
  if (lit) { k.F(sx, sy, sw, sh * 0.16, 'rgba(255,255,255,0.35)'); k.F(sx, sy + sh * 0.16, sw * 0.22, sh * 0.84, 'rgba(0,0,0,0.08)'); }
  k.P([[sx, sy], [sx + sw * 0.35, sy], [sx, sy + sh * 0.6]], 'rgba(255,255,255,0.08)');
  const cx = sx + sw / 2;
  k.F(cx - 0.25, sy + sh + 0.45, 0.5, 0.7, '#2b2f3a'); k.ell(cx, sy + sh + 1.2, 1.3, 0.22, '#2b2f3a');
}
export const CC_PITCH = 9.7;   // call-center cubicle spacing (the renderer seats agents on the same grid)
function deskTop(k, x, y, w, col, th = 1.3) {
  k.F(x, y, w, th, k.lg(0, y, 0, y + th, [[0, shade(col, 0.22)], [1, shade(col, -0.18)]]));
  k.F(x, y, w, 0.2, shade(col, 0.4)); k.F(x, y + th, w, 0.35, 'rgba(0,0,0,0.18)');
}
// Swivel office chair (back on the side away from the desk).
function officeChair(k, x, col, facing = -1) {
  const bx = facing < 0 ? x + 2.4 : x;
  k.rr(bx - 0.2, 14.8, 1, 5.2, 0.5, k.lg(bx, 0, bx + 1, 0, [[0, shade(col, 0.15)], [1, shade(col, -0.25)]]));
  k.rr(x, 19.6, 3.4, 0.9, 0.4, col); k.F(x, 19.6, 3.4, 0.2, shade(col, 0.3));
  k.F(x + 1.55, 20.5, 0.3, 2.8, '#3a3d44');
  k.ln([[x + 0.1, 23.6], [x + 1.7, 23.2], [x + 3.3, 23.6]], '#2b2e34', 0.3);
  k.ell(x + 0.2, 24, 0.35, 0.35, '#111'); k.ell(x + 3.2, 24, 0.35, 0.35, '#111'); k.ell(x + 1.7, 24.1, 0.3, 0.3, '#111');
}
function keyboard(k, x, y, w = 4.2) { k.rr(x, y, w, 0.45, 0.12, '#e6e8ec'); k.F(x + 0.2, y + 0.08, w - 0.4, 0.12, '#c4c8cf'); k.ell(x + w + 0.8, y + 0.25, 0.38, 0.22, '#e6e8ec'); }

const WORK_ART = {
  metro(p, W, o) {
    // Two levels. Above, the ticket concourse: a coffered ceiling with light strips, glossy white tile over a
    // dark tile dado, an enamel name band, a station clock, an LED departures board, ticket machines, glass
    // paddle fare gates, a framed network map and stairs down. Below, the platform: a vaulted tiled tunnel with a
    // light strip, name boards between lit ad panels, steel columns, benches, a next-train sign, the tactile
    // edge and a slab track with a covered third rail. The renderer runs the trains.
    const k = kit(p), HH = 56, mid = 28, fl = HH - 3.5, sx = W - 22, lit = o.lit;
    const navy = '#14325f', blue = '#1f5fae', red = '#d62f3a';
    // ---- concourse ----
    k.F(0, 0, W, 2.6, k.lg(0, 0, 0, 2.6, [[0, '#4d535d'], [1, '#2e333b']]));                                    // slab
    for (let x = 0; x < W; x += 8) {                                                                             // coffers
      k.F(x + 0.3, 2.6, 7.4, 1.6, k.lg(0, 2.6, 0, 4.2, [[0, '#cfd3d8'], [1, '#e9ebee']]));
      k.F(x + 1.6, 3.1, 4.8, 0.45, lit ? '#fffbe8' : '#c9ccd0');
      if (lit) k.glow(x + 4, 4.4, 5, 'rgba(255,248,220,0.22)');
    }
    k.F(0, 4.2, W, 0.35, '#9aa0a8');
    tiles(k, 0, 4.55, W, 9.2, '#fbfaf6', '#d8d4ca', 1.6, 0.8);                                                   // glossy wall tile
    for (let x = 0; x < W; x += 3.2) k.F(x + 0.2, 4.6, 0.5, 9, 'rgba(255,255,255,0.18)');                      // gloss streaks
    k.F(0, 6.0, W, 3.2, k.lg(0, 6, 0, 9.2, [[0, '#2a6cc0'], [0.5, blue], [1, '#174a8c']]));                    // enamel name band
    k.F(0, 6.0, W, 0.25, '#7fb0ee'); k.F(0, 8.95, W, 0.25, '#0e2f5c');
    for (const nx of [W * 0.28, W * 0.72]) {
      k.ell(nx - 15, 7.6, 1.35, 1.35, '#ffffff'); k.ell(nx - 15, 7.6, 1.05, 1.05, red); k.text('M', nx - 15, 7.65, 1.4, '#ffffff', '900');
      k.text('SKYREACH', nx, 7.68, 2.1, '#ffffff', '800');
    }
    tiles(k, 0, 13.75, W, mid - 4 - 13.75, '#1f4d6b', '#163646', 1.6, 0.8);                                      // dark tile dado
    k.F(0, 13.6, W, 0.35, '#c9a24a');
    // Station clock.
    const ckx = 10, cky = 11.2;
    k.F(ckx - 0.15, 9.2, 0.3, 0.9, '#3a3f46');
    k.ell(ckx, cky, 1.9, 1.9, '#2b2f36'); k.ell(ckx, cky, 1.6, 1.6, '#ffffff');
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.ln([[ckx + Math.cos(a) * 1.25, cky + Math.sin(a) * 1.25], [ckx + Math.cos(a) * 1.45, cky + Math.sin(a) * 1.45]], '#222', 0.12); }
    k.ln([[ckx, cky], [ckx + 0.7, cky - 0.6]], '#111', 0.18); k.ln([[ckx, cky], [ckx - 0.1, cky - 1.2]], '#111', 0.12); k.ell(ckx, cky, 0.18, 0.18, red);
    // LED departures board on a hanger.
    const bx = 15, by = 10.6, bw = 24, bh = 7.2;
    k.F(bx + 4, 9.2, 0.3, 1.4, '#3a3f46'); k.F(bx + bw - 4.3, 9.2, 0.3, 1.4, '#3a3f46');
    k.rr(bx - 0.5, by - 0.5, bw + 1, bh + 1, 0.4, '#3a3f46'); k.rr(bx, by, bw, bh, 0.3, '#07090c');
    k.F(bx + 0.5, by + 0.4, bw - 1, 1.3, '#1a2433'); k.text('DEPARTURES', bx + 6, by + 1.1, 0.95, '#cfd8e6', '800');
    const rows = [['1', 'DOWNTOWN', '2 min'], ['1', 'AIRPORT', '9 min'], ['1', 'HARBOUR', '14 min']];
    rows.forEach(([ln2, dest, t], i) => {
      const ry = by + 2.6 + i * 1.5;
      k.ell(bx + 1.4, ry, 0.5, 0.5, red); k.text(ln2, bx + 1.4, ry + 0.03, 0.75, '#fff', '900');
      k.text(dest, bx + 7.2, ry + 0.05, 0.95, '#ffb02e', '700', 'ui-monospace, Menlo, monospace');
      k.text(t, bx + bw - 3.4, ry + 0.05, 0.95, i ? '#ffb02e' : '#7dff9a', '700', 'ui-monospace, Menlo, monospace');
    });
    if (lit) k.glow(bx + bw / 2, by + bh / 2, 14, 'rgba(255,176,46,0.10)');
    // Ticket machines: stainless cabinets with touchscreens, card readers, coin slots and a ticket tray.
    k.rr(43, 10.8, 12.6, 1.6, 0.25, navy); k.text('TICKETS', 49.3, 11.65, 1.0, '#ffffff', '800');
    for (const tx of [43, 49.6]) {
      k.rr(tx, 13, 6, 11, 0.5, k.lg(tx, 0, tx + 6, 0, [[0, '#9aa1ab'], [0.3, '#e6e9ed'], [0.7, '#c4c9d0'], [1, '#868d97']]));
      k.rr(tx + 0.6, 13.6, 4.8, 1.0, 0.2, blue);
      k.rr(tx + 0.8, 15.0, 4.4, 3.4, 0.25, '#14181e');
      k.F(tx + 1.0, 15.2, 4.0, 3.0, lit ? k.lg(0, 15.2, 0, 18.2, [[0, '#7fc2ff'], [1, '#3d7fd0']]) : '#22344d');
      if (lit) { k.F(tx + 1.4, 15.7, 3.2, 0.5, 'rgba(255,255,255,0.8)'); k.F(tx + 1.4, 16.6, 1.4, 1.1, 'rgba(255,255,255,0.5)'); k.F(tx + 3.2, 16.6, 1.4, 1.1, 'rgba(255,255,255,0.5)'); }
      k.rr(tx + 1.0, 19.0, 1.8, 1.2, 0.2, '#2b2f36'); k.F(tx + 1.3, 19.3, 1.2, 0.2, '#59e37d');                 // card reader
      k.F(tx + 3.6, 19.2, 1.2, 0.25, '#2b2b2b'); k.F(tx + 3.6, 19.8, 1.2, 0.25, '#2b2b2b');                         // coin & note slots
      k.rr(tx + 1.2, 21.4, 3.6, 1.2, 0.3, '#3a3f46');                                                              // ticket tray
      k.F(tx + 0.3, 13.2, 0.25, 10.6, 'rgba(255,255,255,0.35)');
    }
    // Fare gates: stainless cabinets with reader pads, status lamps and glass paddles.
    for (let g2 = 0; g2 < 6; g2++) {
      const gx = 60 + g2 * 7;
      k.rr(gx, 17.6, 2.6, 6.4, 0.5, k.lg(gx, 0, gx + 2.6, 0, [[0, '#8a919b'], [0.4, '#e3e6ea'], [1, '#7d848e']]));
      k.rr(gx + 0.3, 17.2, 2.0, 0.7, 0.3, '#1a1d22'); k.F(gx + 0.6, 17.35, 1.4, 0.35, g2 % 3 === 1 ? '#ff5757' : '#59e37d');
      k.rr(gx + 0.45, 18.4, 1.7, 1.0, 0.2, '#2f6fe4'); k.F(gx + 0.7, 18.6, 1.2, 0.15, 'rgba(255,255,255,0.7)');
      if (g2 < 5) {
        k.P([[gx + 2.6, 19.2], [gx + 4.6, 18.6], [gx + 4.6, 21.8], [gx + 2.6, 22.2]], 'rgba(190,225,250,0.45)');
        k.P([[gx + 7, 19.2], [gx + 5.0, 18.6], [gx + 5.0, 21.8], [gx + 7, 22.2]], 'rgba(190,225,250,0.45)');
        k.ln([[gx + 2.6, 19.2], [gx + 4.6, 18.6]], 'rgba(255,255,255,0.7)', 0.12); k.ln([[gx + 7, 19.2], [gx + 5.0, 18.6]], 'rgba(255,255,255,0.7)', 0.12);
      }
    }
    // Hanging wayfinding sign and a help point.
    k.F(112, 9.2, 0.25, 1.2, '#3a3f46'); k.F(121.8, 9.2, 0.25, 1.2, '#3a3f46');
    k.rr(108, 10.4, 18, 2.6, 0.3, '#111418'); k.text('↓  Platform  ·  Line 1', 117, 11.75, 1.1, '#ffd23f', '700');
    k.rr(130, 15, 3, 7, 0.4, '#e2e5e9'); k.F(130.4, 15.5, 2.2, 1.5, red); k.text('HELP', 131.5, 16.3, 0.6, '#fff', '900'); k.ell(131.5, 18.4, 0.6, 0.6, '#2b2f36'); k.F(131.1, 20, 0.8, 0.3, '#59e37d');
    // Framed network map with a "you are here" dot.
    const mx = W - 50;
    k.rr(mx - 0.6, 14.4, 20.2, 9.2, 0.3, '#2b2f36'); k.F(mx, 15, 19, 8, '#fbfbf8');
    k.text('NETWORK MAP', mx + 9.5, 15.7, 0.7, '#1d2a44', '800');
    for (const [col, pts] of [[red, [[mx + 1.5, 22], [mx + 6, 18.5], [mx + 12, 18.5], [mx + 17.5, 16.6]]], [blue, [[mx + 1.5, 17], [mx + 7, 20], [mx + 17.5, 22.3]]], ['#21a36b', [[mx + 9.5, 16.4], [mx + 9.5, 22.6]]], ['#f5a623', [[mx + 2.5, 19.8], [mx + 17, 19.8]]]]) {
      k.ln(pts, col, 0.42); for (const [px, py] of pts) { k.ell(px, py, 0.42, 0.42, '#ffffff'); k.arc(px, py, 0.42, 0, 7, '#333', 0.08); }
    }
    k.ell(mx + 9.5, 18.5, 0.6, 0.6, red); k.arc(mx + 9.5, 18.5, 0.95, 0, 7, red, 0.12);
    // Terrazzo floor with a soft sheen.
    k.F(0, mid - 4, W, 1.4, k.lg(0, mid - 4, 0, mid - 2.6, [[0, '#d9d2c3'], [1, '#b7ae9c']]));
    for (let x = 0.4; x < W; x += 0.9) k.F(x, mid - 3.8 + ((x * 7) % 1) * 0.9, 0.15, 0.15, ((x * 13) % 3) < 1 ? '#8a8172' : '#efe9dc');
    k.F(0, mid - 4, W, 0.2, 'rgba(255,255,255,0.5)');
    // Slab between the levels, with a fascia.
    k.F(0, mid - 2.6, sx, 2.6, k.lg(0, mid - 2.6, 0, mid, [[0, '#5d636b'], [0.15, '#80868e'], [1, '#2e333a']]));
    // ---- platform ----
    // Vaulted tunnel: tiled wall curving into a dark ceiling, with a continuous light strip.
    k.F(0, mid, W, fl - mid, k.lg(0, mid, 0, fl, [[0, '#1d222a'], [0.1, '#3a424e'], [0.2, '#e8e6df'], [1, '#d4d0c6']]));
    tiles(k, 0, mid + 3.2, W, fl - mid - 6.2, '#ece9e1', '#bdb7aa', 1.6, 0.8);
    k.F(0, mid + 3.2, W, 0.6, k.lg(0, mid + 3.2, 0, mid + 3.8, [[0, 'rgba(20,24,30,0.5)'], [1, 'rgba(20,24,30,0)']]));
    k.F(0, mid + 0.9, W, 0.55, lit ? '#fff6d8' : '#8d9096');
    if (lit) for (let x = 6; x < W; x += 12) k.glow(x, mid + 2.2, 9, 'rgba(255,246,216,0.16)');
    k.F(0, fl - 4.2, W, 0.5, '#1f4d6b');                                                                         // dark tile skirting
    // Name boards and lit ad panels alternating along the wall.
    for (let x = 4, i = 0; x < sx - 44; x += 26, i++) {
      if (i % 2 === 0) {
        k.rr(x, mid + 4.2, 18, 4.2, 0.4, '#d8dce2'); k.rr(x + 0.4, mid + 4.6, 17.2, 3.4, 0.3, navy);
        k.ell(x + 2.4, mid + 6.3, 1.2, 1.2, '#fff'); k.ell(x + 2.4, mid + 6.3, 0.95, 0.95, red); k.text('M', x + 2.4, mid + 6.35, 1.2, '#fff', '900');
        k.text('SKYREACH', x + 10.4, mid + 6.35, 1.9, '#ffffff', '800');
      } else {
        const ad = ['#f5a623', '#2bb3a3', '#e85d75', '#7a6fd0'][(i >> 1) % 4];
        k.rr(x - 0.6, mid + 6.4, 19.2, 10.6, 0.4, '#9aa1ab'); k.rr(x - 0.2, mid + 6.8, 18.4, 9.8, 0.3, '#2b2f36');
        k.F(x + 0.2, mid + 7.2, 17.6, 9.0, k.lg(x, 0, x + 17.6, 0, [[0, shade(ad, 0.15)], [1, shade(ad, -0.15)]]));
        k.ell(x + 13, mid + 11.6, 3.2, 3.2, 'rgba(255,255,255,0.28)'); k.ell(x + 13, mid + 11.6, 1.8, 1.8, 'rgba(255,255,255,0.5)');
        k.F(x + 1.6, mid + 8.6, 8, 1.3, '#ffffff'); k.F(x + 1.6, mid + 10.6, 6, 0.7, 'rgba(255,255,255,0.75)'); k.F(x + 1.6, mid + 11.8, 5, 0.7, 'rgba(255,255,255,0.75)');
        k.rr(x + 1.6, mid + 13.6, 5, 1.5, 0.6, 'rgba(0,0,0,0.25)');
        if (lit) k.glow(x + 9, mid + 11.7, 12, 'rgba(255,255,255,0.08)');
      }
    }
    // Steel columns with a capital and a base.
    for (let x = 2; x < sx - 4; x += 26) {
      const cx = x + 20.4;
      if (cx > sx - 3) break;
      k.F(cx, mid + 1.4, 2.2, fl - mid - 4.4, k.lg(cx, 0, cx + 2.2, 0, [[0, '#5f6670'], [0.45, '#d5dae0'], [1, '#575d66']]));
      k.F(cx - 0.4, mid + 1.4, 3.0, 0.8, '#8a919b'); k.F(cx - 0.4, fl - 3.6, 3.0, 0.6, '#6a7078');
    }
    // Benches and bins.
    for (let x = 14; x < sx - 20; x += 52) {
      k.rr(x, fl - 6.4, 10, 0.9, 0.35, k.lg(0, fl - 6.4, 0, fl - 5.5, [[0, '#c98b4a'], [1, '#8a5a2e']]));
      k.rr(x, fl - 8.2, 10, 0.8, 0.35, '#a8723c');
      for (const lx of [x + 1, x + 8.4]) k.F(lx, fl - 8, 0.5, 4.4, '#3a3f46');
      k.rr(x + 12, fl - 7, 2.2, 3.4, 0.3, '#3a3f46'); k.F(x + 12.2, fl - 6.6, 1.8, 0.4, '#59e37d');
    }
    // Next-train LED sign hanging from the vault.
    k.F(sx - 30, mid + 1.4, 0.25, 2.2, '#3a3f46'); k.F(sx - 19.5, mid + 1.4, 0.25, 2.2, '#3a3f46');
    k.rr(sx - 32, mid + 3.6, 15, 2.6, 0.3, '#07090c'); k.text('Next train  2 min', sx - 24.5, mid + 4.95, 1.0, '#ffb02e', '700', 'ui-monospace, Menlo, monospace');
    // Stairs down to the platform with a glass balustrade and a steel handrail.
    k.P([[sx, mid - 2.8], [sx + 4.4, mid - 2.8], [sx + 16.4, fl - 0.2], [sx + 12, fl - 0.2]], '#6c727b');
    for (let i = 0; i <= 12; i++) { const t2 = i / 12, y2 = mid - 2.8 + t2 * (fl - mid + 2.6); k.F(sx + t2 * 12, y2, 4.4, 0.42, '#c3c8cf'); k.F(sx + t2 * 12, y2 + 0.42, 4.4, 0.18, '#f2c230'); }
    k.P([[sx - 0.4, mid - 6.4], [sx + 0.4, mid - 6.4], [sx + 12.4, fl - 4.4], [sx + 11.6, fl - 4.4], [sx + 11.6, fl - 0.4], [sx - 0.4, mid - 2.6]], 'rgba(190,225,250,0.28)');
    k.ln([[sx - 0.4, mid - 6.4], [sx + 12, fl - 4.4]], '#d9dde2', 0.35); k.ln([[sx - 0.4, mid - 6.4], [sx + 12, fl - 4.4]], 'rgba(0,0,0,0.3)', 0.1);
    // Platform edge: concrete with a yellow tactile strip and a white safety line, then the platform face.
    k.F(0, fl - 3.6, W, 0.9, k.lg(0, fl - 3.6, 0, fl - 2.7, [[0, '#b9b4aa'], [1, '#9b968c']]));
    k.F(0, fl - 3.3, W, 0.55, '#f2c230'); for (let x = 0.4; x < W; x += 0.9) k.ell(x, fl - 3.02, 0.17, 0.17, '#c9a227');
    k.F(0, fl - 2.7, W, 0.25, '#ffffff'); k.F(0, fl - 2.45, W, 0.3, '#5a5f66');
    // Slab track in a pit: concrete trough, sleepers, polished rails and a covered third rail.
    k.F(0, fl - 2.15, W, 2.15, k.lg(0, fl - 2.15, 0, fl, [[0, '#121418'], [1, '#262a31']]));
    for (let x = 0.3; x < W; x += 2.2) k.F(x, fl - 1.25, 1.3, 1.25, k.lg(0, fl - 1.25, 0, fl, [[0, '#6b6f75'], [1, '#45484d']]));
    k.F(0, fl - 1.5, W, 0.4, '#8f969f'); k.F(0, fl - 1.5, W, 0.12, '#e6eaee');
    k.F(0, fl - 0.65, W, 0.35, '#7d848d'); k.F(0, fl - 0.65, W, 0.1, '#d5dae0');
    k.F(0, fl - 2.0, W, 0.35, '#e8b923'); k.F(0, fl - 1.65, W, 0.12, '#7a6418');                                 // third-rail cover
    k.F(0, fl, W, 1.5, '#24282f'); k.F(0, HH - 2, W, 2, '#2d3038');
  },
  mailroom(p, W, o) {
    // Mailroom & shipping: rows of brass-numbered mailboxes on the left (four, plus one per upgrade), a parcel
    // counter with a scale, shelves of packages, a cart and a SHIPPING sign.
    const k = kit(p), rnd = o.rnd, rows = 4 + Math.min(5, o.mailLv || 0);
    shell(p, W, '#e9e6df', { floor: '#6b7480', wainscot: false });
    k.rr(43, 5.4, 24, 3, 0.3, '#1d3557'); k.text('MAIL & SHIPPING', 55, 6.95, 1.5, '#ffffff', '800');   // above the counter, clear of the mailbox rows
    // Mailbox wall: each row is a strip of small doors with brass numbers and keyholes.
    const mx = 3, mw = 36, rh = 2.05, top = 22.4 - rows * rh;
    k.F(mx - 0.6, top - 0.6, mw + 1.2, rows * rh + 1.2, '#7a5236');
    for (let r2 = 0; r2 < rows; r2++) {
      const y = top + r2 * rh;
      for (let c2 = 0; c2 < 9; c2++) {
        const x = mx + c2 * (mw / 9);
        k.rr(x + 0.15, y + 0.15, mw / 9 - 0.3, rh - 0.3, 0.15, k.lg(x, y, x, y + rh, [[0, '#d9c49a'], [1, '#b8a070']]));
        k.F(x + 0.5, y + 0.45, 1.1, 0.3, '#5a4630'); k.ell(x + mw / 9 - 0.9, y + rh / 2, 0.22, 0.22, '#3a2a1a');
      }
    }
    k.F(mx - 0.6, 22.4 + 0.6, mw + 1.2, 1.5, '#5a3a24');
    // Parcel counter with a scale and a label printer, shelves of boxes, and a hand cart.
    const cx = 44;
    counterRich(k, cx, 22, '#2f6fe4', '#eef1f4');
    k.rr(cx + 2, 14.2, 4.6, 1.4, 0.2, '#9aa1ab'); k.F(cx + 2.6, 13.6, 3.4, 0.6, '#cfd5dc'); k.F(cx + 3, 14.5, 1.6, 0.7, o.lit ? '#9be37d' : '#2e6b3c');
    k.rr(cx + 9, 13.6, 3.4, 2, 0.3, '#2b2f36'); k.F(cx + 9.6, 15.4, 2.2, 0.4, '#ffffff');
    k.P([[cx + 15, 15.6], [cx + 20, 15.6], [cx + 20, 12.4], [cx + 15, 12.4]], '#c8a06a'); k.F(cx + 15, 13.6, 5, 0.4, '#e8c060');
    const sx = W - 30;
    for (const sy of [8, 12.5]) {
      shelfBoard(k, sx, sy, 26, '#8a6a4a');
      for (let x = sx + 0.6; x < sx + 25; x += 3.2) { const bw = 2.4 + rnd.next() * 0.6, bh = 2 + rnd.next() * 1.6; k.rr(x, sy - bh, bw, bh, 0.15, rnd.pick(['#c8a06a', '#b8915a', '#d4b07a'])); k.F(x, sy - bh * 0.55, bw, 0.25, '#e8c060'); k.F(x + 0.4, sy - bh + 0.4, 1, 0.6, '#ffffff'); }
    }
    k.F(W - 8, 12, 0.5, 12, '#5d646d'); k.F(W - 8, 23.6, 5, 0.5, '#5d646d'); k.ell(W - 7, 24.2, 0.6, 0.6, '#222'); k.ell(W - 3.6, 24.2, 0.6, 0.6, '#222');
    for (let b = 0; b < 3; b++) k.rr(W - 7.4, 23.6 - (b + 1) * 2.6, 4, 2.4, 0.15, ['#c8a06a', '#b8915a', '#d4b07a'][b]);
  },
  apartment(p, W, o) {
    const k = kit(p), rnd = o.rnd, loft = (o.look ?? 0) % 2 === 1;
    if (!loft) {
      // Cozy: painted walls, oak floor, a sofa and TV, a kitchenette with a fridge, a reading lamp and a bookshelf.
      const wall = ['#f1dfc4', '#e4d3ec', '#d6e8d4', '#dfe6f1'][((o.look ?? 0) >> 1) % 4];
      shell(p, W, wall, { floor: '#a87a52' });
      cityWindow(k, 40, 4.5, 12, 10, o.night, '#f4f1ea', 21);
      if (!o.leased) return;
      k.ell(16, 24.3, 13, 0.6, rnd.pick(['#c96b4a', '#5d7fb0', '#7a6fd0']));                                          // rug
      k.rr(4, 15.8, 22, 4, 1.2, k.lg(0, 15.8, 0, 19.8, [[0, '#6f8fc0'], [1, '#4d6c99']]));                             // sofa
      k.rr(3.4, 19, 23.2, 5, 1.2, k.lg(0, 19, 0, 24, [[0, '#7f9fd0'], [1, '#56759f']]));
      k.rr(2.4, 17.6, 2.6, 6.4, 1, '#4d6c99'); k.rr(25, 17.6, 2.6, 6.4, 1, '#4d6c99');
      k.rr(7, 16.6, 3.6, 2.6, 1, '#e8c35a'); k.rr(19, 16.6, 3.6, 2.6, 1, '#f2efe8');
      painting(k, 7, 6.5, 12, 6.5, rnd);
      k.rr(29, 20.5, 10, 4, 0.3, '#5e4630'); monitor(k, 29.6, 13.6, 8.8, 5, o.lit, '#4f86d8');                         // TV on a console
      k.ln([[41.5, 24.4], [41.5, 11.8]], '#2b2b2b', 0.25); k.P([[39.8, 11.8], [43.2, 11.8], [42.6, 9.8], [40.4, 9.8]], '#f2e6c8');
      if (o.lit) k.glow(41.5, 11, 5, 'rgba(255,214,140,0.35)');
      // Kitchenette and fridge.
      const kx = W - 32;
      k.rr(kx, 3.8, 15, 4, 0.3, '#f4f1ea'); for (const cx of [kx + 3, kx + 8, kx + 12]) k.F(cx, 6.6, 1, 0.25, '#9aa3ad');
      tiles(k, kx, 7.8, 15, 7.8, '#f4f8fa', '#cfdbe0', 1.5, 1.5, false);
      counterRich(k, kx, 15, '#cfd6dc', '#8a6a4a');
      k.F(kx + 2, 15.2, 4, 0.4, '#9aa3ad'); k.ln([[kx + 4, 15.2], [kx + 4, 13], [kx + 5, 13]], '#9aa3ad', 0.25); k.rr(kx + 9, 13.4, 3, 2.2, 0.4, '#c0392b');
      k.rr(W - 15, 7.4, 7, 17.1, 0.6, k.lg(W - 15, 0, W - 8, 0, [[0, '#e9eef2'], [0.5, '#ffffff'], [1, '#c9d0d6']]));
      k.F(W - 15, 13.6, 7, 0.2, '#b8c0c6'); k.F(W - 9, 9.2, 0.4, 3.6, '#9aa3ad'); k.F(W - 9, 15.4, 0.4, 4.6, '#9aa3ad');
      const bx = W - 7;
      k.F(bx, 6, 6, 18.5, k.lg(bx, 0, bx + 6, 0, [[0, '#6b4a30'], [1, '#4a3020']]));
      for (const sy of [10.5, 15, 19.5, 24]) { bookRow(k, bx + 0.4, sy, 5.2, 3.6, rnd, ['#8a3b2e', '#2e5a8a', '#c9a24a', '#3d6b3d', '#d9c7a0']); shelfBoard(k, bx + 0.3, sy, 5.4, '#7a5236'); }
      return;
    }
    // Modern loft: exposed brick, steel-framed window, a grey sectional, a dining table under pendants, an island.
    shell(p, W, '#e8e4dc', { floor: '#6b5a48', wainscot: false });
    tiles(k, 0, 3, 34, 21.5, '#b05a3c', '#8a4630', 2.4, 1.1);
    k.F(36, 3.8, 22, 11.4, '#2b2f36'); cityWindow(k, 37, 4.6, 9.5, 9.8, o.night, '#2b2f36', 33); cityWindow(k, 47.5, 4.6, 9.5, 9.8, o.night, '#2b2f36', 41);
    if (!o.leased) return;
    k.rr(3, 16.4, 26, 3.6, 1, k.lg(0, 16.4, 0, 20, [[0, '#8a9096'], [1, '#6a7076']]));
    k.rr(2.4, 19.4, 27.2, 4.6, 1, k.lg(0, 19.4, 0, 24, [[0, '#9aa0a6'], [1, '#6f767c']]));
    k.rr(1.6, 18, 2.6, 6, 1, '#6a7076'); for (let c2 = 0; c2 < 3; c2++) k.rr(5 + c2 * 7.5, 17.2, 3.6, 2.6, 1, ['#f5a623', '#2bb3a3', '#f2efe8'][c2]);
    k.ell(16, 22.6, 4.5, 0.4, '#3a3d44'); k.F(15.7, 23, 0.6, 1.5, '#3a3d44'); mug(k, 14.6, 22.2, '#f5f5f5', 0.7);
    plant(p, 30, 24.5, true);
    // Dining table and chairs under pendants.
    const dx = 38;
    pendant2(k, dx + 5, 8.6, '#2b2f36', o.lit); pendant2(k, dx + 12, 8.6, '#2b2f36', o.lit);
    deskTop(k, dx, 19, 17, '#8a5a3a', 1);
    k.F(dx + 1.5, 20, 0.6, 4.5, '#2b2b2b'); k.F(dx + 15, 20, 0.6, 4.5, '#2b2b2b');
    for (const cx of [dx - 2.6, dx + 17.4]) { k.rr(cx, 15.2, 1, 5.6, 0.4, '#2b2b2b'); k.rr(cx + (cx < dx ? 0 : -1.2), 20.6, 2.2, 0.7, 0.3, '#2b2b2b'); k.F(cx + 0.4, 21.3, 0.3, 3.2, '#2b2b2b'); }
    // Kitchen island with stools, and open shelving.
    const ix = W - 26;
    shelfBoard(k, ix, 8, 22, '#2b2b2b'); for (let x = ix + 1; x < ix + 21; x += 2.6) mug(k, x, 8, rnd.pick(['#f5f5f5', '#2bb3a3', '#c96b4a']), 1);
    shelfBoard(k, ix, 12, 22, '#2b2b2b'); for (let x = ix + 1; x < ix + 20; x += 3.2) bottle(k, x, 12, 3, rnd.pick(['#2f5d3a', '#c9a24a', '#9fd0f5']));
    k.F(ix, 17.4, 22, 1.2, k.lg(0, 17.4, 0, 18.6, [[0, '#f4f1ea'], [1, '#c9c2b4']])); k.F(ix + 0.6, 18.6, 20.8, 5.9, k.lg(0, 18.6, 0, 24.5, [[0, '#3a3d44'], [1, '#26282d']]));
    for (const sx2 of [ix + 4, ix + 11, ix + 18]) stool(k, sx2, '#c96b4a', '#2b2b2b');
  },

  condo(p, W, o) {
    const k = kit(p), rnd = o.rnd, modern = (o.look ?? 0) % 2 === 1;
    if (!modern) {
      // Classic luxury: cream panelled walls, dark oak floor, tall windows, a chesterfield, a dining table under a
      // chandelier, a sideboard with art above.
      shell(p, W, '#f3ead8', { floor: '#5a3c26' });
      for (let x = 2; x < W - 4; x += 10) { k.ln([[x, 4], [x + 8, 4], [x + 8, 14], [x, 14], [x, 4]], 'rgba(160,130,90,0.35)', 0.12); }
      cityWindow(k, 30, 4, 10, 11.5, o.night, '#e8e2d4', 51); cityWindow(k, 44, 4, 10, 11.5, o.night, '#e8e2d4', 57);
      if (!o.leased) return;
      k.ell(15, 24.3, 14, 0.6, '#7a2e34');
      k.rr(3, 15.6, 24, 4.2, 1, k.lg(0, 15.6, 0, 19.8, [[0, '#6b3a24'], [1, '#4a2616']]));
      for (let bx2 = 5; bx2 < 26; bx2 += 2.2) k.ell(bx2, 17.4, 0.16, 0.16, '#2e1408');
      k.rr(2.2, 19.2, 25.6, 4.8, 1.2, k.lg(0, 19.2, 0, 24, [[0, '#7a4428'], [1, '#4e2a18']]));
      k.rr(1.4, 17, 3, 7, 1.4, '#5a3020'); k.rr(25.6, 17, 3, 7, 1.4, '#5a3020');
      k.rr(8, 16.8, 3.4, 2.6, 0.9, '#c9a24a'); k.rr(18.6, 16.8, 3.4, 2.6, 0.9, '#2f4a3a');
      painting(k, 7, 5.5, 14, 8, rnd);
      chandelier(p, W - 22, o.lit);
      const tx = W - 33;
      deskTop(k, tx, 18.6, 22, '#4a2e1d', 1.2); k.F(tx + 2, 19.8, 1, 4.7, '#3a2418'); k.F(tx + 19, 19.8, 1, 4.7, '#3a2418');
      for (const cx of [tx + 3.5, tx + 9.5, tx + 15.5]) k.rr(cx - 1.2, 14.4, 2.4, 4.2, 0.8, '#7a2e34');
      bottle(k, tx + 11, 18.6, 3, '#5a1e2a'); k.ell(tx + 7, 18.4, 0.6, 0.25, 'rgba(220,235,255,0.8)');
      k.rr(W - 8, 13, 6, 11.5, 0.4, k.lg(W - 8, 0, W - 2, 0, [[0, '#2a2a30'], [1, '#141418']]));              // wine fridge
      k.F(W - 7.4, 13.6, 4.8, 9, o.lit ? 'rgba(120,180,255,0.25)' : 'rgba(80,90,110,0.3)');
      for (let y = 14.6; y < 22.6; y += 1.6) for (let x = W - 7; x < W - 3; x += 1.4) k.ell(x, y, 0.45, 0.45, '#5a1e2a');
      return;
    }
    // Contemporary: soft grey walls, pale floor, a full-height glass wall, a linear fireplace, a modular sofa,
    // a marble island with bar stools, abstract art.
    shell(p, W, '#e7e8ea', { floor: '#c9b8a0', wainscot: false });
    k.F(3, 3.6, 30, 20.4, '#3a3f48'); cityWindow(k, 3.8, 4.4, 28.4, 18.6, o.night, '#3a3f48', 63);
    for (const mx of [13.3, 22.8]) k.F(mx, 4.4, 0.4, 18.6, '#3a3f48');
    if (!o.leased) return;
    k.rr(35, 10.6, 20, 5, 0.3, '#2b2b2b'); k.F(36, 12, 18, 2.4, '#111');
    if (o.lit || o.night) { k.F(36.4, 12.8, 17.2, 1.4, k.lg(0, 12.8, 0, 14.2, [[0, '#ffd23f'], [1, '#ff7a1a']])); k.glow(45, 13.4, 7, 'rgba(255,150,60,0.3)'); }
    k.F(38, 4.6, 14, 4.8, '#ffffff'); k.ell(42, 7, 2.6, 1.8, '#e85d75'); k.ell(46.5, 6.4, 2, 1.4, '#2bb3a3'); k.F(48.5, 5.2, 2.4, 3.6, '#f5a623');
    k.rr(34, 18.4, 22, 2.4, 0.6, '#d9d6cf'); k.rr(33.4, 20.4, 23.2, 3.8, 0.8, '#e8e5de'); k.rr(35, 17, 4, 2.6, 0.9, '#9aa0a6'); k.rr(50, 17, 4, 2.6, 0.9, '#c96b4a');
    k.F(34.4, 24.2, 0.6, 0.3, '#2b2b2b'); k.F(55.6, 24.2, 0.6, 0.3, '#2b2b2b');
    const ix = W - 30;
    k.F(ix, 16.8, 26, 1.4, k.lg(ix, 0, ix + 26, 0, [[0, '#f4f4f2'], [0.5, '#ffffff'], [1, '#dcdcda']]));
    for (let i = 0; i < 4; i++) k.ln([[ix + 2 + i * 6, 16.9], [ix + 5 + i * 6, 18]], 'rgba(150,150,160,0.35)', 0.08);
    k.F(ix + 0.6, 18.2, 24.8, 6.3, k.lg(0, 18.2, 0, 24.5, [[0, '#ffffff'], [1, '#d8d8d6']]));
    for (const sx2 of [ix + 5, ix + 13, ix + 21]) stool(k, sx2, '#2b2b2b', '#9aa1ab');
    pendant2(k, ix + 7, 7.4, '#c9a24a', o.lit); pendant2(k, ix + 19, 7.4, '#c9a24a', o.lit);
    plant(p, W - 4, 24.5);
  },
  bank(p, W, o) {
    // A bank hall: marble walls and columns, a teller counter with glass screens, a round vault door, an ATM,
    // a queue rope and the BANK name in brass.
    const k = kit(p);
    shell(p, W, '#e9e3d6', { floor: '#3a4150', wainscot: false });
    for (let i = 0; i < 14; i++) k.ln([[(i * 23) % W, 4 + (i * 7) % 12], [(i * 23) % W + 4, 6 + (i * 7) % 12], [(i * 23) % W + 7, 5 + (i * 7) % 12]], 'rgba(150,140,120,0.18)', 0.1);
    k.F(0, 15.6, W, 8.9, k.lg(0, 15.6, 0, 24.5, [[0, '#2a3a5a'], [1, '#1d2a44']])); k.F(0, 15.3, W, 0.4, '#c9a24a');
    for (const cx of [3, W - 6]) { k.F(cx, 3, 3, 21.5, k.lg(cx, 0, cx + 3, 0, [[0, '#cfc6b4'], [0.4, '#f4efe4'], [1, '#bfb49c']])); k.F(cx - 0.4, 3, 3.8, 1, '#d9cdb4'); k.F(cx - 0.4, 23.5, 3.8, 1, '#d9cdb4'); }
    k.rr(W / 2 - 9, 3.4, 18, 3.6, 0.3, '#1d2a44'); k.text('BANK', W / 2, 5.3, 2.6, '#e3c27a', '800', 'Georgia, serif');
    // Vault door.
    const vx = 15, vy = 10.5;
    k.ell(vx, vy, 4.6, 4.6, k.lg(vx - 4.6, vy - 4.6, vx + 4.6, vy + 4.6, [[0, '#d9dee4'], [1, '#7f868f']])); k.ell(vx, vy, 3.6, 3.6, '#9aa1ab');
    for (let s2 = 0; s2 < 6; s2++) k.ln([[vx, vy], [vx + Math.cos(s2 * 1.05) * 2.6, vy + Math.sin(s2 * 1.05) * 2.6]], '#5d646d', 0.35);
    k.ell(vx, vy, 0.9, 0.9, '#c9a24a'); for (let b = 0; b < 8; b++) k.ell(vx + Math.cos(b * 0.785) * 4.1, vy + Math.sin(b * 0.785) * 4.1, 0.25, 0.25, '#5d646d');
    // Teller counter with glass screens and three windows.
    const tx = 24, tw = W - 38;
    counterRich(k, tx, tw, '#5a3a24', '#e8e2d4');
    for (let i = 0; i < 3; i++) { const gx = tx + 1 + i * (tw - 2) / 3; k.F(gx, 9.2, (tw - 2) / 3 - 0.6, 6.4, 'rgba(200,225,245,0.35)'); k.F(gx, 9.2, (tw - 2) / 3 - 0.6, 0.3, '#c9a24a'); k.F(gx + 1, 9.6, 1, 5.6, 'rgba(255,255,255,0.3)'); k.text(String(i + 1), gx + ((tw - 2) / 3 - 0.6) / 2, 8.4, 1.2, '#1d2a44', '800'); }
    // ATM by the door, and a queue rope on brass posts.
    k.rr(W - 12, 11, 5, 13.5, 0.4, k.lg(W - 12, 0, W - 7, 0, [[0, '#3a4150'], [1, '#262c38']])); k.F(W - 11.2, 12.2, 3.4, 2.6, o.lit ? '#6fb3ff' : '#2a3a52'); k.F(W - 11.2, 15.6, 3.4, 1.6, '#1a1e27'); k.F(W - 10.4, 18.2, 1.8, 0.4, '#c9a24a');
    for (const px of [4, 9, 14, 19]) { k.F(px, 19.5, 0.4, 5, '#c9a24a'); k.ell(px + 0.2, 19.5, 0.5, 0.5, '#e3c27a'); }
    k.ln([[4.2, 20.2], [6.6, 21.4], [9.2, 20.2], [11.6, 21.4], [14.2, 20.2], [16.6, 21.4], [19.2, 20.2]], '#8a1a22', 0.35);
  },
  printshop(p, W, o) {
    // Print & copy centre: big multifunction copiers, a wide-format printer, a service counter, paper stock
    // on shelves and sample posters on the wall.
    const k = kit(p), rnd = o.rnd;
    shell(p, W, '#eef1f4', { floor: '#5d6b78', wainscot: false });
    k.F(0, 3, W, 0.7, '#e63946'); k.F(0, 3.7, W, 0.3, '#2f6fe4');
    k.rr(W / 2 - 14, 4.6, 28, 3.6, 0.4, '#1d2a44'); k.text('PRINT & COPY', W / 2, 6.5, 2.1, '#ffffff', '800');
    // Sample posters.
    for (let i = 0; i < 3; i++) { const px = 4 + i * 8; k.F(px, 9.5, 6, 7.5, '#ffffff'); k.F(px + 0.5, 10, 5, 4, ['#f5a623', '#2bb3a3', '#e85d75'][i]); k.F(px + 0.5, 14.6, 4, 0.4, '#3a3f48'); k.F(px + 0.5, 15.4, 3, 0.4, '#9aa1ab'); }
    // Copiers.
    for (const cx of [4, 15]) {
      k.rr(cx, 15.5, 9, 9, 0.5, k.lg(cx, 0, cx + 9, 0, [[0, '#d9dee4'], [0.5, '#f4f6f8'], [1, '#b8bec6']]));
      k.F(cx + 0.5, 14.2, 8, 1.4, '#c9ced6'); k.F(cx + 1, 13.6, 4, 0.7, '#ffffff');                 // document feeder and a sheet
      k.F(cx + 6, 16.4, 2.4, 1.4, o.lit ? '#79c7ff' : '#3a4558'); k.ell(cx + 6.6, 18.6, 0.35, 0.35, '#21a36b');
      for (let d = 0; d < 3; d++) k.F(cx + 0.8, 19.2 + d * 1.7, 7.4, 1.3, '#cfd5dc');
      k.F(cx - 1.4, 17, 1.6, 0.4, '#ffffff');
    }
    // Wide-format printer with a long poster coming out.
    const wx = 28;
    k.rr(wx, 16.5, 18, 3.4, 0.5, '#3a4150'); k.F(wx + 1, 17.4, 16, 0.6, '#1a1e27'); k.F(wx + 1.6, 19.9, 0.6, 4.6, '#555'); k.F(wx + 15.8, 19.9, 0.6, 4.6, '#555');
    k.F(wx + 3, 19.9, 12, 3.4, k.lg(wx + 3, 0, wx + 15, 0, [[0, '#9fd8cf'], [0.5, '#f7d77a'], [1, '#e85d75']]));
    // Service counter with a paper cutter, and shelves of paper reams.
    counterRich(k, W - 26, 13, '#2f6fe4', '#eef1f4');
    k.F(W - 24, 14.8, 5, 0.8, '#3a3f48'); k.ln([[W - 24, 14.8], [W - 20, 13.2]], '#9aa1ab', 0.25);
    shelfBoard(k, W - 12, 11, 10, '#8a6a4a'); shelfBoard(k, W - 12, 15, 10, '#8a6a4a');
    for (const sy of [11, 15]) for (let x = W - 11.5; x < W - 2.8; x += 2.2) k.rr(x, sy - 1.6, 2, 1.6, 0.15, rnd.pick(['#ffffff', '#f7d77a', '#cde8f6', '#f6d9e3']));
  },
  clinic(p, W, o) {
    // Waiting lobby and reception on the left, the red-cross panel, then private patient bays behind frosted
    // glass on the right: one bay, or two once the clinic is upgraded.
    const k = kit(p);
    shell(p, W, '#f4f8fb', { floor: '#cfdde6', wainscot: false });
    k.F(0, 17.4, W, 0.7, '#9fd8cf');
    ceilingPanels(k, W, o.lit, 18, 8);
    // Waiting chairs, a plant and a magazine rack.
    for (let i = 0; i < 4; i++) { const cx = 3 + i * 4.6; k.rr(cx, 19.6, 3.6, 1.4, 0.5, '#2bb3a3'); k.rr(cx, 16.4, 0.9, 3.6, 0.4, '#1f8a7d'); k.F(cx + 0.4, 21, 0.35, 3.5, '#666'); k.F(cx + 2.8, 21, 0.35, 3.5, '#666'); }
    plant(p, 22, 24.5);
    k.rr(3, 8, 5, 6, 0.3, '#e8e2d8'); for (let i = 0; i < 3; i++) k.rr(3.6 + i * 1.5, 8.8, 1.1, 4.4, 0.15, ['#e07a2f', '#2f6fe4', '#21a36b'][i]);
    // Reception desk and sign.
    k.rr(30, 17, 16, 7.5, 0.4, k.lg(30, 0, 46, 0, [[0, '#e9eef2'], [0.5, '#ffffff'], [1, '#cfd8de']])); k.F(30, 17, 16, 0.6, '#ffffff'); k.F(31, 19.6, 14, 0.3, '#9fd8cf');
    monitor(k, 33.4, 13.8, 3.2, 2.2, o.lit, '#4f9ad8');
    k.rr(31, 5, 14, 3.6, 0.4, '#2bb3a3'); k.text('RECEPTION', 38, 6.9, 1.3, '#ffffff', '800');
    // Red-cross panel and a sanitiser station.
    const up = !!o.look2, cx = up ? 53 : W / 2;
    k.rr(cx - 7, 3.5, 14, 12, 0.6, '#ffffff'); k.F(cx - 7, 15, 14, 0.5, 'rgba(0,0,0,0.08)');
    k.rr(cx - 1.8, 4.8, 3.6, 9.4, 0.3, '#d94b4b'); k.rr(cx - 5.7, 7.7, 11.4, 3.6, 0.3, '#d94b4b'); k.F(cx - 1.8, 4.8, 3.6, 0.4, '#ef7a7a');
    k.rr(cx - 1.5, 18.5, 3, 4, 0.4, '#e9eef2'); k.F(cx - 0.4, 22.5, 0.8, 2, '#9aa3ad'); k.F(cx - 0.6, 19.2, 1.2, 1, '#2f6fe4');
    // Patient bays: frosted partition with a door, a hospital bed, IV stand, heart monitor and privacy curtain.
    const bay = (px, bw) => {
      k.F(px, 2.5, 1, 21.5, '#9aa3ad');
      k.F(px + 1, 2.5, 5, 21.5, 'rgba(190,220,235,0.55)'); for (let y = 4; y < 23; y += 3) k.F(px + 1, y, 5, 0.35, 'rgba(255,255,255,0.5)');
      k.rr(px + 6.4, 7, 5.6, 17.5, 0.3, '#c9d6de'); k.rr(px + 10.6, 15, 0.6, 1.4, 0.2, '#7a8a96');
      k.F(px + 12.4, 2.5, bw - 12.4, 21.5, 'rgba(232,242,248,0.6)');
      const bx = px + bw - 19;
      k.rr(bx, 17, 16, 2.2, 0.4, '#e9eef2'); k.rr(bx + 0.4, 15.2, 15.2, 2.2, 0.6, '#8fb8e0'); k.rr(bx + 11.6, 14, 4, 2.4, 1, '#ffffff');
      k.F(bx + 1, 19.2, 0.7, 5.3, '#8a9aa0'); k.F(bx + 14.2, 19.2, 0.7, 5.3, '#8a9aa0'); k.rr(bx - 1, 13, 1.4, 6.5, 0.4, '#d6dde3');
      k.F(bx - 3.6, 5.5, 0.45, 19, '#9aa3ad'); k.rr(bx - 5, 5, 3, 4, 0.6, 'rgba(200,230,250,0.85)'); k.F(bx - 3.7, 9, 0.25, 6, '#cfe8f7');
      k.rr(px + bw - 6, 6, 5, 4.5, 0.3, '#2b2f3a'); k.F(px + bw - 5.6, 6.4, 4.2, 3.6, '#10231a');
      k.ln([[px + bw - 5.4, 8.2], [px + bw - 4.2, 8.2], [px + bw - 3.8, 6.8], [px + bw - 3.4, 9.2], [px + bw - 3, 8.2], [px + bw - 1.6, 8.2]], '#59e37d', 0.2);
      k.F(px + 13, 2.5, bw - 13, 0.4, '#9aa3ad');
      for (let i = 0; i < 4; i++) k.F(px + 13 + i * 0.9, 2.9, 0.7, 21, i % 2 ? 'rgba(159,216,207,0.8)' : 'rgba(127,196,186,0.8)');
    };
    if (up) { bay(W - 82, 41); bay(W - 41, 41); }
    else bay(W - 44, 44);
  },
  studio(p, W, o) {
    // Compact studio: one window, a sofa bed with a throw, a kitchenette with a fridge, a bistro table and a plant.
    const k = kit(p), rnd = o.rnd;
    const wall = rnd.pick(['#f3e2c7', '#e9d6f0', '#d9ecd9', '#dbe7f3']);
    shell(p, W, wall, { floor: '#a87a52' });
    cityWindow(k, 4, 4.5, 11, 9.5, o.night, '#f0f0f0', 11);
    if (!o.leased) return;
    // Sofa bed.
    k.rr(3, 16.4, 17, 3.4, 1, k.lg(0, 16.4, 0, 19.8, [[0, '#6f8fc0'], [1, '#4d6c99']]));
    k.rr(2.4, 19.2, 18.2, 4.6, 1, k.lg(0, 19.2, 0, 23.8, [[0, '#7f9fd0'], [1, '#56759f']]));
    k.rr(1.6, 18, 2.4, 5.8, 1, '#4d6c99'); k.rr(19, 18, 2.4, 5.8, 1, '#4d6c99');
    k.rr(5, 17.2, 3.4, 2.4, 0.9, '#e8c35a'); k.P([[12, 19.2], [18.4, 19.2], [17.6, 23.4], [13.4, 23.4]], '#c96b4a');
    // Kitchenette: counter, sink, hob, wall cabinets and a fridge.
    const kx = W - 26;
    k.rr(kx, 3.8, 12, 4, 0.3, '#eef1f4'); k.F(kx + 6, 3.8, 0.15, 4, '#c9ced6'); k.F(kx + 2.6, 6.8, 0.8, 0.25, '#9aa3ad'); k.F(kx + 8.6, 6.8, 0.8, 0.25, '#9aa3ad');
    tiles(k, kx, 7.8, 12, 7.8, '#f4f8fa', '#cfdbe0', 1.5, 1.5, false);
    counterRich(k, kx, 12, '#cfd6dc', '#8a6a4a');
    k.F(kx + 1.5, 15.2, 3.6, 0.4, '#9aa3ad'); k.ln([[kx + 3.3, 15.2], [kx + 3.3, 13.2], [kx + 4.2, 13.2]], '#9aa3ad', 0.25);
    for (const hx of [kx + 7.6, kx + 10]) k.ell(hx, 15.4, 0.9, 0.25, '#2b2b2b');
    k.rr(W - 13, 7.4, 6.4, 17.1, 0.6, k.lg(W - 13, 0, W - 6.6, 0, [[0, '#e9eef2'], [0.5, '#ffffff'], [1, '#c9d0d6']]));
    k.F(W - 13, 13.4, 6.4, 0.2, '#b8c0c6'); k.F(W - 7.6, 9, 0.4, 3.4, '#9aa3ad'); k.F(W - 7.6, 15, 0.4, 4.4, '#9aa3ad');
    // Bistro table with two chairs, a pendant and a plant.
    pendant2(k, 27, 1.5, '#c96b4a', o.lit);
    k.ell(27, 18.6, 3, 0.4, '#8a6a4a'); k.F(26.7, 19, 0.6, 5.4, '#4a3a2a'); k.ell(27, 24.3, 1.6, 0.25, '#4a3a2a');
    mug(k, 26, 18.4, '#f5f5f5', 0.8);
    plant(p, W - 5, 24.5);
    if (o.lit) k.glow(27, 6, 6, 'rgba(255,214,140,0.2)');
  },
  conference(p, W, o) {
    if ((o.look ?? 0) % 2 === 1) return ROOM_ART.huddle(p, W, o);
    // Compact meeting room: a city window, slatted acoustic panels with a presentation screen, and a boardroom
    // table with chairs, under pendant lights.
    const k = kit(p), fl = 24.5;
    shell(p, W, '#e7e4dc', { floor: '#4a5266', wainscot: false, texture: false });
    cityWindow(k, 3, 4, 13, 10, o.night, '#3a3f48', 7);
    const ax = 22;
    k.F(ax, 3, W - ax - 2, 12.5, '#8a6a4a');
    for (let x = ax + 0.5; x < W - 2.4; x += 1.3) k.F(x, 3, 0.75, 12.5, k.lg(x, 0, x + 0.75, 0, [[0, '#b08a60'], [1, '#7a5a3a']]));
    const sx = ax + 4, sw = W - ax - 10;
    k.rr(sx - 0.5, 4.6, sw + 1, 8.4, 0.3, '#111318');
    k.F(sx, 5.1, sw, 7.4, o.lit ? k.lg(sx, 5, sx + sw, 12.5, [[0, '#f4f7fb'], [1, '#dfe7f1']]) : '#2a3240');
    if (o.lit) { for (let b = 0; b < 4; b++) { const bh = 1.5 + b * 1.2; k.F(sx + 2 + b * (sw - 4) / 4, 11.6 - bh, (sw - 4) / 4 - 1.2, bh, ['#2f6fe4', '#21a36b', '#f5a623', '#e85d75'][b]); } k.ln([[sx + 2, 10], [sx + sw * 0.5, 8.4], [sx + sw - 2, 6.4]], '#1d3557', 0.2); }
    pendant2(k, 18, 0.8, '#2b2f3a', o.lit); pendant2(k, W - 18, 0.8, '#2b2f3a', o.lit);
    const ty = 18, tx0 = 6, tx1 = W - 6;
    for (let x = tx0 + 3; x < tx1 - 2; x += 6) k.rr(x - 1.3, ty - 4.2, 2.6, 4, 0.8, '#2b2f3a');
    k.F(tx0, ty, tx1 - tx0, 1.1, k.lg(0, ty, 0, ty + 1.1, [[0, '#8a5a3a'], [1, '#4a2e1d']])); k.F(tx0, ty, tx1 - tx0, 0.22, '#b0805a');
    k.F(tx0 + 3, ty + 1.1, 1, fl - ty - 1.1, '#3a2418'); k.F(tx1 - 4, ty + 1.1, 1, fl - ty - 1.1, '#3a2418');
    for (let x = tx0 + 4; x < tx1 - 3; x += 6) k.rr(x - 0.9, ty - 0.45, 1.8, 0.45, 0.12, '#f2f2f2');
    bottle(k, W / 2 - 0.4, ty, 2.4, '#9fd0f5', '#e8eef2'); mug(k, W / 2 + 6, ty, '#f5f5f5', 0.8);
    for (const [cx, dir] of [[tx0 - 2.6, 1], [tx1 + 0.2, -1]]) { k.rr(cx + (dir > 0 ? 0 : 1.6), ty - 4.4, 1, 5, 0.4, '#2b2f3a'); k.rr(cx, ty + 0.6, 2.6, 0.9, 0.3, '#2b2f3a'); k.F(cx + 1.15, ty + 1.5, 0.3, fl - ty - 1.8, '#3a3d44'); }
  },
  huddle(p, W, o) {
    // Second conference style: a bright huddle room with a glass whiteboard of sticky notes, a wall TV on a
    // video call, a round light-wood table with colourful chairs, a rug and a plant.
    const k = kit(p), fl = 24.5;
    shell(p, W, '#eef3f1', { floor: '#b9a27e', wainscot: false, texture: false });
    k.F(0, 2, 3, 21.5, '#2bb3a3');   // accent wall strip
    // Glass whiteboard with marker sketches and sticky notes.
    k.rr(5, 3.6, 24, 11, 0.4, '#9aa3ad'); k.F(5.4, 4, 23.2, 10.2, k.lg(5, 4, 29, 14, [[0, '#ffffff'], [1, '#e6eef3']]));
    k.ln([[7, 12], [10, 9], [13, 10.5], [17, 6.5]], '#2f6fe4', 0.2); k.arc(22, 8, 2.2, 0, Math.PI * 2, '#e85d75', 0.2);
    k.ln([[19.6, 11.8], [25.5, 11.8]], '#21a36b', 0.2);
    const notes = ['#ffe066', '#ff9fb2', '#9fe0c9', '#ffb86b', '#b5c8ff'];
    for (let i = 0; i < 7; i++) { const nx = 7 + (i % 4) * 2.6 + (i > 3 ? 12 : 0), ny = 4.6 + Math.floor(i / 4) * 2.4 + (i > 3 ? 1 : 0); k.F(nx, ny, 2, 1.9, notes[i % 5]); k.F(nx, ny + 1.6, 2, 0.3, 'rgba(0,0,0,0.08)'); }
    k.F(8, 14.2, 18, 0.5, '#7a828c'); k.F(10, 13.7, 1.6, 0.5, '#2f6fe4'); k.F(12.2, 13.7, 1.6, 0.5, '#e85d75');
    // Wall TV with a video call grid.
    const tx = W - 25, tw = 20;
    k.rr(tx - 0.4, 4.2, tw + 0.8, 11.4, 0.4, '#111318');
    if (o.lit) { const cols = ['#3d5a80', '#6b4a7a', '#2f6d5a', '#7a5a3a']; for (let i = 0; i < 4; i++) { const cx = tx + 0.4 + (i % 2) * (tw / 2), cy = 4.6 + Math.floor(i / 2) * 5.3; k.F(cx, cy, tw / 2 - 0.8, 5, cols[i]); k.ell(cx + tw / 4 - 0.4, cy + 2, 1, 1.1, '#e8c4a0'); k.ell(cx + tw / 4 - 0.4, cy + 4.6, 2, 1.4, ['#e85d75', '#f2f2f2', '#f5a623', '#2bb3a3'][i]); } }
    else k.F(tx, 4.6, tw, 10.6, '#1d2230');
    k.F(tx + tw / 2 - 1.2, 15.6, 2.4, 0.6, '#2b2f3a');
    pendant2(k, W / 2, 1.2, '#f5a623', o.lit);
    // Rug, round table and chairs.
    k.ell(W / 2, fl - 0.1, 20, 0.7, '#2bb3a3');
    const cx = W / 2, ty = 18.2;
    const chairs = ['#e85d75', '#f5a623', '#7a6fd0', '#2bb3a3'];
    for (const [dx, i] of [[-13, 0], [13, 1]]) { k.rr(cx + dx - 1.6, ty - 4, 3.2, 3.6, 1, chairs[i]); k.rr(cx + dx - 2, ty + 0.4, 4, 1, 0.4, chairs[i]); k.ln([[cx + dx - 1.4, ty + 1.4], [cx + dx - 1.8, fl]], '#555', 0.18); k.ln([[cx + dx + 1.4, ty + 1.4], [cx + dx + 1.8, fl]], '#555', 0.18); }
    for (const [dx, i] of [[-5, 2], [5, 3]]) k.rr(cx + dx - 1.6, ty - 4.6, 3.2, 3.4, 1, chairs[i]);
    k.ell(cx, ty, 10, 1, k.lg(cx - 10, 0, cx + 10, 0, [[0, '#d8b88a'], [0.5, '#f0d6a8'], [1, '#c9a87a']]));
    k.F(cx - 0.6, ty + 0.8, 1.2, fl - ty - 1.6, '#3a3d44'); k.ell(cx, fl - 0.5, 3.5, 0.5, '#3a3d44');
    k.rr(cx - 6, ty - 1.4, 4, 0.7, 0.2, '#2b2f3a'); k.F(cx - 5.6, ty - 1.25, 3.2, 0.4, o.lit ? '#9fd0f5' : '#3a4250');
    mug(k, cx + 3, ty - 0.4, '#f2f2f2', 0.9); k.F(cx + 5.2, ty - 0.9, 2.4, 0.5, '#ffe066');
    plant(p, W - 3, 24.5, false);
  },
  meeting(p, W, o) {
    // Hotel meeting room. Empty: bare carpet, a rolled-up projector screen and a stack of chairs in the corner.
    // In use (o.leased): set out classroom-style with rows of narrow tables and chairs facing the screen.
    const k = kit(p), fl = 24.5, used = o.leased;
    shell(p, W, '#ece6da', { floor: '#6c7486', wainscot: false, texture: false });
    // Acoustic timber-slat feature wall behind the room, with a soft uplight along its top.
    const sx0 = 25, sx1 = W - 2;
    k.F(sx0, 3.2, sx1 - sx0, 12.6, '#3a2a1e');
    for (let x = sx0 + 0.2; x < sx1 - 0.4; x += 0.9) k.F(x, 3.2, 0.62, 12.6, k.lg(x, 0, x + 0.62, 0, [[0, '#b88458'], [0.5, '#a07048'], [1, '#7a5234']]));
    k.F(sx0, 15.6, sx1 - sx0, 0.3, 'rgba(0,0,0,0.3)');
    if (o.lit) k.F(sx0, 3.2, sx1 - sx0, 1.2, k.lg(0, 3.2, 0, 4.4, [[0, 'rgba(255,230,180,0.45)'], [1, 'rgba(255,230,180,0)']]));
    // Wall clock on the slats.
    k.ell(W - 7, 7.4, 1.9, 1.9, '#2b2f36'); k.ell(W - 7, 7.4, 1.6, 1.6, '#f6f4ee');
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; k.F(W - 7 + Math.cos(a) * 1.3 - 0.06, 7.4 + Math.sin(a) * 1.3 - 0.06, 0.12, 0.12, '#444'); }
    k.ln([[W - 7, 7.4], [W - 7, 6.3]], '#222', 0.14); k.ln([[W - 7, 7.4], [W - 6.2, 7.7]], '#222', 0.14);
    // Chair rail with panelled wainscot below.
    k.F(0, 16, W, 0.5, '#d2c8b4'); k.F(0, 16.5, W, 0.15, 'rgba(0,0,0,0.12)');
    for (let x = 1.5; x < W - 5; x += 7.5) { k.ln([[x, 17.6], [x + 6, 17.6], [x + 6, 22.8], [x, 22.8], [x, 17.6]], 'rgba(150,135,110,0.35)', 0.14); k.F(x + 0.2, 17.75, 5.6, 0.12, 'rgba(255,255,255,0.4)'); }
    // Recessed downlights and linear diffusers.
    for (const x of [W * 0.45, W * 0.8]) { k.F(x - 2, 3.4, 4, 0.8, '#d9d2c2'); if (o.lit) k.glow(x, 5, 6, 'rgba(255,240,200,0.25)'); }
    for (let x = 6; x < W; x += 9) { k.ell(x, 2.7, 0.7, 0.2, o.lit ? '#fffbe8' : '#b8bcc2'); if (o.lit) k.glow(x, 3.2, 3, 'rgba(255,245,215,0.3)'); }
    // Patterned carpet.
    for (let x = 0.5; x < W; x += 2) { k.F(x, 24.75, 0.9, 0.18, 'rgba(255,255,255,0.12)'); k.F(x + 1, 25.4, 0.9, 0.18, 'rgba(0,0,0,0.14)'); }
    // Projector screen on the left wall: rolled up when empty, down with a slide when in use.
    k.rr(3, 3, 20, 1.2, 0.5, '#4a4f5a');
    if (used) {
      k.F(4, 4.2, 18, 10, o.lit ? '#f7f9fc' : '#c9ccd2'); k.F(4, 14, 18, 0.5, '#4a4f5a');
      if (o.lit) { k.F(6, 5.6, 10, 1, '#1d3557'); for (let i = 0; i < 3; i++) { k.ell(6.6, 8.4 + i * 1.8, 0.35, 0.35, '#e85d75'); k.F(7.6, 8.1 + i * 1.8, 8 - i * 1.5, 0.6, '#5a6270'); } k.F(16.5, 7.8, 4, 5, '#9fd0f5'); }
      // Lectern at the front.
      k.P([[1.6, fl], [5.4, fl], [5, fl - 7], [2, fl - 7]], '#6b4630'); k.F(1.4, fl - 7.6, 4.2, 0.8, '#8a5a3a');
    } else {
      // Stacked banquet chairs and a folded table leaning on the back wall.
      for (let i = 0; i < 6; i++) { k.rr(W - 6 - i * 0.25, fl - 9 - i * 1.3, 2.4, 4, 0.8, '#3d4a6a'); k.F(W - 9.4 - i * 0.25, fl - 5 - i * 1.3, 5.4, 0.9, '#4a5a80'); k.F(W - 9.4 - i * 0.25, fl - 4.1 - i * 1.3, 5.4, 0.2, 'rgba(0,0,0,0.25)'); }
      k.ln([[W - 8.6, fl], [W - 8.6, fl - 5]], '#999', 0.2); k.ln([[W - 4.4, fl], [W - 4.4, fl - 5]], '#999', 0.2);
      k.P([[W - 16, fl], [W - 14.6, fl], [W - 12, fl - 12], [W - 13.4, fl - 12]], '#e8e2d2');
      // Coffee credenza: a walnut sideboard with an urn, cups and a fruit bowl.
      counterRich(k, 4, 15, '#5a3a26', '#e8e2d6', 18.4, fl);
      k.rr(6, 14.6, 2.4, 3.8, 0.5, k.lg(6, 0, 8.4, 0, [[0, '#9aa1ab'], [0.4, '#eef1f4'], [1, '#7a818b']])); k.F(6.9, 18, 0.6, 0.4, '#333'); k.F(6.4, 14.3, 1.6, 0.4, '#5a606a');
      for (let i = 0; i < 4; i++) mug(k, 9.4 + i * 1.6, 18.4, '#f4f1ea', 0.9);
      k.ell(16.4, 17.9, 1.8, 0.55, '#e9e4d8'); for (const [dx, col] of [[-0.8, '#e0453a'], [0, '#f5c518'], [0.8, '#7fc06c'], [-0.3, '#f39c34']]) k.ell(16.4 + dx, 17.3 - (dx === -0.3 ? 0.5 : 0), 0.55, 0.55, col);
    }
    if (used) {
      // Classroom rows: narrow tables, each with chairs behind it facing the screen, notepads and water.
      const rows = Math.max(2, Math.floor((W - 16) / 13));
      for (let i = 0; i < rows; i++) {
        const x = 13 + i * 13, ty = 18.6;
        k.rr(x + 7.2, ty - 4.6, 2.8, 4.4, 0.8, '#3d4a6a'); k.F(x + 6.2, ty + 0.4, 3.8, 0.9, '#4a5a80');
        k.ln([[x + 6.6, ty + 1.3], [x + 6.6, fl]], '#888', 0.18); k.ln([[x + 9.6, ty + 1.3], [x + 9.6, fl]], '#888', 0.18);
        k.F(x, ty, 8, 0.9, '#f4f1ea'); k.F(x, ty + 0.9, 8, 2.2, '#2b4a7a');   // table with a navy skirt
        k.F(x + 0.6, ty + 3.1, 0.5, fl - ty - 3.1, '#666'); k.F(x + 6.9, ty + 3.1, 0.5, fl - ty - 3.1, '#666');
        k.F(x + 1.5, ty - 0.25, 2.2, 0.25, '#ffffff'); k.ln([[x + 4, ty - 0.2], [x + 5.2, ty - 0.35]], '#2b2f3a', 0.12);
        k.rr(x + 5.6, ty - 2, 0.8, 2, 0.3, '#9fd0f5');
      }
    }
  },
  ballroom(p, W, o) {
    // Double-height hotel ballroom: cream walls with gilded pilasters, tall arched windows with swagged drapes,
    // crystal chandeliers, a parquet floor, round banquet tables in white linen and a small dais with a lectern.
    const k = kit(p), rnd = o.rnd, HH = 56, fl = HH - 3.5;
    k.F(0, 0, W, 2, '#5a5f69'); k.F(0, 0, W, 0.5, '#757b86');
    k.F(0, 2, W, fl - 2, k.lg(0, 2, 0, fl, o.lit ? [[0, '#f4ead6'], [1, '#e2d2b0']] : [[0, '#a89c86'], [1, '#8f8370']]));
    // Coffered ceiling band and crown moulding.
    k.F(0, 2, W, 3, '#e9dcc0'); k.F(0, 5, W, 0.6, '#c9a24a'); k.F(0, 5.6, W, 0.3, 'rgba(0,0,0,0.12)');
    for (let x = 4; x < W - 4; x += 12) k.rr(x, 2.6, 9, 1.8, 0.3, 'rgba(160,130,80,0.18)');
    // Wainscot with panels.
    k.F(0, fl - 9, W, 9, k.lg(0, fl - 9, 0, fl, [[0, '#ece0c6'], [1, '#d6c49e']])); k.F(0, fl - 9, W, 0.5, '#c9a24a');
    for (let x = 3; x < W - 6; x += 10) { k.ln([[x, fl - 7.5], [x + 7, fl - 7.5], [x + 7, fl - 1.5], [x, fl - 1.5], [x, fl - 7.5]], 'rgba(150,120,70,0.35)', 0.15); }
    // Arched windows with drapes, separated by gilded pilasters.
    const bays = Math.max(3, Math.round(W / 26)), bw = W / bays;
    for (let i = 1; i < bays; i++) {
      const px = bw * i;
      k.F(px - 1.5, 7, 3, fl - 16, k.lg(px - 1.5, 0, px + 1.5, 0, [[0, '#d8c6a0'], [0.4, '#fbf3e2'], [1, '#c9b48a']]));
      for (let f = -0.9; f <= 0.9; f += 0.6) k.F(px + f - 0.06, 9, 0.12, fl - 20, 'rgba(160,130,80,0.3)');
      k.rr(px - 2.1, 6.2, 4.2, 1.2, 0.3, '#c9a24a'); k.ell(px - 1.6, 7.3, 0.5, 0.4, '#e3c27a'); k.ell(px + 1.6, 7.3, 0.5, 0.4, '#e3c27a');
      k.F(px - 2, fl - 9.6, 4, 0.8, '#c9a24a');
      // A two-arm sconce on each pilaster.
      const sy = 30;
      k.rr(px - 0.5, sy, 1, 2.2, 0.3, '#b8942e'); k.ln([[px, sy + 1], [px - 1.8, sy - 0.6]], '#b8942e', 0.18); k.ln([[px, sy + 1], [px + 1.8, sy - 0.6]], '#b8942e', 0.18);
      for (const dx of [-1.8, 1.8]) { k.F(px + dx - 0.15, sy - 1.8, 0.3, 1.2, '#f6efe0'); k.ell(px + dx, sy - 2.1, 0.22, 0.35, o.lit ? '#ffd36b' : '#8a8070'); if (o.lit) k.glow(px + dx, sy - 2, 2.6, 'rgba(255,210,120,0.45)'); }
    }
    for (let i = 0; i < bays; i++) {
      const cx = bw * (i + 0.5), wx = cx - 5, wt = 11, wb = fl - 11;
      const glass = o.night ? k.lg(0, wt, 0, wb, [[0, '#0e1a33'], [1, '#26375a']]) : k.lg(0, wt, 0, wb, [[0, '#9fd0f5'], [1, '#dcefff']]);
      k.ell(cx, wt + 5, 5, 5, glass, 0, Math.PI, Math.PI * 2); k.F(wx, wt + 5, 10, wb - wt - 5, glass);
      k.arc(cx, wt + 5, 5, Math.PI, Math.PI * 2, '#c9a24a', 0.5); k.ln([[wx, wt + 5], [wx, wb], [wx + 10, wb], [wx + 10, wt + 5]], '#c9a24a', 0.5);
      k.ln([[cx, wt], [cx, wb]], 'rgba(201,162,74,0.7)', 0.25); for (let y = wt + 8; y < wb; y += 6) k.ln([[wx, y], [wx + 10, y]], 'rgba(201,162,74,0.6)', 0.2);
      // Drapes: swag across the top and panels either side.
      for (const [dx, dir] of [[wx - 2.5, 1], [wx + 10 + 2.5, -1]]) {
        k.P([[dx - 1.6 * dir, wt - 1], [dx + 2 * dir, wt - 1], [dx + 1.2 * dir, wb + 1], [dx - 1.6 * dir, wb + 1]], k.lg(dx - 2, 0, dx + 2, 0, [[0, '#6a1424'], [0.5, '#a3202b'], [1, '#6a1424']]));
        k.ell(dx + 0.2 * dir, wb - 6, 1.6, 0.5, '#c9a24a');
      }
      k.P([[wx - 3, wt - 1.5], [wx + 13, wt - 1.5], [wx + 13, wt + 0.5], [cx, wt + 2.6], [wx - 3, wt + 0.5]], '#a3202b'); k.F(wx - 3, wt - 1.9, 16, 0.5, '#c9a24a');
    }
    // Crystal chandeliers.
    for (let i = 0; i < bays - 1; i++) {
      const cx = bw * (i + 1), cy = 16;
      k.ln([[cx, 5.9], [cx, cy - 2]], '#9a8a60', 0.2);
      if (o.lit) k.glow(cx, cy + 1, 12, 'rgba(255,225,150,0.35)');
      k.P([[cx - 5, cy], [cx + 5, cy], [cx + 3, cy + 2.5], [cx - 3, cy + 2.5]], k.lg(cx - 5, 0, cx + 5, 0, [[0, '#b8942e'], [0.5, '#f5dc8e'], [1, '#b8942e']]));
      k.P([[cx - 2.4, cy - 2], [cx + 2.4, cy - 2], [cx + 1.6, cy], [cx - 1.6, cy]], '#d8b85a');
      for (let j = -4; j <= 4; j += 1) { const dy = 3.4 + (Math.abs(j) % 2) * 1.2; k.ln([[cx + j, cy + 2], [cx + j * 0.9, cy + dy]], 'rgba(230,240,255,0.8)', 0.12); k.ell(cx + j * 0.9, cy + dy + 0.3, 0.35, 0.5, o.lit ? '#fff7dc' : '#cfd6e0'); }
      for (const j of [-4.5, -1.5, 1.5, 4.5]) { k.F(cx + j - 0.2, cy - 1.2, 0.4, 1.2, '#f5f0e0'); k.ell(cx + j, cy - 1.5, 0.3, 0.5, o.lit ? '#ffd36b' : '#8a8070'); }
    }
    // Parquet floor in a herringbone-like pattern.
    k.F(0, fl - 1.4, W, 1.4, '#8a5a32');
    for (let x = 0, i = 0; x < W; x += 1.6, i++) k.P([[x, fl - 1.4], [x + 1.6, fl - 1.4], [x + 1.6 + (i % 2 ? 0.5 : -0.5), fl], [x + (i % 2 ? 0.5 : -0.5), fl]], i % 2 ? '#a8723e' : '#93602f');
    // Dais with a lectern and flowers on the right.
    const dx = W - 26;
    k.F(dx, fl - 3, 24, 3, k.lg(0, fl - 3, 0, fl, [[0, '#7a1424'], [1, '#4a0c16']])); k.F(dx, fl - 3, 24, 0.4, '#c9a24a');
    k.P([[dx + 10, fl - 3], [dx + 14, fl - 3], [dx + 13.4, fl - 9], [dx + 10.6, fl - 9]], '#6b4630'); k.F(dx + 10, fl - 9.6, 4, 0.8, '#8a5a3a');
    k.ln([[dx + 12, fl - 9.6], [dx + 12.8, fl - 11]], '#333', 0.12);
    for (const fx of [dx + 3, dx + 21]) { k.rr(fx - 1, fl - 6, 2, 3, 0.4, '#e9e4d8'); for (let j = 0; j < 6; j++) k.ell(fx + Math.cos(j) * 1.4, fl - 7 + Math.sin(j * 1.7) * 0.8, 0.8, 0.8, ['#f2b6c8', '#ffffff', '#f7d77a'][j % 3]); }
    // Banquet tables with white cloths, centrepieces and chairs.
    for (let x = 12; x < dx - 8; x += 17) {
      const ty = fl - 8;
      // Gold chiavari chairs: two posts, a top rail, spindle bands and an ivory seat pad.
      for (const cx2 of [x - 6.7, x + 6.7]) {
        for (const px2 of [cx2 - 1.1, cx2 + 1.1]) k.F(px2 - 0.16, ty - 4.4, 0.32, fl - ty + 4.4, k.lg(px2 - 0.16, 0, px2 + 0.16, 0, [[0, '#9a7a2a'], [0.5, '#f0d68a'], [1, '#9a7a2a']]));
        k.F(cx2 - 1.2, ty - 4.5, 2.4, 0.4, '#e3c27a');
        for (const by of [ty - 3.2, ty - 1.4]) { k.F(cx2 - 1, by, 2, 0.22, '#c9a24a'); for (let sx = cx2 - 0.6; sx <= cx2 + 0.65; sx += 0.42) k.F(sx - 0.05, by + 0.22, 0.1, 1.1, '#c9a24a'); }
        k.rr(cx2 - 1.3, ty + 0.9, 2.6, 0.8, 0.3, '#f5efe2'); k.F(cx2 - 1.3, ty + 1.55, 2.6, 0.15, 'rgba(0,0,0,0.2)');
      }
      k.ell(x, ty, 5.6, 1.2, '#fbf8f1');
      k.P([[x - 5.6, ty], [x + 5.6, ty], [x + 6.2, fl - 0.4], [x - 6.2, fl - 0.4]], k.lg(0, ty, 0, fl, [[0, '#fbf8f1'], [1, '#e6e0d2']]));
      for (let f2 = -4; f2 <= 4; f2 += 2) k.ln([[x + f2, ty + 0.8], [x + f2 * 1.1, fl - 0.5]], 'rgba(0,0,0,0.06)', 0.15);
      // Centrepiece: a silver candelabra rising out of a low bed of flowers.
      k.F(x - 0.15, ty - 7.4, 0.3, 7, k.lg(x - 0.15, 0, x + 0.15, 0, [[0, '#9aa1ab'], [0.5, '#f4f6f8'], [1, '#8a919b']]));
      k.arc(x, ty - 5.6, 1.6, Math.PI, Math.PI * 2, '#c9ced6', 0.2); k.ell(x, ty - 0.3, 1, 0.25, '#c9ced6');
      for (const cx3 of [x - 1.6, x, x + 1.6]) { const cy3 = cx3 === x ? ty - 7.4 : ty - 5.6; k.F(cx3 - 0.17, cy3 - 1.5, 0.34, 1.5, '#fbf6ea'); k.ell(cx3, cy3 - 1.8, 0.18, 0.32, o.lit ? '#ffd36b' : '#8a8070'); if (o.lit) k.glow(cx3, cy3 - 1.8, 2, 'rgba(255,210,120,0.5)'); }
      const fcol = rnd.pick(['#f2b6c8', '#f7d77a', '#c4b5f0', '#ffffff']);
      for (let f2 = -2; f2 <= 2; f2++) k.ell(x + f2 * 0.75, ty - 0.7 - (2 - Math.abs(f2)) * 0.25, 0.65, 0.5, f2 % 2 ? shade(fcol, -0.1) : fcol);
      k.ell(x - 2.2, ty - 0.5, 0.55, 0.3, '#5a8a4a'); k.ell(x + 2.2, ty - 0.5, 0.55, 0.3, '#5a8a4a');
      if (o.lit) { k.glow(x - 2.6, ty - 0.8, 1.4, 'rgba(255,210,120,0.6)'); k.glow(x + 2.6, ty - 0.8, 1.4, 'rgba(255,210,120,0.6)'); }
      for (const g of [-4.4, 3.6]) { k.ell(x + g, ty - 0.1, 0.5, 0.14, '#ffffff'); k.F(x + g - 0.04, ty - 1, 0.08, 0.9, '#dfe8f0'); k.P([[x + g - 0.35, ty - 1.8], [x + g + 0.35, ty - 1.8], [x + g + 0.2, ty - 1], [x + g - 0.2, ty - 1]], 'rgba(225,238,248,0.85)'); }   // wine glasses
    }
    k.F(0, fl, W, 1.5, '#4a2e1a'); k.F(0, HH - 2, W, 2, '#2d3038');
  },
  eventhall(p, W, o) {
    // Double-height event hall: a stage with tall velvet curtains, a lighting truss, speaker stacks and a band
    // set-up; a light-up dance floor, a disco ball and a bar along the left wall. The renderer adds the beams.
    const k = kit(p), rnd = o.rnd, HH = 56, fl = HH - 3.5;
    k.F(0, 0, W, 2, '#5a5f69'); k.F(0, 0, W, 0.5, '#757b86');
    k.F(0, 2, W, fl - 2, k.lg(0, 2, 0, fl, [[0, '#1e1230'], [1, '#2e1a44']]));
    for (let x = 1; x < W; x += 6) { k.F(x, 8, 5, fl - 14, 'rgba(255,255,255,0.025)'); k.F(x, 8, 5, 0.25, 'rgba(255,200,255,0.12)'); }
    for (let x = 10; x < W * 0.5; x += 18) { k.F(x - 0.2, 20, 0.4, 2, '#c9a24a'); k.P([[x - 1.3, 18.4], [x + 1.3, 18.4], [x + 0.9, 20], [x - 0.9, 20]], '#f2e0b8'); if (o.lit) k.glow(x, 19.4, 5, 'rgba(255,190,240,0.3)'); }
    // Festoon string lights draped across the hall.
    for (let x0 = 0; x0 < W - 56; x0 += 26) {
      const pts = []; for (let i = 0; i <= 13; i++) { const t2 = i / 13; pts.push([x0 + t2 * 26, 3.4 + Math.sin(t2 * Math.PI) * 3]); }
      k.ln(pts, '#2a2030', 0.12);
      for (const [lx, ly] of pts.slice(1, -1)) { k.ell(lx, ly + 0.45, 0.32, 0.42, o.lit ? '#ffe2a0' : '#6a5a50'); if (o.lit) k.glow(lx, ly + 0.5, 1.6, 'rgba(255,214,140,0.45)'); }
    }
    // Quilted, button-tufted wall panels behind the dance floor.
    const qx0 = 32, qx1 = W - 58, qy0 = 23, qy1 = fl - 1.5;
    k.F(qx0, qy0, qx1 - qx0, qy1 - qy0, k.lg(0, qy0, 0, qy1, [[0, '#3c2152'], [1, '#2a163c']]));
    for (let x = qx0; x <= qx1 + 0.1; x += 3) { k.ln([[x, qy0], [x + 3, qy0 + 3]], 'rgba(0,0,0,0.35)', 0.12); k.ln([[x + 3, qy0], [x, qy0 + 3]], 'rgba(0,0,0,0.35)', 0.12); }
    for (let y = qy0; y < qy1 - 0.1; y += 3) for (let x = qx0; x < qx1 - 0.1; x += 3) {
      k.ln([[x, y], [x + 3, y + 3]], 'rgba(0,0,0,0.3)', 0.1); k.ln([[x + 3, y], [x, y + 3]], 'rgba(0,0,0,0.3)', 0.1);
      k.ell(x + 1.5, y + 1.5, 0.75, 0.75, 'rgba(255,200,255,0.05)'); k.ell(x, y, 0.16, 0.16, '#1a0e24'); k.ell(x - 0.05, y - 0.05, 0.07, 0.07, 'rgba(255,220,255,0.3)');
    }
    k.F(qx0, qy0 - 0.6, qx1 - qx0, 0.6, '#c9a24a'); k.F(qx0, qy1, qx1 - qx0, 0.4, '#c9a24a');
    // Framed gig posters on the upper wall.
    const poster = (x, y, bg, ink, i) => {
      k.F(x - 0.5, y - 0.5, 7, 9.4, '#111'); k.F(x, y, 6, 8.4, bg);
      if (i % 2) { k.ell(x + 3, y + 3.2, 2, 2, ink); k.ell(x + 3, y + 3.2, 1.2, 1.2, bg); } else k.P([[x + 0.8, y + 5], [x + 3, y + 1], [x + 5.2, y + 5]], ink);
      k.F(x + 0.8, y + 5.8, 4.4, 0.6, ink); k.F(x + 1.4, y + 6.8, 3.2, 0.35, shade(ink, -0.2)); k.F(x + 1.8, y + 7.4, 2.4, 0.3, shade(ink, -0.3));
      if (o.lit) k.glow(x + 3, y - 1, 3, 'rgba(255,230,200,0.2)');
    };
    poster(36, 9, '#f2c230', '#1d1d1d', 0); poster(50, 9, '#1d3557', '#ff5ea8', 1); poster(78, 9, '#e85d75', '#fff3c4', 2); poster(90, 9, '#2bb3a3', '#1d1d1d', 3);
    // Bar along the left wall.
    k.rr(2, 26, 28, 12, 0.4, o.lit ? k.lg(2, 26, 2, 38, [[0, '#6a3a5a'], [1, '#c86a9a']]) : '#3a2a40');   // backlit back-bar
    shelfBoard(k, 3, 36, 26, '#5a3a24'); shelfBoard(k, 3, 31, 26, '#5a3a24');
    for (let x = 4; x < 28; x += 2.3) { bottle(k, x, 36, 3.4, rnd.pick(['#2f5d3a', '#8a5a22', '#c9a24a', '#5a1e2a', '#9fd0f5'])); bottle(k, x + 1, 31, 3, rnd.pick(['#2f5d3a', '#8a5a22', '#c9a24a', '#9fd0f5'])); }
    if (o.lit) k.F(3, 36.6, 26, 0.4, 'rgba(255,94,168,0.5)');
    counterRich(k, 3, 26, '#3a2a4a', '#c9a24a', fl - 8.9, fl);
    // Neon COCKTAILS sign above the back-bar.
    k.rr(4, 22, 24, 3.2, 0.5, 'rgba(10,6,16,0.6)');
    if (o.lit) k.glow(16, 23.6, 10, 'rgba(255,94,168,0.28)');
    k.text('COCKTAILS', 16, 23.7, 2.1, o.lit ? '#ff8fc4' : '#7a4a62', '800');
    if (o.lit) k.text('COCKTAILS', 16, 23.7, 2.1, 'rgba(255,240,250,0.55)', '400');
    // Light-up dance floor.
    const dx0 = 34, dx1 = W - 60;
    for (let x = dx0, i = 0; x < dx1; x += 4, i++) for (let r2 = 0; r2 < 2; r2++) {
      const col = ['#ff5ea8', '#5ee1ff', '#ffe066', '#9c6bff'][(i + r2 * 2) % 4];
      k.P([[x + r2 * 0.6, fl - 1.2 + r2 * 0.6], [x + 4 + r2 * 0.6, fl - 1.2 + r2 * 0.6], [x + 4 + r2 * 0.6 - 0.4, fl - 0.6 + r2 * 0.6], [x + r2 * 0.6 - 0.4, fl - 0.6 + r2 * 0.6]], o.lit ? col : shade(col, -0.6));
    }
    // Disco ball.
    const bx = (dx0 + dx1) / 2;
    k.ln([[bx, 2], [bx, 12]], '#888', 0.1); k.ell(bx, 14, 2.4, 2.4, k.lg(bx - 2.4, 11.6, bx + 2.4, 16.4, [[0, '#ffffff'], [0.5, '#b8bec8'], [1, '#6f767e']]));
    for (let a = 0; a < 6; a++) for (let b = -2; b <= 2; b++) k.F(bx - 2 + a * 0.75, 14 + b * 0.7, 0.5, 0.45, (a + b) % 2 ? 'rgba(255,255,255,0.6)' : 'rgba(120,130,150,0.4)');
    // Stage: platform, tall curtains, backdrop, truss with spotlights, speaker stacks, drum kit and a mic stand.
    const sx = W - 56, sy = fl - 6;
    k.F(sx, sy, 54, 6, k.lg(0, sy, 0, fl, [[0, '#6b4630'], [1, '#3a2418']])); k.F(sx, sy, 54, 0.4, '#a87a4a');
    k.F(sx + 6, 10, 42, sy - 10, o.lit ? k.lg(sx, 10, sx + 54, sy, [[0, '#2a1a5a'], [0.5, '#5a2a7a'], [1, '#2a1a5a']]) : '#1a1028');
    for (const [cx, dir] of [[sx, 1], [W - 2 - 8, -1]]) {
      k.P([[cx, 6], [cx + 8, 6], [cx + 8 - (dir > 0 ? 3 : 0), sy], [cx + (dir > 0 ? 0 : 3), sy]], k.lg(cx, 0, cx + 8, 0, [[0, '#6a1020'], [0.3, '#a3202b'], [0.6, '#7a1424'], [1, '#5a0c18']]));
      for (let f2 = 1; f2 < 8; f2 += 1.6) k.F(cx + f2, 6, 0.2, sy - 6, 'rgba(0,0,0,0.18)');
    }
    k.P([[sx, 5], [W - 2, 5], [W - 2, 9], [sx + 27, 11.5], [sx, 9]], '#a3202b'); k.F(sx, 4.6, 54, 0.6, '#c9a24a');
    k.F(sx + 4, 12.4, 46, 0.6, '#9aa1ab'); for (let x = sx + 6; x < W - 6; x += 2) k.ln([[x, 12.4], [x + 1, 13]], '#6f767e', 0.1);
    for (let x = sx + 8; x < W - 8; x += 7) { k.rr(x - 0.8, 13, 1.6, 1.8, 0.3, '#1a1a1a'); k.ell(x, 14.9, 0.6, 0.25, o.lit ? '#fff3c4' : '#555'); }
    for (const spx of [sx + 9, W - 15]) { k.rr(spx, sy - 9, 5, 9, 0.4, '#141418'); for (const [cy, rad] of [[sy - 6.6, 1.5], [sy - 2.6, 1.9]]) { k.ell(spx + 2.5, cy, rad, rad, '#000'); k.ell(spx + 2.5, cy, rad * 0.4, rad * 0.4, '#3a3a40'); } }
    const dkx = sx + 25;
    k.ell(dkx, sy - 2.4, 2.4, 2.4, '#c8385a'); k.ell(dkx, sy - 2.4, 1.6, 1.6, '#f2efe8'); k.F(dkx - 4.5, sy - 4.2, 2.6, 1.6, '#c8385a'); k.F(dkx + 2.4, sy - 4.6, 2.4, 1.4, '#c8385a');
    k.ln([[dkx - 3, sy - 6], [dkx - 3, sy]], '#9aa1ab', 0.15); k.ell(dkx - 3, sy - 6.2, 1.6, 0.3, '#e3c27a'); k.ln([[dkx + 4, sy - 7], [dkx + 4, sy]], '#9aa1ab', 0.15); k.ell(dkx + 4, sy - 7.2, 1.8, 0.3, '#e3c27a');
    k.ln([[sx + 18, sy], [sx + 18, sy - 9]], '#2b2b2b', 0.2); k.ell(sx + 18, sy - 9.4, 0.5, 0.6, '#555');
    k.F(0, fl, W, 1.5, '#1a1022'); k.F(0, HH - 2, W, 2, '#2d3038');
  },
  office(p, W, o) {
    const k = kit(p), rnd = o.rnd;
    const look = (o.look ?? 0) % 4, big = W >= 96;
    if (look === 3) {
      // Creative studio: mural bands, teal-framed windows, white hairpin desks, colourful chairs, sofa corner.
      shell(p, W, '#fbf1e4', { floor: '#c2a07a', wainscot: false, texture: false });
      const mural = ['#f6b4a0', '#9fd8cf', '#f7d77a', '#c4b5f0'];
      for (let x = -6, i = 0; x < W + 10; x += 22, i++) k.P([[x, 2], [x + 10, 2], [x + 2, 17], [x - 8, 17]], mural[i % 4]);
      officeWindows(k, W, o.night, 22, 4, 11, 6, '#2bb3a3');
      for (let x = 8, i = 0; x < W - 6; x += 16, i++) pendant2(k, x, 0.8, ['#e85d75', '#2bb3a3', '#f5a623'][i % 3], o.lit);
      if (!o.leased) { k.F(4, 23, W - 8, 0.5, '#a88a68'); return; }
      const sofaW = big ? 24 : 20, end = W - sofaW - (big ? 14 : 6);
      const chairs = ['#e85d75', '#2bb3a3', '#f5a623', '#7a6fd0'], screens = ['#ffb3c6', '#a8ece3', '#ffe08a', '#d6ccff'];
      for (let x = 4, i = 0; x + 15 <= end; x += 17, i++) {
        deskTop(k, x, 18, 11, '#fafafa', 1);
        for (const lx of [x + 1, x + 9.5]) { k.ln([[lx, 19], [lx - 0.4, 24.4]], '#2b2b2b', 0.18); k.ln([[lx + 0.5, 19], [lx + 0.9, 24.4]], '#2b2b2b', 0.18); }
        monitor(k, x + 2.4, 13.3, 5.2, 3.6, o.lit, screens[i % 4]);
        keyboard(k, x + 2.5, 17.5, 3.4); mug(k, x + 8.6, 18, chairs[(i + 1) % 4], 0.9);
        officeChair(k, x + 11.6, chairs[i % 4], -1);
      }
      const sx = W - sofaW - (big ? 12 : 4);
      k.ell(sx + sofaW / 2, 24.3, sofaW / 2 + 3, 0.6, '#7a6fd0');
      k.rr(sx, 15.4, sofaW, 4.2, 1.2, k.lg(0, 15.4, 0, 19.6, [[0, '#e0607a'], [1, '#c2405a']]));
      k.rr(sx - 0.5, 19, sofaW + 1, 5, 1.2, k.lg(0, 19, 0, 24, [[0, '#f07590'], [1, '#c8445e']]));
      k.rr(sx - 2, 17.4, 2.6, 6.8, 1.2, '#c2405a'); k.rr(sx + sofaW - 0.6, 17.4, 2.6, 6.8, 1.2, '#c2405a');
      for (let c2 = 0; c2 < 3; c2++) k.rr(sx + 2 + c2 * (sofaW - 6) / 2, 16, 3.6, 3, 1, ['#f7d77a', '#9fd8cf', '#c4b5f0'][c2]);
      if (big) { k.ell(W - 7, 22.4, 3.2, 2, '#f5a623'); k.ell(W - 7.6, 21.6, 1.6, 0.8, 'rgba(255,255,255,0.25)'); deskTop(k, sx + 4, 21.8, 9, '#fafafa', 0.7); }
      plant(p, sx - 7, 24.5, true);
      if (o.lit) { k.rr(W / 2 - 6, 6, 12, 3, 0.6, '#2b2f3a'); k.text('create', W / 2, 7.6, 2, '#ff6fb1', '800', 'Georgia, serif'); k.glow(W / 2, 7.5, 7, 'rgba(255,111,177,0.25)'); }
      return;
    }
    if (look === 1) {
      // Open studio: warm white walls, oak floor, a long shared bench with laptops, pendant lights.
      shell(p, W, '#f1ebe0', { floor: '#a5774f', wainscot: false });
      officeWindows(k, W, o.night, 22, 4, 11, 6, '#e9e4da');
      for (let x = 8; x < W - 6; x += 16) pendant2(k, x, 0.8, '#2f3a48', o.lit);
      if (!o.leased) { k.F(4, 23, W - 8, 0.5, '#c9b9a2'); return; }
      const end = W - (big ? 14 : 8);
      deskTop(k, 4, 18, end - 4, '#c99a63', 1.3);
      for (const lx of [6, end - 3]) k.F(lx, 19.3, 0.6, 5.2, '#3a3d44');
      k.F(6, 22.4, end - 9, 0.35, '#3a3d44');
      for (let x = 7, i = 0; x + 6 <= end - 2; x += 10, i++) {
        k.rr(x - 0.2, 16.5, 5, 0.5, 0.15, '#c9ced6');                                                    // laptop base
        k.P([[x + 0.4, 16.5], [x + 4.2, 16.5], [x + 4.2, 14], [x + 0.4, 14]], '#cfd5dc');                // lid
        k.F(x + 0.8, 14.4, 3, 1.8, o.lit ? k.lg(x, 14.4, x + 4, 16.2, [[0, '#bfe6ff'], [1, '#7ab8e8']]) : '#56606e');
        mug(k, x + 5.4, 18, ['#2bb3a3', '#e07a2f', '#f5f5f5'][i % 3], 0.9);
        officeChair(k, x - 2.2, ['#2bb3a3', '#e07a2f', '#7a6fd0'][i % 3], 1);
      }
      if (big) { k.rr(W - 12, 5, 9, 10, 0.3, '#fbfbfb'); k.F(W - 12, 5, 9, 0.4, '#c9ced6'); k.ln([[W - 11, 12], [W - 9, 9], [W - 7, 10.5], [W - 4.5, 7]], '#21a36b', 0.25); k.F(W - 11, 6.4, 5, 0.35, '#2f6fe4'); k.ln([[W - 9, 15], [W - 10, 24.4]], '#888', 0.2); k.ln([[W - 6, 15], [W - 5, 24.4]], '#888', 0.2); }
      plant(p, W - 7, 24.5, true);
      return;
    }
    if (look === 2) {
      // Executive: navy walls over timber panelling, dark desks, banker's lamps, leather chairs, a bookshelf.
      shell(p, W, '#33415a', { floor: '#5c4a3c', texture: false });
      planks(k, 0, 17, W, 6.5, '#5a3a24', 4);
      k.F(0, 16.7, W, 0.35, '#c9a24a');
      officeWindows(k, W, o.night, 22, 4, 11, 6, '#20283a');
      ceilingPanels(k, W, o.lit, 14, 6);
      if (!o.leased) { k.F(4, 23, W - 8, 0.5, '#6a5848'); return; }
      const end = big ? W - 22 : W - 10;
      for (let x = 3; x + 16 <= end; x += 18) {
        deskTop(k, x, 17.6, 14, '#5a3a24', 1.8);
        k.F(x + 10, 19.4, 4, 5.1, k.lg(x + 10, 0, x + 14, 0, [[0, '#4a2e1d'], [1, '#2e1c12']])); for (let d = 0; d < 2; d++) k.F(x + 11.6, 20.6 + d * 2, 0.8, 0.25, '#c9a24a');
        k.F(x + 0.6, 19.4, 0.7, 5.1, '#3c2416');
        monitor(k, x + 2.5, 13.5, 5, 3.4, o.lit, '#4f86d8');
        keyboard(k, x + 2.8, 17.1, 3.6);
        k.F(x + 9.6, 14.6, 0.3, 3, '#c9a24a'); k.ell(x + 9.75, 17.5, 0.8, 0.2, '#c9a24a');                 // banker's lamp
        k.ell(x + 9.75, 14.6, 1.6, 0.7, '#1f6b4a', 0, Math.PI, 0); if (o.lit) k.glow(x + 9.75, 15.6, 3, 'rgba(255,230,160,0.35)');
        k.rr(x + 14.3, 13.8, 3.4, 6.6, 1, k.lg(x + 14.3, 0, x + 17.7, 0, [[0, '#4a2a1a'], [0.4, '#6b3c24'], [1, '#2e180e']]));
        for (let b = 0; b < 3; b++) k.ell(x + 16, 15 + b * 1.4, 0.15, 0.15, '#1e0e06');
        k.rr(x + 14, 19.6, 4, 1.2, 0.5, '#5a3220'); k.F(x + 15.9, 20.8, 0.3, 2.4, '#222'); k.ln([[x + 14.3, 23.6], [x + 17.7, 23.6]], '#222', 0.3);
      }
      const bw = big ? 8 : 5, bx = W - (big ? 20 : 8);
      k.F(bx, 6, bw, 18.5, k.lg(bx, 0, bx + bw, 0, [[0, '#2e1c12'], [0.5, '#4a2e1d'], [1, '#2e1c12']]));
      for (let y = 9; y < 24; y += 3) { bookRow(k, bx + 0.5, y, bw - 1, 2.6, rnd, ['#8a3b2e', '#2e5a8a', '#c9a24a', '#3d6b3d', '#5a3d6b', '#d9c7a0']); shelfBoard(k, bx + 0.4, y, bw - 0.8, '#3c2416'); }
      if (big) { painting(k, W - 9.6, 8.2, 5.8, 4.2, rnd); deskTop(k, W - 10, 19.5, 7, '#4a2e1d', 1); k.F(W - 9.4, 20.5, 5.8, 4, '#3c2416'); }
      return;
    }
    // Classic: cool grey-blue walls, wooden desks with monitors, swivel chairs, a filing cabinet or a glass meeting room.
    shell(p, W, '#dfe5ec', { floor: '#7d8b9c' });
    officeWindows(k, W, o.night, 22, 4, 11, 6, '#f0f0f0');
    ceilingPanels(k, W, o.lit, 14, 6);
    if (!o.leased) { k.F(4, 23, W - 8, 0.5, '#c4ccd6'); return; }
    const end = big ? W - 32 : W - 8;
    for (let x = 3, i = 0; x + 16 <= end; x += 18, i++) {
      deskTop(k, x, 18, 14, '#9a7650', 1.5);
      k.F(x + 1, 19.5, 0.5, 5, '#5e4630'); k.F(x + 9.6, 19.5, 3.6, 5, k.lg(x + 9.6, 0, x + 13.2, 0, [[0, '#8a6a4a'], [1, '#6e5238']]));
      for (let d = 0; d < 3; d++) { k.F(x + 9.8, 19.9 + d * 1.6, 3.2, 0.12, '#5e4630'); k.F(x + 11, 20.5 + d * 1.6, 0.8, 0.22, '#c9ced6'); }
      monitor(k, x + 3.5, 13, 6, 4, o.lit, ['#4f86d8', '#3fa7a0', '#6a7fd8'][i % 3]);
      keyboard(k, x + 4.2, 17.5, 3.8);
      k.F(x + 1.3, 17.2, 2.4, 0.8, '#f4f4f0'); k.F(x + 1.5, 16.9, 2.4, 0.3, '#e8e8e2');                   // papers
      mug(k, x + 11.4, 18, ['#c0392b', '#2f6fe4', '#f5f5f5'][i % 3], 0.9);
      officeChair(k, x + 14.8, '#3a4a6a', -1);
    }
    if (big) {
      const mx = W - 30;
      k.F(mx, 3, 0.4, 20.5, '#9fb6c9'); k.F(mx + 0.4, 3, 27, 20.5, 'rgba(170,205,230,0.18)'); k.F(mx + 0.4, 11, 27, 1.2, 'rgba(255,255,255,0.35)');
      k.rr(mx + 8, 5.5, 12, 7, 0.3, '#f8f8f6'); k.F(mx + 8, 5.5, 12, 0.4, '#c9ced6');
      k.ln([[mx + 9, 11], [mx + 12, 8.5], [mx + 15, 9.5], [mx + 19, 6.5]], '#e07a2f', 0.25); for (let b = 0; b < 4; b++) k.F(mx + 9.2 + b * 2.4, 11.8 - (b + 1) * 0.9, 1.6, (b + 1) * 0.9, '#2f6fe4');
      k.ell(mx + 14, 18.4, 8, 0.8, '#efe9df'); k.F(mx + 13.7, 19, 0.6, 5.4, '#9aa3ad'); k.ell(mx + 14, 24.3, 2.2, 0.3, '#9aa3ad');
      officeChair(k, mx + 3, '#d94b4b', 1); officeChair(k, mx + 21.6, '#d94b4b', -1);
    } else {
      k.rr(W - 7, 12, 5, 12.5, 0.3, k.lg(W - 7, 0, W - 2, 0, [[0, '#a7b0ba'], [0.4, '#c9d0d8'], [1, '#8a939e']]));
      for (let d = 0; d < 3; d++) { k.F(W - 6.6, 12.6 + d * 3.9, 4.2, 3.5, 'rgba(255,255,255,0.12)'); k.rr(W - 5.4, 13.6 + d * 3.9, 1.8, 0.4, 0.15, '#5d646d'); k.F(W - 5.6, 14.6 + d * 3.9, 2.2, 0.8, '#f2efe8'); }
    }
    if (W > 60 && !big) plant(p, W / 2);
  },

  callcenter(p, W, o) {
    const k = kit(p);
    shell(p, W, '#e6ecf3', { floor: '#5a6a80' });
    ceilingPanels(k, W, o.lit, 12, 5);
    // The live stats board on the back wall: calls waiting, average wait and a service-level bar.
    const bx = W - 30;
    k.rr(bx, 4, 26, 8.4, 0.5, '#14181f');
    k.F(bx + 0.8, 4.8, 24.4, 6.8, o.lit ? '#0d1a2a' : '#1a1f28');
    if (o.lit) {
      k.text('CALLS WAITING', bx + 7, 6.1, 0.85, '#8fb8e0', '700'); k.text('7', bx + 7, 8.9, 2.4, '#ffd23f', '800');
      k.text('AVG WAIT', bx + 19, 6.1, 0.85, '#8fb8e0', '700'); k.text('0:42', bx + 19, 8.9, 2.1, '#7dff9a', '800');
      k.F(bx + 2, 10.6, 22, 0.6, '#2a3444'); k.F(bx + 2, 10.6, 16.5, 0.6, '#38e1ff');
    }
    officeWindows(k, W - 32, o.night, 22, 4, 9, 4, '#2b2f3a');
    if (!o.leased) return;
    // A long desk run split into cubicles by low fabric partitions; each with a monitor, keyboard and headset.
    deskTop(k, 3, 18, W - 6, '#cfd6de', 1.3);
    for (let x = 3.6, i = 0; x + 9.4 <= W - 3; x += CC_PITCH, i++) {   // 14 cubicles across a standard 18-wide unit
      k.rr(x - 0.8, 13.4, 0.9, 6, 0.3, k.lg(0, 13.4, 0, 19.4, [[0, '#4f7ab0'], [1, '#365a88']]));   // partition
      k.F(x - 0.8, 13.4, 0.9, 0.3, '#9bb8dc');
      monitor(k, x + 1, 14.7, 4, 2.6, o.lit, ['#4fd1ff', '#9be37d', '#ffd23f'][i % 3]);
      keyboard(k, x + 1.1, 17.5, 2.6);
      k.arc(x + 5.6, 17.3, 0.7, Math.PI, 0, '#2b2f3a', 0.22); k.ell(x + 4.9, 17.4, 0.28, 0.36, '#2b2f3a'); k.ell(x + 6.3, 17.4, 0.28, 0.36, '#2b2f3a');   // headset
      k.F(x + 0.3, 19.3, 0.5, 5.2, '#3a3d44');
      officeChair(k, x + 6, '#365a88', -1);
    }
    k.F(W - 3.6, 13.4, 1, 6, '#365a88');
  },

  cowork(p, W, o) {
    const k = kit(p);
    shell(p, W, '#e7f2ef', { floor: '#b28a5e' });
    tiles(k, 0, 15.5, W - 26, 8, '#c86a4a', '#a8553a', 2.4, 1.1);                      // exposed-brick accent wall
    officeWindows(k, W, o.night, 26, 4, 10, 6, '#2b2f3a');
    for (let x = 6; x < W - 6; x += 12) pendant2(k, x, 0.6, '#f5c542', o.lit);
    if (!o.leased) return;
    deskTop(k, 4, 18, W - 30, '#d8c3a5', 1.5);
    for (let x = 6, i = 0; x < W - 30; x += 12, i++) {
      k.F(x, 19.5, 0.5, 5, '#3a3d44');
      monitor(k, x + 2.5, 15.5, 5, 2, o.lit, ['#4fd1ff', '#9be37d', '#ffb3c6'][i % 3]);
      keyboard(k, x + 2.6, 17.6, 3.2);
      officeChair(k, x + 7.6, '#2bb3a3', -1);
    }
    // Lounge: two plush armchairs, a side table and a big plant.
    for (const [ax, col] of [[W - 22, '#e85d75'], [W - 13, '#f5a623']]) {
      k.rr(ax, 16.6, 8, 4.2, 1.4, k.lg(0, 16.6, 0, 20.8, [[0, shade(col, 0.15)], [1, shade(col, -0.2)]]));
      k.rr(ax - 0.4, 19.4, 8.8, 4.4, 1.2, k.lg(0, 19.4, 0, 23.8, [[0, shade(col, 0.1)], [1, shade(col, -0.3)]]));
      k.F(ax + 1, 23.8, 0.5, 0.7, '#2b1a12'); k.F(ax + 6.5, 23.8, 0.5, 0.7, '#2b1a12');
    }
    plant(p, W - 8, 24.5, true);
  },

  datacenter(p, W) {
    const k = kit(p);
    shell(p, W, '#2e3444', { floor: '#5b6478', wainscot: false, texture: false });
    // Raised floor tiles with perforated vents.
    for (let x = 0; x < W; x += 6) { k.F(x + 0.1, 24.5, 5.8, 1.5, '#6c768c'); for (let v = 0; v < 4; v++) k.F(x + 1 + v * 1.2, 25, 0.5, 0.5, '#4a5266'); }
    // Overhead cable tray with bundles, and a cold-aisle light strip.
    k.F(0, 2.9, W, 0.9, '#4a5266'); for (let x = 1; x < W; x += 2.4) k.F(x, 2.9, 0.3, 0.9, '#5d667a');
    k.ln([[0, 3.6], [W * 0.3, 4.4], [W * 0.6, 3.8], [W, 4.4]], '#e8643c', 0.25); k.ln([[0, 3.9], [W * 0.4, 4.7], [W, 4]], '#3fa7d6', 0.25);
    k.F(0, 4.8, W, 0.25, '#4fd1ff'); k.F(0, 5.05, W, 1, 'rgba(79,209,255,0.1)');
    // Server racks (the renderer blinks their status lights).
    for (let x = 3; x + 9 <= W - 2; x += 12) {
      k.rr(x - 0.3, 5.2, 9.6, 19.3, 0.3, k.lg(x, 0, x + 9, 0, [[0, '#141823'], [0.5, '#222a3a'], [1, '#121620']]));
      for (let yy = 6.5; yy < 23; yy += 3) {
        k.rr(x + 0.6, yy, 7.8, 2.4, 0.2, k.lg(0, yy, 0, yy + 2.4, [[0, '#3a4458'], [1, '#262e3e']]));
        for (let v = 0; v < 6; v++) k.F(x + 3 + v * 0.45, yy + 0.6, 0.2, 1.2, '#1a1f2a');      // vent slots
        k.F(x + 0.9, yy + 1.9, 1.4, 0.25, '#5d667a'); k.F(x + 7.2, yy + 0.4, 0.8, 1.6, '#4a5468');   // drive bay, handle
      }
      k.F(x - 0.3, 24.1, 9.6, 0.4, '#0c0f16');
    }
  },
};

const UTILITY_ART = {
  recycling(p, W, o) {
    // Two storeys: a sorting mezzanine with a conveyor up top; below, colour-coded bins, a baler and stacked bales,
    // a forklift, and one truck bay (two once upgraded) on the right. Concrete walls, ceiling ducts, light grime.
    const k = kit(p), rn = o.rnd, HH = 56, fl = HH - 4.5;
    k.F(0, 0, W, 2, '#5a5f69'); k.F(0, 0, W, 0.5, '#757b86');
    tiles(k, 0, 2, W, fl - 2, '#c4cbbd', '#a9b2a2', 8, 4);
    k.F(0, fl, W, 1, '#4b5543'); k.F(0, fl + 1, W, 3.5, '#2d3038');
    // Ceiling ducts with seams and hangers.
    for (const [y, h, col] of [[3.2, 3.4, '#a7adb5'], [7.4, 2, '#8f969f']]) {
      k.F(0, y, W, h, k.lg(0, y, 0, y + h, [[0, shade(col, 0.3)], [0.45, col], [1, shade(col, -0.35)]]));
      for (let x = 5; x < W; x += 10) { k.F(x, y, 0.3, h, shade(col, -0.25)); k.F(x + 0.3, y, 0.15, h, shade(col, 0.25)); }
    }
    for (let x = 9; x < W; x += 20) k.F(x, 2, 0.35, 1.2, '#4b4f57');
    for (let x = 14; x < W - 30; x += 24) { k.rr(x, 6.6, 4, 0.9, 0.2, '#5a6068'); for (let g = 0; g < 4; g++) k.F(x + 0.4 + g, 6.7, 0.5, 0.7, '#3a3f46'); }
    // Mezzanine: steel deck on columns, yellow safety rail, and a sorting conveyor carrying mixed recyclables.
    const mw = W * 0.62;
    k.F(0, 24, mw, 1.4, k.lg(0, 24, 0, 25.4, [[0, '#6b7563'], [1, '#3d4538']])); k.F(0, 25.4, mw, 0.6, 'rgba(0,0,0,0.3)');
    for (let x = 4; x < mw; x += 14) k.F(x, 26, 0.9, fl - 26, k.lg(x, 0, x + 0.9, 0, [[0, '#7a8472'], [1, '#4a5244']]));
    k.F(2, 15, mw - 4, 0.45, '#e8c22a'); k.F(2, 17.6, mw - 4, 0.3, '#e8c22a'); for (let x = 3; x < mw - 2; x += 8) k.F(x, 15, 0.45, 9, '#e8c22a');
    k.rr(4, 19.6, mw - 10, 2.4, 1.2, '#2b2f36'); k.F(5, 19.8, mw - 12, 0.5, '#4a4f58');
    for (let x = 6; x < mw - 6; x += 3) k.ell(x, 20.9, 0.7, 0.7, '#3a3f46');
    const item = (x) => {
      const t = rn.next();
      if (t < 0.25) { const c = rn.pick(['#3d7a45', '#6fa8c8', '#c9a227']); k.rr(x, 17.6, 0.9, 2, 0.35, c); k.F(x + 0.25, 17.2, 0.4, 0.5, c); }            // bottle
      else if (t < 0.5) { k.rr(x, 18.3, 1.2, 1.3, 0.2, k.lg(x, 0, x + 1.2, 0, [[0, '#9aa3ad'], [0.5, '#e8edf2'], [1, '#8a939e']])); k.F(x, 18.6, 1.2, 0.4, rn.pick(['#e63946', '#2f6fe4', '#21a36b'])); }   // can
      else if (t < 0.78) { k.P([[x - 0.4, 19.6], [x + 2.4, 19.6], [x + 2.1, 17.8], [x - 0.1, 18.1]], '#b8915a'); k.F(x + 0.6, 18.4, 1, 0.2, '#8a6a3a'); }   // flattened box
      else { k.rr(x, 18.4, 1.8, 1.2, 0.2, '#efeae0'); k.F(x + 0.2, 18.7, 1.4, 0.15, '#9aa3ad'); }                                                       // newspaper
    };
    for (let x = 7; x < mw - 8; x += 3.4) item(x);
    // Colour-coded collection bins with lids and the recycling mark.
    const bins = ['#3d7a45', '#2f6fa8', '#c9a227', '#a84a3d'];
    for (let i = 0, x = 3; i < 4; i++, x += 11) {
      const col = bins[i];
      k.rr(x, 40.5, 9, 11, 0.6, k.lg(x, 0, x + 9, 0, [[0, shade(col, 0.15)], [0.4, shade(col, 0.3)], [1, shade(col, -0.25)]]));
      k.rr(x - 0.4, 39.3, 9.8, 1.6, 0.5, shade(col, -0.2)); k.F(x + 3.6, 38.8, 1.8, 0.6, shade(col, -0.35));
      for (let a = 0; a < 3; a++) k.arc(x + 4.5, 45.5, 1.4, a * 2.09 + 0.3, a * 2.09 + 1.7, '#ffffff', 0.3);
      k.ell(x + 1.8, fl - 0.1, 0.7, 0.7, '#1a1a1a'); k.ell(x + 7.2, fl - 0.1, 0.7, 0.7, '#1a1a1a');
    }
    // Baler: a hydraulic press with its ram, control box and a finished bale; stacked bales with strapping.
    const bx = 50;
    k.rr(bx, 31, 20, 20.5, 0.4, k.lg(bx, 0, bx + 20, 0, [[0, '#5f8a5a'], [0.4, '#86b07e'], [1, '#4a6e46']]));
    k.F(bx + 1, 29, 18, 2.4, '#3d5a3a'); k.F(bx + 8.6, 22, 2.8, 7, k.lg(bx + 8.6, 0, bx + 11.4, 0, [[0, '#c9ced6'], [0.5, '#eef1f4'], [1, '#9aa3ad']]));
    k.F(bx + 2, 36, 16, 8, '#2a3428'); k.F(bx + 2, 36, 16, 0.4, '#e8c22a'); for (let s2 = 0; s2 < 8; s2++) k.F(bx + 2 + s2 * 2, 43.6, 1, 0.4, s2 % 2 ? '#111' : '#e8c22a');
    k.rr(bx + 15, 32.2, 4, 3, 0.3, '#2b2f36'); k.ell(bx + 16.2, 33.7, 0.45, 0.45, '#59e37d'); k.ell(bx + 17.8, 33.7, 0.45, 0.45, '#e04848');
    const bale = (x, y) => { k.rr(x, y, 9, 5.6, 0.3, k.lg(0, y, 0, y + 5.6, [[0, '#c9a87a'], [1, '#9a7a4a']])); for (let l = 0; l < 6; l++) k.F(x + 0.3, y + 0.5 + l * 0.85, 8.4, 0.18, 'rgba(90,60,30,0.35)'); k.F(x + 2.4, y, 0.25, 5.6, '#2b2f36'); k.F(x + 6.4, y, 0.25, 5.6, '#2b2f36'); };
    bale(bx + 22, fl - 5.6); bale(bx + 22, fl - 11.2);
    if (o.mailLv >= 2) {
      // Second baling line (upgrade 2): a compact press on the mezzanine deck and a taller bale stack.
      bale(bx + 22, fl - 16.8);
      // The mezzanine deck runs on over the truck bays to carry it.
      const px = mw + 3, dw = 22;
      k.F(mw, 24, dw, 1.4, k.lg(0, 24, 0, 25.4, [[0, '#6b7563'], [1, '#3d4538']])); k.F(mw, 25.4, dw, 0.6, 'rgba(0,0,0,0.3)');
      k.F(mw, 15, dw, 0.45, '#e8c22a'); k.F(mw, 17.6, dw, 0.3, '#e8c22a'); k.F(mw + dw - 0.5, 15, 0.45, 9, '#e8c22a');
      k.rr(px, 14, 14, 10, 0.4, k.lg(px, 0, px + 14, 0, [[0, '#5f8a5a'], [0.4, '#86b07e'], [1, '#4a6e46']]));
      k.F(px + 5.6, 10, 2.4, 4, k.lg(px + 5.6, 0, px + 8, 0, [[0, '#c9ced6'], [0.5, '#eef1f4'], [1, '#9aa3ad']]));
      k.F(px + 1, 17, 12, 4.6, '#2a3428'); k.F(px + 1, 17, 12, 0.3, '#e8c22a');
      k.rr(px + 11, 14.6, 2.4, 1.8, 0.2, '#2b2f36'); k.ell(px + 11.8, 15.5, 0.35, 0.35, '#59e37d');
      k.rr(px + 1.5, 19.4, 6, 3.2, 0.2, k.lg(0, 19.4, 0, 22.6, [[0, '#c9a87a'], [1, '#9a7a4a']]));
    }
    // A small forklift parked by the bales.
    const fx = bx + 33;
    k.rr(fx, fl - 12.6, 6, 5.2, 0.6, '#f2a541'); k.F(fx + 0.6, fl - 16.4, 0.3, 4, '#2b2b2b'); k.F(fx + 5.1, fl - 16.4, 0.3, 4, '#2b2b2b'); k.F(fx + 0.6, fl - 16.6, 4.8, 0.35, '#2b2b2b');
    k.F(fx - 1.2, fl - 13.6, 0.5, 8, '#3a3a3a'); k.F(fx - 3.2, fl - 6.4, 2.6, 0.4, '#3a3a3a');
    k.ell(fx + 1.2, fl - 6.8, 1, 1, '#1a1a1a'); k.ell(fx + 4.8, fl - 6.8, 1.2, 1.2, '#1a1a1a');
    // Truck bays: roller doors with slats, hazard headers and floor markings (the renderer animates the trucks).
    const bay = (dx) => {
      k.F(dx - 0.8, 25.2, 23.6, fl - 25.2, '#5d646d');
      k.F(dx, 26, 22, fl - 26, k.lg(0, 26, 0, fl, [[0, '#a7adb5'], [1, '#7f868f']]));
      for (let y = 27; y < fl; y += 1.5) { k.F(dx, y, 22, 0.25, '#6f767e'); k.F(dx, y + 0.25, 22, 0.15, 'rgba(255,255,255,0.18)'); }
      for (let x = dx; x < dx + 22; x += 4) { k.F(x, 25.2, 2, 0.8, '#e8c22a'); k.F(x + 2, 25.2, 2, 0.8, '#222'); }
      k.ell(dx + 11, 23.6, 0.6, 0.6, o.lit ? '#ffb02e' : '#7a5a2a');
      for (let x = dx + 2; x < dx + 21; x += 5) k.F(x, fl + 1.2, 2.5, 0.3, '#e8c22a');
    };
    bay(W - 26);
    if (o.look2) bay(W - 52);
    // Light grime: drip streaks under the ducts, scuffs on the walls and floor.
    for (let i = 0; i < 24; i++) k.F(rn.next() * W, 10 + rn.next() * 5, 0.35 + rn.next() * 0.4, 2 + rn.next() * 6, 'rgba(70,62,40,0.16)');
    for (let i = 0; i < 10; i++) k.F(rn.next() * (W - 8), 27 + rn.next() * 10, 3 + rn.next() * 5, 1.5 + rn.next() * 2, 'rgba(80,72,50,0.1)');
    k.F(0, fl - 2.5, W, 2.5, 'rgba(60,55,40,0.18)');
    k.rr(W - 4, 6, 2.6, 3.6, 0.4, '#3d7a45'); for (let a = 0; a < 3; a++) k.arc(W - 2.7, 7.8, 0.8, a * 2.09 + 0.3, a * 2.09 + 1.6, '#fff', 0.18);
  },
  hotelsign(p, W, o) {
    // Rooftop neon sign: a gravel roof strip, two steel posts and a lattice truss holding five red neon
    // letters. Powered, the tubes glow (a wide halo at night); unpowered they are dull, unlit glass.
    const k = kit(p), fl = 24.5, on = o.lit, c = k.c, S = k.S;
    k.F(0, fl, W, 1.5, k.lg(0, fl, 0, fl + 1.5, [[0, '#8a8f98'], [1, '#5b606b']]));
    k.F(0, 26, W, 2, '#2d3038'); k.F(0, 26, W, 0.4, '#454a55');
    const top = 3.2, bot = 19.2;
    // Posts and the truss below the letters.
    for (const px of [W * 0.16, W * 0.84 - 1.2]) { k.F(px, bot, 1.2, fl - bot, '#6d747e'); k.F(px, bot, 0.35, fl - bot, '#9aa3ad'); k.rr(px - 0.9, fl - 0.8, 3, 0.8, 0.2, '#4a4f58'); }
    k.F(W * 0.1, bot, W * 0.8, 0.7, '#6d747e'); k.F(W * 0.1, bot + 3.2, W * 0.8, 0.5, '#5d636d');
    for (let x = W * 0.1, i = 0; x < W * 0.9 - 1; x += 3.2, i++) k.ln([[x, i % 2 ? bot + 0.5 : bot + 3.4], [x + 3.2, i % 2 ? bot + 3.4 : bot + 0.5]], '#7b8590', 0.25);
    // Backing rail the letters hang from.
    k.F(W * 0.06, top - 0.8, W * 0.88, 0.6, '#555b65');
    const letters = 'HOTEL', n = letters.length, slot = (W * 0.88) / n, size = 15.5;
    for (let i = 0; i <= n; i++) k.F(W * 0.06 + slot * i - 0.3 + (i === 0 ? 1 : i === n ? -1 : 0), top - 0.4, 0.6, bot - top + 0.4, '#4d535d');   // struts behind the letters
    c.save();
    c.font = `900 ${size * S}px "Arial Black", Inter, system-ui, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineJoin = 'round';
    for (let i = 0; i < n; i++) {
      const x = (W * 0.06 + slot * (i + 0.5)) * S, y = ((top + bot) / 2 + 0.6) * S, ch = letters[i];
      if (p.mirror) { c.save(); c.translate(x, y); c.scale(-1, 1); c.translate(-x, -y); }
      // Letter channel (the metal can behind the tube), then the tube itself.
      c.lineWidth = 2.4 * S; c.strokeStyle = on ? '#3a0d12' : '#2a2b30'; c.strokeText(ch, x, y);
      if (on) {
        c.shadowColor = '#ff2238'; c.shadowBlur = (o.night ? 9 : 4) * S;
        c.lineWidth = 1.3 * S; c.strokeStyle = '#ff2d3d'; c.strokeText(ch, x, y);
        c.shadowBlur = (o.night ? 4 : 2) * S;
        c.lineWidth = 0.5 * S; c.strokeStyle = '#ffd6da'; c.strokeText(ch, x, y);
        c.shadowBlur = 0;
      } else {
        c.lineWidth = 1.1 * S; c.strokeStyle = '#7a3a40'; c.strokeText(ch, x, y);
      }
      if (p.mirror) c.restore();
    }
    c.restore();
    if (on && o.night) k.glow(W / 2, (top + bot) / 2, W * 0.55, 'rgba(255,40,60,0.16)');
  },
  solar(p, W, o) {
    // Rooftop solar array, open to the sky: a gravel roof slab with a parapet edge, and tilted photovoltaic
    // panels (blue cells, silver frames, a sky reflection) on galvanised A-frame racks with ballast blocks.
    // Bi-facial upgrade: frameless glass-glass panels whose cells are spaced so light passes between them,
    // over a bright white reflective roof membrane that bounces sunlight onto the panels' backs.
    const k = kit(p), fl = 24.5, bi = !!o.bifacial;
    if (bi) {
      k.F(0, fl, W, 1.5, k.lg(0, fl, 0, fl + 1.5, [[0, '#f4f6f8'], [1, '#c9ced6']]));
      for (let x = 0.8; x < W; x += 2.6) k.F(x, fl + 0.25, 1.2, 0.2, 'rgba(255,255,255,0.7)');
    } else {
      k.F(0, fl, W, 1.5, k.lg(0, fl, 0, fl + 1.5, [[0, '#8a8f98'], [1, '#5b606b']]));
      for (let x = 0.5; x < W; x += 1.3) k.F(x, fl + 0.2, 0.4, 0.3, 'rgba(255,255,255,0.12)');
    }
    k.F(0, 26, W, 2, '#2d3038'); k.F(0, 26, W, 0.4, '#454a55');
    const n = Math.max(1, Math.round(W / 16)), pw = W / n;
    for (let i = 0; i < n; i++) {
      const cx = i * pw + pw / 2, lw = pw - 2.4, lh = 9;
      // Rack: rear post, front post, brace and ballast blocks.
      k.F(cx + lw * 0.3, fl - 9.2, 0.7, 9.2, '#9aa3ad'); k.F(cx - lw * 0.35, fl - 3.6, 0.7, 3.6, '#9aa3ad');
      k.ln([[cx - lw * 0.35, fl - 0.4], [cx + lw * 0.3 + 0.35, fl - 8.5]], '#7b8590', 0.3);
      for (const bx of [cx - lw * 0.35 - 1.2, cx + lw * 0.3 - 1]) k.rr(bx, fl - 1.4, 3, 1.4, 0.2, '#b0aca2');
      // Tilted panel.
      k.c.save(); k.c.translate(cx * k.S, (fl - 6.6) * k.S); k.c.rotate(-0.42);
      const x0 = -lw / 2, y0 = -lh / 2;
      if (bi) {
        const ph = lh * 0.42, cols = 6, rows = 2, gx = 0.22;
        k.rr(x0 - 0.25, y0 - 0.25, lw + 0.5, ph + 0.5, 0.25, 'rgba(225,240,255,0.35)');        // clear glass sheet, no frame
        k.F(x0 - 0.25, y0 + ph + 0.25, lw + 0.5, 0.35, 'rgba(255,250,220,0.55)');             // underside catching reflected light
        const cw = (lw - gx * (cols + 1)) / cols, ch = (ph - gx * (rows + 1)) / rows;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const cx3 = x0 + gx + c * (cw + gx), cy3 = y0 + gx + r * (ch + gx);
          k.F(cx3, cy3, cw, ch, k.lg(cx3, cy3, cx3 + cw, cy3 + ch, [[0, '#1b2f5e'], [0.5, '#2f5fb3'], [1, '#1a2c58']]));
          k.F(cx3, cy3 + ch * 0.5 - 0.04, cw, 0.08, 'rgba(190,215,255,0.4)');
        }
        k.P([[x0 + lw * 0.15, y0], [x0 + lw * 0.32, y0], [x0 + lw * 0.2, y0 + ph], [x0 + lw * 0.03, y0 + ph]], 'rgba(255,255,255,0.22)');
        k.c.restore();
        continue;
      }
      k.rr(x0 - 0.4, y0 - 0.4, lw + 0.8, lh * 0.42 + 0.8, 0.3, '#c9d0d8');
      k.F(x0, y0, lw, lh * 0.42, k.lg(x0, y0, x0 + lw, y0 + lh * 0.42, [[0, '#1d3a72'], [0.5, '#2b5aa8'], [1, '#1a3466']]));
      for (let cx2 = x0 + lw / 6; cx2 < x0 + lw - 0.1; cx2 += lw / 6) k.F(cx2 - 0.06, y0, 0.12, lh * 0.42, 'rgba(180,210,255,0.45)');
      k.F(x0, y0 + lh * 0.21 - 0.06, lw, 0.12, 'rgba(180,210,255,0.45)');
      k.P([[x0 + lw * 0.15, y0], [x0 + lw * 0.32, y0], [x0 + lw * 0.2, y0 + lh * 0.42], [x0 + lw * 0.03, y0 + lh * 0.42]], 'rgba(255,255,255,0.18)');
      k.c.restore();
    }
  },
  substation(p, W, o) {
    const k = kit(p);
    shell(p, W, '#8f949a', { floor: '#4a4d52', wainscot: false });
    tiles(k, 0, 3, W, 21.5, '#9aa0a6', '#7d838a', 4, 2);                                  // concrete block wall
    // Cable trays with heavy cable bundles drooping between hangers.
    k.F(0, 3.2, W, 0.9, k.lg(0, 3.2, 0, 4.1, [[0, '#868c94'], [1, '#4d5258']]));
    for (let x = 0; x < W; x += 12) { k.ln([[x, 4.1], [x + 6, 5], [x + 12, 4.1]], '#1c1c1c', 0.35); k.ln([[x, 4.1], [x + 6, 4.7], [x + 12, 4.1]], '#8a2a1f', 0.25); }
    // Two oil-filled transformers: tank, radiator fins, conservator, porcelain bushings and a nameplate.
    for (const tx of [3, 21]) {
      if (tx + 16 > W) break;
      k.rr(tx, 11, 14, 13, 0.4, k.lg(tx, 0, tx + 14, 0, [[0, '#5c6648'], [0.35, '#8a9668'], [1, '#4e5740']]));
      for (let f = tx + 0.8; f < tx + 13.4; f += 1.3) k.F(f, 12.2, 0.7, 11, k.lg(f, 0, f + 0.7, 0, [[0, '#6f7a56'], [1, '#4a5338']]));
      k.rr(tx + 4, 14, 5, 2.4, 0.2, '#d9d4c0'); k.F(tx + 4.4, 14.6, 4.2, 0.25, '#555'); k.F(tx + 4.4, 15.4, 3, 0.25, '#555');
      k.rr(tx + 1, 7.4, 12, 2.2, 1.1, k.lg(0, 7.4, 0, 9.6, [[0, '#9aa682'], [1, '#5c6648']])); k.F(tx + 5, 9.6, 0.6, 1.4, '#4e5740');
      for (const bx of [tx + 3, tx + 7, tx + 11]) {
        for (let d = 0; d < 4; d++) k.ell(bx, 10.7 - d * 0.9, 1, 0.35, d % 2 ? '#e8e2d4' : '#cfc8b8');
        k.F(bx - 0.25, 6.3, 0.5, 1.4, '#3a3a3a'); k.ln([[bx, 6.3], [bx, 4.4]], '#2b2b2b', 0.2);
      }
      k.F(tx + 0.6, 23.6, 12.8, 0.9, '#3c4230');
    }
    // Switchgear line-up: mimic diagram, meters with needles and indicator lamps.
    for (let x = 40, i = 0; x + 7 <= W - 1; x += 8, i++) {
      k.rr(x, 6, 7, 18.5, 0.3, k.lg(x, 0, x + 7, 0, [[0, '#b9bfc6'], [0.4, '#dfe3e7'], [1, '#a8aeb5']]));
      k.F(x + 0.5, 7, 6, 4.4, '#c8ced4');
      k.ln([[x + 1, 9.2], [x + 6, 9.2]], '#2f6fe4', 0.2); k.ln([[x + 3.5, 7.4], [x + 3.5, 11]], '#2f6fe4', 0.2); k.ell(x + 3.5, 9.2, 0.5, 0.5, '#e8643c');
      for (const mx of [x + 1.8, x + 5.2]) { k.ell(mx, 13, 1, 1, '#f5f5f0'); k.arc(mx, 13, 1, 0, 6.3, '#555', 0.12); k.ln([[mx, 13], [mx + 0.6 * Math.cos(-0.6 - i * 0.3), 13 + 0.6 * Math.sin(-0.6 - i * 0.3)]], '#c0392b', 0.12); }
      for (let l = 0; l < 3; l++) k.ell(x + 1.6 + l * 1.9, 15.4, 0.45, 0.45, l === 1 ? '#e3c259' : (o.lit ? '#59e37d' : '#2e6b3c'));
      k.F(x + 3.3, 16.6, 0.35, 7, '#8d939a'); k.rr(x + 5.2, 18, 0.7, 2.6, 0.2, '#3a3a3a');
      k.F(x + 0.5, 22.6, 6, 0.5, 'rgba(0,0,0,0.15)');
    }
    // High-voltage warning sign and hazard striping.
    const sx = Math.min(W - 8, 37.5);
    k.P([[sx, 13.6], [sx + 2.6, 18.4], [sx - 2.6, 18.4]], '#f2c230'); k.P([[sx, 14.4], [sx + 1.9, 17.9], [sx - 1.9, 17.9]], '#1c1c1c'); k.P([[sx, 14.9], [sx + 1.6, 17.6], [sx - 1.6, 17.6]], '#f2c230');
    k.P([[sx + 0.2, 15.2], [sx - 0.5, 16.6], [sx + 0.1, 16.6], [sx - 0.3, 17.4], [sx + 0.6, 16.1], [sx, 16.1]], '#1c1c1c');
    for (let x = 0; x < W; x += 2) k.F(x, 24.5, 1, 0.6, x % 4 ? '#111' : '#f2c230');
  },

  pump(p, W, o) {
    const k = kit(p);
    shell(p, W, '#7d8f9c', { floor: '#3e4a52', wainscot: false });
    tiles(k, 0, 3, W, 21.5, '#8a9aa6', '#6f7f8a', 4, 2);
    const hpipe = (x, y, w, d, col) => { k.F(x, y, w, d, k.lg(0, y, 0, y + d, [[0, shade(col, 0.35)], [0.4, col], [1, shade(col, -0.4)]])); for (let fx = x + 6; fx < x + w - 1; fx += 14) k.rr(fx, y - 0.35, 0.7, d + 0.7, 0.15, shade(col, -0.15)); };
    const vpipe = (x, y, w, h, col) => { k.F(x, y, w, h, k.lg(x, 0, x + w, 0, [[0, shade(col, 0.35)], [0.4, col], [1, shade(col, -0.4)]])); };
    const valve = (x, y) => { k.F(x - 0.25, y, 0.5, 1.6, '#555'); k.arc(x, y - 0.2, 1.2, 0, 6.3, '#c0392b', 0.35); for (let s2 = 0; s2 < 3; s2++) k.ln([[x, y - 0.2], [x + Math.cos(s2 * 2.1) * 1.1, y - 0.2 + Math.sin(s2 * 2.1) * 1.1]], '#c0392b', 0.18); };
    hpipe(0, 3.6, W, 2.4, '#2f78b7');
    hpipe(0, 6.8, W, 1.4, '#7aa64a');
    for (const x of [3, W - 5]) { vpipe(x, 0, 2.2, 22, '#2f78b7'); k.rr(x - 0.5, 10, 3.2, 1, 0.2, '#9aa3ad'); }
    for (let x = 12; x < W - 8; x += 22) valve(x, 2.6);
    // Duty pumps: finned motor, coupling guard, volute casing with flanged outlet and a pressure gauge.
    for (const px of [8, 30]) {
      if (px + 21 > W - 6) break;
      k.rr(px - 1.5, 21, 21, 3.5, 0.3, k.lg(0, 21, 0, 24.5, [[0, '#b0b8c0'], [1, '#7f8890']]));
      k.rr(px, 12.5, 9, 8.5, 0.8, k.lg(0, 12.5, 0, 21, [[0, '#5a8fc6'], [0.5, '#3d6fa1'], [1, '#2a4c70']]));
      for (let f = px + 0.6; f < px + 9; f += 1.1) k.F(f, 13, 0.4, 7.6, 'rgba(0,0,0,0.18)');
      k.rr(px - 0.8, 14, 0.9, 5.5, 0.3, '#2a4c70');
      k.rr(px + 9, 14.5, 2.6, 5, 0.3, k.lg(0, 14.5, 0, 19.5, [[0, '#f2c24a'], [1, '#c98f1f']]));
      k.ell(px + 15.5, 16.8, 4.4, 4.4, k.lg(px + 11, 12.4, px + 20, 21.2, [[0, '#5a8fc6'], [1, '#2a4c70']]));
      k.ell(px + 15.5, 16.8, 3, 3, '#4a7fb3'); k.ell(px + 15.5, 16.8, 1.4, 1.4, '#2a4c70'); for (let b = 0; b < 6; b++) k.ell(px + 15.5 + Math.cos(b * 1.05) * 3.7, 16.8 + Math.sin(b * 1.05) * 3.7, 0.25, 0.25, '#9aa3ad');
      vpipe(px + 14.6, 6.4, 1.9, 6.2, '#2f78b7');
      k.ell(px + 15.5, 10, 1.3, 1.3, '#f5f5f0'); k.arc(px + 15.5, 10, 1.3, 0, 6.3, '#555', 0.15); k.ln([[px + 15.5, 10], [px + 16.2, 9.4]], '#c0392b', 0.15);
      hpipe(px + 19.5, 17.4, 2.5, 1.6, '#2f78b7');
    }
    const ex = 52;
    if (W >= 90) {
      // Plate heat exchanger, a pressurised expansion tank and a control panel.
      k.rr(ex, 9, 7.5, 15.5, 0.3, '#5a636b');
      for (let kk = ex + 0.8; kk < ex + 7; kk += 0.7) k.F(kk, 10, 0.45, 13.5, k.lg(kk, 0, kk + 0.45, 0, [[0, '#d0d7dd'], [1, '#8e979f']]));
      vpipe(ex + 1.5, 6, 1.6, 3, '#2f78b7'); vpipe(ex + 4.5, 8, 1.6, 1, '#7aa64a');
      k.rr(ex + 11, 8, 8, 15.5, 4, k.lg(ex + 11, 0, ex + 19, 0, [[0, '#a83a2a'], [0.4, '#e05a42'], [1, '#8a2a1f']]));
      k.F(ex + 11.5, 23, 7, 1.5, '#5a636b'); k.ell(ex + 15, 12, 1, 1, '#f5f5f0');
      k.rr(ex + 23, 9, 9, 12, 0.4, k.lg(ex + 23, 0, ex + 32, 0, [[0, '#c4cbd2'], [1, '#9aa3ab']]));
      k.F(ex + 24, 10, 7, 3.2, o.lit ? '#1f6b45' : '#24332b'); if (o.lit) { k.text('2.4 bar', ex + 27.5, 11.6, 1.2, '#9be37d', '700'); }
      for (let l = 0; l < 3; l++) k.ell(ex + 25 + l * 2.5, 15.2, 0.6, 0.6, ['#59e37d', '#e3c259', '#59e37d'][l]);
      for (let b = 0; b < 2; b++) k.rr(ex + 24.5 + b * 4, 17.2, 2.5, 2.4, 0.4, '#5d646d');
    }
  },

  telecom(p, W, o) {
    const k = kit(p);
    shell(p, W, '#b9bdd0', { floor: '#4a4e5e', wainscot: false });
    k.F(0, 3.2, W, 1.2, k.lg(0, 3.2, 0, 4.4, [[0, '#7c8192'], [1, '#4d5160']])); for (let x = 1; x < W; x += 2.5) k.F(x, 3.2, 0.4, 1.2, '#9aa0b2');
    const fibre = ['#f2c230', '#3fa7d6', '#e8643c', '#7bc96f'];
    fibre.forEach((c, i) => { k.ln([[4 + i * 1.1, 0], [4 + i * 1.1, 4.4], [6 + i * 4, 7.6]], c, 0.35); });
    // Carrier demarcation boxes with coiled fibre.
    for (let i = 0; i < 3; i++) {
      const x = 3 + i * 5;
      k.rr(x, 8, 4, 5, 0.3, k.lg(x, 0, x + 4, 0, [[0, ['#e8e2d4', '#d6e2f0', '#ece0ee'][i]], [1, ['#c9c2b2', '#b4c4d8', '#d0c0d4'][i]]]));
      k.arc(x + 2, 10.2, 1, 0, 6.3, fibre[i], 0.2); k.ell(x + 2, 12.2, 0.45, 0.45, o.lit ? '#59e37d' : '#2e6b3c');
    }
    // Patch racks (the renderer pulses their port lights): frames, patch panels, cable fingers and patch cords.
    for (const x of telecomRacks(W, o.racks || 2)) {
      k.rr(x - 0.2, 5, 8.4, 19.5, 0.3, k.lg(x, 0, x + 8, 0, [[0, '#14161d'], [0.5, '#262a35'], [1, '#121419']]));
      for (let y = 6.5; y < 22; y += 2.2) {
        k.rr(x + 0.8, y, 6.4, 1.4, 0.15, '#363b48'); k.F(x + 0.8, y, 6.4, 0.2, '#4a5060');
        for (let kk = 0; kk < 5; kk++) k.F(x + 1.15 + kk * 1.25, y + 0.42, 0.6, 0.6, '#1a1d24');
      }
      for (let y = 7.4; y < 21; y += 4.4) { const col = fibre[(y * 3 | 0) % 4]; k.ln([[x + 2, y + 0.6], [x + 4, y + 2.4], [x + 6.2, y + 0.6]], col, 0.18); }
      k.F(x + 3.5, 4.4, 1, 0.6, '#f2c230');
    }
    // UPS cabinet with a status screen.
    const ux = W - 10;
    k.rr(ux, 10, 8, 14.5, 0.4, k.lg(ux, 0, ux + 8, 0, [[0, '#2e333e'], [0.5, '#454b58'], [1, '#2a2e38']]));
    k.rr(ux + 1, 11.5, 6, 2.6, 0.3, o.lit ? '#1f6b45' : '#24332b'); if (o.lit) { k.F(ux + 1.5, 12.2, 3.4, 0.35, '#9be37d'); k.F(ux + 1.5, 13, 2.2, 0.3, '#9be37d'); }
    for (let y = 16; y < 23; y += 1.2) k.F(ux + 1, y, 6, 0.45, '#22262f');
  },

  battery(p, W) {
    const k = kit(p);
    shell(p, W, '#4a5a50', { floor: '#2f3a33', wainscot: false, texture: false });
    k.F(0, 3.4, W, 0.9, '#c0392b'); k.F(0, 3.6, W, 0.3, '#e8643c');                                    // DC busbar
    // Battery cabinets (the renderer fills each window with the charge level).
    for (let x = 1; x + 6 <= W; x += 8) {
      k.rr(x, 5, 6, 19.5, 0.4, k.lg(x, 0, x + 6, 0, [[0, '#26402f'], [0.4, '#3a5c44'], [1, '#1f3327']]));
      k.F(x + 2, 4.2, 0.6, 1, '#c0392b'); k.F(x + 3.4, 4.2, 0.6, 1, '#2b2b2b');
      k.rr(x + 1.6, 6.6, 2.8, 15.8, 0.3, '#132018'); k.F(x + 1.8, 6.8, 0.4, 15.4, 'rgba(255,255,255,0.08)');
      for (let y = 7; y < 22; y += 3) k.F(x + 1.7, y, 2.6, 0.12, 'rgba(155,227,125,0.25)');
      k.ell(x + 5.1, 7.2, 0.3, 0.3, '#9be37d'); for (let v = 0; v < 3; v++) k.F(x + 4.8, 18 + v * 1.2, 0.8, 0.3, '#1a2a20');
      k.F(x + 0.5, 23.4, 5, 0.6, '#1f3227');
    }
  },
};

Object.assign(ROOM_ART, WORK_ART, UTILITY_ART);
ROOM_ART.officelg = ROOM_ART.office;

// Lobbies (single or double height): veined stone walls, fluted columns, tall arched windows, a polished marble
// floor, a curved reception desk with brass lettering, sofas and big plants; the double-height lobby adds a
// mezzanine with a glass-and-brass balustrade and crystal chandeliers.
function grandLobby(p, W, o, HH) {
  const k = kit(p), tall = HH > 30, fl = HH - 3.5;
  k.F(0, 0, W, 2, '#5a5f69'); k.F(0, 0, W, 0.5, '#757b86');
  k.F(0, 2, W, fl - 2, k.lg(0, 2, 0, fl, [[0, '#f1e9da'], [1, '#e4d9c4']]));
  for (let i = 0; i < W / 6; i++) { const x = (i * 53) % W, y = 4 + ((i * 29) % (fl - 8)); k.ln([[x, y], [x + 3, y + 1.4], [x + 5.5, y + 0.8]], 'rgba(170,150,120,0.16)', 0.1); }
  // Coffered cornice and recessed ceiling lights.
  k.F(0, 2, W, 1.2, '#d9cdb4'); k.F(0, 3.2, W, 0.3, '#b8a888');
  for (let x = 0.2; x < W; x += 1.1) { k.F(x, 3.5, 0.55, 0.45, '#e3d8c2'); k.F(x, 3.9, 0.55, 0.1, 'rgba(0,0,0,0.15)'); }   // dentil moulding
  for (let x = 6; x < W - 2; x += 12) { k.ell(x, 3.5, 1.2, 0.25, o.lit ? '#fff3cf' : '#cfc6b4'); if (o.lit) k.glow(x, 4.5, 5, 'rgba(255,235,180,0.22)'); }
  // Stone wainscot with a brass trim.
  const wy = fl - 7;
  k.F(0, wy, W, fl - wy, k.lg(0, wy, 0, fl, [[0, '#d8ccb4'], [1, '#c2b498']]));
  for (let x = 1; x < W - 4; x += 8) { k.F(x, wy + 1, 6.5, fl - wy - 2, 'rgba(255,255,255,0.12)'); k.F(x, fl - 1.2, 6.5, 0.2, 'rgba(0,0,0,0.12)'); }
  k.F(0, wy - 0.3, W, 0.35, '#c9a24a');
  // Tall arched windows between the columns.
  const top = tall ? 6 : 4.5, wh = tall ? fl - 14 : 10;
  for (let x = 18; x + 12 <= W - 4; x += 32) {
    const cx = x + 6;
    k.F(x - 0.7, top + 3, 13.4, wh - 3 + 0.7, '#f4f1ea'); k.ell(cx, top + 3, 6.7, 3.7, '#f4f1ea', 0, Math.PI, 0);
    const sky = o.night ? [[0, '#0e1530'], [1, '#24346a']] : [[0, '#7fb8e8'], [1, '#cfe8f8']];
    k.F(x, top + 3, 12, wh - 3, k.lg(0, top, 0, top + wh, sky)); k.ell(cx, top + 3, 6, 3, k.lg(0, top, 0, top + wh, sky), 0, Math.PI, 0);
    for (let m = 1; m < 3; m++) k.F(x + m * 4 - 0.15, top, 0.3, wh, '#e6e1d6');
    for (let yy = top + 3 + 5; yy < top + wh - 1; yy += 5) k.F(x, yy, 12, 0.3, '#e6e1d6');
    k.arc(cx, top + 3, 3, Math.PI, 0, '#e6e1d6', 0.3);
    if (!o.night) k.P([[x + 7, top + 2], [x + 9, top + 2], [x + 5, top + wh - 2], [x + 3, top + wh - 2]], 'rgba(255,255,255,0.18)');
    else for (let i = 0; i < 6; i++) k.ell(x + 1 + (i * 3.7) % 10, top + 4 + (i * 2.3) % (wh - 5), 0.12, 0.12, '#e6e9ff');
    k.F(x - 1.2, top + wh, 14.4, 0.8, '#d9cfb9');
  }
  // Fluted columns with capitals and bases.
  for (let x = 8; x + 6 <= W - 2; x += 32) {
    k.F(x, 3.5, 6, fl - 4, k.lg(x, 0, x + 6, 0, [[0, '#c8bca4'], [0.35, '#f5efe2'], [0.65, '#e4dac6'], [1, '#bfb299']]));
    for (let f = 1; f < 6; f++) k.F(x + f - 0.08, 6, 0.16, fl - 9.5, 'rgba(150,130,100,0.25)');
    k.rr(x - 1, 3.4, 8, 1.6, 0.3, '#d9cdb4'); k.F(x - 0.6, 5, 7.2, 0.5, '#c9bda5');
    k.rr(x - 1, fl - 2.2, 8, 1.8, 0.3, '#d9cdb4'); k.F(x - 1, fl - 0.6, 8, 0.5, '#bfb299');
  }
  // Brass wall sconces between the windows and the next column.
  for (let x = 35; x < W - 3; x += 32) {
    const sy = tall ? 38 : 9.5;
    k.rr(x - 0.6, sy + 0.4, 1.2, 2.2, 0.3, '#b8954a'); k.ln([[x, sy + 1.4], [x - 1.6, sy - 0.2]], '#b8954a', 0.18); k.ln([[x, sy + 1.4], [x + 1.6, sy - 0.2]], '#b8954a', 0.18);
    for (const dx of [-1.6, 1.6]) { k.P([[x + dx - 0.8, sy - 1.6], [x + dx + 0.8, sy - 1.6], [x + dx + 0.6, sy - 0.2], [x + dx - 0.6, sy - 0.2]], o.lit ? '#fff0c8' : '#e8dcc0'); if (o.lit) k.glow(x + dx, sy - 1, 3.2, 'rgba(255,225,160,0.35)'); }
  }
  // Polished marble floor: diagonal veined slabs with column reflections and a sheen.
  k.F(0, fl, W, 1.5, k.lg(0, fl, 0, fl + 1.5, [[0, '#f2eadb'], [1, '#d6cab2']]));
  for (let x = 0, i = 0; x < W; x += 4, i++) { k.P([[x, fl + 0.75], [x + 2, fl], [x + 4, fl + 0.75], [x + 2, fl + 1.5]], i % 2 ? '#cfc2a8' : '#e2d7c2'); k.ln([[x + 0.6, fl + 0.4], [x + 1.8, fl + 1.1], [x + 3.2, fl + 0.6]], 'rgba(150,135,110,0.3)', 0.06); }
  for (let x = 8; x + 6 <= W - 2; x += 32) k.F(x, fl, 6, 1.5, 'rgba(255,255,255,0.18)');
  k.F(0, fl, W, 0.4, 'rgba(255,255,255,0.4)');
  k.F(0, HH - 2, W, 2, '#2d3038'); k.F(0, HH - 2, W, 0.5, '#454a55');
  if (tall) {
    // Mezzanine with a glass balustrade and brass handrail.
    const my = 27;
    k.F(0, my, W, 2, k.lg(0, my, 0, my + 2, [[0, '#d9cfb9'], [1, '#a89a80']])); k.F(0, my + 2, W, 0.8, 'rgba(0,0,0,0.2)');
    k.F(0, my - 5, W, 5, 'rgba(190,220,240,0.28)'); k.F(0, my - 5.3, W, 0.4, '#c9a24a');
    for (let x = 2; x < W; x += 6) k.F(x, my - 5, 0.35, 5, '#b8954a');
    // Crystal chandeliers.
    for (let x = 22; x < W - 10; x += 40) {
      k.ln([[x, 2], [x, 8]], '#b8954a', 0.15);
      k.ell(x, 9.5, 5, 1, '#c9a24a'); k.ell(x, 9.3, 4.4, 0.6, '#e3c27a');
      k.ell(x, 12.5, 3.4, 0.7, '#c9a24a');
      for (let d = -4.5; d <= 4.5; d += 1.1) { k.ln([[x + d, 10], [x + d, 11.2 + (Math.abs(d) < 2 ? 0.8 : 0)]], 'rgba(255,255,255,0.5)', 0.06); k.ell(x + d, 11.4 + (Math.abs(d) < 2 ? 0.8 : 0), 0.22, 0.32, 'rgba(235,245,255,0.95)'); }
      for (let d = -3; d <= 3; d += 1.2) k.ell(x + d, 13.6, 0.2, 0.3, 'rgba(235,245,255,0.95)');
      for (let d = -4; d <= 4; d += 2) { k.F(x + d - 0.15, 8, 0.3, 1.2, '#f6efe0'); if (o.lit) k.ell(x + d, 7.8, 0.22, 0.35, '#ffe9a8'); }
      if (o.lit) k.glow(x, 11, 12, 'rgba(255,225,150,0.25)');
    }
  }
  // Reception desk: curved stone front, wood top, brass lettering and a monitor.
  if (W >= 40) {
    const cx = W / 2, dy = fl - 7.6;
    if (tall) { k.F(cx - 7, 31.5, 14, 3.6, '#2b3a5a'); k.text('WELCOME', cx, 33.35, 2, '#e3c27a', '800'); }
    k.P([[cx - 10, dy + 1], [cx + 10, dy + 1], [cx + 10.6, fl], [cx - 10.6, fl]], k.lg(cx - 10, 0, cx + 10, 0, [[0, '#7a5236'], [0.4, '#a87a52'], [1, '#6b4630']]));
    for (let x = cx - 8; x < cx + 8; x += 4) k.F(x, dy + 2.4, 3.2, fl - dy - 3.8, 'rgba(0,0,0,0.12)');
    k.rr(cx - 10.8, dy, 21.6, 1.2, 0.4, k.lg(0, dy, 0, dy + 1.2, [[0, '#f4efe4'], [1, '#c9c0b0']]));
    k.F(cx - 10.6, dy + 1.2, 21.2, 0.3, '#c9a24a');
    if (!tall) k.text('WELCOME', cx, dy + 4, 1.6, '#e3c27a', '800');   // brass letters on the desk front
    k.rr(cx - 2.2, dy - 3.4, 4.4, 2.8, 0.3, '#1c2028'); k.F(cx - 1.9, dy - 3.1, 3.8, 2.1, o.lit ? '#8fd1ff' : '#3a4558'); k.F(cx - 0.4, dy - 0.6, 0.8, 0.6, '#2b2f3a');
    k.ell(cx + 6, dy - 0.3, 0.7, 0.5, '#d4b04a', 0, Math.PI, 0);
    k.rr(cx - 8, dy - 2.4, 1.6, 2.4, 0.4, '#f4f1ea'); for (const [ox, oy] of [[-0.5, -3.6], [0.4, -4.2], [0.7, -3.2], [0, -2.9]]) k.ell(cx - 7.2 + ox, dy + oy, 0.6, 0.5, '#f6dceb');   // flowers
    k.F(cx - 14, fl, 28, 0.5, '#8a2a2a'); for (let x = cx - 13.5; x < cx + 13.5; x += 1.4) k.F(x, fl + 0.12, 0.6, 0.22, '#c9a24a');                    // runner
  }
  // Lounge groups: two velvet armchairs either side of a lamp table, kept clear of the desk and the sofa.
  for (let gx = 16; gx + 22 < W; gx += 92) {   // in every other gap between the palms (46 apart)
    if (W >= 40 && Math.abs(gx + 11 - W / 2) < 24) continue;
    if (W >= 60 && gx + 22 > W - 25) continue;
    for (const [ax, dir] of [[gx, 1], [gx + 13, -1]]) {
      const back = dir > 0 ? ax : ax + 7.2;
      k.rr(back - 0.2, fl - 9, 1.8, 7.4, 0.8, k.lg(back, 0, back + 1.8, 0, [[0, '#1f4a5a'], [1, '#2f6a7a']]));
      k.rr(ax, fl - 5.2, 9, 3, 1, k.lg(0, fl - 5.2, 0, fl - 2.2, [[0, '#3f7f8f'], [1, '#22505e']]));
      k.rr(ax + (dir > 0 ? 6.6 : 0), fl - 6.2, 2.4, 4, 0.9, '#2a5d6c');
      k.F(ax + 1, fl - 2.2, 0.5, 2.2, '#2b1a12'); k.F(ax + 7.5, fl - 2.2, 0.5, 2.2, '#2b1a12');
    }
    const tx = gx + 9.4;
    k.ell(tx + 1.8, fl - 5.2, 2.2, 0.45, '#3a2418'); k.F(tx + 1.55, fl - 4.9, 0.5, 4.9, '#2b1a12'); k.ell(tx + 1.8, fl - 0.1, 1.2, 0.2, '#2b1a12');
    k.F(tx + 1.65, fl - 8.4, 0.3, 3.2, '#c9a24a');
    k.P([[tx + 0.4, fl - 8.2], [tx + 3.2, fl - 8.2], [tx + 2.7, fl - 10.4], [tx + 0.9, fl - 10.4]], o.lit ? '#ffe6a8' : '#e8dcc0'); if (o.lit) k.glow(tx + 1.8, fl - 9.2, 4.5, 'rgba(255,214,140,0.35)');
  }
  // Palms in tall brass urns.
  for (let x = 4; x < W - 6; x += 46) {
    const cx = x + 2.5;
    if (W >= 40 && Math.abs(cx - W / 2) < 14) continue;   // clear of the desk
    if (W >= 60 && cx > W - 27) continue;                 // and the sofa
    k.P([[cx - 2, fl], [cx + 2, fl], [cx + 2.6, fl - 5], [cx - 2.6, fl - 5]], k.lg(cx - 2.6, 0, cx + 2.6, 0, [[0, '#8a6a2a'], [0.4, '#ecd08a'], [1, '#7a5a20']]));
    k.F(cx - 2.8, fl - 5.3, 5.6, 0.5, '#c9a24a'); k.F(cx - 2.2, fl - 2.6, 4.4, 0.3, 'rgba(0,0,0,0.15)');
    k.ln([[cx, fl - 5.2], [cx - 0.3, fl - 11.5]], '#5a4030', 0.32);
    for (let i = 0; i < 11; i++) {
      const a = -Math.PI / 2 + (i - 5) * 0.3, len = 5.4 - Math.abs(i - 5) * 0.22, bx = cx - 0.3, by = fl - 11.5;
      const ex = bx + Math.cos(a) * len, ey = by + Math.sin(a) * len * 0.75 + Math.abs(i - 5) * 0.6;
      k.P([[bx, by], [bx + (ex - bx) * 0.5 - 0.7, by + (ey - by) * 0.5 - 0.55], [ex, ey], [bx + (ex - bx) * 0.5 + 0.7, by + (ey - by) * 0.5 + 0.55]], i % 2 ? '#3d8a43' : '#2c6b34');
      k.ln([[bx, by], [ex, ey]], '#6ab664', 0.06);
    }
  }
  if (W >= 60) {
    const sx = W - 23;
    k.rr(sx, fl - 6.5, 15, 3.4, 1, k.lg(0, fl - 6.5, 0, fl - 3, [[0, '#8a3b3b'], [1, '#5e2626']]));
    k.rr(sx - 1, fl - 4.2, 17, 3.4, 1, k.lg(0, fl - 4.2, 0, fl - 0.8, [[0, '#9a4545'], [1, '#6b2c2c']]));
    k.rr(sx - 1.6, fl - 5.4, 2.6, 4.6, 1, '#6e2f2f'); k.rr(sx + 14.4, fl - 5.4, 2.6, 4.6, 1, '#6e2f2f');
    k.F(sx + 7.3, fl - 4, 0.15, 2.8, 'rgba(0,0,0,0.2)');
    for (const lx of [sx, sx + 14.6]) k.F(lx, fl - 0.8, 0.5, 0.8, '#2b1a12');
  }
}


function chandelier(p, x, lit) {
  const { r } = p;
  r(x, 2, 0.5, 3, '#caa54a'); r(x - 4, 5, 9, 1, '#caa54a'); r(x - 3, 6, 7, 0.5, '#a8862f');
  for (let k = -4; k <= 4; k += 2) { r(x + k, 4, 0.5, 1, '#fff6cf'); if (lit) r(x + k - 0.5, 3.5, 1.5, 0.5, 'rgba(255,240,180,0.8)'); }
  if (lit) r(x - 5, 6.5, 11, 2, 'rgba(255,215,120,0.3)');
}

function hotelRoom(p, W, o, size) {
  // Deep tan walls from floor to ceiling over a dark wood floor; clean single-pane windows (no glazing bars)
  // onto the city; an upholstered bed with a turned-down duvet; nightstands with glowing lamps.
  const k = kit(p), rnd = o.rnd;
  const wall = size === 3 ? '#5e4430' : size === 2 ? '#6a4d34' : '#6e5136';
  shell(p, W, wall, { floor: '#3e2c20', wainscot: false, texture: false });
  k.F(0, 2.5, W, 22, k.lg(0, 2.5, 0, 24.5, [[0, shade(wall, 0.08)], [1, shade(wall, -0.12)]]));
  for (let x = 1.5; x < W; x += 3) k.F(x, 2.8, 0.12, 21.5, 'rgba(60,40,20,0.12)');                     // fabric wall texture
  for (let y = 5, row = 0; y < 23; y += 2.6, row++) for (let x = (row % 2) * 1.5; x < W; x += 3) {       // faint damask motif
    k.P([[x, y - 0.7], [x + 0.45, y], [x, y + 0.7], [x - 0.45, y]], shade(wall, 0.07)); k.ell(x, y - 1, 0.18, 0.18, shade(wall, 0.05));
  }
  k.F(0, 2.5, W, 0.9, k.lg(0, 2.5, 0, 3.4, [[0, shade(wall, 0.35)], [1, shade(wall, 0.05)]])); k.F(0, 3.4, W, 0.2, 'rgba(0,0,0,0.25)');   // crown moulding
  k.F(0, 23.2, W, 1.3, k.lg(0, 23.2, 0, 24.5, [[0, '#6a4c38'], [1, '#4a3424']])); k.F(0, 23.2, W, 0.2, '#8a6a50');   // skirting
  const frame = '#4a3424';
  const drape = (x, dir) => {                                                                            // a full-length drape gathered by a tie-back
    const col = size === 3 ? '#4a3a66' : '#7a3a3a';
    k.P([[x, 3.4], [x + 2.2 * dir, 3.4], [x + 1.2 * dir, 12.6], [x + 2 * dir, 20.5], [x, 20.5]], k.lg(x, 0, x + 2.2 * dir, 0, [[0, shade(col, -0.25)], [0.5, shade(col, 0.15)], [1, shade(col, -0.3)]]));
    for (const f of [0.6, 1.3]) k.ln([[x + f * dir, 3.6], [x + f * 0.6 * dir, 12.6], [x + f * dir, 20.3]], 'rgba(0,0,0,0.22)', 0.1);
    k.rr(x + (dir > 0 ? 0 : -1.8), 12.2, 1.8, 0.6, 0.3, '#c9a24a');
  };
  const win = (x, w) => {
    cityWindow(k, x, 4, w, 10.2, o.night, frame, (x * 7) | 0);
    k.F(x + 0.3, 4, w * 0.18, 10.2, 'rgba(255,255,255,0.13)'); k.F(x + w * 0.82 - 0.3, 4, w * 0.18, 10.2, 'rgba(255,255,255,0.13)');   // sheers
    k.rr(x - 3, 2.9, w + 6, 0.9, 0.3, '#3a2418');                                                       // curtain rail
    drape(x - 2.6, 1); drape(x + w + 2.6, -1);
  };
  if (size === 1) win(17, 11);
  else if (size === 2) { win(13.4, 10); win(25, 10); k.F(23.4, 3.2, 1.6, 12, frame); }                  // double window
  else { win(7, 11); win(22, 11); }
  // Bed: tufted headboard, mattress, pillows, white sheet folded over a coloured duvet, and a runner.
  const duvet = size === 3 ? '#6b4f8a' : '#c9b89a', runner = size === 3 ? '#c9a24a' : '#7a2e34';
  const bed = (x, w) => {
    k.rr(x, 13.8, 2.6, 10.7, 0.8, k.lg(x, 0, x + 2.6, 0, [[0, '#4a3020'], [0.5, '#6b4a30'], [1, '#3a2418']]));
    for (let y = 15.5; y < 21; y += 1.8) k.ell(x + 1.3, y, 0.15, 0.15, '#2a180e');
    k.rr(x + 2.4, 18.4, w, 4, 0.6, '#f4f2ee'); k.F(x + 2.4, 22.2, w, 0.4, 'rgba(0,0,0,0.15)');
    k.rr(x + 3, 16.4, 4.6, 2.2, 1, k.lg(0, 16.4, 0, 18.6, [[0, '#ffffff'], [1, '#d9d6cf']]));
    k.rr(x + 7.2, 18, w - 4.8, 4.4, 0.8, k.lg(0, 18, 0, 22.4, [[0, shade(duvet, 0.15)], [1, shade(duvet, -0.2)]]));
    k.F(x + 7.2, 18, w - 4.8, 0.9, '#f8f6f2');                                                         // turned-down sheet
    k.rr(x + 6.2, 16.6, 2.6, 1.9, 0.8, k.lg(0, 16.6, 0, 18.5, [[0, shade(runner, 0.2)], [1, shade(runner, -0.2)]]));   // accent cushion
    for (let q = x + 9; q < x + w + 1.5; q += 2.2) k.ln([[q, 18.95], [q + 0.4, 22.2]], 'rgba(0,0,0,0.08)', 0.1);   // duvet quilting
    k.F(x + w - 1.4, 18.6, 1.6, 3.8, runner);
    k.F(x + 3, 22.4, 0.5, 2.1, '#3a2418'); k.F(x + w + 1.4, 22.4, 0.5, 2.1, '#3a2418');
  };
  const nightstand = (x) => {
    k.rr(x, 19.5, 4, 5, 0.3, k.lg(x, 0, x + 4, 0, [[0, '#6b4a30'], [1, '#4a3020']])); k.F(x + 0.4, 21.2, 3.2, 0.15, '#3a2418'); k.F(x + 1.6, 20.2, 0.8, 0.25, '#c9a24a');
    k.F(x + 1.85, 16.8, 0.3, 2.7, '#c9a24a'); k.ell(x + 2, 19.4, 0.9, 0.2, '#c9a24a');
    k.P([[x + 0.6, 16.9], [x + 3.4, 16.9], [x + 2.9, 14.8], [x + 1.1, 14.8]], o.lit ? '#ffe6a8' : '#e2d6bc');
    if (o.lit) k.glow(x + 2, 16, 4.5, 'rgba(255,214,140,0.35)');
    k.rr(x + 0.3, 19, 1.1, 0.5, 0.1, '#7a2e34'); k.F(x + 0.3, 19.1, 1.1, 0.1, '#f2ead8');                 // a book
    k.rr(x + 2.95, 19.05, 0.85, 0.45, 0.1, '#1f1f22'); k.F(x + 3.05, 19.1, 0.4, 0.15, o.lit ? '#59e37d' : '#2e3a2e');   // alarm clock
  };
  if (size === 1) {
    bed(3, 18); nightstand(W - 6.5);
    painting(k, 4.5, 6.5, 7, 4.5, rnd);
  } else if (size === 2) {
    // Twin beds seen from the foot, side by side: tall upholstered headboards behind, pillows, the duvet's
    // front edge with its turned-down sheet, a footboard and a runner draped over the end.
    const front = (x, w) => {
      k.rr(x, 14.6, w, 6.4, 1, k.lg(x, 0, x + w, 0, [[0, '#4a3020'], [0.5, '#6b4a30'], [1, '#3a2418']]));
      for (let bx = x + 1.5; bx < x + w - 1; bx += 2.2) for (const by of [16.2, 18.4]) k.ell(bx, by, 0.15, 0.15, '#2a180e');
      for (const px of [x + 1.2, x + w / 2 + 0.2]) k.rr(px, 18.2, w / 2 - 1.4, 2.4, 1, k.lg(0, 18.2, 0, 20.6, [[0, '#ffffff'], [1, '#d9d6cf']]));
      k.rr(x - 0.4, 20.2, w + 0.8, 3, 0.6, k.lg(0, 20.2, 0, 23.2, [[0, shade(duvet, 0.15)], [1, shade(duvet, -0.25)]]));
      k.F(x - 0.4, 20.2, w + 0.8, 0.8, '#f8f6f2');
      k.F(x + w * 0.15, 21.4, w * 0.7, 1.8, runner);
      k.rr(x - 0.6, 23, w + 1.2, 1, 0.3, '#3a2418');
      k.F(x, 24, 0.6, 0.5, '#2a180e'); k.F(x + w - 0.6, 24, 0.6, 0.5, '#2a180e');
    };
    front(3.5, 14); front(W - 17.5, 14); nightstand(W / 2 - 2);
    // TV seen edge-on, on a swing-arm bracket fixed to the side wall.
    k.F(W - 1.2, 8.6, 1.2, 2.4, '#2b2b2b'); k.ln([[W - 1.1, 9.8], [W - 2.6, 10.4]], '#3a3a3a', 0.35);
    k.rr(W - 3.4, 6.8, 0.9, 7.6, 0.25, k.lg(W - 3.4, 0, W - 2.5, 0, [[0, '#0b0b0d'], [0.6, '#2a2a30'], [1, '#141418']]));
    if (o.lit) k.F(W - 3.5, 7.2, 0.15, 6.8, 'rgba(120,180,255,0.6)');
  } else {
    bed(3, 24);
    // Lounge: a velvet sofa, a coffee table, a wall TV, a chandelier and a plant.
    const sx = 33;
    k.rr(sx, 16, 16, 4, 1.2, k.lg(0, 16, 0, 20, [[0, '#5d4a7a'], [1, '#3d2e56']]));
    k.rr(sx - 0.6, 19.2, 17.2, 4.6, 1.2, k.lg(0, 19.2, 0, 23.8, [[0, '#6b5690'], [1, '#43325e']]));
    k.rr(sx - 1.6, 18, 2.4, 5.8, 1, '#4d3a6a'); k.rr(sx + 15.2, 18, 2.4, 5.8, 1, '#4d3a6a');
    k.rr(sx + 3, 17, 3, 2.6, 0.9, '#c9b6e4'); k.rr(sx + 10, 17, 3, 2.6, 0.9, '#e3c27a');
    k.F(sx + 1, 23.8, 0.5, 0.7, '#2a180e'); k.F(sx + 14.5, 23.8, 0.5, 0.7, '#2a180e');
    chandelier(p, sx + 8, o.lit);
    k.rr(W - 24, 8.6, 11, 6.8, 0.3, '#0e0f12'); k.F(W - 23.5, 9.1, 10, 5.8, o.lit ? k.lg(W - 23.5, 9, W - 13.5, 15, [[0, '#4f86d8'], [1, '#9c6bff']]) : '#202632');
    k.P([[W - 23.5, 9.1], [W - 20, 9.1], [W - 23.5, 12]], 'rgba(255,255,255,0.08)');
    k.rr(W - 25, 20.5, 13, 4, 0.3, '#3a2418'); k.F(W - 24.4, 21.6, 11.8, 0.2, '#2a180e');
    plant(p, W - 8, 24.5, true);
  }
  // Patterned rug edge along the floor.
  k.F(2, 24.5, W - 4, 0.55, size === 3 ? '#5a3a6a' : '#7a2e34'); for (let x = 2.5; x < W - 2.5; x += 1.4) k.F(x, 24.65, 0.6, 0.25, '#c9a24a');
}

// ---------- public API ----------
// Left edges of the telecom room's server racks (8 wide, 2 apart), centred in the space between the
// carrier boxes on the left and the UPS cabinet on the right.
export function telecomRacks(W, n) {
  const lo = 19, hi = W - 11, span = n * 8 + (n - 1) * 2, x0 = lo + Math.max(0, (hi - lo - span) / 2);
  return Array.from({ length: n }, (_, i) => x0 + i * 10).filter((x) => x + 8 <= hi + 0.01);
}

// Room sprite cache. Each entry holds the full-density picture (level 0) and halved copies (levels 1–4) made on
// demand for zoomed-out views, so the renderer never shrinks a big canvas with expensive filtering. Memory is
// budgeted in pixels with least-recently-used eviction. Under pressure, full-size copies that are only being
// shown zoomed out are dropped first (they are rebuilt if you zoom back in), so big towers still fit.
// Safari caps the total memory of all canvases on a page; past it, new canvases fail ("InvalidStateError"), so it
// gets smaller caches. Evicted canvases are shrunk to 0×0 so their memory is released at once instead of at GC.
const WEBKIT = typeof navigator !== 'undefined' && /^((?!chrome|chromium|crios|fxios|edg|android).)*safari/i.test(navigator.userAgent);
const FIG_PX = WEBKIT ? 6e6 : 24e6;
const release = (c) => { if (c) { c.width = 0; c.height = 0; } };
let CACHE_PX = WEBKIT ? 30e6 : 90e6, cachePx = 0, spriteTick = 0;
export function spriteBudget(px) { if (px) CACHE_PX = px; return { budget: CACHE_PX, used: cachePx, entries: cache.size }; }
const pxOf = (c) => c.width * c.height;
export function spriteFrame() { spriteTick++; }
// Emergency: drop every cached picture (after the browser refused to make a canvas).
export function flushSpriteCaches() {
  for (const ent of cache.values()) for (const c of ent.lv) release(c);
  cache.clear(); cachePx = 0;
  for (const c of FIGS.values()) release(c);
  FIGS.clear(); figPixels = 0;
}                     // the renderer calls this once per frame
export function mipLevel(need) { let l = 0; for (let d = SCALE / 2; d >= need && l < 4; d /= 2) l++; return l; }
function deriveLevel(ent, to) {
  let from = to; while (from > 0 && !ent.lv[from]) from--;
  for (let l = from + 1; l <= to; l++) {
    const prev = ent.lv[l - 1], w = Math.max(1, Math.round(prev.width / 2)), h = Math.max(1, Math.round(prev.height / 2));
    const c = makeCanvas(w, h), g = c.getContext('2d');
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(prev, 0, 0, w, h);
    ent.lv[l] = c; cachePx += pxOf(c);
  }
  return ent.lv[to];
}
function trimCache() {
  if (cachePx <= CACHE_PX) return;
  const goal = CACHE_PX * 0.85;
  for (const ent of cache.values()) {                                  // 1) drop finer-than-needed copies, oldest first
    if (cachePx <= goal) return;
    if (ent.used === spriteTick) continue;
    for (let l = 0; l < ent.want; l++) if (ent.lv[l]) { cachePx -= pxOf(ent.lv[l]); release(ent.lv[l]); ent.lv[l] = null; }
  }
  for (const [k, ent] of cache) {                                      // 2) then evict whole entries not drawn this frame
    if (cachePx <= goal) return;
    if (ent.used === spriteTick) continue;
    for (const c of ent.lv) if (c) { cachePx -= pxOf(c); release(c); }
    cache.delete(k);
  }
}

// Full-density sprite (previews, tests).
export function roomSprite(e, night, lit) { return roomSpriteAt(e, night, lit, SCALE, true); }

// The sprite at the right density for `need` screen px per world px. With build = false, nothing is painted:
// it returns a coarser cached copy if there is one, else null (the renderer then shows the previous picture).
export function roomSpriteAt(e, night, lit, need, build = true) {
  const variant = e.look ?? e.id % 3;
  const leased = e.type === 'meeting' ? !!e.inUse : !!e.leased || !['office', 'officelg', 'cowork', 'callcenter', 'apartment', 'condo', 'studio', 'datacenter'].includes(e.type);
  const gate = e.type === 'ramp' && e.floor === -1;   // the street-level ramp has the barrier gate
  // Stairs and escalators are 1.5 floors tall (up to the landing above, railing halfway into that floor),
  // mirrored on alternate floors so stacked flights zigzag like a real stairwell.
  const flight = e.type === 'stairs' || e.type === 'escalator';
  const flip = flight && Math.abs(e.floor) % 2 === 1;
  const turn = e.type === 'ramp' && Math.abs(e.floor) % 2 === 0;   // stacked ramps alternate their curve, forming a spiral
  // Level 2+ shuttle stops get a second shelter; an upgraded telecom room a third server rack.
  const mailLv = e.type === 'mailroom' ? Math.min(5, e.upgrades || 0) : e.type === 'recycling' ? Math.min(2, e.upgrades || 0) : 0;
  const look2 = ((e.type === 'shuttle' || e.type === 'telecom' || e.type === 'recycling' || e.type === 'clinic') && (e.upgrades ?? (e.upgraded ? 1 : 0)) >= 1)
    || ((e.type === 'security' || e.type === 'housekeeping') && (e.staffCount ?? 2) > 2);   // after the first extra hire   // security: two more monitors after the first extra hire
  const look3 = e.type === 'housekeeping' && (e.staffCount ?? 2) >= ROOMS.housekeeping.maxStaff;   // fully staffed: supply shelf and clock
  const mirror = !!e.flipped && FLIPPABLE.has(e.type);   // flipped from the inspector
  const racks = e.type === 'telecom' ? telecomRackCount(e) : 0;
  const key = `${e.type}|${e.w}|${night ? 1 : 0}|${lit ? 1 : 0}|${leased ? 1 : 0}|${variant}${gate ? '|gate' : ''}${flip ? '|flip' : ''}${mirror ? '|mir' : ''}${racks ? '|r' + racks : ''}${turn ? '|turn' : ''}${look2 ? '|l2' : ''}${look3 ? '|l3' : ''}${mailLv ? '|m' + mailLv : ''}${e.bifacial ? '|bi' : ''}`;
  const L = mipLevel(need);
  let ent = cache.get(key);
  if (ent) {
    cache.delete(key); cache.set(key, ent);                            // most recently used goes to the back
    ent.used = spriteTick; ent.want = L;
    if (ent.lv[L]) return ent.lv[L];
    if (ent.lv.slice(0, L).some(Boolean)) { const out = deriveLevel(ent, L); trimCache(); return out; }
    if (!build) { for (let l = L + 1; l <= 4; l++) if (ent.lv[l]) return ent.lv[l]; return null; }
  } else if (!build) return null;
  spriteStats.built++;
  const W = e.w * U;
  const HH = flight ? H * 1.5 : ((e.top ?? e.floor) - e.floor + 1) * H;
  const c = makeCanvas(Math.ceil(W * SCALE), Math.ceil(HH * SCALE));
  const ctx = c.getContext('2d');
  ctx.save();
  if (flip !== mirror) { ctx.translate(W * SCALE, 0); ctx.scale(-1, 1); }
  const paint = ROOM_ART[e.type];
  const p = painter(ctx, SCALE);
  p.mirror = mirror;
  if (paint) paint(p, W, { bifacial: !!e.bifacial, night, lit, leased, gate, turn, look2, look3, mailLv, racks, HH, look: variant, rnd: new Rng(variant * 7919 + e.type.length * 31 + 1) });
  else shell(p, W, '#cccccc');
  ctx.restore();
  if (ROOMS[e.type]?.group === 'restaurant') diningSets(p, W);   // tables and chairs are always there
  if (ROOM_SIGNS[e.type]) drawRoomSign(ctx, W, ROOM_SIGNS[e.type], lit);   // named venues get a sign on the wall
  if (!OPEN_AIR.has(e.type)) finish(ctx, W, HH, { night, lit, seed: variant + e.type.length });
  if (!ent) { ent = { lv: [], used: spriteTick, want: L }; cache.set(key, ent); }
  ent.lv[0] = c; cachePx += pxOf(c);
  const out = L ? deriveLevel(ent, L) : c;
  trimCache();
  return out;
}

// Wall signs for named venues: text, board colour, letter colour, box (x from the left or right edge, y, w, h).
const ROOM_SIGNS = {
  cafe: { text: 'Java', board: '#3a2418', ink: '#f3e2c4', edge: '#c9a77a', box: (W) => [W - 28, 10.2, 21, 5.6], font: 'italic 800' },
  pizzeria: { text: 'Pizza', board: '#b8322a', ink: '#ffe27a', edge: '#f2f2f2', box: (W) => [W / 2 - 12, 8.4, 24, 5.6], font: '800' },
  security: { text: 'SECURITY', board: '#1d3557', ink: '#f2f2f2', edge: '#d4a933', box: (W) => [W / 2 - 15, 4.4, 30, 5.6], font: '800', face: 'Inter, system-ui, sans-serif' },
  taqueria: { text: 'La Fiesta', board: '#2bb3a3', ink: '#ffffff', edge: '#e85d75', box: (W) => [W / 2 - 17, 6.6, 34, 5.8], font: '800', fiesta: true },
};

function drawRoomSign(c, W, sign, lit) {
  const S = SCALE, [x, y, w, h] = sign.box(W);
  c.save();
  c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect((x + 0.5) * S, (y + 0.6) * S, w * S, h * S);       // shadow on the wall
  c.fillStyle = sign.edge; c.fillRect(x * S, y * S, w * S, h * S);
  c.fillStyle = sign.board; c.fillRect((x + 0.5) * S, (y + 0.5) * S, (w - 1) * S, (h - 1) * S);
  if (sign.fiesta) {                                                                                 // little coloured dots round the edge
    const dots = ['#f5a623', '#e85d75', '#7a6fd0', '#ffffff'];
    for (let k = 0; k < 12; k++) { c.fillStyle = dots[k % 4]; c.fillRect((x + 1.3 + k * (w - 2.6) / 11) * S - S * 0.3, (y + 0.9) * S, S * 0.6, S * 0.6); c.fillRect((x + 1.3 + k * (w - 2.6) / 11) * S - S * 0.3, (y + h - 1.5) * S, S * 0.6, S * 0.6); }
  }
  c.font = `${sign.font} ${(h - 1.8) * S}px ${sign.face || "Georgia, 'Times New Roman', serif"}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (lit) { c.shadowColor = sign.ink; c.shadowBlur = 2 * S; }
  c.fillStyle = sign.ink;
  c.fillText(sign.text, (x + w / 2) * S, (y + h / 2 + 0.2) * S, (w - 2) * S);
  c.restore();
}

const OPEN_AIR = new Set(['garden', 'spire', 'solar', 'hotelsign', 'stairs', 'escalator']);

// Realism pass: ambient occlusion, light pools from ceiling fixtures, daylight wash, then a gentle
// colour grade (less saturated, slightly warm) with fine grain so surfaces read as materials, not flat fills.
function finish(c, W, HH, { night, lit, seed }) {
  const S = SCALE, PW = Math.ceil(W * S), PH = Math.ceil(HH * S), FL = HH - 3.5;
  const grad = (x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0, y0, x1, y1); for (const [o, col] of stops) g.addColorStop(o, col); return g; };
  c.save();
  // Ceiling shadow, floor contact shadow and wall-corner occlusion.
  c.fillStyle = grad(0, 2 * S, 0, 8 * S, [[0, 'rgba(0,0,0,0.32)'], [1, 'rgba(0,0,0,0)']]); c.fillRect(0, 2 * S, PW, 6 * S);
  c.fillStyle = grad(0, (FL - 5.5) * S, 0, FL * S, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.22)']]); c.fillRect(0, (FL - 5.5) * S, PW, 5.5 * S);
  c.fillStyle = grad(0, 0, 4 * S, 0, [[0, 'rgba(0,0,0,0.28)'], [1, 'rgba(0,0,0,0)']]); c.fillRect(0, 2 * S, 4 * S, (FL - 2) * S);
  c.fillStyle = grad(PW, 0, PW - 4 * S, 0, [[0, 'rgba(0,0,0,0.28)'], [1, 'rgba(0,0,0,0)']]); c.fillRect(PW - 4 * S, 2 * S, 4 * S, (FL - 2) * S);
  // Light: warm pools under ceiling fixtures when lit; a cool daylight wash by day.
  c.globalCompositeOperation = 'screen';
  if (lit) {
    for (let x = 8; x < W - 2; x += 16) {
      const g = c.createRadialGradient(x * S, 3 * S, 0, x * S, 6 * S, 16 * S);
      g.addColorStop(0, night ? 'rgba(255,214,150,0.34)' : 'rgba(255,236,200,0.2)'); g.addColorStop(1, 'rgba(255,214,150,0)');
      c.fillStyle = g; c.fillRect(Math.max(0, (x - 17) * S), 2 * S, 34 * S, (FL - 2) * S);
    }
  }
  if (!night) { c.fillStyle = grad(0, 3 * S, 0, (FL - 4) * S, [[0, 'rgba(190,215,240,0.12)'], [1, 'rgba(190,215,240,0)']]); c.fillRect(0, 3 * S, PW, (FL - 7) * S); }
  c.restore();
  // Colour grade + grain.
  const img = c.getImageData(0, 0, PW, PH);
  const d = img.data;
  let n = (seed * 2654435761) >>> 0;
  // d is a Uint8ClampedArray, so stores clamp to 0–255 and round by themselves (no Math.min/max needed).
  for (let i = 0, len = d.length; i < len; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const l22 = (0.3 * r + 0.59 * g + 0.11 * b) * 0.22;
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    const grain = ((n >>> 24) / 255 - 0.5) * 9 + l22;
    d[i] = r * 0.78 + grain + 3;
    d[i + 1] = g * 0.78 + grain + 1;
    d[i + 2] = b * 0.78 + grain - 2;
  }
  c.putImageData(img, 0, 0);
}

// Palette swatch: a tiny preview of a room type for the build menu.
export function previewSprite(type, w, floors = 1) {
  return roomSprite({ id: 1, type, w, leased: true, floor: 0, top: floors - 1 }, false, true);
}

function makeCanvas(w, h) {
  return typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
}

// People at realistic proportions: ~15 world px tall (about 1.75 m against a 2.8 m storey),
// built from quarter-pixel parts with simple shading, clothing by role and a two-frame walk.
const SKIN = ['#e8bf9c', '#d6a682', '#b98260', '#8a5a3e', '#5f3d28', '#f0cfb2'];
const HAIR = ['#2a2018', '#4a3424', '#8a6a42', '#1c1c1c', '#9a9a9a', '#6a3a22', '#c9a66b'];
const CASUAL = ['#5b6f8a', '#8a5a4a', '#6f7d5a', '#a08a6a', '#4a5a6a', '#7a6a8a', '#b0a090', '#3f5f5a', '#9a6a5a', '#d0ccc4'];
const SUITS = ['#2b3346', '#3a3d44', '#4a4f5a', '#2f3a33', '#3d3530'];
const DRESSES = ['#7a1f3a', '#1f3a5f', '#2b2f36', '#5a2a6a', '#2f5a4a', '#8a3a2a'];
const BLOUSES = ['#f2efe8', '#e8eef6', '#f4e4e8', '#e6f0e8', '#fbf3dc'];
// One office worker in four is a woman, in one of two styles: a sheath dress (with long hair), or a blouse
// with tailored trousers and tall, swept-up hair.
export function workerStyle(kind, id) {
  if (kind !== 'worker' || id % 4 !== 1) return null;
  return (id >> 2) % 2 === 0 ? 'dress' : 'blouse';
}
function personColors(kind, id) {
  const skin = SKIN[id % SKIN.length], hair = HAIR[(id >> 2) % HAIR.length];
  let top, bottom, accent = null;
  switch (kind) {
    case 'worker': {
      const ws = workerStyle(kind, id);
      if (ws === 'dress') { top = DRESSES[(id >> 3) % DRESSES.length]; bottom = top; }
      else if (ws === 'blouse') { top = BLOUSES[(id >> 3) % BLOUSES.length]; bottom = SUITS[(id >> 5) % SUITS.length]; accent = 'blouse'; }
      else { top = SUITS[id % SUITS.length]; bottom = top; accent = 'shirt'; }
      break;
    }
    case 'vip': top = '#1a1a1e'; bottom = '#1a1a1e'; accent = 'shirt'; break;
    case 'security': top = '#20252e'; bottom = '#20252e'; break;
    case 'mechanic': top = '#3a4a62'; bottom = '#3a4a62'; break;
    case 'housekeeper': top = '#cfd8d6'; bottom = '#4a5058'; break;
    case 'barista': top = '#2f3a33'; bottom = '#2a2a2e'; accent = 'apron'; break;
    case 'waiter': top = '#f2f2f2'; bottom = '#1c1c20'; accent = 'vest'; break;
    default: top = CASUAL[(id * 7) % CASUAL.length]; bottom = ['#3a4256', '#4a4036', '#2e2e32', '#5a5a62'][(id >> 3) % 4];
  }
  return { skin, hair, top, bottom, accent };
}

// A shuttle bus seen side-on, front to the right, with its line number on the destination sign.
// A metro train of stainless-steel cars, 14 units tall, wheels on the rails at ty + 14. It runs left to right, so
// the right-hand end is the driving cab. `doors` (0–1) slides the doors open.
export function drawMetroTrain(ctx, tx, ty, tl, doors, night) {
  const cars = Math.ceil(tl / 60), cl = tl / cars;
  const lg = (x0, y0, x1, y1, stops) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([k, c]) => g.addColorStop(k, c)); return g; };
  const rr = (x, y, w, h, r, fill) => { ctx.fillStyle = fill; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); ctx.fill(); };
  const F = (x, y, w, h, fill) => { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); };
  const dot = (x, y, r, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  const glass = night ? lg(0, ty + 3, 0, ty + 7.4, [[0, '#ffe7a8'], [1, '#e8c47a']]) : lg(0, ty + 3, 0, ty + 7.4, [[0, '#2a3a4e'], [0.5, '#1b2633'], [1, '#121a24']]);
  for (let c = 0; c < cars; c++) {
    const cx = tx + c * cl + 0.7, cw = cl - 1.4, lead = c === cars - 1, tail = c === 0, n = cx + cw;
    // Gangway bellows to the next car.
    if (!lead) { F(n - 0.2, ty + 2.6, 1.8, 9, '#1c1f24'); for (let i = 0; i < 4; i++) F(n + 0.05 + i * 0.4, ty + 2.6, 0.15, 9, '#33373e'); }
    // Bogies and wheels.
    for (const bx of [cx + cw * 0.16, cx + cw * 0.84]) {
      F(bx - 4.4, ty + 12.4, 8.8, 0.9, '#2a2d33');
      for (const wx of [bx - 2.6, bx + 2.6]) { dot(wx, ty + 13.05, 0.95, '#16181c'); dot(wx, ty + 13.05, 0.4, '#6b717a'); }
      F(bx - 0.6, ty + 12.2, 1.2, 1.4, '#4a4f57');
    }
    // Body: brushed stainless steel with fine fluting, a rounded roof and a dark skirt; the lead car has a sloped cab.
    ctx.save();
    ctx.beginPath();
    if (lead) { ctx.moveTo(cx, ty + 1.2); ctx.lineTo(n - 4.2, ty + 1.2); ctx.quadraticCurveTo(n - 1.4, ty + 1.4, n - 0.6, ty + 5); ctx.lineTo(n, ty + 9.5); ctx.lineTo(n, ty + 12.4); ctx.lineTo(cx, ty + 12.4); ctx.closePath(); }
    else if (ctx.roundRect) ctx.roundRect(cx, ty + 1.2, cw, 11.2, [1.6, 1.6, 0.4, 0.4]);
    else ctx.rect(cx, ty + 1.2, cw, 11.2);
    ctx.fillStyle = lg(0, ty + 1.2, 0, ty + 12.4, [[0, '#f4f6f8'], [0.25, '#d6dbe1'], [0.6, '#b9c0c8'], [1, '#8f969f']]);
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.13)'; for (let fx = cx + 0.4; fx < n; fx += 0.7) ctx.fillRect(fx, ty + 8.6, 0.18, 3.0);
    F(cx, ty + 11.6, cw, 0.8, '#3a3f47');                                                           // skirt
    F(cx, ty + 1.2, cw, 0.5, 'rgba(255,255,255,0.55)');                                            // roof highlight
    // Window band of tinted glass with pillars, passengers silhouetted inside.
    F(cx + 1, ty + 3, cw - 2, 4.4, glass);
    for (let wx = cx + 1, i = 0; wx < n - 2; wx += 5.2, i++) {
      F(wx, ty + 3, 0.5, 4.4, '#c9ced6');
      if ((c * 31 + i * 17) % 7 < 4) { const sil = night ? 'rgba(70,45,30,0.55)' : 'rgba(0,0,0,0.45)'; dot(wx + 2.6, ty + 5.1, 0.85, sil); F(wx + 1.6, ty + 5.9, 2, 1.5, sil); }
      F(wx + 1, ty + 3.2, 1.2, 4, 'rgba(255,255,255,0.08)');                                          // reflection
    }
    // Livery: a red band with a navy pinstripe, the line roundel and the car number.
    F(cx, ty + 8.1, cw, 1.1, '#d62f3a'); F(cx, ty + 9.35, cw, 0.3, '#14325f');
    dot(cx + cw * 0.5, ty + 10.6, 0.85, '#ffffff'); dot(cx + cw * 0.5, ty + 10.6, 0.62, '#d62f3a');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff'; ctx.font = '900 0.8px Inter, system-ui, sans-serif'; ctx.fillText('1', cx + cw * 0.5, ty + 10.65);
    ctx.fillStyle = '#4a5058'; ctx.font = '700 0.7px Inter, system-ui, sans-serif'; ctx.fillText(String(4100 + c * 7), cx + cw * 0.5 + 3, ty + 10.65);
    if (lead) {                                                                                     // cab: windscreen, destination display, headlight
      ctx.fillStyle = night ? '#2a3442' : lg(n - 4, 0, n, 0, [[0, '#1b2633'], [1, '#3a5068']]);
      ctx.beginPath(); ctx.moveTo(n - 4.6, ty + 2.6); ctx.lineTo(n - 2.0, ty + 2.6); ctx.quadraticCurveTo(n - 0.9, ty + 3.2, n - 0.5, ty + 6.8); ctx.lineTo(n - 4.6, ty + 6.8); ctx.closePath(); ctx.fill();
      F(n - 8.6, ty + 1.75, 3.6, 0.75, '#0a0c10'); ctx.fillStyle = '#ffb02e'; ctx.font = '700 0.5px ui-monospace, Menlo, monospace'; ctx.fillText('1 DOWNTOWN', n - 6.8, ty + 2.15);
      F(n - 1.2, ty + 9.9, 1.2, 0.7, '#fff6cf');
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    if (tail) { F(cx, ty + 9.9, 0.9, 0.7, '#ff3b3b'); F(cx, ty + 3, 0.8, 4.4, '#2b3440'); }
    ctx.restore();
    if (lead) { const g = ctx.createRadialGradient(n, ty + 10.2, 0, n, ty + 10.2, 3); g.addColorStop(0, 'rgba(255,246,207,0.5)'); g.addColorStop(1, 'rgba(255,246,207,0)'); ctx.fillStyle = g; ctx.fillRect(n - 3, ty + 7.2, 6, 6); }
    // Two sets of doors: framed, with windows in each leaf; they part to show the lit interior.
    for (const dx of [cx + cw * 0.28, cx + cw * 0.72]) {
      F(dx - 2.9, ty + 2.2, 5.8, 9.6, '#7d848d');
      const gap = 2.4 * doors;
      F(dx - gap, ty + 2.4, gap * 2, 9.2, night ? '#e9cf8f' : '#cfc7b3');
      if (gap > 0.6) { F(dx - gap, ty + 9.6, gap * 2, 2, '#8a8f97'); F(dx - 0.15, ty + 2.6, 0.3, 7, '#b0b6be'); }
      for (const [lx, edge] of [[dx - 2.7 - gap, 2.5], [dx + gap, 0]]) {
        F(lx, ty + 2.4, 2.7, 9.2, lg(lx, 0, lx + 2.7, 0, [[0, '#cfd4da'], [1, '#aab1ba']]));
        rr(lx + 0.45, ty + 3.2, 1.8, 3.8, 0.4, glass);
        F(lx + edge, ty + 2.4, 0.2, 9.2, '#2b2f36');
        F(lx + 0.4, ty + 8.1, 1.9, 1.1, '#d62f3a');
      }
      F(dx - 2.9, ty + 2.0, 5.8, 0.35, doors > 0 ? '#ffb02e' : '#59e37d');                            // door-status lamp strip
    }
    // Roof equipment: air-conditioning pods.
    for (const ax of [cx + cw * 0.18, cx + cw * 0.6]) {
      if (lead && ax > n - 14) continue;
      rr(ax, ty + 0.2, 9, 1.2, 0.4, lg(0, ty + 0.2, 0, ty + 1.4, [[0, '#9aa1ab'], [1, '#5d646d']]));
      for (let gx = ax + 1; gx < ax + 8.5; gx += 1) F(gx, ty + 0.5, 0.3, 0.6, '#454b53');
    }
  }
}

export function drawShuttleBus(ctx, bx, y, bw, line, color, lit) {
  // A modern low-floor shuttle seen side-on, front to the right: rounded body, raked windscreen, tinted
  // windows with pillars, a livery stripe, glazed doors, wheel arches, hubcaps and lights.
  const top = y + 9.2, bot = y + 21.9, fx = bx + bw;
  const rr = (x, yy, w, h, r, fill) => { ctx.fillStyle = fill; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, yy, w, h, r); else ctx.rect(x, yy, w, h); ctx.fill(); };
  const lg = (x0, y0, x1, y1, stops) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([k, c]) => g.addColorStop(k, c)); return g; };
  const oval = (cx, cy, rx, ry, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); };
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(bx + bw / 2, bot + 0.4, bw / 2, 0.6, 0, 0, Math.PI * 2); ctx.fill();
  // Body with a raked front.
  ctx.fillStyle = lg(0, top, 0, bot, [[0, shade(color, 0.3)], [0.35, color], [1, shade(color, -0.3)]]);
  ctx.beginPath();
  ctx.moveTo(bx + 1.2, top); ctx.lineTo(fx - 4.5, top);
  ctx.quadraticCurveTo(fx - 1.2, top + 0.2, fx - 0.4, top + 4.5);
  ctx.lineTo(fx, bot - 2); ctx.quadraticCurveTo(fx, bot, fx - 1.5, bot);
  ctx.lineTo(bx + 1, bot); ctx.quadraticCurveTo(bx, bot, bx, bot - 1.5);
  ctx.lineTo(bx, top + 1.2); ctx.quadraticCurveTo(bx, top, bx + 1.2, top); ctx.closePath(); ctx.fill();
  rr(bx + 3, top - 0.9, bw * 0.3, 1, 0.4, shade(color, -0.1));                                    // roof AC pod
  // Livery stripe and skirt.
  ctx.fillStyle = '#f4f4f2'; ctx.fillRect(bx + 0.2, y + 18.3, bw - 0.4, 1.1);
  ctx.fillStyle = shade(color, -0.45); ctx.fillRect(bx + 0.4, bot - 1.2, bw - 0.8, 1.2);
  // Tinted side windows with rounded corners.
  const glass = lit ? lg(0, top + 1.8, 0, top + 7.4, [[0, '#e8f6ff'], [1, '#a8d4ec']]) : lg(0, top + 1.8, 0, top + 7.4, [[0, '#556d7c'], [1, '#2e4250']]);
  for (let x = bx + 2.2; x + 7 < fx - 11; x += 8.4) {
    rr(x, top + 1.8, 7.4, 5.6, 0.8, glass);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.moveTo(x + 1, top + 1.8); ctx.lineTo(x + 3, top + 1.8); ctx.lineTo(x + 0.8, top + 7.4); ctx.lineTo(x, top + 7.4); ctx.closePath(); ctx.fill();
  }
  // Glazed double doors near the front.
  const dx = fx - 10.4;
  rr(dx, top + 1.4, 6.6, bot - top - 2.6, 0.5, shade(color, -0.3));
  for (const px of [dx + 0.5, dx + 3.4]) rr(px, top + 1.9, 2.7, bot - top - 3.6, 0.4, glass);
  // Windscreen and destination sign.
  ctx.fillStyle = glass; ctx.beginPath(); ctx.moveTo(fx - 3.4, top + 1.6); ctx.quadraticCurveTo(fx - 1.3, top + 1.9, fx - 0.8, top + 5.5); ctx.lineTo(fx - 0.6, top + 8.5); ctx.lineTo(fx - 3.4, top + 8.5); ctx.closePath(); ctx.fill();
  rr(bx + 3, top + 0.3, 12, 1.4, 0.3, '#14181e');
  ctx.fillStyle = '#ffb02e'; ctx.font = '700 1.15px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`LINE ${line} · TOWER`, bx + 9, top + 1.05); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  // Lights and mirror.
  oval(fx - 0.6, bot - 3.2, 0.5, 0.75, lit ? '#fff3c4' : '#d9d2b8'); if (lit) { ctx.fillStyle = 'rgba(255,240,190,0.25)'; ctx.beginPath(); ctx.ellipse(fx + 1.5, bot - 3.2, 2.5, 1.2, 0, 0, Math.PI * 2); ctx.fill(); }
  oval(bx + 0.4, bot - 3.2, 0.4, 0.7, '#e0453a');
  ctx.strokeStyle = '#222'; ctx.lineWidth = 0.25; ctx.beginPath(); ctx.moveTo(fx - 1, top + 2); ctx.lineTo(fx + 0.8, top + 1.4); ctx.stroke(); rr(fx + 0.5, top + 1.2, 0.6, 1.8, 0.2, '#222');
  // Wheel arches, tyres and hubcaps.
  for (const wx of [bx + 8.5, fx - 15]) {
    ctx.fillStyle = shade(color, -0.55); ctx.beginPath(); ctx.ellipse(wx, bot, 2.9, 2.9, 0, Math.PI, 0); ctx.fill();
    oval(wx, bot - 0.1, 2.3, 2.3, '#16181c'); oval(wx, bot - 0.1, 1.3, 1.3, '#a7adb5'); oval(wx, bot - 0.1, 0.5, 0.5, '#5d636d');
    for (let s = 0; s < 5; s++) { const a = s * 1.256; oval(wx + Math.cos(a) * 0.9, bot - 0.1 + Math.sin(a) * 0.9, 0.16, 0.16, '#5d636d'); }
  }
}

// Someone seated on a chair facing sideways. `sip` raises a hand to the mouth (cafés, restaurants);
// 'type0'/'type1' puts the forearms on the desk with the hands tapping (offices).
// People are cached: each one is ~40 small path fills, so every distinct look and pose (kind, id, frame…) is
// painted once into a small canvas at the current screen density, then blitted every frame. Densities step in
// powers of √2 at or above what the screen needs, so a cached figure is never shrunk by more than 1.41× and
// looks the same as drawing it live. The cache is capped by total pixels.
const FIGS = new Map();
let figPixels = 0;
const PERSON_BOX = [-3, -19.5, 3, 0.6], SEATED_BOX = [-5.6, -15, 5.6, 0.6];
function cachedFigure(ctx, x, y, key, box, paint) {
  const m = ctx.getTransform(), sc = Math.hypot(m.a, m.b) || 1;
  const lv = Math.max(1, Math.pow(2, Math.ceil(Math.log2(sc) * 2 - 1e-6) / 2));
  const k = key + '|' + lv, [x0, y0, x1, y1] = box;
  let c = FIGS.get(k);
  if (!c) {
    c = makeCanvas(Math.ceil((x1 - x0) * lv), Math.ceil((y1 - y0) * lv));
    const g = c.getContext('2d');
    g.setTransform(lv, 0, 0, lv, -x0 * lv, -y0 * lv);
    paint(g);
    figPixels += c.width * c.height;
    while (figPixels > FIG_PX && FIGS.size) { const [fk, fc] = FIGS.entries().next().value; figPixels -= fc.width * fc.height; release(fc); FIGS.delete(fk); }
    FIGS.set(k, c);
  }
  const smooth = ctx.imageSmoothingEnabled;
  if (!smooth) ctx.imageSmoothingEnabled = true;
  ctx.drawImage(c, x + x0, y + y0, x1 - x0, y1 - y0);
  if (!smooth) ctx.imageSmoothingEnabled = false;
}

export function drawSeated(ctx, x, y, kind, id, sip = false, facing = 1) {
  cachedFigure(ctx, x, y, `s|${kind}|${id}|${sip}|${facing > 0 ? 1 : -1}`, SEATED_BOX, (g) => paintSeated(g, 0, 0, kind, id, sip, facing));
}
export function drawPerson(ctx, x, y, kind, id, stress, frame) {
  cachedFigure(ctx, x, y, `p|${kind}|${id}|${stress > 60 ? 1 : 0}|${frame ? 1 : 0}`, PERSON_BOX, (g) => paintPerson(g, 0, 0, kind, id, stress, frame));
}

function paintSeated(ctx, x, y, kind, id, sip = false, facing = 1) {
  const { skin, hair, top, bottom } = personColors(kind, id);
  const sh = shapes(ctx), F = (a) => (facing > 0 ? x + a : x - a);   // mirror horizontally for facing
  // Chair: seat, back and a leg.
  sh.rnd('#3a2a20', Math.min(F(-1.6), F(2)), y - 5.2, 3.6, 0.6, 0.25);
  sh.rnd('#3a2a20', Math.min(F(-1.6), F(-1)), y - 9.6, 0.6, 4.4, 0.25);
  sh.rnd('#2a1e16', Math.min(F(-1.2), F(-0.8)), y - 4.6, 0.4, 4.6, 0.1);
  // Thigh, shin and shoe.
  const dress = workerStyle(kind, id) === 'dress';
  sh.limb(bottom, F(-0.3), y - 5.6, F(2.4), y - 5.5, 1.35, 1.15);
  if (dress) sh.limb(shade(skin, -0.1), F(2.55), y - 5.1, F(2.75), y - 0.7, 0.62, 0.5);   // bare shin below the hem
  else sh.limb(shade(bottom, -0.2), F(2.6), y - 5.3, F(2.75), y - 0.7, 1.05, 0.85);
  sh.oval('#141414', F(3.05), y - 0.3, 0.95, 0.35);
  // Torso, leaning in slightly.
  sh.poly(top, [[F(-0.9), y - 5.4], [F(-1.05), y - 9.6], [F(-0.6), y - 10.5], [F(1.3), y - 10.5], [F(1.75), y - 9.6], [F(1.9), y - 5.4]]);
  sh.poly(shade(top, -0.25), [[F(1.2), y - 10.5], [F(1.3), y - 10.5], [F(1.75), y - 9.6], [F(1.9), y - 5.4], [F(1.4), y - 5.4]]);
  // Arm: typing at a desk, lifting a cup, or resting on the table.
  const arm = shade(top, -0.3);
  if (sip === 'type0' || sip === 'type1') {
    const up = sip === 'type1' ? 0.4 : 0;
    sh.limb(arm, F(1.1), y - 9.8, F(2.4), y - 7.9, 0.7, 0.6); sh.limb(arm, F(2.4), y - 7.9, F(4.3), y - 8.2 - up, 0.6, 0.5);
    sh.oval(skin, F(4.6), y - 8.3 - up, 0.38, 0.3);
  } else if (sip) {
    sh.limb(arm, F(1.2), y - 9.8, F(2.4), y - 7.9, 0.7, 0.6); sh.limb(arm, F(2.4), y - 7.9, F(2.5), y - 11.6, 0.6, 0.5);
    sh.oval(skin, F(2.55), y - 11.9, 0.38, 0.38); sh.rnd('#f5f5f5', Math.min(F(2.6), F(3.5)), y - 12.8, 0.9, 1, 0.2);
  } else {
    sh.limb(arm, F(1.2), y - 9.8, F(2.1), y - 7.2, 0.7, 0.6); sh.limb(arm, F(2.1), y - 7.2, F(3.3), y - 6.9, 0.6, 0.5);
    sh.oval(skin, F(3.6), y - 6.9, 0.38, 0.32);
  }
  sh.rnd(shade(skin, -0.14), Math.min(F(0), F(0.8)), y - 11.5, 0.8, 1.1, 0.25);
  drawHead(ctx, sh, F(0.45), y - 12.7, skin, hair, id, kind, facing > 0 ? 1 : -1);
}

// People are drawn with simple rounded shapes (no gradients, so hundreds per frame stay cheap): an oval head with
// ears and a hairstyle, sloped shoulders, tapered limbs and rounded shoes. 1 unit ≈ 1 world px; feet at y.
function shapes(ctx) {
  const poly = (col, pts) => { ctx.fillStyle = col; ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.closePath(); ctx.fill(); };
  const oval = (col, cx, cy, rx, ry, rot = 0) => { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2); ctx.fill(); };
  const half = (col, cx, cy, rx, ry, a0, a1) => { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, a0, a1); ctx.closePath(); ctx.fill(); };
  const rnd = (col, x, y, w, h, r) => { ctx.fillStyle = col; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); ctx.fill(); };
  const limb = (col, x0, y0, x1, y1, w0, w1) => {   // a tapered limb from (x0,y0) to (x1,y1)
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    poly(col, [[x0 + nx * w0 / 2, y0 + ny * w0 / 2], [x1 + nx * w1 / 2, y1 + ny * w1 / 2], [x1 - nx * w1 / 2, y1 - ny * w1 / 2], [x0 - nx * w0 / 2, y0 - ny * w0 / 2]]);
    oval(col, x1, y1, w1 / 2, w1 / 2);
  };
  return { poly, oval, half, rnd, limb };
}

function drawHead(ctx, sh, cx, cy, skin, hair, id, kind, facing = 0) {
  const ws = workerStyle(kind, id);
  const style = ws === 'dress' ? 'long' : ws === 'blouse' ? 'high' : kind === 'worker' && id % 11 === 0 ? 'bald' : ['short', 'long', 'short', 'bun', 'curly', 'short'][(id >> 4) % 6];
  if (style === 'long') sh.rnd(hair, cx - 1.25, cy - 0.8, 2.5, 1.8, 0.6);                    // hair behind the head
  if (facing) sh.oval(shade(skin, -0.1), cx - facing * 0.3, cy + 0.1, 0.3, 0.42);           // ear (side view)
  else { sh.oval(shade(skin, -0.1), cx - 1.05, cy + 0.1, 0.3, 0.42); sh.oval(shade(skin, -0.1), cx + 1.05, cy + 0.1, 0.3, 0.42); }
  sh.oval(skin, cx + facing * 0.15, cy, 1.05, 1.3);                                          // face
  sh.half(shade(skin, -0.12), cx + facing * 0.15, cy, 1.05, 1.3, -0.9, 0.9);                 // shading on one side
  if (style !== 'bald') {
    sh.half(hair, cx + facing * 0.05, cy - 0.15, 1.15, 1.3, Math.PI, Math.PI * 2);           // crown
    if (style === 'curly') for (let k = -2; k <= 2; k++) sh.oval(hair, cx + k * 0.5, cy - 1.05 + Math.abs(k) * 0.18, 0.42, 0.38);
    if (style === 'bun') sh.oval(hair, cx + facing * -0.4, cy - 1.55, 0.55, 0.5);
    if (style === 'high') {   // tall, swept-up hair: a rounded pompadour rising well above the crown
      sh.oval(hair, cx + facing * -0.1, cy - 1.45, 1.2, 1.05);
      sh.oval(hair, cx + facing * -0.25, cy - 2.25, 0.95, 0.75);
      sh.oval(shade(hair, 0.18), cx - 0.3 + facing * -0.2, cy - 2.45, 0.45, 0.22, -0.3);
    }
    if (style === 'long') { sh.rnd(hair, cx - 1.2, cy - 0.5, 0.45, 2.2, 0.2); sh.rnd(hair, cx + 0.75, cy - 0.5, 0.45, 2.2, 0.2); }
    else sh.poly(hair, [[cx - 1.15, cy - 0.2], [cx - 1.1, cy + 0.35], [cx - 0.85, cy - 0.45]]);
    sh.oval('rgba(255,255,255,0.12)', cx - 0.35, cy - 1, 0.45, 0.18, -0.3);                 // sheen
  }
  // Eyes, brows and a hint of a smile.
  const ex = facing ? [cx + facing * 0.55] : [cx - 0.42, cx + 0.42];
  for (const e of ex) { sh.oval('#2a1f1a', e, cy + 0.05, 0.14, 0.17); sh.oval(shade(hair, 0.1), e, cy - 0.38, 0.24, 0.07); }
  sh.oval(shade(skin, -0.3), cx + facing * 0.4, cy + 0.72, facing ? 0.2 : 0.3, 0.07);
}

function paintPerson(ctx, x, y, kind, id, stress, frame) {
  const { skin, hair, top, bottom, accent } = personColors(kind, id);
  const sh = shapes(ctx);
  const ws = workerStyle(kind, id);
  const skirt = ws === 'dress' || ((kind === 'resident' || kind === 'guest' || kind === 'visitor') && id % 5 === 0);
  const sp = frame ? 0.45 : 0, sw = frame ? 0.55 : 0;
  const topD = shade(top, -0.28);
  // Shoes and legs (tapered, a little apart when walking).
  sh.oval('#141414', x - 0.75 - sp, y - 0.3, 0.85, 0.35); sh.oval('#141414', x + 0.75 + sp, y - 0.3, 0.85, 0.35);
  if (skirt) {
    sh.limb(skin, x - 0.55, y - 4, x - 0.7 - sp, y - 0.6, 0.62, 0.5); sh.limb(shade(skin, -0.1), x + 0.55, y - 4, x + 0.7 + sp, y - 0.6, 0.62, 0.5);
    sh.poly(bottom, [[x - 1.25, y - 7.2], [x + 1.25, y - 7.2], [x + 1.7, y - 3.6], [x - 1.7, y - 3.6]]);
    sh.poly(shade(bottom, -0.22), [[x + 0.4, y - 7.2], [x + 1.25, y - 7.2], [x + 1.7, y - 3.6], [x + 0.7, y - 3.6]]);
  } else {
    sh.limb(bottom, x - 0.6, y - 7, x - 0.7 - sp, y - 0.55, 1.2, 0.85);
    sh.limb(shade(bottom, -0.2), x + 0.6, y - 7, x + 0.7 + sp, y - 0.55, 1.2, 0.85);
  }
  // Arms swinging behind the body on the far side.
  sh.limb(shade(top, -0.38), x + 1.45, y - 10.9, x + 1.75, y - 7.4 - sw, 0.72, 0.55); sh.oval(shade(skin, -0.15), x + 1.78, y - 7.1 - sw, 0.36, 0.38);
  // Torso: sloped shoulders, slight taper to the waist.
  sh.poly(top, [[x - 1.55, y - 10.6], [x - 1.1, y - 11.55], [x + 1.1, y - 11.55], [x + 1.55, y - 10.6], [x + 1.35, y - 7], [x - 1.35, y - 7]]);
  sh.poly(topD, [[x + 0.75, y - 11.55], [x + 1.1, y - 11.55], [x + 1.55, y - 10.6], [x + 1.35, y - 7], [x + 0.9, y - 7]]);
  sh.rnd(shade(skirt ? top : bottom, -0.15), x - 1.35, y - 7.5, 2.7, 0.5, 0.2);              // belt / waistband
  if (accent === 'blouse') {   // open collar and a row of buttons
    sh.poly(shade(top, -0.12), [[x - 0.6, y - 11.55], [x + 0.6, y - 11.55], [x, y - 10.5]]);
    sh.poly(shade(skin, -0.05), [[x - 0.35, y - 11.55], [x + 0.35, y - 11.55], [x, y - 10.85]]);
    for (let b = 0; b < 3; b++) sh.oval(shade(top, -0.3), x, y - 10.1 + b * 0.9, 0.12, 0.12);
  }
  if (ws === 'dress') sh.poly(shade(top, 0.18), [[x - 1.1, y - 11.55], [x + 1.1, y - 11.55], [x + 0.5, y - 10.9], [x - 0.5, y - 10.9]]);   // neckline highlight
  if (accent === 'shirt') {
    sh.poly('#e9ebee', [[x - 0.55, y - 11.55], [x + 0.55, y - 11.55], [x, y - 10.2]]);
    sh.poly(kind === 'vip' ? '#b08a2a' : '#7a2a2a', [[x - 0.2, y - 11.3], [x + 0.2, y - 11.3], [x + 0.32, y - 8.9], [x, y - 8.5], [x - 0.32, y - 8.9]]);
  }
  if (kind === 'housekeeper') sh.rnd('#ffffff', x - 1.05, y - 9.8, 2.1, 3, 0.4);
  if (accent === 'apron') { sh.rnd('#c9a77a', x - 1.15, y - 10.6, 2.3, 6.6, 0.4); sh.poly('#8a6a4a', [[x - 1.15, y - 10.6], [x - 0.9, y - 11.5], [x - 0.7, y - 11.5], [x - 0.85, y - 10.6]]); }
  if (accent === 'vest') { sh.poly('#1c1c20', [[x - 1.55, y - 10.6], [x - 1.1, y - 11.55], [x - 0.35, y - 11.55], [x - 0.15, y - 8], [x - 1.35, y - 7.4]]); sh.poly('#1c1c20', [[x + 1.55, y - 10.6], [x + 1.1, y - 11.55], [x + 0.35, y - 11.55], [x + 0.15, y - 8], [x + 1.35, y - 7.4]]); sh.oval('#7a1f1f', x - 0.25, y - 11.35, 0.3, 0.18); sh.oval('#7a1f1f', x + 0.25, y - 11.35, 0.3, 0.18); }
  if (kind === 'mechanic') { sh.rnd('#e0b14a', x - 1.45, y - 9.4, 2.9, 0.4, 0.1); sh.rnd('#e0b14a', x - 1.4, y - 8.2, 2.8, 0.3, 0.1); }
  if (kind === 'security') { sh.poly('#c9a227', [[x - 0.95, y - 10.7], [x - 0.45, y - 10.7], [x - 0.45, y - 10.1], [x - 0.7, y - 9.85], [x - 0.95, y - 10.1]]); sh.rnd('#111', x - 1.4, y - 7.6, 2.8, 0.45, 0.1); }
  // Near arm and hand.
  sh.limb(topD, x - 1.45, y - 10.9, x - 1.75, y - 7.4 + sw, 0.78, 0.6); sh.oval(skin, x - 1.78, y - 7.1 + sw, 0.38, 0.4);
  // Neck and head.
  sh.rnd(shade(skin, -0.14), x - 0.4, y - 12.4, 0.8, 1.1, 0.25);
  drawHead(ctx, sh, x, y - 13.7, skin, hair, id, kind);
  if (kind === 'security') { sh.half('#1b2330', x, y - 14.55, 1.25, 0.9, Math.PI, Math.PI * 2); sh.rnd('#1b2330', x - 1.5, y - 14.75, 3, 0.4, 0.2); sh.oval('#c9a227', x, y - 15, 0.25, 0.2); }
  if (kind === 'vip') sh.rnd('#111', x - 0.95, y - 13.95, 1.9, 0.45, 0.2);
  if (stress > 60) { sh.rnd('#e04848', x - 0.3, y - 17.9, 0.6, 1.4, 0.3); sh.oval('#e04848', x, y - 16.1, 0.32, 0.32); }
}

// Dirt texture for the underground (also painted at double density).
// Soil under the street: one small repeating tile per backdrop palette ([base, specks, stones]).
const dirt = new Map();
let dirtRetry = 0;
export function dirtPattern(ctx, soil = null) {
  const pal = soil || ['#4a3a2a', ['#5a4632', '#3e3022', '#6a5640', '#352a1e'], ['#6a6258', '#958c80', '#4d463e']];
  const key = pal[0];
  if (dirt.has(key)) return dirt.get(key);
  if (dirtRetry > 0) { dirtRetry--; return pal[0]; }
  try { const p = makeDirt(ctx, pal); dirt.set(key, p); return p; } catch { dirtRetry = 120; return pal[0]; }   // canvas memory full: plain soil for now
}
function makeDirt(ctx, [base, specks, stones]) {
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 64, 64);
  const r = new Rng(5);
  for (let i = 0; i < 160; i++) { g.fillStyle = r.pick(specks); g.fillRect(r.int(0, 63), r.int(0, 63), r.int(1, 4), r.int(1, 2)); }
  for (let i = 0; i < 10; i++) { const x = r.int(0, 58), y = r.int(0, 59); g.fillStyle = stones[0]; g.fillRect(x, y, 5, 3); g.fillStyle = stones[1]; g.fillRect(x + 1, y, 3, 1); g.fillStyle = stones[2]; g.fillRect(x, y + 2, 5, 1); }
  const pat = ctx.createPattern(c, 'repeat');
  if (pat.setTransform && typeof DOMMatrix !== 'undefined') pat.setTransform(new DOMMatrix().scale(0.5));
  return pat;
}

// A parked car seen from behind (rear bumper view): body, rear glass, tail lights, plate, tyres.
const CAR_COLORS = ['#b8bcc2', '#2b2f36', '#7a1f24', '#f2f2f0', '#1f3a5f', '#5a5f66', '#8a6a3a', '#2f4a3a', '#c9c3b5', '#2f6fe4', '#3d7fc4', '#d9dde2'];
const EV_COLORS = ['#f4f4f2', '#16171a', '#b3121f', '#2a5bd7', '#9aa1a9'];
// A sleek electric fastback seen from behind: low smooth roofline, glass roof, full-width light bar, no exhaust.
function drawEVRear(ctx, cx, yb, seed, night) {
  const body = EV_COLORS[(seed >> 3) % EV_COLORS.length], w = 17, h = 11, x = cx - w / 2;
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x - 0.5, yb - 0.6, w + 1, 0.8);
  ctx.fillStyle = '#0d0d0f'; ctx.fillRect(x + 0.8, yb - 2.4, 2.8, 2.4); ctx.fillRect(x + w - 3.6, yb - 2.4, 2.8, 2.4);
  const g = ctx.createLinearGradient(0, yb - h, 0, yb);
  g.addColorStop(0, shade(body, 0.28)); g.addColorStop(0.45, body); g.addColorStop(1, shade(body, -0.4));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, yb - 2.2); ctx.lineTo(x, yb - 5.6);
  ctx.quadraticCurveTo(x + 0.2, yb - 7.4, x + 2.6, yb - 8.4);
  ctx.quadraticCurveTo(x + w / 2, yb - h - 0.6, x + w - 2.6, yb - 8.4);
  ctx.quadraticCurveTo(x + w - 0.2, yb - 7.4, x + w, yb - 5.6);
  ctx.lineTo(x + w, yb - 2.2); ctx.closePath(); ctx.fill();
  // Tinted rear glass flowing into the glass roof.
  const glass = ctx.createLinearGradient(0, yb - h, 0, yb - 6.4);
  glass.addColorStop(0, '#1a2028'); glass.addColorStop(1, '#3b4856');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.moveTo(x + 3.2, yb - 8.2); ctx.quadraticCurveTo(x + w / 2, yb - h + 0.1, x + w - 3.2, yb - 8.2); ctx.lineTo(x + w - 2.2, yb - 6.5); ctx.lineTo(x + 2.2, yb - 6.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(x + 4.2, yb - 9.2, 3, 0.35);
  // Ducktail spoiler lip and the full-width light bar.
  ctx.fillStyle = shade(body, 0.35); ctx.fillRect(x + 2.2, yb - 6.5, w - 4.4, 0.3);
  ctx.fillStyle = night ? '#ff3b30' : '#b0202a'; ctx.fillRect(x + 0.6, yb - 5.7, w - 1.2, 0.7);
  ctx.fillStyle = night ? '#ff8a80' : '#d0404a'; ctx.fillRect(x + 0.6, yb - 5.7, 2.6, 1.2); ctx.fillRect(x + w - 3.2, yb - 5.7, 2.6, 1.2);
  if (night) { ctx.fillStyle = 'rgba(255,60,50,0.16)'; ctx.fillRect(x - 1, yb - 6.8, w + 2, 2.8); }
  // Minimal badge, plate recess, smooth diffuser.
  ctx.fillStyle = '#d0d4da'; ctx.fillRect(cx - 0.6, yb - 4.6, 1.2, 0.35);
  ctx.fillStyle = shade(body, -0.25); ctx.fillRect(cx - 2.6, yb - 4, 5.2, 2.1);
  ctx.fillStyle = '#f1f1ea'; ctx.fillRect(cx - 2.2, yb - 3.7, 4.4, 1.5); ctx.fillStyle = '#2b2f3a'; ctx.fillRect(cx - 1.6, yb - 3.1, 3.2, 0.4);
  ctx.fillStyle = '#1c1d21'; ctx.fillRect(x + 1.2, yb - 2.2, w - 2.4, 0.9);
}

export function drawCarRear(ctx, cx, floorY, seed, night) {
  if (seed % 7 === 3) return drawEVRear(ctx, cx, floorY, seed, night);   // now and then, a sleek electric fastback
  const kind = seed % 4;                       // 0 sedan, 1 SUV, 2 hatchback, 3 van
  const body = CAR_COLORS[(seed >> 2) % CAR_COLORS.length];
  const w = kind === 1 || kind === 3 ? 17.5 : 16.5;
  const h = kind === 3 ? 15.5 : kind === 1 ? 13.5 : kind === 2 ? 11.5 : 10.5;
  const x = cx - w / 2, yb = floorY;               // yb = ground line
  const f = (c, a, b, ww, hh) => { ctx.fillStyle = c; ctx.fillRect(x + a, yb + b, ww, hh); };
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x - 0.5, yb - 0.6, w + 1, 0.8);
  // tyres
  f('#111', 0.6, -2.4, 2.6, 2.4); f('#111', w - 3.2, -2.4, 2.6, 2.4);
  // lower body + bumper
  const g = ctx.createLinearGradient(0, yb - h, 0, yb);
  g.addColorStop(0, shade(body, 0.18)); g.addColorStop(0.55, body); g.addColorStop(1, shade(body, -0.35));
  const roofIn = kind === 3 ? 0.6 : kind === 1 ? 1.4 : 2.6;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x, yb - 2); ctx.lineTo(x, yb - h * 0.55); ctx.lineTo(x + roofIn, yb - h); ctx.lineTo(x + w - roofIn, yb - h); ctx.lineTo(x + w, yb - h * 0.55); ctx.lineTo(x + w, yb - 2); ctx.closePath(); ctx.fill();
  f(shade(body, -0.45), 0, -3.2, w, 1.6); f(shade(body, -0.25), 0, -3.2, w, 0.3);
  // rear glass
  const gy = -h + 1, gh = h * (kind === 3 ? 0.35 : 0.4);
  const glass = ctx.createLinearGradient(0, yb + gy, 0, yb + gy + gh);
  glass.addColorStop(0, '#2a3340'); glass.addColorStop(1, '#4a5a6c');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.moveTo(x + roofIn + 0.6, yb + gy); ctx.lineTo(x + w - roofIn - 0.6, yb + gy); ctx.lineTo(x + w - roofIn * 0.3 - 1, yb + gy + gh); ctx.lineTo(x + roofIn * 0.3 + 1, yb + gy + gh); ctx.closePath(); ctx.fill();
  f('rgba(255,255,255,0.18)', roofIn + 2, gy + 0.6, 2.5, 0.4);
  // tail lights, plate, badge
  const ty = gy + gh + 0.8;
  const tl = night ? '#ff3b30' : '#c0262d';
  f(tl, 0.4, ty, 3, 1.4); f(tl, w - 3.4, ty, 3, 1.4);
  f('#ffb0a8', 0.8, ty + 0.3, 0.8, 0.4); f('#ffb0a8', w - 2.9, ty + 0.3, 0.8, 0.4);
  if (night) { ctx.fillStyle = 'rgba(255,60,50,0.18)'; ctx.fillRect(x - 1, yb + ty - 1, 5, 3.4); ctx.fillRect(x + w - 4, yb + ty - 1, 5, 3.4); }
  f('#f1f1ea', w / 2 - 2.2, ty + 1.8, 4.4, 1.6); f('#2b2f3a', w / 2 - 1.6, ty + 2.4, 3.2, 0.4);
  f('#d0d4da', w / 2 - 0.5, ty + 0.4, 1, 0.5);
  f(shade(body, -0.3), 0.3, ty + 3.8 > -3.2 ? -3.6 : ty + 3.8, w - 0.6, 0.25);
}
