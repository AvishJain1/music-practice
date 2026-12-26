// How fast a song is, and where its bars start. An outline of the music repeats at two thirds, half and double the real tempo as well, and the wrong one turns
// straight eighths into triplets. So each tempo it could be is tried, and two small networks judge what the drums would look like counted that way:
// how often kicks, snares and cymbals come back after a quarter of a beat, a third, a half and so on up to eight beats, and where in the bar each of them falls.
import { PULSE } from './pulsenet.js';

const CYM = ['closed', 'open', 'crash', 'ride']; const TOM = ['high', 'mid', 'low']; const chance = (s) => 1 / (1 + Math.exp(-s));
const LAGS = [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 3 / 2, 2, 3, 4, 6, 8]; const ACROSS = [0, 0.5, 1, 1.5, 2, 3];
/** The song as a few rows of moments, [time, how likely]: kicks, snares, cymbals, toms, crashes and open hats. */
export function rowsOf(found) {
  const row = (names) => { const l = names.flatMap((v) => (found[v] || []).filter((x) => x[1] > -1.5).map((x) => [x[0], chance(x[1])])).sort((a, b) => a[0] - b[0]); const out = []; for (const x of l) { const was = out.at(-1); if (was && x[0] - was[0] < 0.035) { if (x[1] > was[1]) { was[0] = x[0]; was[1] = x[1]; } } else out.push([...x]); } return out; };
  return [row(['kick']), row(['snare']), row(CYM), row(TOM), row(['crash']), row(['open'])];
}
/** How much of `a` is answered in `b` a lag later, from 0 to 1. Times are in beats. */
function answer(a, b, lag, wide) { let s = 0; let n = 1e-6; let j = 0; for (const [x, p] of a) { const at = x + lag; while (j < b.length && b[j][0] < at - wide * 2.5) j += 1; let best = 0; for (let k = j; k < b.length && b[k][0] <= at + wide * 2.5; k++) best = Math.max(best, b[k][1] * Math.exp(-0.5 * ((b[k][0] - at) / wide) ** 2)); s += p * best; n += p; } return s / n; }
const sit = (row, snap) => { let c = 0; let s = 0; let n = 1e-6; for (const [x, p] of row) { const a = x * snap * 2 * Math.PI; c += p * Math.cos(a); s += p * Math.sin(a); n += p; } return Math.hypot(c, s) / n; };
/** What a tempo looks like. rows are in beats, bpm is that tempo, strong is how well the outline repeats at it (0 to 1). */
export function tempoClues(rows, bpm, strong) {
  const wide = (0.016 * bpm) / 60; const o = []; const [k, s, c, t] = rows; const long = Math.max(4, ...rows.map((r) => (r.at(-1)?.[0] ?? 0) - (r[0]?.[0] ?? 0))); for (const r of [k, s, c]) for (const l of LAGS) o.push(answer(r, r, l, wide + l * 0.004)); for (const l of ACROSS) o.push(answer(s, k, l, wide + l * 0.004), answer(k, s, l, wide + l * 0.004));
  for (const r of [k, s, c]) for (const n of [1, 2, 3, 4]) o.push(sit(r, n)); for (const r of [k, s, c, t]) o.push(Math.min(4, r.reduce((a, x) => a + x[1], 0) / long)); const f = Math.log2(bpm / 120); o.push(f, f * f, f * f * f, strong); return o;
}
/** How often each row falls on each sixteenth of the bar, with the beats counted from `one`: 6 rows of 16. */
export function barPicture(rows, per = 4) { const n = per * 4; return rows.map((r) => { const h = Array(n).fill(0); let all = 1e-6; for (const [x, p] of r) { const q = x * 4; const i = Math.round(q); all += p; h[((i % n) + n) % n] += p * Math.max(0, 1 - Math.abs(q - i) * 1.5); } return h.map((v) => (v / all) * 4); }); }
/** The bar picture as it looks when the bar starts `turn` half beats later. */
export const turned = (pic, turn) => pic.flatMap((h) => h.map((_, i) => h[(i + turn * 2) % h.length]));

let ready = null; const open = (net) => net.map((l) => { const b = atob(l.w); const w = new Float32Array(l.from * l.to); for (let i = 0; i < l.from; i++) for (let j = 0; j < l.to; j++) { const v = b.charCodeAt(i * l.to + j); w[i * l.to + j] = (v > 127 ? v - 256 : v) * l.s[i]; } return { ...l, w }; });
const run = (net, x) => { net.forEach((l, k) => { const y = Float32Array.from(l.b); for (let i = 0; i < l.from; i++) if (x[i]) for (let j = 0; j < l.to; j++) y[j] += x[i] * l.w[i * l.to + j]; x = k < net.length - 1 ? y.map((v) => Math.max(0, v)) : y; }); return x[0]; };
const nets = () => (ready ||= { tempo: open(PULSE.tempo), bar: open(PULSE.bar) });
/** How good a tempo is. Only the differences between tempos of one song mean anything. */
export const tempoScore = (clues) => run(nets().tempo, clues);
/** For each half beat of a bar of four, how good it is as the start of the bar. */
export const barScores = (rows) => { const pic = barPicture(rows); return Array.from({ length: 8 }, (_, i) => run(nets().bar, turned(pic, i))); };
/** Every tempo worth trying: the ones the outline repeats at, and their halves, doubles, thirds and quarters. */
export function maybes(tops) { const out = []; for (const [s, bpm] of tops.slice(0, 5)) for (const k of [1, 2, 1 / 2, 3 / 2, 2 / 3, 4 / 3, 3 / 4]) { const b = bpm * k; if (b < 50 || b > 220) continue; if (!out.some((x) => Math.abs(Math.log2(x[1] / b)) < 0.035)) out.push([s, b]); } return out; }
