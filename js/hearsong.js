// Listens to a whole recording and writes a drum chart for it: possible hits, which drum or cymbal each one is, the beat, bars, and snapping.
// Pure logic, no page. The chart has the same shape as the ones in kit.js, so drill.js marks it like any other pattern.
import { rowsOf, tempoClues, tempoScore, maybes, barScores } from './pulse.js';
import { TICKS, settleBeats, divide } from './grid.js';
import { VOICES, FPS, BANDS, picture, pictures, listen } from './drumnet.js';
import { secondLook } from './secondlook.js';
import { judge } from './judge.js';

const median = (l) => { if (!l.length) return 0; const s = [...l].sort((a, b) => a - b); return s[s.length >> 1]; };
const share = (l, p) => { const s = Float32Array.from(l).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * p))] || 0; };
/** The three families a keyboard can play, with the limb that usually plays each. A kit tells every pad apart. */
export const FAMILY = { kick: 'kick', snare: 'snare', high: 'snare', mid: 'snare', low: 'snare', closed: 'hat', open: 'hat', pedal: 'hat', crash: 'hat', ride: 'hat' };
export const LIMB = { kick: 'K', snare: 'L', hat: 'R' };
/** The pads of a kit as you'd see them sitting down, left to right. Open and closed hi-hat are one pad. */
export const ROWS = [['hat', 'Hi-hat'], ['crash', 'Crash'], ['snare', 'Snare'], ['high', 'High tom'], ['mid', 'Mid tom'], ['low', 'Floor tom'], ['ride', 'Ride'], ['kick', 'Kick']];
export const padOf = (voice) => (voice === 'closed' || voice === 'open' || voice === 'pedal' ? 'hat' : voice);
/** Songs charted before toms and cymbals were told apart have three lists instead of nine. */
const TOMS = ['high', 'mid', 'low'];
const listsOf = (found) => Object.fromEntries(VOICES.map((v) => [v, found[v] || (v === 'closed' && found.hat) || []]));
/** True for a song charted by the older, less able ear. */
export const isOld = (song) => !!song.found.hat;
/** Which ear charted a song: 3 was the first to have the drums split out for it, and 4 also hears how high each tom is. */
export const EAR = 6; export const isRough = (song) => song.ear < 5 || !song.ear;
/** Ear 5 heard the same hits as 6, but often counted them at two thirds or half the tempo. So a song from then is timed again from what was heard. Returns the old tempo if it changed. */
export function retime(song) { if (song.ear !== 5) return 0; const was = song.bpm; song.ear = EAR; const b = findPulse(song); song.others = b.others; if (Math.abs(b.bpm / was - 1) < 0.03) return 0; song.bpm = b.bpm; song.beats = b.beats; song.set.first = null; song.others = [...new Set([was, ...b.others])].slice(0, 3); return was; }
/** How a chart is made until you change it. */
export const newSet = () => ({ sensitivity: 50, gap: 50, snap: 0, off: [], first: null, per: 4 });
/** "03 - My_Song (live).mp3" as a title. */
export const titleOf = (file) => file.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_/g, ' ').replace(/^\s*\d{1,3}\s*[-.)]\s*/, '').replace(/\s+/g, ' ').trim() || 'Untitled song';
/** The bands that say how hard each voice was hit. */
const LOUD = { kick: [0, 9], snare: [12, 40], high: [6, 20], mid: [5, 18], low: [2, 14], closed: [44, 62], open: [44, 62], crash: [40, 62], ride: [40, 62] };
/** Every peak in how sure the network is, as [frame, sureness, frame with its fraction]. Two on one drum are never closer than 40 ms. */
export function peaksOf(z, n, frames, least = -4) {
  const at = (i) => z[i * VOICES.length + n]; const all = []; for (let i = 0; i < frames; i++) { const v = at(i); if (v < least) continue; const p = i ? at(i - 1) : -20; const q = i + 1 < frames ? at(i + 1) : -20; if (v < p || v <= q) continue; const bend = p - 2 * v + q; all.push([i, v, i + (bend ? (0.5 * (p - q)) / bend : 0)]); }
  const kept = []; for (const x of [...all].sort((a, b) => b[1] - a[1])) { let ok = true; for (let k = -3; k <= 3 && ok; k++) if (kept[x[0] + k]) ok = false; if (ok) kept[x[0]] = x; } return kept.filter(Boolean);
}

/**
 * samples: one channel. Returns { length, found, env, fps, lead }: everything needed to make a chart, small enough to keep.
 * drums: { shares, read } when the drums have been split out (see drumsplit.js and listener.js). Without it, the older ear hears the whole song at once.
 * found has, for each voice, every moment that might be a hit as [seconds, sureness in log odds, loudness]. Toms also have how high they are, in octaves from 100 Hz.
 */
export function hearSong(samples, rate, progress = () => {}, drums = null) {
  const pic = drums ? pictures(samples, drums.shares, (p) => progress(p * 0.5)) : picture(samples, rate, (p) => progress(p * 0.3)); const { frames } = pic; const X = pic.D || pic.X; const read = drums ? drums.read(pic, (p) => progress(0.5 + p * 0.5)) : { sure: listen(pic, (p) => progress(0.3 + p * 0.7)) }; const z = read.sure; const N = VOICES.length; const r2 = (v) => Math.round(v * 100) / 100; const hop = Math.round(rate / FPS) / rate;
  const env = new Float32Array(frames); for (let i = 2; i < frames; i++) { let s = 0; for (let b = 0; b < BANDS; b++) { const d = X[i * BANDS + b] - X[(i - 2) * BANDS + b]; if (d > 0) s += d; } env[i] = s; } const top = share(env, 0.99) || 1; for (let i = 0; i < frames; i++) env[i] = Math.min(1.2, env[i] / top) * 0.3;
  const found = {}; VOICES.forEach((v, n) => { const [lo, hi] = LOUD[v]; found[v] = peaksOf(z, n, frames).map(([i, s, f]) => { let loud = 0; for (let b = lo; b < hi; b++) { let m = -9; for (let k = 0; k < 4; k++) m = Math.max(m, X[Math.min(frames - 1, i + k) * BANDS + b]); loud += m / (hi - lo); } const p = 1 / (1 + Math.exp(-s)); for (let q = -2; q <= 2; q++) if (env[i + q] !== undefined) env[i + q] += p * (FAMILY[v] === 'hat' ? 0.4 : 1) * (1 - Math.abs(q) / 3); const x = [Math.max(0, Math.round(f * hop * 1e4) / 1e4), r2(Math.min(9, s)), r2(loud)]; if (read.pitch && TOMS.includes(v)) x.push(r2(read.pitch[i])); return x; }); });
  return { length: samples.length / rate, found: drums ? secondLook(found, pic) : found, env: env.map(r2), fps: 1 / hop, lead: 0, ear: drums ? EAR : 2 };
}

