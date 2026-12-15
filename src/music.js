// Background music: five original pieces synthesised live with the Web Audio API (no audio files).
// Each track is a fixed composition (built once from a seed, so it plays the same every time) of soft pads,
// a warm bass, electric-piano melody, arpeggios and bells, arranged into sections that build and recede.
import { Rng } from './rng.js';

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Chords are [bass note, pad voicing] in MIDI numbers; each chord lasts two bars.
export const TRACKS = [
  {
    name: 'Glass Atrium', bpm: 72, seed: 11,                     // D major, unhurried and bright
    progA: [[38, [57, 61, 64, 66]], [47, [57, 61, 62, 66]], [43, [54, 57, 59, 62]], [45, [55, 59, 62, 64]]],   // Dmaj9 Bm9 Gmaj9 A9sus
    progB: [[43, [54, 57, 59, 62]], [42, [57, 62, 64, 66]], [47, [54, 57, 62, 66]], [45, [55, 57, 61, 64]]],   // G D/F# Bm A7
    scale: [62, 64, 66, 69, 71, 74, 76, 78, 81],                // D major pentatonic
    sections: [['intro', 8], ['A', 16], ['B', 16], ['A2', 16], ['break', 8], ['B2', 16], ['outro', 10]],
  },
  {
    name: 'Evening Skyline', bpm: 66, seed: 29,                 // F major, slower and warmer
    progA: [[41, [57, 60, 64, 67]], [38, [57, 60, 64, 65]], [46, [57, 60, 62, 65]], [48, [55, 58, 62, 65]]],   // Fmaj9 Dm9 Bbmaj9 C11
    progB: [[46, [57, 60, 62, 65]], [48, [55, 58, 62, 65]], [45, [55, 60, 64, 67]], [38, [57, 60, 64, 65]]],   // Bb C Am7 Dm9
    scale: [65, 67, 69, 72, 74, 77, 79, 81, 84],                // F major pentatonic
    sections: [['intro', 8], ['A', 16], ['B', 16], ['break', 8], ['A2', 16], ['B2', 8], ['outro', 10]],
  },
  {
    name: 'Morning Rush', bpm: 110, seed: 47, drive: true,       // G major, upbeat "get to work" groove
    progA: [[43, [59, 62, 66, 67]], [40, [59, 62, 64, 67]], [48, [55, 60, 64, 67]], [50, [57, 60, 62, 66]]],   // Gmaj7 Em7 Cadd9 D7
    progB: [[48, [55, 60, 64, 67]], [50, [57, 62, 66, 69]], [47, [57, 62, 66, 69]], [40, [55, 59, 62, 67]]],   // C D Bm7 Em7
    scale: [67, 69, 71, 74, 76, 79, 81, 83, 86],                // G major pentatonic
    sections: [['intro', 8], ['A', 16], ['B', 16], ['A2', 16], ['break', 8], ['B2', 16], ['A', 16], ['A2', 16], ['B2', 16], ['outro', 10]],
  },
  {
    // Upbeat, motivational strings: soaring violin melody over driving spiccato violins, sustained low strings,
    // pulsing cellos and pizzicato in the quieter sections.
    name: 'Rising Strings', bpm: 118, seed: 83, drive: true,      // D major, I–V–vi–IV
    voices: { pad: 'strpad', keys: 'violin', arp: 'spicc', bass: 'cello', bell: 'pizz' },
    progA: [[38, [57, 62, 66, 69]], [45, [57, 61, 64, 69]], [47, [59, 62, 66, 71]], [43, [59, 62, 67, 71]]],   // D A Bm G
    progB: [[43, [55, 59, 62, 67]], [45, [57, 61, 64, 69]], [42, [57, 61, 66, 69]], [47, [59, 62, 66, 71]]],   // G A F#m Bm
    scale: [62, 64, 66, 69, 71, 74, 76, 78, 81],                // D major pentatonic: bright and open
    sections: [['intro', 8], ['A', 16], ['B', 16], ['A2', 16], ['break', 8], ['B2', 16], ['A', 16], ['A2', 16], ['B2', 16], ['outro', 10]],
  },
  {
    // A busy, productive city day: syncopated funk bass, clavinet-style lead, marimba arpeggios, brassy offbeat
    // chord stabs and a shaker over four-on-the-floor drums.
    name: 'City at Work', bpm: 122, seed: 131, drive: true, funk: true,   // A major, I–vi–IV–V
    voices: { keys: 'pluck', arp: 'mallet' },
    progA: [[45, [61, 64, 68, 71]], [42, [61, 64, 68, 69]], [38, [61, 64, 66, 69]], [40, [59, 62, 66, 68]]],   // Amaj9 F#m9 Dmaj9 E6
    progB: [[38, [57, 62, 66, 69]], [40, [56, 59, 62, 64]], [37, [56, 59, 64, 68]], [42, [57, 61, 64, 69]]],   // D E7 C#m7 F#m7
    scale: [69, 71, 73, 76, 78, 81, 83, 85, 88],                // A major pentatonic
    sections: [['intro', 8], ['A', 16], ['B', 16], ['A2', 16], ['break', 8], ['B2', 16], ['A', 16], ['B', 16], ['A2', 16], ['B2', 8], ['outro', 10]],
  },  {
    // Full-speed motivation: a bright, punchy clavinet lead over driving spiccato sixteenths, marimba
    // sparkle and a pumping bass, four-on-the-floor all the way. The fastest track: heads down, get it done.
    name: 'Top Floor', bpm: 128, seed: 173, drive: true,          // E major, I–V–vi–IV then IV–V–iii–vi
    voices: { keys: 'pluck', arp: 'spicc', bell: 'mallet' },
    progA: [[40, [56, 59, 64, 68]], [47, [54, 59, 63, 66]], [37, [56, 61, 64, 68]], [45, [57, 61, 64, 69]]],   // E B C#m A
    progB: [[45, [57, 61, 64, 69]], [47, [59, 63, 66, 71]], [44, [56, 59, 63, 68]], [37, [56, 61, 64, 68]]],   // A B G#m C#m
    scale: [64, 66, 68, 71, 73, 76, 78, 80, 83],                // E major pentatonic
    sections: [['intro', 8], ['A', 16], ['B', 16], ['A2', 16], ['break', 8], ['B2', 16], ['A', 16], ['B', 16], ['A2', 16], ['B2', 16], ['outro', 10]],
  },
];

