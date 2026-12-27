// Names the raaga. A melody is described by 3,720 numbers, in steps of 20 cents within one octave:
//   60: time on each pitch;  60: time on each pitch held steady;  60 x 60: which pitch follows which, 0.3 s later
// Each raaga is an average of such descriptions, learned by tools/learn_raaga.py. A clip is compared with every raaga
// after discounting the ways in which clips of one raaga differ from each other. Sa is judged together with the raaga:
// descriptions made with a wrong Sa have averages of their own, and a raaga has to beat those too.
import { SWARAS } from './notes.js';
import { SEMITONE, touched, excess, fours } from './phrases.js';
const BINS = 60, DELAY = 30, SIZE = 2 * BINS + BINS * BINS, REACH = 3;
const BELL = (() => { const w = Array.from({ length: 2 * REACH + 1 }, (_, i) => Math.exp(-.5 * ((i - REACH) / .8) ** 2)), s = w.reduce((a, b) => a + b); return w.map(v => v / s); })();
const wrap = i => (i + BINS) % BINS;

// cents: melody every 0.01 s, NaN where silent; sa: Sa on the same scale
export function describe(cents, sa) {
  const n = cents.length, step = new Int16Array(n).fill(-1), pitch = new Float64Array(BINS), steady = new Float64Array(BINS), moves = new Float64Array(BINS * BINS);
  const bin = c => { const k = Math.floor((c - sa) / 20 + .5) % BINS; return k < 0 ? k + BINS : k; };
  for (let i = 0; i < n; i++) if (cents[i] === cents[i]) { step[i] = bin(cents[i]); pitch[step[i]]++; if (i >= DELAY && step[i - DELAY] >= 0) moves[step[i - DELAY] * BINS + step[i]]++; }
  for (let i = 0; i + 10 <= n; i++) { let lo = Infinity, hi = -Infinity, sum = 0; for (let k = i; k < i + 10; k++) { const c = cents[k]; if (c !== c) { hi = Infinity; break; } lo = Math.min(lo, c); hi = Math.max(hi, c); sum += c; } if (hi - lo < 50) steady[bin(sum / 10)]++; }
  const out = new Float64Array(SIZE), put = (a, at) => { let s = 0; for (const v of a) s += v; for (let i = 0; i < a.length; i++) out[at + i] = Math.sqrt(a[i] / Math.max(s, 1)); };
  const soft = a => a.map((_, i) => BELL.reduce((s, w, k) => s + w * a[wrap(i + k - REACH)], 0)); put(soft(pitch), 0); put(soft(steady), BINS);
  const half = new Float64Array(BINS * BINS), full = new Float64Array(BINS * BINS);
  for (let a = 0; a < BINS; a++) for (let b = 0; b < BINS; b++) { let s = 0; for (let k = 0; k < BELL.length; k++) s += BELL[k] * moves[a * BINS + wrap(b + k - REACH)]; half[a * BINS + b] = s; }
  for (let a = 0; a < BINS; a++) for (let k = 0; k < BELL.length; k++) { const from = wrap(a + k - REACH) * BINS; for (let b = 0; b < BINS; b++) full[a * BINS + b] += BELL[k] * half[from + b]; }
  put(full, 2 * BINS); return out;
}

// Set on real recordings whose Sa was not given. SOFT keeps the shares honest, and DOUBT holds back raagas known only by scale, or only from lessons.
// SUNG is the say of every four swaras touched in a row, as the 40 learned raagas sing them. A long recording repeats itself, so it counts as MANY fours at most.
// SCALE is the say of the scale by itself, because an average hides the short notes that tell neighbours apart.
// FIRST: how many songs the average predicted from the scale is worth, when songs of the raaga are learned beforehand. Its doubt then halves after four songs.
const FIRST = 12, SOFT = .2, DOUBT = 1, SCALE = .3, PHRASES = .5, SUNG = .02, MANY = 150, HELD = 5000;   // HELD: how many fours of a raaga's own it takes to outweigh what was known of it before
// A raaga with all the swaras of another and more (a parent) fits whatever is sung in the other (the child). It loses support when its extra swaras are
// not held as often as usual: less than SELDOM of that, by up to GAPS each time FULL seconds of swaras were held, at most LONG times.
// Only held swaras count, because gamakas touch swaras that a raaga does not have, and it takes time because a parent may not have reached them yet.
const SELDOM = .8, GAPS = .5, FULL = 60, LONG = 2, LITTLE = .01, DEEP = 3;
const together = a => { const top = Math.max(...a); return top + Math.log(a.reduce((s, v) => s + Math.exp(v - top), 0)); };

