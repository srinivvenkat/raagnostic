// The 72 parent scales (melakarta), numbered as in Karnatik, in 12 chakras of six. Within a chakra S, Ri, Ga, Ma and Pa are the same.
export const CHAKRAS = ['Indu', 'Netra', 'Agni', 'Veda', 'Bana', 'Rutu', 'Rishi', 'Vasu', 'Brahma', 'Disi', 'Rudra', 'Aditya'];
export const PARENTS = `Kanakangi Ratnangi Ganamurti Vanaspati Manavati Tanarupi Senavati Hanumatodi Dhenuka Natakapriya Kokilapriya Rupavati Gayakapriya Vakulabharanam Mayamalavagaula Chakravakam Suryakantam Hatakambari
Jhankaradhvani Natabhairavi Kiravani Kharaharapriya Gaurimanohari Varunapriya Mararanjani Charukesi Sarasangi Harikambhoji Dhirasankarabharanam Naganandini Yagapriya Ragavardhini Gangeyabhushani Vagadhisvari Sulini Chalanata
Salagam Jalarnavam Jhalavarali Navanitam Pavani Raghupriya Gavambhodi Bhavapriya Subhapantuvarali Shadvidhamargini Suvarnangi Divyamani Dhavalambari Namanarayani Kamavardhani Ramapriya Gamanasrama Visvambhari
Syamalangi Shanmukhapriya Simhendramadhyamam Hemavati Dharmavati Nitimati Kantamani Rishabhapriya Latangi Vachaspati Mechakalyani Chitrambari Sucharitra Jyotisvarupini Dhatuvardhini Nasikabhushani Kosalam Rasikapriya`.split(/\s+/);
const LOW = [['R1', 'G1'], ['R1', 'G2'], ['R1', 'G3'], ['R2', 'G2'], ['R2', 'G3'], ['R3', 'G3']], HIGH = [['D1', 'N1'], ['D1', 'N2'], ['D1', 'N3'], ['D2', 'N2'], ['D2', 'N3'], ['D3', 'N3']];
export const chakraOf = mela => Math.ceil(mela / 6);
export const chakraSwaras = chakra => [...LOW[(chakra - 1) % 6], chakra > 6 ? 'M2' : 'M1'];
export const parentSwaras = mela => [...chakraSwaras(chakraOf(mela)), ...HIGH[(mela - 1) % 6]];
// answer: [{ raaga, share }] from judge. A family's share is the sum of its raagas' shares. pick limits the parents to one chakra
export function families(answer, pick = {}) {
  const sum = (list, of) => { const m = new Map(); for (const q of list) if (q.raaga.mela) m.set(of(q.raaga.mela), (m.get(of(q.raaga.mela)) || 0) + q.share); const all = [...m.values()].reduce((a, b) => a + b, 0) || 1; return [...m].map(([id, share]) => ({ id, share: share / all })).sort((a, b) => b.share - a.share); };
  return { chakras: sum(answer, chakraOf), parents: sum(answer.filter(q => !pick.chakra || chakraOf(q.raaga.mela || 0) === pick.chakra), m => m) };
}
// The answer among the raagas of one chakra or parent only, with shares that add up to 1
export function narrow(answer, { chakra, mela } = {}) {
  if (!chakra && !mela) return answer; const list = answer.filter(q => q.raaga.mela && (!chakra || chakraOf(q.raaga.mela) === chakra) && (!mela || q.raaga.mela === mela)), all = list.reduce((s, q) => s + q.share, 0); return list.map(q => ({ ...q, share: q.share / (all || 1) }));
}
