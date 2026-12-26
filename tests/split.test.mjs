// The splitter and the listener that uses it, run on a made-up band whose drums we know.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { drumsOnly, loadMaths, createSplitter, cutPiece, splitPiece, joinPieces, piecesOf, framesOf, STEP } from '../js/drumsplit.js';
import { createEars, pairEars } from '../js/listener.js'; import { hearSong, findPulse, makeChart, isRough, EAR } from '../js/hearsong.js'; import { band, compare } from './hearsong.test.mjs';
const read = (f) => { const b = readFileSync(new URL(`../models/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const split = createSplitter(await loadMaths(read('conv.wasm')), read('split/drums.bin')); const ears = pairEars(createEars(await loadMaths(read('conv.wasm')), read('listen.bin')), createEars(await loadMaths(read('conv.wasm')), read('listen2.bin')));
const { x, truth, beat } = band({ bars: 8, music: 0.3 }); const pieces = Array.from({ length: piecesOf(x) }, (_, i) => splitPiece(split, cutPiece(x, i))); const shares = joinPieces(x, pieces);
test('a song is cut in pieces that cover it exactly', () => { assert.equal(pieces.length, Math.ceil(framesOf(x) / STEP)); assert.equal(shares.length, framesOf(x) * 1024); const c = cutPiece(x, 1); const at = (STEP - 32) * 1024 - 2048; assert.equal(c[5000], x[at + 5000]); assert.equal(cutPiece(x, 0)[0], 0); });
test('the splitter gives drums their hits and leaves the band behind', () => {
  // Between 5 and 9 kHz there are only hats and snares, so nearly all of it is drums. Low down, long after a kick, only the bass and chords are left.
  const mean = (r, a, b) => { let s = 0; for (let k = a; k < b; k++) s += shares[r * 1024 + k]; return s / (b - a) / 255; }; const row = (t) => Math.round((t * 44100) / 1024); const on = truth.hat.slice(4, -4).map((t) => mean(row(t + 0.01), 465, 835)); const off = beat.slice(5, -5).map((t) => mean(row(t + 0.2), 18, 40)); const avg = (l) => l.reduce((a, b) => a + b, 0) / l.length; assert.ok(avg(on) > 0.6, `hats ${avg(on)}`); assert.ok(avg(off) < 0.5, `chords ${avg(off)}`);
});
test('with the drums split out, every hit of the band is charted and little is made up', () => {
  const s = hearSong(x, 44100, () => {}, { shares, read: ears }); assert.equal(isRough(s), false); const c = makeChart({ ...s, ...findPulse(s) }); for (const [k, v] of Object.entries(compare(c, truth, 0.04))) { assert.ok(v.found >= 0.9, `${k}: found ${v.found}`); assert.ok(v.extra <= 0.15, `${k}: extra ${v.extra}`); }
});
test('a song charted without the splitter is known as rough', () => { assert.ok(isRough({ found: {}, ear: 2 })); assert.ok(isRough({ found: {} })); assert.ok(isRough({ found: {}, ear: 3 })); assert.ok(isRough({ found: {}, ear: 4 })); assert.ok(!isRough({ found: {}, ear: EAR })); });

test('left and right are split together, and a song with one channel is the same on both sides', () => {
  const cut = cutPiece(x, 0); const one = pieces[0]; const both = splitPiece(split, cut, cut); let far = 0; for (let i = 0; i < one.length; i++) far = Math.max(far, Math.abs(one[i] - both[i])); assert.equal(far, 0);
  // All on the left: the drums are still found, and the share isn't halved.
  const left = splitPiece(split, cut, new Float32Array(cut.length)); const sum = (l) => l.reduce((a, b) => a + b, 0); assert.ok(sum(left) > sum(one) * 0.7, `${sum(left)} ${sum(one)}`);
});

test('the drums can be heard by themselves', () => {
  // With every share full, the sound comes back as it was, on the right side. With none, there's silence.
  const y = x.map((v, i) => v * 0.5 * Math.sin(i / 9000)); const all = drumsOnly([x, y], new Uint8Array(shares.length).fill(255)); let far = 0; for (let i = 0; i < x.length; i++) far = Math.max(far, Math.abs(all[0][i] - x[i]), Math.abs(all[1][i] - y[i])); assert.ok(far < 1e-3, `off by ${far}`); assert.ok(drumsOnly([x], new Uint8Array(shares.length))[0].every((v) => v === 0));
  // With the real shares, the snare is still there, less the bass under it, and the band between the drums has gone quiet.
  const [d] = drumsOnly([x], shares); assert.equal(d.length, x.length); const loud = (l, t, len) => { let s = 0; const a = Math.round(t * 44100); const n = Math.round(len * 44100); for (let i = a; i < a + n; i++) s += l[i] ** 2; return Math.sqrt(s / n); };
  const kept = (times, len) => times.reduce((a, t) => a + loud(d, t, len), 0) / times.reduce((a, t) => a + loud(x, t, len), 0); const hits = kept(truth.snare, 0.05); const gaps = kept(truth.hat.map((t) => t + 0.17), 0.06); assert.ok(hits > 0.4 && gaps < hits / 3, `hits ${hits}, gaps ${gaps}`);
});
