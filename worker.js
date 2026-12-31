// Turns sound into a melody line and candidates for Sa, away from the screen's thread.
//   quick line:   SwiftF0, for one voice or instrument, and as a first sketch of accompanied music
//   careful line: FTA-Net trained on Carnatic singing, a second or two later, on several workers
//   film line:    the voice or the instrument that leads in film and light music, a few seconds later; see lib/film.js.
//                 It also takes the stretches where the careful line, which knows only singing, finds little: a veena or violin alone
// Unless the page says which, the notes that sound together decide what kind of music it is.
import * as ort from './vendor/onnxruntime/ort.wasm.min.mjs';
import { Resampler } from './lib/resample.js';
import { pair, RATE as SLOW, HOP, BINS, REACH } from './lib/cfp.js';
import { Tracker, thin, SPAN, bands, chords, kind, NEW, ASIDE, WIDE, HOP as STEP, NOTE_RATE, NOTE_HOP, NOTE_WIDE, NOTE_ASIDE, NOTE_NEW, CONTOUR } from './lib/film.js';
import { Drone, candidates, FRAME, HOP as DRONE_HOP } from './lib/sa.js';

const FAST = 16000, WINDOW = 128, QUICK_HOP = 256, AHEAD = 10, BEHIND = 11;   // SwiftF0 frames of 16 ms; it looks 10 ahead and 11 back
const here = f => new URL(f, import.meta.url).href;
const CHECKS = [8, 15, 30, 60];   // seconds after which the kind of music is judged, and judged again
let quick, wasm, model, notes, pool = [], idle = [], job = null, generation = 0, voice = null;

async function get(file) {
  const r = await fetch(here(file)); if (!r.ok) throw new Error(`${file}: ${r.status}`);
  const reader = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; postMessage({ type: 'progress', file, bytes: n }); }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}
async function load() {
  [wasm, model, notes] = await Promise.all([get('vendor/onnxruntime/ort-wasm-simd-threaded.wasm'), get('models/ftanet-carnatic.onnx'), get('models/basic-pitch.onnx')]);
  ort.env.logLevel = 'error'; ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm; ort.env.wasm.wasmPaths = { mjs: here('vendor/onnxruntime/ort-wasm-simd-threaded.mjs') };
  quick = await ort.InferenceSession.create(await get('models/swiftf0.onnx'), { executionProviders: ['wasm'], logSeverityLevel: 3 });
  const count = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  await Promise.all(Array.from({ length: count }, () => new Promise((yes, no) => {
    const w = new Worker(here('net.js'), { type: 'module' });
    w.onmessage = ({ data: m }) => { if (m.type === 'ready') { pool.push(w); idle.push(w); yes(); } else if (m.type === 'voiced') { w.voiced = true; idle.push(w); hand(); } else if (m.type === 'done') { if (w.wanted) { w.postMessage({ type: 'voice', model: w.wanted }); w.wanted = null; } else idle.push(w); took(m); } else { no(new Error(m.message)); postMessage({ type: 'error', message: m.message }); } };
    w.onerror = e => no(new Error(e.message || 'the melody model did not start')); w.postMessage({ type: 'load', wasm, model, notes });
  })));
  postMessage({ type: 'loaded', workers: count });
}

async function voiced() {   // the large voice network is fetched when film music is first heard, for two workers at most, because it takes much memory
  if (voice) return; voice = true;
  try {
    const m = await get('models/rmvpe-small.onnx'); postMessage({ type: 'progress', file: 'voice', bytes: 0 });
    for (const w of pool.slice(0, 2)) { const at = idle.indexOf(w); if (at >= 0) idle.splice(at, 1); else w.wanted = m; if (at >= 0) w.postMessage({ type: 'voice', model: m }); }
  } catch (e) {
    voice = null; const j = job; if (j?.kind === 'careful') { forget(j); j.alone = true; console.warn(e); return finish(j); }   // Carnatic music goes on without it
    postMessage({ type: 'error', message: 'the film music model could not be loaded: ' + (e?.message || e) }); }
}

