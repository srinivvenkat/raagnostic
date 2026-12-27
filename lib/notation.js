// Turns a melody into written swaras.
import { SWARAS, runs } from './notes.js';
import { LOW, KEYS, HOPS } from './reader.js';
import { SEMITONE } from './phrases.js';

export const P = { near: 32, slow: 50, mix: .7, reach: 16, change: 3, least: 8, skip: .5, tail: 500, trust: .5 };
// The swaras a line can be written in: those of the raaga, or all twelve.
export function swarasOf(raaga) {
  return raaga?.up ? [...new Set(`S ${raaga.up} ${raaga.down}`.split(' ').map(n => SEMITONE[n]).filter(k => k !== undefined))].sort((a, b) => a - b) : SWARAS.map((_, i) => i);
}
// cents: cleaned melody above Sa, every 10 ms, no gaps. Returns [{ a, b, k }], k in semitones above Sa.
// heard: { p, up, next } from the network: log chance of each swara in each frame, octaves taken off the melody, cost of going from one swara to the next. Without it, swaras are matched by distance.
export function follow(c, a, b, set, off, heard, p = P) {
  const n = b - a; if (n < p.least) return [];
  let lo = Infinity, hi = -Infinity; for (let i = a; i < b; i++) { lo = Math.min(lo, c[i]); hi = Math.max(hi, c[i]); }
  const ks = []; for (let o = Math.floor(lo / 1200) - 1; o <= hi / 1200 + 1; o++) for (const s of set) { const k = 12 * o + s; if (100 * k > lo - 150 && 100 * k < hi + 150) ks.push(k); }
  if (!ks.length) return [];
  const m = ks.length, sum = new Float64Array(n + 1), cost = ks.map(() => new Float64Array(n + 1)); for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + c[a + i];
  const far = d => { d = Math.min(Math.abs(d), p.tail) / p.near; return d * d / 2; };
  for (let i = 0; i < n; i++) {   // the pitch itself counts less while it moves fast; its average over a third of a second counts throughout
    const u = Math.max(0, i - p.reach), v = Math.min(n, i + p.reach + 1), mid = (sum[v] - sum[u]) / (v - u), slope = Math.abs(c[a + Math.min(n - 1, i + 1)] - c[a + Math.max(0, i - 1)]) / 2, w = 1 / (1 + slope / p.slow);
    if (heard) { const f = Math.floor((a + i) / HOPS) * KEYS; for (let k = 0; k < m; k++) { const r = ks[k] - 12 * heard.up - LOW; cost[k][i + 1] = cost[k][i] - p.trust * (r >= 0 && r < KEYS ? heard.p[f + r] : -12); } continue; }
    for (let k = 0; k < m; k++) cost[k][i + 1] = cost[k][i] + .1 * ((1 - p.mix) * w * far(c[a + i] - 100 * ks[k]) + p.mix * far(mid - 100 * ks[k]));
  }
  const step = ks.map((from, j) => ks.map((to, k) => heard ? (j === k ? 0 : heard.next(from, to)) : p.change + p.skip * (Math.abs(j - k) - 1)));
  // best[k][i]: the cheapest reading of the first i steps that ends with swara k, which began at from[k][i] after swara prev[k][i]
  const best = ks.map(() => new Float64Array(n + 1).fill(Infinity)), from = ks.map(() => new Int32Array(n + 1)), prev = ks.map(() => new Int16Array(n + 1).fill(-1)), open = ks.map(() => ({ v: Infinity, i: 0, k: -1 }));
  for (let i = p.least; i <= n; i++) {
    const s = i - p.least, turn = off ? off(a + s) : 0;
    for (let k = 0; k < m; k++) {
      let v = Infinity, q = -1; if (!s) v = 0; else for (let j = 0; j < m; j++) if (j !== k) { const t = best[j][s] + turn + step[j][k]; if (t < v) { v = t; q = j; } }
      if (v - cost[k][s] < open[k].v) open[k] = { v: v - cost[k][s], i: s, k: q };
      best[k][i] = open[k].v + cost[k][i]; from[k][i] = open[k].i; prev[k][i] = open[k].k;
    }
  }
  let k = 0; for (let j = 1; j < m; j++) if (best[j][n] < best[k][n]) k = j;
  const out = []; for (let i = n; i > 0;) { const s = from[k][i], q = prev[k][i]; out.unshift({ a: a + s, b: a + i, k: ks[k] }); i = s; k = q; }
  return out;
}

