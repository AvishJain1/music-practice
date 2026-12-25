// Follows a player through a piece and marks every note. Pure logic, no audio.
// steps: [{ beat, bar, notes: [{ midi, at, hand }] }], from score.js `chords`.
export const TIMING = { relaxed: { name: 'Relaxed', ms: 120 }, normal: { name: 'Normal', ms: 80 }, strict: { name: 'Strict', ms: 45 } };
const pc = (m) => ((m % 12) + 12) % 12;

/**
 * mode 'wait': the piece stands still until the right note comes. 'time': the piece keeps going.
 * onTime: ms either side that still counts as on time. octave: any octave will do. rhythm: any note will do.
 * Marks: { step, midi, state: 'right'|'early'|'late'|'wrong'|'missed', off?, played? }. Times in seconds.
 */
export function createFollower({ steps, mode = 'wait', bpm = 60, start = 0, onTime = 80, octave = false, rhythm = false }) {
  const from = steps[0]?.beat ?? 0; const due = (i) => start + ((steps[i].beat - from) * 60) / bpm;
  const todo = []; const marks = []; const extra = []; let at = 0; let slips = 0;
  steps.forEach((s, i) => s.notes.forEach((n) => todo.push({ step: i, midi: n.midi, at: n.at, bar: s.bar, state: null })));
  const same = (a, b) => rhythm || a === b || (octave && pc(a) === pc(b));
  // A note may be matched this far from where it belongs. Never past the middle of the beat, so slow pieces stay fair.
  const reach = Math.min(0.32, Math.max(0.14, 30 / bpm)); const close = (n, state, more) => { Object.assign(n, more, { state }); marks.push(n); return n; };
  const move = () => { while (at < steps.length && todo.every((n) => n.step !== at || n.state)) at += 1; };
  return {
    get at() { return at; }, get done() { return at >= steps.length; }, get marks() { return marks; }, due,
    /** The notes wanted now, or next. */
    wanted: () => todo.filter((n) => n.step === at && !n.state),
    /** You played `midi` at `t`. Returns the note it settled, or { state: 'wrong' | 'extra' } for one that isn't there. */
    note(midi, t = 0) {
      if (mode === 'wait') {
        const n = todo.find((x) => x.step === at && !x.state && same(x.midi, midi));
        if (!n) { if (at < steps.length) { slips += 1; const w = todo.find((x) => x.step === at && !x.state); if (w) (w.tries ||= []).push(midi); } return { state: 'wrong', step: at, played: midi }; }
        const tries = n.tries?.length; const out = close(n, tries ? 'wrong' : 'right', tries ? { played: n.tries[0], fixed: true } : {}); move(); return out;
      }
      const near = todo.filter((x) => !x.state && Math.abs(due(x.step) - t) <= reach).sort((a, b) => Math.abs(due(a.step) - t) - Math.abs(due(b.step) - t));
      const n = near.find((x) => same(x.midi, midi));
      if (n) { const off = Math.round((t - due(n.step)) * 1000); const out = close(n, Math.abs(off) <= onTime ? 'right' : off < 0 ? 'early' : 'late', { off }); move(); return out; }
      if (near[0]) { (near[0].tries ||= []).push(midi); return { state: 'wrong', step: near[0].step, played: midi }; }
      extra.push({ midi, t }); return { state: 'extra', played: midi };
    },
    /** Lets go of notes whose moment has passed. Returns them. */
    tick(t) { if (mode === 'wait') return []; const gone = todo.filter((n) => !n.state && due(n.step) + reach < t).map((n) => close(n, n.tries ? 'wrong' : 'missed', n.tries ? { played: n.tries[0] } : {})); move(); return gone; },
    /** Gives up on the current step and moves on (wait mode). */
    skip() { const gone = todo.filter((n) => n.step === at && !n.state).map((n) => close(n, 'missed')); move(); return gone; },
    result(all = false) { if (all) todo.filter((n) => !n.state).forEach((n) => close(n, 'missed')); return summarise(marks, { extra: extra.length, slips, mode, steps }); },
  };
}

