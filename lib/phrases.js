// Finds a raaga's typical phrases in a melody. A phrase is written "P ^N2 ^S": ^ goes up to the next swara, v goes down.
export const SEMITONE = { S: 0, R1: 1, R2: 2, G1: 2, R3: 3, G2: 3, G3: 4, M1: 5, M2: 6, P: 7, D1: 8, D2: 9, N1: 9, D3: 10, N2: 10, N3: 11 };
const NEAR = 45, HELD = 8, GAP = 35;   // cents; hundredths of a second

// The swaras touched, in order: held within 45 cents for 0.08 s, or turned at. [{ note: semitones above Sa, at: seconds }], null for a pause
export function touched(cents, sa) {
  const n = cents.length, q = Float64Array.from(cents, c => c - sa), live = i => q[i] === q[i], at = i => { const k = Math.floor(q[i] / 100 + .5); return live(i) && Math.abs(q[i] - 100 * k) <= NEAR ? k : null; }, out = []; let last = -99;
  for (let a = 0, b; a < n; a = b) {
    const k = at(a); b = a + 1; while (b < n && at(b) === k) b++; if (k === null) continue;
    let turn = false; if (b - a < HELD && b - a >= 2 && a > 2 && b < n - 2 && live(a - 2) && live(b + 1)) { const m = q[(a + b) >> 1]; turn = (q[a - 2] - m) * (q[b + 1] - m) > 0; }
    if (b - a < HELD && !turn) continue;
    if (a - last > GAP) out.push(null); if (out.at(-1)?.note !== k) out.push({ note: k, at: a / 100 }); last = b;
  }
  return out;
}
export function parse(phrase) { return phrase.split(' ').map((s, i) => ({ swara: SEMITONE[s.replace(/^[\^v]/, '')], up: s[0] === '^' })); }
// Where a phrase starts, in seconds. One other swara may be brushed between two of its swaras.
export function find(touches, phrase) {
  const p = parse(phrase), out = [];
  for (let i = 0; i < touches.length; i++) {
    if (!touches[i] || ((touches[i].note % 12) + 12) % 12 !== p[0].swara) continue; let now = touches[i].note, j = i, ok = true;
    for (const { swara, up } of p.slice(1)) {
      const step = (((swara - now) % 12) + 12) % 12 || 12, next = up ? now + step : now + step - 12, t = touches[++j]; if (t && t.note !== next && t.note > Math.min(now, next) && t.note < Math.max(now, next)) j++;
      if (touches[j]?.note !== next) { ok = false; break; } now = next;
    }
    if (ok) out.push(touches[i].at);
  }
  return out;
}
// How much more of a raaga's phrases there are than usual, in standard deviations. known: from models/raaga.bin
export function excess(touches, minutes, known) {
  const s = known.phrases.reduce((t, p, i) => t + Math.log((find(touches, p).length / minutes + .5) / (known.usual[i] + .5)), 0) / known.phrases.length; return Math.max(-2, Math.min(4, (s - known.mean) / known.spread));
}
// Every four swaras touched in a row within an octave, as a number: where the first is, then each step, -12 to 12
export function fours(touches) {
  const out = [];
  for (let i = 0; i + 4 <= touches.length; i++) {
    const n = touches.slice(i, i + 4).map(t => t?.note); if (n.includes(undefined) || Math.max(...n) - Math.min(...n) > 12) continue;
    out.push(((n[0] % 12) + 12) % 12 + 12 * [1, 25, 625].reduce((s, w, k) => s + w * (n[k + 1] - n[k] + 12), 0));
  }
  return out;
}
