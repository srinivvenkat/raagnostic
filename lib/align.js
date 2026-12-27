// Practice against a reference: cutting it into phrases, and lining a sung take up with a phrase.
// Melodies are cents every 10 ms, NaN where silent.
import { runs } from './notes.js';

const PAUSE = 25, SHORT = 150, NEAR = 100, LONG = 1200;   // steps of 10 ms: silence that ends a phrase; a phrase worth joining to one this near; a phrase worth dividing
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const voiced = a => Array.from(a).filter(c => c === c);

// Phrases of a melody: [{ a, b }] in steps, cut at pauses. parts: from read(line), used to divide long stretches on a held note.
export function phrasesOf(line, n, parts = []) {
  const out = [];
  for (const [a, b] of runs(line.subarray(0, n))) { const l = out.at(-1); if (l && a - l.b < PAUSE) l.b = b; else out.push({ a, b }); }
  const joined = []; for (const p of out.filter(p => p.b - p.a >= 20)) { const l = joined.at(-1); if (l && p.a - l.b < NEAR && Math.min(l.b - l.a, p.b - p.a) < SHORT && p.b - l.a <= LONG) l.b = p.b; else joined.push(p); }
  const divide = p => {
    if (p.b - p.a <= LONG) return [p]; const u = p.a + (p.b - p.a) * .25, v = p.b - (p.b - p.a) * .25; let best = { size: 0, at: Math.round((u + v) / 2) };
    for (let i = Math.ceil(u); i < v; i++) if (line[i] !== line[i]) { let j = i; while (j < v && line[j] !== line[j]) j++; if (3 * (j - i) > best.size) best = { size: 3 * (j - i), at: (i + j) >> 1 }; i = j; }   // a short breath is a better place than a held note
    for (const q of parts) if (q.kind === 'steady' && q.b > u && q.b < v && q.b - q.a > best.size) best = { size: q.b - q.a, at: q.b };
    return [...divide({ a: p.a, b: best.at }), ...divide({ a: best.at, b: p.b })];
  };
  return joined.filter(p => voiced(line.subarray(p.a, p.b)).length >= 30).flatMap(divide);
}

// Dynamic time warping. One step of either melody may cover up to three of the other, so a wrong note cannot be hidden by hurrying past it; only
// silence stretches freely. Sounds before or after the phrase in the take, and parts of the phrase left unsung, are skipped at a price.
const FAR = 400, GAP = 150, BEND = 12, SKIP = 60;   // cents: the most one step can cost; sound against silence; stretching time; leaving a step out
const WAYS = [[1, 1], [2, 1], [3, 1], [1, 2], [1, 3], [1, 0], [0, 1]];   // steps of the phrase, steps of the take; the last two only in silence
function warp(ref, take, step, speed, path) {   // speed: that of the take, as asked for
  const m = Math.ceil(ref.length / step), k = Math.max(1, Math.ceil(take.length * speed / step)), dir = path && new Uint8Array(m * k), t = Float64Array.from({ length: k }, (_, j) => take[Math.min(take.length - 1, Math.round(j * step / speed))]);
  const rows = Array.from({ length: 4 }, () => new Float64Array(k)), costs = Array.from({ length: 4 }, () => new Float64Array(k)); let end = { v: Infinity };
  for (let i = 0; i < m; i++) {
    const r = ref[i * step], R = q => rows[(i - q) & 3], C = q => costs[(i - q) & 3], row = R(0), c = C(0), r1 = R(1), r2 = R(2), r3 = R(3), c1 = C(1), c2 = C(2), rest = r !== r;
    for (let j = 0; j < k; j++) {
      const x = t[j], hush = x !== x; c[j] = rest ? hush ? 0 : GAP : hush ? GAP : Math.min(FAR, Math.abs(r - x)); let v = SKIP * (i + j), d = 0, w;   // way 0: the lined-up part begins here
      if (i && j) {
        if ((w = r1[j - 1]) <= v) { v = w; d = 1; }
        if (i > 1 && (w = r2[j - 1] + c1[j] + BEND) < v) { v = w; d = 2; } if (i > 2 && (w = r3[j - 1] + c1[j] + c2[j] + 2 * BEND) < v) { v = w; d = 3; }
        if (j > 1 && (w = r1[j - 2] + c[j - 1] + BEND) < v) { v = w; d = 4; } if (j > 2 && (w = r1[j - 3] + c[j - 1] + c[j - 2] + 2 * BEND) < v) { v = w; d = 5; }
      }
      if (i && rest && (w = r1[j] + BEND) < v) { v = w; d = 6; } if (j && hush && (w = row[j - 1] + BEND) < v) { v = w; d = 7; }
      row[j] = v + c[j]; if (path) dir[i * k + j] = d;
      if (i === m - 1 || j === k - 1) { const e = row[j] + SKIP * (m - 1 - i + k - 1 - j); if (e < end.v) end = { v: e, i, j }; }
    }
  }
  if (!path) return { cost: end.v / m };
  const pairs = []; for (let { i, j } = end; ;) {
    const d = dir[i * k + j]; pairs.push([i, j]); if (!d) break; const [p, q] = WAYS[d - 1]; for (let s = 1; s < p; s++) pairs.push([i - s, j]); for (let s = 1; s < q; s++) pairs.push([i, j - s]); i -= p; j -= q;
  }
  return { cost: end.v / m, pairs: pairs.reverse() };
}