// Which swaras a raaga uses, and how: 0 both ways, 1 only going up, 2 only going down, 3 unused beside a used one, 4 unused
// sung: the way down as it sounds, where that differs from the way it is written
export function roles(raaga, sung) {
  const up = new Set(raaga.up.split(' ').map(s => SEMITONE[s])), down = new Set((sung && raaga.sung || raaga.down).split(' ').map(s => SEMITONE[s])), used = k => up.has((k + 12) % 12) || down.has((k + 12) % 12);
  return Array.from({ length: 12 }, (_, k) => up.has(k) ? (down.has(k) ? 0 : 1) : down.has(k) ? 2 : used(k - 1) || used(k + 1) ? 3 : 4);
}
// Seconds that each swara was held, in any octave: within 35 cents of it for at least 0.08 s
export function held(cents, sa) {
  const out = new Float64Array(12); let now = -1, n = 0;
  for (let i = 0; i <= cents.length; i++) { const v = i < cents.length ? (cents[i] - sa) / 100 : NaN, near = Math.round(v), k = Math.abs(v - near) <= .35 ? ((near % 12) + 12) % 12 : -1; if (k !== now) { if (now >= 0 && n >= 8) out[now] += n / 100; now = k; n = 0; } n++; }
  return out;
}
// The swaras that raaga b has and raaga a lacks, if b has all those of a; otherwise none
export function beyond(a, b) {
  if (!a.up || !b.up) return []; const [x, y] = [a, b].map(r => new Set(`${r.up} ${r.down}`.split(' ').map(s => SEMITONE[s]))); return [...x].every(k => y.has(k)) ? [...y].filter(k => !x.has(k)).sort((p, q) => p - q) : [];
}
export function measure(x) {   // for each swara: 1, six logarithms (sounding, held, reached and left going up and down) and their squares
  const a = Array.from({ length: 6 }, () => new Float64Array(12)), of = b => Math.floor((b + 2) / 5) % 12;
  for (let i = 0; i < BINS; i++) { a[0][of(i)] += x[i] ** 2; a[1][of(i)] += x[BINS + i] ** 2; }
  for (let i = 0; i < BINS; i++) for (let k = 0; k < BINS; k++) { const from = of(i), to = of(k), rise = (to - from + 12) % 12, v = x[2 * BINS + i * BINS + k] ** 2; if (rise >= 1 && rise <= 5) { a[2][to] += v; a[4][from] += v; } else if (rise >= 7) { a[3][to] += v; a[5][from] += v; } }
  return Array.from({ length: 12 }, (_, k) => { const z = a.map(b => (Math.log(b[k] + .004) + 3.5) / 1.5); return [1, ...z, ...z.map(v => v * v)]; });
}

// The fours of a melody and how often each turned up, for an example
export const counted = touches => { const by = new Map(); for (const k of fours(touches)) by.set(k, (by.get(k) || 0) + 1); return [...by]; };

