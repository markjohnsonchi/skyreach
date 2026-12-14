// Backdrops: the world around the tower. Each theme has its own sky through the day, distant skyline,
// soil, surface strip and street-side props. The tower and everything in it look the same in all of them.
import { Rng } from './rng.js';

export const THEMES = {
  city: {
    name: 'Sky City', desc: 'The classic downtown skyline.',
    sky: [[0, '#070b1d', '#18203f'], [300, '#0d1330', '#2b2d57'], [370, '#33427a', '#f0a080'], [450, '#5f9fe0', '#cfe7ff'], [1050, '#5a98dc', '#d6ebff'], [1130, '#3a4e8c', '#ff9b6a'], [1210, '#141a3c', '#40366a'], [1440, '#070b1d', '#18203f']],
    soil: ['#4a3a2a', ['#5a4632', '#3e3022', '#6a5640', '#352a1e'], ['#6a6258', '#958c80', '#4d463e']],
    verge: ['#2f4a2a', '#5f9a4a'], kerb: ['#3e4248', '#9aa0a8'], kerbEdge: ['#2b2e33', '#6b7079'], clouds: 1,
  },
  tropical: {
    name: 'Palm Coast', desc: 'Pastel art-deco, palm trees and a turquoise bay.',
    sky: [[0, '#0a1030', '#1d2a52'], [300, '#14204a', '#3a3a6e'], [370, '#5a5ea8', '#ffb08a'], [450, '#3fb8f0', '#c8f4ff'], [1050, '#3ab0ec', '#d4f7ff'], [1130, '#7a4ea8', '#ff8a7a'], [1210, '#1c1a4c', '#6a3a80'], [1440, '#0a1030', '#1d2a52']],
    soil: ['#c9ae78', ['#d8c08c', '#b89a62', '#e6d4a8', '#a8885a'], ['#efe6d6', '#fffaf0', '#cbbfa8']],   // sand and shell
    verge: ['#1f4a32', '#4fbf6a'], kerb: ['#6a5058', '#efc4c8'], kerbEdge: ['#4a3a40', '#c99aa0'], clouds: 1,
  },
  desert: {
    name: 'Neon Desert', desc: 'Red-rock mountains and a casino strip that glows all night.',
    sky: [[0, '#0b0820', '#22163a'], [300, '#140f30', '#3a2240'], [370, '#4a3a7a', '#ffb070'], [450, '#4f8fd8', '#f6dcae'], [1050, '#4a88d4', '#f8d8a8'], [1130, '#5a3a7a', '#ff7a4a'], [1210, '#1a1030', '#4a2040'], [1440, '#0b0820', '#22163a']],
    soil: ['#8a4e34', ['#9a5a3a', '#7a4430', '#b06a42', '#6a3a28'], ['#b8805a', '#d49a70', '#7a4a32']],   // red rock
    verge: ['#5a4630', '#c9a06a'], kerb: ['#4a4038', '#c8b49a'], kerbEdge: ['#332a24', '#8a7a66'], clouds: 0.35,
  },
};
export const themeOf = (game) => THEMES[game?.theme] || THEMES.city;

function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function mix(a, b, t) { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; }
export function skyAt(theme, m) {
  const S = theme.sky;
  for (let i = 0; i < S.length - 1; i++) {
    const [m0, t0, h0] = S[i], [m1, t1, h1] = S[i + 1];
    if (m >= m0 && m <= m1) { const t = (m - m0) / (m1 - m0); return [mix(t0, t1, t), mix(h0, h1, t)]; }
  }
  return [S[0][1], S[0][2]];
}

