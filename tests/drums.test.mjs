import test from 'node:test';
import assert from 'node:assert/strict';
import { RUDIMENTS, FAMILIES, TRINITY_GRADE, readPattern, mirror, pickRudiment, rudiment } from '../js/rudiments.js';
import { KIT, readKit } from '../js/kit.js';
import { createDrill, addGo, emptyGoes, handsNote } from '../js/drill.js';

const sticking = (id) => readPattern(rudiment(id)).hits.map((h) => h.graces.toLowerCase() + h.part).join(' ');
test('all 40, once each, in order', () => { assert.deepEqual(RUDIMENTS.map((r) => r.n), Array.from({ length: 40 }, (_, i) => i + 1)); assert.equal(new Set(RUDIMENTS.map((r) => r.id)).size, 40); assert.deepEqual(Object.keys(FAMILIES).map((f) => RUDIMENTS.filter((r) => r.family === f).length), [15, 4, 11, 10]); for (const id in TRINITY_GRADE) assert.ok(rudiment(id), id); });
test('stickings', () => {
  assert.equal(sticking('paradiddle'), 'R L R R L R L L'); assert.equal(sticking('double-paradiddle'), 'R L R L R R L R L R L L'); assert.equal(sticking('paradiddle-diddle').slice(0, 11), 'R L R R L L'); assert.equal(sticking('flam-tap'), 'lR R rL L'); assert.equal(sticking('flam-accent'), 'lR L R rL R L'); assert.equal(sticking('pataflafla').slice(0, 11), 'lR L R rL l'); assert.equal(sticking('swiss-triplet').slice(0, 6), 'lR R L'); assert.equal(sticking('ratamacue'), 'llR L R L rrL R L R'); assert.equal(sticking('drag-paradiddle-1').slice(0, 13), 'R llR L R R L');
});
test('rolls have as many strokes as their name', () => { for (const [id, n] of Object.entries({ five: 5, six: 6, seven: 7, nine: 9, ten: 10, eleven: 11, thirteen: 13, fifteen: 15, seventeen: 17 })) assert.equal(readPattern(rudiment(id)).hits.length, n * 2, id); });
test('every pattern fills whole beats', () => { for (const r of RUDIMENTS) { const p = readPattern(r); assert.ok(Number.isInteger(p.beats), r.id); assert.ok(p.hits.every((h, i) => !i || h.beat > p.hits[i - 1].beat)); } });
test('leading with the left swaps everything', () => assert.equal(mirror(readPattern(rudiment('flam'))).hits.map((h) => h.graces + h.part).join(' '), 'RL LR'));
test('the random one is never the last one, and leans towards what needs work', () => {
  for (let i = 0; i < 40; i++) assert.notEqual(pickRudiment({ last: 'flam', families: ['flam'] }, () => i / 40).id, 'flam'); const stats = Object.fromEntries(RUDIMENTS.map((r) => [r.id, { n: 5, acc: 100 }])); stats.drag = { n: 5, acc: 0 }; let hits = 0; for (let i = 0; i < 440; i++) if (pickRudiment({ stats }, () => i / 440).id === 'drag') hits += 1; assert.ok(hits > 40 && hits < 60, `${hits}`);
});
test('kit exercises: two a grade, every line full, one thing per hand', () => { for (let g = 0; g <= 8; g++) assert.ok(KIT.filter((x) => x.grade === g).length >= 2); for (const x of KIT) { for (const b of x.bars) for (const k in b) { assert.equal(b[k].length, x.beats * x.sub, `${x.id} ${k}`); assert.match(b[k], /^[XxoOrlCDdhmf.]+$/); } const p = readKit(x); const seen = new Set(); for (const h of p.hits) { const k = `${h.beat}/${h.part}`; assert.ok(!seen.has(k), `${x.id}: ${k}`); seen.add(k); } } });

