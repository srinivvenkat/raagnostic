// Follows the leading melody of film and light music: the voice, and in the interludes the instrument that leads.
// Two networks look at the sound. One (RMVPE) is strong on voices among instruments, the other (Basic Pitch) hears every pitched note.
// Their pictures are added up, with more say for the voice where one is clearly heard, and the likeliest path through them is the melody.
import { fft } from './fft.js';

export const RATE = 16000, HOP = 160, MELS = 128, BINS = 360;             // the voice network: 10 ms steps, 20 cents a bin from 31.7 Hz
export const WIDE = 384, ASIDE = 64, NEW = WIDE - 2 * ASIDE;              // steps in one look, those only for context on each side, and those kept
export const NOTE_RATE = 22050, NOTE_HOP = 256, NOTE_WIDE = 43844, NOTE_ASIDE = 15, NOTE_NEW = 142, CONTOUR = 264;   // the notes network: three bins a semitone from 27.5 Hz
export const LOWEST = 10 * 2 ** (1997.3794084376191 / 1200);

// ---- the voice network's picture of the sound: 128 mel bands of 64 ms windows, as logarithms ----
const N = 1024, WINDOW = Float64Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
const FILTERS = (() => {
  const mel = f => 2595 * Math.log10(1 + f / 700), hz = m => 700 * (10 ** (m / 2595) - 1), a = mel(30), b = mel(8000), at = Array.from({ length: MELS + 2 }, (_, i) => hz(a + (b - a) * i / (MELS + 1)));
  return Array.from({ length: MELS }, (_, i) => { const [l, c, r] = [at[i], at[i + 1], at[i + 2]], from = Math.max(0, Math.ceil(l * N / RATE)), w = []; for (let k = from; k <= N / 2 && k * RATE / N < r; k++) { const f = k * RATE / N; w.push(Math.max(0, Math.min((f - l) / (c - l), (r - f) / (r - c))) * 2 / (r - l)); } return { from, w }; });
})();
const re = new Float64Array(N), im = new Float64Array(N);
// Bands of the steps from..from+WIDE, laid out as the network wants them: band by band. gain makes quiet recordings as loud as those it learned from.
export function bands(x, n, from, gain) {
  const out = new Float32Array(MELS * WIDE).fill(Math.log(1e-5)), power = [new Float64Array(N / 2 + 1), new Float64Array(N / 2 + 1)], sample = i => { i = i < 0 ? -i : i; return i < n ? x[i] * gain : 0; };
  for (let t = 0; t < WIDE; t += 2) {
    const a = (from + t) * HOP - N / 2, b = a + HOP; if (b + N <= 0 || a >= n) continue;
    for (let i = 0; i < N; i++) { re[i] = sample(a + i) * WINDOW[i]; im[i] = sample(b + i) * WINDOW[i]; } fft(re, im);   // two steps in one transform
    for (let k = 0; k <= N / 2; k++) { const j = k ? N - k : 0; power[0][k] = Math.hypot(re[k] + re[j], im[k] - im[j]) / 2; power[1][k] = Math.hypot(im[k] + im[j], re[j] - re[k]) / 2; }
    for (let q = 0; q < 2; q++) if (from + t + q >= 0) for (let m = 0; m < MELS; m++) { const { from: f, w } = FILTERS[m]; let s = 0; for (let k = 0; k < w.length; k++) s += w[k] * power[q][f + k]; out[m * WIDE + t + q] = Math.log(Math.max(s, 1e-5)); }
  }
  return out;
}

// ---- the melody ----
const FIRST = Math.ceil(60 * Math.log2(75 / LOWEST)), LAST = Math.floor(60 * Math.log2(1800 / LOWEST)), K = LAST - FIRST + 1;
const FAR = 25, AROUND = 50;                                              // bins a melody may glide in 10 ms; steps on each side over which a voice is judged
const VOICE = 2, FAINT = .3, BEHIND = .2, FROM = .4, TO = .8;             // say of the voice network, and its least share; share left to the other under a clear voice; how sure counts as none and as clear
const SHARP = 2.5, LEVEL = .2, HIGH = 1, TOP = 1.3;                       // contrast; the least loudness of a melody; how much higher parts are preferred when no voice leads, and up to how many octaves above A4
const GLIDE = .06, LEAP = 4, TURN = 1.5;                                  // price of a bin, of a leap to anywhere, and of starting or stopping
const hz = k => LOWEST * 2 ** ((k + FIRST) / 60), NOTE = Float64Array.from({ length: K }, (_, k) => 36 * Math.log2(hz(k) / 27.5)), TILT = Float64Array.from({ length: K }, (_, k) => HIGH * Math.max(-1.5, Math.min(TOP, Math.log2(hz(k) / 440))));

