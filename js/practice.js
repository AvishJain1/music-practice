// Pieces and practice sessions. Pure logic, no DOM.
import { emptyKit } from './ekit.js';
import { uid, todayKey, addDays, startOfWeek, streak, diffDays } from './dates.js';

export const emptyState = () => ({
  v: 1, pieces: [], sessions: [], running: null,
  metro: { bpm: 96, beats: [2, 1, 1, 1], sub: 1, sound: 'wood', volume: 0.8, trainerOn: false, trainer: { from: 80, to: 120, step: 4, bars: 4 }, gapOn: false, gap: { play: 3, rest: 1 } },
  groove: { id: 'rock', edits: {}, muted: [], countIn: true },
  settings: { theme: 'auto', goal: 30, a4: 440 },
  // takes: what each score remembers of your runs. goes: the same for rudiments and drum exercises. own: music you added, as ABC.
  takes: {}, goes: {}, own: [], play: { mode: 'wait', other: false, faster: true }, drill: { faster: true, hear: true, lead: 'R', sound: true, run: 1, families: ['roll', 'diddle', 'flam', 'drag'] },
  ear: { source: 'mic', mic: null, timing: 'normal', octave: true, pads: null, shift: { mic: 0, midi: 0, keys: 0 }, kit: emptyKit() },
  // How you like to play your own songs. The songs themselves are in songs.js, because recordings are too big for here.
  song: { mode: 'time', rest: true, speed: 1, click: false, drums: false, sound: true, repeat: false },
});
export function migrate(s) {
  const e = emptyState();
  s.settings = { ...e.settings, ...s.settings };
  s.groove = { ...e.groove, ...s.groove };
  s.metro = { ...e.metro, ...s.metro }; s.play = { ...e.play, ...s.play }; s.drill = { ...e.drill, ...s.drill }; s.ear = { ...e.ear, ...s.ear }; s.ear.shift = { ...e.ear.shift, ...s.ear.shift }; s.ear.kit = { ...e.ear.kit, ...s.ear.kit }; 
  // Songs used to start out stopping at every hit. Playing along took its place, so everyone starts from there once.
  if (s.song && s.song.rest === undefined && s.song.mode === 'wait') s.song.mode = 'time'; s.song = { ...e.song, ...s.song };
  return s;
}
export const makePiece = (p) => ({ id: uid(), title: '', by: '', target: 0, notes: '', done: false, ...p });
export const addSession = (s, x) => { const e = { id: uid(), day: todayKey(), piece: null, min: 0, bpm: 0, note: '', ...x }; s.sessions.push(e); return e; };

/** Six weeks of made-up practice on three made-up entries, all marked `sample`. */
export function addExample(s, today = todayKey()) {
  let r = 9; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  const list = [['Gymnopédie No. 1', 'Erik Satie', 66], ['Autumn Leaves, walking bass', 'Joseph Kosma', 140], ['Minuet in G', 'Christian Petzold', 110]].map(([title, by, target], i) => makePiece({ title, by, target, done: i === 2, sample: true })); s.pieces.push(...list);
  for (let d = 41; d >= 1; d--) { if (rnd() < 0.2) continue; for (let k = rnd() < 0.4 ? 2 : 1; k; k--) { const p = list[Math.floor(rnd() * 3)]; addSession(s, { day: addDays(today, -d), piece: p.id, min: 8 + Math.floor(rnd() * 26), bpm: Math.round(p.target * (0.6 + 0.35 * (1 - d / 41) + rnd() * 0.04)), note: rnd() < 0.1 ? 'Bars 9 to 12 still uneven' : '', sample: true }); } }
  s.sessions.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}
export const hasExample = (s) => s.pieces.some((p) => p.sample) || s.sessions.some((x) => x.sample);
/** Takes the example out, but keeps an example piece you've since practised yourself. */
export function dropExample(s) {
  s.sessions = s.sessions.filter((x) => !x.sample); const used = new Set([...s.sessions.map((x) => x.piece), s.running?.piece]);
  s.pieces = s.pieces.filter((p) => !p.sample || used.has(p.id)); s.pieces.forEach((p) => delete p.sample);
}
export const forPiece = (s, id) => s.sessions.filter((x) => x.piece === id);
export const minutesOn = (s, day) => s.sessions.reduce((n, x) => n + (x.day === day ? x.min : 0), 0);
export function pieceState(s, p, today = todayKey()) {
  const list = forPiece(s, p.id);
  const last = list.reduce((d, x) => (x.day > d ? x.day : d), '');
  const best = Math.max(0, ...list.map((x) => x.bpm));
  return { last, days: last ? diffDays(today, last) : null, best, minutes: list.reduce((n, x) => n + x.min, 0), pct: p.target ? Math.min(100, Math.round((best / p.target) * 100)) : null };
}
/** What to practise next: longest left alone first, new pieces at the top, finished ones out. */
export function suggest(s, today = todayKey()) {
  return s.pieces.filter((p) => !p.done).map((p) => ({ p, st: pieceState(s, p, today) })).sort((a, b) => (b.st.days ?? 1e6) - (a.st.days ?? 1e6) || a.st.minutes - b.st.minutes);
}
export function week(s, today = todayKey()) {
  const start = startOfWeek(today);
  return Array.from({ length: 7 }, (_, i) => { const day = addDays(start, i); return { day, min: minutesOn(s, day) }; });
}
export function totals(s, today = todayKey()) {
  const days = [...new Set(s.sessions.filter((x) => x.min > 0).map((x) => x.day))];
  const since = addDays(today, -29);
  return { streak: streak(days, today), month: s.sessions.filter((x) => x.day >= since && x.day <= today).reduce((n, x) => n + x.min, 0), days: days.filter((d) => d >= since && d <= today).length };
}
/** Highest tempo per day for one piece, oldest first. */
export function tempoLine(s, id) {
  const m = new Map();
  for (const x of forPiece(s, id)) if (x.bpm) m.set(x.day, Math.max(m.get(x.day) || 0, x.bpm));
  return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([day, bpm]) => ({ day, bpm }));
}
export const runSeconds = (r, now = Date.now()) => (r ? r.banked + (r.since ? (now - r.since) / 1000 : 0) : 0);
