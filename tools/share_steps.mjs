// Learns from the swara counts in models/notation.json how often each kind of step is taken where the scale offers it, and stores that beside them.
//   node tools/share_steps.mjs          (tools/learn_notation.py runs it)
import fs from 'node:fs';
import { written, kind } from '../lib/reader.js';
import { swarasOf } from '../lib/notation.js';
const file = new URL('../models/notation.json', import.meta.url), { two } = JSON.parse(fs.readFileSync(file)), raagas = JSON.parse(fs.readFileSync(new URL('../lib/raagas.json', import.meta.url))), taken = {}, offered = {}, kinds = {};
for (const name in two) {
  const r = raagas.find(q => q.name === name), rule = { up: written(r.up, false), down: written(r.down, true) }, set = swarasOf(r), from = {};
  for (const k in two[name]) { const [a, by] = k.split(',').map(Number), n = two[name][k], x = kind(rule, a, by); from[a] = (from[a] || 0) + n; taken[x] = (taken[x] || 0) + n; }
  for (const a in from) for (let by = -16; by <= 16; by++) if (by && set.includes((((+a + by) % 12) + 12) % 12)) { const x = kind(rule, +a, by); offered[x] = (offered[x] || 0) + from[a]; }
}
for (const x of Object.keys(offered).sort()) kinds[x] = +(((taken[x] || 0) + .5) / (offered[x] + 50)).toFixed(5);
fs.writeFileSync(file, JSON.stringify({ kinds, two })); console.log(kinds);