// ref, take: the phrase and the take on one scale; speed: how fast the take was meant to be, 1 as the reference. Returns { cost, at }: at[i] is the step of the take that belongs to step i of the phrase, or -1.
export function lineUp(ref, take, speed = 1) {
  const at = new Int32Array(ref.length).fill(-1); if (!voiced(ref).length || !voiced(take).length) return { cost: Infinity, at };
  const step = ref.length * take.length > 4e7 ? 4 : 2, { cost, pairs } = warp(ref, take, step, speed, true), mid = []; for (const [i, j] of pairs) { const l = mid.at(-1); if (l && l.i === i) l.to = j; else mid.push({ i, from: j, to: j }); }
  mid.forEach((p, q) => { const a = (p.from + p.to) / 2, next = mid[q + 1], b = next ? (next.from + next.to) / 2 : a + 1; for (let s = 0; s < step && p.i * step + s < at.length; s++) at[p.i * step + s] = Math.min(take.length - 1, Math.round((a + (b - a) * s / step) * step / speed)); });
  return { cost, at };
}

// The whole octaves to move a take by, so that a voice an octave away from the reference still lies on it.
export function octaves(ref, take, speed = 1) {
  const d = (median(voiced(ref)) - median(voiced(take))) / 1200; if (d !== d) return 0;
  const lo = Math.floor(d), f = d - lo; if (f < .3) return 1200 * lo; if (f > .7) return 1200 * (lo + 1);
  const cost = o => warp(ref, take.map(c => c + 1200 * o), 5, speed).cost; return cost(lo) <= cost(lo + 1) ? 1200 * lo : 1200 * (lo + 1);
}

// How far the whole take lies above the phrase, when it matches much better there: the singer has another Sa. 0 when it does not.
export function transposed(ref, take, speed = 1) {
  if (voiced(take).length < 50) return 0; const cost = s => warp(ref, take.map(c => c - s), 5, speed).cost, here = cost(0); let best = { s: 0, v: here };
  for (let s = -600; s <= 600; s += 50) { const v = cost(s); if (v < best.v) best = { s, v }; }
  if (Math.abs(best.s) < 100 || best.v > .65 * here) return 0;
  const moved = take.map(c => c - best.s), { at } = lineUp(ref, moved, speed), off = []; at.forEach((j, i) => { const d = j < 0 ? NaN : moved[j] - ref[i]; if (Math.abs(d) < 100) off.push(d); });
  return best.s + (off.length ? median(off) : 0);
}
