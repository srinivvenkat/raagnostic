import { clean, read, swara, SWARAS, STEP } from './lib/notes.js';
import { demo } from './lib/demo.js';
import { Raagas, describe, counted, relatives, kindred, moments, roles } from './lib/raaga.js';
import { notation } from './written.js';
import { rests } from './lib/rests.js';
import { touched, find } from './lib/phrases.js';
import { tone, drone, wav } from './lib/sound.js';
import { practising } from './practice.js';
import { learningSongs } from './songs.js';
import { lookingUp } from './lookup.js';
import { apart } from './lib/lookup.js';
import { families, narrow, chakraOf, chakraSwaras, parentSwaras, CHAKRAS, PARENTS } from './lib/family.js';

const $ = id => document.getElementById(id), KEEP = 600, BASE = 55, TABS = 'CaptureController' in window && !!navigator.mediaDevices?.getDisplayMedia;
const cents = hz => 1200 * Math.log2(hz / BASE), hertz = c => BASE * 2 ** (c / 1200);
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const pitchName = hz => { const m = Math.round(69 + 12 * Math.log2(hz / 440)); return NOTES[m % 12] + (Math.floor(m / 12) - 1); };

let ready = false, running = null, busy = false, fresh = false, rec = null, job = 0, waiting = null;
let raw = new Float32Array(0), line = new Float32Array(0), loud = new Float32Array(0), n = 0, sure = 0, parts = [], total = 0;   // the melody in cents above 55 Hz every 10 ms; sure: how far it is final
let sa = null, chosen = false, guesses = [], head = 0, range = null;

// ---- the analysis ----
const worker = new Worker('worker.js', { type: 'module' }), got = {}, ALL = 18.6e6, FILM = 16.4e6;
worker.onerror = () => fail('The analysis could not start in this browser. A recent Chrome, Edge, Firefox or Safari is needed.');
worker.onmessage = ({ data: m }) => {
  if (m.type === 'progress') { got[m.file] = m.bytes; if (m.file === 'models/rmvpe-small.onnx') { fetching = m.bytes < FILM ? Math.min(99, Math.round(100 * m.bytes / FILM)) : 0; heardKind(); } else if (!ready) say(`Loading ${Math.min(99, Math.round(100 * Object.values(got).reduce((a, b) => a + b) / ALL))}%`); }
  if (m.type === 'loaded') { ready = true; say('Ready'); bar(); }
  if (m.type === 'started' && m.take || practice.takes(m.id)) return practice.heard(m);
  if (m.type === 'started') { job = m.id; waiting?.(); waiting = null; }
  if (m.type === 'error') { heardHum?.(0); heardHum = null; practice.broken(); console.error(m.message); fail('Something went wrong in the analysis: ' + m.message); busy = false; bar(); }
  if (m.type === 'hummed') { heardHum?.(m.hz); heardHum = null; }
  if (m.id !== job || !rec) return;
  if (m.type === 'line') took(m);
  if (m.type === 'sa') { heardSa = m.list; judge(m.final); showSa(); facts(); }
  if (m.type === 'done') { busy = false; say('Ready'); facts(); showAnswer(); bar(); }
};
worker.postMessage({ type: 'load' });

function took(m) {
  const end = m.from + m.hz.length; if (end > raw.length) { const a = new Float32Array(Math.max(6000, 2 * end)).fill(NaN), b = a.slice(), l = new Float32Array(a.length); a.set(raw.subarray(0, n)); b.set(line.subarray(0, n)); l.set(loud.subarray(0, n)); raw = a; line = b; loud = l; }
  loud.set(m.loud, m.from); changes++;
  for (let i = 0; i < m.hz.length; i++) raw[m.from + i] = m.hz[i] > 0 ? cents(m.hz[i]) : NaN; n = Math.max(n, end); sure = m.sure; total = m.total; if (m.kind !== what) { what = m.kind; heardKind(); }
  let from = m.from, quiet = 0; while (from > 0 && quiet < 12) { from--; quiet = raw[from] === raw[from] ? 0 : quiet + 1; }   // read again from the last pause before the change
  if (n - from > 6000 && m.from - from > 3000) from = m.from - 3000;
  const part = clean(raw.subarray(from, n)); line.set(part, from); parts = parts.filter(p => p.b <= from); for (const p of read(part)) { p.a += from; p.b += from; parts.push(p); }
  if (running) { if (m.level < .0008) say(`Listening ${clock(n * STEP)}, but it is very quiet`); else say(`Listening ${clock(n * STEP)}`); }
  else if (busy) say(`Following the melody: ${Math.min(99, Math.round(100 * sure / total))}%`);
  if (performance.now() - lastFacts > 900) facts(); dirty = true;
}
let lastFacts = 0, changes = 0, rested = null;
function singing() {   // the melody without the tanpura in the singer's pauses
  const key = [job, n, sa, changes].join(); if (rested?.key !== key) rested = { key, line: sa && loud.length ? rests(line.subarray(0, n), loud, cents(sa)) : line.subarray(0, n) }; return rested.line;
}
function clear() { raw = new Float32Array(0); line = new Float32Array(0); loud = new Float32Array(0); n = sure = total = 0; parts = []; range = null; head = 0; whole = answer = null; pick = {}; heardSa = []; if (!chosen) { sa = null; guesses = []; } showAnswer(); facts(); showSa(); dirty = true; }
const asked = () => document.querySelector('[name=what]:checked').value, KINDS = { careful: 'Heard as Carnatic music with accompaniment. If this is a film song, choose Film or light music, because older ones are often mistaken for Carnatic music.', quick: 'Heard as one voice or instrument.', film: 'Heard as film or light music.' }; let what = null, fetching = 0;   // what: the kind of music the analysis went by
function heardKind() { $('heard').textContent = fetching ? `Getting the film music model, ${fetching}%. This is needed once.` : asked() === 'auto' && what ? KINDS[what] : ''; }
async function startJob(rate) { busy = true; clear(); what = null; heardKind(); await new Promise(r => { waiting = r; worker.postMessage({ type: 'start', rate, kind: asked() }); }); }