/** How well times sit on a grid of `snap` steps a beat: 1 is exactly, 0 is no better than chance. */
export function fitOf(times, beats, snap = 4) { if (times.length < 4) return 0; const g = times.map((t) => { const x = toBeat(beats, t) * snap; return x - Math.round(x); }); const m = median(g); return 1 - g.reduce((a, d) => a + Math.abs(d - m - Math.round(d - m)), 0) / g.length / 0.25; }

/** The likeliest tempos, 60 to 200, best first, as [score, bpm], from how the outline repeats. */
export function findTempos(env, fps) {
  const m = env.reduce((a, b) => a + b, 0) / Math.max(1, env.length); const x = Float32Array.from(env, (v) => v - m); const at = new Map(); const ac = (lag) => { const i = Math.round(lag); if (!at.has(i)) { let s = 0; for (let k = 0; k + i < x.length; k++) s += x[k] * x[k + i]; at.set(i, s / Math.max(1, x.length - i)); } return at.get(i); };
  const soft = (lag) => { const i = Math.floor(lag); const f = lag - i; return ac(i) * (1 - f) + ac(i + 1) * f; }; const all = []; for (let bpm = 60; bpm <= 200; bpm += 0.5) { const lag = (60 * fps) / bpm; all.push([lag * 4 > x.length ? 0 : (soft(lag) + 0.7 * soft(lag * 2) + 0.7 * soft(lag * 4) + 0.2 * soft(lag / 2)) * Math.exp(-0.5 * (Math.log2(bpm / 112) / 0.75) ** 2), bpm]); }
  const tops = all.filter(([s], i) => s > 0 && s >= (all[i - 1]?.[0] ?? 0) && s > (all[i + 1]?.[0] ?? 0)).sort((a, b) => b[0] - a[0]); return tops.length ? tops.slice(0, 6) : [[0, 120]];
}
/** Where each beat falls, in seconds, near `bpm` but free to follow a band that speeds up or slows down. */
export function findBeats({ env, fps, lead = 0, length = env.length / fps }, bpm) {
  const gap = (60 * fps) / bpm; const n = env.length; const even = (from, step) => { const l = []; for (let t = from; t < length + step; t += step) l.push(t); return l; }; if (n < gap * 3) return { bpm, beats: even(0, 60 / bpm) }; const sd = Math.sqrt(env.reduce((a, b) => a + b * b, 0) / n) || 1; const score = new Float32Array(n); const from = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) { let best = 0; let who = -1; for (let j = Math.max(0, Math.round(i - gap * 1.6)); j <= i - gap * 0.6; j++) { const v = score[j] - 160 * Math.log((i - j) / gap) ** 2; if (v > best) { best = v; who = j; } } score[i] = env[i] / sd + best; from[i] = who; }
  let i = n - 1; for (let k = Math.max(0, Math.floor(n - gap * 1.2)); k < n; k++) if (score[k] > score[i]) i = k; const raw = []; while (i >= 0) { raw.unshift(i / fps + lead); i = from[i]; }
  // Smooth the wobble of single beats: each one sits on the line through its neighbours.
  const smooth = raw.map((_, k) => { const a = Math.max(0, k - 8); const b = Math.min(raw.length, k + 9); const l = raw.slice(a, b); const mx = (a + b - 1) / 2; const my = l.reduce((p, q) => p + q, 0) / l.length; let u = 0; let d = 0; l.forEach((v, q) => { u += (a + q - mx) * (v - my); d += (a + q - mx) ** 2; }); return d ? my + (u / d) * (k - mx) : raw[k]; });
  if (smooth.length < 3) return { bpm, beats: even(0, 60 / bpm) }; const step = (smooth.at(-1) - smooth[0]) / (smooth.length - 1); const head = (smooth[Math.min(8, smooth.length - 1)] - smooth[0]) / Math.min(8, smooth.length - 1); while (smooth[0] > head * 0.5) smooth.unshift(smooth[0] - head); while (smooth.at(-1) < length) smooth.push(smooth.at(-1) + step); return { bpm: Math.round((60 / step) * 10) / 10, beats: smooth };
}
const clearOf = ({ found }) => ['kick', 'snare', 'high', 'mid', 'low'].flatMap((v) => found[v] || []).filter(([, s]) => s > 0.5).map(([t]) => t);
/** The tempo and beats of a song from hearSong, and `others`: the next likeliest tempos, best first. Each tempo it could be is judged by what the drums would look like counted that way. */
export function findPulse(song) {
  const tops = findTempos(song.env, song.fps); const rows = rowsOf(song.found); if (rows.slice(0, 3).reduce((a, r) => a + r.length, 0) < 12) return { ...findBeats(song, tops[0][1]), others: [] };
  const all = maybes(tops).map(([s, bpm]) => { const b = findBeats(song, bpm); return { ...b, v: tempoScore(tempoClues(rows.map((r) => r.map(([t, p]) => [toBeat(b.beats, t), p])), b.bpm, s / (tops[0][0] || 1))) }; }).sort((a, b) => b.v - a.v); const near = (a, b) => Math.abs(a.bpm / b.bpm - 1) < 0.03;
  return { bpm: all[0].bpm, beats: all[0].beats, others: all.filter((x, i) => i && !all.slice(0, i).some((y) => near(x, y))).slice(0, 3).map((x) => x.bpm) };
}
export const toBeat = (beats, t) => { let a = 0; let b = beats.length - 1; if (t <= beats[0]) return (t - beats[0]) / (beats[1] - beats[0]); while (b - a > 1) { const m = (a + b) >> 1; if (beats[m] <= t) a = m; else b = m; } return a + (t - beats[a]) / (beats[b] - beats[a]); };
export const toTime = (beats, x) => { const i = Math.max(0, Math.min(beats.length - 2, Math.floor(x))); return beats[i] + (x - i) * (beats[i + 1] - beats[i]); };

