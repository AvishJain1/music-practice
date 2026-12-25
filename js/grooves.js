// Drum grooves, stepping through them, and marking how close you play. Pure logic, no audio.
// One letter per step: X accent, x normal, o soft, . nothing. `sub` is steps in a beat.
export const LANES = { hat: 'Hi-hat', ride: 'Ride', snare: 'Snare', kick: 'Kick' };
export const GROOVES = [
  { id: 'rock', name: 'Straight rock', meter: '4/4', beats: 4, sub: 2, bpm: 96, about: 'Eighths on the hat, snare on 2 and 4. Learn this one first.', hat: 'XxXxXxXx', snare: '..X...X.', kick: 'X...Xx..' },
  { id: 'four', name: 'Four on the floor', meter: '4/4', beats: 4, sub: 2, bpm: 120, about: 'Kick on every beat, hat in the gaps.', hat: '.X.X.X.X', snare: '..X...X.', kick: 'X.X.X.X.' },
  { id: 'funk', name: 'Sixteenth funk', meter: '4/4', beats: 4, sub: 4, bpm: 88, about: 'Soft snare notes between the loud ones make it move.', hat: 'XxxxXxxxXxxxXxxx', snare: '....X..o.o..X..o', kick: 'X.x....x..x.....' },
  { id: 'shuffle', name: 'Blues shuffle', meter: '4/4', beats: 4, sub: 3, bpm: 104, about: 'Long, short, long, short. Leave out the middle triplet.', hat: 'X.xX.xX.xX.x', snare: '...X.....X..', kick: 'X.....X.x...' },
  { id: 'swing', name: 'Jazz swing', meter: '4/4', beats: 4, sub: 3, bpm: 140, about: 'The ride carries the time. Close the hat on 2 and 4.', hat: '...x.....x..', ride: 'X..x.xX..x.x', snare: '.....o......', kick: 'o..o..o..o..' },
  { id: 'bossa', name: 'Bossa nova', meter: '4/4', beats: 4, sub: 4, bpm: 72, about: 'A heartbeat on the kick under a rim pattern that never settles.', hat: 'x.x.x.x.x.x.x.x.', snare: 'x..x..x...x..x..', kick: 'X..xX..xX..xX..x' },
  { id: 'waltz', name: 'Waltz', meter: '3/4', beats: 3, sub: 2, bpm: 120, about: 'One low, two high.', hat: 'x.X.X.', snare: '..o.o.', kick: 'X.....' },
  { id: 'ballad', name: 'Slow six', meter: '6/8', beats: 2, sub: 3, bpm: 56, about: 'Two big beats, each split in three. The tempo counts the big beats.', hat: 'XxxXxx', snare: '...X..', kick: 'X....x' },
  { id: 'five', name: 'Five in a bar', meter: '5/4', beats: 5, sub: 2, bpm: 112, about: 'Count it as three and two.', hat: 'XxxxxxXxxx', snare: '....X...X.', kick: 'X..x..X...' },
  { id: 'six', name: 'Six in a bar', meter: '6/4', beats: 6, sub: 2, bpm: 104, about: 'A bar of four with two more beats on the end.', hat: 'XxXxXxXxXxXx', snare: '..X...X...X.', kick: 'X...Xx..X..x' },
  { id: 'sixthree', name: 'Six as three and three', meter: '6/4', beats: 6, sub: 2, bpm: 120, about: 'The same six beats, felt as two groups of three.', hat: 'XxxxxxXxxxxx', snare: '....X.....X.', kick: 'X.....X..x..' },
  { id: 'seven', name: 'Seven eight', meter: '7/8', beats: 7, sub: 2, bpm: 200, about: 'Two, two, three. The tempo counts the eighths.', hat: 'X.x.X.x.X.x.x.', snare: '....X.....X...', kick: 'X.......X.....' },
  { id: 'own', name: 'Your own', meter: '4/4', beats: 4, sub: 4, bpm: 96, about: 'An empty bar. Press the squares to write a beat.', hat: '................', snare: '................', kick: '................' },
];
const LEVEL = { X: 1, x: 0.65, o: 0.3 };
export const NEXT = { '.': 'x', x: 'X', X: 'o', o: '.' };
export const steps = (g) => g.beats * g.sub;
/** A groove with any changes laid over it. Changes of the wrong length are ignored. */
export const withEdits = (g, edits) => { const out = { ...g }; for (const k of Object.keys(LANES)) if (/^[Xxo.]+$/.test(edits?.[k] || '') && edits[k].length === steps(g)) out[k] = edits[k]; return out; };
export const setStep = (line, i) => line.slice(0, i) + NEXT[line[i]] + line.slice(i + 1);

/** The step at `pos`, and where to go next. Bar -1 is the count-in. hits: { kick: 0 to 1, ... } */
export function step(g, bpm, pos) {
  const n = steps(g); const i = pos.i % n; const hits = {}; const count = pos.bar < 0;
  if (!count) for (const k of Object.keys(LANES)) { const v = LEVEL[g[k]?.[i]]; if (v) hits[k] = v; }
  const last = i + 1 >= n; return { now: { ...pos, i, bpm, beat: Math.floor(i / g.sub), sub: i % g.sub, hits, count: count && i % g.sub === 0 ? (i ? 1 : 2) : 0 }, next: { bar: pos.bar + (last ? 1 : 0), i: last ? 0 : i + 1, time: pos.time + 60 / bpm / g.sub } };
}

/** Compares what you play with what was written. Times in seconds; late is positive. */
export function createJudge(window = 0.13) {
  let due = []; let marks = [];
  const push = (m) => { marks = [...marks, m].slice(-32); return m; };
  return {
    expect(lane, time) { due.push({ lane, time }); },
    /** You hit a drum. Returns { off } in ms, or { extra: true } when nothing was near. */
    hit(lane, time) { const near = due.filter((d) => d.lane === lane && Math.abs(d.time - time) <= window).sort((a, b) => Math.abs(a.time - time) - Math.abs(b.time - time))[0]; if (!near) return push({ lane, extra: true }); due = due.filter((d) => d !== near); return push({ lane, off: Math.round((time - near.time) * 1000) }); },
    /** Notes that have gone by unplayed. */
    sweep(now, lanes) { const gone = due.filter((d) => d.time < now - window); due = due.filter((d) => d.time >= now - window); gone.filter((d) => lanes.includes(d.lane)).forEach((d) => push({ lane: d.lane, missed: true })); return gone.length; },
    score() { const hit = marks.filter((m) => m.off !== undefined); const of = hit.length + marks.filter((m) => m.missed).length; return { played: hit.length, of, extra: marks.filter((m) => m.extra).length, off: hit.length ? Math.round(hit.reduce((n, m) => n + m.off, 0) / hit.length) : 0, spread: hit.length ? Math.round(hit.reduce((n, m) => n + Math.abs(m.off), 0) / hit.length) : 0 }; },
    reset() { due = []; marks = []; },
  };
}
