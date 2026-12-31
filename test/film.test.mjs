import test from 'node:test';
import assert from 'node:assert/strict';
import { thin, Tracker, bands, chords, kind, classes, LOWEST, BINS, CONTOUR, MELS, WIDE, RATE } from '../lib/film.js';

const bin = hz => 60 * Math.log2(hz / LOWEST), note = hz => 36 * Math.log2(hz / 27.5);
function bump(n, at, top) { const r = new Float32Array(n); for (let k = 0; k < n; k++) r[k] = top * Math.exp(-(((k - at) / 1.2) ** 2)); return r; }
function run(voices, leads) {
  const T = new Tracker(); voices.forEach(r => T.row(r)); while (T.t < T.ready(true)) { const i = T.t; T.step(voices[i], leads[i], leads[Math.min(i + 1, leads.length - 1)], 0); } return T.line(0);
}
const near = (hz, want) => Math.abs(1200 * Math.log2(hz / want)) < 25;

test('the voice is followed over a louder chord note, and the lead instrument once the voice stops', () => {
  const n = 600, voices = [], leads = []; for (let i = 0; i < n; i++) { const sung = i < 300; voices.push(bump(BINS, bin(sung ? 330 : 100), sung ? .8 : .02)); leads.push(bump(CONTOUR, note(sung ? 196 : 587), .6)); }
  const line = run(voices, leads); assert.ok(near(line[100], 330)); assert.ok(near(line[500], 587)); assert.equal(line.length, n);
});
test('silence stays silent, and a shake keeps its width', () => {
  const still = Array.from({ length: 200 }, () => new Float32Array(BINS)), none = Array.from({ length: 200 }, () => new Float32Array(CONTOUR)); assert.ok(run(still, none).slice(20).every(v => v === 0));
  const wave = i => 220 * 2 ** (Math.sin(i / 100 * 2 * Math.PI * 5) / 12), line = run(Array.from({ length: 300 }, (_, i) => bump(BINS, bin(wave(i)), .8)), Array.from({ length: 300 }, () => new Float32Array(CONTOUR)));
  for (let i = 100; i < 200; i++) assert.ok(near(line[i], wave(i)), `${i}: ${line[i]} for ${wave(i)}`);
});
test('the melody can be read piece by piece', () => {
  const T = new Tracker(); for (let i = 0; i < 200; i++) T.row(bump(BINS, bin(262), .8)); assert.equal(T.ready(false), 150); while (T.t < 150) T.step(bump(BINS, bin(262), .8), new Float32Array(CONTOUR), new Float32Array(CONTOUR), 0); assert.equal(T.line(100).length, 50); assert.ok(near(T.line(100)[20], 262));
});
test('bands are loudest where the tone is', () => {
  const x = Float32Array.from({ length: RATE * 3 }, (_, i) => .5 * Math.sin(2 * Math.PI * 1000 * i / RATE)), b = bands(x, x.length, 0, 1); let top = 0; for (let m = 0; m < MELS; m++) if (b[m * WIDE + 150] > b[top * WIDE + 150]) top = m;
  assert.ok(Math.abs(700 * (10 ** ((2595 * Math.log10(1 + 30 / 700) + (top + 1) * (2595 * Math.log10(1 + 8000 / 700) - 2595 * Math.log10(1 + 30 / 700)) / 129) / 2595) - 1) - 1000) < 40); assert.ok(b[WIDE - 1] < -11);
});
test('chords tell film music from a melody over a drone', () => {
  const drone = Array.from({ length: 700 }, (_, i) => 1 << 0 | 1 << 7 | 1 << [2, 4, 5, 9][Math.floor(i / 50) % 4] * (i % 3 ? 1 : 0)), song = Array.from({ length: 700 }, (_, i) => { const root = [0, 5, 7, 9][Math.floor(i / 175)]; return 1 << root | 1 << (root + 4) % 12 | 1 << (root + 7) % 12 | 1 << (root + 2) % 12; });
  assert.equal(kind({ chords: chords(drone), clear: .4, sounding: 1 }), 'careful'); assert.equal(kind({ chords: chords(song), clear: .2, sounding: 1 }), 'film'); assert.equal(kind({ chords: .5, clear: .8, sounding: .7 }), 'quick'); assert.equal(kind({ chords: .9, clear: .3, sounding: 1 }, 'film'), 'film');
  const notes = new Float32Array(2 * 88); notes[88 + 12] = .9; notes[88 + 3] = .1; assert.deepEqual([...classes(notes, 0, 2)], [0, 1]);
});
test('an instrument passage without singing is handed over, a pause and singing are not', () => {
  const usual = [], loud = v => new Float32Array(500).fill(v), sung = new Float32Array(500).fill(220), little = new Float32Array(500).fill(220, 0, 200), ask = (line, v) => thin(line, loud(v), 122, 378, usual);
  assert.equal(ask(sung, -20), false); assert.equal(ask(little, -22), true); assert.equal(ask(little, -45), false); assert.equal(ask(little, -20), true);
});
