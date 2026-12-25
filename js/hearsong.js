// Listens to a whole recording and writes a drum chart for it: possible hits, which drum each one is, the beat, bars, and snapping.
// Pure logic, no page. The chart has the same shape as the ones in kit.js, so drill.js marks it like any other pattern.
import { EARS } from './drumears.js';

const median = (l) => { if (!l.length) return 0; const s = [...l].sort((a, b) => a - b); return s[s.length >> 1]; };
const share = (l, p) => { const s = Float32Array.from(l).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * p))] || 0; };
/** Lane, its name, and the limb that usually plays it. */
export const LANES = [['snare', 'Snare', 'L'], ['kick', 'Kick', 'K'], ['hat', 'Cymbals', 'R']];
/** How a chart is made until you change it. */
export const newSet = () => ({ sensitivity: 50, gap: 70, snap: 0, lanes: LANES.map(([k]) => k), first: null, per: 4 });
/** "03 - My_Song (live).mp3" as a title. */
export const titleOf = (file) => file.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_/g, ' ').replace(/^\s*\d{1,3}\s*[-.)]\s*/, '').replace(/\s+/g, ' ').trim() || 'Untitled song';
/** The edges of the nine bands, in hertz. A kick lives in the first two, a snare fills the middle, and cymbals are at the top. */
export const EDGES = [35, 110, 200, 400, 900, 2000, 4000, 7000, 10000, 14000];
/** The bands that say how hard each drum was hit. */
const LOUD = { kick: [1, 2], snare: [2, 3], hat: [6, 7, 8] };