export class Raagas {
  constructor(buffer, list) {   // buffer: models/raaga.bin; list: lib/raagas.json
    const size = new Uint32Array(buffer, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))); let at = 4 + size;
    const f = n => { const a = new Float32Array(buffer, at, n); at += 4 * n; return a; }, b = n => { const a = new Int8Array(buffer, at, n); at += n; return a; };
    this.noise = head.noise; this.fit = head.fit; this.phrases = head.phrases; this.roles = list.map(r => roles(r, true)); this.kept = head.kept; this.centre = f(SIZE); this.amount = f(head.kept); const waysBy = f(head.kept), meansBy = f(head.means), sungBy = f(head.sung), mix = f(list.length * head.sung); this.usual = f(head.fours); const keys = new Uint32Array(buffer, at, head.fours); at += 4 * head.fours; const ways = b(head.kept * SIZE), means = b(head.means * SIZE), sung = b(head.sung * head.fours);
    this.place = new Map([...keys].map((k, i) => [k, i])); this.sungBase = list.map((_, r) => { const o = new Float32Array(head.fours); for (let j = 0; j < head.sung; j++) { const w = mix[r * head.sung + j] * sungBy[j]; if (w) for (let i = 0; i < o.length; i++) o[i] += w * sung[j * o.length + i]; } return o; });
    const row = (a, by, i) => Float64Array.from(a.subarray(i * SIZE, (i + 1) * SIZE), v => v * by[i]);
    this.ways = Array.from({ length: head.kept }, (_, i) => row(ways, waysBy, i)); this.list = list; this.means = Array.from({ length: head.means }, (_, i) => row(means, meansBy, i));
    this.wrong = this.means.splice(list.length); this.base = this.means.slice(); this.wrongHalf = this.wrong.map(m => this.halfOf(m)); this.examples = []; this.teach([]);
  }
  whiten(x) {   // discount the ways in which clips of one raaga differ
    const y = Float64Array.from(x); this.ways.forEach((w, k) => { let s = 0; for (let i = 0; i < SIZE; i++) s += w[i] * x[i]; s *= this.amount[k]; for (let i = 0; i < SIZE; i++) y[i] -= s * w[i]; });
    for (let i = 0; i < SIZE; i++) y[i] /= this.noise; return y;
  }
  halfOf(m) { const y = this.whiten(m); let s = 0; for (let i = 0; i < SIZE; i++) s += m[i] * y[i]; return s / 2; }
  // What was learned beforehand from a few songs in raagas that the model knows only by scale: [{ name, songs, x, fours }], x being the average over the songs.
  prepare(lessons) {
    this.list = this.list.map((r, k) => {
      const e = lessons.find(e => e.name === r.name); if (!e || r.dataset) return r; const n = e.songs.length;
      this.base[k] = this.base[k].map((v, i) => (FIRST * v + n * (e.x[i] - this.centre[i])) / (FIRST + n)); this.sungBase[k] = this.swayed(this.sungBase[k], [e]); return { ...r, songs: n };
    }); this.teach(this.examples);
  }
  // examples: [{ name, x, fours, songs }], recordings that a person has named: their description, how often each four swaras turned up (optional),
  // and how many songs were averaged (1 if left out). They move the raaga's average and its phrases, or start a new raaga.
  // One recording differs from the next far more than two raagas do, so the first few move the average only part of the way.
  teach(examples) {
    this.examples = examples; this.raagas = this.list.map((r, i) => ({ ...r, known: !!r.dataset, learned: r.songs || 0, taught: 0, mean: this.base[i] }));
    for (const name of new Set(examples.map(e => e.name))) {
      const mine = examples.filter(e => e.name === name); let r = this.raagas.find(q => q.name === name); if (!r) this.raagas.push(r = { name, known: false, taught: 0, mean: new Float64Array(SIZE), fresh: true });
      const before = r.known ? 12 : 4 + (r.learned || 0), songs = mine.reduce((t, e) => t + (e.songs || 1), 0), m = Float64Array.from(r.mean, v => v * before); for (const e of mine) for (let i = 0; i < SIZE; i++) m[i] += (e.songs || 1) * (e.x[i] - this.centre[i]);
      r.mean = m.map(v => v / (before + songs)); r.taught = mine.length;
    }
    const open = this.raagas.filter(r => !r.rare || r.taught);
    for (const r of this.raagas) {   // extra: for each child, the swaras it lacks and the share of the held time they usually have in this raaga
      const usual = new Float64Array(12); let all = 0; for (let i = 0; i < BINS; i++) { const v = Math.max(0, r.mean[BINS + i] + this.centre[BINS + i]) ** 2; usual[Math.floor((i + 2) / 5) % 12] += v; all += v; }
      r.extra = open.includes(r) ? open.map(c => beyond(c, r)).filter(k => k.length).map(swaras => ({ swaras, usual: swaras.reduce((t, k) => t + usual[k], 0) / (all || 1) })) : [];
    }
    for (const r of this.raagas) r.half = this.halfOf(r.mean); this.sung = this.sungBase.slice(); const all = this.sungBase, any = i => all.reduce((t, w) => t + w[i], 0) / all.length;
    this.raagas.forEach((r, k) => { if (r.taught) this.sung[k] = this.swayed(all[k] || Float32Array.from(this.usual, (_, i) => any(i)), examples.filter(e => e.name === r.name)); });
  }
  swayed(scores, examples) {   // how much more often than usual the raaga has each four swaras, once those of the examples are counted in
    const heard = new Float64Array(scores.length); let n = 0; for (const e of examples) for (const [key, times] of e.fours || []) { const i = this.place.get(key); if (i !== undefined) { heard[i] += times; n += times; } }
    return n ? Float32Array.from(scores, (w, i) => Math.log(((HELD * Math.max(0, 1.3 * Math.exp(w) - .3) + heard[i] / this.usual[i]) / (HELD + n) + .3) / 1.3)) : scores;
  }
  scores(x) {   // how much better each raaga explains the clip than a wrong Sa does
    const y = this.whiten(x.map((v, i) => v - this.centre[i])), dot = m => { let s = 0; for (let i = 0; i < SIZE; i++) s += m[i] * y[i]; return s; };
    const wrong = together(this.wrong.map((m, i) => dot(m) - this.wrongHalf[i])); return this.raagas.map(r => dot(r.mean) - r.half - wrong);
  }
  fits(x) {   // how well the swaras heard fit each scale, against the average scale; 0 for a raaga without one
    const m = measure(x), by = Array.from({ length: 12 }, (_, k) => Array.from({ length: 5 }, (_, s) => m[k].reduce((t, v, j) => t + v * this.fit[s * 13 + j], 0)));
    const all = this.roles.map(r => r.reduce((t, s, k) => t + by[k][s], 0)), usual = all.filter((_, i) => !this.list[i].rare), mean = usual.reduce((a, b) => a + b) / usual.length; return this.raagas.map((_, i) => i < all.length ? all[i] - mean : 0);
  }
  phrased(touches) {   // how much more the phrases heard belong to each raaga than to any other; a new raaga starts from their average
    const at = fours(touches).map(k => this.place.get(k)).filter(i => i !== undefined), all = this.sung.map(w => at.reduce((s, i) => s + w[i], 0)), by = Math.min(1, MANY / (at.length || 1)); return all.map(v => by * v);
  }
  typical(cents, touches) {   // whether a raaga's typical phrases turn up more than usual; 0 for a raaga without known phrases
    let n = 0; for (const c of cents) if (c === c) n++; return this.raagas.map(r => this.phrases[r.name] && n ? excess(touches, n / 6000, this.phrases[r.name]) : 0);
  }
  unheard(seconds) {   // what each raaga loses because swaras that set it apart from a child of it are hardly held. seconds: from held
    const all = seconds.reduce((a, b) => a + b, 0), long = GAPS * Math.min(LONG, all / FULL); return this.raagas.map(r => all ? long * Math.min(DEEP, r.extra.reduce((most, e) => Math.max(most, Math.log(SELDOM * (e.usual + LITTLE) / (e.swaras.reduce((t, k) => t + seconds[k], 0) / all + LITTLE))), 0)) : 0);
  }
  // A rare raaga is left out until a recording of it has been named, because its scale alone would mislead.
  // line: melody in cents above 55 Hz; guesses: [{ hz, share }] for Sa. Returns raagas and guesses with their shares, most likely first.
  // without: gives the melody without the tanpura in its pauses, once Sa is supposed (optional)
  judge(line, guesses, without = () => line) {
    const rows = guesses.map(g => { const sa = 1200 * Math.log2(g.hz / 55), cents = without(sa), x = describe(cents, sa), t = touched(cents, sa), fit = this.fits(x), typical = this.typical(cents, t), sung = this.phrased(t), lost = this.unheard(held(cents, sa)); return this.scores(x).map((s, i) => SOFT * s + SCALE * fit[i] + PHRASES * typical[i] + SUNG * sung[i] - lost[i] + Math.log(g.share + 1e-3) - (this.raagas[i].rare && !this.raagas[i].taught ? 99 : this.raagas[i].known || (this.raagas[i].taught && !this.raagas[i].fresh) ? 0 : DOUBT * 4 / (4 + (this.raagas[i].learned || 0)))); });
    const by = this.raagas.map((_, i) => together(rows.map(r => r[i]))), all = together(by), sas = rows.map(together);
    const sort = a => a.sort((p, q) => q.share - p.share);
    return { raagas: sort(this.raagas.map((r, i) => ({ raaga: r, share: Math.exp(by[i] - all), hz: guesses[rows.reduce((b, r, k) => r[i] > rows[b][i] ? k : b, 0)].hz })).filter(q => !q.raaga.rare || q.raaga.taught)), guesses: sort(guesses.map((g, k) => ({ hz: g.hz, share: Math.exp(sas[k] - all) }))) };
  }
}

