// Random runs: ten bars built around one rudiment, with everyday rhythms in between, at five levels. Pure logic, no page.
import { RUDIMENTS, readPattern, mirror } from './rudiments.js';

export const LEVELS = { 1: ['Starter', 'Quarter and eighth notes, with the rudiments everything grows from.'], 2: ['Easy', 'Sixteenths arrive, with flams, drags and short rolls.'], 3: ['Medium', 'Triplets, dotted rhythms and rests, with longer rolls.'], 4: ['Hard', 'Sextuplets and off-beats, with flams and drags inside longer patterns.'], 5: ['Expert', 'Everything, close together, with the rudiments that tie hands in knots.'] };
const AT = { 1: 'single-roll double-roll paradiddle single-four', 2: 'flam drag five triple-roll double-paradiddle single-seven buzz-roll', 3: 'seven nine six paradiddle-diddle triple-paradiddle flam-tap flam-accent drag-tap', 4: 'ten eleven thirteen flamacue flam-paradiddle double-drag-tap ratamacue swiss-triplet inverted-flam-tap drag-paradiddle-1 lesson-25', 5: 'fifteen seventeen flammed-mill flam-paradiddle-diddle pataflafla flam-drag dragadiddle drag-paradiddle-2 double-ratamacue triple-ratamacue' };
/** How hard each rudiment is, 1 to 5. Our own judgement: there's no official list. */
export const LEVEL = Object.fromEntries(Object.entries(AT).flatMap(([n, l]) => l.split(' ').map((id) => [id, +n])));
// One beat each, as lengths. A minus is a rest. [level it starts at, how often, the lengths]
const T = 1 / 3; const S = 1 / 6; const CELLS = [[1, 4, [1]], [1, 5, [0.5, 0.5]], [1, 1, [-1]], [2, 6, [0.25, 0.25, 0.25, 0.25]], [2, 4, [0.5, 0.25, 0.25]], [2, 4, [0.25, 0.25, 0.5]], [3, 4, [T, T, T]], [3, 3, [0.25, 0.5, 0.25]], [3, 3, [0.75, 0.25]], [3, 3, [-0.5, 0.5]], [4, 3, [-0.25, 0.25, 0.25, 0.25]], [4, 3, [S, S, S, S, S, S]], [4, 2, [0.25, 0.75]], [4, 2, [T, -T, T]], [5, 3, [0.5, S, S, S]], [5, 2, [0.25, 0.25, -0.25, 0.25]], [5, 2, [S, S, S, 0.5]], [5, 1, Array(8).fill(0.125)]];
export const BARS = 10; const START = { 1: 76, 2: 72, 3: 72, 4: 66, 5: 60 };
const pick = (list, w, rnd) => { let at = rnd() * list.reduce((n, x) => n + w(x), 0); for (const x of list) { at -= w(x); if (at < 0) return x; } return list.at(-1); };

/**
 * A fresh run at a level. Returns { level, rudiment, name, bpm, bars, beats, hits, rests }.
 * hits are as in readPattern, each with `bar`, and `own: true` when it belongs to the rudiment.
 */
export function makeRun(level, { last = null, bars = BARS } = {}, rnd = Math.random) {
  const pool = RUDIMENTS.filter((r) => LEVEL[r.id] === level && r.id !== last); const r = pool[Math.floor(rnd() * pool.length)]; const pat = readPattern(r); const total = bars * 4;
  // A pattern longer than two bars, or that doesn't end on a beat, is played as far as its first change of hands.
  const size = Math.ceil(pat.beats - 1e-6); const half = pat.beats / 2; const short = size > 4 && Number.isInteger(half); const one = short ? { hits: pat.hits.filter((x) => x.beat < half - 1e-6), beats: half } : pat; const need = Math.ceil(one.beats - 1e-6);
  const hits = []; const rests = []; let beat = 0; let hand = 'R'; const other = (x) => (x === 'R' ? 'L' : 'R'); const recent = [];
  // Where the rudiment goes: the first bar, then dotted about so it takes up between a third and a half of the run.
  const spots = new Set([0]); const want = Math.max(2, Math.round((total * 0.42) / need)); const free = []; for (let b = 0; b <= total - need; b++) if (need > 4 ? b % 4 === 0 : (b % 4) + need <= 4) free.push(b); for (let guard = 0; spots.size < want && guard < 300; guard++) { const b = free[Math.floor(rnd() * free.length)]; if (![...spots].some((x) => Math.abs(x - b) < need)) spots.add(b); }
  const cells = CELLS.filter(([from]) => from <= level);
  while (beat < total) {
    if (spots.has(beat)) { const p = hand === one.hits[0].part ? one : mirror(one); p.hits.forEach((x) => hits.push({ ...x, beat: beat + x.beat, own: true })); beat += need; hand = other(p.hits.at(-1).part); recent.length = 0; continue; }
    const cell = pick(cells, ([from, w, l]) => (recent.includes(l) ? 0.3 : 1) * w * (from === level ? 1.7 : 1) * (l[0] < 0 && (beat === total - 1 || recent.at(-1)?.[0] < 0) ? 0 : 1), rnd)[2]; recent.push(cell); if (recent.length > 2) recent.shift();
    // Four sixteenths are sometimes doubles or a paradiddle, so the hands have to read as well.
    const stick = level > 1 && cell.length === 4 && cell.every((x) => x === 0.25) && rnd() < 0.4 ? (rnd() < 0.5 ? [0, 0, 1, 1] : [0, 1, 0, 0]) : null; let at = beat; let first = true; const start = hand;
    cell.forEach((len, i) => { if (len < 0) { rests.push({ beat: at, len: -len, bar: Math.floor(at / 4 + 1e-6) }); at -= len; return; } const part = stick ? (stick[i] ? other(start) : start) : hand; hits.push({ beat: at, len, part, graces: '', accent: first ? at % 4 === 0 || rnd() < 0.12 * level : level > 2 && rnd() < 0.1, buzz: false }); hand = other(part); at += len; first = false; });
    beat += 1;
  }
  hits.forEach((x) => { x.bar = Math.floor(x.beat / 4 + 1e-6); });
  return { level, rudiment: r.id, name: r.name, bpm: Math.min(START[level], r.bpm), bars, beats: total, hits, rests };
}
