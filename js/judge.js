// The last word on doubtful hits. The ear hears a second or so at a time. This looks at each moment the way a person reads a chart: what's struck with it,
// what comes a sixteenth, an eighth, a beat and a bar before and after, where it falls, and what this drummer does in the rest of the song.
// A small network, trained on songs the ears had never heard, turns all that into how likely each drum is.
import { VOICES } from './drumnet.js';
import { NETS } from './judgenet.js';

const AWAY = [0.25, 1 / 3, 0.5, 1, 2, 4].flatMap((b) => [-b, b]); const NONE = -5; const GROUPS = [[0], [1], [2, 3, 4], [5, 6, 8], [7]]; const chance = (s) => 1 / (1 + Math.exp(-s));
const median = (l) => { if (!l.length) return 0; const s = [...l].sort((a, b) => a - b); return s[s.length >> 1]; };
/**
 * before: the readings by themselves, after: the same once like bars and fills were taken into account, both { voice: [[time, sure, loud], …] }.
 * at: which beat a time falls on. time: the other way round. one: the beat the first bar starts on.
 * Returns { rows, moments }: what's known about each moment, and which reading each voice of it has in `after`.
 */
export function clues(before, after, { at, time, one = 0, per = 4 }) {
  const was = new Map(VOICES.flatMap((v) => before[v].map((x) => [`${v}${x[0]}`, x[1]]))); const all = VOICES.flatMap((v, n) => after[v].filter((x) => x[1] > -4.5).map((x) => ({ n, x }))).sort((a, b) => a.x[0] - b.x[0]); const M = [];
  for (const { n, x } of all) { let m = M.at(-1); if (!m || x[0] - m.t >= 0.03) { m = { t: x[0], of: Array(9).fill(null), raw: Array(9).fill(NONE), sure: Array(9).fill(NONE) }; M.push(m); } if (m.of[n] && m.of[n][1] >= x[1]) continue; m.of[n] = x; m.sure[n] = Math.min(6, x[1]); m.raw[n] = Math.min(6, was.get(`${VOICES[n]}${x[0]}`) ?? x[1]); }
  if (!M.length) return { rows: [], moments: [] };
  for (const m of M) { m.x = at(m.t); m.top = Math.max(...m.sure); m.g = GROUPS.map((g) => Math.max(...g.map((n) => m.sure[n]))); m.p = m.g.map(chance); }
  const first = (t) => { let a = 0; let b = M.length; while (a < b) { const k = (a + b) >> 1; if (M[k].t < t) a = k + 1; else b = k; } return a; }; const near = (t, k) => { let s = NONE; for (let i = first(t - 0.035); i < M.length && M[i].t <= t + 0.035; i++) s = Math.max(s, M[i].g[k]); return s; };
  // What this drummer does: how often each drum comes at all, and how often a cymbal goes with a snare, with a kick and by itself.
  const n = M.length; const often = VOICES.map((_, v) => M.reduce((a, m) => a + chance(m.sure[v]), 0)); const loud = VOICES.map((_, v) => median(M.filter((m) => m.of[v] && m.sure[v] > 1).map((m) => m.of[v][2]))); const usual = median(M.filter((m) => m.top > -1).map((m) => m.top));
  const kinds = [(m) => m.p[1], (m) => m.p[0] * (1 - m.p[1]), (m) => (1 - m.p[0]) * (1 - m.p[1]) * (1 - m.p[2])]; const sums = kinds.map((f) => M.reduce(([a, w], m) => [a + f(m) * m.p[3], w + f(m)], [0, 0.5])); const strong = M.filter((m) => m.top > 0); let k = 0;
  const rows = M.map((m) => {
    const r = [...m.raw.map((s) => s / 3), ...m.sure.map((s) => s / 3)]; for (const d of AWAY) { const t = time(m.x + d); for (let g = 0; g < 4; g++) r.push(near(t, g) / 3); }
    const q = m.x * 4; const s = Math.round(q); r.push(Math.abs(q - s) * 4); const step = ((s % 4) + 4) % 4; const beat = (((Math.floor(s / 4) - one) % per) + per) % per; for (let i = 0; i < 4; i++) r.push(+(step === i)); for (let i = 0; i < 4; i++) r.push(+(beat === i));
    kinds.forEach((f, i) => { const w = f(m); r.push((sums[i][0] - w * m.p[3]) / Math.max(0.5, sums[i][1] - w)); }); VOICES.forEach((_, v) => r.push(((often[v] - chance(m.sure[v])) / Math.max(1, n - 1)) * 3)); r.push(usual / 3); VOICES.forEach((_, v) => r.push(m.of[v] && loud[v] ? Math.max(-2, Math.min(2, m.of[v][2] - loud[v])) : 0));
    while (k < strong.length && strong[k].t < m.t - 0.01) k += 1; const prev = strong[k - 1]; const next = strong[k]?.t < m.t + 0.01 ? strong[k + 1] : strong[k]; r.push(prev ? Math.min(2, m.x - prev.x) : 2, next ? Math.min(2, next.x - m.x) : 2); return r;
  });
  return { rows, moments: M.map((m) => m.of) };
}

let nets = null; const open = () => (nets ||= NETS.map((n) => ({ keep: n.keep, layers: n.layers.map((l) => { const raw = atob(l.w); const w = new Float32Array(l.from * l.to); for (let i = 0; i < l.from; i++) for (let k = 0; k < l.to; k++) w[i * l.to + k] = ((raw.charCodeAt(i * l.to + k) << 24) >> 24) * l.s[i]; return { ...l, w }; }) })));
/** What the networks make of one row of clues: a reading for each voice. */
export function weigh(row) {
  const out = new Float64Array(9); const N = open(); for (const { layers, keep } of N) { let x = row; layers.forEach(({ from, to, w, b }, q) => { const y = Float64Array.from(b); for (let i = 0; i < from; i++) { const v = x[i]; if (v) for (let k = 0; k < to; k++) y[k] += v * w[i * to + k]; } if (q < layers.length - 1) for (let k = 0; k < to; k++) if (y[k] < 0) y[k] = 0; x = y; }); for (let v = 0; v < 9; v++) out[v] += (x[v] + row[9 + v] * keep[v]) / N.length; }
  return out;
}
/** before, after and beat: as for `clues`. Returns `after` with every reading judged again. say: how much the judge counts against the reading it was given. */
export function judge(before, after, beat, { say = 0.75 } = {}) {
  const { rows, moments } = clues(before, after, beat); const now = new Map(); rows.forEach((r, i) => { const w = weigh(r); moments[i].forEach((x, v) => { if (x) now.set(x, say * w[v] + (1 - say) * Math.min(6, x[1])); }); });
  return Object.fromEntries(VOICES.map((v) => [v, after[v].map((x) => [x[0], now.get(x) ?? NONE, x[2]])]));
}
