// The raaga lookup: what is known of each raaga, how to tell it from its relatives, and melodies made in it to listen to.
import { nearest, search, shape, apart, manner, contrasts, shakenShare, nameIn } from './lib/lookup.js';
import { scale, melody, sing } from './lib/melody.js';
import { voice } from './lib/demo.js';
import { drone, wav } from './lib/sound.js';
import { SEMITONE } from './lib/phrases.js';
import { SWARAS, STEP } from './lib/notes.js';
import { same, fold } from './lib/loop.js';
import { CHAKRAS, PARENTS, chakraOf, chakraSwaras, parentSwaras } from './lib/family.js';

const RATE = 22050, PITCHES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'], MINE = 'raagnostic-my-sa', HOME = document.title;
const make = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
const link = (text, href) => { const a = make('a', text); a.href = href; if (/^https?:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
const load = path => fetch(path).then(r => { if (!r.ok) throw new Error(path); return r.json(); }), percent = v => `${Math.round(100 * v)}%`, spaced = p => p.replaceAll(' ', '\u00a0');

// app: { $, pause() stops the page's own playback, free() → whether a recording can be loaded, sing(sound, rate, sa) loads one }
export function lookingUp({ $, pause, free, sing: use }) {
  let list = [], now = null, data = null, made = null, seed = 1, turn = 0, away = 0;   // made: { line, notes, what, audio } being shown
  const audio = new Audio(), hz = () => 440 * 2 ** (($('looksa').value - 69) / 12), measured = name => data?.measured[name] || null;
  for (let m = 43; m <= 64; m++) $('looksa').append(new Option(`${PITCHES[m % 12]}${Math.floor(m / 12) - 1}`, m)); let mine = 0; try { mine = +localStorage.getItem(MINE); } catch { } $('looksa').value = mine ? Math.max(43, Math.min(64, Math.round(69 + 12 * Math.log2(mine / 440)))) : 50;
  // Each part is shown even if another could not be loaded
  const fetched = Promise.allSettled([load('data/lookup-measured.json'), load('data/lookup-notes.json'), load('data/saraga-phrases.json'), load('data/pradarsini-phrases.json'), load('data/shivkumar-songs.json')]).then(all => { const [a, b, c, d, e] = all.map(r => { if (r.reason) console.error(r.reason); return r.value; }); data = { measured: a?.raagas || {}, notes: b || { raagas: {}, sources: {} }, marked: c?.phrases || {}, book: d?.raagas || {}, songs: e || { songs: [] } }; });

  // ---- which page of it ----
  const wanted = () => { const h = decodeURIComponent(location.hash.slice(1)); return h === 'raagas' ? '' : h.startsWith('raaga=') ? h.slice(6) : null; };
  async function route() {
    const name = wanted(), on = name !== null && list.length > 0, was = document.body.classList.contains('looking'); if (!on && !was) return; if (on && !was) { away = scrollY; pause(); } silence();
    document.body.classList.toggle('looking', on); $('lookup').hidden = $('lbar').hidden = !on; if (!on) { document.title = HOME; $('lookopen').focus({ preventScroll: true }); return scrollTo(0, away); }
    now = name ? list.find(r => r.name === name) || same(name, list) : null; $('lookall').hidden = !!now; $('lookone').hidden = !now; made = null; $('lookpic').hidden = $('looklegend').hidden = true; $('lookplay').hidden = !now; $('lookplay').textContent = 'Play'; document.title = now ? `${now.name}, Raagnostic` : `Raagas, ${HOME}`;
    if (now) { const r = now; $('lookname').textContent = r.name; $('lookbody').replaceChildren(); await fetched; if (now !== r) return; show(); } else find(); scrollTo(0, 0); $(now ? 'lookname' : 'lookh').focus({ preventScroll: true });
  }
  addEventListener('hashchange', route); $('lookclose').onclick = () => { if (location.hash) history.pushState(null, '', location.pathname + location.search); route(); };
  function find() {
    const text = $('looktext').value, found = search(text, list); $('looknone').textContent = found.length ? text.trim() ? `${found.length} found` : `${list.length} raagas. How the swaras move was measured in ${list.filter(r => r.dataset).length} of them.` : 'No raaga by that name is here.';
    $('lookfound').replaceChildren(...(text.trim() ? found : [...found].sort((a, b) => a.name.localeCompare(b.name))).map(r => { const li = make('li'), a = link(r.name, `#raaga=${encodeURIComponent(r.name)}`); a.append(make('small', r.dataset ? 'Measured' : 'By scale')); li.append(a); return li; }));
  }
  $('looktext').oninput = find; $('looktext').onkeydown = e => { const first = search($('looktext').value, list)[0]; if (e.key === 'Enter' && $('looktext').value.trim() && first) location.hash = `raaga=${encodeURIComponent(first.name)}`; };

  // ---- one raaga ----
  function part(title, from) { const s = make('section', undefined, 'part'); s.append(make('h3', title)); if (from) s.append(make('p', from, 'note')); $('lookbody').append(s); return s; }
  function rows(s) { const ul = make('ul', undefined, 'looklist'); s.append(ul); return (...inside) => { const li = make('li'); li.append(...inside); ul.append(li); return li; }; }
  function hear(text, what, make_) { const b = make('button', text); b.onclick = () => play(what, make_); return b; }
  function show() {
    const r = now, m = measured(r.name), chakra = chakraOf(r.mela), form = shape(r), other = [...new Set((r.karnatik || '').split(/[(),]/).map(s => s.trim()).filter(s => s && fold(s) !== fold(r.name)))], named = k => nameIn(r, SWARAS.indexOf(k)) || k; $('lookbody').replaceChildren(); seed = 1;
    $('lookalso').textContent = other.length ? `Also called ${other.join(', ')} (Karnatik’s spelling)` : '';
    const facts = [['Up', r.up], ['Down', r.down], ['Shape', `${form.said}${form.upCrooked || form.downCrooked ? `, with a crooked (vakra) way ${form.upCrooked && form.downCrooked ? 'both up and down' : form.upCrooked ? 'up' : 'down'}` : ''}`], ['Parent', `${PARENTS[r.mela - 1]}, melakarta ${r.mela}: ${parentSwaras(r.mela).join(' ')}`], ['Chakra', `${CHAKRAS[chakra - 1]}, number ${chakra}: ${chakraSwaras(chakra).join(' ')}`]];
    $('lookfacts').replaceChildren(...facts.flatMap(([k, v]) => [make('dt', k), make('dd', v)]));
    $('lookmade').textContent = m ? `These sounds are generated, not recorded. The order of the swaras and their shakes follow what was measured in ${m.recordings} recordings. The rhythm is made up.` : 'These sounds are generated, not recorded. They only walk along the scale on plain swaras, because the gamakas of this raaga have not been measured yet. Listen to a singer for how it really moves.';

    const s1 = part('How to tell it from its relatives', 'Well-known pairs first, then the nearest scales. Worked out from the scales in Karnatik' + (m ? ', and from the measurements where both raagas have them.' : '.')), add1 = rows(s1);
    for (const q of nearest(r, list)) {
      const p = make('p'), acts = make('div', undefined, 'acts'), theirs = measured(q.raaga.name); p.append(link(q.raaga.name, `#raaga=${encodeURIComponent(q.raaga.name)}`), apart(q, r.name).slice(q.raaga.name.length));
      if (m && theirs) for (const c of contrasts(m, theirs)) p.append(` ${named(c.name)} is shaken ${percent(c.here)} of the time it is sustained here, and ${percent(c.there)} there.`);
      acts.append(hear(`Hear ${r.name}`, `The scale of ${r.name}`, () => scale(r, m)), hear(`Hear ${q.raaga.name}`, `The scale of ${q.raaga.name}`, () => scale(q.raaga, theirs))); add1(p, acts);
    }

    if (m) {
      const s2 = part('How each swara is sung', `Measured in ${m.recordings} recordings. The bar divides the time on a swara into held flat, shaken, and passing through.`), add2 = rows(s2);
      for (const [k, s] of Object.entries(m.swaras).sort((a, b) => b[1].time - a[1].time)) {
        const row = make('div', undefined, 'swara'), b = make('button', named(k)), bar = make('div', undefined, 'share'), pc = SWARAS.indexOf(k), low = [...new Set(`${r.up} ${r.down}`.split(' ').map(x => SEMITONE[x]))].sort((x, y) => x - y), at = low.indexOf(pc), below = at ? low[at - 1] : low.at(-1) - 12, share = shakenShare(s);
        for (const [v, c] of [[s.flat, 'steady'], [s.shaken, 'oscillation']]) { const i = make('i'); i.style.cssText = `width:${100 * v}%;background:var(--${c})`; bar.append(i); } bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `Held flat ${percent(s.flat)}, shaken ${percent(s.shaken)}`);
        b.setAttribute('aria-label', `Hear ${named(k)}`); b.onclick = () => play(`${named(k)}, reached from ${named(SWARAS[((below % 12) + 12) % 12])}`, () => sing([[below, pc, below, pc]], m, { even: 1.2 }));
        const about = `${percent(s.time)} of the singing, ${manner(s)}` + (share > .35 && s.rate ? `. The shake goes from about ${Math.abs(s.low)} cents ${s.low < 0 ? 'below' : 'above'} to ${Math.abs(s.high)} ${s.high < 0 ? 'below' : 'above'}, ${s.rate} times a second` : '') + '.'; row.append(b, bar, make('p', about)); add2(row);
      }
      const outside = Object.entries(m.outside || {}).sort((a, b) => b[1] - a[1]); if (outside.length) s2.append(make('p', `Also heard held, though not in Karnatik’s scale: ${outside.map(([k, v]) => `${k} (${v < .02 ? 'about 1' : Math.round(100 * v)}% of the singing)`).join(', ')}. It may be a visiting swara (anya swara), or the edge of a gamaka.`, 'note'));
      if (['Kalyani', 'Sankarabharanam'].includes(r.name)) s2.append(make('p', 'Not settled: R. Vedavalli teaches that G3 is shaken in Kalyani and flat in Sankarabharanam (see below), while these recordings show it shaken about as much in both. The bars add up every phrase, so they can hide how the swara is sung in the phrases that matter. Trust your ear and your teacher over them.', 'note'));
    }

    const typical = m?.phrases || [], marked = data.marked[r.name], book = data.book[r.name];
    if (typical.length || marked || book) {
      const s3 = part('Phrases to know it by');
      if (typical.length) { const acts = make('div', undefined, 'acts'), name = p => p.map(k => named(SWARAS[((k % 12) + 12) % 12])).join(' '); acts.append(...typical.map(([p]) => hear(name(p), name(p), () => sing([p], m, { even: .55 })))); s3.append(acts, make('p', `Measured: each turns up in at least half of the ${m.recordings} recordings, and more often than in other raagas.`, 'note')); }
      const say = (before, name, href, after, phrases) => { const p = make('p', before, 'note'); p.append(href ? link(name, href) : name, after, phrases.map(spaced).join(', '), '.'); s3.append(p); };
      if (marked) say('Marked by musicians in ', 'Saraga', 'https://zenodo.org/records/4301737', ': ', marked);
      if (book) say('Listed by Subbarama Dikshitar in ', 'Sangita Sampradaya Pradarsini', '', `, 1904 (Tamil edition, Part III, page ${book.pages}${r.name === 'Surati' ? '' : '; our reading has not been checked yet'}): `, book.phrases);
    }

    const said = data.notes.raagas[r.name] || []; if (said.length) { const add4 = rows(part('What references say', 'In our own words. Jiva swaras carry the character of a raaga, and nyasa swaras are those its phrases rest on.')); for (const n of said) { const p = make('p', n.text + ' '), src = data.notes.sources[n.source]; p.append(link(src.name + (n.page ? `, page ${n.page}` : ''), src.link)); add4(p); } }

    const songs = data.songs.songs.filter(s => same(s[1], list) === r).slice(0, 4); if (songs.length || r.surabhi) {
      const s5 = part('Hear it sung'), acts = make('p', undefined, 'acts'); acts.style.columnGap = '18px'; for (const [title, , file] of songs) acts.append(link(title, data.songs.base + file)); if (r.surabhi) acts.append(link('Raga Surabhi', `https://www.ragasurabhi.com/carnatic-music/raga/raga--${r.surabhi}.html`)); s5.append(acts);
      if (songs.length) { const p = make('p', 'Songs taught and sung by ', 'note'); p.append(link('Shivkumar Kalyanaraman', 'https://www.shivkumar.org/music/'), ', shared for non-commercial use.'); s5.append(p); }
    }
    if (!m) part('Not known here yet', 'Which swaras are held and which are shaken, and the phrases singers use most. That needs recordings of this raaga.');
  }

  // ---- the sound and its picture ----
  function silence() { turn++; audio.pause(); }
  function sound(piece) {
    const y = new Float32Array(Math.ceil((piece.line.length * STEP + .4) * RATE)), cents = new Float32Array(y.length).fill(NaN); for (let i = 0; i < y.length; i++) { const at = i / RATE / STEP, k = Math.floor(at), a = piece.line[k], b = piece.line[k + 1]; if (k < piece.line.length && a === a) cents[i] = b === b ? a + (b - a) * (at - k) : a; }
    voice(y, cents, RATE, piece.hz); drone(y, piece.hz, RATE); let top = .02; for (const v of y) top = Math.max(top, Math.abs(v)); const n = y.length, edge = .15 * RATE; for (let i = 0; i < n; i++) y[i] *= .85 / top * Math.min(1, i / edge, (n - 1 - i) / edge); return y;
  }
  async function play(what, build) {
    const mineTurn = ++turn; pause(); audio.pause(); made = { ...build(), what, build, hz: hz() }; draw(); made.sound = sound(made); if (audio.src) URL.revokeObjectURL(audio.src); audio.src = URL.createObjectURL(wav(made.sound, RATE)); await audio.play().catch(e => { if (e.name !== 'AbortError' && mineTurn === turn) $('lookmade').textContent = 'Playback could not start: ' + e.message; });
  }
  $('lookscale').onclick = () => play(`The scale of ${now.name}`, () => scale(now, measured(now.name)));
  const another = () => { const s = seed++, r = now; return () => melody(r, measured(r.name), { seconds: 18, seed: s }); };
  $('lookmelody').onclick = () => { play(`A new melody in ${now.name}`, another()); $('lookmelody').textContent = 'Another melody'; };
  $('lookplay').onclick = () => { if (!made) return $('lookmelody').click(); if (audio.paused) { pause(); audio.play(); } else audio.pause(); };
  $('looksa').onchange = () => { if (made) play(made.what, made.build); };
  $('lookload').onclick = async () => {
    if (!free()) { $('lookmade').textContent = 'Stop listening, or wait until the page is ready, before using the melody as a recording.'; return; }
    const build = made?.what.startsWith('A new melody') ? made.build : another(), piece = { ...build(), hz: hz() }, x = sound(piece); $('lookclose').click(); await use(x, RATE, piece.hz);
  };
  audio.onplay = audio.onpause = audio.onended = () => { $('lookplay').textContent = audio.paused ? 'Play' : 'Pause'; if (!audio.paused) tick(); };
  const NS = 'http://www.w3.org/2000/svg', el = (t, a, s) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (s !== undefined) e.textContent = s; return e; }; let marker = null, X = null;
  function draw() {
    const box = $('lookpic'); box.hidden = $('looklegend').hidden = false; $('looklegend').children[1].hidden = !made.notes.some(n => n.gamaka); $('looklegend').children[2].hidden = !made.notes.some(n => n.slide); const { line, notes, what } = made, live = Array.from(line).filter(c => c === c), low = Math.min(...live) - 90, high = Math.max(...live) + 150, seconds = line.length * STEP, W = Math.max(box.clientWidth, 40 + seconds * 62), H = Math.max(200, Math.min(320, (high - low) / 1200 * 220)), Y = c => (high - c) / (high - low) * H; X = t => 40 + t / seconds * (W - 48);
    const svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}` }), used = new Set(notes.map(n => n.note)), r = now; let lastY = 1e9; for (const k of [...used].sort((a, b) => a - b)) { const y = Y(100 * k); svg.append(el('line', { x1: 40, x2: W, y1: y, y2: y, stroke: k % 12 === 0 ? 'var(--soft)' : 'var(--grid)' })); if (lastY - y >= 13) { svg.append(el('text', { x: 4, y: y + 5 }, nameIn(r, k) || SWARAS[((k % 12) + 12) % 12])); lastY = y; } }
    const path = (a, b, colour) => { let d = ''; for (let i = a; i <= Math.min(b, line.length - 1); i++) if (line[i] === line[i]) d += `${d ? 'L' : 'M'}${X(i * STEP).toFixed(1)} ${Y(line[i]).toFixed(1)}`; if (d) svg.append(el('path', { d, stroke: `var(--${colour})` })); }; let right = -99;
    for (const n of notes) { path(Math.round(n.a / STEP), Math.round(n.b / STEP), n.gamaka ? 'oscillation' : n.slide ? 'slide' : 'steady'); const x = (X(n.a) + X(n.b)) / 2; if (x - right < 22) continue; right = x; let top = Infinity; for (let i = Math.round(n.a / STEP); i < n.b / STEP; i++) if (line[i] === line[i]) top = Math.min(top, Y(line[i])); svg.append(el('text', { x, y: Math.max(12, top - 8), class: 'on' }, nameIn(r, n.note) || n.swara)); }
    marker = el('line', { y1: 0, y2: H, stroke: 'var(--ink)', 'stroke-width': 1.5, x1: 40, x2: 40 }); svg.append(marker); box.replaceChildren(svg); box.scrollLeft = 0; box.setAttribute('aria-label', `${what}: ${notes.map(n => (nameIn(r, n.note) || n.swara) + (n.gamaka ? ' shaken' : '')).join(', ')}`);
  }
  function tick() { if (audio.paused || !made || !marker) return; const x = X(Math.min(audio.currentTime, made.line.length * STEP)), box = $('lookpic'); marker.setAttribute('x1', x); marker.setAttribute('x2', x); if (x > box.scrollLeft + box.clientWidth * .8 || x < box.scrollLeft) box.scrollLeft = x - box.clientWidth * .2; requestAnimationFrame(tick); }

  return { link: name => `#raaga=${encodeURIComponent(name)}`, ready(all) { list = all.filter(r => r.up); route(); } };
}