export class Tracker {
  constructor() { this.t = 0; this.best = new Float64Array(K).fill(-1e9); this.next = new Float64Array(K); this.none = 0; this.back = []; this.off = []; this.top = []; this.sum = 0; }
  // The voice network's rows arrive in order. Each is weighed once the steps around it are known, so call row() for all and step() while ready() allows.
  row(r) { let m = 0; for (const v of r) if (v > m) m = v; this.top.push(Math.min(1, m / .6)); }
  ready(last) { return last ? this.top.length : Math.max(0, this.top.length - AROUND); }
  step(r, c0, c1, w) {   // r: the voice row; c0, c1: the contour rows on either side in time, and how far between them
    const t = this.t, n = this.top.length; let sure = 0, count = 0; for (let i = Math.max(0, t - AROUND); i < Math.min(n, t + AROUND); i++) { sure += this.top[i]; count++; } sure = Math.max(0, Math.min(1, (sure / count - FROM) / (TO - FROM)));
    const s = new Float64Array(K), a = VOICE * (FAINT + (1 - FAINT) * sure), b = 1 - sure * (1 - BEHIND);
    for (let k = 0; k < K; k++) { const p = NOTE[k], i = Math.min(CONTOUR - 2, Math.floor(p)), f = Math.min(1, p - i), u = c0[i] * (1 - f) + c0[i + 1] * f, v = c1[i] * (1 - f) + c1[i + 1] * f; s[k] = a * r[k + FIRST] + b * (u * (1 - w) + v * w); }
    const back = new Int16Array(K + 1), off = new Int8Array(K), old = this.best, now = this.next; let top = 0; for (let k = 1; k < K; k++) if (old[k] > old[top]) top = k;
    const leap = old[top] - LEAP, start = this.none - TURN;
    for (let k = 0; k < K; k++) {
      let m = leap, from = top; if (start > m) { m = start; from = -1; }
      for (let j = Math.max(0, k - FAR), e = Math.min(K - 1, k + FAR); j <= e; j++) { const v = old[j] - GLIDE * Math.abs(j - k); if (v > m) { m = v; from = j; } }
      back[k] = from; now[k] = m + SHARP * Math.log(Math.max(s[k], .004) / LEVEL) + TILT[k] * (1 - sure);
      let q = 0, z = 0; for (let j = Math.max(0, k - 3); j <= Math.min(K - 1, k + 3); j++) { q += s[j] * (j - k); z += s[j]; } off[k] = z > 0 ? Math.max(-30, Math.min(30, Math.round(20 * q / z))) : 0;
    }
    const stop = old[top] - TURN; back[K] = stop > this.none ? top : -1; this.none = Math.max(this.none, stop);
    let high = this.none; for (let k = 0; k < K; k++) high = Math.max(high, now[k]); for (let k = 0; k < K; k++) now[k] -= high; this.none -= high;
    this.best = now; this.next = old; this.back.push(back); this.off.push(off); this.t++;
  }
  line(from) {   // the melody in hertz from that step on, 0 where there is none
    const out = new Float32Array(Math.max(0, this.t - from)); if (!this.t) return out; let k = 0; for (let j = 1; j < K; j++) if (this.best[j] > this.best[k]) k = j; if (this.none > this.best[k]) k = -1;
    for (let t = this.t - 1; t >= from; t--) { if (k >= 0) out[t - from] = hz(k) * 2 ** (this.off[t][k] / 1200); k = this.back[t][k < 0 ? K : k]; } return out;
  }
}

// ---- Carnatic music in which nobody sings ----
export const SPAN = 122; const LITTLE = .5, SOFT = 12;   // steps looked at on each side; share of melody below which a stretch needs help; decibels under the usual loudness that count as a pause
// line and loud: the singing found and the loudness around the stretch a..b. usual: how often each decibel was heard so far, kept from one call to the next.
// Answers whether hardly any singing was found although the music goes on, as when a veena or a violin plays alone.
export function thin(line, loud, a, b, usual) {
  const own = Array.from(loud.subarray(a, b)); for (const v of own) { const k = Math.max(0, Math.round(v + 100)); usual[k] = (usual[k] || 0) + 1; }
  let all = 0, top = usual.length - 1, sung = 0; usual.forEach(v => { all += v; }); for (let n = usual[top]; n < all * .1; n += usual[top] || 0) top--; for (const v of line) if (v > 0) sung++;
  return sung < LITTLE * line.length && own.sort((x, y) => x - y)[own.length >> 1] > top - 100 - SOFT;
}

// ---- what kind of music it is ----
export const TOGETHER = .3;   // a note counts from this strength
export function classes(notes, from, to) {   // the pitch classes sounding in each step of the notes network, as bits
  const out = new Uint16Array(to - from); for (let t = from; t < to; t++) for (let m = 0; m < 88; m++) if (notes[t * 88 + m] > TOGETHER) out[t - from] |= 1 << m % 12; return out;
}
// Carnatic music has a melody over a drone; film music has chords and a bass that move. So the two commonest pitch classes are left out and the rest counted.
export function chords(list) {
  const share = new Float64Array(12); for (const v of list) for (let m = 0; m < 12; m++) if (v >> m & 1) share[m]++;
  return [...share].sort((a, b) => b - a).slice(2).reduce((a, b) => a + b, 0) / Math.max(1, list.length);
}
// The limits were set on pop songs, bands, an orchestra, Carnatic singing with accompaniment, and voices alone or over a tanpura.
// chords: see above. clear: share of the sounding steps in which the one-voice network is sure. sounding: share of steps that sound. was: the answer so far.
export function kind({ chords, clear, sounding }, was) {
  if (chords > (was === 'film' ? .85 : .95) || clear < .15 && chords > .5) return 'film'; if (clear >= .72 || clear >= .55 && sounding < .85) return 'quick'; return 'careful';
}