// ---- sound in: the microphone and tab code follows Chorde ----
const TAP = `registerProcessor('tap',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0}process(i){const c=i[0];if(c.length){for(let k=0;k<c[0].length;k++){let v=0;for(const h of c)v+=h[k];this.b[this.n++]=v/c.length;if(this.n===2048){this.port.postMessage(this.b);this.b=new Float32Array(2048);this.n=0}}}return true}})`;
async function tap(ctx, src, hear) {
  let node;
  try {
    try { const u = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' })); await ctx.audioWorklet.addModule(u); } catch { await ctx.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent(TAP)); }
    node = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 1 }); node.port.onmessage = e => hear(e.data);
  } catch { node = ctx.createScriptProcessor(2048, 1, 1); node.onaudioprocess = e => hear(new Float32Array(e.inputBuffer.getChannelData(0))); }
  const mute = ctx.createGain(); mute.gain.value = 0; src.connect(node); node.connect(mute); mute.connect(ctx.destination); return node;
}
function keep(x) { const p = new Int16Array(x.length); for (let i = 0; i < x.length; i++) p[i] = Math.max(-1, Math.min(1, x[i])) * 32767; rec.parts.push(p); rec.n += x.length; }
function hear(x) {
  if (!running) return; if (rec.n > KEEP * rec.rate) return stop('Stopped at 10 minutes, the longest recording this page keeps.');
  keep(x); worker.postMessage({ type: 'audio', x }, [x.buffer]);
}
const WIRELESS = /bluetooth|buds|airpods|hands-?free|headset(?! earpiece)|headphone/i, OWN = /speakerphone|built-?in|internal|phone|microphone|array/i;   // a Bluetooth microphone drops the music to call quality
const RAW = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }; let micId = '';
const mics = async () => { try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.label); } catch { return []; } };
function ownMic(list) {
  const real = list.filter(d => d.deviceId !== 'default' && d.deviceId !== 'communications'); if (!real.some(d => WIRELESS.test(d.label))) return null;
  return real.find(d => /speakerphone|built-?in|internal/i.test(d.label)) || real.find(d => !WIRELESS.test(d.label) && OWN.test(d.label)) || real.find(d => !WIRELESS.test(d.label)) || null;
}
async function openMic() {
  const get = id => navigator.mediaDevices.getUserMedia({ audio: id ? { ...RAW, deviceId: { exact: id } } : RAW }), choose = async () => { const list = await mics(); return list.some(d => d.deviceId === micId) ? micId : ownMic(list)?.deviceId || ''; };
  const first = await choose(); let stream = await get(first).catch(e => { if (first && e.name !== 'NotAllowedError') return get(''); throw e; });
  const better = first ? '' : await choose();   // names are only known once the microphone has been allowed
  if (better && stream.getAudioTracks()[0].getSettings().deviceId !== better) { stream.getTracks().forEach(t => t.stop()); stream = await get(better).catch(() => get('')); }
  const list = await mics(); $('mic').replaceChildren(new Option('Automatic: avoids Bluetooth', ''), ...list.filter(d => d.deviceId !== 'default').map(d => new Option(d.label, d.deviceId))); $('mic').value = micId; return stream;
}
$('mic').onchange = e => { micId = e.target.value; };
async function openTab() {   // the browser shares a tab's sound only together with its picture, which is dropped at once
  const controller = new CaptureController(); controller.setFocusBehavior('focus-capturing-application');
  const stream = await navigator.mediaDevices.getDisplayMedia({ controller, video: { displaySurface: 'browser', width: 16, height: 16, frameRate: 1 }, audio: RAW, selfBrowserSurface: 'exclude', surfaceSwitching: 'exclude', monitorTypeSurfaces: 'exclude', systemAudio: 'exclude' });
  if (!stream.getAudioTracks().length) { stream.getTracks().forEach(t => t.stop()); throw Object.assign(new Error(), { name: 'NoSound' }); }
  for (const t of stream.getVideoTracks()) { t.stop(); stream.removeTrack(t); } return stream;
}
function quietContext() { try { return new AudioContext({ sinkId: { type: 'none' }, latencyHint: 'playback' }); } catch { return new AudioContext({ latencyHint: 'playback' }); } }
async function listen(open, kind, why) {
  pause(); $('msg').hidden = true; let ctx, stream;
  try {
    stream = await open(); ctx = quietContext(); await ctx.resume(); chosen = false; rec = { rate: ctx.sampleRate, parts: [], n: 0 }; $('taught').textContent = ''; mixed(); await startJob(ctx.sampleRate);
    running = { ctx, stream, kind }; await tap(ctx, ctx.createMediaStreamSource(stream), hear); say('Listening');
    stream.getAudioTracks()[0].onended = () => stop(kind === 'tab' ? '' : 'Another app took the microphone, or it was disconnected. Everything up to that point is kept.'); fresh = false; stayAwake(); bar();
  } catch (e) { stream?.getTracks().forEach(t => t.stop()); ctx?.close(); running = null; if (ctx) { busy = false; rec = null; bar(); } const t = why(e); if (t) fail(t); }
}
async function stayAwake() { try { const l = await navigator.wakeLock?.request('screen'); if (running) running.lock = l; else l?.release(); } catch { } }
document.addEventListener('visibilitychange', () => { if (running && !document.hidden) stayAwake(); });
async function stop(note) {
  const r = running; if (!r) return; running = null; r.stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); r.lock?.release?.(); worker.postMessage({ type: 'end' });
  head = 0; say('Following the melody'); if (note) fail(note); bar(); dirty = true; await r.ctx.close().catch(() => { });
}
$('over').onclick = async () => {   // a new clip on the same microphone or tab
  const r = running; if (!r) return; running = null; $('msg').hidden = true; chosen = false; rec = { rate: r.ctx.sampleRate, parts: [], n: 0 }; mixed(); $('over').disabled = true; await startJob(r.ctx.sampleRate); $('over').disabled = false;
  if (!r.stream.getAudioTracks().some(t => t.readyState === 'live')) { r.ctx.close(); rec = null; busy = false; return bar(); } running = r; say('Listening'); bar();
};
$('listen').onclick = () => running ? stop() : listen(openMic, 'microphone', e => e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this site in your browser settings, then try again. Open file works without it.' : e.name === 'NotFoundError' ? 'No microphone was found on this device.' : 'Could not start listening: ' + e.message);
$('tab').onclick = () => listen(openTab, 'tab', e => e.name === 'NotAllowedError' ? '' : e.name === 'NoSound' ? 'No sound was shared. Choose a browser tab, and leave the switch for its sound on.' : 'Could not listen to the tab: ' + e.message);

async function analyse() {   // the whole recording, faster than it plays where the device allows
  const r = rec; delete r.phrases; await startJob(r.rate); fresh = false; bar();
  for (const p of r.parts) { const x = new Float32Array(p.length); for (let i = 0; i < p.length; i++) x[i] = p[i] / 32767; worker.postMessage({ type: 'audio', x }, [x.buffer]); }
  worker.postMessage({ type: 'end' });
}
function take(x, rate) { chosen = false; $('taught').textContent = ''; rec = { rate, parts: [], n: 0 }; const end = Math.min(x.length, KEEP * rate); for (let i = 0; i < end; i += rate) keep(x.subarray(i, Math.min(end, i + rate))); mixed(); return analyse(); }
$('open').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; pause(); $('msg').hidden = true; say('Opening the file');
  try {
    const b = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await f.arrayBuffer()), x = b.getChannelData(0).slice(); for (let c = 1; c < b.numberOfChannels; c++) { const y = b.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] += y[i]; } if (b.numberOfChannels > 1) for (let i = 0; i < x.length; i++) x[i] /= b.numberOfChannels;
    if (b.duration > KEEP) fail('Only the first 10 minutes of this file are used.'); songs.opened(f.name); await take(x, 44100);
  } catch (err) { console.error(err); say('Ready'); fail('This file could not be read as audio. Try an MP3, WAV or M4A file.'); }
};
$('demo').onclick = async () => { $('msg').hidden = true; pause(); say('Making the demo'); await new Promise(r => setTimeout(r, 30)); await take(demo(22050), 22050); };
for (const i of document.querySelectorAll('[name=what]')) i.onchange = () => { if (rec && !running) { pause(); analyse(); } };
$('again').onclick = () => { pause(); fresh = true; bar(); }; $('back').onclick = () => { fresh = false; bar(); };

