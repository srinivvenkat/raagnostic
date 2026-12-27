import test from 'node:test'; import assert from 'node:assert/strict'; import { clean, read } from '../lib/notes.js'; import { write, free, laid, asText, beats, TALAS } from '../lib/notation.js';
const line = (...parts) => clean(Float64Array.from(parts.flatMap(([s, f]) => Array.from({ length: Math.round(s * 100) }, (_, i) => typeof f === 'number' ? f : f(i / 100)))));
const MOHANAM = { up: 'S R2 G3 P D2 S', down: 'S D2 P G3 R2 S' }, get = (c, raaga = MOHANAM) => write(c, c.length, 0, read(c), raaga), names = p => p.flat().map(q => q.k);
const text = c => free(get(c)).map(p => asText(p.notes.map(q => ({ note: q, len: 2 * q.len, on: true }))));
test('held swaras, an octave up and down', () => assert.deepEqual(names(get(line([.3, 0], [.3, 200], [.3, 400], [.3, 700], [.3, 900], [.3, 1200], [.3, 900]))), [0, 2, 4, 7, 9, 12, 9]));
test('lengths: small one, capital two, comma and semicolon', () => assert.deepEqual(text(line([.2, 0], [.2, 200], [.4, 400], [.6, 700], [.8, 1200], [.2, -300])), ['s r G P , Ṡ ; ḍ'].map(t => t.normalize('NFD'))));
test('a pause starts a new phrase', () => assert.equal(get(line([.4, 0], [.4, 200], [.5, NaN], [.4, 400], [.4, 200])).length, 2));
test('a shake is one swara with the kampita sign', () => { const p = get(line([.4, 200], [1, t => 400 + 90 * Math.sin(2 * Math.PI * 5 * t)], [.4, 700])).flat(); assert.deepEqual(p.map(q => q.k), [2, 4, 7]); assert.equal(p[1].sign, 'kampita'); });
test('jaru up and down', () => { assert.equal(get(line([.4, 0], [.2, t => 3500 * t], [.4, 700])).flat().at(-1).sign, 'up'); assert.equal(get(line([.4, 700], [.2, t => 700 - 3500 * t], [.4, 0])).flat().at(-1).sign, 'down'); });
test('sphurita and pratyaghata are the same swara twice', () => { for (const [by, sign] of [[-200, 'sphurita'], [200, 'pratyaghata']]) { const p = get(line([.3, 400], [.07, 400 + by], [.3, 400])).flat(); assert.deepEqual(p.map(q => q.k), [4, 4]); assert.equal(p[1].sign, sign); } });
test('a cycle of Adi, with a note held over a beat', () => {
  const c = line([.8, 0], [.8, 200], [1.2, 400], [.4, 700], [.4, 900], [.4, 1200], [.8, 900], [1.6, 700]), taps = Array.from({ length: 8 }, (_, i) => i * 80), [cycle, more] = laid(get(c), taps, TALAS.adi);
  assert.equal(more, undefined); assert.deepEqual(cycle.map(b => asText(b)), ['S ;', 'R ;', 'G ;', '; P', 'D Ṡ', 'D ;', 'P ;', '; ;'].map(t => t.normalize('NFD')));
});
test('a tap out of place is evened out', () => { const t = beats([0, 80, 160, 255, 320, 400, 480]); assert.ok(Math.abs(t[3] - 240) < 6); });
test('silence and nothing at all', () => { assert.deepEqual(get(line([1, NaN])), []); assert.deepEqual(laid([], [0, 80], TALAS.adi), []); });