// Funk bass: [16th-note slot, interval above the root, accent] for a one-bar groove.
const FUNK_BASS = [[0, 0, 1], [3, 0, 0.6], [4, 12, 0.7], [6, 0, 0.8], [8, 0, 0.9], [10, 7, 0.6], [11, 12, 0.55], [14, 10, 0.65]];

// `drums` only applies to tracks with `drive` (the upbeat piece): 'hats', 'full', 'light' or 'fade'.
const SECTION = {
  intro: { prog: 'progA', pad: true, bells: true, drums: 'hats' },
  A:     { prog: 'progA', pad: true, bass: true, melody: 0.5, drums: 'full' },
  B:     { prog: 'progB', pad: true, bass: true, arp: true, melody: 0.35, drums: 'full' },
  A2:    { prog: 'progA', pad: true, bass: true, arp: true, melody: 0.65, drums: 'full' },
  break: { prog: 'progA', pad: true, bells: true, drums: 'light' },
  B2:    { prog: 'progB', pad: true, bass: true, arp: true, melody: 0.5, drums: 'full' },
  outro: { prog: 'progA', pad: true, bass: true, bells: true, drums: 'fade' },
};

// Calm rhythm cells, as [start, length] in eighth notes within a 4/4 bar.
const BUSY = [[[0, 2], [2, 2], [4, 4]], [[0, 3], [3, 1], [4, 2], [6, 2]], [[0, 2], [2, 2], [4, 2], [6, 2]], [[1, 3], [4, 4]]];
const SPARSE = [[[0, 6], [6, 2]], [[2, 2], [4, 4]], [[0, 8]], [[0, 4], [4, 4]], []];

export const trackBars = (track) => track.sections.reduce((n, [, b]) => n + b, 0);
export const trackSeconds = (track) => (trackBars(track) * 4 * 60) / track.bpm;

// Build every bar's events once: [{ beat, inst, notes|note, beats, vel }].
export function compose(track) {
  if (track.bars) return track.bars;
  const rng = new Rng(track.seed);
  const bars = [];
  let last = track.scale[2];
  const nearest = (m) => track.scale.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
  const stepFrom = (m, k) => track.scale[Math.max(0, Math.min(track.scale.length - 1, track.scale.indexOf(nearest(m)) + k))];
  const chordToneNear = (m, chord) => {
    const pcs = new Set([chord[0] % 12, ...chord[1].map((n) => n % 12)]);
    const opts = track.scale.filter((n) => pcs.has(n % 12));
    return opts.length ? opts.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a)) : nearest(m);
  };
  // A two-bar motif: two rhythm cells plus a scale-step contour, realised against whatever chord is underneath.
  const makeMotif = (density) => {
    const pool = density >= 0.45 ? BUSY : SPARSE;
    const cells = [rng.pick(pool), rng.pick(pool)];
    return { cells, contour: cells.map((c) => c.map(() => rng.int(-2, 2))) };
  };
  let barNo = 0;
  for (const [name, count] of track.sections) {
    const sec = SECTION[name];
    const prog = track[sec.prog];
    let motif = null;
    for (let i = 0; i < count; i++, barNo++) {
      const ev = [];
      const chord = prog[Math.floor((i % 8) / 2)];
      const chordStart = i % 2 === 0;
      const outroFade = name === 'outro' ? Math.max(0, 1 - i / count) : 1;
      const introRise = name === 'intro' ? 0.55 + 0.45 * (i / count) : 1;
      const finalBar = name === 'outro' && i === count - 2;
      if (sec.pad && chordStart && !(name === 'outro' && i > count - 2)) {
        const c = finalBar ? track.progA[0] : chord;
        ev.push({ beat: 0, inst: 'pad', notes: c[1], beats: finalBar ? 10 : 8, vel: introRise * Math.max(0.35, outroFade) });
      }
      if (track.funk && sec.bass && !(name === 'outro' && i >= count - 4)) {
        for (const [s16, iv, acc] of FUNK_BASS) ev.push({ beat: s16 / 4, inst: 'bass', note: chord[0] + iv, beats: 0.22, vel: acc * 0.68 * outroFade });
      } else if (track.drive && sec.bass && !(name === 'outro' && i >= count - 4)) {
        // Driving eighth-note bass: root with an octave pop, accenting the downbeats.
        for (let e = 0; e < 8; e++) ev.push({ beat: e / 2, inst: 'bass', note: chord[0] + (e % 4 === 3 ? 12 : 0), beats: 0.42, vel: (e % 2 ? 0.5 : 0.75) * outroFade });
      } else if (sec.bass && chordStart && !(name === 'outro' && i >= count - 4)) {
        ev.push({ beat: 0, inst: 'bass', note: chord[0], beats: 6, vel: 0.9 * outroFade });
        if (rng.chance(0.6)) ev.push({ beat: 6, inst: 'bass', note: chord[0] + 7, beats: 2, vel: 0.55 * outroFade });
      }
      if (track.drive && sec.drums) {
        const d = sec.drums, last2 = i >= count - 2;
        const hats = d === 'full' || (d === 'hats' && i >= count / 2) || (d === 'fade' && i < count - 4) || d === 'light';
        const kick = d === 'full' || (d === 'fade' && i < count - 4) || (d === 'light' && i % 2 === 0) || (d === 'hats' && i === count - 1);
        if (kick) for (const b of d === 'light' ? [0] : [0, 1, 2, 3]) ev.push({ beat: b, inst: 'kick', vel: b % 2 ? 0.7 : 0.95 });
        if (kick && d === 'full' && i % 2 === 1 && rng.chance(0.5)) ev.push({ beat: 3.5, inst: 'kick', vel: 0.55 });
        if (d === 'full' || (d === 'fade' && i < count - 4)) for (const b of [1, 3]) ev.push({ beat: b, inst: 'snare', vel: 0.8 });
        if (hats) for (let e = 0; e < 8; e++) if (e % 2 === 1 || (d === 'full' && rng.chance(0.35))) ev.push({ beat: e / 2, inst: 'hat', vel: e % 2 ? 0.85 : 0.45 });
        if (d === 'full' && i % 8 === 7 && !last2) for (const b of [3, 3.25, 3.5, 3.75]) ev.push({ beat: b, inst: 'snare', vel: 0.45 + b / 10 });   // fill into the next phrase
      }
      if (track.funk && sec.drums === 'full') {
        // Shaker sixteenths, and brassy chord stabs on the offbeats once the arrangement fills out.
        for (let q = 0; q < 16; q++) if (q % 2 || rng.chance(0.6)) ev.push({ beat: q / 4, inst: 'shaker', vel: q % 4 === 2 ? 0.9 : 0.5 });
        if (sec.arp || name === 'A2') for (const b of i % 2 ? [1.5, 3.5] : [0.5, 1.5, 3]) ev.push({ beat: b, inst: 'stab', notes: chord[1], vel: 0.8 });
      }
      if (finalBar) ev.push({ beat: 0, inst: 'bass', note: track.progA[0][0], beats: 8, vel: 0.6 });
      if (sec.arp && !(i % 8 === 7 && rng.chance(0.5))) {
        const tones = chord[1].map((n) => n + 12);
        const order = rng.pick([[0, 1, 2, 3, 2, 1, 0, 2], [0, 2, 1, 3, 0, 2, 1, 3], [3, 2, 1, 0, 1, 2, 3, 1]]);
        for (let e = 0; e < 8; e++) if (!rng.chance(0.18)) ev.push({ beat: e / 2, inst: 'arp', note: tones[order[e]], beats: 0.5, vel: 0.5 + 0.25 * (e % 2 === 0) });
      }
      if (sec.bells && (i % 2 === 0 || rng.chance(0.25))) {
        const n = stepFrom(chordToneNear(last, chord), rng.int(-1, 2)) + 12;
        ev.push({ beat: rng.pick([0, 1, 2]), inst: 'bell', note: n, beats: 4, vel: 0.6 * Math.max(0.4, outroFade) });
      }
      if (sec.melody) {
        // Phrases are 8 bars: motif, motif a step higher or lower, motif again, then a cadence onto a chord tone.
        const ph = i % 8;
        if (ph === 0 || !motif) { motif = makeMotif(sec.melody); last = track.scale[rng.int(3, 5)]; }
        let cells, contour, shift = 0;
        if (ph < 6) {
          cells = motif.cells[ph % 2];
          contour = motif.contour[ph % 2];
          if (ph >= 2 && ph < 4 && ph % 2 === 0) shift = rng.pick([-1, 1]);
        } else if (ph === 6) { cells = [[0, 2], [2, 2], [4, 4]]; contour = [-1, -1, 0]; }
        else { cells = [[0, 8]]; contour = [0]; }
        cells.forEach(([s, l], k) => {
          // Keep the line in the singing middle of the scale: steps that would run off either end turn back.
          let step = contour[k] + (k === 0 ? shift : 0);
          const idx = track.scale.indexOf(nearest(last)), top = track.scale.length - 1;
          if ((idx <= 1 && step < 0) || (idx >= top - 1 && step > 0)) step = -step;
          if (step === 0 && (idx <= 1 || idx >= top - 1)) step = idx <= 1 ? 1 : -1;
          let n = stepFrom(last, step);
          if (s === 0 || s === 4 || ph === 7) n = chordToneNear(n, chord);
          last = n;
          ev.push({ beat: s / 2, inst: 'keys', note: n, beats: l / 2, vel: 0.65 + rng.next() * 0.25 });
        });
      }
      bars.push(ev);
    }
  }
  track.bars = bars;
  return bars;
}

