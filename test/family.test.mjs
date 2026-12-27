import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { PARENTS, CHAKRAS, chakraOf, parentSwaras, families, narrow } from '../lib/family.js'; import { SEMITONE } from '../lib/phrases.js';
const list = JSON.parse(readFileSync(new URL('../lib/raagas.json', import.meta.url))), of = n => list.find(r => r.name === n);
test('72 parents in 12 chakras, with the swaras each is known by', () => {
  assert.equal(new Set(PARENTS).size, 72); assert.equal(CHAKRAS.length, 12); const at = n => PARENTS.indexOf(n) + 1;
  for (const [n, k, s] of [['Hanumatodi', 8, 'R1 G2 M1 D1 N2'], ['Mayamalavagaula', 15, 'R1 G3 M1 D1 N3'], ['Kharaharapriya', 22, 'R2 G2 M1 D2 N2'], ['Dhirasankarabharanam', 29, 'R2 G3 M1 D2 N3'], ['Chalanata', 36, 'R3 G3 M1 D3 N3'], ['Kamavardhani', 51, 'R1 G3 M2 D1 N3'], ['Mechakalyani', 65, 'R2 G3 M2 D2 N3'], ['Rasikapriya', 72, 'R3 G3 M2 D3 N3']]) { assert.equal(at(n), k); assert.equal(parentSwaras(k).join(' '), s); }
  assert.equal(CHAKRAS[chakraOf(22) - 1], 'Veda'); assert.equal(CHAKRAS[chakraOf(65) - 1], 'Rudra'); assert.equal(new Set(Array.from({ length: 72 }, (_, i) => parentSwaras(i + 1).join())).size, 72);
});
test('raagas on the list with all seven swaras belong to the parent that has them', () => {
  const odd = []; for (const r of list) { const own = new Set(`${r.up} ${r.down}`.split(' ').map(s => SEMITONE[s])); if (own.size !== 7 || r.rare) continue; const p = new Set([0, 7, ...parentSwaras(r.mela).map(s => SEMITONE[s])]); if (![...own].every(k => p.has(k))) odd.push(r.name); }
  assert.deepEqual(odd, ['Anandabhairavi', 'Brindavana Saranga', 'Dhanasri']);   // Karnatik's own parent for these, although a swara differs
});
test('shares are added up by family, and narrowing keeps the order', () => {
  const answer = [['Kalyani', .3], ['Abheri', .25], ['Sri', .25], ['Todi', .2]].map(([n, share]) => ({ raaga: of(n), share })).concat({ raaga: { name: 'Mine' }, share: .1 }), f = families(answer);
  assert.deepEqual(f.parents.map(p => p.id), [22, 65, 8]); assert.ok(Math.abs(f.parents[0].share - .5) < 1e-9); assert.deepEqual(families(answer, { chakra: 2 }).parents.map(p => p.id), [8]);
  const n = narrow(answer, { mela: 22 }); assert.deepEqual(n.map(q => [q.raaga.name, q.share]), [['Abheri', .5], ['Sri', .5]]); assert.equal(narrow(answer, {}), answer);
});
