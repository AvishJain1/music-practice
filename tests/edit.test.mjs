import test from 'node:test'; import assert from 'node:assert/strict';
import { VOICES } from '../js/drumnet.js';
import { TICKS, divide, settleBeats } from '../js/grid.js';
import { EAR, findPulse, makeChart, newSet, retime, isRough, suitSnap } from '../js/hearsong.js';
import { maybes, turned, barPicture } from '../js/pulse.js';
import { HOW, timeAt, takeBar, keepBar, withEdits, putBar, press, divideBeat, copyOf } from '../js/edit.js';
import { drumStaff } from '../js/drumstaff.js'; import { barsIn } from '../js/charteditor.js';

/** A song as the ear leaves it. hits: [voice, beat] of one bar, played `bars` times. */
function played(bpm, hits, bars = 16, ear = EAR) {
  const sec = 60 / bpm; const found = Object.fromEntries(VOICES.map((v) => [v, []])); const length = bars * 4 * sec + 1; const fps = 100; const env = new Float32Array(Math.ceil(length * fps));
  for (let b = 0; b < bars; b++) for (const [v, x] of hits) { const t = 0.5 + (b * 4 + x) * sec; found[v].push([t, 5, -10, ...(['high', 'mid', 'low'].includes(v) ? [0] : [])]); const f = Math.round(t * fps); for (let i = -2; i <= 2; i++) if (f + i >= 0 && f + i < env.length) env[f + i] += Math.exp(-0.5 * i * i) * (v === 'closed' ? 0.5 : 1); }
  for (const v of VOICES) found[v].sort((a, b) => a[0] - b[0]); const s = { length, found, env, fps, lead: 0, ear, set: newSet() }; return Object.assign(s, findPulse(s));
}
const ROCK = [['kick', 0], ['kick', 2], ['kick', 2.5], ['snare', 1], ['snare', 3], ...Array.from({ length: 8 }, (_, i) => ['closed', i / 2])];
const SHUFFLE = [['kick', 0], ['kick', 2], ['snare', 1], ['snare', 3], ...[0, 1, 2, 3].flatMap((b) => [['closed', b], ['closed', b + 2 / 3]])];
const near = (a, b, by = 0.03) => assert.ok(Math.abs(a / b - 1) < by, `${a}, not ${b}`);

test('straight eighths aren\'t counted as triplets at two thirds of the tempo', () => {
  for (const bpm of [120, 140, 150, 157, 170]) { const s = played(bpm, ROCK); near(s.bpm, bpm); assert.notEqual(suitSnap(s), 3); const c = makeChart(s); assert.equal(c.sub, 4); assert.ok(!Object.values(c.divs).includes(3)); const bar = c.hits.filter((x) => x.bar === 5 && x.pad === 'hat'); assert.deepEqual(bar.map((x) => x.step), [0, 2, 4, 6, 8, 10, 12, 14]); }
});
test('a shuffle is still in triplets', () => { for (const bpm of [90, 110, 126]) { const s = played(bpm, SHUFFLE); near(s.bpm, bpm); assert.equal(suitSnap(s), 3); } });
test('a song from before is timed again when it opens, once', () => {
  const s = played(150, ROCK); const right = s.bpm; Object.assign(s, { ear: 5, bpm: 100, set: { ...newSet(), first: 3 } }); assert.equal(retime(s), 100); near(s.bpm, right); assert.equal(s.set.first, null); assert.equal(s.others[0], 100); assert.equal(s.ear, EAR); s.bpm = 100; assert.equal(retime(s), 0); assert.equal(s.bpm, 100);
  const fine = played(150, ROCK); fine.ear = 5; fine.set.first = 3; assert.equal(retime(fine), 0); assert.equal(fine.set.first, 3); assert.ok(isRough({ ear: 4 }) && isRough({}) && !isRough({ ear: 5 }) && !isRough({ ear: EAR }));
});
test('tempos worth trying include the ones the outline hides', () => { const l = maybes([[1, 100]]).map((x) => x[1]); for (const v of [100, 200, 50, 150, 75]) assert.ok(l.some((x) => Math.abs(x - v) < 1), `${v}`); assert.ok(l.every((x) => x >= 50 && x <= 220)); });
test('the bar picture turns by half beats', () => { const p = barPicture([[[0, 1], [4, 1]], [], [], [], [], []]); assert.ok(p[0][0] > 3.9); assert.ok(turned(p, 1)[14] > 3.9); });

