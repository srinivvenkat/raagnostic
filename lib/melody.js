// Makes new melodies in a raaga, and says exactly what is in them.
// For the 40 raagas measured from recordings (data/lookup-measured.json), the next swara is drawn from how often it follows the two
// before it, and each swara is held flat or shaken as often, as widely and as fast as it was measured. For any other raaga the
// melody walks up and down its scale on plain swaras, because nothing is known here of its gamakas.
// The outline of the movements follows the named examples of gamakas by gopalkoduri on Freesound (https://freesound.org/people/gopalkoduri/packs/9949/,
// CC BY 4.0): a slide (jaru) takes 0.11 to 0.3 s, and in about a third of the shakes (kampita) the voice rests at the top and dips quickly.
// Rhythm is not measured: lengths are rounded to a slow beat, and wide steps are sometimes slid.
import { SEMITONE } from './phrases.js';
import { SWARAS, STEP } from './notes.js';

const mod = k => ((k % 12) + 12) % 12, LOW = -8, HIGH = 19;
export function random(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function draw(pairs, chance) { let all = 0; for (const [, w] of pairs) all += w; let at = chance() * all; for (const [k, w] of pairs) if ((at -= w) <= 0) return k; return pairs.at(-1)?.[0]; }

// The scale as steps from the middle Sa, up to the upper one and back: [[0, 2, 4, ...12], [12, 11, ...0]]
// The printed swaras do not say their octave, so the way with the smallest steps is taken, and a step against the direction counts double.
export function ladder(raaga) {
  const run = (text, up) => {
    const swaras = text.split(' ').map(s => SEMITONE[s]), first = swaras[0], from = up ? (first > 6 ? first - 12 : first) : first < 7 ? first + 12 : first, end = swaras.at(-1) === 0 ? (up ? 12 : 0) : null; let paths = new Map([[from, [0, [from]]]]);
    for (const k of swaras.slice(1)) { const next = new Map(); for (const [now, [cost, path]] of paths) for (const to of [k - 12, k, k + 12]) { const d = to - now; if (Math.abs(d) > 11) continue; const c = cost + Math.abs(d) * ((d > 0) === up ? 1 : 2); if (!next.has(to) || next.get(to)[0] > c) next.set(to, [c, [...path, to]]); } paths = next; }
    return (paths.get(end) || [...paths.values()].sort((a, b) => a[0] - b[0])[0])[1];
  };
  return [run(raaga.up, true), run(raaga.down, false)];
}

function walk(raaga, chance, length) {   // along the scale, turning only on a swara that both ways share, so that crooked steps stay whole
  const ways = ladder(raaga), both = ways[0].filter(k => ways[1].includes(k)), out = []; let way = chance() < .5 ? 0 : 1, at = ways[way].indexOf(both[Math.floor(chance() * both.length)]);
  while (out.length < length) {
    const now = ways[way][at]; out.push(now); const other = ways[1 - way].indexOf(now); if (at === ways[way].length - 1 || other >= 0 && other < ways[1 - way].length - 1 && chance() < .22) { if (other < 0 || other === ways[1 - way].length - 1) break; way = 1 - way; at = other; } at++;
  }
  return out;
}
function follow(m, chance, length, home) {   // the way the recordings go
  const fits = k => k >= LOW && k <= (home ? 12 : HIGH), begin = m.starts.filter(([k]) => fits(k)), end = new Map(m.ends); let now = draw(begin, chance), before = ''; const out = [now], most = Math.max(...m.ends.map(e => e[1]));
  while (out.length < 2 * length) {
    if (out.length >= length && (home ? now === 0 : chance() < .9 * (end.get(now) || 0) / most)) break;
    const two = Object.entries(m.next[`${before},${now}`] || {}), one = Object.entries(m.next[`,${now}`] || {}), from = (two.length && chance() < .9 ? two : one).map(([k, w]) => [+k, w]).filter(([k]) => fits(k) && !(k === out.at(-2) && now === out.at(-3))); if (!from.length) break;   // a shake is not sung as swaras, so no two swaras take turns for long
    before = now; now = draw(from, chance); out.push(now);
  }
  return out;
}

// How a swara is usually sung, from its measurements: null if there are none
export function usual(s) { if (!s || s.from < 3) return null; const all = s.flat + s.shaken; return { shaken: all ? s.shaken / all : 0, never: s.flat < .15 && s.shaken > .5 }; }

// phrases: [[steps from the middle Sa]]; m: measurements, or null. even: every swara the same length and sung its usual way.
// Returns { line: cents above Sa every 10 ms, NaN in the pauses, notes: [{ swara, note, a, b, gamaka, low, high, rate, slide }] }, a and b in seconds.
export function sing(phrases, m, { seed = 1, even = 0, beat = .24, pause = .5 } = {}) {
  const chance = random(seed), line = [], notes = [], between = (a, b) => a + (b - a) * chance(), rest = s => { for (let i = 0; i < s / STEP; i++) line.push(NaN); }; rest(.3);
  for (const phrase of phrases) {
    let was = null;
    phrase.forEach((k, i) => {
      const s = m?.swaras[SWARAS[mod(k)]], way = usual(s), last = i === phrase.length - 1, q = s?.held || [18, 32, 55, 130];
      let units = even ? 1 : Math.max(1, Math.round(q[1 + (chance() < .3)] * .01 / beat * between(.5, 1.5))); if (last && !even) units = Math.max(units, Math.round(between(3, 5)));
      const shake = !!(way && s.rate && (even ? way.shaken > .5 : units > 1 || way.never ? chance() < (way.never ? 1 : way.shaken) : false)); if (shake && !even) units = Math.max(2, units);
      const n = Math.round((even || units * beat) * between(.96, 1.04) / STEP), step = was === null ? 0 : 100 * k - was, slide = !even && Math.abs(step) >= 300 && n > 40 && chance() < .4, glide = was === null ? 0 : Math.min(Math.round(n / 2), slide ? Math.round(between(11, 30)) : 6 + Math.round(Math.abs(step) / 100)), a = line.length;
      const low = shake ? s.low : 0, high = shake ? s.high : 0, rate = shake ? s.rate * between(.92, 1.08) : 0, centre = 100 * k + (low + high) / 2, wide = (high - low) / 2, off = shake ? 0 : between(-6, 6); const lean = shake && chance() < .33; let turn = step > 0 || was === null ? -Math.PI / 2 : Math.PI / 2, size = 1;
      const wave = v => lean ? 1 - 2 * ((1 - v) / 2) ** 2.2 : v, at = t => shake ? centre + wide * size * wave(Math.sin(turn + 2 * Math.PI * rate * t)) : 100 * k + off + 4 * Math.sin(2 * Math.PI * 5.5 * t);
      for (let j = 0; j < n; j++) { const t = j * STEP; if (shake && j % 10 === 0) size = between(.88, 1.06) * .3 + size * .7; const to = at(t); line.push(j < glide ? was + (to - was) * (1 - Math.cos(Math.PI * (j + 1) / (glide + 1))) / 2 : to); }
      was = line.at(-1); notes.push({ swara: SWARAS[mod(k)], note: k, a: a * STEP, b: line.length * STEP, gamaka: shake ? 'kampita' : null, ...(shake ? { low: Math.round(low), high: Math.round(high), rate: +rate.toFixed(2) } : {}), slide: slide ? step > 0 ? 'up' : 'down' : null, phrase: phrases.indexOf(phrase) });
    });
    rest(even ? pause : between(.8, 1.3) * pause);
  }
  return { line: Float32Array.from(line), notes };
}

export function scale(raaga, m) { return sing(ladder(raaga), m, { even: .75 }); }
// A new melody of about so many seconds, the same for the same seed. The last phrase comes home to Sa.
export function melody(raaga, m, { seconds = 20, seed = 1 } = {}) {
  const chance = random(seed ^ 0x9E3779B9), phrase = home => { let best = null; for (let i = 0; i < 60; i++) { const p = m ? follow(m, chance, 5 + Math.floor(chance() * 6), home) : walk(raaga, chance, 5 + Math.floor(chance() * 6)); if (p.length < 4) continue; best = p; if (!home || p.at(-1) === 0) break; } return best || ladder(raaga)[1]; };
  const phrases = []; let out; do { phrases.splice(-1, 1); phrases.push(phrase(false), phrase(true)); out = sing(phrases, m, { seed }); } while (out.line.length * STEP < seconds && phrases.length < 200); return { ...out, phrases };
}
