// The second listener: a small neural network that reads which drum is struck from two pictures, one of the whole song and one of its drums alone.
// It was trained for Ostinato. Its sums are done by conv.wasm.
import { layer, numbers, readWeights } from './drumsplit.js';
import { BANDS, VOICES } from './drumnet.js';

const SIZE = 1200; const up4 = (n) => (n + 3) & ~3; const flat = (s) => s.slice(0, -2).reduce((a, b) => a * b, 1);
/**
 * Gives a function from { X, D, frames } to { sure, pitch }: how sure it is, in log odds, that each voice is struck at each moment (frames × 9),
 * and how high the tom struck there is, in octaves from 100 Hz (frames).
 */
export function createEars(x, file) {
  const { parts, vec } = readWeights(file); const DIL = vec.dil; const PAD = DIL.reduce((a, b) => a + b, 6); const make = (name, bias) => { const { w, shape, scale } = parts[name]; const ci = shape.at(-2); const co = shape.at(-1); return { ci, co: up4(co), w: layer(x, w, flat(shape) || 1, ci, co, scale), b: numbers(x, vec[bias]) }; };
  const C = [0, 1, 2].map((i) => make(`c${i}`, `b${i}`)); const F = make('f', 'fb'); const T = DIL.map((_, i) => make(`t${i}`, `tb${i}`)); const O = make('o', 'ob'); const most = SIZE + 2 * PAD; const room = (n) => x.grab(n * 4 * most); const a = room(64 * C[0].co); const b = room(64 * C[0].co); const y = room(F.co); const z = room(F.co); if (!z) throw new Error('Not enough memory');
  const read = (from, n, X, D) => {
    const v = new Float32Array(x.memory.buffer, a, n * 64 * 2); for (let i = 0; i < n * BANDS; i++) { v[i * 2] = X[from * BANDS + i] * 0.5; v[i * 2 + 1] = D[from * BANDS + i] * 0.5; } let w = 64; let p = a; let q = b;
    for (const l of C) { x.conv(p, n, w, l.ci, q, n, w, l.co, l.w, l.b, 3, 3, 1, 1, 1, 1, 1, 1); x.relu(q, n * w * l.co); x.halve(q, p, n, w, l.co); w /= 2; }
    x.conv(p, n, 1, F.ci, y, n, 1, F.co, F.w, F.b, 1, 1, 1, 1, 1, 1, 0, 0); x.relu(y, n * F.co);
    T.forEach((l, i) => { x.conv(y, n, 1, l.ci, z, n, 1, l.co, l.w, l.b, 3, 1, 1, 1, DIL[i], 1, DIL[i], 0); x.relu(z, n * l.co); x.addto(y, z, n * l.co); }); x.conv(y, n, 1, O.ci, z, n, 1, O.co, O.w, O.b, 1, 1, 1, 1, 1, 1, 0, 0); return new Float32Array(x.memory.buffer, z, n * O.co);
  };
  return ({ X, D, frames }, progress = () => {}) => { const N = VOICES.length; const sure = new Float32Array(frames * N); const pitch = new Float32Array(frames); for (let s = 0; s < frames; s += SIZE) { const from = Math.max(0, s - PAD); const to = Math.min(frames, s + SIZE + PAD); const r = read(from, to - from, X, D); for (let t = s; t < Math.min(frames, s + SIZE); t++) { for (let n = 0; n < N; n++) sure[t * N + n] = r[(t - from) * O.co + n]; pitch[t] = r[(t - from) * O.co + N]; } progress(Math.min(1, (s + SIZE) / frames)); } return { sure, pitch }; };
}
/** Two networks that learned from different drums, listening together: how sure they are is averaged. The first has the say on how high a tom is. */
export function pairEars(one, two, share = 0.6) { return (pic, progress = () => {}) => { const a = one(pic, (p) => progress(p * 0.7)); const b = two(pic, (p) => progress(0.7 + p * 0.3)); return { sure: a.sure.map((v, i) => v * share + b.sure[i] * (1 - share)), pitch: a.pitch }; }; }