// ---------- instruments ----------
function env(g, t, peak, attack, hold, release) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold);
  g.gain.linearRampToValueAtTime(0.0001, t + attack + hold + release);
  return t + attack + hold + release + 0.05;
}

function osc(ctx, type, f, detune = 0) {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.value = f; o.detune.value = detune;
  return o;
}

const INSTRUMENTS = {
  pad(ctx, bus, t, ev, beat) {
    const dur = ev.beats * beat;
    for (const m of ev.notes) for (const det of [-7, 6]) {
      const o = osc(ctx, 'triangle', hz(m), det), g = ctx.createGain();
      const end = env(g, t, 0.032 * ev.vel, 1.8, Math.max(0, dur - 1.8), 2.8);
      o.connect(g); g.connect(bus); o.start(t); o.stop(end);
    }
  },
  bass(ctx, bus, t, ev, beat) {
    const o = osc(ctx, 'sine', hz(ev.note)), g = ctx.createGain();
    const end = env(g, t, 0.2 * ev.vel, 0.06, Math.max(0, ev.beats * beat - 0.5), 1.2);
    o.connect(g); g.connect(bus); o.start(t); o.stop(end);
  },
  keys(ctx, bus, t, ev, beat) {
    // Soft electric piano: a sine with a quieter octave partial and a bell-like exponential decay.
    const f = hz(ev.note), g = ctx.createGain(), g2 = ctx.createGain();
    const o = osc(ctx, 'sine', f), o2 = osc(ctx, 'sine', f * 2, 3);
    const peak = 0.11 * ev.vel, tail = Math.max(1.6, ev.beats * beat + 1.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(peak * 0.35, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + tail);
    g2.gain.value = 0.22;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(bus);
    o.start(t); o2.start(t); o.stop(t + tail + 0.05); o2.stop(t + tail + 0.05);
  },
  arp(ctx, bus, t, ev) {
    const g = ctx.createGain(), o = osc(ctx, 'triangle', hz(ev.note));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035 * ev.vel, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.95);
  },
  kick(ctx, bus, t, ev) {
    const o = osc(ctx, 'sine', 120), g = ctx.createGain();
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32 * ev.vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.35);
  },
  hat(ctx, bus, t, ev, beat, mixer) {
    const n = ctx.createBufferSource(); n.buffer = mixer.noise;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.045 * ev.vel, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    n.connect(hp); hp.connect(g); g.connect(bus); n.start(t, Math.random() * 0.5); n.stop(t + 0.08);
  },
  snare(ctx, bus, t, ev, beat, mixer) {
    const n = ctx.createBufferSource(); n.buffer = mixer.noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09 * ev.vel, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    n.connect(bp); bp.connect(g); g.connect(bus); n.start(t, Math.random() * 0.5); n.stop(t + 0.18);
    const body = osc(ctx, 'triangle', 190), bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, t); bg.gain.exponentialRampToValueAtTime(0.06 * ev.vel, t + 0.003); bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    body.connect(bg); bg.connect(bus); body.start(t); body.stop(t + 0.12);
  },
  // ---- strings (used by tracks with `voices`) ----
  violin(ctx, bus, t, ev, beat) {
    // Bowed violin section: two slightly detuned saws, a gentle bow attack and delayed vibrato.
    const f = hz(ev.note), dur = ev.beats * beat, g = ctx.createGain();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200; lp.Q.value = 0.7;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 220;
    const lfo = osc(ctx, 'sine', 5.6), depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(f * 0.007, t + Math.min(0.35, dur * 0.6));
    lfo.connect(depth);
    const end = env(g, t, 0.072 * ev.vel, Math.min(0.09, dur * 0.3), Math.max(0, dur - 0.12), 0.28);
    for (const det of [-7, 7]) { const o = osc(ctx, 'sawtooth', f, det); depth.connect(o.frequency); o.connect(hp); o.start(t); o.stop(end); }
    hp.connect(lp); lp.connect(g); g.connect(bus); lfo.start(t); lfo.stop(end);
  },
  strpad(ctx, bus, t, ev, beat) {
    // Sustained low strings holding the chord, swelling in.
    const dur = ev.beats * beat;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700; lp.connect(bus);
    for (const m of ev.notes) for (const det of [-8, 8]) {
      const o = osc(ctx, 'sawtooth', hz(m - 12), det), g = ctx.createGain();
      const end = env(g, t, 0.02 * ev.vel, 0.6, Math.max(0, dur - 0.6), 1.4);
      o.connect(g); g.connect(lp); o.start(t); o.stop(end);
    }
  },
  spicc(ctx, bus, t, ev) {
    // Spiccato: short, bouncing bow strokes that drive the rhythm.
    const o = osc(ctx, 'sawtooth', hz(ev.note)), g = ctx.createGain();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.062 * ev.vel, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
    o.connect(lp); lp.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.21);
  },
  cello(ctx, bus, t, ev, beat) {
    // Cellos and basses digging into the pulse.
    const f = hz(ev.note), dur = ev.beats * beat, g = ctx.createGain();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 750;
    const end = env(g, t, 0.15 * ev.vel, 0.02, Math.max(0, dur * 0.8 - 0.02), 0.12);
    const o = osc(ctx, 'sawtooth', f), sub = osc(ctx, 'sine', f), sg = ctx.createGain(); sg.gain.value = 0.8;
    o.connect(lp); lp.connect(g); sub.connect(sg); sg.connect(g); g.connect(bus);
    o.start(t); sub.start(t); o.stop(end); sub.stop(end);
  },
  pizz(ctx, bus, t, ev) {
    // Pizzicato: a plucked string with a quick woody decay.
    const o = osc(ctx, 'triangle', hz(ev.note - 12)), g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12 * ev.vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.6);
  },
  // ---- city voices (used by 'City at Work') ----
  pluck(ctx, bus, t, ev, beat) {
    // Clavinet-style lead: a bright saw/square pair through a snappy lowpass sweep.
    const f = hz(ev.note), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = 3;
    lp.frequency.setValueAtTime(4200, t); lp.frequency.exponentialRampToValueAtTime(900, t + 0.22);
    const len = Math.min(0.9, ev.beats * beat * 0.85) + 0.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06 * ev.vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.025 * ev.vel, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    for (const [type, det, lvl] of [['sawtooth', -4, 1], ['square', 5, 0.5]]) { const o = osc(ctx, type, f, det), og = ctx.createGain(); og.gain.value = lvl; o.connect(og); og.connect(lp); o.start(t); o.stop(t + len + 0.05); }
    lp.connect(g); g.connect(bus);
  },
  mallet(ctx, bus, t, ev) {
    // Marimba: a woody fundamental with a fast-fading 4th partial.
    const f = hz(ev.note), g = ctx.createGain();
    for (const [mult, lvl, dec] of [[1, 1, 0.7], [4, 0.25, 0.12], [10, 0.05, 0.04]]) {
      const o = osc(ctx, 'sine', f * mult), gg = ctx.createGain();
      gg.gain.setValueAtTime(lvl, t); gg.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(gg); gg.connect(g); o.start(t); o.stop(t + dec + 0.05);
    }
    g.gain.value = 0.085 * ev.vel; g.connect(bus);
  },
  stab(ctx, bus, t, ev) {
    // Short brass-section chord stab: detuned saws with a filter that blooms and closes.
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(700, t); lp.frequency.exponentialRampToValueAtTime(2600, t + 0.04); lp.frequency.exponentialRampToValueAtTime(800, t + 0.28);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.02 * ev.vel, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    for (const m of ev.notes) for (const det of [-9, 9]) { const o = osc(ctx, 'sawtooth', hz(m), det); o.connect(lp); o.start(t); o.stop(t + 0.36); }
    lp.connect(g); g.connect(bus);
  },
  shaker(ctx, bus, t, ev, beat, mixer) {
    const n = ctx.createBufferSource(); n.buffer = mixer.noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 6500; bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03 * ev.vel, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    n.connect(bp); bp.connect(g); g.connect(bus); n.start(t, Math.random() * 0.5); n.stop(t + 0.09);
  },
  bell(ctx, bus, t, ev) {
    const f = hz(ev.note), g = ctx.createGain();
    for (const [mult, lvl] of [[1, 1], [2.76, 0.18], [5.4, 0.06]]) {
      const o = osc(ctx, 'sine', f * mult), gg = ctx.createGain();
      gg.gain.value = lvl; o.connect(gg); gg.connect(g); o.start(t); o.stop(t + 5);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.07 * ev.vel, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4.8);
    g.connect(bus);
  },
};

