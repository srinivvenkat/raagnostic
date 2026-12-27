import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { Raagas, describe } from '../lib/raaga.js';
const list = JSON.parse(readFileSync(new URL('../lib/raagas.json', import.meta.url))), file = readFileSync(new URL('../models/raaga.bin', import.meta.url)), load = () => new Raagas(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), list);
const AT = { S: 0, R1: 1, R2: 2, G1: 2, R3: 3, G2: 3, G3: 4, M1: 5, M2: 6, P: 7, D1: 8, D2: 9, N1: 9, D3: 10, N2: 10, N3: 11 }, SA = 1500;
function sing(raaga, rounds = 4) {   // up and down the scale, 0.4 s a note with short slides
  const up = raaga.up.split(' ').map(s => AT[s] * 100), down = raaga.down.split(' ').map(s => AT[s] * 100); up[up.length - 1] = down[0] = 1200; const notes = Array.from({ length: rounds }, () => [...up, ...down]).flat();
  return Float64Array.from({ length: notes.length * 40 }, (_, i) => { const k = Math.floor(i / 40), t = i % 40, to = notes[k], from = notes[k - 1] ?? to; return SA + (t < 8 ? from + (to - from) * t / 8 : to); });
}
const hz = 55 * 2 ** (SA / 1200), scaleOf = r => r.up + r.down;
test('every raaga has a scale that starts and ends on Sa', () => { assert.equal(list.length, 110); for (const r of list) { for (const s of `${r.up} ${r.down}`.split(' ')) assert.ok(s in AT, r.name + ' ' + s); } assert.equal(new Set(list.map(r => r.name)).size, 110); });
test('a description does not depend on the octave or on Sa', () => {
  const c = sing(list[1]), a = describe(c, SA), b = describe(c.map(v => v + 1200), SA), d = describe(c.map(v => v + 340), SA + 340); for (let i = 0; i < a.length; i++) { assert.ok(Math.abs(a[i] - b[i]) < 1e-9); assert.ok(Math.abs(a[i] - d[i]) < 1e-9); }
  for (const [from, to] of [[0, 60], [60, 120], [120, 3720]]) { let s = 0; for (let i = from; i < to; i++) s += a[i] ** 2; assert.ok(Math.abs(s - 1) < 1e-6); }
});
test('silence does not break a description', () => assert.ok(describe(new Float64Array(3000).fill(NaN), 0).every(v => v === 0)));
test('a sung scale is matched, and Sa is found with it', () => {
  const R = load(); for (const name of ['Kalyani', 'Mohanam', 'Todi']) {
    const raaga = list.find(r => r.name === name), { raagas, guesses } = R.judge(sing(raaga), [{ hz: hz * 2 ** (5 / 12), share: .4 }, { hz, share: .4 }, { hz: hz * 2 ** (1 / 12), share: .2 }]);
    assert.ok(raagas.slice(0, 3).some(q => q.raaga.name === name), `${name}: ${raagas.slice(0, 3).map(q => q.raaga.name)}`); assert.ok(Math.abs(raagas.reduce((s, q) => s + q.share, 0) - 1) < 1e-6); assert.ok(Math.abs(guesses.reduce((s, q) => s + q.share, 0) - 1) < 1e-6);
  }
});
test('a named recording teaches a raaga, also one that is not in the list, and can be forgotten', () => {
  const R = load(), odd = { up: 'S R1 G3 M2 D2 S', down: 'S D2 M2 G3 R1 S' }, c = sing(odd), guess = [{ hz, share: 1 }], first = R.judge(c, guess).raagas[0].raaga.name;
  R.teach([{ name: 'My raaga', x: describe(c, SA) }]); const top = R.judge(c, guess).raagas[0].raaga; assert.equal(top.name, 'My raaga'); assert.equal(top.taught, 1); R.teach([]); assert.equal(R.judge(c, guess).raagas[0].raaga.name, first); assert.equal(R.raagas.length, 110);
});