/** How often drummers put each voice on each sixteenth of a bar of four, in log odds. Counted from the training drummers in the Expanded Groove MIDI Dataset, every style weighing the same. */
export const USUAL = [
  [0.8, -4.1, -2.1, -1.5, -0.7, -2.3, -1.3, -2.6, -0, -2.6, -1.7, -1.6, -0.7, -2.2, -1.9, -2.4],
  [-2, -1.6, -1.1, -1.6, -0.2, -1.4, -1.1, -1.2, -1.3, -1.2, -1.1, -1.3, -0.2, -1.3, -0.8, -1],
  [-4, -4.1, -4, -4.3, -3.8, -3.7, -3.3, -3.9, -3.4, -3.3, -3.1, -3, -3.1, -3.2, -3.2, -3.6],
  [-4.5, -5.2, -4.4, -5.2, -4.4, -4.8, -4.2, -4.2, -4.4, -4.7, -4, -4.2, -3.8, -3.8, -3.7, -4.6],
  [-3.5, -4.2, -3.7, -4.5, -3.3, -4.4, -3.7, -4.5, -3.4, -4, -3.5, -3.7, -2.7, -3.4, -2.4, -3],
  [-0.7, -2, -0.8, -2.3, -0.7, -1.9, -0.6, -2.1, -0.5, -1.9, -0.8, -2.5, -0.9, -2.2, -1.1, -2.5],
  [-2.6, -4.8, -1.9, -3.8, -2.4, -4.6, -2.4, -3.9, -2.6, -4.8, -2, -3.7, -2.4, -4.4, -2, -3.2],
  [-2.2, -5, -4.4, -5.5, -4.8, -5.2, -4.6, -5.5, -4.5, -5.5, -5.2, -5.5, -4.2, -5.2, -4.6, -4.3],
  [-1.4, -3.6, -2, -2.7, -1.5, -2.8, -1.9, -2.5, -1.7, -2.8, -2, -3, -1.6, -3.2, -2.1, -2.8],
];
/**
 * Drum parts repeat, and they repeat in the ways drummers usually play. So a doubtful hit is compared with the same spot in the bars most like
 * its own, wherever they are in the song, and with where that drum usually falls. A clear hit, or a clear gap, keeps its own verdict.
 * lists: { voice: [[seconds, sureness, loudness]] }. one: the beat the first bar starts on. Returns the same with the sureness changed.
 */
export function compare(lists, beats, { per = 4, one = 0, like = 0.25, usual = 0.2, sub = 4 } = {}) {
  const W = per * sub; const bars = Math.ceil((beats.length + per) / per); const place = {}; const map = VOICES.map(() => new Float32Array(bars * W).fill(-4));
  VOICES.forEach((v, n) => { place[v] = lists[v].map(([t, s]) => { const x = (toBeat(beats, t) - one + per) * sub; const k = Math.round(x); const ok = Math.abs(x - k) < 0.34 && k >= 0 && k < bars * W; if (ok) map[n][k] = Math.max(map[n][k], Math.min(3, s)); return ok ? k : -1; }); });
  // How alike two bars are: how often they agree, spot by spot and drum by drum, about what's struck.
  const on = map.map((m) => m.map((s) => (s > -1 ? 1 / (1 + Math.exp(-s)) : 0))); const size = new Float32Array(bars); for (let b = 0; b < bars; b++) for (const m of on) for (let i = 0; i < W; i++) size[b] += m[b * W + i];
  const near = Array.from({ length: bars }, (_, a) => { if (size[a] < 1) return []; const l = []; for (let b = Math.max(0, a - 48); b < Math.min(bars, a + 49); b++) { if (a === b || size[b] < 1) continue; let both = 0; for (const m of on) for (let i = 0; i < W; i++) both += Math.min(m[a * W + i], m[b * W + i]); l.push([both / (size[a] + size[b] - both) + (Math.abs(a - b) < 5 ? 0.05 : 0), b]); } return l.sort((p, q) => q[0] - p[0]).slice(0, 8).filter(([s]) => s > 0.35); });
  return Object.fromEntries(VOICES.map((v, n) => [v, lists[v].map(([t, s, loud], i) => {
    const k = place[v][i]; let out = s; const bar = k < 0 ? Math.max(0, Math.min(bars - 1, Math.floor((toBeat(beats, t) - one + per) / per))) : Math.floor(k / W); const l = near[bar];
    if (l.length > 1) { let sum = 0; let w = 0; for (const [a, b] of l) { sum += a * (k < 0 ? -2 : map[n][b * W + (k % W)]); w += a; } const pull = like * Math.min(1, l.length / 4); out = s * (1 - pull) + (sum / w) * pull; }
    if (usual && per === 4 && sub === 4 && k >= 0) { const u = USUAL[n]; const q = k % 8; out += usual * ((u[q] + u[q + 8]) / 2 - MEAN[n]); } return [t, out, loud];
  })]));
}
const MEAN = USUAL.map((u) => u.reduce((a, b) => a + b, 0) / u.length);
/**
 * High, mid and floor only mean something next to the other toms of the same kit. So the toms of a song are sorted together: each named drum has one
 * pitch in the whole song, and every hit goes to the drum that suits both its own pitch and what it sounded like by itself.
 * votes: how much the ear's own guess counts. width: how far a drum's pitch wavers, in octaves. cost: how much better the sorting must get to be worth one more drum.
 */
