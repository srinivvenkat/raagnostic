// What the small notation network needs around it: the melody as a picture, the raaga's swaras as a mask, and how swaras follow each other.
export const LOW = -18, KEYS = 53, HOPS = 2, EDGE = 25;   // lowest row in semitones above Sa, rows out, steps of 10 ms to a frame, frames it looks to each side
const ROWS = KEYS, WIDE = 45;   // one row a semitone; how far a pitch spreads over the rows, in cents

// cents above Sa, one per frame, NaN in silence. Returns the network's inputs for frames 0 to T.
export function picture(cents, set) {
  const T = cents.length, x = new Float32Array(ROWS * T), m = new Float32Array(ROWS); for (let r = 0; r < ROWS; r++) m[r] = set.includes((((r + LOW) % 12) + 12) % 12) ? 1 : 0;
  for (let t = 0; t < T; t++) { const c = cents[t]; if (c !== c) continue; const at = c / 100 - LOW; for (let r = Math.max(0, Math.floor(at) - 2); r <= Math.min(ROWS - 1, Math.floor(at) + 3); r++) x[r * T + t] = Math.exp(-.5 * ((r - at) * 100 / WIDE) ** 2); }
  return { x, m, T };
}
// Octaves to take off a melody so that its middle lies where the network learned it.
export function octave(c) { const s = Float64Array.from(c).filter(v => v === v).sort(); return s.length ? Math.round((s[s.length >> 1] - 500) / 1200) : 0; }

// The cost of going from one swara to the next, in semitones above Sa, from counts in written notation: the raaga's own where there are any, else steps on its scale.
export function habits(counts, raaga, set, weight = .5) {
  const two = counts.two[raaga?.name] || {}, all = Object.values(counts.steps).reduce((a, b) => a + b, 0), m = set.length, mod = k => ((k % 12) + 12) % 12, rank = k => set.indexOf(mod(k)) + m * Math.floor(k / 12), PRIOR = 20, from = {}, memo = new Map();
  for (const k in two) { const a = k.split(',')[0]; from[a] = (from[a] || 0) + two[k]; }
  return (a, b) => { const key = 1000 * a + b; if (!memo.has(key)) { const step = (counts.steps[Math.max(-6, Math.min(6, rank(b) - rank(a)))] || 1) / all; memo.set(key, -weight * Math.log(((two[`${mod(a)},${b - a}`] || 0) + PRIOR * step) / ((from[mod(a)] || 0) + PRIOR))); } return memo.get(key); };
}
