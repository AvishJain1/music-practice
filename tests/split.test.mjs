// The splitter and the listener that uses it, run on a made-up band whose drums we know.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { loadMaths, createSplitter, cutPiece, splitPiece, joinPieces, piecesOf, framesOf, STEP } from '../js/drumsplit.js';
import { createEars } from '../js/listener.js'; import { hearSong, findPulse, makeChart, isRough } from '../js/hearsong.js'; import { band, compare } from './hearsong.test.mjs';
const read = (f) => { const b = readFileSync(new URL(`../models/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const split = createSplitter(await loadMaths(read('conv.wasm')), read('split/drums.bin')); const ears = createEars(await loadMaths(read('conv.wasm')), read('listen.bin'));
const { x, truth, beat } = band({ bars: 8, music: 0.3 }); const pieces = Array.from({ length: piecesOf(x) }, (_, i) => splitPiece(split, cutPiece(x, i))); const shares = joinPieces(x, pieces);
test('a song is cut in pieces that cover it exactly', () => { assert.equal(pieces.length, Math.ceil(framesOf(x) / STEP)); assert.equal(shares.length, framesOf(x) * 1024); const c = cutPiece(x, 1); const at = (STEP - 32) * 1024 - 2048; assert.equal(c[5000], x[at + 5000]); assert.equal(cutPiece(x, 0)[0], 0); });
test('the splitter gives drums their hits and leaves the band behind', () => {
  // Between 5 and 9 kHz there are only hats and snares, so nearly all of it is drums. Low down, long after a kick, only the bass and chords are left.
  const mean = (r, a, b) => { let s = 0; for (let k = a; k < b; k++) s += shares[r * 1024 + k]; return s / (b - a) / 255; }; const row = (t) => Math.round((t * 44100) / 1024); const on = truth.hat.slice(4, -4).map((t) => mean(row(t + 0.01), 465, 835)); const off = beat.slice(5, -5).map((t) => mean(row(t + 0.2), 18, 40)); const avg = (l) => l.reduce((a, b) => a + b, 0) / l.length; assert.ok(avg(on) > 0.6, `hats ${avg(on)}`); assert.ok(avg(off) < 0.5, `chords ${avg(off)}`);
});
test('with the drums split out, every hit of the band is charted and little is made up', () => {
  const s = hearSong(x, 44100, () => {}, { shares, read: ears }); assert.equal(isRough(s), false); const c = makeChart({ ...s, ...findPulse(s) }); for (const [k, v] of Object.entries(compare(c, truth, 0.04))) { assert.ok(v.found >= 0.9, `${k}: found ${v.found}`); assert.ok(v.extra <= 0.15, `${k}: extra ${v.extra}`); }
});
test('a song charted without the splitter is known as rough', () => { assert.ok(isRough({ found: {}, ear: 2 })); assert.ok(isRough({ found: {} })); });