// ---------- distant skyline: generated once per theme, drawn in screen space ----------
const SPAN = 2400;
export function makeBackdrop(key) {
  const r = new Rng(42);
  const lightsFor = (w, h) => { const out = []; for (let k = 0; k < (w * h) / 220; k++) out.push({ x: r.int(3, w - 5), y: r.int(4, h - 4), k: r.int(0, 50) }); return out; };
  if (key === 'tropical') {
    const far = [], near = [], palms = [];
    for (let x = 0; x < SPAN;) { const w = r.int(26, 60), h = r.int(90, 240); far.push({ x, w, h, lights: lightsFor(w, h), round: r.chance(0.3) }); x += w + r.int(6, 40); }
    const pastel = ['#f7b6c8', '#a8e6cf', '#ffd3a5', '#c9b6f2', '#9ad8f0', '#fff0b3'];
    for (let x = 0; x < SPAN;) { const w = r.int(40, 90), h = r.int(34, 90); near.push({ x, w, h, col: r.pick(pastel), step: r.int(0, 2), neon: r.pick(['#ff5ea8', '#38e1ff', '#7dff9a']), lights: lightsFor(w, h) }); x += w + r.int(8, 40); }
    for (let x = 10; x < SPAN; x += r.int(40, 110)) palms.push({ x, h: r.int(40, 70), lean: r.range(-0.3, 0.3) });
    return { far, near, palms };
  }
  if (key === 'desert') {
    const ridge = (n, lo, hi) => { const pts = []; for (let i = 0; i <= n; i++) pts.push(r.int(lo, hi)); return pts; };
    const towers = [];
    for (let x = 0; x < SPAN;) {
      const w = r.int(34, 80), h = r.int(70, 230);
      towers.push({ x, w, h, crown: r.int(0, 2), neon: [r.pick(['#ff3ea5', '#ffd23f', '#38e1ff', '#b26bff']), r.pick(['#ff3ea5', '#ffd23f', '#38e1ff', '#7dff9a'])], lights: lightsFor(w, h) });
      x += w + r.int(12, 70);
    }
    return { back: ridge(48, 60, 170), front: ridge(32, 30, 110), towers };
  }
  return { layers: [0, 1].map((layer) => {
    const out = [];
    for (let x = 0; x < SPAN;) { const w = r.int(30, 90), h = layer ? r.int(40, 160) : r.int(80, 260); out.push({ x, w, h, lights: lightsFor(w, h) }); x += w + r.int(2, layer ? 30 : 12); }
    return out;
  }) };
}

// Draw the backdrop for `key` with its ground line at screen y = groundY. `off` is the parallax offset.
export function drawBackdrop(ctx, key, data, { w, groundY, light, tick, off }) {
  if (groundY < 0) return;
  const night = light < 0.5;
  const reps = (x0, bw, fn) => { for (const rep of [-SPAN, 0, SPAN]) { const x = x0 + rep; if (x > w || x + bw < 0) continue; fn(x); } };
  const windows = (b, x, top, col) => { ctx.fillStyle = col; for (const l of b.lights) if ((l.k + (tick >> 6)) % 9) ctx.fillRect(x + l.x, top + l.y, 2, 2); };

  if (key === 'tropical') {
    const far = mix('#2a3a66', '#a9c8e8', light), o1 = off * 0.5;
    for (const b of data.far) reps(b.x - o1, b.w, (x) => {
      ctx.fillStyle = far; ctx.fillRect(x, groundY - b.h, b.w, b.h);
      if (b.round) { ctx.beginPath(); ctx.ellipse(x + b.w / 2, groundY - b.h, b.w / 2, 8, 0, Math.PI, 0); ctx.fill(); }
      if (night) windows(b, x, groundY - b.h, 'rgba(255,236,180,0.5)');
    });
    // The bay: a turquoise band along the horizon with glints drifting across it.
    const bayTop = groundY - 16;
    const g = ctx.createLinearGradient(0, bayTop, 0, groundY);
    g.addColorStop(0, mix('#123a5a', '#3fd0d8', light)); g.addColorStop(1, mix('#0a2440', '#1a9ab8', light));
    ctx.fillStyle = g; ctx.fillRect(0, bayTop, w, 16);
    ctx.fillStyle = night ? 'rgba(255,200,230,0.35)' : 'rgba(255,255,255,0.6)';
    for (let i = 0; i < 26; i++) { const gx = ((i * 137 + tick * 0.4 - off * 0.6) % w + w) % w; ctx.fillRect(gx, bayTop + 3 + (i % 4) * 3, 6 + (i % 3) * 3, 1); }
    const o2 = off;
    for (const b of data.near) reps(b.x - o2, b.w, (x) => {
      const top = groundY - b.h;
      ctx.fillStyle = mix(shadeHex(b.col, -0.55), b.col, light); ctx.fillRect(x, top, b.w, b.h);
      if (b.step) { ctx.fillRect(x + b.w * 0.2, top - 8, b.w * 0.6, 8); if (b.step > 1) ctx.fillRect(x + b.w * 0.35, top - 14, b.w * 0.3, 6); }
      ctx.fillStyle = night ? b.neon : mix('#9a8a9a', '#ffffff', light);   // the deco trim: neon after dark
      ctx.fillRect(x, top + 3, b.w, 1.5);
      if (night) { ctx.fillStyle = b.neon; ctx.globalAlpha = 0.18; ctx.fillRect(x - 2, top, b.w + 4, 7); ctx.globalAlpha = 1; windows(b, x, top, 'rgba(255,240,200,0.55)'); }
    });
    for (const p of data.palms) reps(p.x - o2, 30, (x) => palm(ctx, x, groundY, p.h, p.lean, mix('#0c2018', '#2e6a46', light), mix('#14301c', '#3f8f4a', light)));
    return;
  }

  if (key === 'desert') {
    const ridge = (pts, o, h0, col) => {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-10, groundY);
      const step = SPAN / (pts.length - 1);
      for (const rep of [-SPAN, 0, SPAN]) pts.forEach((p, i) => ctx.lineTo(i * step - o + rep, groundY - p * h0));
      ctx.lineTo(w + 10, groundY); ctx.closePath(); ctx.fill();
    };
    ridge(data.back, off * 0.25, 1, mix('#2a1a30', '#c99a8a', light));
    ridge(data.front, off * 0.4, 1, mix('#3a1e26', '#b0644a', light));
    if (night) {   // the strip's glow lighting up the night sky along the horizon
      const hg = ctx.createLinearGradient(0, groundY - 140, 0, groundY);
      hg.addColorStop(0, 'rgba(255,80,170,0)'); hg.addColorStop(0.7, `rgba(255,90,160,${0.22 * (1 - light * 2)})`); hg.addColorStop(1, `rgba(255,190,90,${0.35 * (1 - light * 2)})`);
      ctx.fillStyle = hg; ctx.fillRect(0, groundY - 140, w, 140);
    }
    for (const b of data.towers) reps(b.x - off * 0.6, b.w, (x) => {
      const top = groundY - b.h;
      ctx.fillStyle = mix('#1a1428', '#d8b47a', light); ctx.fillRect(x, top, b.w, b.h);
      ctx.fillStyle = mix('#2a1e34', '#f0d49a', light); ctx.fillRect(x + b.w * 0.55, top, b.w * 0.45, b.h);   // the sunlit face
      if (b.crown === 1) { ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + b.w / 2, top - 22); ctx.lineTo(x + b.w, top); ctx.fill(); }
      if (b.crown === 2) { ctx.beginPath(); ctx.ellipse(x + b.w / 2, top, b.w / 2, 12, 0, Math.PI, 0); ctx.fill(); }
      if (night) {
        windows(b, x, top, 'rgba(255,220,150,0.5)');
        // Neon bands that chase along each tower, and a marquee at street level.
        for (let k = 0; k < 3; k++) {
          const on = ((tick >> 4) + k + b.x) % 4 !== 0;
          ctx.fillStyle = b.neon[k % 2]; ctx.globalAlpha = on ? 0.95 : 0.35;
          ctx.fillRect(x, top + 6 + k * 7, b.w, 2);
        }
        ctx.globalAlpha = 0.25; ctx.fillStyle = b.neon[0]; ctx.fillRect(x - 3, top - 3, b.w + 6, 26);
        ctx.globalAlpha = 1;
        ctx.fillStyle = b.neon[1]; ctx.fillRect(x + b.w * 0.2, groundY - 14, b.w * 0.6, 6);
      }
    });
    return;
  }

  // Sky City: two layers of downtown towers.
  const far = mix('#2a3352', '#8ea3c4', light), near = mix('#1d2540', '#6f84a8', light);
  for (const layer of [0, 1]) {
    const o = layer ? off : off * 0.5;
    for (const b of data.layers[layer]) reps(b.x - o, b.w, (x) => {
      ctx.fillStyle = layer ? near : far; ctx.fillRect(x, groundY - b.h, b.w, b.h);
      if (night) windows(b, x, groundY - b.h, 'rgba(255,214,130,0.55)');
    });
  }
}

