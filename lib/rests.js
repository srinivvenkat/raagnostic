// Finds where only the tanpura sounds. A pitch tracker follows it in the singer's pauses, and phrases then run together.
export const QUIET = 4, REACH = 300, NEAR = 45, LEAST = 10, JOIN = 5, MOST = .6;   // decibels under the singing around it; steps of 10 ms around that count; cents from Sa or Pa; shortest rest and longest interruption, in steps; above this share of the sound, it is no drone but the music itself
// line: melody in cents, NaN in silence. loud: decibels every 10 ms. sa: in cents on the same scale. Returns the melody without those stretches.
export function rests(line, loud, sa) {
  const n = Math.min(line.length, loud?.length || 0), out = Float64Array.from(line); if (!n) return out;
  const usual = new Float32Array(Math.ceil(n / 50)); for (let k = 0; k < usual.length; k++) { const near = []; for (let i = Math.max(0, k * 50 - REACH); i < Math.min(n, k * 50 + REACH); i += 3) if (line[i] === line[i]) near.push(loud[i]); near.sort((a, b) => a - b); usual[k] = near.length ? near[Math.floor(near.length * .6)] : 0; }
  const drone = i => { if (loud[i] > usual[Math.floor(i / 50)] - QUIET) return false; const c = line[i]; if (c !== c) return null; const p = (((c - sa) % 1200) + 1200) % 1200; return Math.min(p, 1200 - p, Math.abs(p - 700)) <= NEAR; };
  const found = []; let voiced = 0, taken = 0;
  for (let i = 0; i < n; i++) {
    if (line[i] === line[i]) voiced++; if (drone(i) !== true) continue; let end = i + 1, on = 1; for (let j = i + 1; j < n && j - end <= JOIN; j++) { const d = drone(j); if (d) { end = j + 1; on++; } else if (d === null) end = j + 1; }
    if (on >= LEAST) { found.push([i, end]); taken += on; } for (let j = i + 1; j < end; j++) if (line[j] === line[j]) voiced++; i = end - 1;
  }
  if (taken < MOST * voiced) for (const [a, b] of found) out.fill(NaN, a, b); return out;
}