// Raagas that share all but one or two swaras with the first in the list, and what tells them apart. answer: raagas from judge
const WAYS = ['up and down', 'only going up', 'only going down'];
export function relatives(answer, count = 3) {
  const top = answer[0].raaga; if (!top.up) return []; const mine = roles(top), name = k => SWARAS[k];
  return answer.slice(1, 40).filter(q => q.raaga.up).map(q => {
    const his = roles(q.raaga), more = [], less = [], other = []; for (let k = 0; k < 12; k++) if (mine[k] !== his[k] && Math.min(mine[k], his[k]) < 3) (mine[k] > 2 ? more : his[k] > 2 ? less : other).push({ swara: k, name: name(k), way: WAYS[his[k]] || '' });
    return { raaga: q.raaga, more, less, other };
  }).filter(r => r.more.length + r.less.length <= 2).slice(0, count);
}
// The first raaga of the answer beside the likeliest other one that has all its swaras and more (its parent), or that lacks some of its swaras while these
// were hardly held (its child). names: the swaras between them; seconds: how long those were held, out of all
export function kindred(answer, cents, sa) {
  const s = held(cents, sa), all = s.reduce((a, b) => a + b, 0), top = answer[0].raaga, sum = swaras => swaras.reduce((t, k) => t + s[k], 0), say = (parent, child, swaras) => ({ parent, child, names: swaras.map(k => SWARAS[k]), seconds: sum(swaras), all, few: sum(swaras) < .05 * all });
  for (const { raaga } of answer.slice(1, 8)) { const more = beyond(top, raaga), less = beyond(raaga, top); if (more.length) return say(raaga, top, more); if (less.length && sum(less) < .05 * all) return say(top, raaga, less); }
  return null;
}
// Where a swara is most clearly touched: the longest stays within 35 cents of it, at least 0.06 s long. Seconds, in order, not closer than 1.5 s.
export function moments(cents, sa, swara, count = 3) {
  const found = []; let from = -1; for (let i = 0; i <= cents.length; i++) { const on = i < cents.length && Math.abs((((cents[i] - sa - swara * 100) % 1200) + 1800) % 1200 - 600) <= 35; if (on && from < 0) from = i; if (!on && from >= 0) { if (i - from >= 6) found.push([i - from, from / 100]); from = -1; } }
  return { total: found.length, best: found.sort((a, b) => b[0] - a[0]).reduce((o, f) => o.length < count && o.every(t => Math.abs(t - f[1]) > 1.5) ? [...o, f[1]] : o, []).sort((a, b) => a - b) };
}
