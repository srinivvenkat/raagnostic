// The written notation on the page: phrases, or cycles of a tala once the beat has been tapped.
import { write, free, unitOf, laid, letters, asText, swarasOf, outside, HELD, TALAS } from './lib/notation.js';
import { habits, octave, KEYS, HOPS, EDGE } from './lib/reader.js';

const $ = id => document.getElementById(id), STEP = .01, LATEST = 4, PIECE = 3000, AGAIN = 100;   // PIECE: frames read at a time; AGAIN: steps read once more as a recording grows
const DRAWN = { kampita: 'M1 5q2.5-5 5 0t5 0 5 0', up: 'M4 9 12 1', down: 'M4 1l8 8', sphurita: 'M8 2h.01M4.5 8h.01M11.5 8h.01', pratyaghata: 'M8 8h.01M4.5 2h.01M11.5 2h.01' };
const SPOKEN = { kampita: 'shaken', up: 'slid up to', down: 'slid down to', sphurita: 'struck from below', pratyaghata: 'struck from above' };
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function sign(kind) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 16 10'); s.setAttribute('aria-hidden', 'true'); if (kind.includes('a') && kind !== 'kampita') s.classList.add('dots'); p.setAttribute('d', DRAWN[kind]); s.append(p); return s; }

// The network that reads swaras, in its own worker. Without it, swaras are matched by distance alone.
function reading() {
  const waiting = new Map(); let worker, counts, broken = false, id = 0;
  const fall = e => { console.error(e); broken = true; for (const w of waiting.values()) w(null); waiting.clear(); };
  function open() {
    worker = new Worker('reader.js', { type: 'module' }); worker.onerror = fall; worker.onmessage = ({ data: m }) => { if (m.error) return fall(new Error(m.error)); waiting.get(m.id)?.(m.p); waiting.delete(m.id); };
    fetch('models/notation.json').then(r => r.json()).then(c => { counts = c; }).catch(fall);
  }
  // c: steps a to b of a melody in cents. Returns the chances for its frames, or null if the network is out of order.
  async function read(line, a, b, zero, set) {
    if (!worker) open(); if (broken) return null; const from = Math.max(0, a / HOPS - EDGE), to = Math.ceil(b / HOPS), end = Math.min(Math.ceil(line.length / HOPS), to + EDGE), cents = Float32Array.from({ length: end - from }, (_, i) => line[(from + i) * HOPS] - zero);
    const p = await new Promise(yes => { waiting.set(++id, yes); worker.postMessage({ id, cents, set }, [cents.buffer]); }); return p && p.slice((a / HOPS - from) * KEYS, (to - from) * KEYS);
  }
  return { read, get broken() { return broken; }, next: (raaga, set) => counts ? habits(counts, raaga, set) : null };
}

