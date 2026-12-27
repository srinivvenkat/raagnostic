// Names the raaga. A melody is described by 3,720 numbers, in steps of 20 cents within one octave:
//   60: time on each pitch;  60: time on each pitch held steady;  60 x 60: which pitch follows which, 0.3 s later
// Each raaga is an average of such descriptions, learned by tools/learn_raaga.py. A clip is compared with every raaga
// after discounting the ways in which clips of one raaga differ from each other. Sa is judged together with the raaga:
// descriptions made with a wrong Sa have averages of their own, and a raaga has to beat those too.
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
const SOFT = .2, DOUBT = 1;
const together = a => { const top = Math.max(...a); return top + Math.log(a.reduce((s, v) => s + Math.exp(v - top), 0)); };

export class Raagas {
  constructor(buffer, list) {   // buffer: models/raaga.bin; list: lib/raagas.json
    const size = new Uint32Array(buffer, 0, 1)[0], head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))); let at = 4 + size;
    const f = n => { const a = new Float32Array(buffer, at, n); at += 4 * n; return a; }, b = n => { const a = new Int8Array(buffer, at, n); at += n; return a; };
    this.noise = head.noise; this.kept = head.kept; this.centre = f(SIZE); this.amount = f(head.kept); const waysBy = f(head.kept), meansBy = f(head.means), ways = b(head.kept * SIZE), means = b(head.means * SIZE);
    const row = (a, by, i) => Float64Array.from(a.subarray(i * SIZE, (i + 1) * SIZE), v => v * by[i]);
    this.ways = Array.from({ length: head.kept }, (_, i) => row(ways, waysBy, i)); this.list = list; this.means = Array.from({ length: head.means }, (_, i) => row(means, meansBy, i));
    this.wrong = this.means.splice(list.length); this.base = this.means.slice(); this.wrongHalf = this.wrong.map(m => this.halfOf(m)); this.examples = []; this.teach([]);
  }
  whiten(x) {   // discount the ways in which clips of one raaga differ
    const y = Float64Array.from(x); this.ways.forEach((w, k) => { let s = 0; for (let i = 0; i < SIZE; i++) s += w[i] * x[i]; s *= this.amount[k]; for (let i = 0; i < SIZE; i++) y[i] -= s * w[i]; });
    for (let i = 0; i < SIZE; i++) y[i] /= this.noise; return y;
  }
  halfOf(m) { const y = this.whiten(m); let s = 0; for (let i = 0; i < SIZE; i++) s += m[i] * y[i]; return s / 2; }
  // examples: [{ name, x }], descriptions of recordings that a person has named. They move the raaga's average, or start a new one.
  // One recording differs from the next far more than two raagas do, so the first few move the average only part of the way.
  teach(examples) {
    this.examples = examples; this.raagas = this.list.map((r, i) => ({ ...r, known: !!r.dataset, taught: 0, mean: this.base[i] }));
    for (const name of new Set(examples.map(e => e.name))) {
      const mine = examples.filter(e => e.name === name); let r = this.raagas.find(q => q.name === name); if (!r) this.raagas.push(r = { name, known: false, taught: 0, mean: new Float64Array(SIZE), fresh: true });
      const before = r.known ? 12 : 4, m = Float64Array.from(r.mean, v => v * before); for (const e of mine) for (let i = 0; i < SIZE; i++) m[i] += e.x[i] - this.centre[i];
      r.mean = m.map(v => v / (before + mine.length)); r.taught = mine.length;
    }
    for (const r of this.raagas) r.half = this.halfOf(r.mean);
  }
  scores(x) {   // how much better each raaga explains the clip than a wrong Sa does
    const y = this.whiten(x.map((v, i) => v - this.centre[i])), dot = m => { let s = 0; for (let i = 0; i < SIZE; i++) s += m[i] * y[i]; return s; };
    const wrong = together(this.wrong.map((m, i) => dot(m) - this.wrongHalf[i])); return this.raagas.map(r => dot(r.mean) - r.half - wrong);
  }
  // cents: melody above 55 Hz; guesses: [{ hz, share }] for Sa. Returns raagas and guesses with their shares, most likely first.
  judge(cents, guesses) {
    const rows = guesses.map(g => this.scores(describe(cents, 1200 * Math.log2(g.hz / 55))).map((s, i) => SOFT * s + Math.log(g.share + 1e-3) - (this.raagas[i].known || (this.raagas[i].taught && !this.raagas[i].fresh) ? 0 : DOUBT)));
    const by = this.raagas.map((_, i) => together(rows.map(r => r[i]))), all = together(by), sas = rows.map(together);
    const sort = a => a.sort((p, q) => q.share - p.share);
    return { raagas: sort(this.raagas.map((r, i) => ({ raaga: r, share: Math.exp(by[i] - all), hz: guesses[rows.reduce((b, r, k) => r[i] > rows[b][i] ? k : b, 0)].hz }))), guesses: sort(guesses.map((g, k) => ({ hz: g.hz, share: Math.exp(sas[k] - all) }))) };
  }
}