export function sortToms(lists, { votes = 0.5, width = 0.06, cost = 5, apart = 0.12, most = 5, top = 10 } = {}) {
  const even = (s) => 1 / (1 + Math.exp(-s)); const all = TOMS.flatMap((v) => lists[v].map((x) => ({ v, x }))).sort((a, b) => a.x[0] - b.x[0]); if (!all.length || all[0].x.length < 4) return pool(lists);
  // One event for each strike, with what each name had going for it. Two toms struck together are left as they are.
  const E = []; const out = { ...lists, high: [], mid: [], low: [] }; for (let i = 0; i < all.length;) {
    const g = [all[i]]; i += 1; while (all[i] && all[i].x[0] - g[0].x[0] < 0.03) { g.push(all[i]); i += 1; } const by = {}; for (const q of g) if (!by[q.v] || q.x[1] > by[q.v][1]) by[q.v] = q.x; const l = TOMS.filter((v) => by[v]).sort((a, b) => by[b][1] - by[a][1]);
    if (l.length > 1 && by[l[1]][1] > 1.5) { for (const v of l) out[v].push(by[v].slice(0, 3)); continue; }
    const first = by[l[0]]; const miss = Math.max(1e-4, l.reduce((a, v) => a * (1 - even(by[v][1])), 1)); const sure = Math.max(first[1], Math.log((1 - miss) / miss)); const z = TOMS.map((v) => Math.max(-4, by[v]?.[1] ?? -4) * votes); const sum = Math.log(z.reduce((a, b) => a + Math.exp(b), 0)); E.push({ top: first, sure, pitch: first[3], w: even(first[1]), z: z.map((v) => v - sum) });
  }
  const clear = E.filter((e) => e.w > 0.3); const weight = clear.reduce((a, e) => a + e.w, 0); const fit = (e, k, at) => e.z[k] - Math.min(most, ((e.pitch - at) / width) ** 2 / 2); let best = null;
  for (const set of [[0], [1], [2], [0, 1], [0, 2], [1, 2], [0, 1, 2]]) {
    const start = [0.45, 0.1, -0.35]; let at = set.map((k) => { let a = start[k] * 0.3; let w = 0.3; for (const e of clear) { const q = e.w * Math.exp(e.z[k]); a += e.pitch * q; w += q; } return a / w; }); let good = 0;
    for (let n = 0; n < 10; n++) { good = 0; const sums = at.map((m) => [m * 0.3, 0.3]); for (const e of clear) { const r = set.map((k, i) => fit(e, k, at[i])); const m = Math.max(...r); const total = r.reduce((a, b) => a + Math.exp(b - m), 0); good += e.w * (m + Math.log(total)); r.forEach((q, i) => { const g = (e.w * Math.exp(q - m)) / total; sums[i][0] += e.pitch * g; sums[i][1] += g; }); } at = sums.map(([a, w]) => a / w); }
    if (at.some((m, i) => i && at[i - 1] - m < apart)) continue; good -= (cost * set.length + (set[0] === 1 ? top : 0)) * Math.log(1 + weight); if (!best || good > best.good) best = { good, set, at };
  }
  for (const e of E) { const r = best ? best.set.map((k, i) => fit(e, k, best.at[i])) : e.z; const k = r.indexOf(Math.max(...r)); out[TOMS[best ? best.set[k] : k]].push([e.top[0], e.sure, e.top[2]]); } for (const v of TOMS) out[v].sort((a, b) => a[0] - b[0]); return out;
}
/**
 * When the ear is torn between two toms, each looks doubtful by itself, though it's sure enough that a tom was hit. So the evidence is added up and given to
 * the likelier one.
 */
export function pool(lists) {
  const g = ['high', 'mid', 'low']; const out = { ...lists }; const even = (s) => 1 / (1 + Math.exp(-s));
  const all = g.flatMap((v) => lists[v].map((x) => ({ v, x }))).sort((a, b) => a.x[0] - b.x[0]); const gain = new Map(); for (let i = 0; i < all.length; i++) { let miss = 1; const near = new Map(); let top = true; for (const d of [-1, 1]) for (let k = i + d; all[k] && Math.abs(all[k].x[0] - all[i].x[0]) < 0.03; k += d) { if (all[k].v === all[i].v) continue; if (all[k].x[1] > all[i].x[1] || (all[k].x[1] === all[i].x[1] && k < i)) { top = false; break; } near.set(all[k].v, Math.max(near.get(all[k].v) ?? -9, all[k].x[1])); } if (!top || !near.size) continue; const p = even(all[i].x[1]); miss = 1 - p; for (const s of near.values()) miss *= 1 - even(s); miss = Math.max(miss, 1e-4); gain.set(all[i].x, Math.max(all[i].x[1], Math.log((1 - miss) / miss))); } for (const v of g) out[v] = lists[v].map((x) => (gain.has(x) ? [x[0], gain.get(x), x[2]] : x)); return out;
}
/**
 * A drummer keeps time on the hi-hat or on the ride and stays there for a while. So where one of the two is struck and it's hard to say which,
 * the strikes around it decide.
 */
export function settle(lists, { stay = 1.2, span = 3 } = {}) {
  const even = (s) => 1 / (1 + Math.exp(-s)); const out = { ...lists };
  const all = ['closed', 'ride'].flatMap((v) => lists[v].map((x) => ({ v, x }))).sort((a, b) => a.x[0] - b.x[0]); const at = []; for (const { v, x } of all) { let e = at.at(-1); if (!e || x[0] - e.t > 0.03 || e[v]) { e = { t: x[0], closed: null, ride: null }; at.push(e); } e[v] = x; }
  const val = (e, v) => (e[v] ? Math.max(-4, Math.min(4, e[v][1])) : -4); for (const e of at) { e.d = val(e, 'closed') - val(e, 'ride'); e.w = even(Math.max(val(e, 'closed'), val(e, 'ride'))); } const swap = new Map(); let from = 0;
  for (let i = 0; i < at.length; i++) { const e = at[i]; while (at[from].t < e.t - span) from += 1; let s = 0; let w = 1; for (let k = from; k < at.length && at[k].t <= e.t + span; k++) if (k !== i) { s += at[k].d * at[k].w; w += at[k].w; } const lean = (stay * s) / w; if (Math.sign(e.d + lean) === Math.sign(e.d) || Math.abs(e.d) > 6) continue; const [win, lose] = e.d > 0 ? ['ride', 'closed'] : ['closed', 'ride']; const big = Math.max(val(e, 'closed'), val(e, 'ride')); if (e[win]) swap.set(e[win], big); else swap.set(e[lose], null); if (e[win]) swap.set(e[lose], -4); }
  for (const v of ['closed', 'ride']) { const o = v === 'closed' ? 'ride' : 'closed'; out[v] = [...lists[v].filter((x) => swap.get(x) !== null).map((x) => (swap.has(x) ? [x[0], swap.get(x), x[2]] : x)), ...lists[o].filter((x) => swap.get(x) === null)].sort((a, b) => a[0] - b[0]); }
  return out;
}
const HANDS = ['snare', ...TOMS]; const chance = (s) => 1 / (1 + Math.exp(-s));
/**
 * When the ear is torn between a snare and a tom, each looks doubtful by itself, though it's sure that something was struck. So the likeliest one gets
 * the evidence for all of them.
 */
