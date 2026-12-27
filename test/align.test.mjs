import test from 'node:test'; import assert from 'node:assert/strict'; import { phrasesOf, lineUp, octaves, transposed } from '../lib/align.js'; import { read } from '../lib/notes.js';
const line = (...parts) => Float64Array.from(parts.flatMap(([s, f]) => Array.from({ length: Math.round(s * 100) }, (_, i) => f(i / 100)))), flat = c => () => c, quiet = flat(NaN), wave = (mid, half, rate) => t => mid + half * Math.sin(2 * Math.PI * rate * t);
const phrase = line([.6, flat(0)], [.2, t => 1500 * t], [1.2, wave(300, 100, 5)], [.2, t => 300 + 2000 * t], [.8, flat(700)], [.15, t => 700 - 1300 * t], [.5, flat(500)]);
const slower = (c, by) => Float64Array.from({ length: Math.round(c.length * by) }, (_, i) => c[Math.min(c.length - 1, Math.round(i / by))]);
const gaps = (ref, take, at) => Array.from(ref, (c, i) => at[i] < 0 ? NaN : Math.abs(c - take[at[i]])).filter(d => d === d);
const share = (a, f) => a.filter(f).length / a.length;

test('phrases are cut at pauses, and a dropped frame is no pause', () => {
  const p = phrasesOf(line([.5, quiet], [2, flat(0)], [.1, quiet], [1, flat(200)], [.6, quiet], [2.5, flat(700)]), 670); assert.deepEqual(p.map(q => [q.a, q.b]), [[50, 360], [420, 670]]);
});
test('a scrap joins the phrase beside it, a cough alone is dropped', () => {
  const p = phrasesOf(line([2, flat(0)], [.4, quiet], [.6, flat(200)], [3, quiet], [.1, flat(500)], [3, quiet], [2, flat(0)]), 1110); assert.equal(p.length, 2); assert.equal(p[0].b, 300);
});
test('a long stretch is divided after a held note, with nothing lost', () => {
  const c = line([7, wave(300, 100, 5)], [1.5, flat(700)], [8, wave(500, 100, 5)]), p = phrasesOf(c, c.length, read(c)); assert.ok(p.length >= 2); assert.ok(p.some(q => Math.abs(q.b - 850) < 12), JSON.stringify(p)); assert.equal(p[0].a, 0); assert.equal(p.at(-1).b, c.length); p.slice(1).forEach((q, i) => assert.equal(q.a, p[i].b));
});
test('a phrase sung 10% slower, after a pause, lies on itself', () => {
  const take = Float64Array.from([...new Float64Array(80).fill(NaN), ...slower(phrase, 1.1), ...new Float64Array(60).fill(NaN)]), { at } = lineUp(phrase, take), d = gaps(phrase, take, at);
  assert.ok(d.length > .97 * phrase.length); assert.ok(share(d, v => v < 60) > .98, 'share within 60 cents, the allowance for a moving pitch: ' + share(d, v => v < 60)); assert.ok(Math.abs(at[300] - (80 + 330)) < 12, 'step 300 at ' + at[300]);
});
test('half speed also lines up', () => { const take = slower(phrase, 2), d = gaps(phrase, take, lineUp(phrase, take, .5).at); assert.ok(share(d, v => v < 25) > .9); });
test('a flat note stays flat after lining up', () => { const take = phrase.slice(); for (let i = 220; i < 300; i++) take[i] -= 60; const { at } = lineUp(phrase, take); assert.ok(Math.abs(phrase[260] - take[at[260]] - 60) < 1); });
test('what was not sung is not lined up', () => { const { at } = lineUp(phrase, phrase.slice(0, 220)); assert.ok(share([...at.slice(240)], j => j < 0) > .9, String(at.slice(240))); assert.ok(at[100] >= 0); });
test('a missing oscillation stays missing', () => { const take = phrase.slice(); take.fill(300, 80, 200); const { at } = lineUp(phrase, take), d = gaps(phrase, take, at).slice(80, 200); assert.ok(share(d, v => v > 40) > .5); });
test('time never runs backwards', () => { const take = slower(phrase, 1.3), { at } = lineUp(phrase, take); for (let i = 1; i < at.length; i++) if (at[i] >= 0 && at[i - 1] >= 0) assert.ok(at[i] >= at[i - 1]); });
test('silence lines up with nothing', () => { assert.ok(lineUp(phrase, new Float64Array(200).fill(NaN)).at.every(j => j === -1)); });
test('a voice an octave lower is moved up', () => { assert.equal(octaves(phrase, phrase.map(c => c - 1200)), 1200); assert.equal(octaves(phrase, phrase), 0); assert.equal(octaves(phrase, phrase.map(c => c - 1230)), 1200); });
test('another Sa is found, and one flat note is not another Sa', () => {
  for (const s of [-430, 250, 500]) assert.ok(Math.abs(transposed(phrase, slower(phrase.map(c => c + s), 1.1)) - s) < 15, `${s} read as ${transposed(phrase, slower(phrase.map(c => c + s), 1.1))}`);
  const one = phrase.slice(); for (let i = 220; i < 300; i++) one[i] -= 150; assert.equal(transposed(phrase, one), 0); assert.equal(transposed(phrase, phrase), 0);
});