function say(t) { if ($('state').textContent !== t) $('state').textContent = t; }
function fail(t) { $('msg').textContent = t; $('msg').hidden = false; $('msg').scrollIntoView({ block: 'nearest' }); }
function bar() {
  const has = !!rec && !running, choose = !running && (!has || fresh), show = (id, on) => { $(id).hidden = !on; };
  show('play', has && !fresh); show('again', has && !fresh); show('practise', has && !fresh); $('practise').disabled = busy || !sa; $('kept').hidden = !choose || !practice.any(); show('back', has && fresh); show('tab', choose && TABS); show('listen', !!running || choose); show('openl', choose); show('over', !!running); show('demo', choose); show('track', has); show('after', has || n > 0);
  $('listen').textContent = running ? 'Stop' : ready ? 'Microphone' : 'Loading'; for (const id of ['listen', 'tab', 'open', 'demo']) $(id).disabled = !ready;
  for (const i of document.querySelectorAll('[name=what]')) i.disabled = !!running; $('mixer').hidden = !has; $('mline').disabled = busy; $('hum').disabled = !ready || !!running; if (has) { $('seek').max = length(); position(); } showSa();
}
const length = () => rec ? rec.n / rec.rate : 0;

// ---- playback: one sound made from whatever is switched on, so nothing drifts apart and half speed works on all of it ----
const audio = new Audio(), on = { rec: true, line: false, sa: false }; audio.preservesPitch = true; let made = '', until = Infinity, making = 0;
function mixed() { pause(); if (audio.src) URL.revokeObjectURL(audio.src); audio.removeAttribute('src'); made = ''; }
function mix() {
  const rate = rec.rate, y = new Float32Array(rec.n); if (on.rec) { let at = 0; for (const p of rec.parts) { for (let i = 0; i < p.length; i++) y[at + i] = p[i] / 32767; at += p.length; } let top = 0; for (const v of y) top = Math.max(top, Math.abs(v)); const g = (on.line || on.sa ? .55 : .9) / Math.max(.02, top); for (let i = 0; i < y.length; i++) y[i] *= g; }
  if (on.line) tone(y, line.subarray(0, n), rate, BASE); if (on.sa && sa) drone(y, sa, rate); let peak = 0; for (const v of y) peak = Math.max(peak, Math.abs(v)); if (peak > .95) for (let i = 0; i < y.length; i++) y[i] *= .95 / peak; return wav(y, rate);   // the sum must not go over full scale, or it crackles
}
async function play(from = head, to = Infinity) {
  const want = [on.rec, on.line && n + ':' + sure, on.sa && sa].join(), turn = ++making; until = to;
  if (made !== want) { if (audio.src) URL.revokeObjectURL(audio.src); audio.src = URL.createObjectURL(mix()); made = want; await new Promise(r => { audio.onloadedmetadata = r; }); if (turn !== making) return; }
  audio.playbackRate = $('half').ariaPressed === 'true' ? .5 : 1; audio.currentTime = from >= length() - .05 ? 0 : from; head = audio.currentTime; await audio.play().catch(e => { if (e.name !== 'AbortError') fail('Playback could not start: ' + e.message); });
}
function pause() { making++; audio.pause(); }
audio.onplay = audio.onpause = () => { $('play').textContent = audio.paused ? 'Play' : 'Pause'; dirty = true; }; audio.onended = () => { head = 0; position(); dirty = true; };
$('play').onclick = () => audio.paused ? play() : pause();
function position() { if (document.activeElement !== $('seek') || !audio.paused) $('seek').value = head; $('time').textContent = `${clock(head)} / ${clock(length())}`; $('seek').setAttribute('aria-valuetext', clock(head)); }
function seek(t) { head = Math.max(0, Math.min(length(), t)); if (!audio.paused) { until = Infinity; audio.currentTime = head; } position(); dirty = true; }
$('seek').oninput = e => seek(+e.target.value);
for (const [id, k] of [['mrec', 'rec'], ['mline', 'line'], ['msa', 'sa']]) $(id).onclick = () => { on[k] = !on[k]; if (!on.rec && !on.line && !on.sa) on[k] = true; $(id).ariaPressed = on[k]; if (!audio.paused) { head = audio.currentTime; play(head, until); } };
$('half').onclick = () => { const h = $('half').ariaPressed !== 'true'; $('half').ariaPressed = h; audio.playbackRate = h ? .5 : 1; };