export function summarise(marks, { extra = 0, slips = 0, mode = 'time', steps = [] } = {}) {
  const n = { right: 0, early: 0, late: 0, wrong: 0, missed: 0 }; const bars = {}; const offs = [];
  for (const m of marks) { n[m.state] += 1; const b = (bars[m.bar] ||= { n: 0, bad: 0 }); b.n += 1; if (m.state !== 'right') b.bad += 1; if (m.off !== undefined) offs.push({ beat: steps[m.step]?.beat ?? m.step, bar: m.bar, off: m.off, state: m.state }); }
  const total = marks.length; const pct = (x) => (total ? Math.round((x / total) * 100) : 0); const mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
  const off = mean(offs.map((o) => o.off));
  return { mode, total, ...n, extra, slips, accuracy: pct(n.right), pitch: pct(n.right + n.early + n.late), off: Math.round(off), spread: Math.round(Math.sqrt(mean(offs.map((o) => (o.off - off) ** 2)))), offs: offs.sort((a, b) => a.beat - b.beat), bars };
}
/** Bars with most trouble in one run, worst first. */
export const worstBars = (bars, max = 3) => Object.entries(bars).filter(([, b]) => b.bad).map(([bar, b]) => ({ bar: +bar, ...b, rate: b.bad / b.n })).sort((a, b) => b.bad * b.rate - a.bad * a.rate || a.bar - b.bar).slice(0, max);

// ---- what a piece remembers between runs
export const emptyTake = () => ({ runs: [], bars: {}, best: 0, sec: 0 });
/** Adds a run to a piece's history. Each bar keeps a trouble score that fades as it goes right. */
export function addRun(take, r, { day, bpm, sec = 0, range = null, hand = null }) {
  take.runs.push({ day, bpm, acc: r.accuracy, pitch: r.pitch, mode: r.mode, off: r.off, spread: r.spread, n: r.total, ...(range ? { range } : {}), ...(hand !== null ? { hand } : {}) }); if (take.runs.length > 200) take.runs.shift();
  for (const [b, x] of Object.entries(r.bars)) { const old = take.bars[b]; const now = x.bad / x.n; take.bars[b] = { t: +(old ? old.t * 0.6 + now * 0.4 : now).toFixed(3), n: (old?.n || 0) + x.n, bad: (old?.bad || 0) + x.bad }; }
  take.sec += sec; if (r.mode === 'time' && !range && r.accuracy >= 90) take.best = Math.max(take.best, bpm); return take;
}
/** Up to `max` stretches of bars worth going over, worst first. Neighbouring bars are joined, and one bar is added to run into it. */
export function drills(take, max = 3) {
  const bad = Object.entries(take?.bars || {}).filter(([b, x]) => x.t >= 0.2 && +b > 0).map(([b, x]) => ({ b: +b, t: x.t })).sort((x, y) => x.b - y.b); const groups = [];
  for (const x of bad) { const g = groups.at(-1); if (g && x.b - g.to <= 1 && x.b - g.from < 4) { g.to = x.b; g.t = Math.max(g.t, x.t); g.sum += x.t; } else groups.push({ from: x.b, to: x.b, t: x.t, sum: x.t }); }
  return groups.sort((a, b) => b.sum - a.sum).slice(0, max).map((g) => ({ from: Math.max(1, g.from - 1), to: g.to, trouble: g.t }));
}
/** The next tempo when you repeat something: up when it was clean, down when it fell apart. */
export function nextTempo(bpm, accuracy, { target = 320, floor = 30, step = 0.05 } = {}) {
  const d = Math.max(2, Math.round(bpm * step)); if (accuracy >= 92) return Math.min(Math.max(target, bpm), bpm + d); if (accuracy < 65) return Math.max(Math.min(floor, bpm), bpm - d); return bpm;
}