function createFft(n) {
  const cos = new Float32Array(n / 2); const sin = new Float32Array(n / 2); for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
  const rev = new Uint32Array(n); for (let i = 1; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let s = 2; s <= n; s *= 2) { const h = s / 2; const k = n / s; for (let i = 0; i < n; i += s) for (let j = 0, w = 0; j < h; j++, w += k) { const a = i + j; const b = a + h; const x = re[b] * cos[w] + im[b] * sin[w]; const y = im[b] * cos[w] - re[b] * sin[w]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
  };
}

/** How much each band jumps (flux) and how loud it is (level), about 170 times a second. */
function bandsOf(samples, rate, progress) {
  const n = 2 ** Math.round(Math.log2(rate * 0.0232)); const hop = Math.round(rate * 0.0058); const fps = rate / hop; const frames = Math.max(0, Math.floor((samples.length - n) / hop) + 1); const fft = createFft(n); const B = EDGES.length - 1;
  const win = new Float32Array(n); for (let i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n); let sum = 0; for (let i = 0; i < samples.length; i += 7) sum += samples[i] ** 2; const c = ((0.12 / Math.max(1e-4, Math.sqrt(sum / Math.max(1, samples.length / 7)))) * 200) / n;
  const bins = Array.from({ length: B }, (_, b) => { const lo = Math.min(n / 2 - 3, Math.max(1, Math.round((EDGES[b] * n) / rate))); return [lo, Math.min(n / 2 - 2, Math.max(lo, Math.round((EDGES[b + 1] * n) / rate) - 1))]; });
  const flux = bins.map(() => new Float32Array(frames)); const level = bins.map(() => new Float32Array(frames)); const past = []; const re = new Float32Array(n); const im = new Float32Array(n); const top = bins.at(-1)[1] + 2;
  // Each band is compared with a moment ago. Higher up, neighbouring pitches count too, so a wobbling voice isn't a jump.
  const add = (f, line) => { past.push(line); if (past.length > 5) past.shift(); for (let b = 0; b < B; b++) { const [lo, hi] = bins[b]; const old = past[Math.max(0, past.length - (b > 1 ? 4 : 5))]; let s = 0; let l = 0; for (let k = lo; k <= hi; k++) { const was = b > 1 ? Math.max(old[k - 1], old[k], old[k + 1]) : old[k]; const d = line[k] - was; if (d > 0) s += d; l += line[k]; } flux[b][f] = s / (hi - lo + 1); level[b][f] = l / (hi - lo + 1); } };
  // Two moments go through each transform, one as the real part and one as the imaginary.
  for (let f = 0; f < frames; f += 2) {
    const a = f * hop; const b = a + hop; for (let i = 0; i < n; i++) { re[i] = samples[a + i] * win[i]; im[i] = (samples[b + i] || 0) * win[i]; } fft(re, im); const x = new Float32Array(top); const y = new Float32Array(top);
    for (let k = 1; k < top; k++) { const j = n - k; x[k] = Math.log1p(Math.hypot(re[k] + re[j], im[k] - im[j]) * c); y[k] = Math.log1p(Math.hypot(im[k] + im[j], re[j] - re[k]) * c); }
    add(f, x); if (f + 1 < frames) add(f + 1, y); if (!(f % 4000)) progress(f / frames);
  }
  return { flux, level, frames, fps, hop, n };
}

/** Every moment something might have been struck, and 32 measurements of each: the jump, the usual jump nearby, the loudness and the ring of the bands. */
export function measure(samples, rate, progress = () => {}) {
  const { flux, level, frames, fps, hop, n } = bandsOf(samples, rate, progress); const B = flux.length; const sumOf = (g) => { const o = new Float32Array(frames); for (const b of g) for (let i = 0; i < frames; i++) o[i] += flux[b][i] / g.length; return o; };
  const parts = [[0, 1], [2, 3, 4], [5, 6, 7, 8]].map(sumOf); const all = new Float32Array(frames); for (let i = 0; i < frames; i++) all[i] = parts[0][i] + parts[1][i] + parts[2][i];
  const peaks = new Set(); for (const c of [...parts, all]) { const floor = Math.max(1e-4, share(c, 0.98) * 0.06); for (let i = 4; i < frames - 4; i++) { let is = c[i] > floor; for (let k = 1; k <= 4 && is; k++) if (c[i - k] > c[i] || c[i + k] >= c[i]) is = false; if (is) peaks.add(i); } }
  const at = []; for (const i of [...peaks].sort((a, b) => a - b)) { const l = at.at(-1); if (l !== undefined && i - l <= 4) { if (all[i] > all[l]) at[at.length - 1] = i; } else at.push(i); }
  const span = Math.round(fps * 0.3); const loud = level.map((l) => share(l, 0.95)); const run = flux.map((c) => { const r = new Float64Array(frames + 1); for (let i = 0; i < frames; i++) r[i + 1] = r[i] + c[i]; return r; }); const most = (l, i, a, b) => { let m = 0; for (let k = a; k <= b; k++) m = Math.max(m, l[Math.min(frames - 1, i + k)] || 0); return m; };
  const rows = at.map((i) => { const x = []; const lo = Math.max(0, i - span); const hi = Math.min(frames, i + span); for (let b = 0; b < B; b++) x.push(most(flux[b], i, -2, 2)); for (let b = 0; b < B; b++) x.push((run[b][hi] - run[b][lo]) / (hi - lo)); for (let b = 0; b < B; b++) x.push(most(level[b], i, 0, 4) - loud[b]); for (const b of [0, 1, 3, 5, 7]) x.push(most(level[b], i, 0, 4) - level[b][Math.min(frames - 1, i + 14)]); return x; });
  const times = at.map((i) => { const [p, q, r] = [all[i - 1], all[i], all[i + 1]]; const bend = p - 2 * q + r; return ((i + (bend ? (0.5 * (p - r)) / bend : 0)) * hop + n / 2) / rate - 0.004; }); return { times, rows, all, frames, fps, lead: n / 2 / rate - 0.004 };
}
/** How sure we are that a row of measurements is each drum, in log odds: 0 is even, 2 is likely, 4 is certain. */
export function judge(row) {
  const x = row.map((v, i) => (v - EARS.mean[i]) / EARS.scale[i]); const out = {};
  for (const [name, { w, b, v, c }] of Object.entries(EARS.nets)) { const h = b.length; let s = c; for (let j = 0; j < h; j++) { let a = b[j]; for (let i = 0; i < x.length; i++) a += x[i] * w[i * h + j]; if (a > 0) s += a * v[j]; } out[name] = s; } return out;
}

/**
 * samples: one channel. Returns { length, found, env, fps, lead }: everything needed to make a chart, small enough to keep.
 * found has, for each drum, every moment that might be a hit as [seconds, sureness, loudness].
 */
export function hearSong(samples, rate, progress = () => {}) {
  const { times, rows, all, frames, fps, lead } = measure(samples, rate, progress); const found = { kick: [], snare: [], hat: [] }; const r2 = (v) => Math.round(v * 100) / 100; const env = new Float32Array(frames); const top = share(all, 0.99) || 1; for (let i = 0; i < frames; i++) env[i] = Math.min(1.2, all[i] / top) * 0.5;
  rows.forEach((row, k) => { const s = judge(row); const i = Math.round((times[k] - lead) * fps); let sure = 0; for (const d in found) { if (s[d] > -4.5 && times[k] >= 0) found[d].push([Math.round(times[k] * 1e4) / 1e4, r2(Math.min(9, s[d])), r2(LOUD[d].reduce((a, b) => a + row[18 + b], 0) / LOUD[d].length)]); sure = Math.max(sure, (d === 'hat' ? 0.5 : 1) / (1 + Math.exp(-s[d]))); } for (let q = -2; q <= 2; q++) if (env[i + q] !== undefined) env[i + q] += sure * (1 - Math.abs(q) / 3); });
  // The beat only needs the outline, so keep every other moment.
  const half = new Float32Array(Math.ceil(frames / 2)); for (let i = 0; i < half.length; i++) half[i] = r2(Math.max(env[i * 2], env[i * 2 + 1] || 0)); return { length: samples.length / rate, found, env: half, fps: fps / 2, lead };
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
/** The tempo and beats of a song from hearSong. Of the likely tempos, the one whose grid the kick and snare really land on. */
export function findPulse(song) {
  const times = [...song.found.kick, ...song.found.snare].filter(([, s]) => s > 0.5).map(([t]) => t); let best = null; const tops = findTempos(song.env, song.fps);
  for (const [s, bpm] of tops) { if (s < tops[0][0] * 0.45) continue; const b = findBeats(song, bpm); const fit = Math.max(0, fitOf(times, b.beats, 4), fitOf(times, b.beats, 3) - 0.08); const v = (s / (tops[0][0] || 1)) ** 0.5 * (0.35 + fit); if (!best || v > best.v) best = { v, ...b }; } return { bpm: best?.bpm ?? 120, beats: best?.beats ?? findBeats(song, 120).beats };
}
const toBeat = (beats, t) => { let a = 0; let b = beats.length - 1; if (t <= beats[0]) return (t - beats[0]) / (beats[1] - beats[0]); while (b - a > 1) { const m = (a + b) >> 1; if (beats[m] <= t) a = m; else b = m; } return a + (t - beats[a]) / (beats[b] - beats[a]); };
const toTime = (beats, x) => { const i = Math.max(0, Math.min(beats.length - 2, Math.floor(x))); return beats[i] + (x - i) * (beats[i + 1] - beats[i]); };

/**
 * Drum parts repeat, so a doubtful hit is judged with the same spot in the bars around it: up if they have one, down if they don't.
 * list is [seconds, sureness, loudness]. Returns the same with the sureness changed.
 */
export function steady(list, beats, per = 4, weight = 0.3) {
  const at = list.map(([t]) => { const x = toBeat(beats, t) * 4; return [Math.round(x), Math.abs(x - Math.round(x)) < 0.32]; }); const spot = new Map(); list.forEach(([, s], i) => { if (at[i][1]) spot.set(at[i][0], Math.max(spot.get(at[i][0]) ?? -4, s)); }); const end = beats.length * 4; const out = list.map(([t, s, v], i) => { let sum = 0; let n = 0; for (const k of [-4, -2, -1, 1, 2, 4]) { const p = at[i][0] + k * per * 4; if (p < 0 || p > end) continue; sum += Math.max(-4, Math.min(3, at[i][1] ? spot.get(p) ?? -4 : -2)); n += 1; } return [t, n ? s * (1 - weight) + (sum / n) * weight : s, v]; }); return out;
}
/** Hits we're sure enough of at this sensitivity (0 to 100), and never two closer than `gap` ms: the surer one stays. */
export function choose(list, sensitivity, gap) {
  const bar = (50 - sensitivity) / 14 - 0.5; const kept = []; const close = (t) => { let a = 0; let b = kept.length; while (a < b) { const m = (a + b) >> 1; if (kept[m][0] < t) a = m + 1; else b = m; } return [a, (kept[a] && kept[a][0] - t < gap / 1000) || (kept[a - 1] && t - kept[a - 1][0] < gap / 1000)]; };
  for (const x of list.filter((y) => y[1] >= bar).sort((a, b) => b[1] - a[1])) { const [i, no] = close(x[0]); if (!no) kept.splice(i, 0, x); } return kept;
}

/**
 * song: what hearSong returned, plus { bpm, beats }. Returns { hits, beats, bpm, bars, grid, first, length }.
 * `beat` on each hit is its time in the recording counted at a steady `bpm`, which is what drill.js expects. `bar` and `step` follow the band.
 * snap: 0 leaves hits where they were heard, 2 is eighths, 3 triplets, 4 sixteenths. per: beats in a bar. first: where the first bar starts, in half beats, or null to work it out.
 */
export function makeChart(song, { sensitivity = 50, gap = 70, snap = 0, lanes = ['kick', 'snare', 'hat'], first = null, per = 4 } = {}) {
  const { bpm } = song; let { beats } = song; const picked = Object.fromEntries(LANES.map(([k]) => [k, choose(steady(song.found[k], beats, per), sensitivity, gap)]));
  // The grid sits where the hits do.
  const offs = [...picked.kick, ...picked.snare].map(([t]) => { const x = toBeat(beats, t) * 4; return (x - Math.round(x)) / 4; }); const nudge = (median(offs) * 60) / bpm; if (Math.abs(nudge) < 0.04) beats = beats.map((b) => b + nudge);
  // Bars start where the kick is and the snare isn't. The beat can also be half a beat out, so both are tried.
  const slots = per * 2; const phase = Array(slots).fill(0); const add = (p, v) => { phase[((p % slots) + slots) % slots] += v; }; for (const name of ['kick', 'snare']) { const usual = median(picked[name].map((x) => x[2])); for (const [t, , v] of picked[name]) { const x = toBeat(beats, t) * 2; const r = Math.round(x); if (Math.abs(x - r) > 0.25) continue; const w = Math.max(0.2, Math.min(1.6, 1 + 0.3 * (v - usual))); if (name === 'kick') { add(r, w); if (per === 4) add(r + 4, w * 0.5); } else { add(r, -w); if (per === 4) { add(r + 2, w * 0.6); add(r + 6, w * 0.6); } else for (let k = 1; k < per; k++) add(r - k * 2, w * 0.4); } } }
  const auto = phase.map((v, i) => (i % 2 ? v - Math.abs(v) * 0.12 : v)); const start = first === null ? auto.indexOf(Math.max(...auto)) : ((first % slots) + slots) % slots; if (start % 2) { const half = beats.slice(0, -1).map((v, i) => (v + beats[i + 1]) / 2); half.push(beats.at(-1) + (beats.at(-1) - beats.at(-2)) / 2); beats = half; } const one = Math.floor(start / 2); const out = [];
  for (const [name, , part] of LANES) { if (!lanes.includes(name)) continue; const usual = median(picked[name].map((x) => x[2])); let was = -9; for (const [t0, , v] of picked[name]) { let t = t0; let x = toBeat(beats, t); if (snap) { x = Math.round(x * snap) / snap; t = toTime(beats, x); if (t - was < 0.02) continue; } if (t < 0 || t > song.length) continue; was = t; const d = v - usual; out.push({ t, x, part, drum: name, level: Math.round(Math.max(0.3, Math.min(1, 0.68 + d * 0.5)) * 100) / 100, accent: d > 0.35, graces: '', row: name === 'hat' ? 'top' : name }); } }
  out.sort((a, b) => a.t - b.t); const per4 = snap || 4; const bars = []; for (let i = one ? one - per : 0; i < beats.length - 1; i += per) bars.push(Math.max(0, toTime(beats, i)));
  // A scrap of silence before the first full bar isn't a bar.
  let skip = one ? 1 : 0; if (one && bars.length > 1 && !out.some((h) => h.t < bars[1] - 0.06)) { bars.shift(); skip = 0; }
  const hits = out.map(({ t, x, ...h }) => { const q = Math.round((x - one) * per4) + skip * per * per4; const at = Math.round(t * 1e4) / 1e4; return { ...h, t: at, beat: at * (bpm / 60), len: 1 / per4, bar: Math.floor(q / (per * per4)), step: ((q % (per * per4)) + per * per4) % (per * per4) }; });
  return { hits, beats: (song.length * bpm) / 60, bpm, bars, grid: beats, first: start, per, length: song.length };
}
/** The snapping that suits a song: 4 for sixteenths, 3 for a shuffle, or 0 if it wanders. */
export function suitSnap(song) { const times = [...song.found.kick, ...song.found.snare].filter(([, s]) => s > 0.5).map(([t]) => t); const four = fitOf(times, song.beats, 4); const three = fitOf(times, song.beats, 3); return Math.max(four, three) < 0.3 ? 0 : three > four + 0.12 ? 3 : 4; }

/** How near a strike has to be to count for a hit: half the usual smallest gap on one drum, between 60 and 130 ms. */
export function reachOf(hits, speed = 1) { const gaps = []; for (const [k] of LANES) { const l = hits.filter((x) => x.drum === k); for (let i = 1; i < l.length; i++) gaps.push(l[i].t - l[i - 1].t); } gaps.sort((a, b) => a - b); return Math.max(0.06, Math.min(0.13, ((gaps[Math.floor(gaps.length * 0.1)] ?? 1) / speed) * 0.5)); }
/** One hit for every moment something is struck, for a microphone that can't tell drums apart. `ns` says which hits it stands for. */
export function together(hits) { const out = []; for (const x of hits) { const l = out.at(-1); if (l && x.t - l.t < 0.03) l.ns.push(...x.ns); else out.push({ ...x, ns: [...x.ns] }); } return out; }

/** The four bars that went worst, as { from, to, wrong } counting bars from 0, or null if none stand out. marks: [{ bar, good }]. */
export function hardest(marks, span = 4) { const blocks = new Map(); for (const m of marks) { if (m.bar < 0) continue; const k = Math.floor(m.bar / span); const b = blocks.get(k) || { n: 0, bad: 0 }; b.n += 1; if (!m.good) b.bad += 1; blocks.set(k, b); } let best = null; for (const [k, b] of blocks) if (b.n >= 6 && b.bad >= 3 && b.bad / b.n >= 0.2 && (!best || b.bad / b.n > best.wrong)) best = { from: k * span, to: k * span + span - 1, wrong: b.bad / b.n }; return blocks.size > 1 ? best : null; }

/** For "wait for me": knows which drums are still owed, and where the song has to stop for them. */
export function createWaiter(hits) {
  const groups = []; for (const x of hits) { const g = groups.at(-1); if (g && Math.abs(g.t - x.t) < 0.02) g.owed.push(x); else groups.push({ t: x.t, owed: [x], slip: 0 }); } let i = 0; let wrong = 0;
  return {
    get at() { return i; }, get done() { return i >= groups.length; }, get wanted() { return groups[i]?.owed || []; }, get next() { return groups[i]?.t ?? null; }, groups,
    /** Where the song must stop, or null if it can run on past t. */
    stop: (t) => (groups[i] && t >= groups[i].t ? groups[i].t : null),
    /** A strike at song time t. `drum` is null when the microphone can't tell, and then one strike settles them all. */
    hit(drum, t, how = null, maybe = false) {
      const g = groups[i]; const early = g ? Math.min(0.16, (g.t - (groups[i - 1]?.t ?? -9)) * 0.6) : 0; if (!g || t < g.t - early) return { state: maybe ? 'bounce' : 'extra' }; const x = drum ? g.owed.find((y) => y.drum === drum) : g.owed[0]; if (!x) { if (how === 'pedal' || maybe) return { state: 'bounce' }; g.slip += 1; wrong += 1; return { state: 'wrong' }; }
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
export const crisp = (found) => choose([...found.kick.map(([t, s]) => [t, s > 0 ? s + 20 : -9]), ...found.snare.map(([t, s]) => [t, s > 0 ? s + 20 : -9]), ...found.hat], 50, 67).map((x) => x[0]);
