// Reads a melody line as steady notes and movements (gamakas).
// Steady notes follow Viraraghavan et al. (ISMIR 2017): within 0.3 semitone of their mean for at least 80 ms.
// Everything else is described by its turning points, and never rounded to the nearest semitone.
export const STEP = .01;   // seconds between values

const STEADY = 30, STEADY_MIN = 8;        // cents; steps
const DRIFT = 30;                         // cents a short steady note may move from its first value to its last; more is part of a slide
const SWING = 50;                         // cents a turn must stand out by
const HALF_MIN = 4, HALF_MAX = 28;        // steps from one turning point to the next in an oscillation
const LEVEL = 130;                        // cents that successive tops (or bottoms) of one oscillation may differ by

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

// Clears single wrong frames, joins gaps too short to be a pause, and drops specks. cents: NaN where silent.
export function clean(cents) {
  const n = cents.length, c = Float64Array.from(cents), out = new Float64Array(n);
  for (let i = 0; i < n; i++) {   // a frame far from its neighbours is a tracking error, so the middle value of five replaces it
    const near = []; for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) if (c[k] === c[k]) near.push(c[k]);
    const m = near.length ? median(near) : NaN; out[i] = c[i] === c[i] && near.length > 2 ? Math.abs(c[i] - m) > 180 ? m : c[i] : NaN;
  }
  for (let i = 1; i < n; i++) if (out[i] !== out[i] && out[i - 1] === out[i - 1]) {
    let j = i; while (j < n && out[j] !== out[j]) j++;
    if (j < n && j - i <= 6 && Math.abs(out[j] - out[i - 1]) < 400) for (let k = i; k < j; k++) out[k] = out[i - 1] + (out[j] - out[i - 1]) * (k - i + 1) / (j - i + 1);
    i = j;
  }
  for (const [a, b] of runs(out)) if (b - a < 6) out.fill(NaN, a, b);
  return out;
}
export function runs(c) {   // stretches without silence, also cut at jumps no voice makes in 10 ms
  const out = []; let a = -1;
  for (let i = 0; i <= c.length; i++) {
    const on = i < c.length && c[i] === c[i];
    if (a >= 0 && (!on || Math.abs(c[i] - c[i - 1]) > 350)) { out.push([a, i]); a = -1; }
    if (on && a < 0) a = i;
  }
  return out;
}

function turning(c, a, b) {   // tops and bottoms that stand out by SWING, ends included
  const pts = [{ i: a, c: c[a] }]; let hi = a, lo = a, way = 0;
  for (let i = a + 1; i < b; i++) {
    if (c[i] > c[hi]) hi = i; if (c[i] < c[lo]) lo = i;
    if (way >= 0 && c[hi] - c[i] >= SWING && hi > pts.at(-1).i - (way ? 0 : 1)) { if (hi > a) pts.push({ i: hi, c: c[hi], top: true }); way = -1; lo = i; hi = i; }
    else if (way <= 0 && c[i] - c[lo] >= SWING) { if (lo > a) pts.push({ i: lo, c: c[lo], top: false }); way = 1; hi = i; lo = i; }
  }
  pts.push({ i: b - 1, c: c[b - 1] }); return pts;
}

function oscillations(c, a, b) {
  const pts = turning(c, a, b), turns = pts.slice(1, -1), out = []; let k = 0;
  while (k < turns.length) {
    let j = k;
    while (j + 1 < turns.length) {
      const gap = turns[j + 1].i - turns[j].i, size = Math.abs(turns[j + 1].c - turns[j].c), same = j > k ? Math.abs(turns[j + 1].c - turns[j - 1].c) : 0;
      if (gap < HALF_MIN || gap > HALF_MAX || size > 600 || same > LEVEL) break; j++;
    }
    if (j - k >= 3) {   // at least four turning points: a cycle and a half
      const part = turns.slice(k, j + 1), tops = part.filter(p => p.top).map(p => p.c), lows = part.filter(p => !p.top).map(p => p.c), half = (part.at(-1).i - part[0].i) / (part.length - 1);
      const from = Math.max(a, Math.round(part[0].i - half / 2)), to = Math.min(b, Math.round(part.at(-1).i + half / 2) + 1), high = median(tops), low = median(lows);
      out.push({ kind: 'oscillation', a: from, b: to, low, high, centre: (low + high) / 2, extent: high - low, rate: 1 / (2 * half * STEP), cycles: (part.length - 1) / 2 }); k = j;
    } else k++;
  }
  for (let i = 1; i < out.length; i++) if (out[i].a < out[i - 1].b) out[i].a = out[i - 1].b;
  return out.filter(o => o.b - o.a >= 8);
}

function steadies(c, a, b) {   // the longest steady stretch first, then what is left on either side of it
  if (b - a < STEADY_MIN) return [];
  let best = null;
  for (let s = a; s + STEADY_MIN <= b; s++) {
    let sum = 0, lo = Infinity, hi = -Infinity;
    for (let e = s; e < b; e++) {
      sum += c[e]; lo = Math.min(lo, c[e]); hi = Math.max(hi, c[e]); const m = sum / (e - s + 1);
      if (hi - m > STEADY && e - s >= 3 || m - lo > STEADY && e - s >= 3) break;
      if (hi - m <= STEADY && m - lo <= STEADY && e - s + 1 >= STEADY_MIN && (e - s >= 15 || Math.abs(c[e] - c[s]) <= DRIFT) && (!best || e + 1 - s > best.b - best.a)) best = { a: s, b: e + 1 };
    }
  }
  if (!best) return [];
  const cents = mean(Array.from(c.subarray(best.a, best.b)));
  return [...steadies(c, a, best.a), { kind: 'steady', ...best, centre: cents, low: cents, high: cents }, ...steadies(c, best.b, b)];
}

function between(c, a, b) {   // a slide goes one way; anything with a turn in it is a turn
  if (b - a < 4) return [];
  let lo = Infinity, hi = -Infinity; for (let i = a; i < b; i++) { lo = Math.min(lo, c[i]); hi = Math.max(hi, c[i]); }
  if (hi - lo < 80) return [];
  const pts = turning(c, a, b), from = c[a], to = c[b - 1];
  return [{ kind: pts.length === 2 ? 'slide' : 'turn', a, b, low: lo, high: hi, centre: (lo + hi) / 2, extent: hi - lo, from, to }];
}

// cents: a cleaned melody. Returns the parts in order, each { kind, a, b, low, high, centre, ... } with a and b in steps.
export function read(cents) {
  const out = [];
  for (const [a, b] of runs(cents)) {
    const swings = oscillations(cents, a, b); let at = a;
    for (const o of [...swings, null]) {
      const end = o ? o.a : b, held = steadies(cents, at, end); let p = at;
      for (const s of [...held, null]) { out.push(...between(cents, p, s ? s.a : end)); if (s) { out.push(s); p = s.b; } }
      if (o) { out.push(o); at = o.b; }
    }
  }
  return out;
}

export const SWARAS = ['S', 'R1', 'R2', 'G2', 'G3', 'M1', 'M2', 'P', 'D1', 'D2', 'N2', 'N3'];
export function swara(cents) {   // cents above Sa -> nearest swara, how far off it is, and its octave (0 is the middle one)
  const k = Math.round(cents / 100); return { name: SWARAS[(k % 12 + 12) % 12], off: Math.round(cents - 100 * k), octave: Math.floor(k / 12) };
}