const write = (xs, bpm = 120, usual = 4) => divide(xs.map((x) => [x, 0.95]), bpm, usual);
test('each beat is written in what it was played in', () => {
  assert.deepEqual(write([0, 0.25, 0.5, 0.75]).ticks, [0, 6, 12, 18]); assert.deepEqual(write([0, 1 / 3, 2 / 3, 1]).ticks, [0, 8, 16, 24]); assert.equal(write([0, 1 / 3, 2 / 3, 1]).divs.get(0), 3);
  const six = write([0, 1, 2, 3, 4, 5].map((i) => i / 6), 90); assert.equal(six.divs.get(0), 6); assert.deepEqual(six.ticks, [0, 4, 8, 12, 16, 20]); const fast = write([0, 1, 2, 3, 4, 5, 6, 7].map((i) => i / 8), 80); assert.equal(fast.divs.get(0), 8);
});
test('hits heard apart are never written as one', () => { for (const xs of [[0, 0.14, 0.25], [0, 0.25, 0.36, 0.5], [0.02, 0.3, 0.41, 0.77]]) { const { ticks } = write(xs, 80); assert.equal(new Set(ticks).size, xs.length, `${xs}: ${ticks}`); } });
test('beats move to where the drummer plays, and not far', () => { const beats = Array.from({ length: 33 }, (_, i) => i / 2); const late = settleBeats(beats, Array.from({ length: 128 }, (_, i) => [i / 4 + 0.03, 0.9]), 120); late.slice(4, 28).forEach((t, i) => assert.ok(Math.abs(t - beats[i + 4] - 0.015) < 0.004)); settleBeats(beats, [[3.1, 1]], 120).forEach((t, i) => assert.ok(Math.abs(t - beats[i]) <= 0.045)); });

const song = played(120, ROCK); const chart = makeChart(song); const written = (c, b) => c.hits.filter((x) => x.bar === b).map((x) => `${x.voice}@${Math.round((x.step * TICKS) / c.sub)}`).sort();
const change = (c, b, fn) => keepBar(c, b, fn(takeBar(c, b)));
test('a bar you change is all that changes', () => {
  const e = change(chart, 4, (x) => press(x, 'snare', 18, HOW.accent)); const c = withEdits(chart, [e]); assert.deepEqual(c.mine, [4]); assert.deepEqual(written(c, 4), [...written(chart, 4), 'snare@18'].sort()); for (const b of [3, 5]) assert.deepEqual(written(c, b), written(chart, b));
  const n = c.hits.find((x) => x.mine); assert.ok(n.accent && n.pad === 'snare' && Math.abs(n.t - timeAt(chart, 4, 18)) < 1e-3); assert.ok(c.hits.every((x, i) => !i || x.t >= c.hits[i - 1].t)); assert.deepEqual(withEdits(chart, []), chart);
});
test('a changed bar stays put when the sliders, the tempo or the bar lines move', () => {
  const e = change(chart, 4, (x) => press(x, 'crash', 0)); const t = timeAt(chart, 4, 0); const heard = (c) => c.hits.filter((x) => x.voice === 'crash').map((x) => x.t);
  for (const o of [{ sensitivity: 90 }, { sensitivity: 5 }, { first: (chart.first + 2) % 8 }, { per: 3 }]) { const base = makeChart(song, { ...newSet(), ...o }); const c = withEdits(base, [e]); assert.deepEqual(heard(c).map((x) => Math.round(x * 100)), [Math.round(t * 100)], JSON.stringify(o)); assert.ok(c.mine.length); assert.ok(c.hits.every((x) => x.bar >= 0 && x.bar < c.bars.length)); }
});
test('drums you leave out stay out of changed bars too', () => { const c = withEdits(chart, [change(chart, 4, (x) => press(x, 'crash', 0))], ['crash', 'hat']); assert.ok(c.hits.length && c.hits.every((x) => !['crash', 'hat'].includes(x.pad))); });
test('a bar is kept once, and can be put back', () => { const a = change(chart, 4, (x) => press(x, 'crash', 0)); const b = change(chart, 4, (x) => press(x, 'ride', 0)); const other = change(chart, 5, (x) => press(x, 'ride', 0)); const l = putBar(putBar([a], other), b); assert.equal(l.length, 2); assert.ok(l.includes(b) && l.includes(other)); assert.deepEqual(putBar(l, null, b), [other]); });
test('pressing adds, takes out and makes louder', () => {
  let x = { notes: [], divs: [4, 4, 4, 4] }; x = press(x, 'closed', 12); assert.equal(x.notes.length, 1); x = press(x, 'closed', 12, HOW.accent); assert.equal(x.notes[0].level, 1); x = press(x, 'open', 12); assert.deepEqual(x.notes.map((n) => n.voice), ['open']); x = press(x, 'open', 12); assert.equal(x.notes.length, 0);
});
test('a beat in other parts keeps its notes, each once', () => { const x = { divs: [4, 4, 4, 4], notes: [0, 6, 12, 18, 24].map((tick) => ({ voice: 'snare', tick, level: 0.7, t: tick })) }; const y = divideBeat(x, 0, 3); assert.deepEqual(y.divs, [3, 4, 4, 4]); assert.ok(y.notes.every((n) => n.tick >= 24 || n.tick % 8 === 0)); assert.equal(new Set(y.notes.map((n) => n.tick)).size, y.notes.length); assert.equal(y.notes.at(-1).tick, 24); assert.ok(copyOf(x).notes.every((n) => n.t === undefined)); });
test('bars are typed as people write them', () => { assert.deepEqual(barsIn('5-8', 20), [4, 5, 6, 7]); assert.deepEqual(barsIn('3, 1 7', 20), [0, 2, 6]); assert.deepEqual(barsIn('18–25', 20), [17, 18, 19]); assert.deepEqual(barsIn('chorus', 20), []); assert.deepEqual(barsIn('0', 20), []); });