// Mixer: per-instrument buses with gentle filtering, a shared hall reverb, and a soft limiter.
export function buildMixer(ctx, destination) {
  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.02; comp.release.value = 0.4;
  master.connect(comp); comp.connect(destination);

  // Hall reverb from damped feedback delays (a small Schroeder-style network), split across the stereo field.
  const reverb = ctx.createGain();
  const merger = ctx.createChannelMerger(2);
  [[0.0531, 0], [0.0617, 1], [0.0713, 0], [0.0797, 1], [0.0889, 0], [0.0971, 1]].forEach(([time, ch]) => {
    const d = ctx.createDelay(1); d.delayTime.value = time;
    const damp = ctx.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 2600;
    const fb = ctx.createGain(); fb.gain.value = 0.8;
    reverb.connect(d); d.connect(damp); damp.connect(fb); fb.connect(d);
    const tap = ctx.createGain(); tap.gain.value = 0.3;
    damp.connect(tap); tap.connect(merger, 0, ch);
  });
  const wet = ctx.createGain(); wet.gain.value = 0.32;
  merger.connect(wet); wet.connect(master);

  // One second of white noise, shared by the hats and snare (and the construction sound).
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  { const d = noise.getChannelData(0); let seed = 99; for (let i = 0; i < d.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = (seed / 4294967296) * 2 - 1; } }

  const bus = (cutoff, send) => {
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = 0.4;
    const s = ctx.createGain(); s.gain.value = send;
    f.connect(master); f.connect(s); s.connect(reverb);
    return f;
  };
  return {
    master,
    buses: { pad: bus(1500, 0.6), bass: bus(500, 0.1), keys: bus(3200, 0.55), arp: bus(2600, 0.6), bell: bus(5000, 0.8),
      kick: bus(9000, 0.03), hat: bus(16000, 0.12), snare: bus(9000, 0.18),
      violin: bus(5200, 0.5), strpad: bus(2200, 0.6), spicc: bus(4500, 0.3), cello: bus(1000, 0.15), pizz: bus(4000, 0.5),
      pluck: bus(4500, 0.3), mallet: bus(5000, 0.45), stab: bus(3200, 0.3), shaker: bus(14000, 0.08) },
    noise,
  };
}

