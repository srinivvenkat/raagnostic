// Runs the small notation network: how likely each swara is, every 20 ms.
import * as ort from './vendor/onnxruntime/ort.wasm.min.mjs';
import { picture, KEYS } from './lib/reader.js';
const here = f => new URL(f, import.meta.url).href;
async function load() {
  ort.env.logLevel = 'error'; ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = { mjs: here('vendor/onnxruntime/ort-wasm-simd-threaded.mjs'), wasm: here('vendor/onnxruntime/ort-wasm-simd-threaded.wasm') };
  const r = await fetch(here('models/notation.onnx')); if (!r.ok) throw new Error(`models/notation.onnx: ${r.status}`);
  return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: ['wasm'], logSeverityLevel: 3 });
}
const ready = load(); ready.catch(() => {}); let last = Promise.resolve();
onmessage = ({ data: q }) => { last = last.then(() => run(q)).catch(e => postMessage({ id: q.id, error: String(e?.message || e) })); };
async function run({ id, cents, set }) {
  const { x, m, T } = picture(cents, set), session = await ready, out = await session.run({ x: new ort.Tensor('float32', x, [1, KEYS, T]), m: new ort.Tensor('float32', m, [1, KEYS]) }), p = Object.values(out)[0].data, by = new Float32Array(KEYS * T);
  for (let t = 0; t < T; t++) for (let k = 0; k < KEYS; k++) by[t * KEYS + k] = Math.max(-12, p[k * T + t]);   // frame by frame, so that later frames can be added
  postMessage({ id, p: by }, [by.buffer]);
}
