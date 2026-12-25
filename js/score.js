// Reads a parsed piece of ABC notation into a list of notes to play, with times in beats. Pure logic, no page.
// Every note keeps `at`, its place in the ABC text, which is how a played note finds its printed one.
const STEPS = [0, 2, 4, 5, 7, 9, 11];
const ALTER = { sharp: 1, flat: -1, natural: 0, dblsharp: 2, dblflat: -2 };
const EPS = 1e-6;

const keyMap = (key) => { const m = {}; for (const a of key?.accidentals || []) m[a.note.toLowerCase()] = ALTER[a.acc] ?? 0; return m; };

/** One voice as written: bars of notes, with the repeat signs around them. */
function readVoice(parts, voice, hand) {
  const bars = []; let bar = { items: [], start: false, end: false, ending: null, len: 0 }; let sig = {}; let acc = {}; let squeeze = 1;
  const close = (el) => {
    if (bar.items.length || bar.len) { bars.push(bar); bar = { items: [], start: false, end: false, ending: null, len: 0 }; } else if (bars.length && !el) return;
    acc = {}; if (!el) return;
    if (/right_repeat|dbl_repeat/.test(el.type) && bars.length) bars.at(-1).end = true;
    if (/left_repeat|dbl_repeat/.test(el.type)) bar.start = true;
    if (el.startEnding) bar.ending = String(el.startEnding).split(/[^\d]+/).filter(Boolean).map(Number);
  };
  for (const { items, key } of parts) {
    if (key) sig = keyMap(key);
    for (const el of items) {
      if (el.el_type === 'key') sig = keyMap(el);
      if (el.el_type === 'bar') close(el);
      if (el.el_type !== 'note') continue;
      if (el.startTriplet) squeeze = el.tripletMultiplier || 1;
      const dur = el.duration * 4 * squeeze; if (el.endTriplet) squeeze = 1;
      for (const g of el.gracenotes || []) if (g.accidental) acc[g.pitch] = ALTER[g.accidental] ?? 0;
      const grace = (el.gracenotes || []).length > 0;
      const pitches = (el.pitches || []).map((p, k) => {
        const letter = 'cdefgab'[((p.pitch % 7) + 7) % 7]; const oct = Math.floor(p.pitch / 7);
        if (p.accidental) acc[p.pitch] = ALTER[p.accidental] ?? 0;
        return { k, midi: 60 + oct * 12 + STEPS[((p.pitch % 7) + 7) % 7] + (acc[p.pitch] ?? sig[letter] ?? 0), tie: !!(p.startTie || el.startTie) };
      });
      bar.items.push({ beat: bar.len, dur, pitches, at: el.startChar, voice, hand, grace }); bar.len += dur;
    }
  }
  close(); return bars;
}

/** The order bars are played in, following repeats and first and second endings. */
export function playOrder(bars) {
  const out = []; let from = 0; let pass = 1; let i = 0; let guard = 0;
  while (i < bars.length && guard++ < 4000) {
    const b = bars[i];
    if (b.start && i !== from) { from = i; pass = 1; }
    if (b.ending && !b.ending.includes(pass)) { // skip this ending, up to where the next one starts
      i += 1; while (i < bars.length && !bars[i].ending && !bars[i - 1].end && !bars[i].start) i += 1; continue;
    }
    out.push(i);
    if (b.end) { const more = bars[i + 1]?.ending?.some((n) => n > pass); if (pass < 2 || more) { if (pass < (more ? 9 : 2)) { pass += 1; i = from; continue; } } pass = 1; from = i + 1; }
    i += 1;
  }
  return out;
}

/**
 * tune: what abcjs makes of the text. Returns { notes, bars, beats, bpm, meter }.
 * notes: { midi, beat, dur, bar, at, hand, voice }, in playing order. bar is the printed bar, from 0.
 * bars: { n, beat, len, pass } for every bar in playing order.
 */
export function readTune(tune, { repeats = true } = {}) {
  const voices = []; const meter = tune.getMeterFraction?.() || { num: 4, den: 4 };
  for (const line of tune.lines) {
    if (!line.staff) continue;
    let v = 0;
    line.staff.forEach((st, s) => st.voices.forEach((items) => { voices[v] ||= { parts: [], hand: line.staff.length > 1 ? s : null }; voices[v].parts.push({ items, key: st.key }); v += 1; }));
  }
  const read = voices.map((v, i) => readVoice(v.parts, i, v.hand)); if (!read.length || !read[0].length) return { notes: [], bars: [], beats: 0, bpm: 90, meter };
  const lead = read[0]; const order = repeats ? playOrder(lead) : lead.map((_, i) => i); const notes = []; const bars = []; let beat = 0; let printed = 0;
  // A bar split by a repeat sign is still one bar to whoever is counting.
  const full = (meter.num / meter.den) * 4; const number = []; let left = 0; lead.forEach((b, i) => { if (i === 0 && b.len < full - EPS) { number.push(0); return; } if (left > EPS && Math.abs(left - b.len) < EPS) { number.push(printed); left = 0; return; } printed += 1; number.push(printed); left = b.len < full - EPS && i < lead.length - 1 ? full - b.len : 0; });
  const seen = {}; const open = new Map();
  order.forEach((i) => {
    seen[i] = (seen[i] || 0) + 1; const len = lead[i].len; bars.push({ n: number[i], index: i, beat, len, pass: seen[i] });
    read.forEach((bs, v) => { for (const it of bs[i]?.items || []) for (const p of it.pitches) {
      const key = `${v}/${p.midi}`; const held = open.get(key); const t = beat + it.beat;
      if (held && Math.abs(held.beat + held.dur - t) < 1e-4) { held.dur += it.dur; if (!p.tie) open.delete(key); continue; }
      const n = { midi: p.midi, beat: t, dur: it.dur, bar: number[i], at: it.at, k: p.k, hand: it.hand, voice: v, ...(it.grace ? { grace: true } : {}) }; notes.push(n); if (p.tie) open.set(key, n); else open.delete(key);
    } });
    beat += len;
  });
  notes.sort((a, b) => a.beat - b.beat || a.midi - b.midi);
  const q = tune.metaText?.tempo; const bpm = q?.bpm ? q.bpm * (q.duration?.[0] ?? 0.25) * 4 : 90;
  return { notes, bars, beats: beat, bpm, meter, uneven: read.some((bs) => bs.length !== lead.length || bs.some((b, i) => Math.abs(b.len - lead[i].len) > 1e-3)) };
}

/** What the metronome counts in: { unit, count }, the unit in quarter notes. Six eight counts two dotted beats. */
export const pulse = ({ num, den }) => (den >= 8 && num % 3 === 0 ? { unit: 12 / den, count: num / 3 } : { unit: 4 / den, count: num });

/** Notes that start together, as one thing to play. `hand` 0 is the right hand, 1 the left, null both. */
export function chords(notes, hand = null) {
  const out = [];
  for (const n of notes) { if (hand !== null && n.hand !== null && n.hand !== hand) continue; const last = out.at(-1); if (last && Math.abs(last.beat - n.beat) < 1e-3) { if (!last.notes.some((m) => m.midi === n.midi)) last.notes.push(n); } else out.push({ beat: n.beat, bar: n.bar, notes: [n] }); }
  return out;
}
