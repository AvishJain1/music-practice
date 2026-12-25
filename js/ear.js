// Turns a stream of sound into notes and hits. Pure logic: it takes numbers and returns events, so tests can feed it made-up sound.
import { detectPitch, noteOf } from './pitch.js';

/**
 * Finds the moment something is struck, from sudden rises in the brightness of the sound.
 * push(samples, time) takes a block and the time of its first sample, and returns [{ time, level }].
 */
export function createOnsets({ rate, floor = 0.004, gap = 0.05, rise = 2.1 }) {
  const hop = Math.round(rate / 250); let part = []; let last = 0; let slow = 0; let prev = 0; let quiet = -1; let n = 0;
  return { push(samples, time) {
    const out = [];
    for (let i = 0; i < samples.length; i++) {
      const d = samples[i] - last * 0.95; last = samples[i]; part.push(d * d); // tilts towards the high end, where an attack is
      if (part.length < hop) continue;
      const e = Math.sqrt(part.reduce((a, b) => a + b, 0) / hop); part = []; n += 1; const t = time + (i - hop + 1) / rate;
      if (n > 8 && e > floor && e > slow * rise + floor * 0.5 && e > prev * 1.35 && t - quiet > gap) { quiet = t; out.push({ time: t, level: e }); }
      prev = e; slow += (e - slow) * (e > slow ? 0.35 : 0.16);
    }
    return out;
  } };
}

/**
 * Finds single notes: { midi, time, cents, level }. A note counts once its pitch has held for a few looks in a row.
 * Its time is when it was struck, if the attack was heard, so the wait doesn't make you late.
 */
export function createNotes({ rate, a4 = 440, floor = 0.004, low = 40, high = 100 }) {
  const step = rate > 30000 ? 2 : 1; const r = rate / step; const size = 2048; const buf = new Float32Array(size); let have = 0; let since = 0; let odd = 0; let held = 0;
  const onsets = createOnsets({ rate, floor, gap: 0.07 }); let hits = []; let now = null; let cand = null; const look = Math.round(r * 0.012);
  return { push(samples, time) {
    const out = []; hits.push(...onsets.push(samples, time).map((o) => o.time));
    for (let i = 0; i < samples.length; i++) {
      if (step === 2) { odd ^= 1; if (odd) { held = samples[i]; continue; } }
      buf.copyWithin(0, 1); buf[size - 1] = step === 2 ? (held + samples[i]) / 2 : samples[i]; have += 1; since += 1;
      if (since < look || have < 700) continue; since = 0;
      const t = time + i / rate; let p = null; let level = 0;
      for (let k = size - 512; k < size; k++) level += buf[k] ** 2; level = Math.sqrt(level / 512);
      hits = hits.filter((x) => t - x < 0.4);
      if (level > Math.max(floor, 0.003)) { const short = buf.subarray(size - 1024); p = detectPitch(short, r, { min: 90, max: 2200, quiet: floor }); if (p === null || p < 185) p = detectPitch(buf, r, { min: 38, max: 2200, quiet: floor }) ?? p; }
      if (p === null) { cand = null; if (level < floor) now = null; continue; }
      const n = noteOf(p, a4); if (n.midi < low - 12 || n.midi > high) { cand = null; continue; }
      if (cand?.midi === n.midi) cand.k += 1; else cand = { midi: n.midi, k: 1, t: t - 0.02 };
      if (cand.k < 3) continue;
      const struck = hits.filter((x) => x <= t).at(-1); const again = now && struck !== undefined && struck > now.t + 0.06 && t - struck > (p < 185 ? 0.1 : 0.056); // long enough for a new pitch to have shown itself
      if (now && now.midi === n.midi && !again) continue;
      // Two attacks can't share one onset unless the pitch moved on without one, as in a slur.
      const own = struck !== undefined && (!now || struck > now.t + 0.03) && cand.t - struck < 0.16; const when = own ? struck : cand.t;
      now = { midi: n.midi, t: when }; out.push({ midi: n.midi, time: when, cents: n.cents, level });
    }
    return out;
  } };
}

export const rms = (b) => { let e = 0; for (const v of b) e += v * v; return Math.sqrt(e / b.length); };
const median = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
/** How loud a sound must be to count, from the loudness of a few seconds of an empty room. */
export const floorFrom = (levels) => Math.min(0.05, Math.max(0.003, +(median(levels) * 3).toFixed(4)));
/** The delay between clicks sent out and clicks heard back. Null when too few were heard, or they don't agree. Seconds. */
export function delayFrom(sent, heard, { max = 0.5 } = {}) {
  const gaps = sent.map((s) => heard.map((h) => h - s).filter((d) => d > -0.12 && d < max).sort((a, b) => Math.abs(a) - Math.abs(b))[0]).filter((d) => d !== undefined);
  if (gaps.length < Math.ceil(sent.length / 2)) return null; const m = median(gaps); const near = gaps.filter((g) => Math.abs(g - m) < 0.03); return near.length >= gaps.length * 0.6 ? +(near.reduce((a, b) => a + b, 0) / near.length).toFixed(4) : null;
}

/** How late taps land against the clicks someone was following. Wider than delayFrom, and forgiving of a wobble, because hands are. Seconds, or null. */
export function shiftFrom(sent, heard, { early = 0.15, late = 0.42 } = {}) { const d = heard.map((t) => sent.map((s) => t - s).filter((x) => x > -early && x < late).sort((a, b) => Math.abs(a) - Math.abs(b))[0]).filter((x) => x !== undefined); if (d.length < sent.length / 2) return null; const m = median(d); const near = d.filter((x) => Math.abs(x - m) < 0.07); return near.length >= d.length * 0.65 ? median(near) : null; }

// ---- MIDI
/** One MIDI message as { on, midi, level, channel }, or null when it isn't a note. */
export function readMidi(data) { const kind = data[0] & 0xf0; if (kind !== 0x90 && kind !== 0x80) return null; return { on: kind === 0x90 && data[2] > 0, midi: data[1], level: data[2] / 127, channel: data[0] & 15 }; }
const PADS = { 35: 'K', 36: 'K', 37: 'S', 38: 'S', 39: 'S', 40: 'S', 22: 'H', 26: 'H', 42: 'H', 44: 'H', 46: 'H', 49: 'H', 51: 'H', 52: 'H', 53: 'H', 55: 'H', 57: 'H', 59: 'H', 41: 'S', 43: 'S', 45: 'S', 47: 'S', 48: 'S', 50: 'S' };
/** Which part of the kit a General MIDI drum note is: K kick, S snare and toms, H hats and cymbals. */
export const padOf = (midi) => PADS[midi] || 'S';