function shadeHex(c, amt) { const [r, g, b] = hex(c); const f = (v) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt))); return '#' + [r, g, b].map((v) => f(v).toString(16).padStart(2, '0')).join(''); }

// A palm: a gently curved trunk and a crown of drooping fronds (screen or world space alike).
function palm(ctx, x, base, h, lean, trunk, leaf) {
  ctx.strokeStyle = trunk; ctx.lineWidth = Math.max(1.5, h / 22); ctx.lineCap = 'round';
  const tx = x + lean * h, ty = base - h;
  ctx.beginPath(); ctx.moveTo(x, base); ctx.quadraticCurveTo(x + lean * h * 0.2, base - h * 0.6, tx, ty); ctx.stroke();
  ctx.strokeStyle = leaf; ctx.lineWidth = Math.max(1.2, h / 26);
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.55, len = h * 0.42;
    const ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * 0.5 + len * 0.35;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(tx + Math.cos(a) * len * 0.5, ty - len * 0.25, ex, ey); ctx.stroke();
  }
}

// ---------- street props outside the lot (world space) ----------
export function drawStreetProps(ctx, key, view, light, lotW) {
  const night = light < 0.5;
  const start = Math.floor(view.x0 / 48) * 48;
  for (let x = start; x < view.x1; x += 48) {
    if (x > -24 && x < lotW + 24) continue;
    const k = Math.abs(Math.round(x / 48)) % 3;
    if (key === 'tropical') {
      if (k === 0) palm(ctx, x + 12, -2, 30, (Math.round(x / 48) % 2 ? 0.15 : -0.15), mix('#3a2a1a', '#8a6a44', light), mix('#14301c', '#3faf5a', light));
      else if (k === 1) lamp(ctx, x, night, '#2a8a8a', '#7affe8');
      else { ctx.fillStyle = mix('#1d3a20', '#4f9f55', light); ctx.fillRect(x + 4, -6, 12, 4); ctx.fillStyle = mix('#5a2a40', '#ff7ab0', light); for (let i = 0; i < 4; i++) ctx.fillRect(x + 5 + i * 3, -7 - (i % 2), 1.6, 1.6); }
    } else if (key === 'desert') {
      if (k === 0) cactus(ctx, x + 10, mix('#1a2a1a', '#4f8a4a', light), mix('#24382a', '#6aaa5a', light));
      else if (k === 1) lamp(ctx, x, night, '#3a3f48', '#ff5ea8');
      else { ctx.fillStyle = mix('#3a2418', '#a8704a', light); ctx.beginPath(); ctx.ellipse(x + 10, -2.5, 6, 3, 0, Math.PI, 0); ctx.fill(); ctx.fillStyle = mix('#4a2e1e', '#c4885a', light); ctx.beginPath(); ctx.ellipse(x + 17, -2, 3.5, 2, 0, Math.PI, 0); ctx.fill(); }
    } else {
      if (k === 0) {
        ctx.fillStyle = mix('#3a2a1a', '#6b4a2b', light); ctx.fillRect(x + 11, -14, 2, 12);
        ctx.fillStyle = mix('#1d3a20', '#3f8f4a', light); ctx.fillRect(x + 5, -26, 14, 13); ctx.fillRect(x + 8, -29, 8, 4);
        ctx.fillStyle = mix('#24472a', '#56aa5f', light); ctx.fillRect(x + 7, -24, 4, 3); ctx.fillRect(x + 13, -21, 3, 3);
      } else if (k === 1) lamp(ctx, x, night, '#3a3f48', '#ffe08a');
      else { ctx.fillStyle = mix('#1d3a20', '#4f8f45', light); ctx.fillRect(x + 4, -6, 12, 4); ctx.fillRect(x + 6, -8, 8, 2); }
    }
  }
}
function lamp(ctx, x, night, pole, glow) {
  ctx.fillStyle = pole; ctx.fillRect(x + 20, -30, 1.5, 28); ctx.fillRect(x + 20, -30, 6, 1.5);
  ctx.fillStyle = night ? glow : '#d8dde4'; ctx.fillRect(x + 24, -29, 3, 1.5);
  if (night) { ctx.fillStyle = glow; ctx.globalAlpha = 0.12; ctx.beginPath(); ctx.moveTo(x + 25.5, -28); ctx.lineTo(x + 16, -2); ctx.lineTo(x + 35, -2); ctx.fill(); ctx.globalAlpha = 1; }
}
function cactus(ctx, x, dark, lite) {
  ctx.fillStyle = dark; ctx.fillRect(x, -24, 4, 22); ctx.fillRect(x - 5, -16, 3, 8); ctx.fillRect(x - 5, -10, 6, 2.5); ctx.fillRect(x + 6, -20, 3, 10); ctx.fillRect(x + 3, -12, 6, 2.5);
  ctx.fillStyle = lite; ctx.fillRect(x + 1, -23, 1, 20); ctx.fillRect(x - 4, -15, 1, 6); ctx.fillRect(x + 7, -19, 1, 8);
}

// A small picture of a theme for the start menu: noon sky, skyline, surface strip and soil.
export function paintThemePreview(canvas, key) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height, theme = THEMES[key] || THEMES.city;
  const groundY = Math.round(h * 0.72);
  const [top, hor] = skyAt(theme, 13 * 60);
  const g = ctx.createLinearGradient(0, 0, 0, groundY); g.addColorStop(0, top); g.addColorStop(1, hor);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.save(); ctx.scale(0.55, 0.55);
  drawBackdrop(ctx, key, makeBackdrop(key), { w: w / 0.55, groundY: groundY / 0.55, light: 1, tick: 0, off: 140 });
  ctx.restore();
  const [base, specks] = theme.soil;
  ctx.fillStyle = base; ctx.fillRect(0, groundY, w, h - groundY);
  const r = new Rng(7); for (let i = 0; i < 60; i++) { ctx.fillStyle = r.pick(specks); ctx.fillRect(r.int(0, w), r.int(groundY + 4, h), r.int(1, 3), 1); }
  ctx.fillStyle = theme.verge[1]; ctx.fillRect(0, groundY - 1, w, 2);
  ctx.fillStyle = theme.kerb[1]; ctx.fillRect(0, groundY + 1, w, 3);
}
