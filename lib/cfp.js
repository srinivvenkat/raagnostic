// The three-layer picture of sound that the FTA-Net melody model was trained on: a spectrum, a generalised cepstrum
// and the spectrum of that cepstrum, each on the same 320 pitch steps (60 an octave from 31 Hz).
// After Su and Yang, "Combining spectral and temporal representations for multipitch estimation" (2015).
import { fft } from './fft.js';

export const RATE = 8000, HOP = 80, BINS = 320;
const N = 4000, HALF = 1024;                 // 2 Hz apart; the window reaches this many samples each way
const LOW = 31, HIGH = 1250, OCTAVE = 60;
const TOP = 626, QTOP = 259;                 // spectrum and cepstrum bins in use
export const REACH = HALF;                   // samples needed after a frame's centre

export const binHz = k => LOW * 2 ** (k / OCTAVE);

// Triangular filters, stored as { from, weights } for each pitch step.
function filters(hz, count, first, last) {
  return Array.from({ length: BINS }, (_, i) => {
    if (!i) return { from: 0, w: [] };
    const a = binHz(i - 1), b = binHz(i), c = binHz(i + 1), from = first(a, c), to = Math.min(count, last(a, c)), w = [];
    if (hz === LINEAR && from >= to - 1) return { from, w: [1] };
    for (let j = from; j < to; j++) { const x = hz(j); w.push(x > a && x < b ? (x - a) / (b - a) : x > b && x < c ? (c - x) / (c - b) : 0); }
    return { from, w };
  });
}
const LINEAR = j => RATE / 2 * j / (N / 2 - 1), QUEFRENCY = j => RATE / j;
const SPEC = filters(LINEAR, TOP, a => Math.round(a / 2), (a, c) => Math.round(c / 2) + 1);
const CEPS = filters(QUEFRENCY, QTOP, (a, c) => Math.round(RATE / c), a => Math.round(RATE / a) + 1);

const WINDOW = (() => {
  const L = 2 * HALF + 1, w = new Float64Array(L); let power = 0;
  for (let i = 0; i < L; i++) {
    const t = 2 * Math.PI * i / (L - 1);
    w[i] = .35875 - .48829 * Math.cos(t) + .14128 * Math.cos(2 * t) - .01168 * Math.cos(3 * t); power += w[i] ** 2;
  }
  return w.map(x => x / Math.sqrt(power));
})();

const ar = new Float64Array(N), ai = new Float64Array(N), scale = 1 / Math.sqrt(N);

function layer(filter, values, out, at) {
  for (let i = 0; i < BINS; i++) { const { from, w } = filter[i]; let s = 0; for (let k = 0; k < w.length; k++) s += w[k] * values[from + k]; out[at + i * 3] = Math.log1p(s); }
}
function finish(power, ceps, out, at) {   // power and ceps: N values each
  layer(SPEC, power, out, at); layer(CEPS, ceps, out, at + 2);
  ar.set(ceps); ai.fill(0); fft(ar, ai);
  for (let i = 0; i < N; i++) ar[i] = i < 16 || i >= N - 16 ? 0 : Math.max(0, ar[i] * scale);
  layer(SPEC, ar, out, at + 1);
}

// Two frames at once, because a real transform wastes half the work. y holds the sound; a and b are the centres.
// Returns 2 x 320 x 3 values, before scaling.
const pa = new Float64Array(N), pb = new Float64Array(N), ca = new Float64Array(N), cb = new Float64Array(N);
export function pair(y, a, b) {
  ar.fill(0); ai.fill(0);
  for (let k = -HALF; k < HALF - 1; k++) { const w = WINDOW[k + HALF], i = k < 0 ? k + N : k; ar[i] = (y[a + k] || 0) * w; ai[i] = (y[b + k] || 0) * w; }
  fft(ar, ai);
  for (let i = 0; i < N; i++) {
    const j = i ? N - i : 0, xr = (ar[i] + ar[j]) / 2, xi = (ai[i] - ai[j]) / 2, yr = (ai[i] + ai[j]) / 2, yi = (ar[j] - ar[i]) / 2;
    pa[i] = (xr * xr + xi * xi) ** .12; pb[i] = (yr * yr + yi * yi) ** .12;
  }
  ar.set(pa); ai.set(pb); fft(ar, ai);   // both are even, so their transforms are real
  for (let i = 0; i < N; i++) { const cut = i < 6 || i >= N - 6; ca[i] = cut ? 0 : Math.max(0, ar[i] * scale) ** .6; cb[i] = cut ? 0 : Math.max(0, ai[i] * scale) ** .6; }
  const out = new Float32Array(2 * BINS * 3); finish(pa, ca, out, 0); finish(pb, cb, out, BINS * 3); return out;
}
