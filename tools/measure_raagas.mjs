// Measure how each of the 40 learned raagas moves, and write data/lookup-measured.json for the lookup and lib/melody.js.
//
//     node tools/measure_raagas.mjs folder data/lookup-measured.json
//
// folder holds the Carnatic part of the Indian Art Music Raga Recognition Dataset (features), unzipped from
// https://zenodo.org/records/7278506 (CC BY 4.0): 480 recordings in 40 raagas, each with name.pitch and name.tonicFine.
//
// Every melody is read with lib/notes.js, as the page reads a recording. What is written down:
//   swaras: for each swara, the share of time on it, and how that time divides into held flat, shaken, and passing through;
//           how far a shake goes below and above it, and how fast; how long it lasts, held and in passing. Middle values
//           over recordings, so that no one singer decides.
//   outside: swaras held flat that Karnatik's scale does not have, from 1% of the singing up.
//   next:   which swara follows which two, counted only where at least a quarter of the recordings do it, so that what is
//           kept belongs to the raaga and not to one performance. No melody can be read back from it.
//   starts, ends: the swaras on which phrases begin and end, by the same rule.
//   phrases: every four swaras in a row that most recordings of the raaga have and those of its relatives seldom do.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { clean, read, SWARAS } from '../lib/notes.js';
import { SEMITONE, touched } from '../lib/phrases.js';
import { nearest } from '../lib/lookup.js';

const PAUSE = 35, LONGEST = 60000;   // hundredths of a second between phrases, and used of each recording
const list = JSON.parse(readFileSync(new URL('../lib/raagas.json', import.meta.url)));
const pcs = r => new Set(`${r.up} ${r.down}`.split(' ').map(s => SEMITONE[s])), mod = k => (k % 12 + 12) % 12;
const middle = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

function melody(path) {
  const v = readFileSync(path, 'utf8').split(/\s+/).map(Number), n = v.length >> 1, sa = parseFloat(readFileSync(path.replace(/\.pitch$/, '.tonicFine'), 'utf8')), hop = (v[4000] - v[0]) / 2000, out = new Float32Array(Math.min(LONGEST, Math.floor(v[2 * n - 2] * 100)));
  for (let i = 0; i < out.length; i++) { const hz = v[2 * Math.min(n - 1, Math.round(i / 100 / hop)) + 1]; out[i] = hz > 0 ? 1200 * Math.log2(hz / sa) : NaN; } return out;
}
// The melody as swaras of the raaga: seq: [{ note, a, b, flat, shaken, passing: steps of each, low, high, rate }], null for a pause.
// outside: steps held flat on each of the twelve swaras that the scale does not have
export function notes(line, scale) {
  const c = clean(line), out = [], outside = new Array(12).fill(0); let last = -99;
  const near = (cents, reach = 75) => { let best = null; for (let k = Math.floor(cents / 100) - 2; k <= cents / 100 + 2; k++) if (scale.has(mod(k)) && (best === null || Math.abs(cents - 100 * k) < Math.abs(cents - 100 * best))) best = k; return best !== null && Math.abs(cents - 100 * best) <= reach ? best : null; };
  const add = (note, a, b, way, more = {}) => {
    if (note === null) return; if (a - last > PAUSE && out.length) out.push(null); last = b; const p = out.at(-1);
    if (p && p.note === note) { p.b = b; p[way] += b - a; if (more.rate) Object.assign(p, more); } else out.push({ note, a, b, flat: 0, shaken: 0, passing: 0, ...more, [way]: b - a });
  };
  for (const p of read(c)) {
    if (p.kind === 'steady') { const k = near(p.centre, 60); if (k === null && p.b - p.a >= 12) outside[mod(Math.round(p.centre / 100))] += p.b - p.a; add(k, p.a, p.b, p.b - p.a >= 12 ? 'flat' : 'passing'); }
    else if (p.kind === 'oscillation') { const k = near(p.centre); add(k, p.a, p.b, 'shaken', k === null ? {} : { low: p.low - 100 * k, high: p.high - 100 * k, rate: p.rate }); }
    else if (p.kind === 'turn') for (const t of touched(c.subarray(p.a, p.b), 0)) if (t && scale.has(mod(t.note))) add(t.note, p.a + Math.round(t.at * 100), p.a + Math.round(t.at * 100) + 5, 'passing');
  }
  return { seq: out, outside };
}

