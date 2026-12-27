// References saved in this browser: what is known of each in one store, its sound and melody in another, so that the list opens quickly.
let base = null;
const ask = r => new Promise((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
function open() {
  return base ??= new Promise((yes, no) => { const r = indexedDB.open('raagnostic', 1); r.onupgradeneeded = () => { r.result.createObjectStore('about', { keyPath: 'id', autoIncrement: true }); r.result.createObjectStore('sound'); }; r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); }).catch(e => { base = null; throw e; });
}
const RATE = 24000;   // enough for a voice, and half the room
async function smaller(rec) {
  const x = new Float32Array(rec.n); let at = 0; for (const p of rec.parts) { for (let i = 0; i < p.length; i++) x[at + i] = p[i] / 32767; at += p.length; } if (rec.rate <= RATE) return { rate: rec.rate, pcm: Int16Array.from(x, v => v * 32767) };
  const c = new OfflineAudioContext(1, Math.ceil(rec.n / rec.rate * RATE), RATE), b = c.createBuffer(1, rec.n, rec.rate), s = c.createBufferSource(); b.copyToChannel(x, 0); s.buffer = b; s.connect(c.destination); s.start(); const y = (await c.startRendering()).getChannelData(0); return { rate: RATE, pcm: Int16Array.from(y, v => Math.max(-1, Math.min(1, v)) * 32767) };
}
export async function put(about, rec, line, loud) {   // gives its id; the sound is written once
  const db = await open(), known = about.id !== undefined, sound = known ? null : { ...await smaller(rec), line: Float32Array.from(line), loud: Float32Array.from(loud) }; if (!known) { delete about.id; navigator.storage?.persist?.().catch(() => { }); }
  const t = db.transaction(['about', 'sound'], 'readwrite'), done = new Promise((yes, no) => { t.oncomplete = yes; t.onabort = t.onerror = () => no(t.error); }); done.catch(() => { });
  const id = await ask(t.objectStore('about').put(about)); if (sound) t.objectStore('sound').put(sound, id); await done; return id;
}
export async function list() { const all = await ask((await open()).transaction('about').objectStore('about').getAll()); return all.sort((a, b) => b.when - a.when); }
export async function get(id) { return ask((await open()).transaction('sound').objectStore('sound').get(id)); }
export async function drop(id) { const t = (await open()).transaction(['about', 'sound'], 'readwrite'); t.objectStore('about').delete(id); t.objectStore('sound').delete(id); return new Promise((yes, no) => { t.oncomplete = yes; t.onabort = t.onerror = () => no(t.error); }); }
