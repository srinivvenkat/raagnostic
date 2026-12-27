import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { Raagas, describe, counted, relatives, moments, roles, held as stay, beyond, kindred } from '../lib/raaga.js'; import { touched, find, parse, fours } from '../lib/phrases.js';
const list = JSON.parse(readFileSync(new URL('../lib/raagas.json', import.meta.url))), file = readFileSync(new URL('../models/raaga.bin', import.meta.url)), load = () => new Raagas(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), list);
const AT = { S: 0, R1: 1, R2: 2, G1: 2, R3: 3, G2: 3, G3: 4, M1: 5, M2: 6, P: 7, D1: 8, D2: 9, N1: 9, D3: 10, N2: 10, N3: 11 }, SA = 1500;
function sing(raaga, rounds = 4) {   // up and down the scale, 0.4 s a note with short slides
  const up = raaga.up.split(' ').map(s => AT[s] * 100), down = raaga.down.split(' ').map(s => AT[s] * 100); up[up.length - 1] = down[0] = 1200; const notes = Array.from({ length: rounds }, () => [...up, ...down]).flat();
  return Float64Array.from({ length: notes.length * 40 }, (_, i) => { const k = Math.floor(i / 40), t = i % 40, to = notes[k], from = notes[k - 1] ?? to; return SA + (t < 8 ? from + (to - from) * t / 8 : to); });
}
const hz = 55 * 2 ** (SA / 1200), scaleOf = r => r.up + r.down;
test('every raaga has a scale that starts and ends on Sa', () => { assert.equal(list.length, 147); assert.equal(list.filter(r => !r.rare).length, 110); for (const r of list) { for (const s of `${r.up} ${r.down}`.split(' ')) assert.ok(s in AT, r.name + ' ' + s); } assert.equal(new Set(list.map(r => r.name)).size, 147); });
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
  R.teach([{ name: 'My raaga', x: describe(c, SA) }]); const top = R.judge(c, guess).raagas[0].raaga; assert.equal(top.name, 'My raaga'); assert.equal(top.taught, 1); R.teach([]); assert.equal(R.judge(c, guess).raagas[0].raaga.name, first); assert.equal(R.raagas.length, 147);
});
test('the phrases of a named recording count for its raaga, more with every song, and for a new raaga too', () => {
  const R = load(), k = list.findIndex(r => r.name === 'Abheri'), t = touched(sing(list[k]), SA), fours = counted(t), x = describe(sing(list[k]), SA), say = (name, n) => { R.teach(Array.from({ length: n }, () => ({ name, x, fours: fours.map(([key, m]) => [key, m * 20]) }))); return R.phrased(t).at(name === 'Abheri' ? k : -1); };
  assert.ok(fours.length && fours.every(([key, m]) => key >= 0 && m >= 1)); const none = say('Abheri', 0), one = say('Abheri', 1), four = say('Abheri', 4); assert.ok(one > none && four > one, `${none} ${one} ${four}`); const a = say('My raaga', 1), b = say('My raaga', 4); assert.ok(b > a); assert.equal(R.sung.length, 148); R.teach([]); assert.equal(R.phrased(t)[k], none);
});
test('a rare raaga is named only after a recording of it was taught', () => {
  const R = load(), r = list.find(r => r.name === 'Malahari'), c = sing(r), guess = [{ hz, share: 1 }], names = () => R.judge(c, guess).raagas.map(q => q.raaga.name); assert.ok(r.rare && !names().includes('Malahari')); assert.equal(names().length, 110);
  R.teach([{ name: 'Malahari', x: describe(c, SA) }]); assert.equal(names()[0], 'Malahari'); assert.equal(names().length, 111);
});
test('neighbours are told apart by their swaras', () => {
  const of = name => ({ raaga: list.find(r => r.name === name), share: .1 }), [abheri] = relatives([of('Suddha Dhanyasi'), of('Kalyani'), of('Abheri')]); assert.equal(abheri.raaga.name, 'Abheri'); assert.deepEqual(abheri.more.map(m => [m.name, m.way]), [['R2', 'only going down'], ['D2', 'only going down']]); assert.equal(abheri.less.length, 0);
});
test('a short touch of a swara is found where it is', () => {
  const c = Float64Array.from({ length: 1000 }, (_, i) => SA + (i >= 400 && i < 412 ? 900 : i < 500 ? 700 : -1200)); const m = moments(c, SA, 9); assert.deepEqual(m, { total: 1, best: [4] }); assert.equal(moments(c, SA, 2).total, 0); assert.equal(moments(new Float64Array(50).fill(NaN), SA, 0).total, 0);
});
test('the scale by itself favours the raaga that has the swaras sung', () => {
  const R = load(), at = n => list.findIndex(r => r.name === n), full = R.fits(describe(sing(list[at('Abheri')]), SA)), part = R.fits(describe(sing(list[at('Suddha Dhanyasi')]), SA));
  assert.ok(full[at('Abheri')] > full[at('Suddha Dhanyasi')]); assert.ok(part[at('Suddha Dhanyasi')] > part[at('Abheri')]);
});
const held = (...notes) => Float64Array.from(notes.flatMap(n => Array.from({ length: 20 }, () => n === null ? NaN : SA + 100 * n))), at = s => list.findIndex(r => r.name === s);
test('a phrase is found in any octave, with one swara brushed on the way, but not across a pause or the wrong way', () => {
  const f = (p, ...n) => find(touched(held(...n), SA), p); assert.deepEqual(f('P ^N2 ^S', 7, 10, 12), [0]); assert.deepEqual(f('P ^N2 ^S', 2, -5, -2, 0), [.2]); assert.deepEqual(f('P ^N2 ^S', 7, 9, 10, 12), [0]);
  assert.equal(f('P ^N2 ^S', 7, 10, null, null, 12).length, 0); assert.equal(f('P ^N2 ^S', 19, 10, 0).length, 0); assert.equal(f('P ^N2 ^S').length, 0);
});
test('four swaras in a row are the same in any octave, and are not counted across a pause', () => {
  const f = (...n) => fours(touched(held(...n), SA)); assert.deepEqual(f(7, 10, 12, 14), f(-5, -2, 0, 2)); assert.equal(f(7, 10, 12, 14).length, 1); assert.notDeepEqual(f(7, 10, 12, 14), f(7, 10, 12, 10)); assert.equal(f(7, 10, null, null, 12, 14).length, 0);
});
test('phrases on file use the swaras of their raaga', () => {
  const own = JSON.parse(readFileSync(new URL('../data/phrases.json', import.meta.url))), marked = JSON.parse(readFileSync(new URL('../data/saraga-phrases.json', import.meta.url))).phrases;
  for (const [name, e] of Object.entries(own)) { assert.ok(at(name) >= 0); const used = roles(list[at(name)]); for (const p of e.phrases) for (const { swara } of parse(p)) assert.ok(used[swara] < 3, `${name} ${p}`); assert.ok(e.sources.length); }
  for (const name in marked) assert.ok(at(name) >= 0, name); for (const name in JSON.parse(readFileSync(new URL('../data/pradarsini-phrases.json', import.meta.url))).raagas) assert.ok(at(name) >= 0, name); assert.deepEqual(Object.keys(load().phrases), Object.keys(own));
});
test('Arabhi is judged as it sounds, but shown as it is written', () => { const r = list[at('Arabhi')]; assert.equal(roles(r)[4], 2); assert.equal(roles(r, true)[4], 3); assert.equal(roles(r, true)[11], 3); });
test('songs learned beforehand move a raaga known by scale, and only that one', () => {
  const R = load(), k = at('Hamsadhwani'), c = sing(list[k]), x = describe(c, SA), t = touched(c, SA), before = R.scores(x), said = R.phrased(t), kalyani = at('Kalyani'), song = name => ({ name, songs: ['a.mp3', 'b.mp3'], x, fours: counted(t).map(([key, n]) => [key, 50 * n]) });
  R.prepare([song('Hamsadhwani'), song('Kalyani')]); const after = R.scores(x), now = R.phrased(t); assert.ok(after[k] > before[k] && now[k] > said[k]); assert.ok(Math.abs(after[kalyani] - before[kalyani]) < 1e-9); assert.equal(now[kalyani], said[kalyani]); assert.equal(R.raagas[k].learned, 2); assert.equal(R.raagas[kalyani].learned, 0);
  R.teach([{ name: 'Hamsadhwani', x }]); assert.equal(R.raagas[k].taught, 1); R.teach([]); assert.ok(Math.abs(R.scores(x)[k] - after[k]) < 1e-9);
});
test('the lessons on file are for raagas known by scale, and name recordings of the archive', () => {
  const { raagas } = JSON.parse(readFileSync(new URL('../data/shivkumar-lessons.json', import.meta.url))); assert.equal(raagas.length, 51); for (const e of raagas) { const r = list[at(e.name)]; assert.ok(r && !r.dataset && !r.rare, e.name); assert.ok(e.songs.length && e.songs.every(s => s.endsWith('.mp3'))); assert.equal(Buffer.from(e.x, 'base64').length, 3720); }
});
test('the melody can be cleaned for each Sa before it is judged', () => {
  const R = load(), c = sing(list[at('Kalyani')]), asked = [], guess = [{ hz, share: .5 }, { hz: hz * 1.5, share: .5 }]; const r = R.judge(c, guess, sa => { asked.push(Math.round(sa)); return c; }); assert.deepEqual(asked, [SA, SA + 702]); assert.equal(r.raagas[0].raaga.name, R.judge(c, guess).raagas[0].raaga.name);
});
const steps = (raaga, brush, seconds) => {   // up and down a scale, 0.4 s a note; brush: a swara touched for 0.06 s in the middle of every note
  const c = sing(raaga, 40).subarray(0, seconds * 100); if (brush !== undefined) for (let i = 20; i + 6 < c.length; i += 40) c.fill(SA + 100 * brush, i, i + 6); return c;
};
test('a swara counts as held after 0.08 s, in any octave, and not when only brushed', () => {
  const c = steps(list[at('Hamsadhwani')], 5, 60), s = stay(c, SA); assert.equal(s[5], 0); assert.ok(s[4] > 2 && s[7] > 2); assert.deepEqual([...stay(c.map(v => v + 1200), SA)], [...s]); assert.ok(stay(steps(list[at('Sankarabharanam')], undefined, 60), SA)[5] > 2);
});
test('a parent has all the swaras of its child and more', () => {
  const of = n => list[at(n)]; assert.deepEqual(beyond(of('Hamsadhwani'), of('Sankarabharanam')), [5, 9]); assert.deepEqual(beyond(of('Sankarabharanam'), of('Hamsadhwani')), []); assert.deepEqual(beyond(of('Hamsadhwani'), of('Mohanam')), []); assert.deepEqual(beyond({ name: 'Mine' }, of('Mohanam')), []);
});
test('a parent loses support while its extra swaras are not held, more so with time, and a child never does for them', () => {
  const R = load(), p = at('Sankarabharanam'), h = at('Hamsadhwani'), lost = c => R.unheard(stay(c, SA)), short = lost(steps(list[h], 5, 20)), long = lost(steps(list[h], 5, 120)), own = lost(steps(list[p], undefined, 120)); assert.ok(long[p] > short[p] && short[p] > 0); assert.equal(long[h], 0); assert.equal(own[p], 0); assert.ok(R.unheard(new Float64Array(12)).every(v => v === 0));
});
test('the page can say which swaras lie between a parent and its child', () => {
  const of = n => ({ raaga: list[at(n)], share: .3 }), c = steps(list[at('Hamsadhwani')], 5, 60), a = kindred([of('Hamsadhwani'), of('Todi'), of('Sankarabharanam')], c, SA), b = kindred([of('Sankarabharanam'), of('Hamsadhwani')], c, SA); for (const q of [a, b]) { assert.equal(q.parent.name, 'Sankarabharanam'); assert.equal(q.child.name, 'Hamsadhwani'); assert.deepEqual(q.names, ['M1', 'D2']); assert.ok(q.few); }
  assert.equal(kindred([of('Sankarabharanam'), of('Hamsadhwani')], steps(list[at('Sankarabharanam')], undefined, 60), SA), null);
});