// page: { get(): { line, n, sa, parts, raagas, answer, sure, running, busy, job, playing }, play(from, to), now(): seconds, pause() }
export function notation(page) {
  let phrases = [], shown = [], lit = null, taps = [], tapping = false, job = -1, raaga = null, key = '', heard = null, strange = [];   // heard: { of, p, have, up }: what the network said about the first `have` steps
  const net = reading();
  $('tala').append(new Option('No tala: phrases', ''), ...Object.entries(TALAS).map(([k, t]) => new Option(t.name, k)));
  for (const s of document.querySelectorAll('[data-sign]')) s.prepend(sign(s.dataset.sign));

  function choices(p) {
    const auto = p.answer, pick = $('inraaga').value, names = (p.raagas || []).filter(r => r.up).map(r => r.name).sort();
    const first = `Automatic: ${auto?.up ? auto.name + (p.sure ? '' : ', the closest') : 'all twelve swaras'}`; if (names.length + 2 !== $('inraaga').length) { $('inraaga').replaceChildren(new Option(first, ''), new Option('All twelve swaras', '*'), ...names.map(n => new Option(n))); $('inraaga').value = pick; }
    $('inraaga').options[0].textContent = first; return pick === '*' ? null : pick ? p.raagas.find(r => r.name === pick) : auto?.up ? auto : null;
  }
  function noteNode(note, len, on) {   // one note, or what is left of it in the next beat
    const e = make('span', 'nt'); e.dataset.a = note?.a ?? ''; e.dataset.b = note?.b ?? ''; const odd = note && strange.find(s => s.held.some(h => Math.min(h.b, note.b) - Math.max(h.a, note.a) > (h.b - h.a) / 2)); if (odd) { e.classList.add('odd'); e.title = `Held on ${odd.name}, which ${raaga.name} does not have`; }
    for (const l of letters(note, len, on, !raaga)) { const s = make('span', 'lt' + (l.half ? ' half' : '') + (l.octave > 0 ? ' above' : l.octave < 0 ? ' below' : ''), l.text); if (l.number) s.append(make('sub', '', l.number)); if (l.sign) { s.prepend(sign(l.sign)); s.title = SPOKEN[l.sign]; } e.append(s); }
    return e;
  }
  function bodyOf(notes) { const body = make('div', 'sv'); for (const q of notes) { body.append(noteNode(q, 2 * q.len, true)); if (q.dash) body.append(make('span', 'dash', '-')); } return body; }
  function playButton(a, b) { const x = make('button', 'from', clock(a * STEP)); x.setAttribute('aria-label', `Play from ${clock(a * STEP)}`); x.onclick = () => page.play(Math.max(0, a * STEP - .1), b * STEP + .2); return x; }
  function rows() {
    const tala = TALAS[$('tala').value], out = [];
    if (tala && taps.length > 2) {
      const cycles = laid(phrases, taps, tala), size = tala.parts.reduce((x, y) => x + y);
      cycles.forEach((c, i) => {
        const row = make('li', 'cycle'), body = make('div', 'sv'), a = taps[i * size], b = taps[Math.min(taps.length - 1, (i + 1) * size)]; let at = 0;
        for (const n of tala.parts) { const part = make('span', 'part'); for (const beat of c.slice(at, at + n)) { const g = make('span', 'beat'); g.style.minWidth = `${tala.letters * 1.15}em`; for (const t of beat) g.append(noteNode(t.note, t.len, t.on)); part.append(g); } at += n; if (c.length >= at) part.append(make('span', 'bar', at === size ? '||' : '|')); if (part.childNodes.length) body.append(part); }
        row.append(playButton(a, b), body); out.push({ row, text: (at => tala.parts.map(n => { const t = c.slice(at, at += n).map(x => asText(x, !raaga)).join('  '); return t && t + (c.length >= at ? at === size ? ' ||' : ' |' : ''); }).join(' ').trim())(0) });
      });
      return out;
    }
    for (const p of free(phrases)) {
      const row = make('li'), body = bodyOf(p.notes);
      row.append(playButton(p.a, p.b), body); out.push({ row, text: p.notes.map(q => asText([{ note: q, len: 2 * q.len, on: true }], !raaga) + (q.dash ? ' -' : '')).join(' ') });
    }
    return out;
  }
  function remark(p) {   // which raaga's swaras these are when that is a guess, and what is held outside them
    const guess = !$('inraaga').value && raaga && !p.sure, box = $('outside'), often = strange.filter(s => s.held.length >= HELD.often), out = [];
    if (guess) out.push(make('p', 'note', `Written in the swaras of ${raaga.name}, the closest raaga, but it is not certain. You can choose another above, or all twelve swaras.`));
    for (const s of often) {
      const acts = make('div', 'acts'); if (!p.running) for (const h of [...s.held].sort((x, y) => y.b - y.a - x.b + x.a).slice(0, 4).sort((x, y) => x.a - y.a)) acts.append(playButton(h.a, h.b));
      out.push(make('p', 'note', `${s.name} is held ${s.held.length} times, and ${raaga.name} does not have it.`), acts);
    }
    if (often.length) out.push(make('p', 'note', 'The raaga or Sa may be wrong, or this is an anya swara. Such notes are written as the nearest swara of the raaga and underlined with dots.'));
    box.replaceChildren(...out); box.hidden = !out.length;
  }
  function show(more) {
    const p = page.get(); remark(p); shown = rows(); const live = p.running, some = live ? shown.slice(-LATEST) : shown; lit = null;
    $('score').replaceChildren(...some.map(r => r.row)); $('noscore').hidden = some.length > 0; $('noscore').textContent = !p.sa ? 'The notation appears once Sa is found.' : more ? 'Reading the swaras…' : 'No phrases yet.';
    $('copy').disabled = !shown.length || live || !!more; $('scorehow').textContent = live ? 'The latest phrases. All of them appear when you stop.' : taps.length > 2 && $('tala').value ? 'Only the part you tapped is written.' : '';
    const tala = TALAS[$('tala').value]; $('tapper').hidden = !tala || live || p.busy; $('taphow').textContent = tala ? `${tala.name} here has ${tala.parts.reduce((x, y) => x + y)} beats, grouped ${tala.parts.join(' + ')}. Start on the first beat of a cycle, and tap every beat to the end of the passage.` : '';
  }
  function update() {
    const p = page.get(); if (p.job !== job) { job = p.job; taps = []; key = ''; stopTaps(); }
    raaga = choices(p); const now = [p.n, p.sa, p.running, p.busy, raaga?.name, p.sure].join(); if (now === key) return; key = now;
    const m = p.sa && p.n ? listen(p) : 0;
    if (!m && p.running && phrases.length && p.sa) return;   // the raaga or Sa has just changed: what is written stays until it is read anew
    strange = m ? outside(p.line, m, p.sa, p.parts, raaga) : []; phrases = m ? write(p.line, m, p.sa, p.parts.filter(q => q.b <= m), raaga, null, net.broken ? undefined : heard) : []; show(m < p.n && !!p.sa); if (part?.body.isConnected) fill();
  }
  function listen(p) {   // asks the network for what it has not read yet. Returns how many steps can be written now
    if (net.broken) return p.n; const set = swarasOf(raaga), up = octave(p.line.subarray(0, p.n).map(v => v - p.sa)), of = [p.job, p.sa, raaga?.name, up, p.running || p.busy].join();
    if (heard?.of !== of) { const same = heard && heard.of.replace(/\w+$/, '') === of.replace(/\w+$/, ''); heard = { of, p: same ? heard.p : new Float32Array(0), have: same ? Math.min(heard.have, p.n) : 0, read: 0, up, next: null }; }   // once a recording has ended, it is read again from the start, and what is written stays until then
    const h = heard; h.next ||= net.next(raaga, set);
    if (!h.asked && h.read < p.n) {
      const a = Math.max(0, h.read - AGAIN) & ~1, b = Math.min(p.n, a + PIECE * HOPS); h.asked = true;
      net.read(p.line.subarray(0, p.n), a, b, p.sa + 1200 * up, set).then(q => {
        if (h !== heard) return; h.asked = false; key = ''; if (q) { const f = a / HOPS * KEYS; if (h.p.length < f + q.length) { const more = new Float32Array(Math.max(f + q.length, 2 * h.p.length)); more.set(h.p); h.p = more; } h.p.set(q, f); h.read = b; h.have = Math.max(h.have, b); } update();
      });
    }
    return h.next ? h.have : 0;
  }
  function stopTaps() { tapping = false; $('tap').textContent = taps.length > 2 ? 'Tap again' : 'Tap the beat'; $('tapdone').hidden = true; $('tapped').textContent = taps.length > 2 ? `${taps.length} beats` : ''; }
  function tap() {
    if (!tapping) { taps = []; tapping = true; $('tap').textContent = 'Tap'; $('tapdone').hidden = false; $('tapped').textContent = 'Tap on the first beat'; page.play(); return; }
    const t = page.now() / STEP; if (page.get().playing && !(t - taps.at(-1) < 12)) { taps.push(t); $('tapped').textContent = `${taps.length} beats`; }
  }
  $('tap').onpointerdown = e => { if (e.button === 0) tap(); };
  $('tap').onkeydown = e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { tap(); e.preventDefault(); } };
  $('tap').onclick = e => { if (!e.pointerType && e.detail === 0) tap(); };   // a screen reader's press
  $('tapdone').onclick = () => { page.pause(); stopTaps(); show(); };
  $('inraaga').onchange = update; $('tala').onchange = () => { stopTaps(); show(); };
  $('score').onclick = e => { const x = e.target.closest('.nt'); if (x?.dataset.a && !page.get().running) page.play(x.dataset.a * STEP); };
  $('copy').onclick = async () => { const p = page.get(), scale = raaga ? `${raaga.name}\nUp: ${raaga.up}\nDown: ${raaga.down}\n\n` : ''; try { await navigator.clipboard.writeText(scale + shown.map(r => r.text).join('\n') + '\n'); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = 'Could not copy'; } setTimeout(() => { $('copy').textContent = 'Copy as text'; }, 1500); };
  function follow(t, playing) {   // marks the note that is sounding
    if (tapping && !playing && taps.length) { stopTaps(); show(); }
    if (lit && t >= lit.dataset.a && t < lit.dataset.b && playing) return; const next = playing ? [...$('score').querySelectorAll('.nt')].filter(e => e.dataset.a !== '' && t >= +e.dataset.a && t < +e.dataset.b) : [];
    for (const e of $('score').querySelectorAll('.lit')) e.classList.remove('lit'); for (const e of next) e.classList.add('lit'); lit = next[0] || null;
  }
  // For practice: steps a to b of the recording as written, and a take sung at some speed in the same swaras and lengths. line: the take on the scale of the recording.
  let part = null;   // the passage on the practice screen, written again as the network reads on
  const fill = () => part.body.replaceChildren(bodyOf(free(phrases).flatMap(p => p.notes).filter(q => (q.a + q.b) / 2 >= part.a && (q.a + q.b) / 2 < part.b)));
  const passage = (a, b) => { part = { a, b, body: make('div') }; fill(); return part.body; };
  function sung(line, parts, speed) {   // filled in as soon as the network has read the take
    const body = make('div'), sa = page.get().sa, by = raaga, set = swarasOf(by), up = octave(line.map(v => v - sa)), put = h => body.replaceChildren(bodyOf(free(write(line, line.length, sa, parts, by, null, h), unitOf(phrases) / speed).flatMap(p => p.notes)));
    net.read(line, 0, line.length, sa + 1200 * up, set).then(p => { const next = net.next(by, set); put(p && next ? { p, up, next } : undefined); }); return body;
  }
  return { update, follow, passage, sung };
}
