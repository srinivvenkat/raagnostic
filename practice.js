// Practice: one phrase of the reference at a time, heard, sung back, and drawn over it.
import { clean, read, swara, STEP } from './lib/notes.js';
import { phrasesOf, lineUp, octaves, transposed } from './lib/align.js';
import { tone, wav, cut, DRONE } from './lib/sound.js';
import * as shelf from './shelf.js';

const $ = id => document.getElementById(id), GUTTER = 38, MINE = 'raagnostic-my-sa', KEPT = 6;   // KEPT: takes of one phrase
const LEAD = 1.5, PATIENCE = 10, TAIL = 60, ECHO = 300;   // seconds before a phrase to sing along with, and to wait for a voice; steps of silence that end a take; ms for the speaker to fall silent
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, make = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
const pressed = (id, on) => { $(id).ariaPressed = !!on; }, wait = ms => new Promise(r => setTimeout(r, ms));

// page: what app.js offers; see where it is called
export function practising(page) {
  let on = false, list = [], at = 0, take = null, run = null, head = 0, dirty = true, my = null, kept = [], lined = true;   // take: the one shown; run: a take being sung
  const way = { along: false, melody: false, speed: 1, drone: false };
  try { my = +localStorage.getItem(MINE) || null; } catch { }
  const p = () => list[at], ref = () => page.get(), mine = () => my || ref().sa, shift = () => page.cents(mine()) - page.cents(ref().sa);

  // ---- phrases ----
  function enter() {
    const { rec, singing, parts, job } = ref(); page.quiet(); if (rec.phrases?.job !== job) { const cuts = rec.phrases?.saved ? rec.phrases : phrasesOf(singing(), singing().length, parts); rec.phrases = cuts.map(q => ({ a: q.a, b: q.b, takes: [] })); rec.phrases.job = job; }
    list = rec.phrases; if (!list.length) return page.fail('No phrase long enough to practise was found in this recording.');
    on = true; document.body.classList.add('practising'); $('practice').hidden = $('pbar').hidden = false; $('msg').hidden = true; $('savename').value = rec.name || ''; $('saved').textContent = ''; choose(Math.min(rec.phrases.last || 0, list.length - 1)); showWay(); scrollTo(0, 0); $('practiceh').focus({ preventScroll: true }); tick();
  }
  function leave() { stopAll(); on = false; document.body.classList.remove('practising'); $('practice').hidden = $('pbar').hidden = true; page.changed(); $('practise').focus(); }
  function choose(k) { stopAll(); at = Math.max(0, Math.min(list.length - 1, k)); list.last = at; take = p().takes.at(-1) || null; head = p().a; show(); }
  function edited(...now) { stopAll(); list.splice(at, now.length > 1 ? 1 : 2, ...now.map(q => ({ ...q, takes: [] }))); choose(at); if (ref().rec.saved) keep(); }
  $('before').onclick = () => choose(at - 1); $('next').onclick = () => choose(at + 1);
  $('join').onclick = () => edited({ a: p().a, b: list[at + 1].b });
  $('split').onclick = () => { const s = Math.round(head); edited({ a: p().a, b: s }, { a: s, b: p().b }); };
  const EDGE = 20; function nudge(da, db) { const n = ref().line.length, q = { a: Math.max(0, p().a + da), b: Math.min(n, p().b + db) }; if (q.b - q.a < 50) return; stopAll(); list[at] = { ...q, takes: [] }; choose(at); if (ref().rec.saved) keep(); }
  $('starts-').onclick = () => nudge(-EDGE, 0); $('starts+').onclick = () => nudge(EDGE, 0); $('ends-').onclick = () => nudge(0, -EDGE); $('ends+').onclick = () => nudge(0, EDGE);

  function show() {
    const q = p(), busy = !!run; $('practiceh').textContent = `Phrase ${at + 1} of ${list.length}`; $('when').textContent = `At ${clock(q.a * STEP)}, ${((q.b - q.a) * STEP).toFixed(1)} seconds`;
    $('before').disabled = busy || !at; $('next').disabled = busy || at === list.length - 1; $('join').disabled = busy || at === list.length - 1; for (const id of ['starts-', 'starts+', 'ends-', 'ends+']) $(id).disabled = busy; canSplit();
    $('writtenref').replaceChildren(page.score.passage(q.a, q.b)); $('writtentake').replaceChildren(...(take ? [page.score.sung(take.x, take.heard, take.speed)] : [])); $('yours').hidden = !take;
    $('takes').hidden = !take || busy; $('takelist').replaceChildren(...q.takes.map((t, i) => { const b = make('button', `Take ${t.number}`); b.ariaPressed = t === take; b.onclick = () => { hush(); take = q.takes[i]; show(); }; return b; }));
    $('elsewhere').hidden = !take?.away || busy; if (take?.away) { const s = Math.round(Math.abs(take.away) / 100); $('awayhow').textContent = `This take fits the phrase about ${s === 1 ? 'a semitone' : s + ' semitones'} ${take.away > 0 ? 'higher' : 'lower'} than expected, so your Sa may be ${page.pitchName(voiceSa(take))}.`; }
    $('sing').textContent = !busy ? (way.along ? 'Sing along' : 'Listen, then sing') : run.phase === 'sing' ? 'Done' : 'Stop'; $('hearref').disabled = busy; $('exit').disabled = busy; $('duet').setAttribute('aria-label', `Phrase ${at + 1} of the reference${take ? `, with your take ${take.number} over it` : ''}`); dirty = true;
  }
  function canSplit() { const q = p(); $('split').disabled = !!run || head - q.a < 40 || q.b - head < 40; }
  function status(t) { if ($('cue').textContent !== t) $('cue').textContent = t; }

  // ---- how to practise ----
  function showWay() {
    pressed('turns', !way.along); pressed('along', way.along); pressed('original', !way.melody); pressed('plain', way.melody); for (const b of $('speeds').children) b.ariaPressed = +b.value === way.speed; $('pdrone').checked = way.drone;
    $('wayhow').textContent = way.along ? 'Use headphones. On a speaker, the microphone also hears the reference and draws it as your voice.' : 'The phrase plays first. Then sing it, and the clock starts with your voice. Works with a speaker.';
    $('mysa').textContent = my ? `${page.pitchName(my)}, ${my.toFixed(1)} Hz` : `As in the recording: ${page.pitchName(ref().sa)}`; $('same').hidden = !my; const m = Math.round(69 + 12 * Math.log2(mine() / 440)); $('mypitch').value = my && m >= 40 && m <= 64 ? m : ''; show();
  }
  const set = f => () => { stopAll(); f(); showWay(); };
  $('turns').onclick = set(() => { way.along = false; }); $('along').onclick = set(() => { way.along = true; }); $('original').onclick = set(() => { way.melody = false; }); $('plain').onclick = set(() => { way.melody = true; });
  for (const b of $('speeds').children) b.onclick = set(() => { way.speed = +b.value; }); $('pdrone').onchange = set(() => { way.drone = $('pdrone').checked; });
  function setMine(hz) { my = hz; try { if (hz) localStorage.setItem(MINE, hz); else localStorage.removeItem(MINE); } catch { } showWay(); }
  $('mypitch').append(new Option('Choose a pitch', ''), ...[...$('pitch').options].filter(o => o.value).map(o => new Option(o.text, o.value)));
  $('mypitch').onchange = e => { stopAll(); if (e.target.value) setMine(440 * 2 ** ((e.target.value - 69) / 12)); }; $('same').onclick = set(() => setMine(null));
  $('myhum').onclick = async () => { stopAll(); $('sing').disabled = true; const hz = await page.humming($('myhum')); $('sing').disabled = false; if (hz) setMine(hz); };
  const voiceSa = t => t.my * 2 ** ((t.away - t.octave) / 1200);
  $('useit').onclick = () => { const hz = voiceSa(take), was = take.my; stopAll(); for (const q of list) for (const t of q.takes) if (t.my === was) { t.my = hz; judge(q, t); } setMine(hz); };

  // ---- sound out ----
  const audio = new Audio(); audio.preservesPitch = true; let url = '', playing = null;   // playing: { a, over(seconds) }
  function hush() { audio.pause(); if (playing) { const q = playing; playing = null; q.end(false); } head = Math.min(Math.max(head, p()?.a ?? 0), p()?.b ?? 0); dirty = true; }
  async function sound(blob, speed, place, from = 0) {   // true once it has played to its end. place: seconds into it -> steps of the reference
    hush(); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); let end; const done = new Promise(r => { end = r; }), mineNow = playing = { place, end }; audio.src = url;
    audio.onended = () => { if (playing === mineNow) { playing = null; dirty = true; end(true); } }; audio.playbackRate = speed;
    try { await new Promise((yes, no) => { audio.onloadedmetadata = yes; audio.onerror = () => no(new Error('the sound could not be read')); }); if (playing !== mineNow) return done; audio.playbackRate = speed; audio.currentTime = from; await audio.play(); } catch (e) { if (playing === mineNow) { playing = null; end(false); if (e.name !== 'AbortError') page.fail('Playback could not start: ' + e.message); } }
    return done;
  }
  function phraseSound() { const { rec, line } = ref(), q = p(); if (!way.melody) return wav(cut(rec, q.a, q.b), rec.rate); const y = new Float32Array(Math.round((q.b - q.a) * STEP * 22050)); tone(y, line, 22050, page.base, q.a, shift()); return wav(y, 22050); }
  const hearRef = (from = p().a) => { const a = p().a; return sound(phraseSound(), way.speed, t => a + t / STEP, (from - a) * STEP); };
  function hearTake() {
    const t = take, q = p(), pos = s => { const i = t.start + s / STEP; if (!lined) return t.first + (i - t.start) * t.speed; let k = 0; while (k < t.at.length - 1 && t.at[k] < i) k++; return q.a + k; }; return sound(wav(cut(t, t.start, t.end), t.rate), 1, pos);
  }
  const ends = f => async () => { const b = await f(); if (b) { head = p().a; dirty = true; canSplit(); } };
  $('hearref').onclick = () => { if (playing) hush(); else ends(() => hearRef(head > p().b - 20 ? p().a : head))(); }; $('heartake').onclick = ends(hearTake); $('hearboth').onclick = ends(async () => await hearRef() && (await wait(250), take) && hearTake());
  $('lined').onclick = () => { lined = !lined; pressed('lined', lined); hush(); dirty = true; }; pressed('lined', lined);
  let strings = null;
  function droneOn() { const c = new AudioContext(), g = c.createGain(); g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(1.6, c.currentTime + .4); g.connect(c.destination); for (const [r, v] of DRONE) { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = mine() * r; a.gain.value = v; o.connect(a); a.connect(g); o.start(); } strings = c; }
  function droneOff() { strings?.close(); strings = null; }

  // ---- a take ----
  // run: { phase: 'open' | 'listen' | 'wait' | 'lead' | 'sing' | 'end', id, hz: what was sung, in cents, every 10 ms from the first sound fed in, m: how many, start: the step of it at which the phrase begins }
  async function go() {
    if (run) return run.phase === 'sing' ? finish() : stopAll();
    hush(); $('msg').hidden = true; const q = p(), r = run = { phase: 'open', along: way.along, speed: way.speed, my: mine(), hz: new Float64Array(4000).fill(NaN), m: 0, parts: [], n: 0, id: 0, start: null }, live = () => run === r; take = null; status('Opening the microphone'); show();
    try {
      r.stream = await page.openMic(); if (!live()) return shut(r); r.ctx = page.quietContext(); await r.ctx.resume(); r.rate = r.ctx.sampleRate; navigator.wakeLock?.request('screen').then(l => { if (live()) r.lock = l; else l.release(); }).catch(() => { });
      await page.tap(r.ctx, r.ctx.createMediaStreamSource(r.stream), x => fed(r, x)); if (!live()) return shut(r); r.stream.getAudioTracks()[0].onended = () => { if (live()) { if (r.phase === 'sing') finish(); else stopAll(); page.fail('Another app took the microphone, or it was disconnected.'); } };
      const { line } = ref(); r.first = q.a; while (r.first < q.b && line[r.first] !== line[r.first]) r.first++;   // where the reference begins to sound
      if (!r.along) { r.phase = 'listen'; status('Listen'); show(); if (!await hearRef() || !live()) { if (live()) stopAll(); return; } await wait(ECHO); if (!live()) return; }
      page.worker.postMessage({ type: 'start', rate: r.rate, careful: false, take: true }); r.feeding = true; r.since = performance.now(); if (way.drone) droneOn();
      if (!r.along) { r.phase = 'wait'; head = q.a; status('Now sing it'); show(); return; }
      r.phase = 'lead'; status('Get ready'); show(); const blob = phraseSound(); await wait(LEAD * 1000); if (!live()) return; r.first = q.a;
      const played = sound(blob, r.speed, t => q.a + t / STEP); audio.onplaying = () => { audio.onplaying = null; if (!live() || r.start !== null) return; r.start = Math.max(0, now(r) - audio.currentTime / r.speed / STEP); r.phase = 'sing'; status('Sing'); show(); };
      const whole = await played; if (!live() || r.phase === 'end') return; if (whole) { await wait(500); if (live()) finish(); } else stopAll();
    } catch (e) { if (!live()) return shut(r); stopAll(); page.fail(e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this site in your browser settings, then try again.' : e.name === 'NotFoundError' ? 'No microphone was found on this device.' : 'Could not start: ' + e.message); }
  }
  const now = r => r.n / r.rate / STEP + Math.min(20, r.at ? (performance.now() - r.at) / 10 : 0);   // steps since the first sound fed in
  function fed(r, x) { if (run !== r || !r.feeding) return; const pcm = Int16Array.from(x, v => Math.max(-1, Math.min(1, v)) * 32767); r.parts.push(pcm); r.n += x.length; r.at = performance.now(); page.worker.postMessage({ type: 'audio', x }, [x.buffer]); }
  function heard(m) {
    const r = run; if (!r) return; if (m.type === 'started') { if (r.feeding && !r.id) r.id = m.id; return; } if (m.id !== r.id) return;
    if (m.type === 'line') {
      const end = m.from + m.hz.length; if (end > r.hz.length) { const b = new Float64Array(2 * end).fill(NaN); b.set(r.hz); r.hz = b; } for (let i = 0; i < m.hz.length; i++) r.hz[m.from + i] = m.hz[i] > 0 ? page.cents(m.hz[i]) : NaN; r.m = Math.max(r.m, end); dirty = true;
      if (r.phase === 'wait') { let k = 0; for (let i = 0; i < r.m && r.start === null; i++) { k = r.hz[i] === r.hz[i] ? k + 1 : 0; if (k === 12) { r.start = i - 11; r.phase = 'sing'; status('Singing'); show(); } } }   // the clock starts with the voice
    }
    if (m.type === 'done') r.done?.();
  }
  function silent(r, steps) { if (r.m < steps) return false; for (let i = r.m - steps; i < r.m; i++) if (r.hz[i] === r.hz[i]) return false; return true; }
  function watch(r) {   // when a take is over
    if (r.phase === 'wait' && performance.now() - r.since > PATIENCE * 1000) { stopAll(); return page.fail('No voice was heard. Sing closer to the microphone, or check which one is used under About.'); }
    if (r.phase !== 'sing' || r.along) return; const q = p(), over = (head - q.b) / (q.b - q.a);
    if (over >= 0 && silent(r, TAIL) || over > .6 + 150 / (q.b - q.a) || silent(r, 300)) finish();
  }
  async function finish() {
    const r = run; if (!r || r.phase === 'end') return; r.phase = 'end'; r.feeding = false; const q = p(); if (r.along) hush(); droneOff(); status('Lining up'); show(); const done = new Promise(y => { r.done = y; }); page.worker.postMessage({ type: 'end' }); r.stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); await done; if (run !== r) return; run = null; shut(r); status('');
    const cents = clean(r.hz.subarray(0, r.m)); let a = 0, b = r.m; while (a < b && cents[a] !== cents[a]) a++; while (b > a && cents[b - 1] !== cents[b - 1]) b--;
    if (cents.filter(c => c === c).length < 20) { show(); return page.fail('No singing was heard in that take. Sing closer to the microphone, and hold the notes.'); }
    const t = { cents, rate: r.rate, parts: r.parts, n: r.n, speed: r.speed, my: r.my, first: r.first, start: Math.max(0, Math.min(a, Math.round(r.start ?? a))), end: Math.min(r.m, b + 15), number: q.count = (q.count || 0) + 1 };
    if (!r.along) t.start = a; else t.first = q.a + (t.start - r.start) * r.speed;
    judge(q, t); q.takes.push(t); if (q.takes.length > KEPT) q.takes.shift(); if (p() === q) { take = t; head = q.a; } show();
  }
  function judge(q, t) {   // puts a take on the scale of the reference, and lines it up
    const { line, sa } = ref(), want = Float64Array.from(line.subarray(q.a, q.b)), moved = t.cents.map(c => c - page.cents(t.my) + page.cents(sa)); t.octave = octaves(want, moved, t.speed);
    t.x = moved.map(c => c + t.octave); t.away = transposed(want, t.x, t.speed); t.at = lineUp(want, t.x, t.speed).at; t.heard = read(t.x);
  }
  function shut(r) { r.feeding = false; r.stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); r.lock?.release?.(); if (r.ctx && r.ctx.state !== 'closed') r.ctx.close().catch(() => { }); }
  function stopAll() { const r = run; run = null; hush(); droneOff(); if (r) { if (r.feeding || r.phase === 'end') page.worker.postMessage({ type: 'cancel' }); shut(r); status(''); take = p().takes.at(-1) || null; head = p().a; show(); } }
  $('sing').onclick = go; $('exit').onclick = leave;

  // ---- saved references ----
  async function keep() {
    const { rec, line, loud, sa, careful } = ref(), name = $('savename').value.trim() || rec.name || 'Reference'; $('save').disabled = true;
    try { rec.saved = await shelf.put({ id: rec.saved, name, when: Date.now(), seconds: rec.n / rec.rate, sa, careful, raaga: $('inraaga').value, cuts: list.map(q => [q.a, q.b]) }, rec, line, loud); rec.name = name; $('savename').value = name; $('saved').textContent = 'Saved in this browser.'; } catch (e) { console.error(e); $('saved').textContent = e.name === 'QuotaExceededError' ? 'There is not enough room in this browser to save it.' : 'This browser could not save it.'; }
    $('save').disabled = false; await shelve();
  }
  $('saving').onsubmit = e => { e.preventDefault(); keep(); };
  async function shelve() {
    try { kept = await shelf.list(); } catch { kept = []; }
    $('keptlist').replaceChildren(...kept.map(k => {
      const li = make('li'), open = make('button', 'Practice'), drop = make('button', 'Delete'), text = make('span', k.name), acts = make('div'); text.append(make('small', `${clock(k.seconds)}, ${k.cuts.length} phrases${k.raaga && k.raaga !== '*' ? ', ' + k.raaga : ''}`)); acts.className = 'acts'; open.setAttribute('aria-label', `Practice ${k.name}`); drop.setAttribute('aria-label', `Delete ${k.name}`);
      open.onclick = async () => {
        open.disabled = true; try { const r = await shelf.get(k.id); const phrases = k.cuts.map(([a, b]) => ({ a, b })); phrases.saved = true; page.open({ ...k, line: r.line, loud: r.loud, rec: { rate: r.rate, parts: [r.pcm], n: r.pcm.length, saved: k.id, name: k.name, phrases } }); enter(); } catch (e) { console.error(e); page.fail('This reference could not be opened.'); } open.disabled = false;
      };
      drop.onclick = async () => { if (!drop.dataset.sure) { drop.dataset.sure = 1; drop.textContent = 'Press again to delete'; return; } await shelf.drop(k.id).catch(e => console.error(e)); if (ref().rec?.saved === k.id) delete ref().rec.saved; await shelve(); };
      acts.append(open, drop); li.append(text, acts); return li;
    })); page.changed();
  }

  // ---- the picture ----
  const canvas = $('duet'), g = canvas.getContext('2d'); let W = 0, H = 0;
  new ResizeObserver(() => { const d = devicePixelRatio || 1; W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = W * d; canvas.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); dirty = true; }).observe(canvas);
  const PAD = 25, wide = () => Math.max(300, Math.min(p().b - p().a + 2 * PAD, W < 600 ? 700 : 1200));   // steps shown: the whole phrase, or as much as fits
  const left = () => Math.max(p().a - PAD, Math.min(p().b + PAD - wide(), head - .35 * wide())), x2i = x => left() + (x - GUTTER) / (W - GUTTER) * wide();
  function limits() {
    const q = p(), { line } = ref(), c = []; for (let i = q.a; i < q.b; i++) if (line[i] === line[i]) c.push(line[i]); c.sort((x, y) => x - y); let lo = c[Math.floor(c.length * .01)] - 150, hi = c[Math.floor(c.length * .99)] + 150; if (hi - lo < 900) { const m = (lo + hi) / 2; lo = m - 450; hi = m + 450; } return [lo, hi];
  }
  function draw() {
    if (!W || !p()) return; const col = page.colours(), { line, parts, sa } = ref(), q = p(), r = run, [lo, hi] = limits(), t0 = left(), s = wide(), X = i => GUTTER + (i - t0) / s * (W - GUTTER), Y = c => H - 16 - (c - lo) / (hi - lo) * (H - 44), off = page.cents(sa), font = "14px 'Familjen Grotesk',system-ui,sans-serif";
    g.clearRect(0, 0, W, H); g.font = font; g.textBaseline = 'middle'; g.lineJoin = g.lineCap = 'round'; const gap = Y(0) - Y(100);
    for (let k = Math.ceil((lo - off) / 100); k <= (hi - off) / 100; k++) { const name = swara(k * 100).name, y = Y(off + k * 100), strong = name === 'S' || name === 'P'; g.strokeStyle = strong ? col.soft : col.grid; g.lineWidth = name === 'S' ? 1.6 : 1; g.beginPath(); g.moveTo(GUTTER, y); g.lineTo(W, y); g.stroke(); if (gap >= 13 || strong || gap >= 8 && ['G2', 'D1', 'R1', 'M1', 'N2'].includes(name)) { g.fillStyle = strong ? col.ink : col.soft; g.textAlign = 'right'; g.fillText(name, GUTTER - 8, y); } }
    g.save(); g.beginPath(); g.rect(GUTTER, 0, W - GUTTER, H); g.clip();
    const trace = (n, x, y) => { g.beginPath(); let pen = false, last = 0; for (let i = 0; i < n; i++) { const c = y(i); if (c !== c) { pen = false; continue; } if (pen && Math.abs(c - last) < 350) g.lineTo(X(x(i)), Y(c)); else g.moveTo(X(x(i)), Y(c)); pen = true; last = c; } g.stroke(); };
    g.strokeStyle = col.ink; g.globalAlpha = .24; g.lineWidth = 11; trace(q.b - q.a, i => q.a + i, i => line[q.a + i]); g.globalAlpha = 1;
    g.fillStyle = col.ink; g.textAlign = 'center'; g.font = "500 " + font; let last = -99; for (const z of parts) if (z.a >= q.a - 5 && z.b <= q.b + 5 && (z.kind === 'steady' && z.b - z.a >= 15 || z.kind === 'oscillation')) { const x = X((z.a + z.b) / 2); if (x - last < 26) continue; last = x; g.fillText(swara(z.centre - off).name, x, Math.max(9, Y(z.high) - 18)); }
    g.strokeStyle = col.steady; g.lineWidth = 3;
    if (r && r.start !== null && r.phase !== 'open') {   // the voice as it is sung, on the octave nearest to the reference
      const move = off - page.cents(r.my), from = Math.max(0, Math.floor(r.start) - 5); let d = 0, k = 0; for (let i = from; i < r.m; i++) { const c = r.hz[i], w = line[Math.round(r.first + (i - r.start) * r.speed)]; if (c === c && w === w) { d += w - c - move; k++; } } const oct = k ? 1200 * Math.round(d / k / 1200) : 0;
      trace(r.m - from, i => r.first + (from + i - r.start) * r.speed, i => r.hz[from + i] + move + oct);
    } else if (take && !r) { if (lined) trace(q.b - q.a, i => q.a + i, i => take.at[i] < 0 ? NaN : take.x[take.at[i]]); else trace(take.end - take.start, i => take.first + i * take.speed, i => take.x[take.start + i]); }
    if (!r || r.phase !== 'open') { g.strokeStyle = col.ink; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(head), 0); g.lineTo(X(head), H); g.stroke(); } g.restore();
  }
  let lit = []; function mark() { const next = playing || run?.phase === 'sing' ? [...$('writtenref').querySelectorAll('.nt')].filter(e => e.dataset.a !== '' && head >= +e.dataset.a && head < +e.dataset.b) : []; for (const e of lit) if (!next.includes(e)) e.classList.remove('lit'); for (const e of next) e.classList.add('lit'); lit = next; }
  function tick() {
    if (!on) return; const r = run;
    if (playing) { head = playing.place(audio.currentTime); dirty = true; } else if (r?.phase === 'lead') { head = p().a - Math.max(0, LEAD * 1000 - (performance.now() - r.since)) / 10 * r.speed; dirty = true; } else if (r?.phase === 'sing') { head = r.first + (now(r) - r.start) * r.speed; dirty = true; }
    if (r) watch(r); const label = playing && !run ? 'Pause' : 'Hear phrase'; if ($('hearref').textContent !== label) $('hearref').textContent = label;
    if (dirty) { dirty = false; draw(); mark(); } requestAnimationFrame(tick);
  }
  canvas.onclick = e => { if (run) return; hush(); head = Math.max(p().a, Math.min(p().b, x2i(e.offsetX))); canSplit(); dirty = true; };
  canvas.onkeydown = e => { const by = { ArrowLeft: -10, ArrowRight: 10 }[e.key]; if (by && !run) { hush(); head = Math.max(p().a, Math.min(p().b, head + by)); canSplit(); dirty = true; e.preventDefault(); } };
  $('writtenref').onclick = e => { const x = e.target.closest('.nt'); if (x?.dataset.a && !run) ends(() => hearRef(Math.max(p().a, +x.dataset.a)))(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && run && run.phase !== 'end') stopAll(); });
  setTimeout(shelve);
  return { enter, heard, any: () => kept.length > 0, takes: id => !!id && !!run && run.id === id, broken() { if (run) stopAll(); }, get state() { return { on, at, list, take, phase: run?.phase, my, run }; } };
}