const fold = k => { while (k < -7) k += 12; while (k > 19) k -= 12; return k; };
export function describe(line, scale) {
  const { seq, outside } = notes(line, scale), by = Array.from({ length: 12 }, () => ({ flat: 0, shaken: 0, passing: 0, lows: [], highs: [], rates: [], held: [], brief: [] })), next = new Map(), starts = new Map(), ends = new Map(), fours = new Map(), up = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  let row = []; const close = () => { if (row.length >= 4) { up(starts, fold(row[0].note)); up(ends, fold(row.at(-1).note)); const k = row.map(n => n.note); for (let i = 0; i < k.length; i++) { if (i >= 2) up(next, [k[i - 2], k[i - 1], k[i]].join()); if (i >= 1) up(next, `,${k[i - 1]},${k[i]}`); if (i >= 3) { const base = 12 * Math.floor(k[i - 3] / 12); up(fours, [k[i - 3], k[i - 2], k[i - 1], k[i]].map(v => v - base).join()); } } } row = []; };
  for (const n of seq) {
    if (!n) { close(); continue; } row.push(n); const s = by[mod(n.note)]; s.flat += n.flat; s.shaken += n.shaken; s.passing += n.passing;
    if (n.rate) { s.lows.push(n.low); s.highs.push(n.high); s.rates.push(n.rate); } (n.flat + n.shaken ? s.held : s.brief).push(n.b - n.a);
  }
  close(); return { outside, by: by.map(s => ({ time: s.flat + s.shaken + s.passing, flat: s.flat, shaken: s.shaken, shakes: s.rates.length, low: middle(s.lows), high: middle(s.highs), rate: middle(s.rates), held: s.held, brief: middle(s.brief) })), next: [...next], starts: [...starts], ends: [...ends], fours: [...fours] };
}