export function oneOf(lists) {
  const all = HANDS.flatMap((v) => lists[v].map((x) => ({ v, x }))).sort((a, b) => a.x[0] - b.x[0]); const out = { ...lists }; for (const v of HANDS) out[v] = [];
  for (let i = 0; i < all.length;) { const g = [all[i]]; i += 1; while (all[i] && all[i].x[0] - g[0].x[0] < 0.03) { g.push(all[i]); i += 1; } const miss = Math.max(1e-4, g.reduce((a, { x }) => a * (1 - chance(x[1])), 1)); const top = g.reduce((a, b) => (b.x[1] > a.x[1] ? b : a)); for (const e of g) out[e.v].push(e === top ? [e.x[0], Math.max(e.x[1], Math.log((1 - miss) / miss)), ...e.x.slice(2)] : e.x); }
  return out;
}
/**
 * In a fill the hits come evenly, often every other one softer. So a doubtful snare or tom counts for more when it's in line with three others, a sixteenth,
 * a triplet or something quicker apart, or halfway between two loud ones that keep going. Fills are also the bars least like the rest, so what `compare` took from such a hit is half given back.
 * lists: after compare. was: before it.
 */
export function evenRuns(lists, was, beats, { up = 2.5, from = 0.45, low = -2, soft = 0.9 } = {}) {
  // One event for each moment something is struck. Kicks help a run along, but not as much.
  const ev = []; for (const { v, x } of ['kick', ...HANDS].flatMap((k) => was[k].map((y) => ({ v: k, x: y }))).sort((a, b) => a.x[0] - b.x[0])) { const p = chance(x[1]) * (v === 'kick' ? 0.6 : 1); const e = ev.at(-1); if (e && x[0] - e.t < 0.025) e.p = Math.max(e.p, p); else ev.push({ t: x[0], p, up: 0 }); }
  const first = (t) => { let a = 0; let b = ev.length; while (a < b) { const m = (a + b) >> 1; if (ev[m].t < t) a = m + 1; else b = m; } return a; }; const most = (t, w, k) => { let m = 0; for (let i = first(t - w); i < ev.length && ev[i].t <= t + w; i++) m = Math.max(m, ev[i][k]); return m; };
  for (const e of ev) { const i = Math.max(0, Math.min(beats.length - 2, Math.floor(toBeat(beats, e.t)))); let best = 0; for (const n of [4, 3, 6, 8]) { const gap = (beats[i + 1] - beats[i]) / n; if (gap < 0.045 || gap > 0.24) continue; const q = [-3, -2, -1, 1, 2, 3].map((k) => most(e.t + k * gap, Math.min(0.03, gap * 0.22), 'p')); for (let k = 0; k < 4; k++) best = Math.max(best, Math.cbrt(q[k] * q[k + 1] * q[k + 2])); best = Math.max(best, soft * Math.cbrt(q[2] * q[3] * Math.max(q[0], q[5]))); } e.up = (up * Math.max(0, best - from)) / (1 - from); }
  const out = { ...lists }; for (const v of HANDS) { const before = new Map(was[v].map((x) => [x[0], x[1]])); out[v] = lists[v].map((x) => { const s = before.get(x[0]) ?? x[1]; const more = s > low ? most(x[0], 0.026, 'up') : 0; return more ? [x[0], Math.max(x[1], (s + x[1]) / 2) + more, ...x.slice(2)] : x; }); } return out;
}
/** Two hands can't play three things at once, and nobody strikes a hi-hat open and closed together. Where the ear heard that, the surer one stays. A snare's own ring can sound like a tom, so a doubtful tom on a clear snare goes. */
export function playable(picked) {
  const all = VOICES.flatMap((v) => picked[v].map((x) => ({ v, x }))).sort((a, b) => a.x[0] - b.x[0]); const drop = new Set(); const pairs = [['closed', 'open'], ['closed', 'ride'], ['open', 'ride'], ['crash', 'ride'], ['high', 'mid'], ['mid', 'low'], ['high', 'low'], ['crash', 'open'], ['crash', 'closed']];
  for (let i = 0; i < all.length; i++) { const g = [all[i]]; while (all[i + 1] && all[i + 1].x[0] - g[0].x[0] < 0.028) { i += 1; g.push(all[i]); } if (g.length < 2) continue; for (const [a, b] of pairs) { const p = g.find((q) => q.v === a && !drop.has(q)); const q = g.find((y) => y.v === b && !drop.has(y)); if (p && q) drop.add(p.x[1] >= q.x[1] ? q : p); } const snare = g.find((q) => q.v === 'snare'); if (snare) for (const q of g) if (TOMS.includes(q.v) && q.x[1] < 1.5 && q.x[1] < snare.x[1]) drop.add(q); const hands = g.filter((q) => q.v !== 'kick' && !drop.has(q)).sort((a, b) => b.x[1] - a.x[1]); hands.slice(2).forEach((q) => drop.add(q)); }
  const out = Object.fromEntries(VOICES.map((v) => [v, []])); for (const q of all) if (!drop.has(q)) out[q.v].push(q.x); return out;
}
/** Hits we're sure enough of at this sensitivity (0 to 100), and never two closer than `gap` ms: the surer one stays. */
export function choose(list, sensitivity, gap) {
  const bar = (50 - sensitivity) / 14 - 0.5; const kept = []; const close = (t) => { let a = 0; let b = kept.length; while (a < b) { const m = (a + b) >> 1; if (kept[m][0] < t) a = m + 1; else b = m; } return [a, (kept[a] && kept[a][0] - t < gap / 1000) || (kept[a - 1] && t - kept[a - 1][0] < gap / 1000)]; };
  for (const x of list.filter((y) => y[1] >= bar).sort((a, b) => b[1] - a[1])) { const [i, no] = close(x[0]); if (!no) kept.splice(i, 0, x); } return kept;
}

