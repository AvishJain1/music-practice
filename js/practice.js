// Pieces and practice sessions. Pure logic, no DOM.
import { uid, todayKey, addDays, startOfWeek, streak, diffDays } from './dates.js';

export const emptyState = () => ({
  v: 1, pieces: [], sessions: [], running: null,
  metro: { bpm: 96, beats: [2, 1, 1, 1], sub: 1, sound: 'wood', volume: 0.8, trainerOn: false, trainer: { from: 80, to: 120, step: 4, bars: 4 }, gapOn: false, gap: { play: 3, rest: 1 } },
  groove: { id: 'rock', edits: {}, muted: [], countIn: true },
  settings: { theme: 'auto', goal: 30, a4: 440 },
});
export function migrate(s) {
  const e = emptyState();
  s.settings = { ...e.settings, ...s.settings };
  s.groove = { ...e.groove, ...s.groove };
  s.metro = { ...e.metro, ...s.metro };
  return s;
}
export const makePiece = (p) => ({ id: uid(), title: '', by: '', target: 0, notes: '', done: false, ...p });
export const addSession = (s, x) => { const e = { id: uid(), day: todayKey(), piece: null, min: 0, bpm: 0, note: '', ...x }; s.sessions.push(e); return e; };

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
