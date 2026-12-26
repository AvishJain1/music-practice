// The steps after the ear: comparing a song's hits with each other, and judging each one with everything around it.
import test from 'node:test'; import assert from 'node:assert/strict';
import { secondLook, moments } from '../js/secondlook.js'; import { clues, judge, weigh } from '../js/judge.js'; import { makeChart, newSet, faint, sortToms, EAR } from '../js/hearsong.js'; import { VOICES, BANDS } from '../js/drumnet.js';

const none = () => Object.fromEntries(VOICES.map((v) => [v, []])); const RATE = 100;
/** A song of snares every half second, half of them with a hi-hat, as pictures. The ear is sure of all of them but a few. */
const made = () => {
  const frames = 3200; const X = new Float32Array(frames * BANDS); const D = new Float32Array(frames * BANDS); const found = none(); const doubt = []; let r = 7; const noise = () => { r = (r * 16807) % 2147483647; return r / 2147483647 - 0.5; };
  for (let i = 0; i < X.length; i++) { X[i] = noise() * 0.3; D[i] = noise() * 0.3; }
  for (let n = 0; n < 60; n++) { const t = 0.5 + n * 0.5; const hat = n % 2 === 0; const f = Math.round(t * RATE); for (let q = 0; q < 10; q++) for (let k = 0; k < BANDS; k++) { const v = (k > 15 && k < 40 ? 2 : 0) + (hat && k > 50 ? 1.2 : 0); D[(f + q) * BANDS + k] += v * (1 - q / 12); X[(f + q) * BANDS + k] += v * (1 - q / 12); } found.snare.push([t, 4, 0]); const unsure = n % 10 === 4 || n % 10 === 7; found.closed.push([t, unsure ? 0 : hat ? 3 : -2, 0]); if (unsure) doubt.push([n, hat]); }
  return { found, pic: { X, D, frames }, doubt };
};
test('hits that sound alike in a song are read alike', () => {
  const { found, pic, doubt } = made(); const before = JSON.stringify(found); const now = secondLook(found, pic); assert.equal(JSON.stringify(found), before); const get = (n) => now.closed[n][1]; const yes = doubt.filter(([, h]) => h).map(([n]) => get(n)); const no = doubt.filter(([, h]) => !h).map(([n]) => get(n));
  assert.ok(Math.min(...yes) > Math.max(...no) + 1, `${yes} against ${no}`); assert.equal(now.snare.length, 60); assert.deepEqual(now.snare.map((x) => x[0]), found.snare.map((x) => x[0]));
});
test('a few hits are too few to learn from', () => { const { found, pic } = made(); const few = { ...none(), snare: found.snare.slice(0, 5) }; assert.equal(secondLook(few, pic), few); assert.deepEqual(secondLook(none(), pic), none()); });
test('what is struck together is one moment', () => { const m = moments({ ...none(), kick: [[1, 3, 0], [2, 3, 0]], closed: [[1.01, 2, 0], [2.2, -2, 0]] }); assert.equal(m.length, 2); assert.equal(m[0].of.length, 2); });

const beats = { at: (t) => t * 2, time: (x) => x / 2, one: 0, per: 4 };
/** Eighths on the hi-hat, kick and snare in turn on the beats. */
const groove = () => { const l = none(); for (let i = 0; i < 128; i++) { l.closed.push([i / 4, 3, 0]); if (i % 2 === 0) l[i % 4 ? 'snare' : 'kick'].push([i / 2 / 2, 5, 0]); } return l; };
test('a doubtful hi-hat in the middle of a steady run counts for more than a stray one', () => {
  const run = groove(); run.closed[64][1] = -0.8; const stray = groove(); stray.closed = stray.closed.filter((_, i) => i === 64); stray.closed[0][1] = -0.8; const at = (l) => judge(l, l, beats).closed.find((x) => x[0] === 16)[1]; assert.ok(at(run) > at(stray) + 0.5, `${at(run)} against ${at(stray)}`);
});
test('the judge gives every reading one back, at the same time, and copes with nothing at all', () => {
  const l = groove(); const j = judge(l, l, beats); for (const v of VOICES) { assert.deepEqual(j[v].map((x) => x[0]), l[v].map((x) => x[0])); assert.ok(j[v].every((x) => Number.isFinite(x[1]))); } assert.deepEqual(judge(none(), none(), beats), none()); const { rows } = clues(l, l, beats); assert.ok(rows.every((r) => r.length === rows[0].length && r.every(Number.isFinite))); assert.equal(weigh(rows[0]).length, 9);
});
test('a recording where nothing is clear gets higher bars, and a clear one none', () => {
  assert.equal(faint({ kick: Array.from({ length: 9 }, (_, i) => [i, 4]) }), 0); assert.ok(faint({ snare: Array.from({ length: 9 }, (_, i) => [i, -0.5]) }) > 2); assert.equal(faint({ kick: [] }), 0);
  const song = (sure) => { const l = groove(); for (const v of VOICES) l[v] = l[v].map((x) => [x[0], sure, 0]); return { found: l, ear: EAR, length: 32, bpm: 120, beats: Array.from({ length: 65 }, (_, i) => i / 2), env: [], fps: 100 }; }; assert.ok(makeChart(song(4), newSet()).hits.length > 180); assert.equal(makeChart(song(-1), { ...newSet() }).hits.length, 0);
});
test('turning the sensitivity up never takes notes away', () => { let s = 3; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; const l = none(); for (let i = 0; i < 256; i++) for (const v of ['kick', 'snare', 'closed']) if (rnd() < 0.5) l[v].push([i / 8, rnd() * 6 - 3, 0]); const song = { found: l, ear: EAR, length: 32, bpm: 120, beats: Array.from({ length: 65 }, (_, i) => i / 2), env: [], fps: 100 }; let last = 0; for (const sensitivity of [10, 30, 50, 70, 90]) { const n = makeChart(song, { ...newSet(), sensitivity, first: 0 }).hits.length; assert.ok(n >= last, `${n} at ${sensitivity}, ${last} before`); last = n; } });
test('the only rack tom in a song is the high tom', () => { const l = none(); for (let i = 0; i < 12; i++) { l.mid.push([i, 2, 0, 0.1]); l.high.push([i, 1.4, 0, 0.1]); l.low.push([i + 0.5, 3, 0, -0.4]); } const s = sortToms(l); assert.equal(s.mid.length, 0); assert.equal(s.high.length, 12); assert.equal(s.low.length, 12); });