export function scheduleBar(ctx, mixer, track, barIndex, t0) {
  const beat = 60 / track.bpm;
  for (const ev of compose(track)[barIndex] || []) {
    const inst = track.voices?.[ev.inst] || ev.inst;   // e.g. the strings track plays its melody on violins
    INSTRUMENTS[inst](ctx, mixer.buses[inst], t0 + ev.beat * beat, ev, beat, mixer);
  }
}

// Construction sound: a short jackhammer rattle (noise bursts with a thump each) and a heavy thunk.
export function buildSound(ctx, out, noise, t0) {
  const hits = 14, rate = 0.038;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.9;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
  bp.connect(lp); lp.connect(out);
  for (let k = 0; k < hits; k++) {
    const t = t0 + k * rate + (Math.random() - 0.5) * 0.006;
    const n = ctx.createBufferSource(); n.buffer = noise;
    const g = ctx.createGain(), lvl = 0.22 * (0.75 + 0.25 * Math.sin(k * 1.7)) * (k > hits - 4 ? 0.6 : 1);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(lvl, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    n.connect(g); g.connect(bp); n.start(t, Math.random() * 0.8); n.stop(t + 0.035);
    const thump = osc(ctx, 'sine', 95), tg = ctx.createGain();
    thump.frequency.setValueAtTime(95, t); thump.frequency.exponentialRampToValueAtTime(55, t + 0.03);
    tg.gain.setValueAtTime(0.0001, t); tg.gain.exponentialRampToValueAtTime(0.16, t + 0.002); tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    thump.connect(tg); tg.connect(out); thump.start(t); thump.stop(t + 0.04);
  }
  // A final drop of something heavy into place.
  const tEnd = t0 + hits * rate + 0.05;
  const clunk = osc(ctx, 'triangle', 140), cg = ctx.createGain();
  clunk.frequency.setValueAtTime(140, tEnd); clunk.frequency.exponentialRampToValueAtTime(48, tEnd + 0.18);
  cg.gain.setValueAtTime(0.0001, tEnd); cg.gain.exponentialRampToValueAtTime(0.35, tEnd + 0.004); cg.gain.exponentialRampToValueAtTime(0.0001, tEnd + 0.3);
  clunk.connect(cg); cg.connect(out); clunk.start(tEnd); clunk.stop(tEnd + 0.32);
}

// Elevator: a two-tone arrival chime, then the doors sliding open.
export function elevatorSound(ctx, out, noise, t0) {
  for (const [f, dt] of [[1318.5, 0], [987.8, 0.32]]) {
    const g = ctx.createGain();
    for (const [mult, lvl] of [[1, 1], [2.01, 0.25], [3.02, 0.08]]) {
      const o = osc(ctx, 'sine', f * mult), gg = ctx.createGain();
      gg.gain.value = lvl; o.connect(gg); gg.connect(g); o.start(t0 + dt); o.stop(t0 + dt + 1.6);
    }
    g.gain.setValueAtTime(0.0001, t0 + dt);
    g.gain.exponentialRampToValueAtTime(0.16, t0 + dt + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 1.5);
    g.connect(out);
  }
  const n = ctx.createBufferSource(); n.buffer = noise; n.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(500, t0 + 0.7); bp.frequency.linearRampToValueAtTime(1400, t0 + 1.3);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0 + 0.7); g.gain.linearRampToValueAtTime(0.09, t0 + 0.9); g.gain.linearRampToValueAtTime(0.0001, t0 + 1.4);
  n.connect(bp); bp.connect(g); g.connect(out); n.start(t0 + 0.7); n.stop(t0 + 1.45);
  const thud = osc(ctx, 'sine', 90), tg = ctx.createGain();
  tg.gain.setValueAtTime(0.0001, t0 + 1.38); tg.gain.exponentialRampToValueAtTime(0.12, t0 + 1.39); tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.55);
  thud.connect(tg); tg.connect(out); thud.start(t0 + 1.38); thud.stop(t0 + 1.6);
}

// Small helpers for the inspect sounds.
function noiseVoice(ctx, out, noise, t, dur, { type = 'lowpass', freq = 800, q = 1, peak = 0.2, attack = 0.01, release = null } = {}) {
  const n = ctx.createBufferSource(); n.buffer = noise; n.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + (release ?? dur));
  n.connect(f); f.connect(g); g.connect(out); n.start(t, Math.random() * 0.5); n.stop(t + dur + 0.05);
  return { f, g };
}
function tone(ctx, out, t, dur, freq, { type = 'sine', peak = 0.1, attack = 0.005, to = null } = {}) {
  const o = osc(ctx, type, freq), g = ctx.createGain();
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
  return { o, g };
}

