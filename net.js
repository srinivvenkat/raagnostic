// One copy of the careful melody model. Several run side by side, because its windows do not depend on each other.
import * as ort from './vendor/onnxruntime/ort.wasm.min.mjs';
import { classes, WIDE, ASIDE, NEW, MELS, BINS, NOTE_WIDE, NOTE_ASIDE, NOTE_NEW, CONTOUR } from './lib/film.js';
let session, voice, notes;
const open = (m, extra) => ort.InferenceSession.create(m, { executionProviders: ['wasm'], logSeverityLevel: 3, ...extra });
onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'load') {
      ort.env.logLevel = 'error'; ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = m.wasm; ort.env.wasm.wasmPaths = { mjs: new URL('vendor/onnxruntime/ort-wasm-simd-threaded.mjs', import.meta.url).href };
      session = await open(m.model); notes = await open(m.notes); postMessage({ type: 'ready' });
    } else if (m.type === 'voice') {   // the large voice network, only loaded for film music
      voice ??= await open(m.model, { extra: { session: { disable_quant_qdq: '1' } } }); postMessage({ type: 'voiced' });
    } else if (m.what === 'voice') {
      const out = await voice.run({ mel: new ort.Tensor('float32', m.x, [1, MELS, WIDE]) }); postMessage({ type: 'done', id: m.id, what: m.what, at: m.at, rows: out.salience.data.slice(ASIDE * BINS, (ASIDE + NEW) * BINS) });
    } else if (m.what === 'notes') {
      const out = await notes.run({ [notes.inputNames[0]]: new ort.Tensor('float32', m.x, [1, NOTE_WIDE, 1]) }), a = NOTE_ASIDE, b = NOTE_ASIDE + NOTE_NEW;
      postMessage({ type: 'done', id: m.id, what: m.what, at: m.at, contour: out['StatefulPartitionedCall:0'].data.slice(a * CONTOUR, b * CONTOUR), classes: classes(out['StatefulPartitionedCall:1'].data, a, b) });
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