// ---- Sa ----
for (let m = 40; m <= 64; m++) $('pitch').append(new Option(`${NOTES[m % 12]}${Math.floor(m / 12) - 1}`, m)); $('pitch').prepend(new Option('Choose a pitch', '')); $('pitch').value = '';
function setSa(hz) { sa = hz; chosen = true; judge(true); showSa(); facts(); dirty = true; }
function showSa() {
  $('sahz').textContent = sa ? `${pitchName(sa)}, ${sa.toFixed(1)} Hz` : 'Not found yet';
  const close = guesses[1] && guesses[1].share > .4 * guesses[0].share;
  $('sahow').textContent = chosen ? 'Set by you.' : !sa ? 'Sa is suggested after a few seconds of music, or set it yourself.' : close ? 'A close call. Compare the suggestions by ear.' : 'Suggested from the drone and the held notes. Check it by ear.';
  $('guesses').replaceChildren(...guesses.slice(0, 3).map(g => { const b = document.createElement('button'), mine = sa && Math.abs(1200 * Math.log2(g.hz / sa)) < 15; b.textContent = `${pitchName(g.hz)}, ${g.hz.toFixed(0)} Hz`; b.ariaPressed = !!mine; b.onclick = () => { setSa(g.hz); sound(); }; return b; }));
  for (const id of ['hearsa', 'down', 'up']) $(id).disabled = !sa; const m = sa ? Math.round(69 + 12 * Math.log2(sa / 440)) : ''; $('pitch').value = m >= 40 && m <= 64 ? m : ''; dirty = true;
}
let speaker = null;
function sound() {
  if (!sa || running?.kind === 'microphone') return; speaker ??= new AudioContext(); speaker.resume(); const t = speaker.currentTime, g = speaker.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.22, t + .04); g.gain.setValueAtTime(.22, t + 1.1); g.gain.linearRampToValueAtTime(0, t + 1.6); g.connect(speaker.destination);
  for (const [r, v] of [[1, 1], [2, .5], [3, .3], [4, .15]]) { const o = speaker.createOscillator(), a = speaker.createGain(); o.frequency.value = sa * r; a.gain.value = v; o.connect(a); a.connect(g); o.start(t); o.stop(t + 1.7); }
}
$('hearsa').onclick = sound; $('down').onclick = () => { setSa(sa * 2 ** (-10 / 1200)); sound(); }; $('up').onclick = () => { setSa(sa * 2 ** (10 / 1200)); sound(); };
$('pitch').onchange = e => { if (e.target.value) { setSa(440 * 2 ** ((e.target.value - 69) / 12)); sound(); } };
async function humming(button) {   // three seconds of a held Sa; gives its pitch, or nothing
  const name = button.textContent; pause(); button.disabled = true; let stream, ctx, hz = 0; const x = [];
  try {
    stream = await openMic(); ctx = quietContext(); await ctx.resume(); await tap(ctx, ctx.createMediaStreamSource(stream), v => x.push(v));
    for (let k = 3; k; k--) { button.textContent = `Hold Sa: ${k}`; await new Promise(r => setTimeout(r, 1000)); }
    const all = new Float32Array(x.length * 2048); x.forEach((v, i) => all.set(v, i * 2048)); hz = await new Promise(r => { heardHum = r; worker.postMessage({ type: 'hum', x: all, rate: ctx.sampleRate }, [all.buffer]); });
    if (hz) $('msg').hidden = true; else fail('No steady note was heard. Hold Sa on one pitch for three seconds, close to the microphone.');
  } catch (e) { fail(e.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this site to hum Sa, or choose the pitch from the list.' : 'Could not hear the hum: ' + e.message); }
  stream?.getTracks().forEach(t => t.stop()); ctx?.close(); button.textContent = name; button.disabled = false; return hz;
}
let heardHum = null;
$('hum').onclick = async () => { const hz = await humming($('hum')); if (hz) hummed(hz); };
function hummed(hz) {
  const held = Array.from(line.subarray(0, n)).filter(c => c === c).sort((a, b) => a - b);   // the hum may be an octave away from the singer's Sa
  if (held.length > 200) { const want = held[held.length >> 1] - 500; hz *= 2 ** Math.round((want - cents(hz)) / 1200); } setSa(hz);
}

// ---- what was heard ----
const NS = 'http://www.w3.org/2000/svg', el = (t, a, s) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (s !== undefined) e.textContent = s; return e; };
const wheel = SWARAS.map((s, i) => { const a = i * Math.PI / 6 - Math.PI / 2, g = el('g', {}); g.append(el('path', { fill: 'var(--steady)' }), el('text', { x: 137 * Math.cos(a), y: 137 * Math.sin(a), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 17 }, s)); return g; });
const middle = el('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 40, 'font-weight': 700 }), under = el('text', { 'text-anchor': 'middle', y: 30, 'font-size': 13, style: 'fill:var(--soft)' });
$('wheel').append(el('circle', { r: 122, fill: 'none', stroke: 'var(--line)' }), ...wheel, el('circle', { r: 46, fill: 'var(--bg)', stroke: 'var(--line)' }), middle, under);
const wedge = (i, r) => { const a = i * Math.PI / 6 - Math.PI / 2, w = Math.PI / 12 - .02, p = (q, t) => `${(q * Math.cos(t)).toFixed(1)} ${(q * Math.sin(t)).toFixed(1)}`; return `M${p(46, a - w)}L${p(r, a - w)}A${r} ${r} 0 0 1 ${p(r, a + w)}L${p(46, a + w)}A46 46 0 0 0 ${p(46, a - w)}Z`; };
let every = false;
function facts() {
  lastFacts = performance.now(); const time = new Float64Array(12), off = sa ? cents(sa) : 0, done = Math.min(sure, n);
  if (sa) for (const p of parts) if (p.kind === 'steady' && p.b <= done + 1) { const s = swara(p.centre - off); time[SWARAS.indexOf(s.name)] += (p.b - p.a) * STEP; }
  const top = Math.max(1, ...time); time.forEach((t, i) => { wheel[i].firstChild.setAttribute('d', t ? wedge(i, Math.sqrt(46 ** 2 + (120 ** 2 - 46 ** 2) * t / top)) : ''); wheel[i].dataset.t = t; });
  $('wheel').setAttribute('aria-label', 'Seconds held on each swara: ' + (SWARAS.map((s, i) => time[i] >= .1 ? `${s} ${time[i].toFixed(1)}` : '').filter(Boolean).join(', ') || 'none yet'));
  const groups = new Map();
  if (sa) for (const p of parts) {
    if (p.b > done + 1) continue; let key, title; const name = c => swara(c - off).name;
    if (p.kind === 'oscillation') { key = title = 'Oscillation around ' + name(p.centre); } else if (p.kind === 'slide' && p.extent >= 150 && name(p.from) !== name(p.to)) { key = title = `Slide ${p.to > p.from ? 'up' : 'down'} from ${name(p.from)} to ${name(p.to)}`; } else continue;
    const g = groups.get(key) || groups.set(key, { title, kind: p.kind, list: [], time: 0 }).get(key); g.list.push(p); g.time += p.b - p.a;
  }
  const mid = a => a.sort((x, y) => x - y)[a.length >> 1], list = [...groups.values()].sort((a, b) => b.time - a.time), shown = every ? list : list.slice(0, 6);
  $('moves').replaceChildren(...shown.map(g => {
    const li = document.createElement('li'), b = document.createElement('b'), i = document.createElement('i'), s = document.createElement('span'), acts = document.createElement('div'); i.style.background = `var(--${g.kind})`; b.append(i, g.title);
    const times = g.list.length === 1 ? 'Once' : `${g.list.length} times`; s.textContent = g.kind === 'slide' ? times : `${times}, usually ${mid(g.list.map(p => p.extent)).toFixed(0)} cents wide, from near ${swara(mid(g.list.map(p => p.low)) - off).name} to near ${swara(mid(g.list.map(p => p.high)) - off).name}, about ${mid(g.list.map(p => p.rate)).toFixed(1)} a second`;
    acts.className = 'acts'; if (!running) for (const p of [...g.list].sort((a, b) => b.b - b.a - a.b + a.a).slice(0, 6).sort((a, b) => a.a - b.a)) { const x = document.createElement('button'), t = p.a * STEP; x.textContent = `${clock(t)}.${Math.floor(t * 10 % 10)}`; x.setAttribute('aria-label', `Play ${g.title} at ${clock(t)}`); x.onclick = () => play(Math.max(0, t - .4), p.b * STEP + .4); acts.append(x); }
    const text = document.createElement('div'); text.append(b, document.createElement('br'), s); li.append(text, acts); return li;
  }));
  $('none').hidden = shown.length > 0; $('more').hidden = list.length <= 6; $('more').textContent = every ? 'Show fewer' : `Show all ${list.length}`; if (n) $('after').hidden = false; dirty = true; score.update();
}
// ---- the notation ----
const score = notation({ play, pause, now: () => audio.currentTime, get: () => ({ line: singing(), parts, job, busy, n: Math.min(n, sure), sa: sa && cents(sa), raagas: raagas?.raagas, answer: answer?.[0]?.raaga, sure: answer?.[0]?.share >= SURE, running: !!running, playing: !audio.paused }) });
// ---- practice ----
const practice = practising({
  worker, openMic, tap, quietContext, humming, fail, pitchName, cents, hertz, base: BASE, score,
  get: () => ({ rec, line: line.subarray(0, n), singing, loud: loud.subarray(0, n), parts, sa, job, what: what || 'careful' }), colours: () => colours, quiet: pause, changed: bar,
  open(r) {   // a saved reference, as it was when it was saved
    pause(); $('msg').hidden = true; $('taught').textContent = ''; what = r.what || (r.careful ? 'careful' : 'quick'); document.querySelector(`[name=what][value=${what}]`).checked = true; heardKind(); chosen = true; sa = r.sa; rec = r.rec; mixed(); clear(); job = -r.id; busy = fresh = false;
    raw = r.line; line = r.line.slice(); loud = r.loud || new Float32Array(0); n = sure = total = line.length; parts = read(line); judge(true); showSa(); facts(); if ([...$('inraaga').options].some(o => o.value === r.raaga)) { $('inraaga').value = r.raaga; $('inraaga').onchange(); } say('Ready'); bar();
  }
});
$('practise').onclick = () => practice.enter();
// ---- the raaga lookup ----
const lookup = lookingUp({ $, pause, free: () => ready && !running && !busy, sing: async (x, rate, hz) => { songs.opened(''); document.querySelector('[name=what][value=quick]').checked = true; await take(x, rate); setSa(hz); } });
$('more').onclick = () => { every = !every; facts(); };

// ---- the raaga ----
let raagas = null, begun = new Set(), whole = null, answer = null, pick = {},   // begun: recordings it learned from beforehand; whole: all raagas; answer: those of the family picked
   heardSa = [], lessons = [];
const ENOUGH = 15, SURE = .7, LESSONS = 'raagnostic-lessons';   // seconds of melody before an answer; share for a plain answer
Promise.all([fetch('models/raaga.bin').then(r => r.arrayBuffer()), fetch('lib/raagas.json').then(r => r.json()), fetch('data/shivkumar-lessons.json').then(r => r.json()).catch(e => { console.error(e); return { raagas: [] }; })]).then(([b, list, first]) => {
  raagas = new Raagas(b, list); raagas.prepare(first.raagas.map(e => ({ ...unpack(e), songs: e.songs }))); begun = new Set(first.raagas.flatMap(e => e.songs)); $('names').replaceChildren(...list.map(r => new Option(r.name))); try { lessons = JSON.parse(localStorage.getItem(LESSONS) || '[]').map(unpack); } catch { lessons = []; } learn(); judge(true); songs.ready(); lookup.ready(list);
}).catch(e => { console.error(e); fail('The raaga model could not be loaded, so raagas will not be named. The rest works.'); });
const sung = () => { let k = 0; for (let i = 0, to = done(); i < to; i++) if (line[i] === line[i]) k++; return k * STEP; }, done = () => Math.min(sure, n);
function judge(force) {   // the raaga and Sa are weighed together, unless Sa was set by hand
  const list = chosen && sa ? [{ hz: sa, share: 1 }] : heardSa; if (!raagas || !list.length) { if (!chosen) { guesses = heardSa; sa = guesses[0]?.hz || null; } return showAnswer(); }
  if (sung() < ENOUGH) { whole = answer = null; if (!chosen) { guesses = heardSa; sa = guesses[0].hz; } return showAnswer(); }
  const heard = line.subarray(0, done()), r = raagas.judge(heard, list, loud.length && what === 'quick' ? at => rests(heard, loud, at) : undefined); whole = r.raagas; answer = narrow(whole, pick); if (!chosen) { guesses = r.guesses; const now = guesses.find(g => sa && Math.abs(cents(g.hz) - cents(sa)) < 40); sa = !force && now && now.share > .6 * guesses[0].share ? now.hz : guesses[0].hz; } showAnswer();
}
function showAnswer() {
  songs.show();   $('answer').hidden = !rec && !answer; showFamily(); showKin(); showPhrases(); if (!answer) { $('verdict').textContent = 'Raaga'; $('raaga').className = 'unsure'; $('raaga').textContent = !rec ? '' : busy || running ? 'Listening for the raaga' : 'Too little melody to name a raaga'; $('scale').replaceChildren(); $('links').replaceChildren(); $('rivals').replaceChildren(); $('byscale').textContent = rec ? `An answer needs about ${ENOUGH} seconds of singing or playing, and gets better up to two minutes.` : ''; $('fix').hidden = true; return; }
  const [a, b] = answer, family = pick.mela ? PARENTS[pick.mela - 1] : pick.chakra ? `${CHAKRAS[pick.chakra - 1]} chakra` : '', plain = !family && a.share >= SURE, close = !family && !plain && a.share + b.share >= SURE, early = busy || running; $('fix').hidden = early || !$('teach').hidden;
  $('verdict').textContent = (family ? `Within ${family}, the closest is` : plain ? 'This sounds like' : close ? 'A close call between two' : 'Not sure. The closest is') + (early ? ', so far' : ''); $('raaga').className = plain ? '' : 'unsure'; $('raaga').textContent = close ? `${a.raaga.name} or ${b.raaga.name}` : a.raaga.name;
  const row = (t, up) => { const s = document.createElement('span'); s.textContent = `${up} ${t}`; return s; }; $('scale').replaceChildren(...(a.raaga.up ? [row(a.raaga.up, close ? `${a.raaga.name} up:` : 'Up:'), row(a.raaga.down, close ? `${a.raaga.name} down:` : 'Down:')] : []), ...(close && b.raaga.up ? [row(b.raaga.up, `${b.raaga.name} up:`), row(b.raaga.down, `${b.raaga.name} down:`)] : []));
  $('links').replaceChildren(...(close ? [a, b] : [a]).filter(q => q.raaga.up).map(q => { const l = document.createElement('a'); l.href = lookup.link(q.raaga.name); l.textContent = `Learn about ${q.raaga.name}`; return l; }), ...(close ? [a, b] : [a]).filter(q => q.raaga.surabhi).map(q => { const l = document.createElement('a'); l.href = `https://www.ragasurabhi.com/carnatic-music/raga/raga--${q.raaga.surabhi}.html`; l.target = '_blank'; l.rel = 'noopener'; l.textContent = `Compare with ${q.raaga.name} on Raga Surabhi`; return l; }));
  $('rivals').replaceChildren(...answer.slice(0, 4).map(q => { const li = document.createElement('li'), t = document.createElement('span'), w = document.createElement('div'), i = document.createElement('i'), p = document.createElement('span'); t.textContent = q.raaga.name + (q.raaga.known || q.raaga.taught || q.raaga.learned ? '' : ' (by scale)'); i.style.width = `${Math.max(2, 100 * q.share)}%`; w.append(i); p.textContent = `${Math.round(100 * q.share)}%`; li.append(t, w, p); return li; }));
  const also = answer.filter(q => !q.raaga.known && !q.raaga.taught && !q.raaga.learned && !answer.slice(0, 4).includes(q)).slice(0, 3); $('byscale').textContent = plain ? '' : `Raagas it knows only by scale that also fit: ${also.map(q => q.raaga.name).join(', ')}.`;
}
function showFamily() {   // the chakra, then the parent raaga; picking one keeps only its raagas
  $('family').hidden = !whole || busy || !!running; if ($('family').hidden) return; const { chakras, parents } = families(whole, pick);
  const row = (id, list, now, name, swaras, choose) => $(id).replaceChildren(...list.slice(0, 3).concat(list.slice(3).filter(f => f.id === now)).map(f => { const b = document.createElement('button'), s = document.createElement('small'); b.textContent = name(f.id); s.textContent = `${swaras(f.id).join(' ')}, ${Math.round(100 * f.share)}%`; b.append(s); b.ariaPressed = f.id === now; b.onclick = () => { choose(f.id === now ? 0 : f.id); answer = narrow(whole, pick); showAnswer(); facts(); $(id).children[[...$(id).children].findIndex(x => x.dataset.id === String(f.id))]?.focus(); }; b.dataset.id = f.id; return b; }));
  row('chakras', chakras, pick.chakra, c => `${CHAKRAS[c - 1]} (${c})`, chakraSwaras, c => { pick = { chakra: c }; }); row('parents', parents, pick.mela, m => `${PARENTS[m - 1]} (${m})`, parentSwaras, m => { pick = { chakra: m ? chakraOf(m) : pick.chakra, mela: m }; });
  $('familynote').textContent = pick.chakra || pick.mela ? 'Only raagas of the family picked are shown. Press it again to see all.' : 'The family is easier to tell than the raaga. Pick one you are sure of, and only its raagas are compared.';
}
function closer({ parent, child, names, seconds, all, few }, top) {   // a parent raaga has every swara of its child and more
  const more = names.join(' and '), it = names.length > 1 ? 'they were' : 'it was', long = `held for ${seconds.toFixed(1)} of ${all.toFixed(1)} seconds of held notes`, first = `${parent.name} has every swara of ${child.name}, and ${more} besides.`;
  return top === parent ? `${child.name} fits too. ${first} So far ${it} only ${long}. If you hear no more of ${names.length > 1 ? 'them' : 'it'}, ${child.name} is the closer fit.` : `${first} Here ${it} ${long}, ${few ? `so ${child.name} is the closer fit` : `so ${parent.name} is still possible`}.`;
}
function showKin() {   // neighbours of the first raaga, the swaras that decide, and where to hear them
  const ready = answer && !busy && !running && sa, list = ready ? relatives(answer) : [], heard = line.subarray(0, done()), pair = ready ? kindred(answer, heard, cents(sa)) : null; $('near').hidden = !list.length && !pair; $('missing').textContent = ''; $('closer').textContent = pair ? closer(pair, answer[0].raaga) : ''; if (!list.length) return $('kin').replaceChildren();
  const top = answer[0].raaga.name;
  const never = roles(answer[0].raaga, true).map((r, k) => r === 0 && !moments(heard, cents(sa), k).total ? SWARAS[k] : '').filter(Boolean); if (never.length) $('missing').textContent = `${top} uses ${never.join(' and ')}, which was not heard here. That speaks against it.`;
  $('kin').replaceChildren(...list.map(r => {
    const li = document.createElement('li'), p = document.createElement('p'), acts = document.createElement('div'); acts.className = 'acts';
    p.textContent = apart(r, top); li.append(p);
    for (const m of [...r.more, ...r.less]) { const at = moments(heard, cents(sa), m.swara); if (!at.total) { const s = document.createElement('span'); s.className = 'note'; s.textContent = `${m.name} was not heard.`; acts.append(s); } for (const t of at.best) { const b = document.createElement('button'); b.textContent = `${m.name} at ${clock(t)}`; b.onclick = () => play(Math.max(0, t - .8), t + 1.2); acts.append(b); } }
    if (acts.childNodes.length) li.append(acts); return li;
  }));
}
let marked = {}, printed = {}; fetch('data/pradarsini-phrases.json').then(r => r.json()).then(d => { printed = d.raagas; showPhrases(); }).catch(e => console.error(e));
fetch('data/saraga-phrases.json').then(r => r.json()).then(d => { marked = d.phrases; showPhrases(); }).catch(e => console.error(e));
function showPhrases() {   // typical phrases of the first raaga: where they were heard, and what musicians marked
  const top = answer && !busy && !running && sa ? answer[0].raaga.name : '', known = raagas?.phrases[top]?.phrases || [], more = marked[top] || [], book = printed[top]?.phrases || []; $('typical').hidden = !known.length && !more.length && !book.length; if ($('typical').hidden) return;
  $('typicalname').textContent = `Typical phrases of ${top}`; const t = known.length ? touched(line.subarray(0, done()), cents(sa)) : [], plain = p => p.replace(/[\^v]/g, ''), found = known.map(p => [plain(p), find(t, p)]), heard = found.filter(f => f[1].length), not = found.filter(f => !f[1].length).map(f => f[0]);
  $('phrases').replaceChildren(...heard.map(([p, at]) => { const b = document.createElement('button'); b.textContent = `${p} at ${clock(at[0])}` + (at.length > 1 ? `, ${at.length} times` : ''); let k = 0; b.onclick = () => { const a = at[k++ % at.length]; play(Math.max(0, a - .4), a + 2); }; return b; }));
  $('marked').textContent = [not.length && `Not found: ${not.join(', ')}. Gamakas can hide a phrase.`, more.length && `Marked by musicians in Saraga: ${more.map(p => p.replaceAll(' ', '\u00a0')).join(', ')}.`, book.length && `In Subbarama Dikshitar's Sangita Sampradaya Pradarsini, 1904: ${book.map(p => p.replaceAll(' ', '\u00a0')).join(', ')}.`].filter(Boolean).join(' ');
}
const pack = e => { const top = Math.max(...e.x), b = Uint8Array.from(e.x, v => Math.round(255 * v / top)); let s = ''; for (const v of b) s += String.fromCharCode(v); return { name: e.name, seconds: e.seconds, top, x: btoa(s), fours: e.fours }; };
const unpack = e => { const s = atob(e.x); if (s.length !== 3720 || typeof e.name !== 'string' || !(e.top > 0)) throw new Error('not a lesson'); return { name: e.name.slice(0, 60), seconds: +e.seconds || 0, x: Float64Array.from(s, c => c.charCodeAt(0) / 255 * e.top), fours: Array.isArray(e.fours) ? e.fours.filter(f => f?.[0] >= 0 && f[1] > 0) : [] }; };
function learn() {
  raagas.teach(lessons); const by = new Map(); for (const e of lessons) by.set(e.name, (by.get(e.name) || 0) + 1);
  $('lessonlist').textContent = lessons.length ? `Learned from you: ${[...by].map(([k, v]) => `${k} (${v})`).join(', ')}.` : 'It has not learned any raaga from you yet. After a recording, use Name it yourself.'; $('lessonsave').disabled = $('lessonclear').disabled = !lessons.length;
}
function keepLessons() { try { localStorage.setItem(LESSONS, JSON.stringify(lessons.map(pack))); return true; } catch { return false; } }
function teach(name) {   // what was heard, as a recording in this raaga; says whether the browser could store it
  const heard = line.subarray(0, done()), at = cents(sa); lessons.push({ name, seconds: Math.round(sung()), x: describe(heard, at), fours: counted(touched(heard, at)) }); const kept = keepLessons(); learn(); judge(true); showSa(); facts(); return kept;
}
const songs = learningSongs({ $, fail, state: () => ({ rec, idle: !!rec && !busy && !running, seconds: sung(), ranked: whole, raagas: raagas?.raagas, lessons, begun }), teach: name => {
  const best = whole.find(q => q.raaga.name === name); if (best && !chosen) sa = best.hz; return teach(name);   // the label also says which Sa fits
} });
$('wrong').onclick = () => { $('teach').hidden = false; $('fix').hidden = true; $('taught').textContent = ''; $('teachname').value = ''; $('teachname').focus(); };
$('teachno').onclick = () => { $('teach').hidden = true; showAnswer(); };
$('teach').onsubmit = e => {
  e.preventDefault(); const typed = $('teachname').value.trim(); if (!typed || !answer || !sa) return; const same = raagas.raagas.find(r => r.name.toLowerCase() === typed.toLowerCase()), name = same?.name || typed;
  const kept = teach(name); $('teach').hidden = true;
  $('taught').textContent = `Learned as ${name}.` + (kept ? '' : ' This browser could not store it, so it lasts until the page is closed.');
};
$('lessonsave').onclick = () => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([JSON.stringify({ format: 'raagnostic lessons', lessons: lessons.map(pack) })], { type: 'application/json' })); a.href = u; a.download = 'raagnostic-lessons.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
$('lessonopen').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const more = JSON.parse(await f.text()).lessons.map(unpack), have = new Set(lessons.map(q => JSON.stringify(pack(q)))); lessons.push(...more.filter(q => !have.has(JSON.stringify(pack(q))))); keepLessons(); learn(); judge(true); } catch { fail('That file does not hold anything Raagnostic has learned.'); } };
$('lessonclear').onclick = () => { if ($('lessonclear').dataset.sure) { lessons = []; keepLessons(); learn(); judge(true); delete $('lessonclear').dataset.sure; $('lessonclear').textContent = 'Forget it'; } else { $('lessonclear').dataset.sure = 1; $('lessonclear').textContent = 'Press again to forget all'; } };

