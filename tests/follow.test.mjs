import test from 'node:test';
import assert from 'node:assert/strict';
import { createFollower, worstBars, addRun, emptyTake, drills, nextTempo } from '../js/follow.js';

const tune = [60, 62, 64, 65, 67, 65, 64, 62].map((midi, i) => ({ beat: i, bar: Math.floor(i / 4) + 1, notes: [{ midi, at: i }] }));
const play = (f, list) => { for (const [m, t] of list) { f.tick(t); f.note(m, t); } };

test('playing in time: right, early, late', () => {
  const f = createFollower({ steps: tune, mode: 'time', bpm: 60, start: 10 }); play(f, tune.map((s, i) => [s.notes[0].midi, 10 + i + (i === 2 ? -0.12 : i === 5 ? 0.15 : 0.01)])); const r = f.result(true);
  assert.deepEqual([r.right, r.early, r.late, r.wrong, r.missed], [6, 1, 1, 0, 0]); assert.equal(r.accuracy, 75); assert.equal(r.pitch, 100); assert.equal(r.offs[2].off, -120); assert.equal(r.offs.length, 8);
});
test('a wrong note, a missed note and one too many', () => {
  const f = createFollower({ steps: tune, mode: 'time', bpm: 60, start: 0 }); play(f, [[60, 0], [61, 1], [64, 2], [67, 4], [80, 4.5], [65, 5], [64, 6], [62, 7]]); f.tick(20); const r = f.result(true);
  assert.equal(f.marks.find((m) => m.step === 1).state, 'wrong'); assert.equal(f.marks.find((m) => m.step === 1).played, 61); assert.equal(f.marks.find((m) => m.step === 3).state, 'missed'); assert.equal(r.extra, 1); assert.equal(r.accuracy, 75);
});
test('a slip put right in time still counts as right', () => { const f = createFollower({ steps: tune, mode: 'time', bpm: 60 }); f.note(61, 0.95); assert.equal(f.note(62, 1.02).state, 'right'); });
test('at speed, a note is matched to its own place and not the next', () => { const steps = Array.from({ length: 16 }, (_, i) => ({ beat: i / 4, bar: 1, notes: [{ midi: 60, at: i }] })); const f = createFollower({ steps, mode: 'time', bpm: 120 }); for (let i = 0; i < 16; i++) assert.equal(f.note(60, i * 0.125 + 0.02).step, i); assert.equal(f.result(true).accuracy, 100); });
test('waiting: nothing moves until the right note', () => {
  const f = createFollower({ steps: tune, mode: 'wait' }); assert.equal(f.note(60).state, 'right'); assert.equal(f.at, 1); assert.equal(f.note(61).state, 'wrong'); assert.equal(f.at, 1); const m = f.note(62); assert.equal(m.state, 'wrong'); assert.ok(m.fixed); assert.equal(f.at, 2);
  for (const s of tune.slice(2)) f.note(s.notes[0].midi); assert.ok(f.done); const r = f.result(); assert.equal(r.right, 7); assert.equal(r.slips, 1); assert.equal(r.accuracy, 88);
});
test('a chord needs all its notes, in any order', () => { const f = createFollower({ steps: [{ beat: 0, bar: 1, notes: [60, 64, 67].map((midi, at) => ({ midi, at })) }], mode: 'wait' }); f.note(67); f.note(60); assert.ok(!f.done); assert.deepEqual(f.wanted().map((n) => n.midi), [64]); f.note(64); assert.ok(f.done); });
test('any octave, or any note at all, when asked', () => { assert.equal(createFollower({ steps: tune, mode: 'wait' }).note(72).state, 'wrong'); assert.equal(createFollower({ steps: tune, mode: 'wait', octave: true }).note(72).state, 'right'); assert.equal(createFollower({ steps: tune, mode: 'time', rhythm: true }).note(99, 0).state, 'right'); });
test('strictness changes what counts as on time', () => { for (const [onTime, state] of [[120, 'right'], [45, 'late']]) assert.equal(createFollower({ steps: tune, mode: 'time', bpm: 60, onTime }).note(60, 0.09).state, state); });

const run = (bad) => ({ mode: 'time', total: 8, accuracy: 100 - bad.length * 10, pitch: 90, off: 0, spread: 9, bars: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((b) => [b, { n: 4, bad: bad.includes(b) ? 3 : 0 }])) });
test('the worst bars come first', () => assert.deepEqual(worstBars({ 1: { n: 4, bad: 1 }, 2: { n: 4, bad: 0 }, 3: { n: 4, bad: 4 }, 4: { n: 8, bad: 4 } }).map((b) => b.bar), [3, 4, 1]));
test('history joins neighbouring trouble, and lets it go once it is fixed', () => {
  const t = emptyTake(); for (let i = 0; i < 3; i++) addRun(t, run([5, 6]), { day: '2026-01-01', bpm: 60 }); addRun(t, run([5, 6, 2]), { day: '2026-01-02', bpm: 60 }); const d = drills(t); assert.deepEqual([d[0].from, d[0].to], [4, 6]); assert.deepEqual([d[1].from, d[1].to], [1, 2]);
  for (let i = 0; i < 4; i++) addRun(t, run([]), { day: '2026-01-03', bpm: 60 }); assert.deepEqual(drills(t), []); assert.equal(t.runs.length, 8);
});
test('the best tempo only counts a whole, clean run in time', () => { const t = emptyTake(); addRun(t, { ...run([]), mode: 'wait' }, { day: 'd', bpm: 200 }); addRun(t, run([]), { day: 'd', bpm: 180, range: [1, 2] }); addRun(t, run([1, 2]), { day: 'd', bpm: 150 }); assert.equal(t.best, 0); addRun(t, run([]), { day: 'd', bpm: 96 }); assert.equal(t.best, 96); });
test('tempo steps', () => { assert.equal(nextTempo(100, 95), 105); assert.equal(nextTempo(100, 80), 100); assert.equal(nextTempo(100, 40), 95); assert.equal(nextTempo(98, 99, { target: 100 }), 100); assert.equal(nextTempo(110, 99, { target: 100 }), 110); assert.equal(nextTempo(31, 0), 30); });
