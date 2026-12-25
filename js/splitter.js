// Splits the drums out of a whole song on the page's side: hands pieces to a few workers and puts the answers together.
import { piecesOf, cutPiece, joinPieces } from './drumsplit.js';

/** One channel at 44100 samples a second, which is what the splitter was taught with. */
export async function plain(buf) {
  const C = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext; const rate = 44100; const mono = new Float32Array(buf.length); const n = buf.numberOfChannels; for (let c = 0; c < n; c++) { const x = buf.getChannelData(c); for (let i = 0; i < mono.length; i++) mono[i] += x[i] / n; }
  if (buf.sampleRate === rate) return mono; const ac = new C(1, Math.round(buf.duration * rate), rate); const b = ac.createBuffer(1, mono.length, buf.sampleRate); b.copyToChannel(mono, 0); const s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(); return (await ac.startRendering()).getChannelData(0);
}
/** How many at once: each needs about 90 MB, so a phone gets two. */
const crew = () => { const small = (navigator.deviceMemory || 8) <= 4 || matchMedia('(pointer: coarse)').matches; return Math.max(1, Math.min(small ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1)); };
const file = async (path) => { const r = await fetch(new URL(path, import.meta.url)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.arrayBuffer(); };
/** The drums' share of every pitch at every moment. Fails if the splitter can't be fetched or can't run here. */
export async function splitDrums(samples, progress = () => {}) {
  const [code, weights] = await Promise.all([file('../models/conv.wasm'), file('../models/split/drums.bin')]);
  const pieces = piecesOf(samples); const out = []; let next = 0; let done = 0; const team = [];
  return new Promise((ok, no) => {
    const give = (w) => { if (next >= pieces) return; const piece = next; next += 1; const cut = cutPiece(samples, piece); w.postMessage({ piece, cut }, [cut.buffer]); };
    for (let i = 0; i < Math.min(pieces, crew()); i++) { const w = new Worker(new URL('./splitworker.js', import.meta.url), { type: 'module' }); team.push(w); w.onerror = (e) => { e.preventDefault?.(); no(new Error(e.message || 'The splitter stopped')); }; w.onmessage = ({ data: d }) => { if (d.failed) { no(new Error(d.failed)); return; } out[d.piece] = d.out; done += 1; progress(done / pieces); if (done === pieces) ok(joinPieces(samples, out)); else give(w); }; w.postMessage({ code, weights }); give(w); }
  }).finally(() => team.forEach((w) => w.terminate()));
}
