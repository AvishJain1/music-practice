import test from 'node:test';
import assert from 'node:assert/strict';
import { click, tapTempo, trainerBpm, barIsSilent, tempoTerm, clampBpm, resizeBeats } from '../js/rhythm.js';
import { detectPitch, noteOf, midiToFreq } from '../js/pitch.js';
import { emptyState, makePiece, addSession, suggest, pieceState, tempoLine, totals, week, runSeconds } from '../js/practice.js';

const run = (m, n) => { const out = []; let pos = { bar: 0, beat: 0, sub: 0, time: 0 }; for (let i = 0; i < n; i++) { const c = click(m, pos); out.push(c.now); pos = c.next; } return out; };

test('clicks land exactly on time, bar after bar', () => {
  const c = run({ bpm: 120, beats: [2, 1, 1], sub: 1 }, 3001);
  assert.ok(Math.abs(c[3000].time - 1500) < 1e-6);
  assert.deepEqual(c.slice(0, 4).map((x) => [x.bar, x.beat, x.level]), [[0, 0, 2], [0, 1, 1], [0, 2, 1], [1, 0, 2]]);
});
test('subdivisions are quieter, and silent under a silent beat', () => {
  assert.deepEqual(run({ bpm: 60, beats: [2, 0], sub: 2 }, 4).map((x) => x.level), [2, 0.5, 0, 0]);
  assert.equal(run({ bpm: 60, beats: [1], sub: 3 }, 2)[1].time.toFixed(4), '0.3333');
});
test('shrinking the bar while playing does not run past the end', () => {
  const c = click({ bpm: 60, beats: [2, 1], sub: 1 }, { bar: 0, beat: 5, sub: 0, time: 0 });
  assert.equal(c.now.beat, 1);
  assert.equal(c.next.beat, 0);
  assert.deepEqual(resizeBeats([2, 1], 4), [2, 1, 1, 1]);
});
test('the speed trainer climbs, stops at its target, and can slow down', () => {
  const t = { from: 80, to: 90, step: 4, bars: 2 };
  assert.deepEqual([0, 1, 2, 4, 6, 99].map((b) => trainerBpm(t, b)), [80, 80, 84, 88, 90, 90]);
  assert.equal(trainerBpm({ from: 100, to: 90, step: 4, bars: 1 }, 5), 90);
});
test('silent bars follow the pattern', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 7].map((b) => barIsSilent({ play: 3, rest: 1 }, b)), [false, false, false, true, false, true]);
  assert.ok(run({ bpm: 60, beats: [2], sub: 1, gap: { play: 1, rest: 1 } }, 2)[1].silent);
});
test('tapping finds the tempo, ignores one late tap, and restarts after a pause', () => {
  const tap = (times) => times.reduce((r, t) => tapTempo(r.taps, t), { taps: [] });
  assert.equal(tap([0, 500, 1000, 1500]).bpm, 120);
  assert.equal(tap([0, 500, 1000, 1700, 2200]).bpm, 120);
  assert.equal(tap([0, 500, 9000]).bpm, null);
});
test('tempo names and limits', () => {
  assert.deepEqual([40, 66, 100, 140, 300].map(tempoTerm), ['Grave', 'Adagio', 'Andantino', 'Allegro', 'Prestissimo']);
  assert.deepEqual([5, 999, 'x', 88.4].map(clampBpm), [20, 320, 100, 88]);
});
test('the tuner reads notes from low E on a bass to high C, within 3 cents', () => {
  for (const rate of [44100, 48000]) for (const midi of [28, 40, 45, 55, 69, 76, 84]) {
    const f = midiToFreq(midi);
    const buf = Float32Array.from({ length: 4096 }, (_, i) => { const t = (i / rate) * 2 * Math.PI * f; return 0.2 * (Math.sin(t) + 0.6 * Math.sin(2 * t + 1) + 0.4 * Math.sin(3 * t + 2)); });
    const n = noteOf(detectPitch(buf, rate));
    assert.equal(n.midi, midi);
    assert.ok(Math.abs(n.cents) <= 3, `${midi} at ${rate}: ${n.cents} cents`);
  }
});
test('silence and noise have no pitch', () => {
  let r = 1; const noise = Float32Array.from({ length: 4096 }, () => { r = (r * 16807) % 2147483647; return r / 1073741824 - 1; });
  assert.equal(detectPitch(new Float32Array(4096), 44100), null);
  assert.equal(detectPitch(noise, 44100), null);
});
test('note names and cents', () => {
  assert.deepEqual(noteOf(440), { midi: 69, name: 'A', octave: 4, cents: 0 });
  assert.deepEqual(noteOf(442, 442).cents, 0);
  assert.equal(noteOf(261.63).name + noteOf(261.63).octave, 'C4');
  assert.equal(noteOf(445).cents, 20);
});
test('suggestions: never played, then longest ago; learned pieces drop out', () => {
  const s = emptyState();
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((title) => makePiece({ title, target: 100 }));
  d.done = true; s.pieces = [a, b, c, d];
  addSession(s, { piece: a.id, day: '2026-05-10', min: 10, bpm: 60 }); addSession(s, { piece: b.id, day: '2026-05-01', min: 10, bpm: 80 });
  assert.deepEqual(suggest(s, '2026-05-11').map((x) => x.p.title), ['c', 'b', 'a']);
  assert.equal(pieceState(s, b, '2026-05-11').pct, 80);
});
test('tempo line keeps the best of each day; totals and week add up', () => {
  const s = emptyState();
  for (const [day, bpm] of [['2026-05-12', 90], ['2026-05-11', 70], ['2026-05-11', 84]]) addSession(s, { piece: 'p', day, bpm, min: 20 });
  assert.deepEqual(tempoLine(s, 'p'), [{ day: '2026-05-11', bpm: 84 }, { day: '2026-05-12', bpm: 90 }]);
  assert.deepEqual(totals(s, '2026-05-12'), { streak: 2, month: 60, days: 2 });
  assert.deepEqual(week(s, '2026-05-12').map((x) => x.min), [40, 20, 0, 0, 0, 0, 0]);
});
test('the practice timer survives pausing', () => {
  assert.equal(runSeconds({ banked: 60, since: 0 }, 5e6), 60);
  assert.equal(runSeconds({ banked: 60, since: 1000 }, 31000), 90);
});

test('the example comes out cleanly, except a piece you practised yourself', async () => {
  const { emptyState: fresh, addExample, dropExample, hasExample, addSession: add, makePiece: make } = await import('../js/practice.js'); const s = fresh(); s.pieces.push(make({ title: 'Mine' })); const before = structuredClone(s); addExample(s, '2026-06-30');
  assert.ok(hasExample(s) && s.sessions.length > 25 && s.pieces.length === 4); assert.ok(s.sessions.every((x) => x.day < '2026-06-30' && x.min > 0)); const copy = structuredClone(s); dropExample(copy); assert.deepEqual(copy, before);
  add(s, { piece: s.pieces[1].id, min: 5 }); dropExample(s); assert.equal(s.pieces.length, 2); assert.equal(s.sessions.length, 1); assert.ok(!hasExample(s));
});
