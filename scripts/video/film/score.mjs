// NUNYA launch film — the score and sound design, synthesised from scratch and locked to cues.js.
// 120 BPM, D minor → D major at the brand reveal. Output: .video/film/score.wav (48 kHz stereo, 24-bit)
//   node scripts/video/film/score.mjs
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { CUES as C, DURATION, BEAT } from "./cues.js";

const SR = 48000;
const N = Math.ceil((DURATION + 0.2) * SR);
const bus = () => ({ L: new Float32Array(N), R: new Float32Array(N) });
const DRUMS = bus(), MUSIC = bus(), FX = bus(), VERB = bus(), DELAY = bus();
const TAU = Math.PI * 2;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const NOTE = (s) => { const m = s.match(/^([A-G])(#|b)?(-?\d)$/); return 12 * (+m[3] + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0); };
let seed = 12345;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const noise = () => rand() * 2 - 1;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// ── DSP pieces ───────────────────────────────────────────────────────────
class Biquad {
  constructor() { this.x1 = this.x2 = this.y1 = this.y2 = 0; }
  set(type, f, q = 0.707) {
    f = Math.min(f, SR * 0.45);
    const w = (TAU * f) / SR, c = Math.cos(w), s = Math.sin(w), a = s / (2 * q);
    let b0, b1, b2;
    if (type === "lp") { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
    else if (type === "hp") { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
    else { b0 = a; b1 = 0; b2 = -a; }
    const a0 = 1 + a;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = (-2 * c) / a0; this.a2 = (1 - a) / a0;
    return this;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}
function blepSaw(ph, dt) {
  let v = 2 * ph - 1;
  if (ph < dt) { const t = ph / dt; v -= t + t - t * t - 1; }
  else if (ph > 1 - dt) { const t = (ph - 1) / dt; v -= t * t + t + t + 1; }
  return v;
}
const pan = (p) => [Math.cos(((p + 1) * Math.PI) / 4), Math.sin(((p + 1) * Math.PI) / 4)];
/** Render a mono generator g(tt, i) into a bus. */
function voice(b, t0, dur, g, { gain = 1, p = 0, send = 0, sendBus = VERB } = {}) {
  const [gl, gr] = pan(p);
  const i0 = Math.max(0, Math.round(t0 * SR)), n = Math.min(N - i0, Math.round(dur * SR));
  for (let i = 0; i < n; i++) {
    const v = g(i / SR, i) * gain;
    b.L[i0 + i] += v * gl; b.R[i0 + i] += v * gr;
    if (send) { sendBus.L[i0 + i] += v * gl * send; sendBus.R[i0 + i] += v * gr * send; }
  }
}
/** Stereo generator g(tt) → [l, r]. */
function voice2(b, t0, dur, g, { gain = 1, send = 0 } = {}) {
  const i0 = Math.max(0, Math.round(t0 * SR)), n = Math.min(N - i0, Math.round(dur * SR));
  for (let i = 0; i < n; i++) {
    const [l, r] = g(i / SR, i);
    b.L[i0 + i] += l * gain; b.R[i0 + i] += r * gain;
    if (send) { VERB.L[i0 + i] += l * gain * send; VERB.R[i0 + i] += r * gain * send; }
  }
}
const env = (tt, a, dur, rel) => (tt < a ? tt / a : 1) * (tt > dur - rel ? clamp((dur - tt) / rel) : 1);

// ── instruments ──────────────────────────────────────────────────────────
const kickTimes = [];
function kick(t, g = 1, punch = 1) {
  kickTimes.push([t, g]);
  let ph = 0;
  voice(DRUMS, t, 0.7, (tt) => {
    const f = 46 + 120 * punch * Math.exp(-tt * 30);
    ph += f / SR;
    const body = Math.sin(TAU * ph) * Math.exp(-tt * 5.5);
    const click = noise() * Math.exp(-tt * 420) * 0.35;
    return Math.tanh((body + click) * 1.6) * 0.9;
  }, { gain: g });
}
function sub(t, g = 1, f0 = 58, f1 = 27, len = 2.6) {
  let ph = 0;
  voice(DRUMS, t, len, (tt) => {
    const f = f1 + (f0 - f1) * Math.exp(-tt * 2.2);
    ph += f / SR;
    return Math.tanh(Math.sin(TAU * ph) * 2.2) * Math.exp(-tt * (2.4 / len) * 1.4) * 0.8;
  }, { gain: g });
}
function snare(t, g = 1, p = 0, send = 0.35) {
  const bp = new Biquad().set("bp", 1900, 0.7), hp = new Biquad().set("hp", 400);
  let ph = 0;
  voice(DRUMS, t, 0.55, (tt) => {
    const bursts = [0, 0.011, 0.023].reduce((a, o) => a + (tt >= o ? Math.exp(-(tt - o) * 60) : 0), 0) * 0.5;
    const n = bp.run(hp.run(noise())) * (bursts + Math.exp(-tt * 14));
    ph += 185 / SR;
    return n * 1.6 + Math.sin(TAU * ph) * Math.exp(-tt * 30) * 0.35;
  }, { gain: g * 0.7, p, send });
}
function hat(t, g = 1, open = false, p = 0.2) {
  const hp = new Biquad().set("hp", 7600), hp2 = new Biquad().set("hp", 9000);
  voice(DRUMS, t, open ? 0.5 : 0.08, (tt) => hp2.run(hp.run(noise())) * Math.exp(-tt * (open ? 9 : 75)), { gain: g * 0.32, p, send: 0.06 });
}
function tick(t, g = 1, f = 2400, p = 0) {
  voice(FX, t, 0.12, (tt) => (Math.sin(TAU * f * tt) * Math.exp(-tt * 90) + noise() * Math.exp(-tt * 900) * 0.4) * 0.5, { gain: g, p, send: 0.25 });
}
/** The lime spark: an inharmonic glassy glint. */
function glint(t, g = 1, base = 1568, p = 0) {
  const parts = [[1, 1, 3.2], [2.756, 0.55, 4.5], [5.404, 0.32, 6], [8.933, 0.18, 8], [13.34, 0.1, 10]];
  voice(FX, t, 3.5, (tt) => {
    let v = 0;
    for (const [m, a, d] of parts) v += Math.sin(TAU * base * m * tt + m) * a * Math.exp(-tt * d);
    const shimmer = 1 + 0.15 * Math.sin(TAU * 7 * tt);
    return v * shimmer * 0.32 * Math.min(1, tt * 400);
  }, { gain: g, p, send: 0.75 });
}
function whoosh(t, dur, g = 1, f0 = 300, f1 = 6000, p0 = -0.8, p1 = 0.8) {
  const bp = new Biquad(), bp2 = new Biquad();
  voice2(FX, t, dur, (tt, i) => {
    const u = tt / dur;
    if (i % 32 === 0) { const f = f0 * (f1 / f0) ** u; bp.set("bp", f, 1.1); bp2.set("bp", f * 1.5, 1.4); }
    const n = noise();
    const v = (bp.run(n) + bp2.run(n) * 0.6) * Math.sin(Math.PI * u) ** 2 * 1.3;
    const [l, r] = pan(p0 + (p1 - p0) * u);
    return [v * l, v * r];
  }, { gain: g, send: 0.3 });
}
function riser(t, dur, g = 1) {
  const hp = new Biquad(), lp = new Biquad();
  let ph = 0, ph2 = 0;
  voice2(FX, t, dur, (tt, i) => {
    const u = tt / dur;
    if (i % 32 === 0) { hp.set("hp", 300 * 30 ** u, 0.8); lp.set("lp", 600 * 12 ** u, 1.2); }
    const f = 110 * 2 ** (u * 3);
    ph = (ph + f / SR) % 1; ph2 = (ph2 + (f * 1.006) / SR) % 1;
    const tone = lp.run(blepSaw(ph, f / SR) + blepSaw(ph2, f / SR)) * 0.25;
    const amp = u ** 2.2;
    const n = hp.run(noise()) * 0.6;
    return [(n + tone) * amp, (n * 0.95 + tone) * amp];
  }, { gain: g, send: 0.35 });
}
function swell(t, dur, g = 1) {
  const lp = new Biquad();
  voice2(FX, t, dur, (tt, i) => {
    const u = tt / dur;
    if (i % 32 === 0) lp.set("lp", 400 + 9000 * u ** 2, 0.7);
    const v = lp.run(noise()) * u ** 3;
    return [v, v * 0.96];
  }, { gain: g, send: 0.5 });
}
function boom(t, g = 1) {
  // a big cinematic impact: sub drop + low noise body + top transient
  sub(t, g * 1.0, 62, 26, 3.2);
  const lp = new Biquad().set("lp", 900, 0.6);
  voice2(FX, t, 2.5, (tt) => { const v = lp.run(noise()) * Math.exp(-tt * 3.2) * 0.9; return [v, v]; }, { gain: g * 0.8, send: 0.55 });
  const hp = new Biquad().set("hp", 3000);
  voice2(FX, t, 0.4, (tt) => { const v = hp.run(noise()) * Math.exp(-tt * 18) * 0.5; return [v, v * 0.9]; }, { gain: g, send: 0.4 });
}
/** Detuned polyBLEP-saw pad, stereo, low-passed. */
function pad(t, dur, notes, g = 1, cut0 = 700, cut1 = 1800, atk = 0.9, rel = 1.6) {
  for (const nm of notes) {
    const f = hz(typeof nm === "string" ? NOTE(nm) : nm);
    const lpL = new Biquad(), lpR = new Biquad();
    const det = [-0.11, 0.0, 0.1], ph = [rand(), rand(), rand(), rand(), rand(), rand()];
    voice2(MUSIC, t, dur + rel, (tt, i) => {
      if (i % 64 === 0) { const c = cut0 + (cut1 - cut0) * clamp(tt / Math.max(0.01, dur)); lpL.set("lp", c, 0.6); lpR.set("lp", c * 1.03, 0.6); }
      let l = 0, r = 0;
      for (let k = 0; k < 3; k++) {
        const fl = f * 2 ** (det[k] / 12 + 0.0018 * Math.sin(tt * 0.7 + k)), fr = f * 2 ** (-det[k] / 12 + 0.0018 * Math.sin(tt * 0.6 + k * 2));
        ph[k] = (ph[k] + fl / SR) % 1; ph[k + 3] = (ph[k + 3] + fr / SR) % 1;
        l += blepSaw(ph[k], fl / SR); r += blepSaw(ph[k + 3], fr / SR);
      }
      const e = env(tt, atk, dur + rel, rel) * 0.06;
      return [lpL.run(l) * e, lpR.run(r) * e];
    }, { gain: g, send: 0.55 });
  }
}
function bassNote(t, dur, m, g = 1) {
  const f = hz(m), lp = new Biquad().set("lp", 260, 0.9);
  let a = 0, b = 0;
  voice(MUSIC, t, dur + 0.05, (tt) => {
    a = (a + f / SR) % 1; b = (b + (f * 1.004) / SR) % 1;
    const e = Math.min(1, tt * 200) * Math.exp(-tt * 1.2) * (tt > dur - 0.03 ? clamp((dur + 0.05 - tt) / 0.08) : 1);
    return (Math.sin(TAU * a) * 0.8 + lp.run(blepSaw(b, f / SR)) * 0.35) * e;
  }, { gain: g * 0.55 });
}
function pluck(t, m, g = 1, p = 0) {
  const f = hz(m), lp = new Biquad();
  let a = 0, b = 0;
  voice(MUSIC, t, 0.6, (tt, i) => {
    if (i % 16 === 0) lp.set("lp", 500 + 4200 * Math.exp(-tt * 22), 1.1);
    a = (a + f / SR) % 1; b = (b + (f * 1.003) / SR) % 1;
    return lp.run(blepSaw(a, f / SR) * 0.6 + (b < 0.5 ? 0.4 : -0.4)) * Math.exp(-tt * 8) * 0.22;
  }, { gain: g, p, send: 0.25, sendBus: DELAY });
}
function stab(t, notes, g = 1) {
  for (const nm of notes) {
    const f = hz(NOTE(nm)), lp = new Biquad();
    let a = 0, b = 0;
    voice2(MUSIC, t, 1.4, (tt, i) => {
      if (i % 16 === 0) lp.set("lp", 300 + 5000 * Math.exp(-tt * 9), 0.9);
      a = (a + f / SR) % 1; b = (b + (f * 1.008) / SR) % 1;
      const v = lp.run(blepSaw(a, f / SR) + blepSaw(b, f / SR)) * Math.exp(-tt * 3.2) * 0.07;
      return [v, v];
    }, { gain: g, send: 0.6 });
  }
}

// ── harmony ──────────────────────────────────────────────────────────────
const CH = {
  Dm: { pad: ["D3", "F3", "A3", "C4", "E4"], root: "D2", arp: ["D5", "F5", "A5", "C6", "E5", "A5"] },
  Bb: { pad: ["Bb2", "D3", "F3", "A3", "C4"], root: "Bb1", arp: ["Bb4", "D5", "F5", "A5", "C6", "F5"] },
  F: { pad: ["F2", "A2", "C3", "E3", "G3"], root: "F2", arp: ["F5", "A5", "C6", "E5", "G5", "C6"] },
  C: { pad: ["C3", "E3", "G3", "D4", "G4"], root: "C2", arp: ["C5", "E5", "G5", "D6", "G5", "E5"] },
  Dmaj: { pad: ["D3", "F#3", "A3", "E4", "A4"], root: "D2", arp: [] },
};
const PROG = ["Dm", "Bb", "F", "C"];

// ── the arrangement ──────────────────────────────────────────────────────
// 01 HOOK — glint in the void, then the dive
glint(C.hit + 0.005, 0.9, 1568, 0);
sub(C.hit, 0.85, 70, 30, 1.6);
whoosh(C.rush - 0.05, C.freeze - C.rush + 0.1, 0.9, 180, 9000, -0.3, 0.3);
riser(C.rush, C.freeze - C.rush, 0.35);
for (let k = 0; k < 90; k++) {
  // data: a rain of tiny ticks that thickens as we dive
  const u = Math.sqrt(rand());
  tick(C.rush + u * (C.freeze - C.rush - 0.02), 0.08 + 0.12 * u, 2600 + rand() * 4200, rand() * 1.6 - 0.8);
}
// time stops: everything cuts, one low tone and a high ring hang in the air
sub(C.freeze, 0.22, 48, 38, 1.1);
voice(FX, C.freeze, 1.1, (tt) => Math.sin(TAU * 1175 * tt) * Math.exp(-tt * 2.5) * 0.05 * Math.min(1, tt * 50), { send: 0.8 });
tick(C.copyEvery, 0.35, 1800);
tick(C.copyPublic, 0.45, 2100);
stab(C.copyPublic + 0.35, ["D4", "A4"], 0.35); // "public." lands
swell(C.copyPublic + 0.6, C.map - C.copyPublic - 0.6, 0.22); // the held breath before the whip

// 02 BUILD — the map draws itself
whoosh(C.map - 0.2, 0.42, 0.7, 900, 5000, 0.7, -0.7);
kick(C.map, 0.8);
pad(C.map, C.drop - C.map - 0.15, CH.Dm.pad, 0.75, 300, 1100, 0.6, 0.25);
for (let t = C.map; t < C.push; t += BEAT) {
  const b = Math.round((t - C.map) / BEAT);
  if (b % 2 === 0 && t > C.map) kick(t, 0.6);
  bassNote(t, BEAT * 0.9, NOTE("D2"), 0.8);
  hat(t + BEAT / 2, 0.45);
}
for (const [t, notes] of [[C.who, ["D4", "A4"]], [C.much, ["F4", "C5"]], [C.often, ["A4", "E5"]]]) { stab(t, notes, 0.9); tick(t, 0.25, 2000); }
for (let k = 0; k < 6; k++) tick(C.often + 0.25 + k * 0.17, 0.12, 3200 + k * 300, k % 2 ? 0.5 : -0.5); // pulses along the lines
swell(C.forever - 0.5, 0.5, 0.5);
boom(C.forever, 0.7);
stab(C.forever, ["D3", "A3", "D4", "F4"], 1.1);
// riser + snare roll into silence
riser(C.push, C.gap - C.push, 0.9);
for (let t = C.push, step = 0.125; t < C.gap - 0.02; t += step, step = Math.max(0.03, step * 0.8)) snare(t, 0.25 + 0.6 * ((t - C.push) / (C.gap - C.push)), 0, 0.15);

// 03 REVEAL — the drop, the encryption wave, the orb is born
boom(C.drop, 1.15);
kick(C.drop, 1.0);
snare(C.drop, 0.8, 0, 0.6);
stab(C.drop, ["D3", "A3", "D4", "F4", "A4"], 1.3);
for (let k = 0; k < 28; k++) {
  // the wave: a descending sparkle of tiny glints sweeping across the stereo field
  const u = k / 28;
  voice(FX, C.drop + 0.05 + u * 0.7, 0.4, (tt) => Math.sin(TAU * (4200 - u * 2600) * tt) * Math.exp(-tt * 30) * 0.08, { p: -0.9 + u * 1.8, send: 0.5 });
}
swell(C.implode, C.orb - C.implode, 0.55);
glint(C.orb, 1.0, 1175, 0);
sub(C.orb, 0.8, 55, 28, 2.5);
pad(C.drop, C.vault - C.drop, CH.Dm.pad, 0.9, 500, 1600, 1.2, 0.5);
for (let t = C.orb + 2 * BEAT - (C.orb % (2 * BEAT)); t < C.vault - 0.01; t += BEAT) {
  const b = Math.round((t - C.drop) / BEAT) % 4;
  if (b === 0) kick(t, 0.85);
  if (b === 2) snare(t, 0.7, 0, 0.5);
  hat(t + BEAT / 2, 0.5);
  bassNote(t, BEAT * 0.95, NOTE("D2"), 0.9);
}
whoosh(C.phoneRise - 0.1, 1.3, 0.6, 250, 3500, -0.4, 0.4);
riser(C.phoneRise + 0.6, C.vault - C.phoneRise - 0.6, 0.5);

// 04 EXPERIENCE — the groove
for (let bar = 0; C.vault + bar * 4 * BEAT < C.peak - 0.01; bar++) {
  const t0 = C.vault + bar * 4 * BEAT;
  const ch = CH[PROG[bar % 4]];
  pad(t0, 4 * BEAT, ch.pad, 0.85, 900, 1500, 0.08, 0.4);
  for (let s = 0; s < 16; s++) {
    const t = t0 + s * (BEAT / 4);
    if (t >= C.peak - 0.01) break;
    if ([0, 6, 10].includes(s)) kick(t, s === 0 ? 1 : 0.75);
    if (s === 8) snare(t, 0.9, 0, 0.4);
    if (s % 2 === 0) hat(t, s % 4 === 2 ? 0.8 : 0.5, false, s % 4 === 0 ? -0.25 : 0.25);
    else hat(t, 0.25, false, 0.4);
    if (s % 2 === 0) bassNote(t, BEAT / 2 * 0.85, NOTE(ch.root) + (s === 14 ? 12 : 0), 0.95);
    pluck(t, NOTE(ch.arp[s % ch.arp.length]), 0.6 + 0.3 * (s % 4 === 0), s % 2 ? 0.45 : -0.45);
  }
}
for (const b of [C.send, C.pay, C.checkout]) { whoosh(b - 0.3, 0.55, 0.75, 500, 7000, -0.7, 0.7); hat(b, 0.9, true, 0); }
for (const t of [C.vault, C.send, C.pay, C.checkout]) tick(t + 0.3, 0.3, 2200);
riser(C.peak - 2.0, 2.0, 0.85);
for (let t = C.peak - 1.0, step = 0.125; t < C.peak - 0.02; t += step, step = Math.max(0.035, step * 0.85)) snare(t, 0.3 + 0.5 * (1 - (C.peak - t)), 0, 0.15);

// 05 PEAK — three phrases: two cuts, then the words land
[["Dm", C.peak], ["Bb", C.peak + 1.5], ["F", C.peak + 3.0]].forEach(([c, t0]) => {
  kick(t0, 1); snare(t0, 0.7, -0.2, 0.3); hat(t0, 0.8, true);
  kick(t0 + 0.25, 0.8); snare(t0 + 0.25, 0.6, 0.2, 0.3);
  for (let k = 0; k < 4; k++) tick(t0 + k * 0.0625, 0.15, 3000 + k * 500, k % 2 ? 0.6 : -0.6);
  boom(t0 + 0.5, 0.85);
  stab(t0 + 0.5, CH[c].pad.slice(0, 4), 1.2);
  pad(t0 + 0.5, 0.95, CH[c].pad, 0.9, 1200, 2400, 0.02, 0.5);
});
// tableau — the full release, building to the cut
{
  const t0 = C.tableau;
  boom(t0, 1.0);
  pad(t0, C.cut - t0 - 0.02, [...CH.Bb.pad, "F4", "Bb4"], 1.1, 800, 3200, 0.3, 0.02);
  for (let s = 0; t0 + s * (BEAT / 4) < C.cut - 0.01; s++) {
    const t = t0 + s * (BEAT / 4), q = s % 16;
    const ch = t < C.audience + 1 ? CH.Bb : CH.C;
    if ([0, 6, 10].includes(q)) kick(t, 1);
    if (q === 4 || q === 12) snare(t, 0.85, 0, 0.4);
    hat(t, q % 2 ? 0.3 : 0.6, false, q % 2 ? 0.35 : -0.35);
    if (q % 2 === 0) bassNote(t, BEAT / 2 * 0.85, NOTE(ch.root) + (q === 14 ? 12 : 0), 1);
    pluck(t, NOTE(ch.arp[q % ch.arp.length]) + (t > C.cut - 1 ? 12 : 0), 0.7, q % 2 ? 0.5 : -0.5);
  }
  tick(C.audience, 0.35, 2000);
  riser(C.cut - 1.4, 1.4, 1.0);
}

// 06 BRAND — hard cut, silence, then the logo sting resolves to D major
const L0 = C.logo;
swell(L0, 0.9, 0.28); // lid draws
[["E6", 0.62], ["F#6", 0.71], ["A6", 0.8]].forEach(([n, o], k) => voice(FX, L0 + o, 0.5, (tt) => Math.sin(TAU * hz(NOTE(n)) * tt) * Math.exp(-tt * 14) * 0.12 * Math.min(1, tt * 300), { p: -0.3 + k * 0.3, send: 0.6 })); // lashes
glint(L0 + 1.05, 1.1, 1175, 0.1); // the spark
sub(L0 + 1.05, 0.55, 50, 36, 2.6);
whoosh(L0 + 1.45, 0.9, 0.25, 600, 2600, 0.3, -0.3); // slide
[0, 0.07, 0.14, 0.21, 0.28].forEach((o, k) => voice(FX, L0 + 2.05 + o, 0.35, (tt) => Math.sin(TAU * hz(NOTE(["D5", "E5", "F#5", "A5", "D6"][k])) * tt) * Math.exp(-tt * 18) * 0.08, { send: 0.5, p: -0.4 + k * 0.2 })); // letters
pad(L0 + 1.05, DURATION - L0 - 2.4, CH.Dmaj.pad, 0.55, 400, 2000, 1.4, 1.2);
bassNote(L0 + 1.05, 3.5, NOTE("D2"), 0.4);
voice(FX, C.tagline, 0.01, () => 0);
stab(C.tagline, ["D4", "F#4", "A4", "E5"], 0.55);
sub(C.tagline, 0.4, 44, 36, 2.0);
tick(C.cta, 0.3, 2600);

// ── mix ──────────────────────────────────────────────────────────────────
// sidechain: kicks duck the music bus
const duck = new Float32Array(N).fill(1);
for (const [t, g] of kickTimes) {
  const i0 = Math.round(t * SR);
  for (let i = 0; i < SR * 0.4 && i0 + i < N; i++) duck[i0 + i] = Math.min(duck[i0 + i], 1 - 0.55 * g * Math.exp(-(i / SR) * 9));
}
// ping-pong delay on the arp send (dotted eighth)
{
  const d = Math.round(BEAT * 0.75 * SR), fb = 0.38;
  const lp = new Biquad().set("lp", 3500), lp2 = new Biquad().set("lp", 3500);
  for (let i = d; i < N; i++) {
    DELAY.L[i] += lp.run(DELAY.R[i - d]) * fb;
    DELAY.R[i] += lp2.run(DELAY.L[i - d]) * fb;
  }
  for (let i = 0; i < N; i++) { MUSIC.L[i] += DELAY.L[i] * 0.5; MUSIC.R[i] += DELAY.R[i] * 0.5; VERB.L[i] += DELAY.L[i] * 0.15; VERB.R[i] += DELAY.R[i] * 0.15; }
}
// Freeverb
function freeverb(inL, inR, room = 0.88, damp = 0.25) {
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map((n) => Math.round((n * SR) / 44100));
  const aps = [556, 441, 341, 225].map((n) => Math.round((n * SR) / 44100));
  const out = [new Float32Array(N), new Float32Array(N)];
  [inL, inR].forEach((inp, ch) => {
    const spread = ch ? 23 : 0;
    const cb = combs.map((n) => ({ buf: new Float32Array(n + spread), i: 0, f: 0 }));
    const ab = aps.map((n) => ({ buf: new Float32Array(n + spread), i: 0 }));
    const o = out[ch];
    for (let s = 0; s < N; s++) {
      const x = inp[s] * 0.015;
      let y = 0;
      for (const c of cb) {
        const v = c.buf[c.i];
        c.f = v * (1 - damp) + c.f * damp;
        c.buf[c.i] = x + c.f * room;
        if (++c.i >= c.buf.length) c.i = 0;
        y += v;
      }
      for (const a of ab) {
        const v = a.buf[a.i];
        a.buf[a.i] = y + v * 0.5;
        y = v - y;
        if (++a.i >= a.buf.length) a.i = 0;
      }
      o[s] = y;
    }
  });
  return out;
}
const [vL, vR] = freeverb(VERB.L, VERB.R);
// hard cut at C.cut: silence everything (including tails) until the logo
const cutI = Math.round(C.cut * SR), logoI = Math.round(C.logo * SR);
const L = new Float32Array(N), R = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const m = duck[i];
  let l = DRUMS.L[i] * 0.9 + MUSIC.L[i] * m * 0.85 + FX.L[i] * 0.9 + vL[i] * 0.55;
  let r = DRUMS.R[i] * 0.9 + MUSIC.R[i] * m * 0.85 + FX.R[i] * 0.9 + vR[i] * 0.55;
  if (i >= cutI && i < logoI) { l = 0; r = 0; }
  if (i >= cutI - 96 && i < cutI) { const k = (cutI - i) / 96; l *= k; r *= k; }
  L[i] = l; R[i] = r;
}
// bus glue: gentle soft clip, then peak-normalise; final loudness in ffmpeg
let peak = 0;
for (let i = 0; i < N; i++) { L[i] = Math.tanh(L[i] * 1.1); R[i] = Math.tanh(R[i] * 1.1); peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
const norm = 0.89 / peak;
// fade the very end
const fadeI = Math.round((DURATION - 1.2) * SR);
const buf = Buffer.alloc(44 + N * 6);
buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 6, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 6, 28); buf.writeUInt16LE(6, 32); buf.writeUInt16LE(24, 34);
buf.write("data", 36); buf.writeUInt32LE(N * 6, 40);
for (let i = 0; i < N; i++) {
  const f = i > fadeI ? Math.max(0, 1 - (i - fadeI) / (N - fadeI)) : 1;
  for (const [k, v] of [[0, L[i]], [1, R[i]]]) {
    const s = Math.max(-8388607, Math.min(8388607, Math.round(v * norm * f * 8388607)));
    buf.writeIntLE(s, 44 + i * 6 + k * 3, 3);
  }
}
const OUT = path.join(".video", "film");
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "score-raw.wav"), buf);
// master: two-pass-ish loudness to -14 LUFS, -1 dBTP
const meter = (file) => {
  const m = spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/I:\s+(-?[\d.]+) LUFS/g);
  return Number(m[m.length - 1].match(/-?[\d.]+/)[0]);
};
let gain = -14 - meter(path.join(OUT, "score-raw.wav"));
for (let pass = 0; pass < 3; pass++) {
  const r = spawnSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-i", path.join(OUT, "score-raw.wav"), "-af", `volume=${gain.toFixed(2)}dB,alimiter=limit=0.89:attack=3:release=60:level=false`, "-ar", "48000", "-c:a", "pcm_s24le", path.join(OUT, "score.wav")], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("ffmpeg mastering failed");
  const got = meter(path.join(OUT, "score.wav"));
  if (Math.abs(got + 14) < 0.3) break;
  gain += -14 - got; // the limiter eats a little loudness; nudge and retry
}
console.log("score →", path.join(OUT, "score.wav"), `(${DURATION}s)`);