const quantile = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(q * (s.length - 1))]; };
export const BREAK = { pause: 20, short: 12, leap: 5 }; const REST = 80;   // steps of silence that end a phrase, fewer before a leap of so many semitones; steps a steady note is held where a phrase can be divided

// line: cleaned melody, sa: Sa on the same scale, parts: from read(line). Returns phrases, each a list of notes
// { a, b, k, sign }: a and b in steps, k in semitones above Sa, sign a gamaka where one was heard.
// Signs follow Subbarama Dikshitar: kampita, etra (up) and irakka (down) jaru, sphurita and pratyaghata.
export function write(line, n, sa, parts, raaga, off, heard) {
  const c = Float64Array.from(line.subarray(0, n), v => v - sa), set = swarasOf(raaga), notes = [];
  for (const [a, b] of runs(c)) notes.push(...follow(c, a, b, set, off, heard));
  const kept = []; for (const q of notes) { const l = kept.at(-1); if (l && l.k === q.k && q.a - l.b < 5) l.b = q.b; else kept.push({ ...q, sign: '' }); }
  const out = []; let at = 0;
  for (const q of struck(shakes(kept, parts), c)) {
    while (at < parts.length && parts[at].b <= q.a) at++;
    let shaking = 0, held = 0; for (let i = at; i < parts.length && parts[i].a < q.b; i++) { const p = parts[i], over = Math.min(q.b, p.b) - Math.max(q.a, p.a); if (p.kind === 'oscillation') shaking += over; if (p.kind === 'steady') held = Math.max(held, over); }
    q.held = held;
    if (q.sign) { out.push(q); continue; }
    if (shaking > (q.b - q.a) / 2) q.sign = 'kampita';
    else { const s = parts.find(p => p.kind === 'slide' && p.b - p.a >= 12 && p.extent >= 180 && Math.abs((p.a + p.b) / 2 - q.a) < (p.b - p.a) / 2 + 3); if (s && out.length && q.a - out.at(-1).b < 5) q.sign = s.to > s.from ? 'up' : 'down'; }
    const two = q.sign === 'kampita' ? null : tapped(c, q); if (two) out.push({ ...q, b: two.at }, { ...q, a: two.at, sign: two.sign }); else out.push(q);
  }
  if (raaga?.up) { const names = {}; for (const n of `${raaga.up} ${raaga.down}`.split(' ')) if (n in SEMITONE) names[SEMITONE[n]] = n; for (const q of out) q.name = names[((q.k % 12) + 12) % 12]; }   // R3 in Nattai is not G2
  const phrases = []; for (const q of out) { const l = phrases.at(-1)?.at(-1); if (!l || q.a - l.b >= (Math.abs(q.k - l.k) >= BREAK.leap ? BREAK.short : BREAK.pause)) phrases.push([]); phrases.at(-1).push(q); }
  return phrases.filter(p => p.length > 1 || p[0].b - p[0].a >= 30);
}
// Swaras that the raaga does not have but the voice holds: { k, name, held: [{ a, b }] }, most often held first. Those only touched in a gamaka are not among them.
export const HELD = { least: 30, near: 35, often: 3 };   // steps a pitch is held, cents from the swara, and times before it says something about the raaga or Sa
export function outside(line, n, sa, parts, raaga) {
  if (!raaga?.up) return []; const set = swarasOf(raaga), found = {};
  for (const p of parts) {
    if (p.kind !== 'steady' || p.b > n || p.b - p.a < HELD.least) continue; const i = (p.a + p.b) >> 1, x = p.centre - sa, k = Math.round(x / 100), s = ((k % 12) + 12) % 12;
    if (line[i] === line[i] && Math.abs(x - 100 * k) <= HELD.near && !set.includes(s)) (found[s] ??= { k: s, name: SWARAS[s], held: [] }).held.push({ a: p.a, b: p.b });
  }
  return Object.values(found).sort((x, y) => y.held.length - x.held.length);
}
// One oscillation read as two swaras in turn (d s d s) is one shaken swara: the one it stays on longer.
function shakes(notes, parts) {
  const out = []; let i = 0;
  for (const p of parts) {
    if (p.kind !== 'oscillation') continue; while (i < notes.length && (notes[i].a + notes[i].b) / 2 < p.a) out.push(notes[i++]);
    let j = i; while (j < notes.length && (notes[j].a + notes[j].b) / 2 < p.b && (j === i || notes[j].a - notes[j - 1].b < 5)) j++;
    const run = notes.slice(i, j), ks = [...new Set(run.map(q => q.k))]; if (run.length < 4 || ks.length !== 2) continue;
    const time = k => run.reduce((s, q) => s + (q.k === k ? q.b - q.a : 0), 0); out.push({ ...run[0], b: run.at(-1).b, k: time(ks[0]) >= time(ks[1]) ? ks[0] : ks[1] }); i = j;
  }
  return [...out, ...notes.slice(i)];
}
// The voice drops and comes back to the same swara, too briefly for the swara below to be one of its own, or falls silent on the way: sphurita.
export const DROP = { brief: 18, longer: 1.5, gap: 15, reach: 8, depth: 350 };   // steps the drop may last, how much longer the swara on either side is, steps of silence, steps beside a silence where the drop shows, cents
function struck(notes, c) {
  const out = [], low = (a, b, k) => { let d = 0; for (let i = Math.max(0, a); i < b; i++) if (c[i] - 100 * k < d) d = c[i] - 100 * k; return -d; };
  for (let i = 0; i < notes.length; i++) {
    const q = notes[i], x = out.at(-1), next = notes[i + 1], long = q.b - q.a;
    if (x && next && q.k < x.k && next.k === x.k && long <= DROP.brief && q.a - x.b < 5 && next.a - q.b < 5 && Math.min(x.b - x.a, next.b - next.a) >= DROP.longer * long && low(q.a, q.b, x.k) >= DROP.depth) { const at = Math.round((q.a + q.b) / 2); x.b = at; out.push({ ...next, a: at, sign: 'sphurita' }); i++; continue; }
    if (x && q.k === x.k && q.a - x.b < DROP.gap && x.b - x.a >= DROP.reach && long >= DROP.reach && low(x.b - DROP.reach, q.a + DROP.reach, q.k) >= DROP.depth) { out.push({ ...q, sign: 'sphurita' }); continue; }
    out.push({ ...q });
  }
  return out;
}
// The same swara twice, the second struck from the swara below (sphurita) or above (pratyaghata): one quick turn away from a pitch and back.
export const TURN = { off: 70, depth: 250, wide: 18, side: 4 };   // cents away that begin a turn, and that it must reach; its longest and the swara's shortest part before and after, in steps
function tapped(c, q) {
  if (q.b - q.a < 24) return null; const mid = quantile(c.subarray(q.a, q.b), .5); let found = null;
  for (let i = q.a; i < q.b;) {
    if (!(Math.abs(c[i] - mid) >= TURN.off)) { i++; continue; }   // also a gap of a step or two
    let j = i, top = 0; for (; j < q.b && Math.abs(c[j] - mid) >= TURN.off; j++) if (Math.abs(c[j] - mid) > Math.abs(top)) top = c[j] - mid;
    if (i - q.a >= TURN.side && q.b - j >= TURN.side) { if (found || j - i > TURN.wide || Math.abs(top) < TURN.depth) return null; found = { at: Math.round((i + j) / 2), sign: top < 0 ? 'sphurita' : 'pratyaghata' }; }
    i = j;
  }
  return found;
}

