import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { same, rows, parseSongs, idOf, next, tally, fold } from '../lib/loop.js';
const list = JSON.parse(readFileSync(new URL('../lib/raagas.json', import.meta.url))), songs = JSON.parse(readFileSync(new URL('../data/shivkumar-songs.json', import.meta.url)));
test('a raaga is known by its usual spellings, and Kanada is not Kannada', () => {
  for (const [a, b] of [['Thodi', 'Todi'], ['Reethigowla', 'Ritigaula'], ['Khambodhi', 'Kambhoji'], ['Panthuvarali', 'Pantuvarali'], ['Mayamalavagowlai', 'Mayamalavagaula'], ['Dwijavanthi', 'Dwijavanti'], ['SHANKARABHARANAM', 'Sankarabharanam'], ['Kanada', 'Kanada'], ['Kannada', 'Kannada']]) assert.equal(same(a, list)?.name, b, a);
  assert.equal(same('Viswambari', list), undefined); assert.equal(new Set(list.map(r => fold(r.name))).size, list.length);
});
test('a song list is read with quotes, other separators and missing links', () => {
  assert.deepEqual(rows('a,"b, ""c""\nd"\r\n1,2\n\n'), [['a', 'b, "c"\nd'], ['1', '2']]);
  assert.deepEqual(parseSongs('\uFEFFRaga;Song Title;YouTube link\nAbheri;Nagumomu;https://example.org/1\nRagamalika;Bhavayami;\nArabhi;Sadhinchane;javascript:1'), [{ title: 'Nagumomu', raaga: 'Abheri', link: 'https://example.org/1' }, { title: 'Sadhinchane', raaga: 'Arabhi', link: '' }]);
  assert.throws(() => parseSongs('one,two\n1,2'));
});
test('the next song is one not done, from the raaga that needs it most', () => {
  const all = [{ title: 'a', raaga: 'Todi' }, { title: 'b', raaga: 'Abheri' }, { title: 'c', raaga: 'Arabhi' }], pick = (done, learned) => next(all, done, learned, new Set(['Todi']), () => 0)?.title;
  assert.equal(pick({}, {}), 'b'); assert.equal(pick({}, { Abheri: 1 }), 'c'); assert.equal(pick({ [idOf(all[1])]: 1, [idOf(all[2])]: 1 }, {}), 'a'); assert.equal(pick(Object.fromEntries(all.map(s => [idOf(s), 1])), {}), undefined);
});
test('the count tells right guesses from near ones', () => assert.deepEqual(tally({ a: { place: 0 }, b: { place: 2 }, c: { place: 5 }, d: { place: -1 } }), { songs: 4, right: 1, three: 2 }));
test('the archive list names its songs, raagas and recordings', () => { assert.ok(songs.songs.length > 300); for (const [title, raaga, file] of songs.songs) { assert.ok(title && raaga, title); assert.match(file, /^[^/]+\.mp3$/); assert.equal(same(raaga, list)?.name ?? raaga, raaga); } });
