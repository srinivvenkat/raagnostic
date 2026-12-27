// Turns sound into a melody line and candidates for Sa, away from the screen's thread.
//   quick line:   SwiftF0, for one voice or instrument, and as a first sketch of accompanied music
//   careful line: FTA-Net trained on Carnatic singing, a second or two later, on several workers
import * as ort from './vendor/onnxruntime/ort.wasm.min.mjs';
import { Resampler } from './lib/resample.js';
import { pair, RATE as SLOW, HOP, BINS, REACH } from './lib/cfp.js';
import { Drone, candidates, FRAME, HOP as DRONE_HOP } from './lib/sa.js';

const FAST = 16000, WINDOW = 128, QUICK_HOP = 256, AHEAD = 10, BEHIND = 11;   // SwiftF0 frames of 16 ms; it looks 10 ahead and 11 back
const here = f => new URL(f, import.meta.url).href;
let quick, wasm, model, pool = [], idle = [], job = null, generation = 0;

async function get(file) {
  const r = await fetch(here(file)); if (!r.ok) throw new Error(`${file}: ${r.status}`);
  const reader = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; postMessage({ type: 'progress', file, bytes: n }); }
  const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}
async function load() {
  [wasm, model] = await Promise.all([get('vendor/onnxruntime/ort-wasm-simd-threaded.wasm'), get('models/ftanet-carnatic.onnx')]);
  ort.env.logLevel = 'error'; ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm; ort.env.wasm.wasmPaths = { mjs: here('vendor/onnxruntime/ort-wasm-simd-threaded.mjs') };
  quick = await ort.InferenceSession.create(await get('models/swiftf0.onnx'), { executionProviders: ['wasm'], logSeverityLevel: 3 });
  const count = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  await Promise.all(Array.from({ length: count }, () => new Promise((yes, no) => {
    const w = new Worker(here('net.js'), { type: 'module' });
    w.onmessage = ({ data: m }) => { if (m.type === 'ready') { pool.push(w); idle.push(w); yes(); } else if (m.type === 'done') { idle.push(w); took(m); } else { no(new Error(m.message)); postMessage({ type: 'error', message: m.message }); } };
    w.onerror = e => no(new Error(e.message || 'the melody model did not start')); w.postMessage({ type: 'load', wasm, model });
  })));
  postMessage({ type: 'loaded', workers: count });
}

class Tape {   // sound that grows
  constructor() { this.x = new Float32Array(1 << 18); this.n = 0; }
  add(s) { if (this.n + s.length > this.x.length) { const b = new Float32Array(Math.max(2 * this.x.length, this.n + s.length)); b.set(this.x.subarray(0, this.n)); this.x = b; } this.x.set(s, this.n); this.n += s.length; }
}
function grow(a, n) { if (a.length >= n) return a; const b = new a.constructor(Math.max(n, 2 * a.length)); b.set(a); return b; }

function start(m) {
  generation++; job = { id: generation, take: m.take, careful: m.careful, fast: new Resampler(m.rate, FAST), slow: m.careful ? new Resampler(m.rate, SLOW) : null, f: new Tape(), s: new Tape(), drone: new Drone(), droneAt: 0, quickAt: 0,
    sketch: new Float32Array(4096), sketched: 0, line: new Float32Array(4096), sure: new Uint8Array(4096), lined: 0, feat: null, made: 0, top: [1e-9, 1e-9, 1e-9], queue: [], waiting: 0, ended: false, ask: 0, level: 0, spent: 0 };
  postMessage({ type: 'started', id: job.id, take: job.take });
}