// ---- lengths ----
// Without a tala: the length of one letter comes from the shorter notes, and every note is a whole number of letters.
export function unitOf(phrases) { const d = phrases.flat().map(q => q.b - q.a); return d.length ? Math.max(12, Math.min(30, quantile(d, .3))) : 17; }
export function free(phrases, u = unitOf(phrases)) {
  return phrases.map(p => ({ a: p[0].a, b: p.at(-1).b, notes: p.map((q, i) => ({ ...q, len: Math.max(1, Math.round(((p[i + 1]?.a ?? q.b) - q.a) / u)), dash: q.held >= REST && i > 0 && i < p.length - 1 })) }));
}
export const TALAS = {   // beats to tap in each part of the cycle, and letters to a beat
  adi: { name: 'Adi', parts: [4, 2, 2], letters: 4 }, rupaka: { name: 'Rupaka', parts: [1, 2], letters: 4 }, misra: { name: 'Misra Chapu', parts: [3, 2, 2], letters: 2 }, khanda: { name: 'Khanda Chapu', parts: [2, 3], letters: 2 }
};
// Evens out taps: each beat is where a line through its neighbours puts it. taps in steps.
export function beats(taps) {
  return taps.map((_, i) => { const a = Math.max(0, Math.min(taps.length - 7, i - 3)), w = taps.slice(a, a + 7), m = w.length, x = (m - 1) / 2, y = w.reduce((s, v) => s + v, 0) / m; let t = 0, b = 0; w.forEach((v, j) => { t += (j - x) * (v - y); b += (j - x) ** 2; }); return y + (b ? t / b : 0) * (i - a - x); });
}
// With a tala: cycles of beats of tokens. taps: beat times in steps, the first on samam. A token is { note, len, on }, len in half letters;
// on is false where a note goes on from the beat before, and note is null in silence.
export function laid(phrases, taps, tala) {
  if (taps.length < 3) return []; const at = beats(taps), step = at.at(-1) - at.at(-2), per = 2 * tala.letters, round = tala.parts.reduce((x, y) => x + y); at.push(at.at(-1) + step);
  const slots = new Array((at.length - 1) * per).fill(null), place = t => { let i = 0; while (i < at.length - 2 && t >= at[i + 1]) i++; return (i + (t - at[i]) / (at[i + 1] - at[i])) * per; };
  const all = phrases.flat(), ends = all.map((q, i) => { const next = all[i + 1]; return place(next && next.a - q.b < 60 ? next.a : q.b); });
  // Notes begin on whole letters. One that would vanish keeps half a letter if it lasted about that long, and is otherwise left out as part of a gamaka.
  all.forEach((q, i) => {
    const x = place(q.a), y = ends[i], full = v => 2 * Math.round(v / 2); let from = full(x), to = full(y); if (from === to) { if (y - x < 1) return; from = Math.round((x + y - 1) / 2); to = from + 1; }
    for (let s = Math.max(0, from); s < Math.min(slots.length, to); s++) slots[s] = q;
  });
  const cycles = []; let last = null;
  for (let b = 0; b < at.length - 1; b++) { if (b % round === 0) cycles.push([]); const beat = []; for (let s = b * per; s < (b + 1) * per; s++) { const q = slots[s], t = beat.at(-1); if (t && t.note === q) t.len++; else beat.push({ note: q, len: 1, on: !!q && q !== last }); last = q; } cycles.at(-1).push(beat); }
  return cycles;
}

