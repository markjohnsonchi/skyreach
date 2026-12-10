// Procedural pixel-art room interiors, painted once per (type, width, state) and cached.
// Art is authored in world units (1 unit = 1 world px) but painted at SCALE× density, so half-pixel
// details (bevels, mullions, faces, wallpaper) survive when the renderer zooms in.
import { UNIT_W as U, FLOOR_H as H, STALL_W } from './config.js';
import { Rng } from './rng.js';

export const SCALE = 6.25;   // art density: 25% finer again than 5× (which was 25% finer than the original 4×)
const cache = new Map();

// ---------- colour helpers ----------
function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function shade(hex, amt) {
  const [r, g, b] = rgb(hex);
  const f = (v) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return `#${[f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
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
  lobby(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#ece4d3', { floor: '#cfc3ab', wainscot: false, texture: false });
    for (let x = 0; x < W; x += 4) r(x, 24.5, 2, 1.5, (x / 4) % 2 ? '#e8dec8' : '#d6cab2');
    windows(p, W, o.night, 32, 5, 10, 18);
    for (let x = 10; x < W - 6; x += 32) { box(x, 3, 5, 20.5, '#d9cfb9'); r(x - 1, 3, 7, 2, '#c4b9a1'); r(x - 1, 21.5, 7, 2, '#c4b9a1'); r(x + 1.5, 5, 0.5, 16, '#e9e1cf'); }
    lamps(p, W, o.lit, 20);
    if (W >= 40) {
      const cx = W / 2;
      box(cx - 10, 17, 20, 7.5, '#7a4f33'); r(cx - 10.5, 16.5, 21, 1, '#b07a52'); r(cx - 8, 19, 16, 0.5, '#5e3b26');
      r(cx - 2, 13.5, 4, 3, '#2b2f3a'); r(cx - 1.5, 14, 3, 2, o.lit ? '#8fd1ff' : '#3a4558');
      r(cx - 6, 5, 12, 3, '#3d5a80'); r(cx - 5, 6, 10, 1, '#dbe6f5');
    }
    for (let x = 4; x < W - 6; x += 46) plant(p, x, 24.5, true);
    if (W >= 60) { box(W - 22, 19.5, 14, 5, '#8a3b3b'); box(W - 22, 17, 2, 7.5, '#6e2f2f'); box(W - 10, 17, 2, 7.5, '#6e2f2f'); }
  },
  // Double-height grand lobby: 56 px tall, mezzanine balcony, two-storey glazing, chandeliers.
  lobby2(p, W, o) {
    const { r, box } = p;
    const HH = 56;
    r(0, 0, W, 2, '#5a5f69'); r(0, 0, W, 0.5, '#757b86');
    r(0, 2, W, HH - 6, '#ece4d3'); r(0, 2, W, 0.5, '#c9bfa8');
    for (let x = 1.5; x < W; x += 3) r(x, 3, 0.5, HH - 10, '#e6dcc9');
    for (let x = 16; x + 14 <= W - 4; x += 34) {
      r(x - 1, 6, 16, 40, '#f0f0f0'); r(x, 7, 14, 38, o.night ? '#16213f' : '#8cc4ee'); r(x, 7, 14, 12, o.night ? '#1d2a52' : '#b6dcf7');
      for (let k = 1; k < 4; k++) r(x + k * 3.5, 7, 0.4, 38, '#e2e2e2');
      for (let yy = 16; yy < 45; yy += 9.5) r(x, yy, 14, 0.4, '#e2e2e2');
      if (!o.night) { r(x + 9, 9, 0.5, 6, '#ffffff'); r(x + 9.5, 15, 0.5, 4, '#ffffff'); }
    }
    for (let x = 6; x < W - 6; x += 34) { box(x, 3, 5, HH - 8.5, '#d9cfb9'); r(x - 1, 3, 7, 2.5, '#c4b9a1'); r(x - 1, HH - 7.5, 7, 2, '#c4b9a1'); r(x + 1.5, 6, 0.5, HH - 14, '#efe7d5'); }
    // mezzanine balcony with glass rail
    r(0, 27, W, 2, '#b9ad94'); r(0, 27, W, 0.5, '#d9cfb9'); r(0, 29, W, 0.8, '#8a7f68');
    r(0, 22, W, 5, 'rgba(190,220,240,0.35)'); r(0, 22, W, 0.5, '#c9a35a');
    for (let x = 2; x < W; x += 6) r(x, 22, 0.4, 5, '#c9a35a');
    for (let x = 20; x < W - 10; x += 40) chandelier2(p, x, o.lit);
    // ground level
    const f = HH - 3.5;
    for (let x = 0; x < W; x += 4) r(x, f, 2, 1.5, (x / 4) % 2 ? '#e8dec8' : '#cbbfa6');
    r(0, f - 1, W, 1, '#cfc3ab'); r(0, HH - 2, W, 2, '#2d3038'); r(0, HH - 2, W, 0.5, '#454a55');
    if (W >= 40) {
      const cx = W / 2;
      box(cx - 12, f - 7.5, 24, 7.5, '#6b4430'); r(cx - 12.5, f - 8, 25, 1, '#b07a52'); r(cx - 10, f - 5.5, 20, 0.5, '#4e3020');
      r(cx - 2, f - 11, 4, 3, '#2b2f3a'); r(cx - 1.5, f - 10.5, 3, 2, o.lit ? '#8fd1ff' : '#3a4558');
      box(cx - 9, 33, 18, 4, '#2b3a5a'); r(cx - 7, 34.3, 14, 1.2, '#e9d6a0');
    }
    for (let x = 4; x < W - 6; x += 30) plant(p, x, f, true);
    if (W >= 60) { box(W - 24, f - 5, 16, 5, '#7a3434'); box(W - 24, f - 7.5, 2.5, 7.5, '#652b2b'); box(W - 10.5, f - 7.5, 2.5, 7.5, '#652b2b'); }
  },
  // Offices come in four designs, rotated as they are placed (o.look): classic, open studio, executive,
  // creative studio. All office types use tall single-pane windows.
  office(p, W, o) {
    const { r, box, c, S } = p;
    const look = (o.look ?? 0) % 4, big = W >= 96;
    if (look === 3) {
      // Creative studio: a bright mural wall, white desks with colourful chairs, and a sofa corner.
      shell(p, W, '#fbf1e4', { floor: '#c2a07a', wainscot: false, texture: false });
      const band = (x0, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(x0 * S, 2 * S); c.lineTo((x0 + 10) * S, 2 * S); c.lineTo((x0 + 2) * S, 17 * S); c.lineTo((x0 - 8) * S, 17 * S); c.closePath(); c.fill(); };
      const mural = ['#f6b4a0', '#9fd8cf', '#f7d77a', '#c4b5f0'];
      for (let x = -6, i = 0; x < W + 10; x += 22, i++) band(x, mural[i % 4]);
      windows(p, W, o.night, 22, 4, 11, 6, true, '#2bb3a3');
      for (let x = 8, i = 0; x < W - 6; x += 16, i++) pendant(p, x, o.lit, ['#e85d75', '#2bb3a3', '#f5a623'][i % 3], 3);
      if (!o.leased) { r(4, 23, W - 8, 0.5, '#a88a68'); return; }
      const sofaW = big ? 24 : 20, end = W - sofaW - (big ? 14 : 6);
      const chairs = ['#e85d75', '#2bb3a3', '#f5a623', '#7a6fd0'];
      for (let x = 4, i = 0; x + 15 <= end; x += 17, i++) {
        box(x, 18, 11, 1.2, '#fafafa'); r(x + 1, 19.2, 0.5, 5.3, '#9aa3ad'); r(x + 9.5, 19.2, 0.5, 5.3, '#9aa3ad');
        box(x + 2, 13, 6, 4.5, '#2b2f3a'); r(x + 2.4, 13.3, 5.2, 3.6, o.lit ? ['#ffd1dc', '#c9f2ec', '#ffe8b0', '#e0dafc'][i % 4] : '#3a4558');
        r(x + 4.5, 17.5, 1, 0.5, '#2b2f3a');
        chair(p, x + 12, chairs[i % 4], -1);
      }
      // Sofa corner on a rug, with cushions (and a coffee table and beanbag in the larger suite).
      const sx = W - sofaW - (big ? 12 : 4);
      r(sx - 2, 24, sofaW + 4, 0.6, '#7a6fd0');
      box(sx, 15.5, sofaW, 3.5, '#d14d66'); box(sx, 19, sofaW, 5.2, '#e85d75');
      box(sx - 1.5, 17.5, 2, 6.7, '#c2405a'); box(sx + sofaW - 0.5, 17.5, 2, 6.7, '#c2405a');
      for (let k = 0; k < 3; k++) box(sx + 2 + k * (sofaW - 6) / 2, 16.2, 3.6, 3, ['#f7d77a', '#9fd8cf', '#c4b5f0'][k]);
      if (big) {
        box(W - 10, 21, 6, 3.4, '#f5a623'); r(W - 9.5, 20.4, 5, 1.2, '#f7bb52');   // beanbag
        box(sx + 4, 21.8, 9, 0.8, '#fafafa'); r(sx + 5, 22.6, 0.5, 1.8, '#9aa3ad'); r(sx + 11.5, 22.6, 0.5, 1.8, '#9aa3ad');   // coffee table
      }
      plant(p, sx - 7, 24.5, true);
      if (o.lit) { box(W / 2 - 6, 6, 12, 3, '#2b2f3a'); r(W / 2 - 5, 6.8, 10, 1.4, '#ff6fb1'); }   // neon sign
      return;
    }
    if (look === 1) {
      // Open studio: warm white walls, oak floor, long shared benches with laptops, pendant lights.
      shell(p, W, '#f1ebe0', { floor: '#a5774f', wainscot: false });
      windows(p, W, o.night, 22, 4, 11, 6, true, '#e9e4da');
      for (let x = 8; x < W - 6; x += 16) pendant(p, x, o.lit, '#2f3a48', 3);
      if (!o.leased) { r(4, 23, W - 8, 0.5, '#c9b9a2'); return; }
      const end = W - (big ? 14 : 8);
      box(4, 18, end - 4, 1.3, '#c99a63'); r(6, 19.3, 0.6, 5.2, '#4a3a2a'); r(end - 3, 19.3, 0.6, 5.2, '#4a3a2a');
      for (let x = 7; x + 6 <= end - 2; x += 10) {
        r(x, 16.6, 4.6, 0.4, '#c9ced6'); r(x + 0.4, 14, 3.8, 2.6, '#cfd5dc'); r(x + 0.8, 14.4, 3, 1.8, o.lit ? '#9ed8ff' : '#56606e');
        chair(p, x + 1, ['#2bb3a3', '#e07a2f', '#7a6fd0'][(x / 10 | 0) % 3], 1);
      }
      if (big) { box(W - 12, 5, 9, 10, '#fbfbfb'); r(W - 11, 7, 6, 0.5, '#21a36b'); r(W - 11, 9, 7, 0.5, '#2f6fe4'); r(W - 11, 11, 4, 0.5, '#e07a2f'); r(W - 8, 15, 0.5, 9.5, '#888'); }
      plant(p, W - 7, 24.5, true);
      return;
    }
    if (look === 2) {
      // Executive: deep navy walls over timber panelling, carpet, dark desks, framed art and a bookshelf.
      shell(p, W, '#33415a', { floor: '#5c4a3c', texture: false });
      for (let x = 0; x < W; x += 4) r(x, 17, 0.4, 6.5, '#4a3424');
      r(0, 17, W, 6.5, 'rgba(110,70,40,0.55)');
      windows(p, W, o.night, 22, 4, 11, 6, true, '#20283a');
      lamps(p, W, o.lit, 14);
      if (!o.leased) { r(4, 23, W - 8, 0.5, '#6a5848'); return; }
      const end = big ? W - 22 : W - 10;
      for (let x = 3; x + 16 <= end; x += 18) {
        box(x, 17.6, 14, 1.8, '#4a2e1d'); box(x + 10, 19.4, 4, 5.1, '#3c2416');
        box(x + 2, 13, 6, 4.4, '#1c1f26'); r(x + 2.5, 13.5, 5, 3.4, o.lit ? '#7fb3ff' : '#2b3446');
        r(x + 9, 16.6, 1.6, 1, '#c9a24a'); r(x + 9.6, 14.2, 0.4, 2.4, '#888');                     // desk lamp
        box(x + 14.5, 16.5, 3.4, 3, '#2a1c14'); r(x + 15, 19.5, 0.5, 5, '#222');                    // leather chair
      }
      box(W - (big ? 20 : 8), 6, big ? 8 : 5, 18.5, '#3c2416');                                   // bookshelf
      for (let y = 8; y < 23; y += 3) { r(W - (big ? 19.5 : 7.5), y, big ? 7 : 4, 0.4, '#2a180e'); for (let k = 0; k < (big ? 6 : 3); k++) r(W - (big ? 19 : 7) + k * 1.1, y - 2.2, 0.8, 2.2, ['#8a3b2e', '#2e5a8a', '#c9a24a', '#3d6b3d'][k % 4]); }
      if (big) { box(W - 10, 8, 7, 5, '#c9a24a'); r(W - 9.4, 8.6, 5.8, 3.8, '#e8dcc0'); r(W - 8, 9.6, 3, 1.6, '#8a5a3a'); box(W - 9, 19.5, 6, 2, '#4a2e1d'); }
      return;
    }
    // Classic: cool grey-blue walls, desks with monitors, filing cabinet or a glass meeting corner.
    shell(p, W, '#dfe5ec', { floor: '#7d8b9c' });
    windows(p, W, o.night, 22, 4, 11, 6, true);
    lamps(p, W, o.lit, 14);
    if (!o.leased) { r(4, 23, W - 8, 0.5, '#c4ccd6'); return; }
    const end = big ? W - 32 : W - 8;
    for (let x = 3; x + 16 <= end; x += 18) {
      box(x, 18, 14, 1.5, '#8a6a4a'); r(x + 1, 19.5, 0.5, 5, '#5e4630'); r(x + 12.5, 19.5, 0.5, 5, '#5e4630'); r(x + 1, 21, 12, 0.5, '#6e5238');
      box(x + 3, 12.5, 7, 5, '#2b2f3a'); r(x + 3.5, 13, 6, 4, o.lit ? '#8fd1ff' : '#3a4558');
      if (o.lit) { r(x + 4, 13.5, 3, 0.5, '#d9f1ff'); r(x + 4, 14.5, 4, 0.5, '#bfe6ff'); r(x + 4, 15.5, 2, 0.5, '#bfe6ff'); }
      r(x + 6, 17.5, 1, 0.5, '#2b2f3a'); r(x + 5, 17.75, 3, 0.25, '#2b2f3a');
      r(x + 1.5, 17, 3, 1, '#e8e8e8'); r(x + 10, 17, 1.5, 1, '#c0392b');
      chair(p, x + 15, '#3a4a6a', -1);
    }
    if (big) {
      const mx = W - 30;
      r(mx, 3, 0.5, 20.5, '#9fb6c9'); r(mx + 0.5, 3, 27, 20.5, 'rgba(170,205,230,0.25)');
      table(p, mx + 6, 16, '#efe9df');
      chair(p, mx + 3, '#d94b4b', 1); chair(p, mx + 23, '#d94b4b', -1);
      box(mx + 8, 6, 12, 7, '#f5f5f5'); r(mx + 9, 7, 7, 0.5, '#2f6fe4'); r(mx + 9, 8.5, 9, 0.5, '#e07a2f'); r(mx + 9, 10, 5, 0.5, '#21a36b');
    } else { box(W - 7, 12, 5, 12.5, '#9aa3ad'); r(W - 6, 15, 3, 0.5, '#6b737c'); r(W - 6, 19, 3, 0.5, '#6b737c'); r(W - 5, 13.5, 1, 0.5, '#555'); r(W - 5, 17.5, 1, 0.5, '#555'); }
    if (W > 60 && !big) plant(p, W / 2);
  },
  cowork(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#e7f2ef', { floor: '#b28a5e' });
    windows(p, W, o.night, 26, 4, 11, 6, true);
    for (let x = 6; x < W - 6; x += 12) pendant(p, x, o.lit, '#f5c542');
    if (!o.leased) return;
    box(4, 18, W - 30, 1.5, '#d8c3a5');
    for (let x = 6; x < W - 30; x += 12) { r(x, 19.5, 0.5, 5, '#8a7050'); box(x + 2, 15, 6, 3, '#c9ced6'); r(x + 2.5, 15.5, 5, 2, o.lit ? '#9ed8ff' : '#55606e'); chair(p, x + 7, '#2bb3a3'); }
    box(W - 22, 19, 8, 5.5, '#e85d75'); r(W - 21, 18, 6, 1.5, '#f07a8e'); box(W - 13, 19, 8, 5.5, '#f5a623'); r(W - 12, 18, 6, 1.5, '#f7bb52');
    plant(p, W - 4 - 4, 24.5, true);
  },
  datacenter(p, W) {
    const { r, box } = p;
    shell(p, W, '#3b4254', { floor: '#5b6478', wainscot: false, texture: false });
    for (let x = 0; x < W; x += 6) { r(x, 24.5, 5.5, 1.5, '#6c768c'); r(x + 1, 25, 1, 0.5, '#8a94aa'); }
    for (let x = 3; x + 9 <= W - 2; x += 12) {
      box(x, 5, 9, 19.5, '#1f2533');
      for (let yy = 6.5; yy < 23; yy += 3) { r(x + 1, yy, 7, 2, '#2c3446'); r(x + 1, yy, 7, 0.5, '#3a4458'); r(x + 7, yy + 0.75, 0.5, 0.5, '#58f29a'); }
    }
    r(0, 2, W, 0.5, '#7fd1ff');
  },
  apartment(p, W, o) {
    const { r, box } = p;
    const wall = o.rnd.pick(['#f3e2c7', '#e9d6f0', '#d9ecd9']);
    shell(p, W, wall, { floor: '#a87a52' });
    windows(p, W, o.night, 40, 5, 9, 44);
    if (!o.leased) return;
    box(4, 18.5, 20, 6, '#5d7fb0'); box(4, 15, 3, 9.5, '#4d6c99'); box(21, 15, 3, 9.5, '#4d6c99'); r(7, 17, 6.5, 1.5, '#6f8fc0'); r(14, 17, 6.5, 1.5, '#6f8fc0');
    r(9, 16, 3, 2, '#e8c35a');
    box(28, 14.5, 10, 7, '#20232b'); r(28.5, 15, 9, 5.5, o.lit ? '#6fb7e6' : '#303846'); if (o.lit) r(29, 15.5, 4, 1, '#bfe6ff');
    box(29, 22, 8, 2.5, '#5e4630');
    box(W - 30, 16, 14, 8.5, '#cfd6dc'); r(W - 30.5, 15.5, 15, 1, '#8a6a4a'); r(W - 27, 18, 3, 3, '#b8c0c6'); r(W - 22, 18, 3, 3, '#b8c0c6'); r(W - 26, 13, 2, 2.5, '#c0392b');
    box(W - 15, 8.5, 7, 16, '#eef2f5'); r(W - 14.5, 15, 6, 0.5, '#bfc6cc'); r(W - 9.5, 10, 0.5, 3, '#8a9aa0'); r(W - 9.5, 17, 0.5, 4, '#8a9aa0');
    r(W / 2 + 6, 13, 0.5, 11.5, '#333'); r(W / 2 + 4, 10, 5, 3, o.lit ? '#ffe08a' : '#cdb58f'); if (o.lit) r(W / 2 + 3, 13, 7, 2, 'rgba(255,224,138,0.25)');
    box(44, 6, 10, 7, '#7a4f33'); r(45, 7, 8, 5, o.rnd.pick(['#c96b4a', '#4a8ac9', '#6aa84f'])); r(45, 10, 8, 2, shade('#6aa84f', -0.3));
  },
  condo(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#f6ead8', { floor: '#7b5136' });
    windows(p, W, o.night, 36, 4, 12, 50);
    if (!o.leased) return;
    box(4, 16.5, 26, 8, '#3c3c46'); box(5, 14, 24, 2.5, '#4a4a56'); r(8, 17.5, 6, 3, '#d9c3a0'); r(20, 17.5, 6, 3, '#d9c3a0');
    box(34, 19.5, 14, 5, '#ad7a4f'); r(36, 15.5, 1, 4, '#d94b4b'); r(37, 15.5, 1, 4, '#ffd166'); r(42, 16.5, 3, 3, '#ffffff');
    box(W - 26, 13, 20, 11.5, '#efe9df'); r(W - 26, 13, 20, 2, '#6b4f8a'); r(W - 24, 17, 6, 3, '#ffffff'); r(W - 16, 17, 6, 3, '#ffffff');
    r(W / 2, 2, 0.5, 3, '#999'); r(W / 2 - 3, 5, 7, 2, o.lit ? '#ffe9a8' : '#d8c8a0'); if (o.lit) r(W / 2 - 4, 7, 9, 2, 'rgba(255,233,168,0.3)');
  },
  hotel(p, W, o) { hotelRoom(p, W, o, 1); },
  twin(p, W, o) { hotelRoom(p, W, o, 2); },
  suite(p, W, o) { hotelRoom(p, W, o, 3); },

  // ---- Café & quick eats ----
  cafe(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#f6e3c7', { floor: '#3d2b22', wainscot: false });
    for (let x = 0; x < W; x += 4) r(x, 24.5, 2, 1.5, (x / 4) % 2 ? '#2a1d17' : '#efe5d4');
    counter(p, 2, 22, '#6d3d26', '#a8693f');
    box(5, 10.5, 6, 5, '#b0b6bd'); r(6, 11.5, 4, 2, '#3a3a3a'); r(7, 14, 0.5, 1.5, '#555'); r(9, 14, 0.5, 1.5, '#555');
    r(14, 13.5, 2, 2, '#ffffff'); r(17, 13.5, 2, 2, '#f2d0a4'); r(20, 13, 3, 2.5, '#e9c38a');
    menuBoard(p, 4, 4, 18, 6);
    for (let x = 30; x + 8 <= W - 2; x += 14) { table(p, x, 9, '#fff3e4'); chair(p, x - 3, '#a8693f', 1); chair(p, x + 9, '#a8693f', -1); pendant(p, x + 2.5, o.lit, '#e9a07a'); }
  },
  bakery(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#fbeedd', { floor: '#c9a27a', wainscot: false });
    for (let x = 0; x < W; x += 4) { r(x, 2.5, 2, 2, '#d94b4b'); r(x + 2, 2.5, 2, 2, '#ffffff'); }
    box(W - 18, 5, 14, 11, '#8c5a3c'); circ(W - 11, 11, 4, '#3a2418'); if (o.lit) circ(W - 11, 12, 2.5, '#ff9a3c'); r(W - 18, 4.5, 14, 1, '#6b4530');
    box(3, 15, W - 24, 9.5, '#efe5d4'); r(3.5, 15.5, W - 25, 3.5, 'rgba(200,230,255,0.55)');
    for (let x = 5; x < W - 24; x += 4) { circ(x + 1.5, 17.5, 1.5, o.rnd.pick(['#d9a066', '#c9853f', '#f2d0a4'])); r(x + 0.5, 17, 2, 0.5, '#f7e3c0'); }
    shelfWall(p, 3, W - 24, ['#d9a066', '#c9853f', '#b06a2a', '#f2d0a4'], o.rnd, [5]);
  },
  juicebar(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#dff3d0', { floor: '#2f6f3a', wainscot: false, texture: false });
    for (let x = 0; x < W; x += 3) for (let y = 3; y < 15; y += 3) r(x + 0.25, y + 0.25, 2.5, 2.5, (x + y) % 6 ? '#c8ebb2' : '#b2e09a');
    counter(p, 2, W - 4, '#4f9a52', '#f5f5f5');
    box(5, 11, 3, 4.5, '#dfe7ec'); r(5.5, 12, 2, 2.5, '#ff8c42'); box(10, 11, 3, 4.5, '#dfe7ec'); r(10.5, 12, 2, 2.5, '#9be37d');
    for (let x = 16; x < W - 4; x += 3) circ(x, 14.5, 1, o.rnd.pick(['#ff8c42', '#ffd166', '#e63946', '#9be37d']));
    r(3, 4, W - 6, 4, '#ff8c42'); r(4, 5, W - 8, 0.5, '#fff3e4'); r(4, 6.5, (W - 8) * 0.6, 0.5, '#fff3e4');
  },
  noodlebar(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#3a1f1a', { floor: '#2a1712', wainscot: false });
    for (let x = 0; x < W; x += 2) r(x, 3, 1, 13, '#43241e');
    counter(p, 2, W - 4, '#7a3b2a', '#c9a27a');
    for (let x = 6; x < W - 4; x += 8) { r(x, 20, 3, 1, '#c9a27a'); r(x + 1.25, 21, 0.5, 3.5, '#555'); }
    for (let x = 8; x < W - 6; x += 14) { r(x + 1.75, 2, 0.5, 2, '#222'); circ(x + 2, 6.5, 2.5, '#d6332a'); r(x + 0.5, 4.5, 3, 0.5, '#ffd166'); r(x + 0.5, 8.5, 3, 0.5, '#ffd166'); if (o.lit) circ(x + 2, 6.5, 1.2, '#ff7a5a'); }
    box(4, 10, 6, 5, '#888'); r(5, 8.5, 1, 1.5, 'rgba(255,255,255,0.6)'); r(7, 7.5, 1, 2, 'rgba(255,255,255,0.5)');
    box(12, 10.5, 5, 4.5, '#999');
    for (let x = 2; x < W - 2; x += 6) r(x, 2.5, 5, 3, '#1d3557');
  },
  burger(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#fff4dc', { floor: '#c0392b', wainscot: false });
    for (let x = 0; x < W; x += 4) r(x, 24.5, 2, 1.5, (x / 4) % 2 ? '#ffffff' : '#c0392b');
    r(0, 2.5, W, 3, '#d62828'); r(0, 5.5, W, 1, '#fcbf49');
    for (let x = 4; x + 10 <= 40; x += 12) { box(x, 7.5, 10, 5.5, '#2b2b2b'); r(x + 1, 8.5, 4, 3, o.lit ? '#ffd166' : '#a08040'); r(x + 6, 8.5, 3, 0.5, '#eee'); r(x + 6, 10, 2, 0.5, '#eee'); }
    counter(p, 2, 38, '#d62828', '#eeeeee');
    r(8, 13.5, 3, 2, '#3a3a3a'); r(26, 13.5, 3, 2, '#3a3a3a');
    for (let x = 46; x + 16 <= W - 2; x += 20) { box(x, 15, 2, 9.5, '#b02020'); box(x + 14, 15, 2, 9.5, '#b02020'); r(x + 2, 19.5, 12, 1.5, '#e63946'); table(p, x + 4, 8, '#f5f5f5'); }
  },
  tearoom(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#e9def5', { floor: '#8f7fae' });
    for (let x = 2; x < W; x += 4) for (let y = 4; y < 16; y += 4) r(x + ((y / 4) % 2) * 2, y, 0.5, 0.5, '#c9b6e4');
    shelfWall(p, 3, 18, ['#ffffff', '#f6d9e3', '#cde8f6', '#e9c38a'], o.rnd, [5, 9.5]);
    for (let x = 26; x + 9 <= W - 2; x += 16) {
      table(p, x, 9, '#ffffff', '#f6d9e3');
      circ(x + 4.5, 17.2, 1.3, '#ffffff'); r(x + 5.6, 16.6, 1.2, 0.5, '#ffffff'); r(x + 3, 15.8, 3, 0.5, '#e9c38a');
      chair(p, x - 3, '#c9b6e4', 1); chair(p, x + 9, '#c9b6e4', -1);
    }
    box(4, 17, 16, 7.5, '#a77fd0'); r(5, 15, 3, 2, '#f6d9e3'); r(9, 14.5, 3, 2.5, '#fff3e4'); r(13, 15, 3, 2, '#e9c38a');
    pendant(p, W / 2, o.lit, '#f6d9e3');
  },

  // ---- Shops ----
  shop(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#fbe4ec', { floor: '#e9e9ef', wainscot: false });
    lamps(p, W, o.lit, 12);
    for (let x = 3; x + 12 <= W - 14; x += 15) {
      r(x, 7, 12, 0.5, '#8c8c8c'); r(x, 7, 0.5, 17.5, '#8c8c8c'); r(x + 11.5, 7, 0.5, 17.5, '#8c8c8c');
      for (let k = 0; k < 4; k++) { const c = o.rnd.pick(['#ef476f', '#118ab2', '#ffd166', '#06d6a0', '#3d405b', '#f78c6b']); r(x + 1 + k * 2.8, 7.5, 2.2, 9, c); r(x + 1 + k * 2.8, 7.5, 2.2, 0.5, shade(c, 0.35)); r(x + 1.9 + k * 2.8, 7, 0.4, 0.5, '#555'); }
    }
    circ(W - 15, 9, 1.2, '#f1c9a5'); r(W - 16.5, 10.5, 3, 6, '#3d405b'); r(W - 15.25, 16.5, 0.5, 8, '#555');
    box(W - 12, 17, 10, 7.5, '#b85c7a'); r(W - 10, 14, 5, 3, '#2b2f3a');
  },
  bookshop(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#e9dcc5', { floor: '#6b4a2b', wainscot: false });
    for (let x = 2; x + 18 <= W - 18; x += 20) { box(x, 3, 18, 21.5, '#7a5236'); shelfWall(p, x + 0.5, 17, ['#c0392b', '#2c3e50', '#27ae60', '#f1c40f', '#8e44ad', '#e67e22', '#ecf0f1'], o.rnd, [3, 7.5, 12, 16.5]); }
    box(W - 16, 17, 9, 7.5, '#8e3b3b'); box(W - 16, 14, 2.5, 10.5, '#7a3030'); r(W - 6, 9, 0.5, 15.5, '#333'); r(W - 7.5, 7, 3.5, 2, o.lit ? '#ffe08a' : '#cdb58f');
    r(W - 17, 7, 0.5, 17.5, '#8a6a4a'); for (let y = 9; y < 24; y += 3) r(W - 18.5, y, 2, 0.5, '#8a6a4a');
  },
  electronics(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#1f2a44', { floor: '#3a4660', wainscot: false, texture: false });
    const scr = ['#2f6fe4', '#e63946', '#21a36b', '#ffd166', '#9c5ce0'];
    for (let x = 3, i = 0; x + 10 <= W - 3; x += 12, i++) for (let y = 3.5; y < 14; y += 6) {
      box(x, y, 10, 5.5, '#111'); r(x + 0.5, y + 0.5, 9, 4.5, o.lit ? scr[(i + y) % 5] : '#26304a');
      if (o.lit) { r(x + 1, y + 1, 4, 0.5, 'rgba(255,255,255,0.5)'); r(x + 2, y + 3, 5, 1, 'rgba(255,255,255,0.25)'); }
    }
    for (let x = 4; x + 16 <= W - 4; x += 22) {
      box(x, 19, 16, 5.5, '#cfd6dc');
      r(x + 2, 17, 5, 2, '#2b2f3a'); r(x + 2.5, 17.5, 4, 1, o.lit ? '#8fd1ff' : '#444'); r(x + 9, 17.5, 2, 1.5, '#2b2f3a'); r(x + 12.5, 17.5, 2, 1.5, '#e8e8e8');
    }
    r(0, 2.5, W, 0.5, '#7fd1ff');
  },
  florist(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#e3f2dc', { floor: '#7a9a6a', wainscot: false });
    for (let x = 4; x < W - 2; x += 8) { r(x + 1.75, 2, 0.5, 3, '#555'); circ(x + 2, 7, 2.5, '#3f8f4a'); r(x + 0.5, 8, 0.5, 3, '#56aa5f'); r(x + 3, 8, 0.5, 4, '#56aa5f'); }
    for (let x = 2; x + 5 <= W - 1; x += 6) {
      box(x, 19, 5, 5.5, '#6b7a8c');
      for (let k = 0; k < 5; k++) { r(x + 0.5 + k, 15, 0.5, 4, '#3f8f4a'); circ(x + 0.75 + k, 14.5 - (k % 2), 1, o.rnd.pick(['#ff6b8b', '#ffd166', '#ffffff', '#c77dff', '#ff8c42'])); }
    }
  },
  toystore(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#fff6cf', { floor: '#5bc0eb', wainscot: false });
    for (let x = 0; x < W; x += 6) r(x, 2.5, 3, 1.5, ['#e63946', '#ffd166', '#06d6a0', '#118ab2'][(x / 6) % 4]);
    for (const y of [9, 15]) {
      r(2, y + 0.5, W - 4, 0.5, '#8a6a4a');
      for (let x = 3; x < W - 4; x += 4) { const c = o.rnd.pick(['#e63946', '#ffd166', '#06d6a0', '#118ab2', '#9c5ce0']); r(x, y - 2.5, 2.5, 3, c); r(x, y - 2.5, 2.5, 0.5, shade(c, 0.4)); }
    }
    circ(8, 21.5, 2.5, '#a0522d'); circ(6.3, 18.6, 1, '#a0522d'); circ(9.7, 18.6, 1, '#a0522d'); circ(8, 20, 1.6, '#c27a4a'); r(7.25, 21.5, 0.5, 0.5, '#111'); r(8.5, 21.5, 0.5, 0.5, '#111');
    circ(W - 8, 22.5, 2, '#e63946'); r(W - 9.5, 22.25, 3, 0.5, '#ffffff');
    r(W / 2 - 1, 16, 2, 8.5, '#dfe7ec'); r(W / 2 - 1.5, 15, 3, 1.5, '#e63946'); r(W / 2 - 2, 23, 4, 1.5, '#118ab2');
  },
  sportshop(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#e4f3ec', { floor: '#3a6b52', wainscot: false });
    circ(10, 10.5, 3, 'rgba(0,0,0,0)');
    const bike = (x, y) => { p.r(x - 3.5, y, 0.5, 0.5, '#222'); circ(x, y + 3, 2.8, '#222'); circ(x, y + 3, 2.2, '#e4f3ec'); circ(x + 8, y + 3, 2.8, '#222'); circ(x + 8, y + 3, 2.2, '#e4f3ec'); r(x, y + 2.5, 8, 0.5, '#e63946'); r(x + 3, y, 0.5, 3, '#e63946'); r(x + 2, y - 0.5, 3, 0.5, '#222'); };
    bike(6, 5);
    for (let x = 22; x + 10 <= W - 14; x += 12) { r(x, 4, 10, 0.5, '#8c8c8c'); for (let k = 0; k < 3; k++) { const c = o.rnd.pick(['#118ab2', '#e63946', '#ffd166', '#06d6a0']); r(x + 0.5 + k * 3.2, 4.5, 2.8, 6, c); r(x + 1.5 + k * 3.2, 6, 0.8, 1, '#ffffff'); } }
    for (let y = 13; y < 23; y += 3.5) { r(3, y + 1.5, 16, 0.5, '#8a6a4a'); for (let x = 3.5; x < 18; x += 3.5) { r(x, y, 2.5, 1.5, o.rnd.pick(['#ffffff', '#222', '#e63946', '#2f6fe4'])); r(x, y + 1, 2.5, 0.5, '#ddd'); } }
    for (let i = 0; i < 4; i++) circ(W - 10 + (i % 2) * 3, 21.5 - Math.floor(i / 2) * 3, 1.4, '#e8732a');
    box(W - 14, 17, 2, 7.5, '#6b7a8c');
  },

  // ---- Restaurants ----
  restaurant(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#7a2e2e', { floor: '#3b2a20' });
    for (let x = 0; x < W; x += 3) r(x, 4, 0.5, 13, '#6b2727');
    box(2, 8, 12, 16.5, '#4a2c1e'); for (let yy = 10; yy < 22; yy += 3) for (let xx = 3; xx < 13; xx += 3) { r(xx, yy, 2, 2, '#5a1e3a'); r(xx + 0.5, yy + 0.5, 0.5, 0.5, '#a3405a'); }
    for (let x = 20; x + 12 <= W - 2; x += 18) {
      table(p, x, 12, '#fafafa', '#fafafa'); r(x + 5.5, 15.5, 0.5, 2.5, '#f2f2f2'); if (o.lit) r(x + 5.25, 14.5, 1, 1, '#ffd76a');
      r(x + 2, 17.3, 1, 1.2, 'rgba(200,220,255,0.8)'); r(x + 9, 17.3, 1, 1.2, 'rgba(200,220,255,0.8)');
      chair(p, x - 3, '#5a2e1e', 1); chair(p, x + 12.5, '#5a2e1e', -1);
    }
    for (let x = 24; x < W - 6; x += 36) chandelier(p, x, o.lit);
  },
  steakhouse(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#5a3a24', { floor: '#2a1b12' });
    for (let x = 0; x < W; x += 8) { r(x, 3, 0.5, 14, '#4a2e1c'); r(x + 4, 6, 3, 8, '#6b4630'); }
    box(2, 6, 22, 18.5, '#7a3b2a'); for (let y = 6.5; y < 24; y += 2) for (let x = 2.5 + ((y * 2) % 4); x < 23.5; x += 4) r(x, y, 3.5, 1.5, '#8c4632');
    r(5, 14, 16, 8, '#1a1a1a'); if (o.lit) { r(6, 18, 14, 3, '#ff7a1a'); r(8, 16, 2, 2, '#ffd23f'); r(13, 15.5, 2, 2.5, '#ffd23f'); r(17, 16.5, 2, 1.5, '#ffd23f'); }
    for (let i = 0; i < 4; i++) r(6 + i * 4, 13.5, 2.5, 0.5, '#8a8a8a');
    for (let x = 30; x + 20 <= W - 2; x += 24) {
      box(x, 14, 2.5, 10.5, '#3b2418'); box(x + 17.5, 14, 2.5, 10.5, '#3b2418'); r(x + 2.5, 19.5, 15, 2, '#6b2f20');
      table(p, x + 5, 10, '#5a3a24'); r(x + 7, 17.5, 2.5, 1, '#e8e2d0'); r(x + 11, 17.5, 2.5, 1, '#e8e2d0');
      pendant(p, x + 8, o.lit, '#caa54a', 5);
    }
  },
  sushibar(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#f1e9d6', { floor: '#b89a6a', wainscot: false });
    for (let x = 0; x < W; x += 5) r(x, 3, 0.5, 13, '#d9cdb0');
    r(2, 2.5, W - 4, 5, '#1d3557'); for (let x = 4; x < W - 4; x += 6) r(x, 7.5, 4.5, 4, '#1d3557');
    counter(p, 2, W - 4, '#c9a27a', '#efe2c4');
    r(3, 15, W - 6, 0.5, '#888');
    for (let x = 5; x < W - 5; x += 4) { circ(x, 14.5, 1.2, o.rnd.pick(['#e63946', '#ffffff', '#ffd166'])); r(x - 0.8, 14.2, 1.6, 0.6, o.rnd.pick(['#ff8c69', '#f5f5f5', '#2b2b2b'])); }
    for (let x = 6; x < W - 4; x += 9) { r(x, 20, 3, 1, '#6b4a2b'); r(x + 1.25, 21, 0.5, 3.5, '#6b4a2b'); }
    for (let x = 10; x < W - 6; x += 20) { r(x + 1.75, 2, 0.5, 1, '#333'); box(x, 3, 4, 4, '#fff6e6'); if (o.lit) r(x - 1, 7, 6, 1.5, 'rgba(255,230,170,0.3)'); }
  },
  pizzeria(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#f5e6cc', { floor: '#8a5a3c' });
    circ(12, 15, 9, '#9c4a2a'); r(3, 15, 18, 9.5, '#9c4a2a');
    for (let y = 8; y < 24; y += 2) for (let x = 4 + (y % 4 ? 0 : 1.5); x < 20; x += 3) r(x, y, 2.5, 1.5, '#b05a34');
    r(8, 16, 8, 6, '#1a1a1a'); circ(12, 16, 4, '#1a1a1a'); if (o.lit) { r(9, 19, 6, 3, '#ff7a1a'); r(10, 18, 1.5, 1.5, '#ffd23f'); r(13, 17.5, 1.5, 2, '#ffd23f'); }
    for (let x = 26; x + 10 <= W - 2; x += 16) {
      table(p, x, 10, '#ffffff', '#e63946');
      for (let k = 0; k < 10; k += 2) r(x + k, 18.5, 1, 1, '#ffffff');
      circ(x + 5, 17.6, 2, '#e9b44c'); circ(x + 4, 17.4, 0.5, '#c0392b'); circ(x + 6.2, 17.7, 0.5, '#c0392b');
      chair(p, x - 3, '#6b4a2b', 1); chair(p, x + 10, '#6b4a2b', -1);
    }
    for (let x = 30; x < W - 4; x += 16) pendant(p, x, o.lit, '#2e7d32');
  },
  taqueria(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#ffe9c7', { floor: '#2bb3a3', wainscot: false });
    for (let x = 0; x < W; x += 4) for (let y = 17; y < 23; y += 3) r(x + 0.25, y + 0.25, 3.5, 2.5, ['#2bb3a3', '#f2a541', '#e63946', '#ffffff'][((x / 4) + (y / 3)) % 4 | 0]);
    for (let x = 1; x < W - 1; x += 3) { r(x, 3, 2.5, 2.5, ['#e63946', '#f2a541', '#2bb3a3', '#9c5ce0', '#ffd166'][(x / 3 | 0) % 5]); r(x + 1, 5.5, 0.5, 0.5, '#fff'); }
    r(0, 3, W, 0.25, '#333');
    box(4, 9, 3, 8, '#3f8f4a'); box(2, 11, 2, 3, '#3f8f4a'); box(7, 10, 2, 3, '#3f8f4a'); box(3.5, 16.5, 4, 2, '#c8774a');
    for (let x = 14; x + 9 <= W - 2; x += 15) { table(p, x, 9, '#f2a541'); chair(p, x - 3, '#e63946', 1); chair(p, x + 9, '#2bb3a3', -1); }
  },
  finedining(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#2e2a3a', { floor: '#1d1a26' });
    for (let x = 4; x < W; x += 10) { r(x, 4, 6, 12, '#38334a'); r(x + 0.5, 4.5, 5, 11, '#2e2a3a'); }
    box(W - 24, 14, 18, 10.5, '#111'); r(W - 24, 13, 18, 1, '#222'); for (let k = 0; k < 16; k += 1.5) r(W - 23 + k, 14.5, 1, 2, k % 3 ? '#f5f5f5' : '#222');
    for (let x = 4; x + 14 <= W - 30; x += 20) {
      table(p, x, 14, '#ffffff', '#ffffff');
      for (const g of [2, 5.5, 9, 12]) { r(x + g, 16.5, 1, 1.2, 'rgba(220,235,255,0.9)'); r(x + g + 0.25, 17.7, 0.5, 0.8, 'rgba(220,235,255,0.9)'); }
      r(x + 6.5, 15, 0.5, 3, '#f2f2f2'); if (o.lit) r(x + 6.25, 14.3, 1, 0.8, '#ffd76a');
      chair(p, x - 3, '#6b2f4a', 1); chair(p, x + 14, '#6b2f4a', -1);
    }
    for (let x = 12; x < W - 26; x += 30) chandelier(p, x, o.lit);
  },

  eventhall(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#2a1838', { floor: '#1a1022', wainscot: false, texture: false });
    for (let x = 0; x < W - 40; x += 8) { r(x, 24.5, 7.5, 1.5, (x / 8) % 2 ? '#3a1f52' : '#5a2f7a'); r(x, 24.5, 7.5, 0.5, '#7a4fa0'); }
    box(W - 40, 16, 38, 8.5, '#4a2c1e'); r(W - 40, 16, 38, 0.5, '#8a5a3c');
    for (let k = 0; k < 4; k += 1) { r(W - 40 + k, 4, 1, 20, k % 2 ? '#8a1a22' : '#a3202b'); r(W - 6 + k * 0.75, 4, 1, 20, k % 2 ? '#8a1a22' : '#a3202b'); }
    r(W - 40, 3, 38, 2, '#a3202b'); for (let x = W - 40; x < W - 2; x += 3) r(x, 5, 1.5, 1, '#8a1a22');
    r(W - 26, 10, 1, 6, '#222'); r(W - 27, 8, 3, 2, '#555'); box(W - 16, 12, 6, 4, '#222'); r(W - 15, 13, 4, 2, '#555');
    for (let x = 10; x < W - 44; x += 22) { r(x + 1.75, 2, 0.5, 3, '#555'); p.circ(x + 2, 7, 2.5, '#d9d9e6'); for (let k = 0; k < 4; k++) r(x + 0.5 + k, 5.5 + (k % 2), 0.5, 0.5, '#ffffff'); }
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
    lamps(p, W, true, STALL_W * U, STALL_W * U / 2 - 2);
  },
  maintenance(p, W) {
    const { r, box } = p;
    shell(p, W, '#d7d2c4', { floor: '#555', wainscot: false });
    for (let x = 0; x < W; x += 4) { r(x, 24.5, 2, 1.5, '#e0b14a'); r(x + 2, 24.5, 2, 1.5, '#222'); }
    box(3, 5, 22, 10, '#a68c62'); for (let x = 4; x < 24; x += 1.5) for (let y = 6; y < 14; y += 1.5) r(x, y, 0.3, 0.3, '#7a6646');
    r(5, 7, 1, 6, '#c0392b'); r(4, 7, 3, 1, '#7f8c8d'); r(9, 6.5, 1, 7, '#7f8c8d'); r(12, 7, 3, 3, '#e67e22'); r(17, 7, 1, 6, '#2c3e50'); r(20, 8, 3, 1.5, '#7f8c8d');
    box(30, 17, 26, 2.5, '#6b5b4b'); r(31, 19.5, 1, 5, '#4b3b2b'); r(54, 19.5, 1, 5, '#4b3b2b'); box(34, 14, 6, 3, '#c0392b'); r(43, 15, 5, 2, '#7f8c8d');
    box(W - 10, 8, 8, 16.5, '#7f8c8d'); for (let y = 10; y < 24; y += 3.5) r(W - 9, y, 6, 0.5, '#5d6b6c');
  },
  housekeeping(p, W) {
    const { r, box, circ } = p;
    shell(p, W, '#d8c4a2', { floor: '#7d6248' });   // warm beige walls over a brown floor
    // Three stacked dryer-over-washer towers.
    const drum = (x, cy) => { circ(x + 4.5, cy, 3, '#8a9aa0'); circ(x + 4.5, cy, 2.3, '#9fd0f5'); circ(x + 4, cy - 0.5, 0.7, '#e6f6ff'); };
    for (let i = 0, x = 2; i < 3 && x + 9 <= W - 2; i++, x += 10) {
      box(x, 4.5, 9, 9.6, '#eef1f3');                                   // dryer
      r(x + 1, 5.2, 3, 0.5, '#8a9aa0'); r(x + 6.5, 5.2, 1, 0.5, '#e3a72f');
      drum(x, 10);
      r(x, 14.1, 9, 0.4, '#b9c2c7');                                    // stacking kit
      box(x, 14.5, 9, 10, '#f5f7f8');                                   // washer
      r(x + 1, 15.2, 3, 0.5, '#8a9aa0'); r(x + 6.5, 15.2, 1, 0.5, '#21a36b');
      drum(x, 20);
    }
    // Folding table with stacks of clean towels, a laundry cart and a shelf of linens above.
    const tx = 33, tw = Math.min(18, W - tx - 12);
    if (tw > 8) {
      box(tx, 16, tw, 1.4, '#c9b38f'); r(tx + 1, 17.4, 0.8, 7.1, '#6b5a48'); r(tx + tw - 1.8, 17.4, 0.8, 7.1, '#6b5a48');
      const towels = ['#ffffff', '#cde8f6', '#f6d9e3', '#fff3c4'];
      for (let k = 0, x = tx + 1.5; x + 4 <= tx + tw - 1; k++, x += 5) for (let h = 0; h < 2 + (k % 2); h++) { r(x, 14.8 - h * 1.2, 4, 1.1, towels[(k + h) % 4]); r(x, 15.7 - h * 1.2, 4, 0.2, 'rgba(0,0,0,0.12)'); }
      r(tx, 6.5, tw, 0.5, '#8a6a4a');
      for (let x = tx + 1; x + 3 <= tx + tw; x += 4) { const c = towels[(x / 4) % 3 | 0]; r(x, 7, 3, 3, c); r(x, 9.6, 3, 0.4, shade(c, -0.15)); }
    }
    const cx = W - 10;
    if (cx > tx + 12) { box(cx, 17, 8, 6, '#7a8f9a'); r(cx + 0.5, 15.5, 7, 1.5, '#ffffff'); r(cx + 1, 15, 3, 1, '#cde8f6'); circ(cx + 1.2, 23.8, 0.7, '#333'); circ(cx + 6.8, 23.8, 0.7, '#333'); }
  },
  security(p, W, o) {
    const { r, box } = p;
    shell(p, W, '#cdd6e0', { floor: '#47566a' });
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
  clinic(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#f4f8fb', { floor: '#cfdde6', wainscot: false });
    r(0, 17.5, W, 0.6, '#9fd8cf');                                                             // teal wall stripe
    lamps(p, W, o.lit, 18, 8);
    // Waiting lobby: chairs, a plant, a magazine rack and the reception desk.
    for (let k = 0; k < 4; k++) { const cx = 3 + k * 4.6; box(cx, 19.8, 3.6, 1.4, '#2bb3a3'); r(cx, 16.6, 0.8, 3.4, '#1f8a7d'); r(cx + 0.4, 21.2, 0.4, 3.3, '#555'); r(cx + 2.8, 21.2, 0.4, 3.3, '#555'); }
    plant(p, 22, 24.5);
    box(3, 8, 5, 6, '#e8e2d8'); for (let k = 0; k < 3; k++) r(3.6 + k * 1.5, 8.8, 1.1, 4.4, ['#e07a2f', '#2f6fe4', '#21a36b'][k]);   // magazines
    box(30, 17, 16, 7.5, '#dfe7ec'); r(30, 17, 16, 0.8, '#ffffff'); r(31, 19.5, 14, 0.4, '#bfcbd3');                            // reception desk
    box(33, 13.4, 4, 3.4, '#2b2f3a'); r(33.4, 13.8, 3.2, 2.4, o.lit ? '#9ed8ff' : '#3a4558');
    box(31, 5, 14, 3.6, '#2bb3a3'); r(32, 6.2, 12, 1.2, '#ffffff');                                // "Reception" sign
    // Centre: a large red cross on a white panel, with a sanitiser station below.
    const cx = W / 2;
    box(cx - 7, 3.5, 14, 12, '#ffffff');
    r(cx - 1.8, 4.8, 3.6, 9.4, '#d94b4b'); r(cx - 5.7, 7.7, 11.4, 3.6, '#d94b4b');
    r(cx - 1.8, 4.8, 3.6, 0.5, '#ef7a7a'); r(cx - 5.7, 7.7, 11.4, 0.5, '#ef7a7a');
    box(cx - 1.5, 18.5, 3, 4, '#e9eef2'); r(cx - 0.4, 22.5, 0.8, 2, '#9aa3ad'); r(cx - 0.6, 19.2, 1.2, 1, '#2f6fe4');
    // Private patient room behind a frosted glass partition with a door.
    const px = W - 44;
    r(px, 2.5, 1, 21.5, '#9aa3ad');
    r(px + 1, 2.5, 6, 21.5, 'rgba(190,220,235,0.55)'); for (let y = 4; y < 23; y += 3) r(px + 1, y, 6, 0.4, 'rgba(255,255,255,0.5)');
    box(px + 7.5, 7, 6, 17.5, '#c9d6de'); r(px + 12, 15, 0.6, 1.2, '#7a8a96');                       // door
    r(px + 14, 2.5, W - px - 14, 21.5, 'rgba(232,242,248,0.6)');                                    // room tint
    // Hospital bed with a patient's blanket, an IV stand and a heart monitor.
    const bx = W - 26;
    box(bx, 17, 20, 2.2, '#e9eef2'); box(bx + 0.5, 15.2, 19, 2, '#8fb8e0'); box(bx + 15, 14, 4.5, 2.4, '#ffffff');
    r(bx + 1, 19.2, 0.8, 5.3, '#8a9aa0'); r(bx + 18, 19.2, 0.8, 5.3, '#8a9aa0'); box(bx - 1, 13, 1.4, 6.5, '#d6dde3');
    r(bx - 4, 5.5, 0.5, 19, '#9aa3ad'); box(bx - 5.4, 5, 3, 4, 'rgba(200,230,250,0.8)'); r(bx - 4.1, 9, 0.3, 6, '#cfe8f7');   // IV
    box(W - 6, 6, 5, 4.5, '#2b2f3a'); r(W - 5.6, 6.4, 4.2, 3.6, '#10231a');
    for (let k = 0; k < 8; k++) r(W - 5.4 + k * 0.5, 8.2 - ((k === 3) ? 1.6 : k === 4 ? -0.8 : 0), 0.5, 0.35, '#59e37d');   // heartbeat line
    r(px + 15, 2.5, 3, 21.5, 'rgba(159,216,207,0.75)'); for (let k = 0; k < 4; k++) r(px + 15.5 + k * 0.7, 2.5, 0.3, 21.5, 'rgba(31,138,125,0.4)');   // privacy curtain
  },
  // Recycling Center: a double-height sorting hall with a conveyor, a baler and a truck bay with bins.
  recycling(p, W, o) {
    const { r, box, circ } = p;
    const HH = 56, fl = HH - 4.5;
    r(0, 0, W, 2, '#5a5f69'); r(0, 0, W, 0.5, '#757b86');
    r(0, 2, W, HH - 6, '#b9c7b2'); r(0, 2, W, 0.5, '#8fa088');
    for (let x = 0; x < W; x += 8) r(x, 2.5, 0.4, HH - 7, '#a9b8a2');                       // wall panels
    r(0, fl, W, 1, '#4b5543'); r(0, fl + 1, W, 3.5, '#2d3038');
    // Mezzanine with a sorting conveyor and pickers' rail.
    r(0, 24, W * 0.72, 1.4, '#4b5543'); r(0, 25.4, W * 0.72, 0.6, '#2d3038');
    for (let x = 4; x < W * 0.72; x += 14) r(x, 26, 0.8, fl - 26, '#59625a');
    box(4, 19.5, W * 0.62, 2.6, '#3a3f47');
    for (let x = 6, i = 0; x < W * 0.62; x += 4.5, i++) box(x, 17.6, 2.6, 1.9, ['#3d7a45', '#2f6fa8', '#c9a227', '#a84a3d', '#7b7b7b'][i % 5]);   // items on the belt
    for (let x = 6; x < W * 0.62; x += 6) circ(x, 22.1, 0.7, '#22262c');
    r(2, 15, W * 0.66, 0.5, '#e8c22a'); for (let x = 3; x < W * 0.66; x += 8) r(x, 15, 0.5, 4.5, '#e8c22a');   // safety rail
    // Baler: a big press with a finished bale.
    const bx = W * 0.5;
    box(bx, 32, 18, 19, '#6f9a6a'); r(bx, 32, 18, 1, '#8fbf88'); box(bx + 2, 36, 14, 8, '#3a4a38'); r(bx + 4, 33.5, 10, 1, '#e8c22a');
    box(bx + 20, 42, 9, 9.5, '#8a7a5a'); for (let k = 0; k < 3; k++) r(bx + 20, 44 + k * 2.6, 9, 0.4, '#5a4a32');
    // Colour-coded collection bins at floor level.
    const cols = ['#3d7a45', '#2f6fa8', '#c9a227', '#a84a3d'];
    for (let i = 0, x = 3; i < 4 && x + 9 <= bx - 2; i++, x += 11) { box(x, 41, 9, 10.5, cols[i]); r(x - 0.5, 40, 10, 1.4, shade(cols[i], -0.25)); r(x + 3, 44, 3, 3, shade(cols[i], 0.35)); r(x + 1.5, fl, 1.2, 0.6, '#222'); r(x + 6.3, fl, 1.2, 0.6, '#222'); }
    // Truck bay roller door on the right.
    const dx = W - 26;
    if (dx > bx + 30) { r(dx, 26, 22, fl - 26, '#8a8f97'); for (let y = 27; y < fl; y += 1.6) r(dx, y, 22, 0.4, '#6f747c'); r(dx, 26, 22, 1, '#e8c22a'); for (let x = dx; x < dx + 22; x += 4) r(x, 26, 2, 1, '#222'); }
    else { r(W - 9, 30, 6, fl - 30, '#8a8f97'); }
    r(W - 3, 6, 2, 8, '#3d7a45'); r(W - 2.6, 7, 1.2, 1.2, '#fff');                               // recycling sign
    // Long galvanised air ducts running along the ceiling, with seams, hangers and grilles.
    const duct = (y, h, col) => {
      r(0, y, W, h, col); r(0, y, W, 0.4, shade(col, 0.25)); r(0, y + h - 0.5, W, 0.5, shade(col, -0.3));
      for (let x = 5; x < W; x += 10) { r(x, y, 0.35, h, shade(col, -0.2)); r(x + 0.35, y, 0.2, h, shade(col, 0.2)); }   // seams
      for (let x = 9; x < W; x += 20) r(x, 2, 0.4, y - 2, '#4b4f57');                                                     // hangers
    };
    duct(3.2, 3.6, '#a7adb5');
    duct(7.6, 2.2, '#8f969f');
    for (let x = 14; x < W - 6; x += 24) { r(x, 6.8, 4, 1, '#5a6068'); for (let k = 0; k < 4; k++) r(x + 0.3 + k, 6.9, 0.5, 0.8, '#3a3f46'); }   // grilles
    r(W - 12, 6.8, 3, 8, '#a7adb5'); r(W - 12, 6.8, 0.4, 8, '#c4c9d0'); r(W - 12.6, 14.4, 4.2, 1, '#7c838c');          // a drop to the floor
    // Grime: drip streaks under the ducts, stains and scuffs on the walls, puddles and smears on the floor.
    const rn = o.rnd;
    for (let i = 0; i < 26; i++) { const x = rn.next() * W, y = 10 + rn.next() * 6, h = 2 + rn.next() * 7; r(x, y, 0.3 + rn.next() * 0.5, h, `rgba(70,62,40,${0.2 + rn.next() * 0.15})`); }
    for (let i = 0; i < 14; i++) { const x = rn.next() * (W - 8), y = 26 + rn.next() * (fl - 30); r(x, y, 3 + rn.next() * 6, 1.5 + rn.next() * 3, `rgba(80,72,50,${0.14 + rn.next() * 0.12})`); }
    r(0, fl - 3, W, 3, 'rgba(60,55,40,0.26)');                                                                    // dirt line along the skirting
    for (let i = 0; i < 9; i++) { const x = rn.next() * (W - 10); r(x, fl + 1.2, 4 + rn.next() * 8, 0.8 + rn.next() * 0.8, `rgba(20,22,18,${0.25 + rn.next() * 0.2})`); }
    for (let i = 0; i < 18; i++) r(rn.next() * W, fl - 0.4 - rn.next() * 0.6, 0.6, 0.5, ['#3d7a45', '#c9a227', '#7b7b7b', '#a84a3d'][i % 4]);   // stray bits of litter
  },
  garden(p, W, o) {
    const { r, circ } = p;
    r(0, 0, W, 2, '#5a5f69'); r(0, 0, W, 0.5, '#757b86');
    r(0, 2, W, 21.5, o.night ? '#1c2a40' : '#bfe6f7');
    for (let x = 0; x < W; x += 10) r(x, 2, 0.5, 19, 'rgba(255,255,255,0.45)');
    r(0, 20.5, W, 3, '#4f9a52'); r(0, 20.5, W, 0.5, '#6fbf6f'); r(0, 23.5, W, 2.5, '#6b4a2b'); r(0, 26, W, 2, '#2d3038');
    for (let x = 6; x < W - 4; x += 16) {
      r(x + 1.5, 13, 2, 7.5, '#6b4a2b'); r(x + 2, 13, 0.5, 7.5, '#8a6a4a');
      circ(x + 2.5, 9.5, 5, '#2f7a3a'); circ(x + 1, 8, 3, '#3f8f4a'); circ(x + 4.5, 7.5, 2.5, '#56aa5f'); circ(x + 2, 6, 1.5, '#6fc07a');
    }
    for (let x = 3; x < W; x += 3.5) { r(x, 20, 0.5, 1, '#3f8f4a'); circ(x + 0.25, 19.7, 0.7, o.rnd.pick(['#ff6b8b', '#ffd166', '#ffffff', '#c77dff'])); }
    if (W > 40) { r(W / 2 - 6, 18, 12, 1, '#8a6a4a'); r(W / 2 - 6, 16, 12, 0.5, '#8a6a4a'); r(W / 2 - 5, 19, 0.5, 2, '#555'); r(W / 2 + 4.5, 19, 0.5, 2, '#555'); }
  },
  battery(p, W) {
    const { r, box } = p;
    shell(p, W, '#4a5a50', { floor: '#2f3a33', wainscot: false, texture: false });
    for (let x = 1; x + 6 <= W; x += 8) { box(x, 5, 6, 19.5, '#2f4a37'); r(x + 2, 4, 2, 1, '#999'); r(x + 1, 6, 4, 0.5, '#9be37d'); r(x + 0.5, 23, 5, 0.5, '#1f3227'); }
  },
  metro(p, W) {
    const { r, box } = p;
    shell(p, W, '#e8e3d3', { floor: '#3c3c3c', wainscot: false, texture: false });
    for (let x = 0; x < W; x += 4) for (let y = 3.5; y < 14; y += 3) { r(x + 0.25, y + 0.25, 3.5, 2.5, (x + y) % 7 ? '#f2eee2' : '#d8d2bf'); }
    r(0, 14, W, 2, '#3d5a80'); r(0, 14, W, 0.5, '#5a7fb5');
    box(6, 4.5, 36, 6, '#1d3557'); r(8, 6.5, 22, 2, '#ffd166'); r(32, 6.5, 8, 2, '#ffffff');
    r(0, 16, W, 8.5, '#24282f'); r(0, 22, W, 0.5, '#999'); r(0, 23, W, 0.5, '#777');
    for (let x = 60; x < W - 10; x += 50) box(x, 3, 3, 13, '#9aa3ad');
  },
  spire(p, W, o) {
    const { r } = p;
    r(0, 0, W, 2, '#5a5f69');
    r(0, 2, W, 21.5, o.night ? 'rgba(30,45,80,0.85)' : 'rgba(190,228,255,0.75)');
    for (let x = 0; x < W; x += 8) { r(x, 2, 0.5, 21.5, '#dfe9f2'); r(x + 0.5, 2, 0.5, 21.5, '#a9bccc'); }
    r(0, 23.5, W, 2.5, '#9aa3ad'); r(0, 26, W, 2, '#2d3038');
    for (let x = 12; x < W - 8; x += 40) { r(x, 16, 1, 7.5, '#444'); r(x - 2, 13, 6, 3, '#666'); r(x + 3.5, 13.5, 1.5, 2, '#9fd0f5'); }
    r(0, 18, W, 0.5, '#c0c8d0');
  },
  substation(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#8f949a', { floor: '#4a4d52', wainscot: false });
    // Cable trays along the ceiling with drops to the gear.
    r(0, 3.2, W, 1, '#5d6269'); r(0, 3.2, W, 0.3, '#868c94');
    for (let x = 2; x < W; x += 3) r(x, 3.5, 1.5, 0.4, '#2b2b2b');
    // Two oil-filled transformers with cooling fins and porcelain bushings.
    for (const tx of [3, 21]) {
      if (tx + 16 > W) break;
      box(tx, 10, 14, 14.5, '#6f7a5a');
      for (let f = tx + 1; f < tx + 14; f += 2) r(f, 11, 0.8, 12.5, '#5a6448');
      for (const bx of [tx + 3, tx + 7, tx + 11]) { r(bx, 6.5, 1.2, 3.5, '#d9d2c3'); r(bx - 0.3, 7.5, 1.8, 0.4, '#b5ad9c'); r(bx - 0.3, 8.7, 1.8, 0.4, '#b5ad9c'); r(bx + 0.3, 4.4, 0.5, 2.1, '#333'); }
      r(tx + 1, 22, 12, 0.6, '#3c4230');
    }
    // Switchgear cabinets with indicator lamps.
    for (let x = 40; x + 7 <= W - 1; x += 8) {
      box(x, 6, 7, 18.5, '#c7ccd1');
      r(x + 0.5, 7, 6, 4, '#aab0b7'); r(x + 1, 8, 2, 1.2, '#222'); r(x + 3.8, 8, 2, 1.2, '#222');
      circ(x + 1.6, 13, 0.6, o.lit ? '#59e37d' : '#2e6b3c'); circ(x + 3.5, 13, 0.6, '#e3c259'); circ(x + 5.4, 13, 0.6, o.lit ? '#59e37d' : '#2e6b3c');
      r(x + 3.2, 15, 0.5, 8, '#8d939a'); r(x + 5.6, 17, 0.6, 2.5, '#555');
    }
    // High-voltage warning sign and hazard striping at the floor edge.
    const sx = Math.min(W - 8, 37.5);
    r(sx - 2.2, 14.5, 4.4, 4, '#f2c230'); r(sx - 1.5, 15.2, 3, 0.4, '#111'); r(sx - 0.25, 15.6, 0.5, 2, '#111'); r(sx - 0.25, 18, 0.5, 0.4, '#111');
    for (let x = 0; x < W; x += 2) r(x, 24.5, 1, 0.6, x % 4 ? '#111' : '#f2c230');
  },
  pump(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#7d8f9c', { floor: '#3e4a52', wainscot: false });
    const pipe = (x, y, w, h, c = '#2f78b7') => { r(x, y, w, h, c); if (w > h) { r(x, y, w, 0.5, shade(c, 0.35)); r(x, y + h - 0.4, w, 0.4, shade(c, -0.35)); } else { r(x, y, 0.5, h, shade(c, 0.35)); r(x + w - 0.4, y, 0.4, h, shade(c, -0.35)); } };
    const valve = (x, y) => { circ(x, y, 1.3, '#c0392b'); circ(x, y, 0.5, '#7a1f16'); };
    // Main headers across the ceiling and risers that climb through the slab.
    pipe(0, 3.6, W, 2.4);
    pipe(0, 6.8, W, 1.4, '#7aa64a');                                    // treated-water return
    for (const x of [3, W - 5]) { pipe(x, 0, 2.2, 22); r(x - 0.5, 10, 3.2, 1, '#9aa3ad'); }
    for (let x = 12; x < W - 8; x += 22) valve(x, 4.8);
    // Two larger duty pumps on plinths: finned motor, coupling guard, volute casing and gauges.
    for (const px of [8, 30]) {
      if (px + 21 > W - 6) break;
      box(px - 1.5, 21, 21, 3.5, '#9aa3ad');
      box(px, 12.5, 9, 8.5, '#3d6fa1');
      for (let f = px + 0.6; f < px + 9; f += 1.3) r(f, 13, 0.55, 7.6, '#2f5a85');
      box(px - 0.8, 14, 0.8, 5.5, '#2a4c70');
      box(px + 9, 14.5, 2.6, 5, '#e3a72f');
      circ(px + 15.5, 16.8, 4.4, '#3d6fa1'); circ(px + 15.5, 16.8, 3.2, '#4a7fb3'); circ(px + 15.5, 16.8, 1.6, '#2a4c70');
      pipe(px + 14.6, 6.4, 1.9, 6.2);
      circ(px + 15.5, 10, 1.3, '#e8e8e8'); r(px + 15.4, 9.2, 0.3, 0.9, '#c0392b');
      pipe(px + 19.5, 17.5, 2.5, 1.6);
    }
    // Plant equipment filling the right-hand side.
    const ex = 52;
    if (W >= 90) {
      // Plate heat exchanger with its frame and connections.
      box(ex, 9, 7.5, 15.5, '#b8c0c8');
      for (let k = ex + 1; k < ex + 7; k += 0.9) r(k, 10, 0.4, 13.5, '#8e979f');
      r(ex - 0.5, 8.5, 8.5, 1, '#5a636b'); r(ex - 0.5, 23.5, 8.5, 1, '#5a636b');
      pipe(ex + 1.5, 6, 1.6, 3); pipe(ex + 4.5, 8.2, 1.6, 0.8, '#7aa64a');
      // Twin filtration vessels and a brine tank for the softener.
      for (const vx of [ex + 10, ex + 15.5]) { box(vx, 9.5, 4.5, 15, '#3f8fc4'); circ(vx + 2.25, 9.6, 2.25, '#3f8fc4'); r(vx + 0.8, 12, 0.5, 9, '#6fb2ea'); pipe(vx + 1.6, 6, 1.3, 2); circ(vx + 2.25, 15, 0.9, '#e8e8e8'); }
      box(ex + 21, 16, 5, 8.5, '#e8e8e8'); r(ex + 21, 16, 5, 1, '#c9cfd4');
      // Red expansion vessel.
      box(ex + 26.5, 12, 5, 12.5, '#c0392b'); circ(ex + 29, 12.2, 2.5, '#c0392b'); r(ex + 27.2, 14, 0.6, 9, '#e0675b'); pipe(ex + 28.4, 6, 1.2, 4);
    }
    // Control panel with a status screen, and a floor grating.
    const cx = W >= 90 ? W - 11 : W - 9;
    box(cx, 9, 6, 11, '#d6dade'); r(cx + 1, 10, 4, 2.5, o.lit ? '#1f6b45' : '#24332b'); if (o.lit) r(cx + 1.4, 10.6, 2.4, 0.4, '#9be37d');
    for (let k = 0; k < 3; k++) circ(cx + 1.5 + k * 1.5, 14.5, 0.5, ['#59e37d', '#e3c259', '#59e37d'][k]);
    r(cx + 2.7, 5.2, 0.6, 3.8, '#555');
    for (let x = 12; x < W - 14; x += 2) r(x, 24.6, 1.2, 0.35, '#2b3238');
  },
  telecom(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#b9bdd0', { floor: '#4a4e5e', wainscot: false });
    // Fibre and carrier lines dropping in from the slab onto a ladder tray.
    r(0, 3.2, W, 1.2, '#5d6170'); for (let x = 1; x < W; x += 2.5) r(x, 3.2, 0.5, 1.2, '#7c8192');
    const fibre = ['#f2c230', '#3fa7d6', '#e8643c', '#7bc96f'];
    fibre.forEach((c, k) => { r(4 + k * 1.1, 0, 0.6, 4.4, c); r(4 + k * 1.1, 4.4, 0.6, 2.5, c); });
    // Carrier demarcation boxes on the wall, one per provider.
    for (let k = 0; k < 3; k++) { const x = 3 + k * 5; box(x, 8, 4, 5, ['#d9d2c3', '#c8d6e8', '#e4d4e8'][k]); r(x + 0.6, 8.8, 2.8, 0.5, '#555'); circ(x + 2, 11.5, 0.5, o.lit ? '#59e37d' : '#2e6b3c'); r(x + 1.8, 7, 0.4, 1, fibre[k]); }
    // Patch racks with port lights, centred between the carrier boxes and the UPS: two, or three once upgraded.
    for (const x of telecomRacks(W, o.look2 ? 3 : 2)) {
      box(x, 5, 8, 19.5, '#20232c');
      for (let y = 6.5; y < 22; y += 2.2) { r(x + 0.8, y, 6.4, 1.4, '#30343f'); for (let k = 0; k < 5; k++) r(x + 1.2 + k * 1.25, y + 0.45, 0.5, 0.5, o.lit && (k + y) % 3 < 2 ? '#7bf0a0' : '#2b5a3a'); }
      r(x + 3.5, 4.4, 1, 0.6, '#f2c230');
    }
    // UPS cabinet keeping the network up through brief power cuts.
    const ux = W - 10;
    box(ux, 10, 8, 14.5, '#3a3f4c'); r(ux + 1, 11.5, 6, 2.5, o.lit ? '#1f6b45' : '#24332b'); if (o.lit) r(ux + 1.5, 12.3, 3, 0.4, '#9be37d');
    for (let y = 16; y < 23; y += 1.4) r(ux + 1, y, 6, 0.5, '#2a2e38');
  },
  // Parking ramp seen head-on: the left lane climbs away (up), the right lane drops away (down).
  // The street-level ramp (B1) also has a barrier gate and pay station on its up lane.
  ramp(p, W, o) {
    const { r, box, c, S } = p;
    shell(p, W, '#9a9488', { floor: '#5a564e', wainscot: false, texture: false });
    const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x * S, y * S) : c.moveTo(x * S, y * S))); c.closePath(); c.fill(); };
    const grad = (x0, y0, x1, y1, stops) => { const g = c.createLinearGradient(x0 * S, y0 * S, x1 * S, y1 * S); for (const [k, col] of stops) g.addColorStop(k, col); return g; };
    const mid = W / 2, yb = 24.5, top = 3.5;
    // Two dark portals with a concrete pier between them.
    poly([[3, top], [mid - 4, top], [mid - 4, yb], [3, yb]], '#2a2b2f');
    poly([[mid + 4, top], [W - 3, top], [W - 3, yb], [mid + 4, yb]], '#1c1d21');
    // The ramps form a helix: each lane sweeps round a curve, turning one way on this level and the other on the
    // next, so a stack of ramps reads as one continuous spiral.
    const lc = (3 + mid - 4) / 2, rc = (mid + 4 + W - 3) / 2, lw = mid - 7;   // lane centres and portal width
    const turn = o.turn ? -1 : 1;
    const band = (cx, dir, col0, col1, rising) => {
      // The deck curls round and out through the side wall: up toward the next level, or down to the one below.
      const x0 = cx - lw / 2, x1 = cx + lw / 2, xe = dir > 0 ? x1 : x0, xs = dir > 0 ? x0 : x1;
      const yExit = rising ? 9.5 : 18.5, gap = rising ? 4.5 : 3.5;
      // Light (or darkness) beyond the turn, glimpsed where the deck leaves the portal.
      c.fillStyle = grad(xs, 0, xe, 0, [[0, 'rgba(0,0,0,0)'], [1, rising ? (o.night ? 'rgba(80,110,170,0.6)' : 'rgba(235,242,248,0.85)') : 'rgba(0,0,0,0.8)']]);
      c.fillRect(Math.min(x0, x1) * S, (yExit - 3) * S, lw * S, (gap + 3) * S);
      c.fillStyle = grad(xs, 0, xe, 0, [[0, col0], [1, col1]]);
      c.beginPath();
      c.moveTo(xs * S, yb * S); c.lineTo(xe * S, yb * S); c.lineTo(xe * S, (yExit + gap) * S);
      c.quadraticCurveTo((cx + dir * lw * 0.05) * S, (rising ? yExit + gap + 1 : yb - 1) * S, xs * S, (yb - 0.5) * S);
      c.closePath(); c.fill();
      // Raised concrete parapet along the outside of the curve.
      c.fillStyle = '#b9b3a6';
      c.beginPath();
      c.moveTo(xs * S, (yb - 0.5) * S);
      c.quadraticCurveTo((cx + dir * lw * 0.05) * S, (rising ? yExit + gap + 1 : yb - 1) * S, xe * S, (yExit + gap) * S);
      c.lineTo(xe * S, (yExit + gap - 1.6) * S);
      c.quadraticCurveTo((cx + dir * lw * 0.05) * S, (rising ? yExit + gap - 0.6 : yb - 2.6) * S, xs * S, (yb - 2.1) * S);
      c.closePath(); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.beginPath();
      c.moveTo(xs * S, (yb - 0.5) * S);
      c.quadraticCurveTo((cx + dir * lw * 0.05) * S, (rising ? yExit + gap + 1 : yb - 1) * S, xe * S, (yExit + gap) * S);
      c.lineTo(xe * S, (yExit + gap + 0.4) * S);
      c.quadraticCurveTo((cx + dir * lw * 0.05) * S, (rising ? yExit + gap + 1.4 : yb - 0.6) * S, xs * S, (yb - 0.1) * S);
      c.closePath(); c.fill();
      // Dashed yellow centre line following the turn.
      c.setLineDash([1.2 * S, 1 * S]); c.lineWidth = 0.5 * S; c.strokeStyle = '#f2c230';
      c.beginPath(); c.moveTo((cx - dir * lw * 0.15) * S, yb * S);
      c.quadraticCurveTo((cx + dir * lw * 0.2) * S, (rising ? yb - 2 : yb - 0.5) * S, xe * S, (yExit + gap + (rising ? 4 : 2)) * S);
      c.stroke(); c.setLineDash([]);
    };
    const descend = (cx, dir) => {
      // The down deck sweeps in from the turn above on one side and dives across to the level below.
      const x0 = cx - lw / 2, x1 = cx + lw / 2, xe = dir > 0 ? x1 : x0, xs = dir > 0 ? x0 : x1;
      const yS = 10.5, k = cx + dir * lw * 0.1;
      // Deck surface (top face), lit near the top and falling into shadow.
      c.fillStyle = grad(xs, 0, xe, 0, [[0, '#8a857b'], [1, '#2a2a2d']]);
      c.beginPath(); c.moveTo(xs * S, yS * S); c.quadraticCurveTo(k * S, (yS + 2) * S, xe * S, (yb - 3) * S);
      c.lineTo(xe * S, yb * S); c.quadraticCurveTo(k * S, (yS + 7) * S, xs * S, (yS + 4.5) * S); c.closePath(); c.fill();
      // Slab edge and parapet along the top of the deck.
      c.fillStyle = '#b9b3a6';
      c.beginPath(); c.moveTo(xs * S, (yS - 1.6) * S); c.quadraticCurveTo(k * S, (yS + 0.4) * S, xe * S, (yb - 4.6) * S);
      c.lineTo(xe * S, (yb - 3) * S); c.quadraticCurveTo(k * S, (yS + 2) * S, xs * S, yS * S); c.closePath(); c.fill();
      c.fillStyle = '#55524b';
      c.beginPath(); c.moveTo(xs * S, (yS + 4.5) * S); c.quadraticCurveTo(k * S, (yS + 7) * S, xe * S, yb * S);
      c.lineTo(xs * S, yb * S); c.closePath(); c.fill();
      c.setLineDash([1.2 * S, 1 * S]); c.lineWidth = 0.5 * S; c.strokeStyle = '#f2c230';
      c.beginPath(); c.moveTo(xs * S, (yS + 2.3) * S); c.quadraticCurveTo(k * S, (yS + 4.5) * S, xe * S, (yb - 1.5) * S); c.stroke(); c.setLineDash([]);
    };
    // Underside of the turn above: a curved concrete soffit sweeping across the top of each portal.
    const soffit = (cx, dir) => {
      const x0 = cx - lw / 2, x1 = cx + lw / 2;
      c.fillStyle = '#4a4b50';
      c.beginPath(); c.moveTo(x0 * S, (top + 0.5) * S); c.lineTo(x1 * S, (top + 0.5) * S);
      c.lineTo(x1 * S, (dir > 0 ? top + 2 : top + 6.5) * S);
      c.quadraticCurveTo(cx * S, (top + 7) * S, x0 * S, (dir > 0 ? top + 6.5 : top + 2) * S);
      c.fill();
      c.fillStyle = '#6a6b70';
      c.beginPath(); c.moveTo(x1 * S, (dir > 0 ? top + 2 : top + 6.5) * S); c.quadraticCurveTo(cx * S, (top + 7) * S, x0 * S, (dir > 0 ? top + 6.5 : top + 2) * S);
      c.lineTo(x0 * S, (dir > 0 ? top + 7.3 : top + 2.8) * S); c.quadraticCurveTo(cx * S, (top + 7.8) * S, x1 * S, (dir > 0 ? top + 2.8 : top + 7.3) * S); c.fill();
    };
    // UP lane: rises round the curve toward daylight.
    poly([[lc - lw / 2, top], [lc + lw / 2, top], [lc + lw / 2, yb], [lc - lw / 2, yb]], '#2f3034');
    band(lc, turn, '#77736b', '#aaa497', true);
    soffit(lc, turn);
    poly([[lc, yb - 6.5], [lc - 2.4, yb - 3.4], [lc + 2.4, yb - 3.4]], '#f2c230');
    r(lc - 0.8, yb - 3.4, 1.6, 2.2, '#f2c230');
    // DOWN lane: curls the other way, down into the dark.
    poly([[rc - lw / 2, top], [rc + lw / 2, top], [rc + lw / 2, yb], [rc - lw / 2, yb]], '#1b1c20');
    descend(rc, -turn);
    soffit(rc, -turn);
    if (o.lit) for (const x of [rc - 4, rc + 4]) r(x - 0.6, 11.4, 1.2, 0.5, '#ffe7a3');
    poly([[rc, yb - 1.2], [rc - 2.4, yb - 4.3], [rc + 2.4, yb - 4.3]], '#f2c230');
    r(rc - 0.8, yb - 6.5, 1.6, 2.2, '#f2c230');
    // Central pier with hazard stripes and the P sign; UP / DOWN signs over each lane.
    box(mid - 4, top, 8, yb - top, '#b5afa3');
    for (let y = 15; y < yb; y += 2) r(mid - 4, y, 8, 1, y % 4 < 2 ? '#222' : '#f2c230');
    r(mid - 3, 5, 6, 5.5, '#2f6fe4'); r(mid - 1.4, 5.8, 0.9, 3.9, '#fff'); r(mid - 0.5, 5.8, 1.5, 0.8, '#fff'); r(mid - 0.5, 7.4, 1.5, 0.8, '#fff'); r(mid + 0.8, 6.2, 0.6, 1.4, '#fff');
    const sign = (x, label) => { box(x - 6, top + 0.6, 12, 3.4, '#1f2228'); c.fillStyle = '#f2f2f2'; c.font = `700 ${2.4 * S}px Inter, system-ui, sans-serif`; c.textAlign = 'center'; c.fillText(label, x * S, (top + 3.3) * S); c.textAlign = 'left'; };
    sign(lc, o.gate ? 'EXIT ↑' : 'UP ↑');
    sign(rc, 'DOWN ↓');
    if (o.gate) {
      // Barrier gate across the up lane, with a pay station beside it.
      box(5, 14, 2.4, yb - 14, '#e8c22a'); for (let y = 15; y < yb; y += 2) r(5, y, 2.4, 0.9, '#222');
      box(4.2, 13, 4, 2.2, '#3a3f4c'); r(5, 13.6, 1, 0.8, o.lit ? '#e3593d' : '#5a2a22');
      for (let k = 0; k < 10; k++) r(8 + k * ((mid - 14) / 10), 13.8, (mid - 14) / 10 + 0.1, 1.1, k % 2 ? '#ffffff' : '#d23b2e');
      r(mid - 7, 13.6, 1, 1.5, '#d23b2e');
      box(mid - 11, 16.5, 4.5, 8, '#c9ced6'); r(mid - 10.4, 17.4, 3.3, 2.2, o.lit ? '#2f5d8a' : '#24324a'); r(mid - 10, 20.5, 2.5, 0.6, '#333'); r(mid - 9.4, 22, 1.4, 0.8, '#f2c230');
      r(3, yb - 0.6, mid - 7, 0.6, '#d23b2e'); for (let x = 3; x < mid - 4; x += 3) r(x, yb - 0.6, 1.5, 0.6, '#fff');
    }
  },
  // Shuttle Stop: a covered bay in the garage with a parked shuttle bus, shelter, bench and timetable.
  shuttle(p, W, o) {
    const { r, box, circ } = p;
    shell(p, W, '#8f9aa3', { floor: '#4f555c', wainscot: false, texture: false });
    r(0, 23.6, W, 0.9, '#f2c230'); for (let x = 0; x < W; x += 4) r(x, 23.6, 2, 0.9, '#2b2b2b');                     // kerb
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
    const { r, box, circ, c, S } = p;
    shell(p, W, '#e9dcc4', { floor: '#8a6a4a' });
    // Warm wood wall panels behind the desk with a backlit RECEPTION sign.
    const dx = W * 0.25, dw = W * 0.5;
    r(dx - 2, 3, dw + 4, 12, '#7a5236'); for (let x = dx - 2; x < dx + dw + 2; x += 4) r(x, 3, 0.25, 12, '#5f3f29');
    r(dx + dw / 2 - 14, 4.5, 28, 4, '#2b2018');
    c.fillStyle = o.lit ? '#ffe2a8' : '#c9a96a'; c.font = `700 ${2.8 * S}px Georgia, serif`; c.textAlign = 'center'; c.fillText('RECEPTION', (dx + dw / 2) * S, 7.6 * S); c.textAlign = 'left';
    if (o.lit) r(dx + dw / 2 - 14, 8.5, 28, 0.6, 'rgba(255,220,150,0.35)');
    // Key-card rack and clocks.
    for (let i = 0; i < 3; i++) { circ(dx + 4 + i * 5, 11.5, 1.4, '#f4efe4'); r(dx + 4 + i * 5, 10.6, 0.2, 1, '#333'); }
    for (let x = dx + dw - 16; x < dx + dw - 3; x += 1.6) for (let y = 10.2; y < 13.5; y += 1.6) r(x, y, 1, 1, '#c9a24a');
    // The desk: dark wood front with brass trim and a cream marble top; a service bell.
    box(dx, 15.5, dw, 9, '#5a3a24'); r(dx, 15.5, dw, 1.2, '#efe6d6'); r(dx, 16.7, dw, 0.3, '#c9a24a'); r(dx, 23.6, dw, 0.4, '#c9a24a');
    for (let x = dx + 3; x < dx + dw - 2; x += 8) r(x, 18, 5, 5, '#6b4630');
    circ(dx + dw - 6, 15, 0.9, '#d4b04a'); r(dx + dw - 6.9, 15.2, 1.8, 0.3, '#8a6a2a');
    r(dx + 6, 13.4, 3, 2.1, '#2b2f38'); r(dx + 6.3, 13.6, 2.4, 1.5, o.lit ? '#8fd0ff' : '#3a4a5a');    // check-in screen
    // Lounge seating either side, a rug and tall plants.
    for (const lx of [3, W - 15]) { box(lx, 18, 12, 3.5, '#6f4e8a'); r(lx, 16, 12, 2, '#5d3f78'); r(lx + 1, 21.5, 0.6, 2.5, '#2b2018'); r(lx + 10.4, 21.5, 0.6, 2.5, '#2b2018'); }
    r(dx - 1, 24, dw + 2, 0.5, '#a33b3b');
    for (const px of [1.5, W - 3.5]) { box(px - 0.5, 19, 3, 5, '#8a5a3a'); circ(px + 1, 15, 3, '#3f8a4a'); circ(px + 0.2, 12.5, 2, '#4fa35a'); }
  },
  restroom(p, W) {
    const { r, box } = p;
    shell(p, W, '#e6eef1', { floor: '#9aa7ad', wainscot: false, texture: false });
    for (let y = 3; y < 23.5; y += 2) for (let x = (y % 4 ? 0 : 1); x < W; x += 2) r(x, y, 0.15, 2, '#cfdadf');
    for (let y = 3; y < 23.5; y += 2) r(0, y, W, 0.15, '#cfdadf');
    // A row of cubicles, then the vanity at the far end.
    const vx = W - 16;
    for (let x = 1; x + 6.5 <= vx - 1; x += 7) { box(x, 6, 6.5, 18, '#5f8fa6'); r(x + 5.2, 14, 0.8, 0.5, '#d9d9d9'); r(x, 6, 6.5, 0.4, '#86b2c7'); r(x + 0.5, 23.5, 5.5, 0.5, 'rgba(0,0,0,0.25)'); }
    if (vx + 14 <= W) {
      r(vx, 5, 14, 7, '#b9d7e8'); r(vx, 5, 14, 0.4, '#f4fbff'); r(vx + 2, 6, 3, 5, 'rgba(255,255,255,0.35)');
      box(vx, 15, 14, 2, '#e9e3d9'); r(vx + 2, 15.4, 3, 0.8, '#cfd8dc'); r(vx + 9, 15.4, 3, 0.8, '#cfd8dc');
      r(vx + 3.2, 13.5, 0.5, 1.6, '#aab'); r(vx + 10.2, 13.5, 0.5, 1.6, '#aab');
      box(vx + 1, 17, 12, 6.5, '#7d8f9c');
    }
    // Gender-neutral pictogram sign above the cubicles.
    r(1.5, 2.8, 2.5, 2.8, '#2b3a4a'); r(2.4, 3.2, 0.7, 0.7, '#fff'); r(2.2, 4, 1.1, 1.3, '#fff');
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
    const { r, c, S } = p;
    const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x * S, y * S) : c.moveTo(x * S, y * S))); c.closePath(); c.fill(); };
    const HH = o.HH || 42, yb = HH - 3.5, yt = yb - H, x0 = 3, x1 = W - 4;
    // Truss with brushed-steel cladding; flat comb sections at the bottom and on the upper landing.
    poly([[x0 + 1, yb + 1.5], [x1 + 2, yt + 3], [x1 + 2, yt + 7], [x0 + 4, yb + 1.5]], 'rgba(0,0,0,0.16)');
    poly([[0, yb], [x0, yb], [x1, yt], [W, yt], [W, yt + 3.5], [x1 + 1, yt + 3.5], [x0 + 3, yb + 0.5], [0, yb + 0.5]], '#8d98a5');
    poly([[0, yb - 1], [x0, yb - 1], [x1, yt - 1], [W, yt - 1], [W, yt], [x1, yt], [x0, yb], [0, yb]], '#2b2f3a');
    poly([[x0 + 3, yb + 0.5], [x1 + 1, yt + 3.5], [x1 + 1, yt + 4.2], [x0 + 3.8, yb + 0.5]], '#5d6672');
    // Glass balustrades and the black rubber handrail, rising halfway into the upper floor.
    poly([[0, yb - 1], [x0, yb - 1], [x1, yt - 1], [W, yt - 1], [W, yt - 7], [x1, yt - 7], [x0, yb - 7], [0, yb - 7]], 'rgba(185,220,240,0.3)');
    for (let i = 0; i < 80; i++) { const t = i / 80; r(x0 + t * (x1 - x0), yb - 7.6 - t * (yb - yt), (x1 - x0) / 80 + 0.2, 0.9, '#1d2026'); }
    r(0, yb - 7.6, x0 + 0.2, 0.9, '#1d2026'); r(x1, yt - 7.6, W - x1, 0.9, '#1d2026');
    r(0, yb - 7.6, 1.2, 7, '#1d2026'); r(W - 1.2, yt - 7.6, 1.2, 7, '#1d2026');
    for (let i = 0; i < 80; i++) { const t = i / 80; r(x0 + t * (x1 - x0), yb - 6.6 - t * (yb - yt), (x1 - x0) / 80 + 0.2, 0.3, 'rgba(220,240,255,0.7)'); }
  },

};
ROOM_ART.officelg = ROOM_ART.office;

function chandelier2(p, x, lit) {
  const { r } = p;
  r(x, 2, 0.5, 7, '#caa54a');
  for (const [yy, ww] of [[9, 10], [11.5, 14], [14, 8]]) { r(x - ww / 2, yy, ww, 0.8, '#caa54a'); for (let k = -ww / 2; k <= ww / 2; k += 2) { r(x + k, yy + 0.8, 0.4, 1.2, '#fff6cf'); } }
  if (lit) { r(x - 9, 9, 18, 7, 'rgba(255,220,140,0.22)'); r(x - 6, 16, 12, 3, 'rgba(255,220,140,0.15)'); }
}

function chandelier(p, x, lit) {
  const { r } = p;
  r(x, 2, 0.5, 3, '#caa54a'); r(x - 4, 5, 9, 1, '#caa54a'); r(x - 3, 6, 7, 0.5, '#a8862f');
  for (let k = -4; k <= 4; k += 2) { r(x + k, 4, 0.5, 1, '#fff6cf'); if (lit) r(x + k - 0.5, 3.5, 1.5, 0.5, 'rgba(255,240,180,0.8)'); }
  if (lit) r(x - 5, 6.5, 11, 2, 'rgba(255,215,120,0.3)');
}

function hotelRoom(p, W, o, size) {
  const { r, box } = p;
  const wall = size === 3 ? '#efe2f6' : size === 2 ? '#e8e0f3' : '#ebe6f2';
  shell(p, W, wall, { floor: size === 3 ? '#6b4f8a' : '#8f7fae' });
  if (size === 3) chandelier(p, W / 2, o.lit);
  windows(p, W, o.night, 40, 5, 8, size === 1 ? 18 : 24);
  const bed = (x, w) => {
    box(x, 15.5, 2, 9, '#6b4f3a'); box(x + 2, 18, w, 4.5, '#ffffff'); r(x + 2, 18, w, 0.5, '#e4e4f0');
    r(x + 2.5, 22.5, 0.5, 2, '#6b4f3a'); r(x + w + 1, 22.5, 0.5, 2, '#6b4f3a');
    r(x + 3, 16.5, 5, 1.5, '#f4f4fa'); r(x + 3, 16.5, 5, 0.5, '#ffffff');
    r(x + 9, 18, w - 7, 3.5, size === 3 ? '#a77fd0' : '#7d9bd0'); r(x + 9, 18, w - 7, 0.5, shade(size === 3 ? '#a77fd0' : '#7d9bd0', 0.3));
  };
  if (size === 1) { bed(3, 18); box(W - 7, 19.5, 5, 5, '#8a6a4a'); r(W - 6, 15.5, 3, 3.5, o.lit ? '#ffe08a' : '#d8c8a0'); r(W - 4.75, 19, 0.5, 0.5, '#555'); }
  else if (size === 2) { bed(2, 16); bed(W - 22, 16); box(21.5, 19.5, 4, 5, '#8a6a4a'); r(22, 16, 3, 3, o.lit ? '#ffe08a' : '#d8c8a0'); }
  else {
    bed(3, 24); box(34, 18.5, 16, 6, '#5d4a7a'); box(34, 16, 16, 2.5, '#4d3a6a'); r(36, 19.5, 4, 2, '#c9b6e4');
    box(W - 24, 13.5, 10, 7, '#20232b'); r(W - 23.5, 14, 9, 6, o.lit ? '#6fb7e6' : '#303846'); plant(p, W - 8, 24.5, true);
  }
}

// ---------- public API ----------
// Left edges of the telecom room's server racks (8 wide, 2 apart), centred in the space between the
// carrier boxes on the left and the UPS cabinet on the right.
export function telecomRacks(W, n) {
  const lo = 19, hi = W - 11, span = n * 8 + (n - 1) * 2, x0 = lo + Math.max(0, (hi - lo - span) / 2);
  return Array.from({ length: n }, (_, i) => x0 + i * 10).filter((x) => x + 8 <= hi + 0.01);
}

export function roomSprite(e, night, lit) {
  const variant = e.look ?? e.id % 3;
  const leased = !!e.leased || !['office', 'officelg', 'cowork', 'apartment', 'condo', 'datacenter'].includes(e.type);
  const gate = e.type === 'ramp' && e.floor === -1;   // the street-level ramp has the barrier gate
  // Stairs and escalators are 1.5 floors tall (up to the landing above, railing halfway into that floor),
  // mirrored on alternate floors so stacked flights zigzag like a real stairwell.
  const flight = e.type === 'stairs' || e.type === 'escalator';
  const flip = flight && Math.abs(e.floor) % 2 === 1;
  const turn = e.type === 'ramp' && Math.abs(e.floor) % 2 === 0;   // stacked ramps alternate their curve, forming a spiral
  // Level 2+ shuttle stops get a second shelter; an upgraded telecom room a third server rack.
  const look2 = (e.type === 'shuttle' || e.type === 'telecom') && (e.upgrades ?? (e.upgraded ? 1 : 0)) >= 1;
  const key = `${e.type}|${e.w}|${night ? 1 : 0}|${lit ? 1 : 0}|${leased ? 1 : 0}|${variant}${gate ? '|gate' : ''}${flip ? '|flip' : ''}${turn ? '|turn' : ''}${look2 ? '|l2' : ''}`;
  let c = cache.get(key);
  if (c) return c;
  const W = e.w * U;
  const HH = flight ? H * 1.5 : ((e.top ?? e.floor) - e.floor + 1) * H;
  c = makeCanvas(Math.ceil(W * SCALE), Math.ceil(HH * SCALE));
  const ctx = c.getContext('2d');
  if (flip) { ctx.translate(W * SCALE, 0); ctx.scale(-1, 1); }
  const paint = ROOM_ART[e.type];
  const p = painter(ctx, SCALE);
  if (paint) paint(p, W, { night, lit, leased, gate, turn, look2, HH, look: variant, rnd: new Rng(variant * 7919 + e.type.length * 31 + 1) });
  else shell(p, W, '#cccccc');
  if (ROOM_SIGNS[e.type]) drawRoomSign(ctx, W, ROOM_SIGNS[e.type], lit);   // named venues get a sign on the wall
  if (!OPEN_AIR.has(e.type)) finish(ctx, W, HH, { night, lit, seed: variant + e.type.length });
  if (cache.size > 260) cache.delete(cache.keys().next().value);   // sprites are bigger at the finer density
  cache.set(key, c);
  return c;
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

const OPEN_AIR = new Set(['garden', 'spire', 'solar', 'stairs', 'escalator']);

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
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const l = 0.3 * r + 0.59 * g + 0.11 * b;
    n = (n * 1664525 + 1013904223) >>> 0;
    const grain = ((n >>> 24) / 255 - 0.5) * 9;
    d[i] = Math.max(0, Math.min(255, l + (r - l) * 0.78 + grain + 3));
    d[i + 1] = Math.max(0, Math.min(255, l + (g - l) * 0.78 + grain + 1));
    d[i + 2] = Math.max(0, Math.min(255, l + (b - l) * 0.78 + grain - 2));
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
function personColors(kind, id) {
  const skin = SKIN[id % SKIN.length], hair = HAIR[(id >> 2) % HAIR.length];
  let top, bottom, accent = null;
  switch (kind) {
    case 'worker': top = SUITS[id % SUITS.length]; bottom = top; accent = 'shirt'; break;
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
export function drawShuttleBus(ctx, bx, y, bw, line, color, lit) {
  const R = (x, yy, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y + yy, w, h); };
  R(bx, 9.5, bw, 12.5, color); R(bx, 9.5, bw, 0.8, shade(color, 0.3)); R(bx, 18.5, bw, 1.2, '#f2f2f2'); R(bx, 21, bw, 1, shade(color, -0.3));
  for (let x = bx + 3; x + 7 < bx + bw - 10; x += 9) { R(x, 11.5, 7, 5, lit ? '#d9efff' : '#8fb6c9'); R(x, 11.5, 7, 0.5, 'rgba(255,255,255,0.6)'); }
  R(bx + bw - 10, 11, 8, 10.5, shade(color, -0.25)); R(bx + bw - 9.5, 11.5, 3.3, 9.5, lit ? '#bfe6f2' : '#6f9aa8'); R(bx + bw - 5.7, 11.5, 3.3, 9.5, lit ? '#bfe6f2' : '#6f9aa8');
  R(bx + bw - 2, 12, 2, 4, shade(color, -0.25)); R(bx + bw - 1, 19, 1, 1.2, '#ffe7a3'); R(bx, 19, 1, 1.2, '#ff5a4f');
  R(bx + 4, 10, 14, 1.6, '#1d2a33');
  ctx.fillStyle = '#f2c230'; ctx.font = '700 1.5px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(`LINE ${line}`, bx + 11, y + 11.3); ctx.textAlign = 'left';
  for (const wx of [bx + 10, bx + bw - 16]) {
    ctx.fillStyle = '#1d1f24'; ctx.beginPath(); ctx.arc(wx, y + 22.2, 2.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#8a8f97'; ctx.beginPath(); ctx.arc(wx, y + 22.2, 1, 0, 7); ctx.fill();
  }
}

// Someone seated on a chair facing sideways. `sip` raises a hand to the mouth (cafés, restaurants);
// 'type0'/'type1' puts the forearms on the desk with the hands tapping (offices).
export function drawSeated(ctx, x, y, kind, id, sip = false, facing = 1) {
  const { skin, hair, top, bottom } = personColors(kind, id);
  const f = (c, a, b, w, h) => { ctx.fillStyle = c; ctx.fillRect(facing > 0 ? x + a : x - a - w, y + b, w, h); };
  f('#3a2a20', -1.6, -5.2, 3.6, 0.7); f('#3a2a20', -1.6, -9.5, 0.6, 4.3); f('#2a1e16', -1.2, -4.5, 0.4, 4.5);   // chair
  f(bottom, -0.6, -5.8, 3.4, 1.2);                       // thighs
  f(shade(bottom, -0.2), 2.2, -5, 1.1, 4.6); f('#151515', 2.1, -0.45, 1.6, 0.45);   // shins and shoes
  f(top, -0.8, -10.4, 3, 4.8); f(shade(top, -0.25), 1.8, -10.2, 0.4, 4.4);         // torso
  if (sip === 'type0' || sip === 'type1') {
    const up = sip === 'type1' ? 0.4 : 0;
    f(shade(top, -0.3), 1.8, -8.4, 2.6, 0.7); f(skin, 4.3, -8.6 - up, 0.8, 0.55); f(shade(skin, -0.15), 3.6, -8.4 + up * 0.5 - 0.4, 0.6, 0.5);
  } else if (sip) { f(shade(top, -0.3), 2.1, -11.2, 0.6, 2.4); f(skin, 2.2, -12.2, 0.6, 0.8); f('#f5f5f5', 2.6, -12.6, 0.8, 1); }
  else { f(shade(top, -0.3), 2, -9.6, 0.6, 2.8); f(skin, 2.2, -7, 1.2, 0.6); }
  f(shade(skin, -0.12), 0.3, -11.1, 0.8, 0.8);
  f(skin, -0.4, -13.8, 2.1, 2.8); f(hair, -0.5, -14.1, 2.3, 0.85); f('#2a1f1a', 1.1, -12.6, 0.3, 0.3);
}

export function drawPerson(ctx, x, y, kind, id, stress, frame) {
  const { skin, hair, top, bottom, accent } = personColors(kind, id);
  const skirt = (kind === 'resident' || kind === 'guest' || kind === 'visitor') && id % 5 === 0;
  const X = x - 1.75;
  const f = (c, a, b, w, h) => { ctx.fillStyle = c; ctx.fillRect(X + a, y + b, w, h); };
  const topD = shade(top, -0.28), topL = shade(top, 0.12);
  // legs and shoes
  const spread = frame ? 0.45 : 0;
  if (skirt) { f(bottom, 0.45, -7, 2.6, 3.2); f(shade(bottom, -0.25), 2.55, -7, 0.5, 3.2); f(skin, 0.9 - spread, -3.8, 0.75, 3.3); f(skin, 1.85 + spread, -3.8, 0.75, 3.3); }
  else { f(bottom, 0.55 - spread, -7, 1.15, 6.6); f(shade(bottom, -0.22), 1.85 + spread, -7, 1.15, 6.6); f(shade(bottom, 0.1), 0.55 - spread, -7, 0.3, 6.6); }
  f('#151515', 0.35 - spread, -0.45, 1.5, 0.45); f('#151515', 1.75 + spread, -0.45, 1.5, 0.45);
  // torso with shoulders, shading and role details
  f(top, 0.15, -11.6, 3.2, 4.9); f(topL, 0.15, -11.6, 3.2, 0.3); f(topD, 2.85, -11.4, 0.5, 4.7);
  f(shade(top, -0.1), 0.45, -7.1, 2.6, 0.45);
  if (accent === 'shirt') { f('#e9ebee', 1.35, -11.6, 0.8, 1.6); f(kind === 'vip' ? '#b08a2a' : '#7a2a2a', 1.6, -11.3, 0.3, 2.4); }
  if (kind === 'housekeeper') f('#ffffff', 0.6, -9.5, 2.3, 3);
  if (accent === 'apron') { f('#c9a77a', 0.5, -10.4, 2.4, 6.5); f('#8a6a4a', 0.5, -10.4, 2.4, 0.3); }
  if (accent === 'vest') { f('#1c1c20', 0.15, -11.4, 0.9, 4.5); f('#1c1c20', 2.4, -11.4, 0.9, 4.5); f('#7a1f1f', 1.5, -11.5, 0.5, 0.4); }
  if (kind === 'mechanic') f('#e0b14a', 0.15, -9.2, 3.2, 0.35);
  if (kind === 'security') { f('#c9a227', 0.7, -10.6, 0.5, 0.4); f('#111', 0.15, -7.4, 3.2, 0.35); }
  // arms (swing while walking) and hands
  const sw = frame ? 0.5 : 0;
  f(topD, -0.4, -11.3 + sw, 0.6, 4.1); f(skin, -0.4, -7.3 + sw, 0.6, 0.7);
  f(shade(top, -0.38), 3.3, -11.3 - sw, 0.6, 4.1); f(shade(skin, -0.15), 3.3, -7.3 - sw, 0.6, 0.7);
  // neck, head, hair, eyes
  f(shade(skin, -0.12), 1.35, -12.3, 0.8, 0.8);
  f(skin, 0.7, -15, 2.1, 2.8); f(shade(skin, -0.18), 2.5, -14.8, 0.3, 2.5);
  const longHair = (id >> 4) % 3 === 0, bald = kind === 'worker' && id % 11 === 0;
  if (!bald) { f(hair, 0.6, -15.3, 2.3, 0.85); f(hair, 0.55, -14.6, 0.35, longHair ? 2.6 : 1.1); f(hair, 2.6, -14.6, 0.35, longHair ? 2.6 : 0.8); }
  f('#2a1f1a', 1.15, -13.75, 0.3, 0.3); f('#2a1f1a', 2.05, -13.75, 0.3, 0.3);
  f(shade(skin, -0.25), 1.5, -12.75, 0.6, 0.2);
  if (kind === 'security') { f('#1b2330', 0.45, -15.6, 2.6, 0.8); f('#1b2330', 0.3, -14.9, 3.1, 0.3); }
  if (kind === 'vip') { f('#111', 0.95, -13.95, 1.6, 0.5); }
  if (stress > 60) { f('#e04848', 1.45, -17.6, 0.6, 1.3); f('#e04848', 1.45, -16, 0.6, 0.5); }
}

// Dirt texture for the underground (also painted at double density).
let dirt = null;
export function dirtPattern(ctx) {
  if (dirt) return dirt;
  const c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  g.fillStyle = '#4a3a2a'; g.fillRect(0, 0, 64, 64);
  const r = new Rng(5);
  for (let i = 0; i < 160; i++) { g.fillStyle = r.pick(['#5a4632', '#3e3022', '#6a5640', '#352a1e']); g.fillRect(r.int(0, 63), r.int(0, 63), r.int(1, 4), r.int(1, 2)); }
  for (let i = 0; i < 10; i++) { const x = r.int(0, 58), y = r.int(0, 59); g.fillStyle = '#6a6258'; g.fillRect(x, y, 5, 3); g.fillStyle = '#958c80'; g.fillRect(x + 1, y, 3, 1); g.fillStyle = '#4d463e'; g.fillRect(x, y + 2, 5, 1); }
  dirt = ctx.createPattern(c, 'repeat');
  if (dirt.setTransform && typeof DOMMatrix !== 'undefined') dirt.setTransform(new DOMMatrix().scale(0.5));
  return dirt;
}

// A parked car seen from behind (rear bumper view): body, rear glass, tail lights, plate, tyres.
const CAR_COLORS = ['#b8bcc2', '#2b2f36', '#7a1f24', '#f2f2f0', '#1f3a5f', '#5a5f66', '#8a6a3a', '#2f4a3a', '#c9c3b5'];
export function drawCarRear(ctx, cx, floorY, seed, night) {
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