const pd = readPattern(rudiment('paradiddle')); const at = (h, bpm) => (h.beat * 60) / bpm;
const once = (tweak = (x) => x, bpm = 90, pat = pd) => { const d = createDrill(pat, { bpm, rounds: 4 }); for (let r = 0; r < 4; r++) pat.hits.forEach((h, i) => { const hit = tweak({ part: h.part, t: at(h, bpm) + (r * pat.beats * 60) / bpm }, i, r); if (hit) { d.tick(hit.t); d.hit(hit.part, hit.t); } }); d.tick(99); return d; };
test('a clean paradiddle is 100%', () => { const r = once().result(); assert.equal(r.accuracy, 100); assert.equal(r.total, 32); assert.equal(r.parts.R.n, 16); assert.equal(r.spread, 0); });
test('a dragging left hand is found out', () => { const r = once((h) => ({ ...h, t: h.t + (h.part === 'L' ? 0.024 : 0.002) })).result(); assert.equal(r.parts.L.off, 24); assert.equal(r.parts.R.off, 2); assert.equal(handsNote(r), 'Your left hand lands 22 ms after your right.'); });
test('the wrong hand, a missed hit and an extra one', () => { const d = once((h, i, r) => (r === 0 && i === 0 ? { ...h, part: 'L' } : r === 1 && i === 3 ? null : h)); d.hit('R', 50); const r = d.result(); assert.deepEqual([r.hand, r.missed, r.extra], [1, 1, 1]); assert.equal(d.round(0), 88); assert.equal(d.round(2), 100); assert.equal(r.right, 30); });
test('one pad with no hands is judged on time alone', () => assert.equal(once((h) => ({ ...h, part: null })).result().accuracy, 100));
test('grace notes and buzzes are not mistakes', () => {
  const f = readPattern(rudiment('flam')); const d = createDrill(f, { bpm: 60, rounds: 2 }); for (let r = 0; r < 2; r++) f.hits.forEach((h) => { const t = r * 2 + h.beat; if (t > 0.1) assert.equal(d.hit(h.graces, t - 0.03).state, 'grace'); assert.equal(d.hit(h.part, t).state, 'right'); }); d.tick(9); const r = d.result(); assert.equal(r.accuracy, 100); assert.equal(r.graces, 75);
  const z = readPattern(rudiment('buzz-roll')); const b = createDrill(z, { bpm: 80, rounds: 1 }); b.hit('R', 0); assert.equal(b.hit('R', 0.05).state, 'bounce'); assert.equal(b.hit('L', 0.375).state, 'right');
});
test('kit: the foot is its own thing, and a kit can name the drum', () => { const p = readKit(KIT.find((x) => x.id === 'k1-eighths')); const d = createDrill(p, { bpm: 80, rounds: 1 }); assert.equal(d.hit('K', 0).part, 'K'); assert.equal(d.hit('R', 0.01).part, 'R'); assert.equal(d.hit('K', 0.4).state, 'extra'); assert.equal(d.hit(null, 0.75, 'snare').part, 'L'); });
test('history keeps the fastest clean tempo', () => { const r = once().result(); const g = emptyGoes(); addGo(g, r, { day: 'd', bpm: 80 }); addGo(g, { ...r, accuracy: 70 }, { day: 'd', bpm: 120 }); assert.equal(g.best, 80); assert.deepEqual(g.goes[0].R, [0, 0]); });

import { LEVEL, LEVELS, makeRun, BARS } from '../js/runs.js';
import { findShift } from '../js/drill.js';
import { shiftFrom } from '../js/ear.js';
const seeded = (n) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
test('every rudiment has a level', () => { assert.equal(Object.keys(LEVEL).length, 40); for (const r of RUDIMENTS) assert.ok(LEVELS[LEVEL[r.id]], r.id); });
test('random runs fill ten bars exactly, with the rudiment in them', () => {
  for (const level of [1, 2, 3, 4, 5]) for (let n = 1; n < 80; n++) { const r = makeRun(level, {}, seeded(n * 977)); const what = `level ${level}, ${r.rudiment}, ${n}`; assert.equal(LEVEL[r.rudiment], level); assert.equal(r.beats, BARS * 4); assert.equal(new Set(r.hits.map((x) => x.bar)).size + new Set(r.rests.map((x) => x.bar)).size >= 10, true, what); const all = [...r.hits, ...r.rests].sort((a, b) => a.beat - b.beat); all.forEach((x, i) => { const to = all[i + 1]?.beat ?? r.beats; assert.ok(x.beat + x.len <= to + 1e-6, `${what}: overlap at ${x.beat}`); }); const own = r.hits.filter((x) => x.own).length; assert.ok(own >= 4 || level === 2, what); assert.ok(own < r.hits.length, `${what}: nothing but the rudiment`); assert.ok(r.hits.every((x) => x.beat < 40 && x.len > 0)); }
  const a = makeRun(3, {}, seeded(5)); assert.notDeepEqual(a.hits, makeRun(3, {}, seeded(6)).hits); assert.ok(makeRun(1, {}, seeded(3)).hits.filter((x) => !x.own).every((x) => x.len >= 0.5));
});
test('a steady delay is told apart from bad timing', () => {
  const pat = readPattern(rudiment('paradiddle')); const go = (ms, wobble = 0) => { const rnd = seeded(11); const raw = []; for (let r = 0; r < 4; r++) for (const x of pat.hits) raw.push({ part: x.part, t: 10 + ((r * pat.beats + x.beat) * 60) / 70 + ms / 1000 + (rnd() - 0.5) * wobble, drum: null }); return findShift([{ pat, bpm: 70, at: 10, onTime: 40, rounds: 4 }], raw); };
  assert.equal(go(0, 0.03), null); for (const ms of [60, 140, 260]) assert.ok(Math.abs(go(ms, 0.03) - ms) <= 15, `${ms}: ${go(ms, 0.03)}`); assert.equal(go(0, 0.5), null);
});
test('tapping along finds the delay', () => { const sent = Array.from({ length: 12 }, (_, i) => i * 0.75); const rnd = seeded(4); assert.ok(Math.abs(shiftFrom(sent, sent.map((t) => t + 0.18 + (rnd() - 0.5) * 0.05)) - 0.18) < 0.02); assert.equal(shiftFrom(sent, [1, 2]), null); assert.equal(shiftFrom(sent, sent.map(() => rnd() * 9)), null); });
