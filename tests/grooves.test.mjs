import test from 'node:test';
import assert from 'node:assert/strict';
import { GROOVES, LANES, step, steps, withEdits, setStep, createJudge } from '../js/grooves.js';
import { GROUPS, groupBeats } from '../js/rhythm.js';

test('every groove fills its bar', () => { assert.equal(new Set(GROOVES.map((g) => g.id)).size, GROOVES.length); for (const g of GROOVES) for (const k of Object.keys(LANES)) if (g[k]) assert.match(g[k], new RegExp(`^[Xxo.]{${steps(g)}}$`), `${g.id} ${k}`); assert.ok(GROOVES.some((g) => g.meter === '6/4' && g.beats === 6)); });
test('groups add up, with an accent on each', () => { for (const [m, g] of GROUPS) assert.equal(groupBeats(g).length, +m.split('/')[0], `${m} ${g}`); assert.deepEqual(groupBeats('3+2'), [2, 1, 1, 2, 1]); });
test('steps through the bar in time, after a count-in', () => {
  const g = GROOVES[0]; let pos = { bar: -1, i: 0, time: 0 }; const seen = []; for (let k = 0; k < 17; k++) { const s = step(g, 120, pos); seen.push(s.now); pos = s.next; }
  assert.deepEqual(seen.slice(0, 8).map((s) => s.count), [2, 0, 1, 0, 1, 0, 1, 0]); assert.ok(seen.slice(0, 8).every((s) => !Object.keys(s.hits).length)); assert.equal(seen[8].time, 2); assert.deepEqual(seen[8].hits, { hat: 1, kick: 1 }); assert.deepEqual([seen[10].beat, seen[10].hits.snare], [1, 1]); assert.equal(seen[16].bar, 1); assert.equal(seen[16].time, 4);
});
test('changes are kept only when they fit', () => { const g = GROOVES[0]; assert.equal(withEdits(g, { kick: 'xxxxxxxx' }).kick, 'xxxxxxxx'); assert.equal(withEdits(g, { kick: 'xx', hat: '<b>xxxxx' }).kick, g.kick); assert.equal(setStep('x.', 1), 'xx'); assert.equal(setStep('o', 0), '.'); });
test('playing is marked against the nearest note', () => {
  const j = createJudge(); for (const t of [1, 1.5, 2, 2.5]) j.expect('snare', t); assert.deepEqual(j.hit('snare', 1.02), { lane: 'snare', off: 20 }); assert.equal(j.hit('snare', 1.49).off, -10); assert.equal(j.hit('snare', 1.51).extra, true, 'one note, one hit'); assert.equal(j.hit('kick', 2).extra, true); assert.equal(j.sweep(2.2, ['snare']), 1); assert.equal(j.sweep(2.2, ['snare']), 0);
  assert.deepEqual(j.score(), { played: 2, of: 3, extra: 2, off: 5, spread: 15 }); j.reset(); assert.equal(j.score().of, 0);
});