async function sketch(j, last) {   // the quick line, from where it stopped; only frames whose surroundings have been heard are kept
  const have = last ? Math.ceil(j.f.n / QUICK_HOP) : Math.floor(j.f.n / QUICK_HOP) - AHEAD; if (have <= j.quickAt) return;
  const from = Math.max(0, j.quickAt - BEHIND), to = Math.min(have, j.quickAt + 1800), end = Math.min(j.f.n, (to + AHEAD) * QUICK_HOP); let x = j.f.x.slice(from * QUICK_HOP, end); if (x.length < 4096) { const p = new Float32Array(4096); p.set(x); x = p; }
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v)); j.peak = Math.max(peak, (j.peak || 0) * .98); if (j.peak > 1e-4 && j.peak < .25) { const g = .25 / j.peak; for (let i = 0; i < x.length; i++) x[i] *= g; }
  const r = await quick.run({ audio: new ort.Tensor('float32', x, [1, x.length]), fmin: new ort.Tensor('float32', [60], []), fmax: new ort.Tensor('float32', [1100], []) }); if (j !== job) return;
  const hz = r.pitch.data, conf = r.confidence.data, a = Math.ceil(j.quickAt * QUICK_HOP / 160), b = Math.min(Math.ceil(to * QUICK_HOP / 160), Math.ceil(j.f.n / 160));
  j.sketch = grow(j.sketch, b); j.sketchAll = grow(j.sketchAll || new Float32Array(4096), b);
  for (let i = a; i < b; i++) {   // from steps of 16 ms to steps of 10 ms
    const at = i * 160 / QUICK_HOP - from, k = Math.min(hz.length - 1, Math.floor(at)), l = Math.min(hz.length - 1, k + 1), w = at - k, near = Math.abs(Math.log2(hz[l] / hz[k])) < .2;
    const v = near ? hz[k] * (hz[l] / hz[k]) ** w : w < .5 ? hz[k] : hz[l]; j.sketchAll[i] = v; j.sketch[i] = conf[w < .5 ? k : l] >= .5 ? v : 0;
  }
  j.quickAt = to; j.sketched = b; if (to < have) await sketch(j, last);
}

