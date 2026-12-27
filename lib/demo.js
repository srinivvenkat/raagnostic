// A made-up phrase with a drone: held notes, slides and wide oscillations on G2 and N2. No recording is used.
export const SA = 146.83;
const LINE = [   // seconds, how the pitch moves (cents above Sa)
  [1.2, () => 0], [.12, t => 60 * t / .12 * 5], [1.5, t => 300 + 100 * Math.sin(2 * Math.PI * 4.6 * t)], [.25, t => 300 + 200 * t / .25], [.7, () => 500], [.18, t => 500 + 200 * t / .18], [1.3, () => 700], [.35, null],
  [.5, () => 700], [.2, t => 700 + 300 * t / .2], [1.4, t => 1000 + 90 * Math.sin(2 * Math.PI * 5 * t)], [.3, t => 1000 + 200 * t / .3], [1.6, () => 1200], [.4, null],
  [.5, () => 1200], [.25, t => 1200 - 200 * t / .25], [.9, t => 1000 + 100 * Math.sin(2 * Math.PI * 5.2 * t)], [.15, t => 1000 - 100 * t / .15], [.35, () => 900], [.15, t => 900 - 200 * t / .15], [.9, () => 700], [.2, t => 700 - 200 * t / .2], [.4, () => 500],
  [1.2, t => 300 + 120 * Math.sin(2 * Math.PI * 4.8 * t)], [.2, t => 300 - 100 * t / .2], [.5, () => 200], [.25, t => 200 - 200 * t / .25], [1.8, () => 0]];
export const LENGTH = LINE.reduce((s, p) => s + p[0], 0) + 1.5;

// Adds a voice-like tone to y: harmonics shaped by two broad resonances. cents: above sa, one for each sample, NaN where silent
export function voice(y, cents, rate, sa) {
  let phase = 0, gain = 0, c = 0;
  for (let i = 0; i < y.length; i++) {
    const on = cents[i] === cents[i]; if (on) c += (cents[i] - c) * (gain < .01 ? 1 : 1 - Math.exp(-1 / (.012 * rate))); gain += ((on ? 1 : 0) - gain) / (.03 * rate);
    const hz = sa * 2 ** (c / 1200); phase = (phase + hz / rate) % 1; if (gain < 1e-3) continue;
    let v = 0; for (let h = 1; h <= 16 && h * hz < rate / 2; h++) { const f = h * hz; v += Math.sin(2 * Math.PI * h * phase) / h * (.25 + Math.exp(-(((f - 650) / 260) ** 2)) + .6 * Math.exp(-(((f - 1150) / 300) ** 2))); }
    y[i] += .28 * gain * v;
  }
}

export function demo(rate) {
  const n = Math.ceil(LENGTH * rate), y = new Float32Array(n), cents = new Float32Array(n).fill(NaN); let at = Math.round(.8 * rate);
  for (const [d, f] of LINE) { const m = Math.round(d * rate); if (f) for (let i = 0; i < m; i++) cents[at + i] = f(i / rate); at += m; }
  voice(y, cents, rate, SA);
  const strings = [[-500, 0], [0, .8], [0, 1.6], [-1200, 2.4]];   // the four strings of a tanpura
  for (const [k, start] of strings) for (let t = start - 3.2; t < LENGTH; t += 3.2) for (let i = Math.max(0, Math.round(t * rate)), e = Math.min(n, Math.round((t + 5) * rate)); i < e; i++) {
    const s = i / rate - t, hz = SA * 2 ** (k / 1200); let v = 0; for (let h = 1; h <= 12; h++) v += Math.sin(2 * Math.PI * h * hz * s) * .8 ** h * Math.exp(-s * (.5 + .05 * h)); y[i] += .045 * Math.min(1, s * 60) * v;
  }
  return y;
}
