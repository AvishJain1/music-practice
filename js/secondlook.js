// A second look at a song's hits. The ear judges each hit by itself, but the kit is the same all the way through. So once a whole song has been heard,
// every hit is compared with the others in that song: how a snare here sounds with a hi-hat and without, which tom is which. What's learned is only used
// on that song, and no hit has a say in its own reading.
import { VOICES, BANDS, FPS } from './drumnet.js';

const PARTS = [[-4, -1, 0.5, 0], [0, 2, 1, 0.6], [2, 5, 1, 0.6], [5, 9, 1, 0.6], [9, 14, 1, 0.6]]; // from and to, in frames, then how much the drums and the whole song count
/** Everything struck at about the same moment, as { at, sure (per voice), of: the readings it's made of }. */
export function moments(found, { floor = -3, least = -1.5, width = 0.03 } = {}) {
  const all = VOICES.flatMap((v, n) => (found[v] || []).filter((x) => x[1] > floor).map((x) => ({ n, x }))).sort((a, b) => a.x[0] - b.x[0]); const out = [];
  for (const { n, x } of all) { let e = out.at(-1); if (!e || x[0] - e.at >= width) { e = { at: x[0], top: -9, sure: new Float64Array(VOICES.length).fill(-4), of: [] }; out.push(e); } e.top = Math.max(e.top, x[1]); e.sure[n] = Math.max(e.sure[n], Math.min(5, x[1])); e.of.push([n, x]); }
  return out.filter((e) => e.top > least);
}
/** What each moment looks like: the drums just before it, then as it's struck and while it rings, less what's usual in this song. rows × size. */
function looks(E, { X, D, frames }) {
  const drums = D || X; const cols = []; for (const [a, b, d, s] of PARTS) { if (d) cols.push([drums, a, b, d]); if (s) cols.push([X, a, b, s]); } const size = cols.length * BANDS; const F = new Float32Array(E.length * size);
  E.forEach((e, i) => { const f = Math.round(e.at * FPS); cols.forEach(([P, a, b, w], c) => { for (let q = a; q < b; q++) { const r = Math.max(0, Math.min(frames - 1, f + q)) * BANDS; for (let k = 0; k < BANDS; k++) F[i * size + c * BANDS + k] += (P[r + k] * w) / (b - a); } }); });
  for (let k = 0; k < size; k++) { let m = 0; let v = 0; for (let i = 0; i < E.length; i++) m += F[i * size + k]; m /= E.length; for (let i = 0; i < E.length; i++) v += (F[i * size + k] - m) ** 2; const by = Math.sqrt(v / E.length) + 0.3; for (let i = 0; i < E.length; i++) F[i * size + k] = (F[i * size + k] - m) / by; }
  return { F, size };
}
/** Ridge regression from looks (rows × size) to Y (rows of numbers). What it says of each row comes from all the others, never from that row itself. */
function fromOthers(F, size, Y, ease) {
  const n = Y.length; const N = Y[0].length; const A = new Float64Array(size * size); const row = new Float64Array(size); const Z = new Float32Array(n * size); const W = new Float64Array(N * size); const own = new Float64Array(n); const mean = Array.from({ length: N }, (_, v) => Y.reduce((a, y) => a + y[v], 0) / n);
  for (let i = 0; i < n; i++) { const r = F.subarray(i * size, (i + 1) * size); for (let a = 0; a < size; a++) { const v = r[a]; const o = a * size; for (let b = 0; b <= a; b++) A[o + b] += v * r[b]; } }
  for (let a = 0; a < size; a++) A[a * size + a] += ease * size;
  for (let a = 0; a < size; a++) { const o = a * size; for (let b = 0; b <= a; b++) { const p = b * size; let s = A[o + b]; for (let k = 0; k < b; k++) s -= A[o + k] * A[p + k]; A[o + b] = a === b ? Math.sqrt(s) : s / A[p + b]; } }
  for (let i = 0; i < n; i++) { for (let a = 0; a < size; a++) { const o = a * size; let s = F[i * size + a]; for (let k = 0; k < a; k++) s -= A[o + k] * row[k]; row[a] = s / A[o + a]; } Z.set(row, i * size); for (let a = 0; a < size; a++) { own[i] += row[a] * row[a]; for (let v = 0; v < N; v++) W[v * size + a] += row[a] * (Y[i][v] - mean[v]); } }
  return Y.map((y, i) => mean.map((m, v) => { let p = 0; for (let a = 0; a < size; a++) p += Z[i * size + a] * W[v * size + a]; return m + (p - own[i] * (y[v] - m)) / Math.max(0.03, 1 - own[i]); }));
}
/**
 * found: { voice: [[time, sure, …], …] } from the ear. pic: the pictures it was heard from. Returns found with each reading moved up or down
 * by how the moments that look like it were read. say: how much that counts. ease: how readily two moments count as alike. back: what every reading gets
 * back, as most of them go down.
 */
export function secondLook(found, pic, { say = 1.5, ease = 0.04, few = 12, back = 0.5 } = {}) {
  const E = moments(found); if (E.length < few) return found; const { F, size } = looks(E, pic); const edge = (x, m) => Math.max(-m, Math.min(m, x)); const r2 = (x) => Math.round(x * 100) / 100;
  const lift = fromOthers(F, size, E.map((e) => Array.from(e.sure, (s) => Math.tanh(s))), ease); const more = new Map(); E.forEach((e, i) => { for (const [v, x] of e.of) more.set(x, back + say * edge(lift[i][v], 1.5)); });
  return Object.fromEntries(Object.entries(found).map(([v, l]) => [v, l.map((x) => (more.has(x) ? [x[0], r2(edge(x[1] + more.get(x), 9)), ...x.slice(2)] : x))]));
}