class Tape {   // sound that grows
  constructor() { this.x = new Float32Array(1 << 18); this.n = 0; }
  add(s) { if (this.n + s.length > this.x.length) { const b = new Float32Array(Math.max(2 * this.x.length, this.n + s.length)); b.set(this.x.subarray(0, this.n)); this.x = b; } this.x.set(s, this.n); this.n += s.length; }
}
function grow(a, n) { if (a.length >= n) return a; const b = new a.constructor(Math.max(n, 2 * a.length)); b.set(a); return b; }

function start(m) {
  generation++; const auto = m.kind === 'auto', which = auto ? null : m.kind;
  job = { id: generation, take: m.take, auto, kind: which, fast: new Resampler(m.rate, FAST), slow: auto || which === 'careful' ? new Resampler(m.rate, SLOW) : null, mid: auto || which !== 'quick' ? new Resampler(FAST, NOTE_RATE) : null,
    m: new Tape(), noteAt: 0, voiceAt: 0, contour: new Map(), rows: new Map(), classes: [], dropped: false, tracker: new Tracker(), film: new Float32Array(4096), filmed: 0, checked: 0, conf: new Float32Array(4096), room: [], f: new Tape(), s: new Tape(), drone: new Drone(), droneAt: 0, quickAt: 0,
    sketch: new Float32Array(4096), sketched: 0, line: new Float32Array(4096), sure: new Uint8Array(4096), lined: 0, feat: null, made: 0, top: [1e-9, 1e-9, 1e-9], queue: [], waiting: 0, ended: false, lent: new Uint8Array(4096), fill: null, filled: 0, block: 0, ask: 0, level: 0, spent: 0 };
  postMessage({ type: 'started', id: job.id, take: job.take }); if (which === 'film') voiced();
}

async function sketch(j, last) {   // the quick line, from where it stopped; only frames whose surroundings have been heard are kept
  const have = last ? Math.ceil(j.f.n / QUICK_HOP) : Math.floor(j.f.n / QUICK_HOP) - AHEAD; if (have <= j.quickAt) return;
  const from = Math.max(0, j.quickAt - BEHIND), to = Math.min(have, j.quickAt + 1800), end = Math.min(j.f.n, (to + AHEAD) * QUICK_HOP); let x = j.f.x.slice(from * QUICK_HOP, end); if (x.length < 4096) { const p = new Float32Array(4096); p.set(x); x = p; }
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v)); j.peak = Math.max(peak, (j.peak || 0) * .98); if (j.peak > 1e-4 && j.peak < .25) { const g = .25 / j.peak; for (let i = 0; i < x.length; i++) x[i] *= g; }
  const r = await quick.run({ audio: new ort.Tensor('float32', x, [1, x.length]), fmin: new ort.Tensor('float32', [60], []), fmax: new ort.Tensor('float32', [1100], []) }); if (j !== job) return;
  const hz = r.pitch.data, conf = r.confidence.data, a = Math.ceil(j.quickAt * QUICK_HOP / 160), b = Math.min(Math.ceil(to * QUICK_HOP / 160), Math.ceil(j.f.n / 160));
  j.sketch = grow(j.sketch, b); j.sketchAll = grow(j.sketchAll || new Float32Array(4096), b); j.conf = grow(j.conf, b);
  for (let i = a; i < b; i++) {   // from steps of 16 ms to steps of 10 ms
    const at = i * 160 / QUICK_HOP - from, k = Math.min(hz.length - 1, Math.floor(at)), l = Math.min(hz.length - 1, k + 1), w = at - k, near = Math.abs(Math.log2(hz[l] / hz[k])) < .2;
    const v = near ? hz[k] * (hz[l] / hz[k]) ** w : w < .5 ? hz[k] : hz[l]; j.sketchAll[i] = v; j.conf[i] = conf[w < .5 ? k : l]; j.sketch[i] = j.conf[i] >= .5 ? v : 0;
  }
  j.quickAt = to; j.sketched = b; if (to < have) await sketch(j, last);
}