// Toilet flush: a deep, heavy rush of water swirling down the drain, low gurgles, then the cistern refilling.
export function flushSound(ctx, out, noise, t0) {
  const rush = noiseVoice(ctx, out, noise, t0, 2.8, { freq: 700, q: 2.5, peak: 0.42, attack: 0.12, release: 2.8 });
  rush.f.frequency.setValueAtTime(250, t0); rush.f.frequency.linearRampToValueAtTime(900, t0 + 0.3); rush.f.frequency.exponentialRampToValueAtTime(160, t0 + 2.6);
  const swirl = osc(ctx, 'sine', 3.2), sg = ctx.createGain(); sg.gain.value = 180; swirl.connect(sg); sg.connect(rush.f.frequency); swirl.start(t0); swirl.stop(t0 + 2.9);
  const rumble = tone(ctx, out, t0, 2.4, 62, { peak: 0.22, attack: 0.15, to: 44 });                 // the low body of the water
  const wob = osc(ctx, 'sine', 4), wg = ctx.createGain(); wg.gain.value = 8; wob.connect(wg); wg.connect(rumble.o.frequency); wob.start(t0); wob.stop(t0 + 2.5);
  for (const dt of [1.7, 1.95, 2.15, 2.3]) tone(ctx, out, t0 + dt, 0.14, 110 + Math.random() * 50, { peak: 0.12, to: 260 });   // deep gurgles
  noiseVoice(ctx, out, noise, t0 + 2.3, 1.2, { type: 'bandpass', freq: 1500, q: 2, peak: 0.025, attack: 0.3, release: 1.2 });   // refill
}

// Office: a clicky mechanical keyboard. Each keystroke is a sharp switch click, a bright plastic clack as the
// key bottoms out, then a softer click as it springs back; typed in quick word-length bursts, ending on the space bar.
export function typingSound(ctx, out, noise, t0) {
  const key = (t, loud = 1) => {
    noiseVoice(ctx, out, noise, t, 0.012, { type: 'highpass', freq: 4200, q: 0.7, peak: 0.3 * loud, attack: 0.0008, release: 0.008 });          // switch click
    noiseVoice(ctx, out, noise, t + 0.006, 0.03, { type: 'bandpass', freq: 1900 + Math.random() * 500, q: 4, peak: 0.3 * loud, attack: 0.001, release: 0.022 });   // bottom-out clack
    tone(ctx, out, t + 0.006, 0.025, 720 + Math.random() * 120, { peak: 0.05 * loud, attack: 0.001, to: 560 });                                    // keycap resonance
    noiseVoice(ctx, out, noise, t + 0.075 + Math.random() * 0.03, 0.012, { type: 'bandpass', freq: 3000, q: 3, peak: 0.07 * loud, attack: 0.0008, release: 0.009 });   // key release
  };
  let t = t0;
  for (const word of [5, 3, 6, 4]) {
    for (let k = 0; k < word; k++) { key(t, 0.85 + Math.random() * 0.3); t += 0.075 + Math.random() * 0.05; }
    t += 0.05;
    // Space bar: a lower, heavier clack with a slight stabiliser rattle.
    noiseVoice(ctx, out, noise, t, 0.05, { type: 'bandpass', freq: 1100, q: 3, peak: 0.22, attack: 0.001, release: 0.04 });
    noiseVoice(ctx, out, noise, t + 0.012, 0.03, { type: 'bandpass', freq: 2600, q: 6, peak: 0.05, attack: 0.001, release: 0.025 });
    tone(ctx, out, t, 0.04, 420, { peak: 0.05, attack: 0.001, to: 330 });
    t += 0.14 + Math.random() * 0.06;
  }
}

// Parking: a car horn, a short and a long honk.
export function honkSound(ctx, out, noise, t0) {
  for (const [dt, len] of [[0, 0.16], [0.24, 0.42]]) {
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200; lp.connect(out);
    for (const f of [415, 523]) tone(ctx, lp, t0 + dt, len, f, { type: 'sawtooth', peak: 0.11, attack: 0.01 });
  }
}

// Housekeeping: a washing machine drum churning, water sloshing in rhythm over a low motor hum.
export function washerSound(ctx, out, noise, t0) {
  const slosh = noiseVoice(ctx, out, noise, t0, 2.8, { freq: 600, q: 1.5, peak: 0.3, attack: 0.3, release: 2.8 });
  const lfo = osc(ctx, 'sine', 1.3), lg = ctx.createGain(); lg.gain.value = 350; lfo.connect(lg); lg.connect(slosh.f.frequency); lfo.start(t0); lfo.stop(t0 + 2.9);
  const amp = osc(ctx, 'sine', 1.3), ag = ctx.createGain(); ag.gain.value = 0.12; amp.connect(ag); ag.connect(slosh.g.gain); amp.start(t0); amp.stop(t0 + 2.9);
  tone(ctx, out, t0, 2.7, 50, { type: 'sawtooth', peak: 0.04, attack: 0.3 });
  tone(ctx, out, t0, 2.7, 100, { peak: 0.05, attack: 0.3 });
}

// Electric substation: mains hum with a buzzy edge.
export function humSound(ctx, out, noise, t0) {
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(out);
  tone(ctx, lp, t0, 2.4, 60, { peak: 0.2, attack: 0.25 });
  tone(ctx, lp, t0, 2.4, 120, { type: 'sawtooth', peak: 0.07, attack: 0.25 });
  tone(ctx, lp, t0, 2.4, 180, { peak: 0.04, attack: 0.25 });
  noiseVoice(ctx, out, noise, t0, 2.4, { type: 'bandpass', freq: 3000, q: 4, peak: 0.012, attack: 0.3, release: 2.4 });   // faint crackle
}

// Water pump: a motor whine, rushing water in the pipes and the pulse of the impeller.
export function pumpSound(ctx, out, noise, t0) {
  const m = tone(ctx, out, t0, 2.6, 140, { type: 'triangle', peak: 0.08, attack: 0.4 });
  m.o.frequency.setValueAtTime(90, t0); m.o.frequency.exponentialRampToValueAtTime(150, t0 + 0.6);
  tone(ctx, out, t0 + 0.2, 2.4, 290, { peak: 0.025, attack: 0.4 });
  const flow = noiseVoice(ctx, out, noise, t0, 2.6, { freq: 500, q: 1, peak: 0.18, attack: 0.5, release: 2.6 });
  const pulse = osc(ctx, 'sine', 3.2), pg = ctx.createGain(); pg.gain.value = 0.07; pulse.connect(pg); pg.connect(flow.g.gain); pulse.start(t0); pulse.stop(t0 + 2.7);
}