/** How much surer than even a voice has to be at the middle of the sensitivity slider. */
export const BAR = { kick: -0.85, snare: -1.35, high: -1.1, mid: -0.8, low: -0.2, closed: -0.7, open: -0.7, crash: -1.25, ride: 0.6 };
/** And once each hit has been judged with everything around it. */
export const LAST = { kick: -1, snare: -1.5, high: -1.7, mid: -1.5, low: -1.4, closed: -1, open: -1.35, crash: -1.4, ride: -0.1 };
/** The same as BAR for the older ears. */
const ONCE = { kick: -0.25, snare: -0.15, high: -0.2, mid: -0.2, low: 0.1, closed: -0.4, open: -0.1, crash: -0.35, ride: 0.6 };
const THEN = { kick: 0.25, snare: 0, high: 0, mid: 0, low: -0.25, closed: 0.25, open: 0.25, crash: 0, ride: 0.75 }; const WAS = { kick: -0.5, snare: -0.5, high: 0.5, mid: 0.5, low: 0.5, closed: -0.5, open: 0, crash: 0, ride: 0 };
/** Which half beat of eight a bar of four starts on, from how well every hit fits where drummers usually play. */
export function findOne(picked, beats) {
  const best = Array(8).fill(0); VOICES.forEach((v, n) => { for (const [t, s] of picked[v]) { const x = toBeat(beats, t) * 4; const r = Math.round(x); if (Math.abs(x - r) > 0.3) continue; const w = Math.min(1, 0.4 + s * 0.2); for (let p = 0; p < 8; p++) best[p] += w * (USUAL[n][(((r - p * 2) % 16) + 16) % 16] - MEAN[n]); } }); return best;
}
/** Both ways of finding bar 1 together: what's usual in rock, and the small network. The start is more often on a beat than between two. */
function whereOne(picked, found, beats) { const even = (l) => { const u = l.reduce((a, b) => a + b, 0) / l.length; const d = Math.sqrt(l.reduce((a, b) => a + (b - u) ** 2, 0) / l.length) || 1; return l.map((v) => (v - u) / d); }; const a = even(findOne(picked, beats)); const b = even(barScores(rowsOf(found).map((r) => r.map(([t, p]) => [toBeat(beats, t), p])))); return a.map((v, i) => v + 1.2 * b[i] - (i % 2) * 0.3); }
/** Where a drum's hits come through very clearly, a doubtful one is probably not a hit, so the bar goes up. */
export const wary = (list, most = 2.5) => { const l = list.map((x) => x[1]).filter((s) => s > 0.5); return l.length > 7 ? 0.6 * Math.max(0, Math.min(most, median(l) - 2)) : 0; };
/** In a recording with no drums, nearly everything heard is doubtful. So if the ear is hardly sure of anything, every bar goes up. A rough recording of real drums is surer than that. */
export const faint = (picked, { from = 0.2, by = 5 } = {}) => { const l = Object.values(picked).flat().map((x) => x[1]); return l.length ? by * Math.max(0, Math.min(1.2, from - median(l))) : 0; };
/**
 * song: what hearSong returned, plus { bpm, beats }. Returns { hits, beats, bpm, bars, grid, first, length, sub }.
 * Each hit has its `voice` (which drum or cymbal), `pad` (the same with the hi-hat as one), and `drum` (its family, for keyboards).
 * `beat` on each hit is its time in the recording counted at a steady `bpm`, which is what drill.js expects. `bar` and `step` follow the band, `sub` steps to a beat.
 * snap: 0 leaves hits where they were heard, 2 is eighths, 3 triplets, 4 sixteenths. per: beats in a bar. first: where the first bar starts, in half beats, or null to work it out. off: pads to leave out.
 */