async function careful(j) {   // cuts the sound into windows of 128 frames for the careful model, no faster than they are used
  if (j.cutting) return; j.cutting = true;
  while (j === job && j.kind === 'careful') {
    const last = j.flushed, total = last ? Math.max(1, Math.ceil(j.s.n / HOP) - 1) : Math.floor((j.s.n - REACH) / HOP) - 1;
    if (j.queue.filter(q => !q.what).length > pool.length + 1) { await new Promise(r => { j.room.push(r); }); continue; }
    if (j.made >= total && !(last && j.made % WINDOW)) break;
    const at = Math.floor(j.made / WINDOW), i = j.made % WINDOW; if (!i) j.feat = new Float32Array(BINS * WINDOW * 3);
    if (j.made < total) {
      const p = pair(j.s.x, (j.made + 1) * HOP - 1, (j.made + 2) * HOP - 1);
      for (let q = 0; q < 2; q++) for (let b = 0; b < BINS; b++) for (let c = 0; c < 3; c++) { const v = p[(q * BINS + b) * 3 + c]; if (v > j.top[c]) j.top[c] = v; j.feat[(b * WINDOW + i + q) * 3 + c] = v; }
      j.made += 2;
    } else j.made += WINDOW - i;
    if (j.made % WINDOW === 0) { const x = j.feat; for (let k = 0; k < x.length; k++) x[k] /= j.top[k % 3]; j.queue.push({ at, x }); j.waiting++; j.feat = null; hand(); }
    if (j.made % 32 === 0) await new Promise(r => setTimeout(r));   // let messages in
  }
  j.cutting = false; if (j.flushed && j.kind === 'careful') { j.cut = true; finish(j); }
}
function hand() {
  const j = job; if (!j) return;
  for (let i = idle.length - 1; i >= 0 && j.queue.length; i--) {
    const w = idle[i], at = j.queue.findIndex(q => q.what !== 'voice' || w.voiced); if (at < 0) continue; const [q] = j.queue.splice(at, 1); idle.splice(i, 1); w.postMessage({ type: 'run', id: j.id, ...q }, [q.x.buffer]); for (const f of j.room.splice(0)) f();
  }
}
function snippet(j, at) { const a = (at * NOTE_NEW - NOTE_ASIDE) * NOTE_HOP, x = new Float32Array(NOTE_WIDE); for (let i = Math.max(0, -a); i < NOTE_WIDE && a + i < j.m.n; i++) x[i] = j.m.x[a + i]; return x; }
function spectrum(j, at) {
  const from = at * NEW - ASIDE; let top = 0; for (let i = Math.max(0, from * STEP), e = Math.min(j.f.n, (from + WIDE) * STEP); i < e; i++) top = Math.max(top, Math.abs(j.f.x[i])); j.loudest = Math.max(top, (j.loudest || 0) * .9);
  return bands(j.f.x, j.f.n, from, j.loudest > 1e-4 ? .8 / j.loudest : 1);
}
async function film(j) {   // cuts the sound for the two networks that follow film music. The notes network also runs for a minute to tell what kind of music it is
  if (j.filming) return; j.filming = true;
  while (j === job) {
    const last = j.flushed, notesDue = last ? Math.max(1, Math.ceil(j.m.n / NOTE_HOP / NOTE_NEW)) : Math.floor((j.m.n - NOTE_WIDE) / NOTE_HOP / NOTE_NEW + NOTE_ASIDE / NOTE_NEW) + 1, voicesDue = j.kind !== 'film' ? 0 : last ? Math.max(1, Math.ceil(j.f.n / STEP / NEW)) : Math.floor((j.f.n / STEP - WIDE - 4 + ASIDE) / NEW) + 1;
    const heard = j.noteAt * NOTE_NEW * NOTE_HOP / NOTE_RATE, wants = j.noteAt < notesDue && (j.kind === 'film' || j.auto && heard < CHECKS.at(-1) + 2), sings = j.voiceAt < voicesDue; if (!wants && !sings) break;
    if (j.queue.length > pool.length + 1) { await new Promise(r => { j.room.push(r); }); continue; }
    if (wants && (!sings || heard <= j.voiceAt * NEW / 100)) {
      j.queue.push({ what: 'notes', at: j.noteAt, x: snippet(j, j.noteAt) }); j.noteAt++;
    } else {
      j.queue.push({ what: 'voice', at: j.voiceAt, x: spectrum(j, j.voiceAt) }); j.voiceAt++;
    }
    j.asked = (j.asked || 0) + 1; hand(); await new Promise(r => setTimeout(r));   // let messages in
  }
  j.filming = false;
}
// While the careful line is followed, the stretches in which it finds little go to the two film networks, in blocks of NEW steps. Blocks in a row share one tracker.
function lend(j) {
  if (j.kind !== 'careful') return; const total = Math.ceil(j.f.n / STEP), known = j.cut && !j.waiting ? total : Math.min(j.lined, j.sketched);
  while (j.block * NEW < total && (j.flushed && known >= total || known >= (j.block + 1) * NEW + SPAN)) {
    const from = j.block * NEW, to = Math.min(total, from + NEW), a = Math.max(0, from - SPAN), b = Math.min(total, to + SPAN), take = !j.take && !j.alone && to - from > 50 && thin(j.line.subarray(a, b), loudness(j, a, b), from - a, to - a, j.usual ??= []);
    if (take) {
      if (!voice) voiced(); const f = j.fill && j.fill.to === from ? j.fill : null; if (f) f.to = to; else { const n = { from, to, tracker: new Tracker(), voiceAt: j.block, noteAt: Math.floor(from * STEP / FAST * NOTE_RATE / NOTE_HOP / NOTE_NEW), rows: new Map(), contour: new Map(), next: null }; if (j.fill) j.fill.next = n; j.fill = n; j.first ??= n; }
    } else if (j.fill) j.fill.closed = true;
    j.block++; if (!j.first) j.filled = to;
  }
  if (j.block * NEW >= total && known >= total && j.flushed) { j.judged = true; if (j.fill) j.fill.closed = true; }
  borrow(j); supply(j);
}
const noteOf = t => t * STEP / FAST * NOTE_RATE / NOTE_HOP;
function supply(j) {   // the sound of those stretches, one stretch after the other
  for (let f = j.first; f; f = f.next) {
    for (;;) {   // both networks side by side, and never many looks ahead of what has been worked off
      const sings = f.voiceAt * NEW < f.to, wants = f.noteAt * NOTE_NEW <= noteOf(f.to) + 1; if (!sings && !wants) break; if (j.queue.filter(q => q.lent).length > pool.length + 1) return hand();
      if (sings && (!wants || f.voiceAt * NEW <= f.noteAt * NOTE_NEW * NOTE_HOP / NOTE_RATE * 100)) { j.queue.push({ what: 'voice', lent: true, at: f.voiceAt, x: spectrum(j, f.voiceAt) }); f.voiceAt++; } else { j.queue.push({ what: 'notes', lent: true, at: f.noteAt, x: snippet(j, f.noteAt) }); f.noteAt++; }
    }
  }
  hand();
}
function forget(j) { j.first = j.fill = null; j.block = j.filled = 0; j.judged = false; j.usual = []; j.lent.fill(0); j.queue = j.queue.filter(q => !q.lent); }
function borrow(j) {
  while (j.first) {
    const f = j.first, T = f.tracker; while (T.top.length < f.to - f.from) { const at = (f.from + T.top.length) / NEW, rows = f.rows.get(Math.floor(at)); if (!rows) break; const n = Math.min(NEW, f.to - f.from - T.top.length); for (let i = 0; i < n; i++) T.row(rows.subarray(i * 360, i * 360 + 360)); }
    const contour = i => f.contour.get(Math.floor(i / NOTE_NEW))?.subarray(i % NOTE_NEW * CONTOUR, (i % NOTE_NEW + 1) * CONTOUR), whole = f.closed && T.top.length === f.to - f.from;
    while (T.t < T.ready(whole)) {
      const t = f.from + T.t, p = noteOf(t), i = Math.floor(p), a = contour(i), b = contour(i + 1); if (!a || !b) break;
      const at = Math.floor(t / NEW); T.step(f.rows.get(at).subarray(t % NEW * 360, t % NEW * 360 + 360), a, b, p - i);
      if (t % NEW === NEW - 1) f.rows.delete(at); f.contour.delete(Math.floor(i / NOTE_NEW) - 1);
    }
    if (T.t) { const l = T.line(Math.max(0, (f.kept || 0) - 300)), at = f.from + T.t - l.length; j.film = grow(j.film, at + l.length); j.lent = grow(j.lent, at + l.length); j.film.set(l, at); j.lent.fill(1, at, at + l.length); f.kept = T.t; j.filled = Math.max(j.filled, f.from + (whole && T.t === f.to - f.from ? T.t : Math.max(0, T.t - 100))); }
    if (!whole || T.t < f.to - f.from) return; j.first = f.next; if (j.fill === f) j.fill = null;
  }
  j.filled = Math.max(j.filled, Math.min(j.block * NEW, Math.ceil(j.f.n / STEP)));
}
function follow(j) {   // the film melody, as far as both networks have looked
  const total = Math.ceil(j.f.n / STEP), T = j.tracker, was = T.t;
  for (let at = Math.floor(T.top.length / NEW); j.rows.has(at) && T.top.length < (at + 1) * NEW && T.top.length < total; at++) { const rows = j.rows.get(at); for (let i = 0; i < NEW && (at * NEW + i < total); i++) T.row(rows.subarray(i * 360, i * 360 + 360)); }
  const all = j.flushed && T.top.length >= total, end = j.flushed ? Math.max(1, Math.ceil(j.m.n / NOTE_HOP / NOTE_NEW)) * NOTE_NEW - 1 : Infinity, contour = i => { i = Math.min(i, end); return j.contour.get(Math.floor(i / NOTE_NEW))?.subarray(i % NOTE_NEW * CONTOUR, (i % NOTE_NEW + 1) * CONTOUR); };
  while (T.t < T.ready(all)) {
    const p = T.t * STEP / FAST * NOTE_RATE / NOTE_HOP, i = Math.floor(p), a = contour(i), b = contour(i + 1); if (!a || !b) break;
    const at = Math.floor(T.t / NEW); T.step(j.rows.get(at).subarray(T.t % NEW * 360, T.t % NEW * 360 + 360), a, b, p - i);
    if (T.t % NEW === 0) j.rows.delete(at); const past = Math.floor(i / NOTE_NEW) - 1; if (past >= 0) j.contour.delete(past);
  }
  if (T.t === was) return; const from = Math.max(0, j.filmed - 300), l = T.line(from); j.film = grow(j.film, T.t); j.film.set(l, from); j.filmed = all && T.t >= total ? T.t : Math.max(j.filmed, T.t - 100); j.dropped = true; send(j);
}
function decide(j) {   // what kind of music this is: at the checks, or at the end of a shorter one
  if (!j.auto) return; let n = 0; while (j.classes[n]) n++; const heard = n * NOTE_NEW * NOTE_HOP / NOTE_RATE, over = j.flushed && n >= Math.ceil(j.m.n / NOTE_HOP / NOTE_NEW);
  if (heard < (CHECKS[j.checked] ?? Infinity) && !(over && !j.kind)) return; while (heard >= CHECKS[j.checked]) j.checked++;
  const steps = Math.min(j.sketched, Math.round(heard * 100)), loud = loudness(j, 0, steps), order = Float32Array.from(loud).sort(), least = order[Math.floor(steps * .9)] - 20; let sounding = 0, clear = 0; for (let i = 0; i < steps; i++) if (loud[i] > least) { sounding++; if (j.conf[i] > .9) clear++; }
  const now = kind({ chords: chords(j.classes.slice(0, n).flatMap(c => [...c])), clear: clear / Math.max(1, sounding), sounding: sounding / Math.max(1, steps) }, j.kind); if (now === j.kind) return;
  if (j.kind === 'quick' && now === 'careful' && heard > CHECKS[1]) return;   // too fine a difference to start over for
  j.kind = now; j.sent = 0; forget(j); if (now === 'film') { if (j.dropped) { j.dropped = false; j.contour.clear(); j.rows.clear(); j.noteAt = j.voiceAt = j.filmed = 0; j.tracker = new Tracker(); } voiced(); } else j.contour.clear(), j.dropped = true;
  if (now === 'careful') careful(j); film(j); send(j); askSa(j); finish(j);
}
let chunks = [], busy = false;
function took(m) {
  hand(); const j = job; if (!j || m.id !== j.id) return;
  if (m.what) {
    j.asked--; if (j.kind === 'careful') for (let f = j.first; f; f = f.next) { if (m.what === 'voice') { if (m.at >= Math.floor((f.from + f.tracker.t) / NEW) && m.at < f.voiceAt) f.rows.set(m.at, m.rows); } else if (m.at >= Math.floor(noteOf(f.from + f.tracker.t) / NOTE_NEW) && m.at < f.noteAt) f.contour.set(m.at, m.contour); }
    if (m.what === 'voice') { if (j.kind === 'film') j.rows.set(m.at, m.rows); } else { j.classes[m.at] = m.classes; if (j.kind === 'film' || !j.kind) { if (m.at >= Math.floor(j.tracker.t * STEP / FAST * NOTE_RATE / NOTE_HOP / NOTE_NEW)) j.contour.set(m.at, m.contour); } else j.dropped = true; decide(j); }
    if (j.kind === 'film') follow(j); film(j); return finish(j);
  }
  const a = m.at * WINDOW + 1; j.line = grow(j.line, a + WINDOW); j.sure = grow(j.sure, a + WINDOW); j.sure[0] = 1; j.line.set(m.hz, a); j.sure.fill(1, a, a + WINDOW); j.waiting--;
  while (j.lined < j.sure.length && j.sure[j.lined]) j.lined++;
  if (j.kind === 'careful') send(j); finish(j);
}
const settled = j => j.kind === 'quick' ? j.sketched : j.kind === 'careful' ? Math.min(j.lined, j.sketched, j.filled) : j.kind === 'film' ? Math.min(j.filmed, j.sketched) : 0;   // how far the melody is final
function best(j, i) {   // the careful line decides what the melody is; where the quick one agrees, its finer pitch is used
  const film = j.kind === 'film', known = film ? i < j.tracker.t : j.kind === 'careful' && j.sure[i]; if (!known) return i < j.sketched ? j.sketch[i] : 0;
  const hz = film ? j.film[i] : j.lent[i] && j.film[i] || j.line[i], q = i < j.sketched ? j.sketchAll[i] : 0; return hz && q && Math.abs(Math.log2(q / hz)) < .05 ? q : hz;
}
function melody(j, a, b) { return Float32Array.from({ length: b - a }, (_, i) => best(j, a + i)); }
function loudness(j, a, b) {   // decibels over 30 ms around each step
  return Float32Array.from({ length: b - a }, (_, i) => { const at = (a + i) * 160 + 80, u = Math.max(0, at - 240), v = Math.min(j.f.n, at + 240); let s = 0; for (let k = u; k < v; k++) s += j.f.x[k] ** 2; return 10 * Math.log10(s / Math.max(1, v - u) + 1e-10); });
}
function send(j) {
  const n = j.sketched, sure = settled(j), from = Math.max(0, Math.min(j.sent || 0, j.kind === 'careful' ? Math.min(j.lined - WINDOW * 4, sure - 300) : j.kind === 'film' ? sure - 300 : sure) - 4), hz = melody(j, from, n); j.sent = sure;
  postMessage({ type: 'line', id: j.id, from, hz, loud: loudness(j, from, n), sure, kind: j.kind, total: Math.ceil(j.f.n / 160), level: j.level, waiting: j.waiting });
}
function askSa(j, force) {
  if (j.take || !j.kind) return;   // a sung take is compared by the singer's own Sa
  const now = j.f.n / FAST; if (!force && (now < 4 || now - j.ask < Math.max(2, now / 20))) return; j.ask = now;
  const n = settled(j), cents = Float64Array.from({ length: n }, (_, i) => { const h = best(j, i); return h > 0 ? 1200 * Math.log2(h / 55) : NaN; });
  let held = 0; for (const c of cents) if (c === c) held++; if (held < 100 && !j.drone.frames) return;
  postMessage({ type: 'sa', id: j.id, list: candidates(j.drone, cents, 5), seconds: now, final: !!force });
}
async function pump() {
  if (busy) return; busy = true;
  try {
    while (chunks.length || (job && job.ended && !job.flushed)) {
      const j = job, some = chunks.splice(0, 40); if (!j) continue; let loud = 0, n = 0;
      for (const x of some) { const f = j.fast.push(x); j.f.add(f); if (j.mid) j.m.add(j.mid.push(Float32Array.from(f))); if (j.slow) j.s.add(j.slow.push(x)); for (const v of x) loud += v * v; n += x.length; }
      if (n) j.level = Math.sqrt(loud / n); const last = j.ended && !chunks.length;
      await sketch(j, last); if (j !== job) continue;
      for (let i = 0; !j.take && j.droneAt + FRAME <= j.f.n; j.droneAt += DRONE_HOP) { j.drone.frame(j.f.x.subarray(j.droneAt, j.droneAt + FRAME)); if (++i % 40 === 0) await new Promise(r => setTimeout(r)); }
      if (j !== job) continue; if (last) j.flushed = true; if (j.kind === 'careful') careful(j); if (j.mid) { film(j); decide(j); if (last && j.kind === 'film') follow(j); }
      send(j); askSa(j); finish(j);
      await new Promise(r => setTimeout(r));   // let messages in
    }
  } catch (e) { postMessage({ type: 'error', message: String(e?.message || e) }); }
  busy = false;
}
function finish(j) {
  const was = j.filled; lend(j); if (j.filled !== was) send(j);
  if (j.flushed && j.kind && (j.kind === 'quick' || j.kind === 'careful' && j.cut && !j.waiting && j.judged && !j.first || j.kind === 'film' && j.filmed >= Math.ceil(j.f.n / STEP)) && !j.done) { j.done = true; send(j); askSa(j, true); postMessage({ type: 'done', id: j.id }); }
}

