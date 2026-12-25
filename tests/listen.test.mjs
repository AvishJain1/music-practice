import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotes, createOnsets, delayFrom, floorFrom, readMidi, padOf } from '../js/ear.js';
import { inKey, evenness, offClick, writeOut } from '../js/free.js';

const rate = 48000; const hz = (m) => 440 * 2 ** ((m - 69) / 12);
let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
/** Notes as [midi, start, length], with seven harmonics, a knock at the front and some hiss. */
function sound(list, len, { bowed = false, noise = 0.0005 } = {}) {
  const b = new Float32Array(len * rate);
  for (const [m, t, d = 0.5] of list) for (let i = 0, s = Math.round(t * rate); i < d * rate + 4000 && s + i < b.length; i++) {
    const x = i / rate; const env = (bowed ? Math.min(1, x / 0.04) : Math.exp(-x * 3) * Math.min(1, x / 0.003)) * (x > d ? Math.exp(-(x - d) * 60) : 1); let y = 0;
    for (let h = 1; h <= 7; h++) y += Math.sin(2 * Math.PI * hz(m) * h * x + h) * [1, 0.7, 0.4, 0.3, 0.2, 0.12, 0.08][h - 1]; if (!bowed && x < 0.012) y += (rnd() - 0.5) * 1.2; b[s + i] += y * env * 0.12;
  }
  for (let i = 0; i < b.length; i++) b[i] += (rnd() - 0.5) * 2 * noise; return b;
}
const hear = (ear, b) => { const out = []; for (let i = 0; i + 512 <= b.length; i += 512) out.push(...ear.push(b.subarray(i, i + 512), i / rate)); return out; };
const check = (list, opts, tol) => { const got = hear(createNotes({ rate }), sound(list, list.at(-1)[1] + 0.8, opts)); assert.deepEqual(got.map((n) => n.midi), list.map((n) => n[0])); got.forEach((n, i) => assert.ok(Math.abs(n.time - list[i][1]) < tol, `note ${i} was ${Math.round((n.time - list[i][1]) * 1000)} ms out`)); };

test('a struck scale is heard note by note, on time', () => check([60, 62, 64, 65, 67, 69, 71, 72].map((m, i) => [m, 0.3 + i * 0.3, 0.28]), {}, 0.012));
test('the same note played again counts again', () => check(Array.from({ length: 8 }, (_, i) => [67, 0.3 + i * 0.25, 0.22]), {}, 0.012));
test('low notes', () => check([36, 40, 43, 48, 45, 41].map((m, i) => [m, 0.3 + i * 0.4, 0.38]), {}, 0.02));
test('slurred notes with no attack are still separate', () => check([62, 64, 66, 67, 69].map((m, i) => [m, 0.3 + i * 0.3, 0.3]), { bowed: true }, 0.05));
test('quick notes', () => check([60, 64, 67, 72, 67, 64, 60].map((m, i) => [m, 0.3 + i * 0.2, 0.19]), {}, 0.02));
test('hiss alone is nothing', () => { const b = sound([[60, 9, 0.1]], 2, { noise: 0.003 }); assert.equal(hear(createNotes({ rate, floor: 0.008 }), b).length, 0); assert.equal(hear(createOnsets({ rate, floor: 0.008 }), b).length, 0); });
test('drum hits, down to sixteenths at 240 bpm', () => {
  const at = [0.3, 0.5, 0.7, 0.8, 0.9, 1, 1.0625, 1.125, 1.1875, 1.5, 2]; const b = new Float32Array(rate * 2.4); for (const t of at) for (let i = 0; i < 6000; i++) b[Math.round(t * rate) + i] += (rnd() - 0.5) * Math.exp(-i / 900) * 0.5 + Math.sin(i * 0.03) * Math.exp(-i / 1500) * 0.3;
  const got = hear(createOnsets({ rate }), b); assert.equal(got.length, at.length); got.forEach((o, i) => assert.ok(Math.abs(o.time - at[i]) < 0.008));
});
test('calibration: the delay is the middle of what was heard, and nonsense is refused', () => {
  const sent = [1, 1.45, 1.9, 2.35, 2.8, 3.25, 3.7, 4.15]; assert.equal(delayFrom(sent, sent.map((s, i) => s + 0.09 + (i % 2) * 0.004)), 0.092); assert.equal(delayFrom(sent, [...sent.map((s) => s + 0.1), 2.0]), 0.1);
  assert.equal(delayFrom(sent, [1.1, 1.6]), null, 'too few'); assert.equal(delayFrom(sent, sent.map((s, i) => s + i * 0.05)), null, 'all over the place'); assert.equal(floorFrom([0.001, 0.0012, 0.0009]), 0.003); assert.equal(floorFrom([0.01, 0.01, 0.4]), 0.03);
});
test('MIDI messages', () => { assert.deepEqual(readMidi([0x91, 60, 127]), { on: true, midi: 60, level: 1, channel: 1 }); assert.equal(readMidi([0x90, 60, 0]).on, false, 'a silent note-on is a note-off'); assert.equal(readMidi([0xb0, 64, 127]), null); assert.equal(padOf(36), 'K'); assert.equal(padOf(38), 'S'); assert.equal(padOf(42), 'H'); });
test('free practice: key, evenness, distance from the click', () => {
  assert.ok(inKey(66, 'G')); assert.ok(!inKey(65, 'G')); assert.ok(inKey(70, 'Bb')); assert.equal(evenness([0, 0.5, 1, 1.5, 2, 2.5]).stray, 0); assert.ok(evenness([0, 0.5, 1.1, 1.5, 2.1, 2.5]).stray > 10); assert.equal(evenness([0, 1]), null);
  const c = { time: 10, bpm: 60 }; assert.equal(offClick(10.03, c, 1), 30); assert.equal(offClick(10.97, c, 1), -30); assert.equal(offClick(10.52, c, 2), 20);
});
test('notes are written with only the accidentals they need', () => assert.equal(writeOut([60, 61, 61, 60, 73, 48, 84, 70]), "C ^C C =C ^c C, c' _B"));