// Telecom room: electronic data beeps and chirps.
export function beepSound(ctx, out, noise, t0) {
  const notes = [1760, 2349, 1568, 2637, 1975, 2093, 1760, 2794];
  notes.forEach((f, i) => tone(ctx, out, t0 + i * 0.11 + (i > 3 ? 0.12 : 0), 0.07, f, { type: 'square', peak: 0.07, attack: 0.003 }));
  tone(ctx, out, t0 + 1.25, 0.25, 1200, { type: 'square', peak: 0.06, to: 2400 });                      // modem chirp
}

// Office desk phone: two electronic trills (a warbling tone flipping between two pitches ~20 times a second).
export function phoneSound(ctx, out, noise, t0) {
  for (let ring = 0; ring < 2; ring++) {
    const start = t0 + ring * 1.35, dur = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(0.09, start + 0.02);
    g.gain.setValueAtTime(0.09, start + dur - 0.04);
    g.gain.linearRampToValueAtTime(0, start + dur);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 1.2;   // small phone speaker
    g.connect(bp); bp.connect(out);
    for (const [type, mult, level] of [['square', 1, 0.5], ['sine', 2, 0.35]]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; og.gain.value = level;
      for (let k = 0, t = start; t < start + dur; k++, t += 1 / 40) o.frequency.setValueAtTime((k % 2 ? 1400 : 1100) * mult, t);
      o.connect(og); og.connect(g);
      o.start(start); o.stop(start + dur + 0.05);
    }
  }
}

// Shops: a cash register: keys tapped, the drawer sliding open with a thunk, the bell, then coins.
export function registerSound(ctx, out, noise, t0) {
  for (let k = 0; k < 3; k++) noiseVoice(ctx, out, noise, t0 + k * 0.09, 0.04, { type: 'bandpass', freq: 2600, q: 3, peak: 0.12, attack: 0.002, release: 0.04 });   // keys
  const slide = noiseVoice(ctx, out, noise, t0 + 0.32, 0.22, { type: 'bandpass', freq: 900, q: 1.2, peak: 0.16, attack: 0.02, release: 0.22 });
  slide.f.frequency.setValueAtTime(700, t0 + 0.32); slide.f.frequency.linearRampToValueAtTime(1500, t0 + 0.52);
  tone(ctx, out, t0 + 0.54, 0.12, 110, { peak: 0.2, attack: 0.003 });                                            // drawer stops
  for (const [f, p] of [[2637, 0.1], [3951, 0.05], [5274, 0.025]]) tone(ctx, out, t0 + 0.56, 1.1, f, { peak: p, attack: 0.002 });   // ka-ching
  for (let k = 0; k < 6; k++) {                                                                                  // coins
    const t = t0 + 0.75 + k * 0.05 + Math.random() * 0.03;
    for (const f of [4200 + Math.random() * 900, 6100 + Math.random() * 900]) tone(ctx, out, t, 0.12, f, { peak: 0.025, attack: 0.001 });
  }
}

// Lobbies: a crowd chatting: a murmur bed with many overlapping voices babbling in syllables.
export function crowdSound(ctx, out, noise, t0) {
  const dur = 2.8;
  noiseVoice(ctx, out, noise, t0, dur, { type: 'bandpass', freq: 520, q: 0.8, peak: 0.13, attack: 0.3, release: dur });   // murmur
  for (let v = 0; v < 9; v++) {
    const f0 = 95 + Math.random() * 140, start = t0 + Math.random() * 0.4;
    const voice = osc(ctx, 'sawtooth', f0), formant = ctx.createBiquadFilter(), g = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    formant.type = 'bandpass'; formant.Q.value = 4;
    g.gain.setValueAtTime(0.0001, start);
    let t = start;
    while (t < t0 + dur - 0.25) {
      const syl = 0.08 + Math.random() * 0.16, gap = Math.random() < 0.2 ? 0.25 + Math.random() * 0.3 : 0.03;
      formant.frequency.setValueAtTime(500 + Math.random() * 1400, t);
      voice.frequency.setValueAtTime(f0 * (0.85 + Math.random() * 0.4), t);
      g.gain.linearRampToValueAtTime(0.026 + Math.random() * 0.022, t + syl * 0.3);
      g.gain.linearRampToValueAtTime(0.0001, t + syl);
      t += syl + gap;
    }
    voice.connect(formant); formant.connect(g);
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; g.connect(pan); pan.connect(out); } else g.connect(out);
    voice.start(start); voice.stop(t0 + dur);
  }
}

// Recycling: a bag of aluminium cans being shaken: bursts of bright, tinny clinks.
export function cansSound(ctx, out, noise, t0) {
  for (let shake = 0; shake < 4; shake++) {
    const base = t0 + shake * 0.32;
    noiseVoice(ctx, out, noise, base, 0.2, { type: 'highpass', freq: 3000, q: 0.7, peak: 0.06, attack: 0.01, release: 0.2 });   // rattle
    const hits = 7 + Math.floor(Math.random() * 5);
    for (let k = 0; k < hits; k++) {
      const t = base + Math.random() * 0.22, f = 1800 + Math.random() * 2600;
      for (const m of [1, 1.47, 2.09]) tone(ctx, out, t, 0.06 + Math.random() * 0.06, f * m, { type: 'triangle', peak: 0.02 / m, attack: 0.001 });
    }
  }
}

// Residences: a two-tone "ding-dong" doorbell chime (struck metal bars ringing out with bell-like overtones).
export function doorbellSound(ctx, out, noise, t0) {
  for (const [t, f] of [[t0, 659.25], [t0 + 0.55, 523.25]]) {
    noiseVoice(ctx, out, noise, t, 0.03, { type: 'bandpass', freq: 3000, q: 2, peak: 0.04, attack: 0.001, release: 0.03 });   // striker tap
    for (const [m, p, d] of [[1, 0.16, 1.8], [2.76, 0.05, 0.7], [5.4, 0.02, 0.35], [2, 0.03, 1.2]]) tone(ctx, out, t, d, f * m, { peak: p, attack: 0.002 });
  }
}

