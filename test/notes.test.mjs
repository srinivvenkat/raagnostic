import test from 'node:test'; import assert from 'node:assert/strict'; import { clean, read, swara } from '../lib/notes.js';
const line = (...parts) => Float64Array.from(parts.flatMap(([s, f]) => Array.from({ length: Math.round(s * 100) }, (_, i) => f(i / 100))));
const wave = (mid, half, rate) => t => mid + half * Math.sin(2 * Math.PI * rate * t), flat = c => () => c, kinds = p => p.map(x => x.kind);
test('a held note is one steady note', () => { const p = read(clean(line([.6, flat(400)]))); assert.deepEqual(kinds(p), ['steady']); assert.equal(Math.round(p[0].centre), 400); });
test('a wide oscillation around G2 stays one movement with its real centre', () => {
  for (const rate of [3, 4, 5.5, 7]) { const p = read(clean(line([1, wave(300, 200, rate)]))).filter(x => x.kind === 'oscillation'); assert.equal(p.length, 1, 'rate ' + rate); assert.ok(Math.abs(p[0].centre - 300) < 15); assert.ok(Math.abs(p[0].rate - rate) < .3, `${rate} read as ${p[0].rate}`); assert.ok(Math.abs(p[0].extent - 400) < 45, `${p[0].extent}`); }
});
test('a slide between two held notes', () => { const p = read(clean(line([.4, flat(0)], [.2, t => t / .2 * 700], [.4, flat(700)]))); assert.deepEqual(kinds(p), ['steady', 'slide', 'steady']); });
test('light vibrato is still a steady note', () => assert.deepEqual(kinds(read(clean(line([.8, wave(700, 18, 5.5)])))), ['steady']));
test('a pause separates notes, a dropped frame does not', () => {
  assert.equal(read(clean(line([.3, flat(0)], [.2, flat(NaN)], [.3, flat(0)]))).length, 2);
  assert.equal(read(clean(line([.3, flat(0)], [.03, flat(NaN)], [.3, flat(0)]))).length, 1);
});
test('one or two wrong frames do not break a note', () => { const c = line([.5, flat(200)]); c[20] = 1400; c[21] = 1400; assert.deepEqual(kinds(read(clean(c))), ['steady']); });
test('swara names', () => { assert.deepEqual(swara(702), { name: 'P', off: 2, octave: 0 }); assert.deepEqual(swara(-110), { name: 'N3', off: -10, octave: -1 }); assert.equal(swara(1200).octave, 1); });