// ---- letters ----
// A small letter is one unit and a capital two; a comma adds one and a semicolon two. A line above halves them. Dots above and below give the octave.
export function letters(note, len, on, numbers) {   // len in half letters -> [{ text, dot, half, note }]
  const out = [], name = note && (note.name || SWARAS[(note.k % 12 + 12) % 12]), octave = note ? Math.floor(note.k / 12) : 0; let whole = len >> 1; const half = len % 2;
  const put = (text, half, own) => out.push({ text, half, ...(own ? { number: numbers ? name.slice(1) : '', octave, sign: note.sign } : {}) });
  if (on && note) { if (whole >= 2) { put(name[0], false, true); whole -= 2; } else if (whole === 1) { put(name[0].toLowerCase(), false, true); whole = 0; } else { put(name[0].toLowerCase(), true, true); return out; } }
  for (; whole >= 2; whole -= 2) put(';', false); if (whole) put(',', false); if (half) put(',', true); return out;
}
export const SIGNS = { kampita: '∼', up: '/', down: '\\', sphurita: '∴', pratyaghata: '∵' };
const plain = (l, marks) => (l.sign && marks ? SIGNS[l.sign] : '') + l.text + (l.number || '') + (l.octave > 0 ? '\u0307' : l.octave < 0 ? '\u0323' : '');
export function asText(tokens, numbers, marks = true) {   // tokens: [{ note, len, on }]; half letters go in brackets
  let s = '', open = false; for (const t of tokens) for (const l of letters(t.note, t.len, t.on, numbers)) { if (l.half !== open) { s += l.half ? ' (' : ')'; open = l.half; s += open ? '' : ' '; } else if (s) s += ' '; s += plain(l, marks); } return (s + (open ? ')' : '')).trim();
}
