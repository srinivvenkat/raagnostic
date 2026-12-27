// One copy of the careful melody model. Several run side by side, because its windows do not depend on each other.
import * as ort from './vendor/onnxruntime/ort.wasm.min.mjs';
let session;
onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'load') {
      ort.env.logLevel = 'error'; ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = m.wasm; ort.env.wasm.wasmPaths = { mjs: new URL('vendor/onnxruntime/ort-wasm-simd-threaded.mjs', import.meta.url).href };
      session = await ort.InferenceSession.create(m.model, { executionProviders: ['wasm'], logSeverityLevel: 3 }); postMessage({ type: 'ready' });
    } else {
      const out = await session.run({ x: new ort.Tensor('float32', m.x, [1, 320, 128, 3]) }), p = Object.values(out)[0].data, hz = new Float32Array(128);
      for (let t = 0; t < 128; t++) {   // row 0 says "no melody"; rows 1 to 320 are pitch steps
        let k = 0; for (let i = 1; i <= 320; i++) if (p[i * 128 + t] > p[k * 128 + t]) k = i;
        if (!k) continue; let s = 0, w = 0; for (let i = Math.max(1, k - 2); i <= Math.min(320, k + 2); i++) { const v = p[i * 128 + t]; s += v * i; w += v; }
        hz[t] = 31 * 2 ** (s / w / 60);
      }
      postMessage({ type: 'done', id: m.id, at: m.at, hz }, [hz.buffer]);
    }
  } catch (e) { postMessage({ type: 'error', message: String(e?.message || e) }); }
};
