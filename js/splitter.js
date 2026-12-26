// Splits the drums out of a whole song on the page's side: hands pieces to a few workers and puts the answers together.
import { piecesOf, cutPiece, joinPieces } from './drumsplit.js';

/** The song at 44100 samples a second, which is what the splitter was taught with: { samples, sides }. samples is one channel, and sides is [left, right] if they differ. */
export async function plain(buf) {
  const rate = 44100; const n = buf.numberOfChannels; const at = buf.sampleRate === rate ? buf : await turn(buf, rate); const sides = n === 2 ? [at.getChannelData(0), at.getChannelData(1)] : null; const samples = new Float32Array(at.length); for (let c = 0; c < n; c++) { const x = at.getChannelData(c); for (let i = 0; i < samples.length; i++) samples[i] += x[i] / n; }
  let same = 0; let differ = 0; if (sides) for (let i = 0; i < samples.length; i += 7) { same += Math.abs(samples[i]); differ += Math.abs(sides[0][i] - sides[1][i]); } return { samples, sides: differ > same * 0.01 ? sides : null };
}
async function turn(buf, rate) { const C = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext; const ac = new C(buf.numberOfChannels, Math.round(buf.duration * rate), rate); const s = ac.createBufferSource(); s.buffer = buf; s.connect(ac.destination); s.start(); return ac.startRendering(); }
/** How many at once: each needs about 90 MB, so a phone gets two. */
const crew = () => { const small = (navigator.deviceMemory || 8) <= 4 || matchMedia('(pointer: coarse)').matches; return Math.max(1, Math.min(small ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1)); };
const file = async (path) => { const r = await fetch(new URL(path, import.meta.url)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.arrayBuffer(); };
/** The drums' share of every pitch at every moment. Fails if the splitter can't be fetched or can't run here. */
export async function splitDrums({ samples, sides }, progress = () => {}) {
  const [code, weights] = await Promise.all([file('../models/conv.wasm'), file('../models/split/drums.bin')]);
  const pieces = piecesOf(samples); const out = []; let next = 0; let done = 0; const team = [];
  return new Promise((ok, no) => {
    const give = (w) => { if (next >= pieces) return; const piece = next; next += 1; const cuts = (sides || [samples]).map((x) => cutPiece(x, piece)); w.postMessage({ piece, cuts }, cuts.map((x) => x.buffer)); };
    for (let i = 0; i < Math.min(pieces, crew()); i++) { const w = new Worker(new URL('./splitworker.js', import.meta.url), { type: 'module' }); team.push(w); w.onerror = (e) => { e.preventDefault?.(); no(new Error(e.message || 'The splitter stopped')); }; w.onmessage = ({ data: d }) => { if (d.failed) { no(new Error(d.failed)); return; } out[d.piece] = d.out; done += 1; progress(done / pieces); if (done === pieces) ok(joinPieces(samples, out)); else give(w); }; w.postMessage({ code, weights }); give(w); }
  }).finally(() => team.forEach((w) => w.terminate()));
}