async function hum(m) {   // the pitch of a hummed note: the middle of its loud, steady part
  const x = Float32Array.from(new Resampler(m.rate, FAST).push(m.x)); let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v)); if (peak < .003 || x.length < 8000) return postMessage({ type: 'hummed', hz: 0 });
  for (let i = 0; i < x.length; i++) x[i] *= .4 / peak;
  const r = await quick.run({ audio: new ort.Tensor('float32', x, [1, x.length]), fmin: new ort.Tensor('float32', [60], []), fmax: new ort.Tensor('float32', [1100], []) });
  const got = Array.from(r.pitch.data).filter((_, i) => r.confidence.data[i] >= .7).sort((a, b) => a - b), mid = got[got.length >> 1], near = got.filter(v => Math.abs(Math.log2(v / mid)) < .5 / 12);
  postMessage({ type: 'hummed', hz: near.length >= 40 && near.length > got.length / 2 ? near.reduce((a, b) => a + b) / near.length : 0 });
}

onmessage = ({ data: m }) => {
  if (m.type === 'load') load().catch(e => postMessage({ type: 'error', message: String(e?.message || e) }));
  if (m.type === 'start') { chunks = []; for (const f of job?.room.splice(0) || []) f(); start(m); }
  if (m.type === 'audio') { chunks.push(m.x); pump(); }
  if (m.type === 'end' && job) { job.ended = true; pump(); }
  if (m.type === 'cancel') { chunks = []; for (const f of job?.room.splice(0) || []) f(); job = null; }
  if (m.type === 'hum') hum(m).catch(e => postMessage({ type: 'error', message: String(e?.message || e) }));
};
