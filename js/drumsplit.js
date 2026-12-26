// Takes the drums out of a song. This is the drums part of Spleeter, Deezer's four-way splitter (MIT licence), run in the browser.
// It looks at the song twelve seconds at a time and says, for every pitch at every moment, how much of the sound is drums. No page here.
import { createFft } from './drumnet.js';

const FRAMES = 512; const BINS = 1024; const EDGE = 32; export const STEP = FRAMES - 2 * EDGE;
export const WINDOW = 4096; export const HOP = 1024; export const SHARES = BINS;
const CH = [16, 32, 64, 128, 256, 512]; const up4 = (n) => (n + 3) & ~3;

/** Starts the sums. `code` is conv.wasm. */
export async function loadMaths(code) { const { instance } = await WebAssembly.instantiate(code, {}); return instance.exports; }
/** Puts a layer's weights in memory in the order conv.c reads them: 32 outputs at a time, then 16, then 4. `w` is taps × inputs × outputs, whole numbers, and `scale` has a number for each output. */
export function layer(x, w, taps, ci, co, scale) {
  const wide = up4(co); const at = x.grab(taps * ci * wide * 4); const m = new Float32Array(x.memory.buffer, at, taps * ci * wide); let to = 0; let o = 0;
  while (o < wide) { const b = wide - o >= 32 ? 32 : wide - o >= 16 ? 16 : 4; for (let i = 0; i < taps * ci; i++) for (let v = 0; v < b; v++) m[to++] = o + v < co ? w[i * co + o + v] * scale[o + v] : 0; o += b; } return at;
}
export const numbers = (x, list) => { const n = up4(list.length); const at = x.grab(n * 4); const m = new Float32Array(x.memory.buffer, at, n); m.fill(0); m.set(list); return at; };
/** Reads a file of weights: a length, a line of JSON, then the weights as whole numbers of one or two bytes. */
export function readWeights(file) { const n = new Uint32Array(file.slice(0, 4))[0]; const head = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, n))); let at = 4 + n; const parts = {}; for (const [name, shape, scale, bytes] of head.parts) { const size = shape.reduce((a, b) => a * b, 1); parts[name] = { shape, scale, w: new (bytes === 2 ? Int16Array : Int8Array)(file, at, size) }; at += size * bytes; } return { parts, vec: head.vec }; }

/**
 * The network, ready to run. Give it 512 × 1024 × 2 loudnesses, left and right, and it gives back 512 × 1024 shares between 0 and 1.
 * The share is of both sides together, so drums that are all on one side aren't halved.
 */
export function createSplitter(x, file) {
  const { parts, vec } = readWeights(file); const E = []; const D = [];
  for (let i = 0; i < 6; i++) { const { w, shape, scale } = parts[`e${i}`]; const ci = shape[2]; E.push({ ci, co: shape[3], w: layer(x, w, 25, ci, shape[3], scale), b: numbers(x, vec[`eb${i}`]), s: numbers(x, vec[`es${i}`]), o: numbers(x, vec[`eo${i}`]) }); }
  for (let i = 0; i < 6; i++) { const { w, shape, scale } = parts[`d${i}`]; D.push({ ci: shape[2], co: up4(shape[3]), w: layer(x, w, 25, shape[2], shape[3], scale), b: numbers(x, vec[`db${i}`]), s: numbers(x, vec[`ds${i}`]), o: numbers(x, vec[`do${i}`]) }); }
  const ones = numbers(x, new Array(256).fill(1)); const none = numbers(x, new Array(256).fill(0)); const inp = x.grab(FRAMES * BINS * 2 * 4); const size = (i) => [FRAMES >> (i + 1), BINS >> (i + 1), CH[i]]; const skip = CH.map((_, i) => { const [h, w, c] = size(i); return x.grab(h * w * c * 4); }); const a = x.grab(FRAMES * BINS * 4 * 4); const b = x.grab(256 * 512 * 32 * 4); if (!b) throw new Error('Not enough memory');
  return (loud) => {
    new Float32Array(x.memory.buffer, inp, FRAMES * BINS * 2).set(loud); let from = inp; let [h, w] = [FRAMES, BINS];
    E.forEach((l, i) => { const [H, W, C] = size(i); x.conv(from, h, w, l.ci, skip[i], H, W, C, l.w, l.b, 5, 5, 2, 2, 1, 1, 1, 1); if (i < 5) { x.bend(skip[i], a, H * W, C, l.s, l.o); from = a; } [h, w] = [H, W]; });
    from = skip[5];
    D.forEach((l, i) => { x.grow(from, h, w, l.ci, a, l.co, l.w, l.b); h *= 2; w *= 2; x.bend(a, a, h * w, l.co, ones, none); x.level(a, h * w, l.co, l.s, l.o); if (i < 5) { x.join(skip[4 - i], CH[4 - i], a, l.co, b, h * w); from = b; } });
    const y = new Float32Array(x.memory.buffer, a, FRAMES * BINS * 4); const out = new Float32Array(FRAMES * BINS); const { f, fb } = vec;
    for (let k = 0; k < 2; k++) for (let r = 0; r < FRAMES; r++) for (let c = 0; c < BINS; c++) { let s = fb[k]; for (let i = 0; i < 4; i++) { const p = r + i * 2 - 3; if (p < 0 || p >= FRAMES) continue; for (let j = 0; j < 4; j++) { const q = c + j * 2 - 3; if (q >= 0 && q < BINS) s += y[(p * BINS + q) * 4] * f[(i * 4 + j) * 2 + k]; } } const at = r * BINS + c; const both = loud[at * 2] + loud[at * 2 + 1] + 1e-9; out[at] += (loud[at * 2 + k] + 5e-10) / both / (1 + Math.exp(-s)); }
    return out;
  };
}

