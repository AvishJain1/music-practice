// Tempo, tapping and the metronome's sequence of clicks. Pure logic, no audio.
export const MIN_BPM = 20;
export const MAX_BPM = 320;
export const clampBpm = (b) => Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(Number(b) || 100)));

const TERMS = [[45, 'Grave'], [60, 'Largo'], [72, 'Adagio'], [92, 'Andante'], [108, 'Andantino'], [120, 'Moderato'], [132, 'Allegretto'], [160, 'Allegro'], [184, 'Vivace'], [208, 'Presto'], [Infinity, 'Prestissimo']];
export const tempoTerm = (bpm) => TERMS.find(([max]) => bpm < max)[1];

/** Average tempo of recent taps. A pause over two seconds starts again. Times in ms. */
export function tapTempo(taps, now) {
  const list = taps.length && now - taps.at(-1) < 2000 ? [...taps, now].slice(-8) : [now];
  if (list.length < 2) return { taps: list, bpm: null };
  const gaps = list.slice(1).map((t, i) => t - list[i]).sort((a, b) => a - b);
  // The median ignores one late tap.
  const mid = gaps.length % 2 ? gaps[(gaps.length - 1) / 2] : (gaps[gaps.length / 2 - 1] + gaps[gaps.length / 2]) / 2;
  return { taps: list, bpm: clampBpm(60000 / mid) };
}

/** Tempo for a bar when the speed trainer is on: up by `step` every `bars`, stopping at `to`. */
export function trainerBpm(t, bar) {
  const dir = t.to >= t.from ? 1 : -1;
  const v = t.from + dir * Math.abs(t.step) * Math.floor(bar / Math.max(1, t.bars));
  return dir > 0 ? Math.min(t.to, v) : Math.max(t.to, v);
}
/** With "silent bars" on, some bars make no sound so you keep the time yourself. */
export const barIsSilent = (g, bar) => bar % (g.play + g.rest) >= g.play;

/**
 * The next click after `pos` = { bar, beat, sub, time }.
 * m: { bpm, beats: [0|1|2...], sub, trainer?, gap? }. Beat levels: 0 silent, 1 normal, 2 accent.
 */
export function click(m, pos) {
  const beat = Math.min(pos.beat, m.beats.length - 1);
  const bpm = m.trainer ? trainerBpm(m.trainer, pos.bar) : m.bpm;
  const silent = !!m.gap && barIsSilent(m.gap, pos.bar);
  const level = pos.sub === 0 ? m.beats[beat] : m.beats[beat] ? 0.5 : 0;
  let next = { bar: pos.bar, beat, sub: pos.sub + 1, time: pos.time + 60 / bpm / m.sub };
  if (next.sub >= m.sub) next = { ...next, sub: 0, beat: beat + 1 };
  if (next.beat >= m.beats.length) next = { ...next, beat: 0, bar: pos.bar + 1 };
  return { now: { ...pos, beat, bpm, level: silent ? 0 : level, silent }, next };
}
/** Ways of grouping a bar, with an accent at the start of each group. */
export const GROUPS = [['5/4', '3+2'], ['5/4', '2+3'], ['6/4', '3+3'], ['6/4', '2+2+2'], ['6/4', '4+2'], ['7/8', '2+2+3'], ['7/8', '3+2+2'], ['8/8', '3+3+2'], ['9/8', '2+2+2+3'], ['10/8', '3+3+2+2'], ['11/8', '3+3+3+2'], ['12/8', '3+3+3+3']];
export const groupBeats = (g) => g.split('+').flatMap((n) => Array.from({ length: +n }, (_, i) => (i ? 1 : 2)));
export const resizeBeats = (beats, n) => Array.from({ length: n }, (_, i) => beats[i] ?? 1);