if (!isMainThread && workerData?.jobs) { for (const j of workerData.jobs) parentPort.postMessage({ ...describe(melody(j.path), pcs(list[j.raaga])), raaga: j.raaga, turn: j.turn }); }
else if (isMainThread && process.argv[1].endsWith('measure_raagas.mjs')) {
  const [folder, target] = process.argv.slice(2), files = readdirSync(folder, { recursive: true }).filter(f => f.endsWith('.pitch') && !f.includes('__MACOSX')).sort(), mapping = files.length && readdirSync(folder, { recursive: true }).find(f => f.endsWith('ragaId_to_ragaName_mapping.json') && !f.includes('__MACOSX')), names = JSON.parse(readFileSync(join(folder, mapping)));
  const place = new Map(list.map((r, i) => [r.dataset, i]).filter(p => p[0])), jobs = files.map(f => ({ path: join(folder, f), raaga: place.get(names[f.split(/[\\/]/).find(p => p in names)]) })).filter(j => j.raaga !== undefined).map((j, turn) => ({ ...j, turn }));
  const CORES = 4, found = []; await Promise.all(Array.from({ length: CORES }, (_, w) => new Promise((yes, no) => { const k = new Worker(new URL(import.meta.url), { workerData: { jobs: jobs.filter((_, i) => i % CORES === w) } }); k.on('message', m => found.push(m)); k.on('error', no); k.on('exit', yes); })));
  found.sort((a, b) => a.turn - b.turn);   // the same file every time
  const groups = new Map(); for (const f of found) (groups.get(f.raaga) || groups.set(f.raaga, []).get(f.raaga)).push(f);
  const round = (v, k = 2) => +v.toFixed(k), share = new Map(), out = {};   // share: raaga -> four -> [share of recordings that have it, how often per 1000]
  const merged = (mine, key, least) => { const m = new Map(); for (const f of mine) for (const [k, v] of f[key]) { const e = m.get(k) || m.set(k, [0, 0]).get(k); e[0]++; e[1] += v; } return [...m].filter(([, e]) => e[0] >= least).map(([k, e]) => [k, e[1], e[0]]); };
  for (const [r, mine] of groups) { const m = new Map(), all = mine.map(f => f.fours.reduce((s, x) => s + x[1], 0) || 1); mine.forEach((f, i) => { for (const [k, v] of f.fours) { const e = m.get(k) || m.set(k, [0, 0]).get(k); e[0] += 1 / mine.length; e[1] += 1000 * v / all[i] / mine.length; } }); share.set(r, m); }
  for (const [r, mine] of [...groups].sort((a, b) => a[0] - b[0])) {
    const raaga = list[r], scale = pcs(raaga), least = Math.max(2, Math.ceil(mine.length / 4)), swaras = {};
    for (const k of [...scale].sort((a, b) => a - b)) {
      const had = mine.map(f => ({ ...f.by[k], all: f.by.reduce((s, x) => s + x.time, 0) || 1 })), good = had.filter(s => s.time >= 200), shook = had.filter(s => s.shakes >= 3), held = had.flatMap(s => s.held).sort((a, b) => a - b), q = p => held.length ? held[Math.floor(p * (held.length - 1))] : 0, part = w => good.map(s => s[w] / s.time);
      const spread = a => { const s = [...a].sort((x, y) => x - y); return s.length ? [round(s[Math.floor(.25 * (s.length - 1))]), round(s[Math.ceil(.75 * (s.length - 1))])] : [0, 0]; };
      swaras[SWARAS[k]] = { time: round(middle(had.map(s => s.time / s.all)), 3), from: good.length, flat: round(middle(part('flat'))), flats: spread(part('flat')), shaken: round(middle(part('shaken'))), shakens: spread(part('shaken')), ...(shook.length >= least ? { low: Math.round(middle(shook.map(s => s.low))), high: Math.round(middle(shook.map(s => s.high))), rate: round(middle(shook.map(s => s.rate)), 1) } : {}), held: [q(.25), q(.5), q(.75), q(.95)], brief: middle(had.map(s => s.brief).filter(Boolean)) };
    }
    const outside = {}; for (let k = 0; k < 12; k++) { const v = middle(mine.map(f => f.outside[k] / (f.by.reduce((s, x) => s + x.time, 0) || 1))); if (v >= .01) outside[SWARAS[k]] = round(v, 3); }
    const own = share.get(r), kin = nearest(raaga, list, 8).map(q => list.indexOf(q.raaga)).filter(i => share.has(i)).slice(0, 4), others = [...share.keys()].filter(i => i !== r);
    const phrases = [...own].filter(([k, [s]]) => s >= .5 && new Set(k.split(',')).size >= 3).map(([k, [s, often]]) => { const than = i => share.get(i).get(k)?.[1] || 0, near = kin.length ? Math.max(...kin.map(than)) : 0, any = others.reduce((t, i) => t + than(i), 0) / (others.length || 1); return { k, s, often, score: Math.log((often + .3) / (near + .3)) + Math.log((often + .3) / (any + .3)) }; }).sort((a, b) => b.score - a.score);
    const kept = []; for (const p of phrases) { if (kept.length === 6 || p.score < .7) break; const v = p.k.split(',').map(Number); if (kept.some(q => { const w = q.v; return w.slice(1).join() === v.slice(0, 3).join() || w.slice(0, 3).join() === v.slice(1).join(); })) continue; kept.push({ v, s: p.s }); }
    out[raaga.name] = { recordings: mine.length, swaras, ...(Object.keys(outside).length ? { outside } : {}), starts: merged(mine, 'starts', least).map(e => [e[0], e[1]]), ends: merged(mine, 'ends', least).map(e => [e[0], e[1]]), next: merged(mine, 'next', least).sort((a, b) => b[1] - a[1]).slice(0, 700).map(([k, v]) => [k, v]), phrases: kept.map(p => [p.v, round(p.s)]) };
    // transitions as nested numbers: "a,b,c" -> after[a,b][c]
    const after = {}; for (const [k, v] of out[raaga.name].next) { const c = k.lastIndexOf(','); (after[k.slice(0, c)] ??= {})[k.slice(c + 1)] = v; } out[raaga.name].next = after;
  }
  const about = 'Measured by tools/measure_raagas.mjs from the pitch data of the Indian Art Music Raga Recognition Dataset (Gulati, Serra, Ganguli, Senturk and Serra, 2016), https://zenodo.org/records/7278506, CC BY 4.0. Swaras are numbered in semitones above the middle Sa.';
  writeFileSync(target, '{\n' + `"about": ${JSON.stringify(about)},\n"raagas": {\n` + Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n}\n'); console.log(`${found.length} recordings, ${Object.keys(out).length} raagas`);
}