/** How loud every pitch is in one side of one piece, 43 times a second. Fills every other place of `out`, 512 × 1024 × 2, from `side` on. `cut` is what cutPiece gives. */
function loudness(cut, out, side) {
  const fft = createFft(WINDOW); const win = new Float32Array(WINDOW); for (let i = 0; i < WINDOW; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW); const re = new Float32Array(WINDOW); const im = new Float32Array(WINDOW);
  // Two moments go through each transform, one as the real part and one as the imaginary.
  for (let f = 0; f < FRAMES; f += 2) { const a = f * HOP; for (let i = 0; i < WINDOW; i++) { re[i] = cut[a + i] * win[i]; im[i] = cut[a + HOP + i] * win[i]; } fft(re, im); for (let k = 0; k < BINS; k++) { const j = (WINDOW - k) % WINDOW; out[(f * BINS + k) * 2 + side] = Math.hypot(re[k] + re[j], im[k] - im[j]) * 0.5; out[((f + 1) * BINS + k) * 2 + side] = Math.hypot(im[k] + im[j], re[j] - re[k]) * 0.5; } }
}
/** A song is split about ten seconds at a time. Each piece hears a little of its neighbours. Samples are at 44100 a second. */
export const framesOf = (samples) => Math.floor(samples.length / HOP) + 1; export const piecesOf = (samples) => Math.ceil(framesOf(samples) / STEP);
export function cutPiece(samples, piece) { const from = (piece * STEP - EDGE) * HOP - WINDOW / 2; const out = new Float32Array((FRAMES + 3) * HOP); const a = Math.max(0, from); out.set(samples.subarray(a, Math.max(a, Math.min(samples.length, from + out.length))), a - from); return out; }
/** The drums' share of one piece, from 0 to 255 for every pitch at every moment: 448 × 1024. `right` is left out for a song with one channel. */
export function splitPiece(split, left, right = null) { const loud = new Float32Array(FRAMES * BINS * 2); loudness(left, loud, 0); if (right) loudness(right, loud, 1); else for (let i = 0; i < loud.length; i += 2) loud[i + 1] = loud[i]; const y = split(loud); const out = new Uint8Array(STEP * BINS); for (let i = 0; i < out.length; i++) out[i] = Math.round(y[EDGE * BINS + i] * 255); return out; }
/** The pieces of a song put together: a row for every moment, 1024 pitches in each. */
export function joinPieces(samples, pieces) { const rows = framesOf(samples); const out = new Uint8Array(rows * BINS); pieces.forEach((p, i) => out.set(p.subarray(0, Math.min(p.length, (rows - i * STEP) * BINS)), i * STEP * BINS)); return out; }
/**
 * The sound of the drums alone, as the splitter hears them, so you can check its work by ear. sides: one or two channels at 44100 samples a second. shares: what joinPieces gave.
 * The shares stop at 11 kHz. Above that, each moment gets the share of the pitches just below.
 */
export function drumsOnly(sides, shares, progress = () => {}) {
  const n = WINDOW; const fft = createFft(n); const win = new Float32Array(n).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)); const re = new Float32Array(n); const im = new Float32Array(n); const [L, R] = sides; const out = sides.map((x) => new Float32Array(x.length)); const rows = Math.min(framesOf(L), shares.length / BINS); const top = BINS - 256;
  // Left and right go through each transform together, one as the real part and one as the imaginary. Four windows overlap everywhere, and squared they add up to 1.5.
  for (let r = 0; r < rows; r++) {
    const from = r * HOP - n / 2; const at = r * BINS; for (let i = 0; i < n; i++) { re[i] = (L[from + i] || 0) * win[i]; im[i] = R ? (R[from + i] || 0) * win[i] : 0; } fft(re, im);
    let high = 0; for (let k = top; k < BINS; k++) high += shares[at + k]; high /= 256; for (let k = 0; k <= n / 2; k++) { const s = (k < BINS ? shares[at + k] : high) / 255; re[k] *= s; im[k] *= s; if (k && k < n / 2) { re[n - k] *= s; im[n - k] *= s; } }
    fft(im, re); for (let i = Math.max(0, -from); i < n && from + i < L.length; i++) { const w = win[i] / n / 1.5; out[0][from + i] += re[i] * w; if (R) out[1][from + i] += im[i] * w; } if (r % 256 === 0) progress(r / rows);
  }
  return out;
}