export function makeChart(song, { sensitivity = 50, gap = 50, snap = 0, off = [], first = null, per = 4, like, usual, habit, toms, fills, doubt } = {}) {
  const { bpm } = song; let { beats } = song; const old = isOld(song); const split = song.ear > 2; const bar = !split ? WAS : song.ear === 3 ? THEN : song.ear === 4 ? ONCE : BAR; const all = listsOf(song.found); const lists = old ? all : split ? sortToms(oneOf(settle(all, habit)), toms) : pool(all); const three = suitSnap(song) === 3; let more = 0; const pick = (l, at = sensitivity, by = bar) => Object.fromEntries(VOICES.map((v) => [v, choose(l[v], at - (old ? 0 : (by[v] + more + (song.ear > 3 ? wary(l[v], by === LAST ? 6 : 2.5) : 0)) * 14 + 7), gap)])); let picked = pick(lists);
  // The grid sits where the hits do.
  const offs = VOICES.flatMap((v) => (FAMILY[v] === 'hat' ? [] : picked[v])).map(([t]) => { const x = toBeat(beats, t) * 4; return (x - Math.round(x)) / 4; }); const nudge = (median(offs) * 60) / bpm; if (Math.abs(nudge) < 0.04) beats = beats.map((b) => b + nudge);
  // Bars start where the kick is and the snare isn't. The beat can also be half a beat out, so both are tried.
  const slots = per * 2; let phase; if (per === 4 && !old) phase = whereOne(picked, song.found, beats); else { phase = Array(slots).fill(0); const add = (p, v) => { phase[((p % slots) + slots) % slots] += v; }; for (const name of ['kick', 'snare']) { const mid = median(picked[name].map((x) => x[2])); for (const [t, , v] of picked[name]) { const x = toBeat(beats, t) * 2; const r = Math.round(x); if (Math.abs(x - r) > 0.25) continue; const w = Math.max(0.2, Math.min(1.6, 1 + 0.3 * (v - mid))); if (name === 'kick') { add(r, w); if (per === 4) add(r + 4, w * 0.5); } else { add(r, -w); if (per === 4) { add(r + 2, w * 0.6); add(r + 6, w * 0.6); } else for (let k = 1; k < per; k++) add(r - k * 2, w * 0.4); } } } }
  const auto = phase.map((v, i) => (i % 2 && (per !== 4 || old) ? v - Math.abs(v) * 0.12 : v)); const start = first === null ? auto.indexOf(Math.max(...auto)) : ((first % slots) + slots) % slots; if (start % 2) { const half = beats.slice(0, -1).map((v, i) => (v + beats[i + 1]) / 2); half.push(beats.at(-1) + (beats.at(-1) - beats.at(-2)) / 2); beats = half; } const one = Math.floor(start / 2);
  // Now that the bars are known, doubtful hits are compared with bars like theirs.
  const alike = compare(lists, beats, { per, one, like, usual, sub: three ? 3 : 4 }); const even = split ? evenRuns(alike, lists, beats, fills) : alike; const last = bar === BAR ? judge(lists, even, { at: (t) => toBeat(beats, t), time: (x) => toTime(beats, x), one, per }) : null; if (last) more = faint(pick(last, 50, LAST), doubt); const again = last ? pick(last, sensitivity, LAST) : pick(even); picked = old ? again : playable(again); const out = [];
  for (const v of VOICES) { const pad = padOf(v); if (off.includes(pad)) continue; const mid = median(picked[v].map((x) => x[2])); for (const [t, sure, l] of picked[v]) { const x = toBeat(beats, t); if (t < 0 || t > song.length) continue; const d = l - mid; out.push({ t, x, part: LIMB[FAMILY[v]], drum: FAMILY[v], voice: v, pad, sure: Math.round(sure * 10) / 10, level: Math.round(Math.max(0.3, Math.min(1, 0.68 + d * 0.5)) * 100) / 100, accent: d > 0.35, graces: '' }); } }
  out.sort((a, b) => a.t - b.t); const sub = snap || (three ? 3 : 4); const written = write(out, beats, bpm, sub, snap); beats = written.beats; if (snap) { const seen = new Set(); written.ticks = written.ticks.filter((q, i) => { const k = `${out[i].voice}${q}`; out[i].t = seen.has(k) ? -1 : Math.max(0, toTime(beats, q / TICKS)); seen.add(k); return out[i].t >= 0; }); out.splice(0, out.length, ...out.filter((h) => h.t >= 0)); } const bars = []; for (let i = one ? one - per : 0; i < beats.length - 1; i += per) bars.push(Math.max(0, toTime(beats, i)));
  // A scrap of silence before the first full bar isn't a bar.
  let skip = one ? 1 : 0; if (one && bars.length > 1 && !out.some((h) => h.t < bars[1] - 0.06)) { bars.shift(); skip = 0; }
  const long = per * TICKS; const from = (skip * per - one) * TICKS; const hits = out.map(({ t, x, ...h }, i) => { const q = written.ticks[i] + from; const at = Math.round(t * 1e4) / 1e4; const bar = Math.floor(q / long); return { ...h, t: at, beat: at * (bpm / 60), len: 1 / sub, bar, step: ((q - bar * long) * sub) / TICKS }; }); const divs = {}; for (const [b, d] of written.divs) if (d !== sub) divs[b - one + skip * per] = d;
  return { hits, beats: (song.length * bpm) / 60, bpm, bars, grid: beats, first: start, per, sub, divs, length: song.length };
}
/** Where each hit is written, and the beats, moved onto what was played. Hits a moment apart count as struck together. */
function write(out, beats, bpm, sub, snap) {
  const together = []; const of = []; for (const h of out) { const g = together.at(-1); const p = 1 / (1 + Math.exp(-h.sure)); if (g && h.t - g.t < 0.03) { g.p = Math.max(g.p, p); g.n += 1; g.x += (h.x - g.x) / g.n; } else together.push({ t: h.t, x: h.x, p, n: 1 }); of.push(together.length - 1); }
  // Snapping tidies, and doesn't lose anything. So a beat where it would put two moments in one place is written in as many parts as it needs instead.
  if (snap) {
    const own = divide(together.map((g) => [g.x, g.p]), bpm, snap === 3 ? 3 : 4); const beatOf = (g) => Math.floor(g.x + 0.07); const at = together.map((g) => (Math.round(g.x * snap) * TICKS) / snap); const full = new Set(); at.forEach((q, i) => { if (i && q === at[i - 1] && together[i].x - together[i - 1].x > Math.max(0.1, (0.045 * bpm) / 60)) { full.add(beatOf(together[i])); full.add(beatOf(together[i - 1])); } });
    const divs = new Map(); together.forEach((g, i) => { const b = beatOf(g); if (full.has(b)) { at[i] = own.ticks[i]; divs.set(b, own.divs.get(b)); } }); return { beats, divs, ticks: of.map((i) => at[i]) };
  }
  const set = settleBeats(beats, together.map((g) => [g.x, g.p]), bpm, sub); const { divs, ticks } = divide(together.map((g) => [toBeat(set, g.t), g.p]), bpm, sub); return { beats: set, divs, ticks: of.map((i) => ticks[i]) };
}
/** The snapping that suits a song: 4 for sixteenths, 3 for a shuffle, or 0 if it wanders. */
export function suitSnap(song) {
  const times = clearOf(song); const four = fitOf(times, song.beats, 4); const three = fitOf(times, song.beats, 3); if (Math.max(four, three) < 0.3) return 0; if (!song.found.closed) return three > four + 0.12 ? 3 : 4;
  // Notes on the beat, or halfway, fit both. The rest say which it is: each beat with some has a vote, and cymbals count as much as drums.
  const { bpm } = song; const all = VOICES.flatMap((v) => (song.found[v] || []).filter((x) => x[1] > 0)).map(([t, s]) => [toBeat(song.beats, t), 1 / (1 + Math.exp(-s))]).sort((a, b) => a[0] - b[0]); const lean = median(all.map(([x]) => x * 12 - Math.round(x * 12))) / 12; const votes = new Map();
  for (const [x0, p] of all) { const x = x0 - lean; const f = x - Math.floor(x); const off = (n) => Math.min(1, (Math.abs(f - Math.round(f * n) / n) * 60) / bpm / 0.035) ** 2; const d = off(4) - off(3); if (Math.abs(d) < 0.25) continue; const b = Math.floor(x); votes.set(b, (votes.get(b) || 0) + p * d); }
  let up = 0; let down = 0; for (const v of votes.values()) if (v > 0) up += Math.min(1, v); else down -= Math.max(-1, v); return up > down * FEEL ? 3 : 4;
}
const FEEL = 1.2;