async function careful(j) {   // cuts the sound into windows of 128 frames for the careful model, no faster than they are used
  if (j.cutting) return; j.cutting = true;
  while (j === job) {
    const last = j.flushed, total = last ? Math.max(1, Math.ceil(j.s.n / HOP) - 1) : Math.floor((j.s.n - REACH) / HOP) - 1;
    if (j.queue.length > pool.length + 1) { await new Promise(r => { j.room = r; }); continue; }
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
  j.cutting = false; if (j.flushed) { j.cut = true; finish(j); }
}
function hand() {
  const j = job; if (!j) return;
  while (idle.length && j.queue.length) { const q = j.queue.shift(), w = idle.pop(); w.postMessage({ type: 'run', id: j.id, at: q.at, x: q.x }, [q.x.buffer]); j.room?.(); j.room = null; }
}
let chunks = [], busy = false;
function took(m) {
  hand(); const j = job; if (!j || m.id !== j.id) return;
  const a = m.at * WINDOW + 1; j.line = grow(j.line, a + WINDOW); j.sure = grow(j.sure, a + WINDOW); j.sure[0] = 1; j.line.set(m.hz, a); j.sure.fill(1, a, a + WINDOW); j.waiting--;
  while (j.lined < j.sure.length && j.sure[j.lined]) j.lined++;
  send(j); finish(j);
}
function best(j, i) {   // the careful line decides what the melody is; where the quick one agrees, its finer pitch is used
  if (!j.careful || !j.sure[i]) return i < j.sketched ? j.sketch[i] : 0;
  const hz = j.line[i], q = i < j.sketched ? j.sketchAll[i] : 0; return hz && q && Math.abs(Math.log2(q / hz)) < .05 ? q : hz;
}
function melody(j, a, b) { return Float32Array.from({ length: b - a }, (_, i) => best(j, a + i)); }
function loudness(j, a, b) {   // decibels over 30 ms around each step
  return Float32Array.from({ length: b - a }, (_, i) => { const at = (a + i) * 160 + 80, u = Math.max(0, at - 240), v = Math.min(j.f.n, at + 240); let s = 0; for (let k = u; k < v; k++) s += j.f.x[k] ** 2; return 10 * Math.log10(s / Math.max(1, v - u) + 1e-10); });
}
function send(j) {
  const n = j.sketched, from = Math.max(0, Math.min(j.sent || 0, j.careful ? j.lined - WINDOW * 4 : n) - 4), hz = melody(j, from, n); j.sent = j.careful ? Math.min(j.lined, n) : n;
  postMessage({ type: 'line', id: j.id, from, hz, loud: loudness(j, from, n), sure: j.careful ? Math.min(j.lined, n) : n, total: Math.ceil(j.f.n / 160), level: j.level, waiting: j.waiting });
}
function askSa(j, force) {
  if (j.take) return;   // a sung take is compared by the singer's own Sa
  const now = j.f.n / FAST; if (!force && (now < 4 || now - j.ask < Math.max(2, now / 20))) return; j.ask = now;
  const n = j.careful ? Math.min(j.lined, j.sketched) : j.sketched, cents = Float64Array.from({ length: n }, (_, i) => { const h = best(j, i); return h > 0 ? 1200 * Math.log2(h / 55) : NaN; });
  let held = 0; for (const c of cents) if (c === c) held++; if (held < 100 && !j.drone.frames) return;
  postMessage({ type: 'sa', id: j.id, list: candidates(j.drone, cents, 5), seconds: now, final: !!force });
}
async function pump() {
  if (busy) return; busy = true;
  try {
    while (chunks.length || (job && job.ended && !job.flushed)) {
      const j = job, some = chunks.splice(0, 40); if (!j) continue; let loud = 0, n = 0;
      for (const x of some) { j.f.add(j.fast.push(x)); if (j.slow) j.s.add(j.slow.push(x)); for (const v of x) loud += v * v; n += x.length; }
      if (n) j.level = Math.sqrt(loud / n); const last = j.ended && !chunks.length;
      await sketch(j, last); if (j !== job) continue;
      for (let i = 0; !j.take && j.droneAt + FRAME <= j.f.n; j.droneAt += DRONE_HOP) { j.drone.frame(j.f.x.subarray(j.droneAt, j.droneAt + FRAME)); if (++i % 40 === 0) await new Promise(r => setTimeout(r)); }
      if (j !== job) continue; if (last) j.flushed = true; if (j.careful) careful(j);
      send(j); askSa(j); finish(j);
      await new Promise(r => setTimeout(r));   // let messages in
    }
  } catch (e) { postMessage({ type: 'error', message: String(e?.message || e) }); }
  busy = false;
}
function finish(j) { if (j.flushed && (!j.careful || j.cut && !j.waiting) && !j.done) { j.done = true; send(j); askSa(j, true); postMessage({ type: 'done', id: j.id }); } }

async function hum(m) {   // the pitch of a hummed note: the middle of its loud, steady part
  const x = Float32Array.from(new Resampler(m.rate, FAST).push(m.x)); let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v)); if (peak < .003 || x.length < 8000) return postMessage({ type: 'hummed', hz: 0 });
  for (let i = 0; i < x.length; i++) x[i] *= .4 / peak;
  const r = await quick.run({ audio: new ort.Tensor('float32', x, [1, x.length]), fmin: new ort.Tensor('float32', [60], []), fmax: new ort.Tensor('float32', [1100], []) });
  const got = Array.from(r.pitch.data).filter((_, i) => r.confidence.data[i] >= .7).sort((a, b) => a - b), mid = got[got.length >> 1], near = got.filter(v => Math.abs(Math.log2(v / mid)) < .5 / 12);
  postMessage({ type: 'hummed', hz: near.length >= 40 && near.length > got.length / 2 ? near.reduce((a, b) => a + b) / near.length : 0 });
}

onmessage = ({ data: m }) => {
  if (m.type === 'load') load().catch(e => postMessage({ type: 'error', message: String(e?.message || e) }));
  if (m.type === 'start') { chunks = []; job?.room?.(); start(m); }
  if (m.type === 'audio') { chunks.push(m.x); pump(); }
  if (m.type === 'end' && job) { job.ended = true; pump(); }
  if (m.type === 'cancel') { chunks = []; job?.room?.(); job = null; }
  if (m.type === 'hum') hum(m).catch(e => postMessage({ type: 'error', message: String(e?.message || e) }));
};
