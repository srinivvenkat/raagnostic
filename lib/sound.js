// Sounds made by the page: the melody as a plain tone, a drone, and a WAV file of either.
import { STEP } from './notes.js';

// Adds a melody to y. line: cents above base every 10 ms; from: the step at which y begins; shift: cents to move it by.
export function tone(y, line, rate, base, from = 0, shift = 0) {
  let ph = 0, g = 0, hz = 200; for (let i = 0; i < y.length; i++) { const at = from + i / rate / STEP, k = Math.floor(at), a = line[k], b = line[k + 1], live = k < line.length && a === a; if (live) hz = base * 2 ** (((b === b && Math.abs(b - a) < 300 ? a + (b - a) * (at - k) : a) + shift) / 1200); g += ((live ? .3 : 0) - g) * .004; ph += 2 * Math.PI * hz / rate; if (g > 1e-4) y[i] += g * (Math.sin(ph) + .4 * Math.sin(2 * ph) + .2 * Math.sin(3 * ph)); if (ph > 6283) ph -= 2000 * Math.PI; }
}
export const DRONE = [[1, .07], [2, .05], [3, .03], [4, .02], [.5, .05]];   // times Sa, loudness
export function drone(y, sa, rate) { for (const [r, v] of DRONE) for (let i = 0, w = 2 * Math.PI * sa * r / rate; i < y.length; i++) y[i] += v * Math.sin(w * i) * (1 + .3 * Math.sin(2 * Math.PI * .4 * r * i / rate)); }
export function wav(y, rate) {
  const out = new DataView(new ArrayBuffer(44 + 2 * y.length)), put = (at, s) => { for (let i = 0; i < 4; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  put(0, 'RIFF'); out.setUint32(4, 36 + 2 * y.length, true); put(8, 'WAVE'); put(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, rate, true); out.setUint32(28, 2 * rate, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); put(36, 'data'); out.setUint32(40, 2 * y.length, true);
  const pcm = new Int16Array(out.buffer, 44); for (let i = 0; i < y.length; i++) pcm[i] = Math.max(-1, Math.min(1, y[i])) * 32767; return new Blob([out], { type: 'audio/wav' });
}
// Steps a to b of a recording { rate, parts: [Int16Array] }, evened out in loudness, with soft edges.
export function cut(rec, a, b) {
  const from = Math.max(0, Math.round(a * STEP * rec.rate)), to = Math.min(rec.n, Math.round(b * STEP * rec.rate)), y = new Float32Array(Math.max(1, to - from)); let at = 0, top = .02;
  for (const p of rec.parts) { for (let i = Math.max(0, from - at), e = Math.min(p.length, to - at); i < e; i++) y[at + i - from] = p[i] / 32767; at += p.length; }
  for (const v of y) top = Math.max(top, Math.abs(v)); const edge = Math.min(y.length / 2, .01 * rec.rate); for (let i = 0; i < y.length; i++) y[i] *= .9 / top * Math.min(1, i / edge, (y.length - 1 - i) / edge); return y;
}
