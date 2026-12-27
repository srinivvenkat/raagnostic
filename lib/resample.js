// Streaming resampler (windowed sinc), from Chorde.
export class Resampler {
  constructor(from, to) {
    this.r = from / to; this.pos = 0; this.half = Math.ceil(16 * Math.max(1, this.r)); this.buf = new Float32Array(this.half);
    const P = this.P = 256, cut = Math.min(1, 1 / this.r) * .94; this.tab = [];
    for (let p = 0; p <= P; p++) {
      const t = new Float32Array(2 * this.half); let s = 0;
      for (let i = 0; i < t.length; i++) { const x = i - this.half + 1 - p / P, w = Math.abs(x) < this.half ? .5 + .5 * Math.cos(Math.PI * x / this.half) : 0; t[i] = w * cut * (x ? Math.sin(Math.PI * x * cut) / (Math.PI * x * cut) : 1); s += t[i]; }
      for (let i = 0; i < t.length; i++) t[i] /= s;
      this.tab.push(t);
    }
    this.pos = this.half;
  }
  push(x) {
    const b = new Float32Array(this.buf.length + x.length); b.set(this.buf); b.set(x, this.buf.length);
    const out = [], h = this.half;
    while (this.pos + h < b.length) {
      const i = Math.floor(this.pos), t = this.tab[Math.round((this.pos - i) * this.P)]; let s = 0;
      for (let k = 0; k < t.length; k++) s += t[k] * b[i - h + 1 + k];
      out.push(s); this.pos += this.r;
    }
    const cut = Math.max(0, Math.floor(this.pos) - h); this.buf = b.slice(cut); this.pos -= cut;
    return out;
  }
}
