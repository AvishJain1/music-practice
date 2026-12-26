// Changes you make to a song's chart. A bar you change is kept whole, just as you left it, and the rest of the chart goes on being worked out from the recording,
// so the sliders, a new tempo and even listening again leave your bars alone. Pure logic, tested.
import { TICKS } from './grid.js';
import { FAMILY, LIMB, padOf, toBeat, toTime } from './hearsong.js';
import { VOICES } from './drumnet.js';

export const HOW = { soft: 0.35, normal: 0.7, accent: 1 }; export const DIVS = [[4, 'Sixteenths'], [3, 'Triplets'], [6, 'Six to a beat'], [8, 'Eight to a beat']];
const lasts = (chart, b) => (chart.bars[b + 1] ?? chart.bars[b] + (chart.per * 60) / chart.bpm);
/** When something written at this tick of this bar sounds. */
export const timeAt = (chart, bar, tick) => { const from = chart.bars[bar]; return from + ((lasts(chart, bar) - from) * tick) / (chart.per * TICKS); };
const hitOf = (chart, bar, n) => { const t = Math.max(0, Math.round((n.t ?? timeAt(chart, bar, n.tick)) * 1e4) / 1e4); const drum = FAMILY[n.voice]; return { part: LIMB[drum], drum, voice: n.voice, pad: padOf(n.voice), sure: n.sure ?? 9, level: n.level, accent: n.level >= 0.95, graces: '', t, beat: t * (chart.bpm / 60), len: 1 / chart.sub, bar, step: (n.tick * chart.sub) / TICKS, ...(n.sure === undefined ? { mine: true } : {}) }; };
/** One bar of a chart, as { notes: [{ voice, tick, level, t, sure }], divs: [parts for each beat] }. A drum is written once at each place. */
export function takeBar(chart, bar) {
  const seen = new Set(); const notes = []; for (const x of chart.hits) { if (x.bar !== bar) continue; const tick = Math.round((x.step * TICKS) / chart.sub); const k = `${x.voice}${tick}`; if (seen.has(k)) continue; seen.add(k); notes.push({ voice: x.voice, tick, level: x.accent ? 1 : x.level, t: x.t, ...(x.mine ? {} : { sure: x.sure }) }); }
  return { notes, divs: Array.from({ length: chart.per }, (_, i) => { const d = chart.divs[bar * chart.per + i] || chart.sub; return d === 2 ? 4 : d; }) };
}
/** What to keep of a bar that was changed: where it is in the recording, and all that's in it. */
export const keepBar = (chart, bar, { notes, divs }) => ({ from: chart.bars[bar], to: lasts(chart, bar), per: chart.per, notes, divs });
/** The chart with your bars in it. If the tempo or the bar lines have moved since, your notes stay at their moments and are written on the new ones. `off`: pads to leave out. */
export function withEdits(chart, edits = [], off = []) {
  if (!edits.length) return off.length ? { ...chart, hits: chart.hits.filter((x) => !off.includes(x.pad)) } : chart; let hits = chart.hits; const divs = { ...chart.divs }; const mine = [];
  for (const e of [...edits].sort((a, b) => a.from - b.from)) {
    const long = e.to - e.from; const near = long * 0.06; let bar = 0; while (bar + 1 < chart.bars.length && chart.bars[bar + 1] <= e.from + near) bar += 1; const same = e.per === chart.per && Math.abs(chart.bars[bar] - e.from) < near && Math.abs(lasts(chart, bar) - e.to) < near;
    if (same) { hits = hits.filter((x) => x.bar !== bar).concat(e.notes.map((n) => hitOf(chart, bar, n))); e.divs.forEach((d, i) => { const k = bar * chart.per + i; if (d === chart.sub) delete divs[k]; else divs[k] = d; }); mine.push(bar); } else {
      hits = hits.filter((x) => x.t < e.from - 0.03 || x.t >= e.to - 0.03).concat(e.notes.map((n) => { const t = n.t ?? e.from + (long * n.tick) / (e.per * TICKS); let b = 0; while (b + 1 < chart.bars.length && chart.bars[b + 1] <= t + 0.02) b += 1; const from = chart.bars[b]; const div = (k) => divs[b * chart.per + k] || chart.sub; const x = Math.max(0, ((t - from) / (lasts(chart, b) - from)) * chart.per); const k = Math.min(chart.per - 1, Math.floor(x + 0.05)); const tick = Math.min(chart.per * TICKS - 1, k * TICKS + Math.round(Math.max(0, x - k) * div(k)) * (TICKS / div(k))); return hitOf(chart, b, { ...n, t, tick }); }));
      for (let b = bar; b < chart.bars.length && chart.bars[b] < e.to - near; b++) mine.push(b);
    }
  }
  return { ...chart, hits: hits.filter((x) => !off.includes(x.pad)).sort((a, b) => a.t - b.t || a.bar - b.bar), divs, mine: [...new Set(mine)] };
}
/** Puts a changed bar with the others, in place of any for the same stretch of the recording. With no bar, takes that stretch out. */
export function putBar(edits, one, { from, to } = one) { const out = edits.filter((e) => Math.min(e.to, to) - Math.max(e.from, from) < Math.min(e.to - e.from, to - from) * 0.5); return one && one.notes ? [...out, one] : out; }
/** Adds a note, or takes it out if it's there. A note in the same place at another loudness is made as loud as this instead. */
export function press({ notes, divs }, voice, tick, level = HOW.normal) { const was = notes.find((n) => n.voice === voice && n.tick === tick); if (was) { const other = (was.level >= 0.95 ? 1 : was.level < 0.45 ? 0.35 : 0.7) !== level; const rest = notes.filter((n) => n !== was); return { divs, notes: other ? [...rest, { ...was, level }] : rest }; } const hat = voice === 'open' ? 'closed' : voice === 'closed' ? 'open' : null; return { divs, notes: [...notes.filter((n) => n.tick !== tick || n.voice !== hat), { voice, tick, level }] }; }
/** Writes one beat in another number of parts. Each note goes to the nearest place there is now. */
export function divideBeat({ notes, divs }, beat, div) { const by = TICKS / div; const seen = new Set(); return { divs: divs.map((d, i) => (i === beat ? div : d)), notes: notes.map((n) => { if (Math.floor(n.tick / TICKS) !== beat) return n; const in1 = n.tick - beat * TICKS; const tick = beat * TICKS + Math.min(div - 1, Math.round(in1 / by)) * by; return tick === n.tick ? n : { voice: n.voice, level: n.level, tick }; }).filter((n) => { const k = `${n.voice}${n.tick}`; if (seen.has(k)) return false; seen.add(k); return true; }) }; }
/** The same bar to go somewhere else: what was played keeps its place in the bar, not its moment. */
export const copyOf = ({ notes, divs }) => ({ divs: [...divs], notes: notes.map(({ voice, tick, level }) => ({ voice, tick, level })) });
export const RUNG = ['crash', 'ride', 'closed', 'open', 'high', 'mid', 'snare', 'low', 'kick'].filter((v) => VOICES.includes(v));