/** How near a strike has to be to count for a hit: half the usual smallest gap on one drum, between 60 and 130 ms. */
export function reachOf(hits, speed = 1) { const gaps = []; for (const k of ['kick', 'snare', 'hat']) { const l = hits.filter((x) => x.drum === k); for (let i = 1; i < l.length; i++) gaps.push(l[i].t - l[i - 1].t); } gaps.sort((a, b) => a - b); return Math.max(0.06, Math.min(0.13, ((gaps[Math.floor(gaps.length * 0.1)] ?? 1) / speed) * 0.5)); }
/** One hit for every moment something is struck, for a microphone that can't tell drums apart. `ns` says which hits it stands for. */
export function together(hits) { const out = []; for (const x of hits) { const l = out.at(-1); if (l && x.t - l.t < 0.03) l.ns.push(...x.ns); else out.push({ ...x, ns: [...x.ns] }); } return out; }

/** The four bars that went worst, as { from, to, wrong } counting bars from 0, or null if none stand out. marks: [{ bar, good }]. */
export function hardest(marks, span = 4) { const blocks = new Map(); for (const m of marks) { if (m.bar < 0) continue; const k = Math.floor(m.bar / span); const b = blocks.get(k) || { n: 0, bad: 0 }; b.n += 1; if (!m.good) b.bad += 1; blocks.set(k, b); } let best = null; for (const [k, b] of blocks) if (b.n >= 6 && b.bad >= 3 && b.bad / b.n >= 0.2 && (!best || b.bad / b.n > best.wrong)) best = { from: k * span, to: k * span + span - 1, wrong: b.bad / b.n }; return blocks.size > 1 ? best : null; }

/** For "wait for me": knows which drums are still owed, and where the song has to stop for them. Unless `exact`, another pad of the same family will do, because the chart may have named it wrong. */
export function createWaiter(hits, { exact = false } = {}) {
  const groups = []; for (const x of hits) { const g = groups.at(-1); if (g && Math.abs(g.t - x.t) < 0.02) g.owed.push(x); else groups.push({ t: x.t, owed: [x], slip: 0 }); } let i = 0; let wrong = 0;
  return {
    get at() { return i; }, get done() { return i >= groups.length; }, get wanted() { return groups[i]?.owed || []; }, get next() { return groups[i]?.t ?? null; }, groups,
    /** Where the song must stop, or null if it can run on past t. */
    stop: (t) => (groups[i] && t >= groups[i].t ? groups[i].t : null),
    /** A strike at song time t. `drum` is null when the microphone can't tell, and then one strike settles them all. */
    hit(drum, t, how = null, maybe = false, voice = null) {
      const g = groups[i]; const early = g ? Math.min(0.16, (g.t - (groups[i - 1]?.t ?? -9)) * 0.6) : 0; if (!g || t < g.t - early) return { state: maybe ? 'bounce' : 'extra' }; const x = drum ? g.owed.find((y) => voice && y.pad === padOf(voice)) || g.owed.find((y) => y.drum === drum && !(exact && voice)) : g.owed[0]; if (!x) { if (how === 'pedal' || maybe) return { state: 'bounce' }; g.slip += 1; wrong += 1; return { state: 'wrong' }; }
      const got = drum ? [x] : [...g.owed]; g.owed = g.owed.filter((y) => !got.includes(y)); if (!g.owed.length) i += 1; return { state: 'right', got, clean: !g.slip };
    },
    result() { const past = groups.slice(0, i); const total = groups.length; const right = past.filter((g) => !g.slip).length; return { total, right, wrong, played: i, accuracy: i ? Math.round((right / i) * 100) : 0 }; },
  };
}

/**
 * Slows a recording without lowering it: short overlapping pieces, each slid to where it fits the last one best.
 * strikes are times in seconds that must stay crisp: around each one the sound is copied as it is, and the time is made up in between.
 */
export function stretch(channels, rate, speed, strikes = []) {
  if (Math.abs(speed - 1) < 0.005) return channels; const size = 2 * Math.round(rate * 0.018); const hop = size / 2; const seek = Math.round(rate * 0.011); const len = channels[0].length; const total = Math.floor(len / speed); const out = channels.map(() => new Float32Array(total + size)); const win = new Float32Array(size); for (let i = 0; i < size; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  // Room at both ends, so the search never has to check whether it has run off the recording.
  const pad = seek + size; const mono = new Float32Array(len + pad * 3); for (const c of channels) for (let i = 0; i < len; i++) mono[i + pad] += c[i];
  const like = (p, n, by) => { let s = 0; for (let i = 0; i < hop; i += by) s += mono[p + i] * mono[n + i]; return s; };
  // The map from new time to old: straight copies around each strike, and slower between them.
  const before = size; const after = Math.round(rate * 0.03); const knots = [[0, 0]]; let past = -Infinity; for (const s of strikes) { const o = Math.round(s * rate); if (o - past < before + after || o < before || o > len) continue; past = o; const y = Math.round(o / speed); knots.push([y - before, o - before], [y + after, o + after]); } knots.push([total + size, len + size]); let q = 0; let last = 0;
  for (let k = 0; k * hop < total; k++) {
    const y = k * hop; while (q < knots.length - 2 && knots[q + 1][0] <= y) q += 1; const [y0, x0] = knots[q]; const [y1, x1] = knots[q + 1]; const want = Math.min(len, Math.round(x0 + ((y - y0) * (x1 - x0)) / Math.max(1, y1 - y0))); let at = want;
    if (k && q % 2 === 0) { const n = Math.min(len + pad, last + hop + pad); const w = want + pad; let best = -Infinity; let near = 0; for (let d = -seek; d <= seek; d += 6) { const v = like(w + d, n, 6); if (v > best) { best = v; near = d; } } best = -Infinity; for (let d = near - 5; d <= near + 5; d++) { const v = like(w + d, n, 3); if (v > best) { best = v; at = want + d; } } }
    for (let z = 0; z < channels.length; z++) { const c = channels[z]; const o = out[z]; const a = Math.max(0, -at); const b = Math.min(size, len - at); if (k) for (let i = a; i < b; i++) o[y + i] += c[at + i] * win[i]; else for (let i = a; i < b; i++) o[i] += c[at + i] * (i >= hop ? win[i] : 1); } last = at;
  }
  return out.map((o) => o.subarray(0, total));
}
/** The strikes worth keeping crisp: kicks and snares first, and cymbals where there's room between them. */
export const crisp = (found) => choose(Object.entries(found).flatMap(([v, l]) => (FAMILY[v] === 'hat' || v === 'hat' ? l : l.map(([t, s]) => [t, s > 0 ? s + 20 : -9]))), 50, 67).map((x) => x[0]);
