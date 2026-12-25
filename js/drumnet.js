// The ear for recordings: a picture of the sound, 100 times a second, and a small neural network that reads which drums are struck in it.
// Pure number work, no page. Its weights are in drumears.js.
import { EARS } from './drumears.js';

/** What the network tells apart, in the order of its answers. */
export const VOICES = ['kick', 'snare', 'high', 'mid', 'low', 'closed', 'open', 'crash', 'ride'];
export const FPS = 100;
const LOW = 20; const HIGH = 44; export const BANDS = LOW + HIGH;
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a * (b / a) ** (i / n));
const EDGE = [...steps(38, 500, LOW), ...steps(500, 16000, HIGH).slice(1)];

export function createFft(n) {
  const cos = new Float32Array(n / 2); const sin = new Float32Array(n / 2); for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
  const rev = new Uint32Array(n); for (let i = 1; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let s = 2; s <= n; s *= 2) { const h = s / 2; const k = n / s; for (let i = 0; i < n; i += s) for (let j = 0, w = 0; j < h; j++, w += k) { const a = i + j; const b = a + h; const x = re[b] * cos[w] + im[b] * sin[w]; const y = im[b] * cos[w] - re[b] * sin[w]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
  };
}
/** Triangular bands, each from the middle of the one below to the middle of the one above, as [first bin, weights]. */
function bank(rate, n, lo, hi) {
  const mid = EDGE.slice(0, -1).map((e, i) => Math.sqrt(e * EDGE[i + 1])); mid.unshift(EDGE[0] ** 2 / mid[0]); mid.push(EDGE.at(-1) ** 2 / mid.at(-1)); const out = [];
  for (let b = lo; b < hi; b++) { const [a, m, z] = [mid[b], mid[b + 1], mid[b + 2]]; const w = []; let from = -1; let sum = 0; for (let k = 0; k <= n / 2; k++) { const f = (k * rate) / n; const v = Math.min((f - a) / (m - a), (z - f) / (z - m)); if (v > 0) { if (from < 0) from = k; w.push(v); sum += v; } else if (from >= 0) break; } if (sum < 0.5) out.push([Math.min(n / 2, Math.round((m * n) / rate)), Float32Array.of(1)]); else out.push([from, Float32Array.from(w, (v) => v / sum)]); } return out;
}
/** The picture: frames × 64 bands of loudness, each band measured from its own average, so a dull or thin recording looks like any other. `mean` is what was taken away. */
export function picture(samples, rate, progress = () => {}) {
  const hop = Math.round(rate / FPS); const frames = Math.floor(samples.length / hop); const X = new Float32Array(frames * BANDS); let e = 0; let c = 0; for (let i = 0; i < samples.length; i += 7) { e += samples[i] ** 2; c += 1; } const rms = Math.sqrt(e / Math.max(1, c)) + 1e-9; let done = 0;
  for (const [n, lo, hi] of [[4096, 0, LOW], [1024, LOW, BANDS]]) {
    const fft = createFft(n); const bands = bank(rate, n, lo, hi); const win = new Float32Array(n); for (let i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n); const g = 24 / rms / n; const re = new Float32Array(n); const im = new Float32Array(n); const top = Math.min(n / 2, Math.max(...bands.map(([a, w]) => a + w.length))); const L = new Float32Array(top + 1); const R = new Float32Array(top + 1);
    // Two moments go through each transform, one as the real part and one as the imaginary.
    for (let f = 0; f < frames; f += 2) {
      const a = f * hop - n / 2; const b = a + hop; for (let i = 0; i < n; i++) { re[i] = (samples[a + i] || 0) * win[i]; im[i] = (samples[b + i] || 0) * win[i]; } fft(re, im);
      for (let k = 0; k <= top; k++) { const j = (n - k) % n; L[k] = Math.log1p(Math.hypot(re[k] + re[j], im[k] - im[j]) * 0.5 * g); R[k] = Math.log1p(Math.hypot(im[k] + im[j], re[j] - re[k]) * 0.5 * g); }
      for (let q = 0; q < bands.length; q++) { const [s, w] = bands[q]; let x = 0; let y = 0; for (let k = 0; k < w.length; k++) { x += L[s + k] * w[k]; y += R[s + k] * w[k]; } X[f * BANDS + lo + q] = x; if (f + 1 < frames) X[(f + 1) * BANDS + lo + q] = y; }
      if (!(f % 2000)) progress(done + (f / frames) * 0.5);
    } done += 0.5;
  }
  const mean = new Float32Array(BANDS); for (let i = 0; i < X.length; i++) mean[i % BANDS] += X[i] / frames; for (let i = 0; i < X.length; i++) X[i] -= mean[i % BANDS]; return { X, frames, mean };
}

/**
 * The same picture twice: of the whole song, and of what the splitter says is drums. shares: 43 times a second, 1024 pitches from 0 to 255. Samples are at 44100 a second.
 * Returns { X, D, frames }, each frames × 64.
 */
export function pictures(samples, shares, progress = () => {}) {
  const rate = 44100; const hop = 441; const frames = Math.floor(samples.length / hop); const X = new Float32Array(frames * BANDS); const D = new Float32Array(frames * BANDS); const rows = shares.length / 1024; let e = 0; let c = 0; for (let i = 0; i < samples.length; i += 7) { e += samples[i] ** 2; c += 1; } const rms = Math.sqrt(e / Math.max(1, c)) + 1e-9; let lift = 0; let done = 0;
  // Above 11 kHz the splitter has no say, so the share just below stands for it.
  const top = new Float32Array(rows); for (let r = 0; r < rows; r++) { let s = 0; for (let k = 880; k < 1000; k++) s += shares[r * 1024 + k]; top[r] = s / 120 / 255; }
  for (const [n, lo, hi] of [[4096, 0, LOW], [1024, LOW, BANDS]]) {
    const fft = createFft(n); const bands = bank(rate, n, lo, hi); const win = new Float32Array(n); for (let i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n); const g = 24 / rms / n; const re = new Float32Array(n); const im = new Float32Array(n); const used = Math.min(n / 2, Math.max(...bands.map(([a, w]) => a + w.length))) + 1; const need = n === 4096 ? 1024 : used; const wide = 4096 / n; const cols = 1024 / wide;
    const mags = [new Float32Array(need), new Float32Array(need)]; const share = new Float32Array(need); const hold = n === 4096 ? new Float32Array(frames * used) : null; let all = 0; let drums = 0; const L = new Float32Array(used); const R = new Float32Array(used);
    const at = (r, k) => { let s = 0; const o = r * 1024 + k * wide; for (let i = 0; i < wide; i++) s += shares[o + i]; return s / wide / 255; };
    const sum = (V, f, to) => { for (let q = 0; q < bands.length; q++) { const [s, w] = bands[q]; let x = 0; for (let k = 0; k < w.length; k++) x += V[s + k] * w[k]; to[f * BANDS + lo + q] = x; } };
    for (let f = 0; f < frames; f += 2) {
      const a = f * hop - n / 2; const b = a + hop; for (let i = 0; i < n; i++) { re[i] = (samples[a + i] || 0) * win[i]; im[i] = (samples[b + i] || 0) * win[i]; } fft(re, im);
      for (let k = 0; k < need; k++) { const j = (n - k) % n; mags[0][k] = Math.hypot(re[k] + re[j], im[k] - im[j]) * 0.5; mags[1][k] = Math.hypot(im[k] + im[j], re[j] - re[k]) * 0.5; }
      for (let h = 0; h < 2 && f + h < frames; h++) {
        const p = ((f + h) * hop) / 1024; const r0 = Math.min(rows - 1, Math.floor(p)); const r1 = Math.min(rows - 1, r0 + 1); const w = p - Math.floor(p); const m = mags[h]; const high = top[r0] * (1 - w) + top[r1] * w; for (let k = 0; k < need; k++) share[k] = k < cols ? at(r0, k) * (1 - w) + at(r1, k) * w : high;
        for (let k = 0; k < used; k++) L[k] = Math.log1p(m[k] * g); sum(L, f + h, X);
        if (hold) { for (let k = 0; k < need; k++) { const v = m[k] * share[k]; all += m[k] * m[k]; drums += v * v; if (k < used) hold[(f + h) * used + k] = v; } } else { for (let k = 0; k < used; k++) R[k] = Math.log1p(m[k] * share[k] * g * lift); sum(R, f + h, D); }
      } if (!(f % 2000)) progress(done + (f / frames) * 0.5);
    }
    if (hold) { lift = Math.min(30, Math.sqrt(all / (drums + 1e-9))); for (let f = 0; f < frames; f++) { for (let k = 0; k < used; k++) R[k] = Math.log1p(hold[f * used + k] * g * lift); sum(R, f, D); } } done += 0.5;
  }
  for (const V of [X, D]) { const mean = new Float32Array(BANDS); for (let i = 0; i < V.length; i++) mean[i % BANDS] += V[i] / frames; for (let i = 0; i < V.length; i++) V[i] -= mean[i % BANDS]; } return { X, D, frames };
}

let net = null;
/** Weights are kept as whole numbers from -127 to 127, with one scale for each output. */
function unpack() {
  const s = atob(EARS.data); let at = 0; const out = {}; for (const [name, shape, scale] of EARS.parts) { const n = shape.reduce((a, b) => a * b, 1); const w = new Float32Array(n); const last = shape.at(-1); if (scale) for (let i = 0; i < n; i++) { const v = s.charCodeAt(at + i); w[i] = (v > 127 ? v - 256 : v) * scale[i % last]; } else w.set(shape.values); if (scale) at += n; out[name] = w; } for (const k in EARS.bias) out[k] = Float32Array.from(EARS.bias[k]); return out;
}
/** 3×3 over time and pitch, then keep the louder of each two neighbouring bands. Quiet inputs are skipped, which saves half the work. */
function fold(x, T, F, A, B, w, bias) {
  const G = F / 2; const out = new Float32Array(T * G * B); const acc = new Float32Array(F * B);
  for (let t = 0; t < T; t++) {
    for (let f = 0; f < F; f++) acc.set(bias, f * B);
    for (let dt = 0; dt < 3; dt++) { const u = t + dt - 1; if (u < 0 || u >= T) continue; for (let f = 0; f < F; f++) for (let a = 0; a < A; a++) { const v = x[(u * F + f) * A + a]; if (v === 0) continue; for (let df = 0; df < 3; df++) { const g = f - df + 1; if (g < 0 || g >= F) continue; const o = g * B; const k = ((dt * 3 + df) * A + a) * B; for (let b = 0; b < B; b++) acc[o + b] += v * w[k + b]; } } }
    const o = t * G * B; for (let g = 0; g < G; g++) for (let b = 0; b < B; b++) { const v = Math.max(acc[g * 2 * B + b], acc[(g * 2 + 1) * B + b]); if (v > 0) out[o + g * B + b] = v; }
  } return out;
}
const DIL = [1, 2, 4, 8, 16]; const EDGE_T = 36;
function read(x, T) {
  const [c1, c2, c3] = [net.b0.length, net.b1.length, net.b2.length]; const D = net.fb.length; const N = net.ob.length; let h = fold(x, T, 64, 1, c1, net.c0, net.b0); h = fold(h, T, 32, c1, c2, net.c1, net.b1); h = fold(h, T, 16, c2, c3, net.c2, net.b2); const I = 8 * c3; let y = new Float32Array(T * D);
  for (let t = 0; t < T; t++) { const o = t * D; for (let d = 0; d < D; d++) y[o + d] = net.fb[d]; for (let i = 0; i < I; i++) { const v = h[t * I + i]; if (v === 0) continue; const k = i * D; for (let d = 0; d < D; d++) y[o + d] += v * net.f[k + d]; } for (let d = 0; d < D; d++) if (y[o + d] < 0) y[o + d] = 0; }
  const acc = new Float32Array(D); DIL.forEach((step, q) => { const w = net[`t${q}`]; const b = net[`tb${q}`]; const z = new Float32Array(y); for (let t = 0; t < T; t++) { acc.set(b); for (let k = 0; k < 3; k++) { const u = t + (k - 1) * step; if (u < 0 || u >= T) continue; for (let i = 0; i < D; i++) { const v = y[u * D + i]; if (v === 0) continue; const j = (k * D + i) * D; for (let d = 0; d < D; d++) acc[d] += v * w[j + d]; } } const o = t * D; for (let d = 0; d < D; d++) if (acc[d] > 0) z[o + d] += acc[d]; } y = z; });
  const out = new Float32Array(T * N); for (let t = 0; t < T; t++) { const o = t * N; for (let n = 0; n < N; n++) out[o + n] = net.ob[n]; for (let i = 0; i < D; i++) { const v = y[t * D + i]; if (v !== 0) for (let n = 0; n < N; n++) out[o + n] += v * net.o[i * N + n]; } } return out;
}
/** How sure it is, in log odds, that each voice is struck at each moment: frames × 9. A long song goes through in pieces that overlap. */
export function listen({ X, frames }, progress = () => {}) {
  net ||= unpack(); const N = VOICES.length; const out = new Float32Array(frames * N); const size = 1200;
  for (let a = 0; a < frames; a += size) { const from = Math.max(0, a - EDGE_T); const to = Math.min(frames, a + size + EDGE_T); const x = new Float32Array((to - from) * BANDS); for (let i = 0; i < x.length; i++) x[i] = X[from * BANDS + i] * 0.5; const z = read(x, to - from); out.set(z.subarray((a - from) * N, (Math.min(frames, a + size) - from) * N), a * N); progress(Math.min(1, (a + size) / frames)); } return out;
}
