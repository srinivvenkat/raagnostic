// What the raaga lookup says about a raaga, worked out from its scale. Nothing here touches the page.
import { relatives } from './raaga.js';
import { SEMITONE } from './phrases.js';
import { fold } from './loop.js';

// The raagas nearest to this one by scale, with what tells them apart: [{ raaga, more, less, other }], see relatives in raaga.js.
// Those that differ by the fewest swaras come first, one swara in place of another counting once, and among equals those of the same parent, then the better known.
// Pairs that learners are often told to compare come before all others: those on Karnatik's page of close raagas, and Kalyani with Sankarabharanam.
const PAIRS = ['Darbar Nayaki', 'Bhairavi Manji', 'Bhairavi Mukhari', 'Arabhi Sama', 'Arabhi Devagandhari', 'Sri Madhyamavati', 'Valaji Malayamarutham', 'Kalyani Sankarabharanam'].map(p => p.split(' '));
export function nearest(raaga, list, count = 4) {
  const paired = name => PAIRS.some(p => p.includes(raaga.name) && p.includes(name));
  const all = list.filter(r => r !== raaga && r.name !== raaga.name && r.up), found = all.flatMap(r => relatives([{ raaga }, { raaga: r }]));
  const far = q => (paired(q.raaga.name) ? -9 : 0) + 2 * Math.max(q.more.length, q.less.length) + q.other.length + (q.raaga.mela === raaga.mela ? 0 : .5) + (q.raaga.rare ? .4 : 0) + (q.raaga.dataset ? 0 : .4);
  return found.sort((a, b) => far(a) - far(b)).slice(0, count);
}

// Raagas whose name fits what was typed, best first. Usual spellings count as the same: Thodi and Todi.
export function search(text, list) {
  const typed = fold(text), plain = text.trim().toLowerCase(); if (!typed) return list;
  const names = r => [r.name, ...(r.karnatik || '').split(/[(),]/)].map(s => s.trim()).filter(Boolean), rank = r => Math.min(...names(r).map((n, i) => { const f = fold(n), alias = i ? .5 : 0; return n.toLowerCase() === plain ? 0 : f === typed ? alias : f.startsWith(typed) ? 1 + alias : f.includes(typed) ? 2 + alias : 9; }));
  return list.map(r => [rank(r), r]).filter(p => p[0] < 9).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map(p => p[1]);
}

// The shape of a scale, in the words used for it
export function shape(raaga) {
  const step = way => way.split(' ').map(s => SEMITONE[s]), count = way => new Set(way.split(' ').map(s => s[0])).size, crooked = (way, sign) => { const s = step(way), top = s.length - 1; for (let i = 1; i < s.length; i++) { const a = s[i - 1], b = i === top && s[i] === 0 && sign > 0 ? 12 : s[i], from = i === 1 && sign < 0 && a === 0 ? 12 : a; if ((b - from) * sign < 0) return true; } return false; };
  const word = n => ({ 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'all seven' })[n] || String(n); return { up: count(raaga.up), down: count(raaga.down), upCrooked: crooked(raaga.up, 1), downCrooked: crooked(raaga.down, -1), said: `${word(count(raaga.up))} swaras going up, ${word(count(raaga.down))} coming down` };
}

// How a relative of a raaga differs from it, in a sentence. r: from nearest or relatives; top: the raaga's name
const and = a => a.length > 2 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a.join(' and '), one = m => m.way && m.way !== 'up and down' ? `${m.name} ${m.way}` : m.name;
export function apart(r, top) {
  const said = [r.more.length && `also uses ${and(r.more.map(one))}`, r.less.length && `does not use ${r.less.map(m => m.name).join(' or ')}`, r.other.length && `uses ${and(r.other.map(m => `${m.name} ${m.way === 'up and down' ? 'both up and down' : m.way}`))}`].filter(Boolean);
  return said.length ? `${r.raaga.name} ${said.length > 2 ? `${said.slice(0, -1).join(', ')}, and ${said.at(-1)}` : said.join(' and ')}.` : `${r.raaga.name} has the same scale. Only its phrases tell it from ${top}.`;
}

// What the measurements say of a swara. s: from data/lookup-measured.json. The share shaken is of the time the swara is sustained, held or shaken.
export const shakenShare = s => s && s.from >= 3 && s.flat + s.shaken > .15 ? s.shaken / (s.flat + s.shaken) : null;
export function manner(s) { const v = shakenShare(s); return v === null ? 'mostly passed through' : v >= .85 ? 'nearly always shaken' : v >= .65 ? 'mostly shaken' : v > .35 ? 'both held and shaken' : v > .15 ? 'mostly held flat' : 'nearly always held flat'; }
// The swaras that two measured raagas share but treat differently: [{ name, here, there }], the widest first
export function contrasts(a, b, least = .3) {
  return Object.keys(a.swaras).filter(k => b.swaras[k]).map(k => ({ name: k, here: shakenShare(a.swaras[k]), there: shakenShare(b.swaras[k]) })).filter(c => c.here !== null && c.there !== null && Math.abs(c.here - c.there) >= least).sort((x, y) => Math.abs(y.here - y.there) - Math.abs(x.here - x.there)).slice(0, 2);
}
// The raaga's own name for a pitch, which may be G1 where another raaga has R2
export function nameIn(raaga, k) { const p = ((k % 12) + 12) % 12; return `${raaga.up} ${raaga.down}`.split(' ').find(s => SEMITONE[s] === p); }
