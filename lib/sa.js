// Finding Sa. Two kinds of evidence are added up for every pitch class, in steps of 10 cents:
//   the drone:  which pitches keep sounding through the whole recording, and whether a Pa sounds above them
//   the melody: which notes the singer or player holds steady, and how the held notes lie around each candidate
import { fft } from './fft.js';

export const RATE = 16000, HOP = 4000;
export const FRAME = 8192;
const N = 2 * FRAME, DF = RATE / N, BASE = 55, SPAN = 600;   // SPAN: pitch steps of 10 cents, five octaves from 55 Hz
const LOWEST = 80, HIGHEST = 370;                           // where a drone string can be, in steps (87 to 466 Hz)
const hann = Float64Array.from({ length: FRAME }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (FRAME - 1)));
const step = hz => 120 * Math.log2(hz / BASE);

export class Drone {
  constructor() { this.hist = new Float64Array(SPAN); this.frames = 0; }
  frame(x) {   // FRAME samples at 16 kHz
    const re = new Float64Array(N), im = new Float64Array(N), hi = Math.floor(3500 / DF), mag = new Float64Array(hi + 2);
    for (let i = 0; i < FRAME; i++) re[i] = x[i] * hann[i];
    fft(re, im);
    let top = 0; for (let k = 0; k < mag.length; k++) { mag[k] = Math.hypot(re[k], im[k]); top = Math.max(top, mag[k]); }
    if (top < .5) return;   // silence: a tone at about -72 dB or less
    const sal = new Float64Array(SPAN), floor = top * 10 ** (-45 / 20);
    for (let k = Math.ceil(70 / DF); k <= hi; k++) {
      if (!(mag[k] > floor && mag[k] > mag[k - 1] && mag[k] >= mag[k + 1])) continue;
      const a = Math.log(mag[k - 1] + 1e-9), b = Math.log(mag[k] + 1e-9), c = Math.log(mag[k + 1] + 1e-9), hz = (k + .5 * (a - c) / (a - 2 * b + c)) * DF, amp = Math.sqrt(mag[k] / top);
      for (let h = 1; h <= 10; h++) {   // this peak may be the h-th harmonic of a lower note
        const s = Math.round(step(hz / h)); if (s < 4 || s > SPAN - 5) continue;
        for (let q = -3; q <= 3; q++) sal[s + q] += amp * .8 ** (h - 1) * Math.cos(q * Math.PI / 8) ** 2;
      }
    }
    const peaks = []; for (let s = LOWEST; s < HIGHEST; s++) if (sal[s] > sal[s - 1] && sal[s] >= sal[s + 1]) peaks.push(s);
    peaks.sort((p, q) => sal[q] - sal[p]); if (!peaks.length) return;
    for (const p of peaks.slice(0, 6)) this.hist[p] += sal[p] / sal[peaks[0]];
    this.frames++;
  }
}

const mod = (a, n) => (a % n + n) % n;
const BELL = (() => { const w = Array.from({ length: 13 }, (_, i) => Math.exp(-.5 * ((i - 6) / 2) ** 2)), s = w.reduce((a, b) => a + b); return w.map(x => x / s); })();
function smoothRoot(h) {   // a circular histogram, normalised, smoothed, square-rooted
  const sum = h.reduce((a, b) => a + b, 0) || 1;
  return Float64Array.from({ length: 120 }, (_, i) => Math.sqrt(BELL.reduce((s, w, k) => s + w * h[mod(i + k - 6, 120)], 0) / sum));
}

// Time spent on steady notes, by pitch class. cents: melody in cents above 55 Hz every 10 ms, NaN where silent.
export function steadyTime(cents) {
  const h = new Float64Array(120), W = 10;
  for (let i = 0; i + W <= cents.length; i++) {
    let lo = Infinity, hi = -Infinity, sum = 0;
    for (let k = i; k < i + W; k++) { const c = cents[k]; if (!(c === c)) { hi = Infinity; break; } lo = Math.min(lo, c); hi = Math.max(hi, c); sum += c; }
    if (hi - lo < 50) h[mod(Math.round(sum / W / 10), 120)]++;
  }
  return h;
}

// How held notes lie around Sa, one weight for each semitone above it. Learned from 200 recordings in the
// Carnatic part of the Indian Art Music Raga Recognition Dataset (CC BY 4.0) by tools/learn_sa.py.
const HELD = [23.4, -4.3, 4, -1.7, 2.9, 6.4, -4.8, 18.2, -4.9, 6.9, -5.3, -2.4];

// The best guesses at Sa, most likely first: [{ hz, share }]. share compares them with each other only.
export function candidates(drone, cents, count = 3) {
  const folded = new Float64Array(120); drone.hist.forEach((v, i) => folded[i % 120] += v);
  const d = smoothRoot(folded), m = smoothRoot(steadyTime(cents)), heard = drone.frames > 0, score = new Float64Array(120);
  for (let t = 0; t < 120; t++) {
    let s = heard ? 32 * (d[t] + .75 * d[(t + 70) % 120] - .3 * d[(t + 50) % 120]) : 0;
    for (let k = 0; k < 12; k++) s += .5 * HELD[k] * m[(t + 10 * k) % 120];
    score[t] = s;
  }
  const out = [], left = score.slice();
  while (out.length < count) {
    let k = 0; for (let i = 1; i < 120; i++) if (left[i] > left[k]) k = i;
    if (!(left[k] > -1e8)) break;
    out.push({ step: k, score: score[k] }); for (let q = -6; q <= 6; q++) left[mod(k + q, 120)] = -1e9;
  }
  const top = out[0].score, weight = out.map(o => Math.exp((o.score - top) / 2)), all = weight.reduce((a, b) => a + b);
  return out.map((o, i) => {
    // the octave: Sa of a voice or instrument lies between about 95 and 265 Hz, where its drone is strongest
    let best = null; for (let s = o.step; s < HIGHEST; s += 120) { const hz = BASE * 2 ** (s / 120); if (hz < 95 || hz > 265) continue; let v = 0; for (let q = -3; q <= 3; q++) v += drone.hist[s + q] || 0; if (!best || v > best.v) best = { s, v }; }
    let num = 0, den = 0; for (let q = -4; q <= 4; q++) { const v = drone.hist[best.s + q] || 0; num += v * q; den += v; }   // finer than a step
    return { hz: BASE * 2 ** ((best.s + (den ? num / den : 0)) / 120), share: weight[i] / all };
  });
}