const at = (c, b) => c.hits.filter((x) => x.bar === b).map((x) => `${x.voice}@${Math.round((x.step * TICKS) / c.sub)}`).sort();
const FILL = [['kick', 0], ['snare', 1], ['closed', 0], ['closed', 0.5], ['closed', 1], ['closed', 1.5], ...['snare', 'high', 'snare', 'snare', 'low', 'low', 'snare', 'low'].map((v, i) => [v, 2 + i / 4])];
test('snapping to eighths keeps sixteenths: snare, tom, snare is never snare with tom, snare', () => {
  for (const bpm of [100, 150]) { const s = played(bpm, FILL); const want = at(makeChart(s), 5); assert.equal(want.length, FILL.length); for (const snap of [2, 4]) { const c = makeChart(s, { ...newSet(), snap }); assert.deepEqual(at(c, 5), want, `${bpm}, ${snap}`); assert.equal(c.hits.length, makeChart(s).hits.length); } }
});
test('snapping to eighths still tidies plain eighths', () => { const s = played(120, ROCK); for (const v of ['closed', 'snare']) s.found[v].forEach((x, i) => { x[0] += (i % 3 - 1) * 0.02; }); const c = makeChart(s, { ...newSet(), snap: 2 }); assert.deepEqual(c.divs, {}); assert.ok(c.hits.every((x) => Number.isInteger(x.step))); });
test('a chart snapped to eighths can still be given sixteenths by hand', () => { const s = played(120, ROCK); const c = makeChart(s, { ...newSet(), snap: 2 }); assert.deepEqual(takeBar(c, 4).divs, [4, 4, 4, 4]); const d = withEdits(c, [keepBar(c, 4, press(takeBar(c, 4), 'snare', 18))]); assert.ok(at(d, 4).includes('snare@18')); assert.equal(d.divs[4 * d.per], 4); });
test('notes next to each other never touch on the staff', () => {
  for (const [sub, n, divs] of [[4, 4, {}], [2, 4, { 0: 4, 1: 4, 2: 4, 3: 4 }], [4, 8, { 0: 8, 1: 8, 2: 8, 3: 8 }], [4, 6, { 0: 6, 1: 6, 2: 6, 3: 6 }]]) { const hits = Array.from({ length: n * 4 }, (_, i) => ({ bar: 0, step: (i * sub) / n, voice: 'snare', level: 0.7 })); const x = [...drumStaff({ hits, beats: 4, sub, bars: 1, divs }).html.matchAll(/<ellipse class="hd" cx="([\d.]+)"/g)].map((m) => +m[1]); assert.equal(x.length, n * 4); x.forEach((v, i) => assert.ok(!i || v - x[i - 1] > 13, `${sub}, ${n}: ${v - x[i - 1]}`)); }
});