// ---- the curve ----
const canvas = $('curve'), g = canvas.getContext('2d'), probe = document.createElement('i'); document.body.append(probe); probe.hidden = true;
let dirty = true, colours = {}, W = 0, H = 0, hover = null;
function theme() { for (const k of ['bg', 'ink', 'soft', 'line', 'grid', 'steady', 'oscillation', 'slide', 'turn']) { probe.style.color = `var(--${k})`; colours[k] = getComputedStyle(probe).color; } dirty = true; }
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', theme); theme(); document.fonts.ready.then(() => { dirty = true; });
new ResizeObserver(() => { const d = devicePixelRatio || 1; W = canvas.clientWidth; H = canvas.clientHeight; canvas.width = W * d; canvas.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); dirty = true; }).observe(canvas);
const GUTTER = 38, span = () => W < 600 ? 6 : 10, anchor = () => running ? .94 : .35;
const x2t = x => head + ((x - GUTTER) / (W - GUTTER) - anchor()) * span();
function limits() {   // the pitches worth showing: nearly everything sung, and at least an octave
  const c = []; for (let i = 0; i < n; i += 5) if (line[i] === line[i]) c.push(line[i]); if (c.length < 20) return sa ? [cents(sa) - 300, cents(sa) + 1500] : [600, 2400];
  c.sort((a, b) => a - b); let lo = c[Math.floor(c.length * .01)] - 120, hi = c[Math.floor(c.length * .99)] + 120; if (hi - lo < 1400) { const m = (lo + hi) / 2; lo = m - 700; hi = m + 700; } return [lo, hi];
}
let aim = null, aimed = 0;
function draw() {
  if (!W) return; const t0 = head - anchor() * span(), X = i => GUTTER + (i * STEP - t0) / span() * (W - GUTTER), Y = c => H - 24 - (c - range[0]) / (range[1] - range[0]) * (H - 36);
  if (!aim || performance.now() - aimed > 500 || !range) { aim = limits(); aimed = performance.now(); } range ??= aim.slice(); for (const k of [0, 1]) { range[k] += (aim[k] - range[k]) * .12; if (Math.abs(aim[k] - range[k]) > 1) dirty = true; }
  g.clearRect(0, 0, W, H); g.font = "14px 'Familjen Grotesk',system-ui,sans-serif"; g.textBaseline = 'middle'; g.lineJoin = g.lineCap = 'round';
  if (sa) {
    const off = cents(sa), gap = Y(0) - Y(100);
    for (let k = Math.ceil((range[0] - off) / 100); k <= (range[1] - off) / 100; k++) {
      const s = swara(k * 100).name, y = Y(off + k * 100); if (y > H - 24) continue; const strong = s === 'S' || s === 'P'; g.strokeStyle = strong ? colours.soft : colours.grid; g.lineWidth = s === 'S' ? 1.6 : 1; g.beginPath(); g.moveTo(GUTTER, y); g.lineTo(W, y); g.stroke();
      if (gap >= 13 || strong || gap >= 7 && ['G2', 'D1'].includes(s) || gap >= 9 && ['R1', 'M1', 'N2'].includes(s)) { g.fillStyle = strong ? colours.ink : colours.soft; g.textAlign = 'right'; g.fillText(s, GUTTER - 8, y); }
    }
  }
  g.save(); g.beginPath(); g.rect(GUTTER, 0, W - GUTTER, H); g.clip(); g.textAlign = 'center'; g.fillStyle = colours.soft; const end = running ? Infinity : length();
  if (rec) for (let t = Math.max(0, Math.ceil(t0)); t <= t0 + span() && t <= end; t++) if (t % 2 === 0) g.fillText(clock(t), X(t / STEP), H - 10);
  const a = Math.max(0, Math.floor(t0 / STEP)), b = Math.min(n, Math.ceil((t0 + span()) / STEP) + 1), final = busy ? sure : n;
  const trace = (from, to) => { g.beginPath(); let pen = false; for (let i = Math.max(a, from); i < Math.min(b, to); i++) { const c = line[i]; if (c !== c) { pen = false; continue; } if (pen && Math.abs(c - line[i - 1]) < 350) g.lineTo(X(i), Y(c)); else g.moveTo(X(i), Y(c)); pen = true; } g.stroke(); };
  for (const p of parts) if (p.kind === 'oscillation' && p.b > a && p.a < b) { g.globalAlpha = p.b > final ? .05 : .12; g.fillStyle = colours.oscillation; g.fillRect(X(p.a), Y(p.high), X(p.b) - X(p.a), Y(p.low) - Y(p.high)); }
  g.strokeStyle = colours.turn; g.lineWidth = 1.8; g.globalAlpha = .4; trace(final, n); g.globalAlpha = 1; trace(0, final);
  for (const p of parts) if (p.kind !== 'turn' && p.b > a && p.a < b) { g.globalAlpha = p.b > final + 1 ? .35 : 1; g.strokeStyle = colours[p.kind]; g.lineWidth = p.kind === 'steady' ? 5 : 3; trace(p.a, p.b + 1); } g.globalAlpha = 1;
  if (sa) { g.fillStyle = colours.ink; g.font = "500 14px 'Familjen Grotesk',system-ui,sans-serif"; let last = -99; for (const p of parts) if (p.b > a && p.a < b && (p.kind === 'steady' && p.b - p.a >= 18 || p.kind === 'oscillation')) { const x = X((p.a + p.b) / 2); if (x - last < 26) continue; last = x; g.fillText(swara(p.centre - cents(sa)).name, x, Math.max(9, Y(p.high) - 14)); } }
  if (rec && !running) { g.strokeStyle = colours.ink; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(head / STEP), 0); g.lineTo(X(head / STEP), H - 20); g.stroke(); }
  if (!rec) { g.fillStyle = colours.soft; g.font = "18px 'Familjen Grotesk',system-ui,sans-serif"; g.fillText(W < 600 ? 'Play or sing something nearby' : 'Play or sing something nearby, open a recording, or try the demo', (W + GUTTER) / 2, H / 2); }
  g.restore();
  if (hover && rec) {
    const t = x2t(hover), i = Math.round(t / STEP), c = line[i]; if (i >= 0 && i < n && c === c && sa) { const s = swara(c - cents(sa)), text = `${s.name} ${s.off >= 0 ? '+' : '−'}${Math.abs(s.off)} cents, ${hertz(c).toFixed(0)} Hz`; g.font = "14px 'Familjen Grotesk',system-ui,sans-serif"; const w = g.measureText(text).width + 18, x = Math.min(W - w - 4, Math.max(GUTTER + 4, hover + 12)), y = Math.max(4, Y(c) - 46); g.fillStyle = colours.ink; g.beginPath(); g.arc(hover, Y(c), 5, 0, 7); g.fill(); g.beginPath(); g.roundRect(x, y, w, 28, 6); g.fill(); g.fillStyle = colours.bg; g.textAlign = 'left'; g.fillText(text, x + 9, y + 14); }
  }
  centre();
}
function centre() {   // the swara at the marker, or the latest one heard while listening
  let i = Math.round(head / STEP), name = '', sub = ''; if (running) { i = n - 1; while (i > n - 30 && line[i] !== line[i]) i--; }
  const c = line[i], p = parts.find(q => q.a <= i && i < q.b); if (sa && rec && i >= 0 && i < n && c === c) { const s = swara((p && p.kind !== 'turn' && p.kind !== 'slide' ? p.centre : c) - cents(sa)); name = s.name; sub = s.octave > 0 ? 'upper octave' : s.octave < 0 ? 'lower octave' : ''; }
  if (middle.textContent !== name) { middle.textContent = name; wheel.forEach((w, k) => { w.lastChild.setAttribute('font-weight', SWARAS[k] === name ? 700 : 400); w.lastChild.setAttribute('font-size', SWARAS[k] === name ? 21 : 17); w.lastChild.setAttribute('text-decoration', SWARAS[k] === name ? 'underline' : 'none'); }); }
  if (under.textContent !== sub) under.textContent = sub;
}
(function tick() {
  if (!audio.paused) { head = audio.currentTime; if (head >= until) { pause(); until = Infinity; } position(); dirty = true; }
  else if (running) { const to = n * STEP; if (to > head) { head += Math.max(.004, (to - head) * .08); if (head > to) head = to; dirty = true; } }
  if (dirty) { dirty = false; draw(); score.follow(head / STEP, !audio.paused); } requestAnimationFrame(tick);
})();
let drag = null;
canvas.onpointerdown = e => { if (!rec || running) return; drag = { x: e.clientX, head, moved: false }; canvas.setPointerCapture(e.pointerId); };
canvas.onpointermove = e => { if (drag) { if (Math.abs(e.clientX - drag.x) > 4) drag.moved = true; if (drag.moved) { hover = null; seek(drag.head - (e.clientX - drag.x) / (W - GUTTER) * span()); } } else if (e.pointerType === 'mouse') { hover = e.offsetX; dirty = true; } };
canvas.onpointerup = e => { if (drag && !drag.moved) seek(x2t(e.offsetX)); drag = null; }; canvas.onpointercancel = () => { drag = null; }; canvas.onpointerleave = () => { hover = null; dirty = true; };
canvas.onkeydown = e => { if (!rec || running) return; const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { seek(head + by); e.preventDefault(); } if (e.key === ' ') { $('play').click(); e.preventDefault(); } };
$('tabsteps').hidden = !TABS; $('notabs').hidden = TABS;
bar(); showSa(); facts();
if (!ready) $('after').hidden = true;
if (location.hostname === 'localhost') window.raagnostic = { practice, get state() { return { raw, answer: answer?.slice(0, 5).map(q => [q.raaga.name, +q.share.toFixed(2)]), n, line: line.subarray(0, n), sure, total, busy, sa, guesses, parts, head }; } };

// ---- a link to the terms opens About, where they are ----
const toTerms = () => { if (location.hash === '#terms') { $('terms').closest('details').open = true; $('terms').scrollIntoView(); } }; addEventListener('hashchange', toTerms); toTerms();
