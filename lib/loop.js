// Learning raagas song by song: which song is next, what its label means, and how the guesses did before each song was learned.
const OTHER = { kambodi: 'kamboji', arikambodi: 'arikamboji', yadukulakambodi: 'yadukulakamboji', natakuranji: 'natakurinji', durbar: 'darbar', suruti: 'surati', senjuruti: 'sencuruti', jonpuri: 'jaunpuri', kamavardani: 'pantuvarali', sriragam: 'sri', nata: 'natai', mecakalyani: 'kalyani', dirasankarabaranam: 'sankarabaranam', hanumatodi: 'todi', yamankalyani: 'yamunakalyani' };
// The same name in its usual spellings: Thodi and Todi, Reethigowla and Ritigaula
export function fold(name) {
  const s = name.normalize('NFD').toLowerCase().replace(/\(.*?\)|[^a-z]/g, '').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/o[uw]/g, 'au').replace(/w/g, 'v').replace(/h/g, '').replace(/([^n])\1+/g, '$1').replace(/gaulai$/, 'gaula').replace(/y$/, 'i').replace(/z/g, 'j'); return OTHER[s] || s;
}
export const same = (name, raagas) => { const f = fold(name); return raagas.find(r => r.name === name) || raagas.find(r => fold(r.name) === f); };

export function rows(text) {   // cells of a table saved as CSV or tab-separated text, with quotes
  const first = text.split(/\r?\n/, 1)[0], by = first.includes('\t') ? '\t' : first.includes(';') && !first.includes(',') ? ';' : ',', out = [[]]; let cell = '', quoted = false;
  const end = () => { out.at(-1).push(cell.trim()); cell = ''; }; text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (c === by) end(); else if (c === '\n') { end(); out.push([]); } else if (c !== '\r') cell += c; }
  end(); return out.filter(r => r.some(Boolean));
}
// A list of songs. The first row names the columns: a song or title, a raaga or raga, and if there is one a link or url.
export function parseSongs(text) {
  const [head, ...rest] = rows(text), col = (...words) => head.findIndex(h => words.some(w => h.toLowerCase().includes(w))); if (!head) return [];
  const song = col('song', 'title', 'name'), raaga = col('raaga', 'raga'), link = col('link', 'url', 'youtube', 'video'); if (song < 0 || raaga < 0 || song === raaga) throw new Error('no song and raaga columns');
  return rest.filter(r => r[song] && r[raaga] && !/malika/i.test(r[raaga])).map(r => ({ title: r[song].slice(0, 120), raaga: r[raaga].slice(0, 60), link: /^https?:\/\//.test(r[link] || '') ? r[link] : '' }));
}
export const idOf = song => `${fold(song.title)}|${fold(song.raaga)}`;   // two recordings of one song are not two tests

// The song to learn next: one not done, from the raaga that needs it most. learned: songs learned by raaga; known: raagas learned beforehand.
export function next(songs, done, learned, known, chance = Math.random) {
  const left = songs.filter(s => !done[idOf(s)]); if (!left.length) return null; const need = s => (learned[s.raaga] || 0) + (known.has(s.raaga) ? 3 : 0), least = Math.min(...left.map(need)), pool = left.filter(s => need(s) === least); return pool[Math.floor(chance() * pool.length)];
}
// place: where the raaga of the song came among all, 0 if the guess was right, -1 if it was not there
export function tally(done) { const all = Object.values(done); return { songs: all.length, right: all.filter(d => d.place === 0).length, three: all.filter(d => d.place >= 0 && d.place < 3).length }; }
