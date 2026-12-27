// Learning raagas from songs whose raaga is known: pick a song, play it, compare the guess with the label, and learn it either way, or only test.
import { parseSongs, idOf, next, tally, same } from './lib/loop.js';
const DONE = 'raagnostic-songs', TESTS = 'raagnostic-tests', TESTING = 'raagnostic-testonly', OWN = 'raagnostic-songlist', LEAST = 30;   // LEAST: seconds of melody before a song is learned
const kept = (key, none) => { try { return JSON.parse(localStorage.getItem(key)) ?? none; } catch { return none; } }, keep = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; } };
const TH = ['first', 'second', 'third'], nth = k => TH[k] || `${k + 1}${(k + 1) % 100 > 10 && (k + 1) % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][(k + 1) % 10] || 'th'}`;

// app: { $, state() → { rec, idle, seconds, ranked, raagas, lessons, begun }, teach(name) → whether it could be stored, fail(message) }
export function learningSongs({ $, state, teach, fail }) {
  let lists = { shivkumar: [], own: kept(OWN, []) }, learnt = kept(DONE, {}), tests = kept(TESTS, {}), song = null, used = null, said = '';
  $('songtest').checked = kept(TESTING, false) === true; const testing = () => $('songtest').checked, done = () => testing() ? tests : learnt;   // songs only tested are counted apart, and teach nothing
  const fresh = s => !state().begun.has(s.link.split('/').pop()), source = () => (lists[$('songsource').value] || []).filter(fresh), named = (list, raagas = state().raagas) => { const by = new Map(); return list.map(s => { if (!by.has(s.raaga)) by.set(s.raaga, same(s.raaga, raagas)?.name || s.raaga); return { ...s, raaga: by.get(s.raaga) }; }); };
  fetch('data/shivkumar-songs.json').then(r => r.json()).then(d => { lists.shivkumar = d.songs.map(([title, raaga, file]) => ({ title, raaga, link: d.base + file })); fill(); }).catch(e => console.error(e));
  function fill() {   // the lists and the raagas in them
    if (!state().raagas) return; const own = $('songsource').querySelector('[value=own]'); own.disabled = !lists.own.length; own.textContent = lists.own.length ? `Your list (${lists.own.length})` : 'Your list'; if (own.disabled) $('songsource').value = 'shivkumar';
    const by = new Map(), was = $('songraaga').value; for (const s of named(source())) by.set(s.raaga, (by.get(s.raaga) || 0) + 1);
    $('songraaga').replaceChildren(new Option('Raagas it knows least', ''), ...[...by].sort((a, b) => a[0].localeCompare(b[0])).map(([r, n]) => new Option(`${r} (${n})`, r))); if (by.has(was)) $('songraaga').value = was; $('songpick').disabled = !source().length; score();
  }
  function score() { const t = tally(done()); $('songscore').textContent = t.songs ? `${testing() ? 'Tested without learning' : 'Guessed before learning each song'}: ${t.right} of ${t.songs} right, ${t.three} in the first three.` : testing() ? 'Nothing tested yet.' : 'Nothing checked yet.'; $('songforget').hidden = !t.songs; }
  function choose(s) { song = s; said = ''; show(); }
  function pick() {
    const { raagas, lessons } = state(), only = $('songraaga').value, learned = {}; for (const e of lessons) learned[e.name] = (learned[e.name] || 0) + 1;
    const list = named(source()).filter(s => !only || s.raaga === only), s = next(list.filter(x => !song || idOf(x) !== idOf(song)), done(), testing() ? {} : learned, new Set(testing() ? [] : raagas.filter(r => r.known).map(r => r.name)));
    if (!s) return fail(only ? `Every ${only} song in this list has been checked.` : 'Every song in this list has been checked.'); choose(s); $('song').scrollIntoView({ block: 'nearest' });
  }
  function show() {
    $('song').hidden = !song; if (!song) return; const { rec, idle, seconds, ranked } = state(), heard = rec && rec !== used, can = heard && idle && ranked && seconds >= LEAST;
    $('songname').textContent = song.title; $('songlink').hidden = !song.link; if (song.link) $('songlink').href = song.link;
    $('songkind').textContent = testing() ? 'Song to test' : 'Song to learn'; $('songcheck').textContent = testing() ? 'Check only' : 'Check and learn'; $('songcheck').hidden = !!said; $('songcheck').disabled = !can; $('songnext').textContent = said ? 'Next song' : 'Another song';
    $('songsaid').textContent = said || (can ? 'Check its Sa, then compare the guess with the label.' : heard && idle ? `This needs at least ${LEAST} seconds of singing.` : heard ? 'Listening. A minute or two of singing is enough.' : `${song.link ? 'Open the recording' : 'Find a recording'}, then play it to this page with Browser tab or the microphone. Or download it and use Open file.`);
  }
  $('songcheck').onclick = () => {
    const { rec, ranked } = state(), label = song.raaga, place = ranked.findIndex(q => q.raaga.name === label), guess = ranked[0].raaga.name, test = testing(); done()[idOf(song)] = { place, guess, label }; const a = keep(test ? TESTS : DONE, done()), b = test || teach(label); used = rec;
    said = (place === 0 ? `Right, it is ${label}.` : place > 0 ? `The guess was ${guess}. The label is ${label}, which came ${nth(place)}.` : `The guess was ${guess}. The label is ${label}, which ${test ? 'it cannot name yet' : 'was new here'}.`) + (test ? ' Nothing was learned.' : ' Its swaras and phrases are learned.') + (a && b ? '' : ' This browser could not store it, so it lasts until the page is closed.'); score(); show();
  };
  $('songpick').onclick = $('songnext').onclick = pick; $('songstop').onclick = () => choose(null); $('songsource').onchange = fill; $('songtest').onchange = () => { keep(TESTING, testing()); score(); show(); };
  $('songopen').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const l = parseSongs(await f.text()); if (!l.length) throw new Error('empty'); lists.own = l; keep(OWN, l); $('songsource').querySelector('[value=own]').disabled = false; $('songsource').value = 'own'; fill(); } catch { fail('That list could not be read. It should be a CSV file whose first row names a song column and a raaga column, and a link column if you have links.'); }
  };
  $('songforget').onclick = () => { if (testing()) keep(TESTS, tests = {}); else keep(DONE, learnt = {}); said = ''; score(); show(); };
  return { show, ready: fill, opened(name) {   // a downloaded recording of a listed song says which song it is
    const s = lists.shivkumar.find(s => s.link.endsWith('/' + name)); if (s && fresh(s)) choose(named([s])[0]); } };
}
