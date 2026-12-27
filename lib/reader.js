// What the small notation network needs around it: the melody as a picture, the raaga's swaras as a mask, and how swaras follow each other.
import { SWARAS } from './notes.js';
import { SEMITONE } from './phrases.js';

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

// The aarohanam and avarohanam as rules: which steps belong going up and going down. scale: swaras as written, such as S G3 R2 G3 P; down: whether it falls.
// Returns the pitch classes in it, and the steps written in it as 'from,by', so that a turn such as G3 R2 G3 counts both ways.
export function written(scale, down) {
  const has = new Set(), steps = new Set(); let at = null;
  for (const n of scale.split(' ')) { const k = SEMITONE[n]; if (k === undefined) continue; has.add(k); if (at !== null) { let by = (((k - at) % 12) + 12) % 12; if (by > 6 || (by === 6 && down)) by -= 12; if (by) steps.add(`${at},${by}`); } at = k; }
  return { has, steps };
}
// The kind of a step: written in the scale ('next'), passing over swaras of its direction ('0' to '4'), or touching a swara that its direction leaves out ('from' or 'to').
export function kind(rule, a, by) {
  const way = by > 0 ? 'u' : 'd', side = by > 0 ? rule.up : rule.down, b = (((a + by) % 12) + 12) % 12; if (rule.up.steps.has(`${a},${by}`) || rule.down.steps.has(`${a},${by}`)) return way + 'next'; if (Math.abs(by) > 11) return way + 'far';
  let over = 0; for (let i = 1; i < Math.abs(by); i++) if (side.has.has((((a + (by > 0 ? i : -i)) % 12) + 12) % 12)) over++;
  const out = !side.has.has(a) ? 'from' : !side.has.has(b) ? 'to' : ''; return way + out + (out ? Math.min(over, 1) : Math.min(over, 4));
}
// The cost of going from one swara to the next, in semitones above Sa: from counts of the raaga's written notation where there are any, and from its scale.
export function habits(counts, raaga, set, weight = .5) {
  const all = SWARAS.join(' '), rule = { up: written(raaga?.up || all, false), down: written(raaga?.down || [...SWARAS].reverse().join(' '), true) }, two = counts.two[raaga?.name] || {}, mod = k => ((k % 12) + 12) % 12, PRIOR = 20, RARE = 1e-4, from = {}, total = {}, memo = new Map();
  for (const k in two) { const a = k.split(',')[0]; from[a] = (from[a] || 0) + two[k]; }
  const share = (a, by) => counts.kinds[kind(rule, a, by)] || RARE; for (const a of set) { total[a] = 0; for (let by = -16; by <= 16; by++) if (by && set.includes(mod(a + by))) total[a] += share(a, by); }
  return (a, b) => { const key = 1000 * a + b; if (!memo.has(key)) { const p = mod(a), chance = share(p, b - a) / total[p]; memo.set(key, -weight * Math.log(((two[`${p},${b - a}`] || 0) + PRIOR * chance) / ((from[p] || 0) + PRIOR))); } return memo.get(key); };
}
