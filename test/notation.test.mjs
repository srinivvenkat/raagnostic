import test from 'node:test'; import assert from 'node:assert/strict'; import { clean, read } from '../lib/notes.js'; import { write, free, laid, asText, beats, swarasOf, outside, TALAS } from '../lib/notation.js';
import { habits, picture, written, kind, KEYS, LOW } from '../lib/reader.js';
const line = (...parts) => clean(Float64Array.from(parts.flatMap(([s, f]) => Array.from({ length: Math.round(s * 100) }, (_, i) => typeof f === 'number' ? f : f(i / 100)))));
const MOHANAM = { up: 'S R2 G3 P D2 S', down: 'S D2 P G3 R2 S' }, get = (c, raaga = MOHANAM) => write(c, c.length, 0, read(c), raaga), names = p => p.flat().map(q => q.k);
const text = c => free(get(c)).map(p => asText(p.notes.map(q => ({ note: q, len: 2 * q.len, on: true }))));
test('held swaras, an octave up and down', () => assert.deepEqual(names(get(line([.3, 0], [.3, 200], [.3, 400], [.3, 700], [.3, 900], [.3, 1200], [.3, 900]))), [0, 2, 4, 7, 9, 12, 9]));
test('lengths: small one, capital two, comma and semicolon', () => assert.deepEqual(text(line([.2, 0], [.2, 200], [.4, 400], [.6, 700], [.8, 1200], [.2, -300])), ['s r G P , Ṡ ; ḍ'].map(t => t.normalize('NFD'))));
test('a pause starts a new phrase', () => assert.equal(get(line([.4, 0], [.4, 200], [.5, NaN], [.4, 400], [.4, 200])).length, 2));
test('a shake is one swara with the kampita sign', () => { const p = get(line([.4, 200], [1, t => 400 + 90 * Math.sin(2 * Math.PI * 5 * t)], [.4, 700])).flat(); assert.deepEqual(p.map(q => q.k), [2, 4, 7]); assert.equal(p[1].sign, 'kampita'); });
test('jaru up and down', () => { assert.equal(get(line([.4, 0], [.2, t => 3500 * t], [.4, 700])).flat().at(-1).sign, 'up'); assert.equal(get(line([.4, 700], [.2, t => 700 - 3500 * t], [.4, 0])).flat().at(-1).sign, 'down'); });
test('sphurita and pratyaghata are the same swara twice', () => { for (const [by, sign] of [[-300, 'sphurita'], [300, 'pratyaghata']]) { const p = get(line([.3, 400], [.07, 400 + by], [.3, 400])).flat(); assert.deepEqual(p.map(q => q.k), [4, 4]); assert.equal(p[1].sign, sign); } });
test('a cycle of Adi, with a note held over a beat', () => {
  const c = line([.8, 0], [.8, 200], [1.2, 400], [.4, 700], [.4, 900], [.4, 1200], [.8, 900], [1.6, 700]), taps = Array.from({ length: 8 }, (_, i) => i * 80), [cycle, more] = laid(get(c), taps, TALAS.adi);
  assert.equal(more, undefined); assert.deepEqual(cycle.map(b => asText(b)), ['S ;', 'R ;', 'G ;', '; P', 'D Ṡ', 'D ;', 'P ;', '; ;'].map(t => t.normalize('NFD')));
});
test('a tap out of place is evened out', () => { const t = beats([0, 80, 160, 255, 320, 400, 480]); assert.ok(Math.abs(t[3] - 240) < 6); });
test('silence and nothing at all', () => { assert.deepEqual(get(line([1, NaN])), []); assert.deepEqual(laid([], [0, 80], TALAS.adi), []); });
test('a short gap inside a swara', () => { const c = line([.4, 400], [.4, 400]); c[40] = NaN; assert.deepEqual(names(get(c)), [4]); });
test('the network decides where it has been heard', () => {
  const c = line([.4, 330]), T = 20, p = new Float32Array(KEYS * T).fill(-9); for (let t = 0; t < T; t++) p[t * KEYS + 2 - LOW] = -.1;   // it says R2 although the pitch is nearer G3
  assert.deepEqual(write(c, c.length, 0, read(c), MOHANAM, null, { p, up: 0, next: () => 1 }).flat().map(q => q.k), [2]);
});
test('habits: a step often written costs less', () => { const next = habits({ kinds: { unext: .4, dnext: .4, u1: .05 }, two: { X: { '0,2': 90, '0,4': 10 } } }, { name: 'X', up: 'S R2 G3 P D2 S', down: 'S D2 P G3 R2 S' }, [0, 2, 4, 7, 9]); assert.ok(next(0, 2) < next(0, 4)); assert.equal(next(12, 14), next(0, 2)); assert.ok(Number.isFinite(next(7, 9))); });
test('the scale says which steps belong going up and going down', () => {
  const bilahari = { up: written('S R2 G3 P D2 S', false), down: written('S N3 D2 P M1 G3 R2 S', true) };
  assert.equal(kind(bilahari, 4, 3), 'unext'); assert.equal(kind(bilahari, 5, 2), 'ufrom0'); assert.equal(kind(bilahari, 7, -2), 'dnext'); assert.equal(kind(bilahari, 7, -3), 'd1'); assert.equal(kind(bilahari, 9, 2), 'uto0');
  const sahana = { up: written('S R2 G3 M1 P M1 D2 N2 S', false), down: written('S N2 S D2 N2 D2 P M1 G3 M1 R2 G3 R2 S', true) }; assert.equal(kind(sahana, 5, 4), 'unext'); assert.equal(kind(sahana, 5, -3), 'dnext');
});
test('Nattai has R3, and is written so', () => { const r = { up: 'S R3 G3 M1 P D3 N3 S', down: 'S N3 P M1 R3 S' }; assert.deepEqual(swarasOf(r), [0, 3, 4, 5, 7, 10, 11]); assert.match(asText(free(get(line([.4, 0], [.4, 300], [.4, 500]), r))[0].notes.map(q => ({ note: q, len: 2 * q.len, on: true }))), /R/i); });
test('the picture of a pitch lies on its row, and silence is empty', () => { const { x, m, T } = picture(Float32Array.of(700, NaN), [0, 7]); assert.equal(x[(7 - LOW) * T], 1); assert.ok(x.every((v, i) => i % T === 0 || v === 0)); assert.equal(m[-LOW], 1); assert.equal(m[2 - LOW], 0); });
test('a janta pair: the voice drops deep and back, with or without a silence at the bottom', () => {
  const fall = t => 400 - 500 * Math.sin(Math.PI * t / .1), whole = get(line([.5, 400], [.1, fall], [.5, 400])).flat(), cut = get(line([.5, 400], [.05, t => 400 - 8000 * t], [.09, NaN], [.05, t => 8000 * t], [.5, 400])).flat();
  for (const p of [whole, cut]) { assert.deepEqual(p.map(q => q.k), [4, 4]); assert.equal(p[1].sign, 'sphurita'); }
});
test('a held lower swara between two is not a sphurita', () => assert.deepEqual(names(get(line([.3, 400], [.3, 0], [.3, 400]))), [4, 0, 4]));
test('a swara outside the raaga is never written, and is reported only when held', () => {
  const c = line([.5, 0], [.1, 100], [.5, 200], [.6, 500], [.5, 700]), odd = outside(c, c.length, 0, read(c), MOHANAM);
  assert.ok(names(get(c)).every(k => swarasOf(MOHANAM).includes(k))); assert.deepEqual(odd.map(s => [s.name, s.held.length]), [['M1', 1]]); assert.deepEqual(outside(c, c.length, 0, read(c), null), []);
});
