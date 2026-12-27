// Complex FFT for any length made of the factors 2, 3, 4 and 5 (Stockham, mixed radix). Forward, unscaled.
const plans = new Map();

function plan(n) {
  if (plans.has(n)) return plans.get(n);
  const factors = [];
  let left = n;
  for (const p of [4, 5, 3, 2]) while (left % p === 0) { factors.push(p); left /= p; }
  if (left !== 1) throw new Error(`fft: ${n} has a factor other than 2, 3 and 5`);
  const cos = new Float64Array(n), sin = new Float64Array(n);
  for (let i = 0; i < n; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
  const small = {};   // the little transform inside each step
  for (const p of factors) small[p] ||= { c: Float64Array.from({ length: p * p }, (_, i) => Math.cos(2 * Math.PI * Math.floor(i / p) * (i % p) / p)), s: Float64Array.from({ length: p * p }, (_, i) => -Math.sin(2 * Math.PI * Math.floor(i / p) * (i % p) / p)) };
  const made = { factors, small, cos, sin, re: new Float64Array(n), im: new Float64Array(n) };
  plans.set(n, made);
  return made;
}

// Transforms re and im in place.
export function fft(re, im) {
  const n = re.length, { factors, small, cos, sin, re: wr, im: wi } = plan(n);
  let ar = re, ai = im, br = wr, bi = wi, stride = 1, len = n;
  const tr = new Float64Array(5), ti = new Float64Array(5);
  for (const p of factors) {
    const m = len / p, sc = small[p].c, ss = small[p].s;
    for (let k = 0; k < m; k++) for (let s = 0; s < stride; s++) {
      for (let j = 0; j < p; j++) { const from = s + stride * (k + m * j); tr[j] = ar[from]; ti[j] = ai[from]; }
      for (let q = 0; q < p; q++) {
        let xr = tr[0], xi = ti[0];
        for (let j = 1; j < p; j++) {
          const c = sc[q * p + j], d = ss[q * p + j];
          xr += tr[j] * c - ti[j] * d; xi += tr[j] * d + ti[j] * c;
        }
        const w = k * q * stride, c = cos[w], d = sin[w], to = s + stride * (p * k + q);
        br[to] = xr * c - xi * d; bi[to] = xr * d + xi * c;
      }
    }
    [ar, br] = [br, ar]; [ai, bi] = [bi, ai];
    stride *= p; len = m;
  }
  if (ar !== re) { re.set(ar); im.set(ai); }
}