// "Can't afford it": a soft two-note descending buzz (a low square through a lowpass), like a declined till.
export function deniedSound(ctx, out, noise, t0) {
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 0.7; lp.connect(out);
  for (const [dt, f, len] of [[0, 330, 0.13], [0.15, 220, 0.24]]) {
    const t = t0 + dt, g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.11, t + 0.01);
    g.gain.setValueAtTime(0.11, t + len - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    for (const [type, det, lvl] of [['square', 0, 0.5], ['sawtooth', -12, 0.35], ['sine', 0, 1]]) {
      const o = ctx.createOscillator(), og = ctx.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det; og.gain.value = lvl;
      o.connect(og); og.connect(g); o.start(t); o.stop(t + len + 0.02);
    }
    g.connect(lp);
  }
}

const INSPECT_SOUNDS = { register: registerSound, crowd: crowdSound, cans: cansSound, phone: phoneSound, elevator: elevatorSound, flush: flushSound, typing: typingSound, honk: honkSound, washer: washerSound, hum: humSound, pump: pumpSound, beeps: beepSound, doorbell: doorbellSound };

// ---------- player ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('skyreach.music.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('skyreach.music.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

export class MusicPlayer {
  constructor() {
    this.enabled = store.get('on', true);
    this.sfxOn = store.get('sfx', true);
    this.volume = store.get('vol', 0.6);
    this.trackIndex = store.get('track', 0) % TRACKS.length;
    this.ctx = null;
    this.onTrack = null;
    this.timer = null;
    // Browsers only allow audio after a user gesture: start on the first click or key press.
    const kick = () => { if (this.enabled) this.start(); };
    addEventListener('pointerdown', kick, { once: true });
    addEventListener('keydown', kick, { once: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend();
      else if (this.enabled || this.sfxOn) this.ctx.resume();
    });
  }

  get track() { return TRACKS[this.trackIndex]; }

  // The audio context is shared by the music and the sound effects; it is created on first use.
  ensureCtx() {
    if (this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.mixer = buildMixer(this.ctx, this.ctx.destination);
    this.mixer.master.gain.value = 0.0001;
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.volume;
    this.sfxBus.connect(this.ctx.destination);
    this.bar = 0;
    this.nextTime = this.ctx.currentTime + 0.2;
    return true;
  }

  start() {
    const fresh = !this.ctx;
    if (!this.ensureCtx()) return;
    if (fresh) this.announce();
    this.ctx.resume();
    this.mixer.master.gain.setTargetAtTime(this.volume * 0.9, this.ctx.currentTime, 0.6);
    if (!this.timer) this.timer = setInterval(() => this.pump(), 250);
    this.pump();
  }

  // Keep ~1.5 s of music scheduled ahead of the audio clock.
  pump() {
    const ctx = this.ctx;
    if (!ctx || !this.enabled || ctx.state !== 'running') return;
    if (this.nextTime < ctx.currentTime - 1) this.nextTime = ctx.currentTime + 0.1;   // after a stall, don't burst
    while (this.nextTime < ctx.currentTime + 1.5) {
      const track = this.track;
      if (this.bar >= trackBars(track)) {
        this.trackIndex = (this.trackIndex + 1) % TRACKS.length;
        store.set('track', this.trackIndex);
        this.bar = 0;
        this.nextTime += 3;   // a breath between pieces
        this.announce();
        continue;
      }
      scheduleBar(ctx, this.mixer, track, this.bar, this.nextTime);
      this.nextTime += (4 * 60) / track.bpm;
      this.bar++;
    }
  }

  announce() { this.onTrack?.(this.track.name); }

  setEnabled(on) {
    this.enabled = on;
    store.set('on', on);
    if (on) this.start();
    else if (this.ctx) {
      this.mixer.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.25);
      setTimeout(() => { if (!this.enabled) this.ctx.suspend(); }, 1200);
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    store.set('vol', this.volume);
    if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    if (this.ctx && this.enabled) this.mixer.master.gain.setTargetAtTime(this.volume * 0.9, this.ctx.currentTime, 0.1);
  }

  setSfx(on) { this.sfxOn = on; store.set('sfx', on); }

  // Construction sound for a newly built space: a short jackhammer rattle and a heavy thunk.
  playBuild() {
    if (!this.sfxOn || !this.ensureCtx()) return;
    const ctx = this.ctx, now = ctx.currentTime;
    if (this.lastBuild && now - this.lastBuild < 0.3) return;
    this.lastBuild = now;
    if (ctx.state !== 'running') ctx.resume();
    buildSound(ctx, this.sfxBus, this.mixer.noise, now + 0.02);
  }

  // Played when a purchase is refused for lack of money.
  playDenied() {
    if (!this.sfxOn || !this.ensureCtx()) return;
    const ctx = this.ctx;
    if (ctx.state !== 'running') ctx.resume();
    if (this.lastDenied && ctx.currentTime - this.lastDenied < 0.4) return;
    this.lastDenied = ctx.currentTime;
    deniedSound(ctx, this.sfxBus, this.mixer.noise, ctx.currentTime + 0.02);
  }

  // Short sound effects played when inspecting rooms (elevator chime, toilet flush, office phone).
  playSfx(name) {
    const fn = INSPECT_SOUNDS[name];
    if (!fn || !this.sfxOn || !this.ensureCtx()) return;
    const ctx = this.ctx;
    if (ctx.state !== 'running') ctx.resume();
    if (this.lastSfx === name && ctx.currentTime - this.lastSfxAt < 0.6) return;
    this.lastSfx = name; this.lastSfxAt = ctx.currentTime;
    fn(ctx, this.sfxBus, this.mixer.noise, ctx.currentTime + 0.02);
  }

  skip() {
    this.trackIndex = (this.trackIndex + 1) % TRACKS.length;
    store.set('track', this.trackIndex);
    if (!this.ctx || !this.enabled) { this.bar = 0; if (this.ctx) this.nextTime = this.ctx.currentTime + 0.2; this.announce(); return; }
    this.bar = 0;
    // Fade out what is already scheduled, then start the next piece.
    const m = this.mixer.master.gain, t = this.ctx.currentTime;
    m.setTargetAtTime(0.0001, t, 0.3);
    m.setTargetAtTime(this.volume * 0.9, t + 1.5, 0.5);
    this.nextTime = t + 1.6;
    this.announce();
  }
}
