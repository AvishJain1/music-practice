// Real drum notation: five lines, a percussion clef, hands with their stems up and feet with their stems down. How notes are grouped is pure logic, tested.
import { h } from './ui.js';

/** Where each voice sits, in half spaces down from the top line, and its note head. As in the Percussive Arts Society's guide. */
export const PLACE = {
  crash: [-2, 'x'], closed: [-1, 'x'], open: [-1, 'o'], ride: [0, 'x'], high: [1, 'n'], mid: [2, 'n'], snare: [3, 'n'], low: [5, 'n'], kick: [7, 'n'], pedal: [9, 'x'],
};
export const VOICE_NAME = { crash: 'crash', closed: 'hi-hat', open: 'open hi-hat', ride: 'ride', high: 'high tom', mid: 'mid tom', snare: 'snare', low: 'floor tom', kick: 'kick', pedal: 'hi-hat pedal' };
export const isFoot = (v) => v === 'kick' || v === 'pedal';

/** What a length looks like: flags or beams, and a dot. `n` steps, with `sub` steps to a beat. In sixes the beat is a dotted quarter. */
export function lookOf(n, sub, six = false) {
  if (six) return { beams: n >= 4 ? 0 : n >= 2 ? 1 : 2, dot: n === 3 };
  if (sub === 6) return { beams: n >= 4 ? 0 : n >= 2 ? 1 : 2, dot: n === 3 || n === 6 };
  if (sub === 3) return { beams: n >= 2 ? 0 : 1, dot: false };
  const len = n / sub; return { beams: len > 0.99 ? 0 : len > 0.49 ? 1 : len > 0.24 ? 2 : 3, dot: Math.abs(len - 0.75) < 0.01 || Math.abs(len - 0.375) < 0.01 };
}
/** Splits a gap into rests that can be written, biggest at the end so the beat stays easy to see. Returns [[at, steps]]. */
export function restsIn(from, to, sub) { const out = []; let a = from; while (a < to) { let n = 1; while (n * 2 <= to - a && a % (n * 2) === 0 && n * 2 <= sub) n *= 2; if (sub === 3) n = 1; out.push([a, n]); a += n; } return out; }
/**
 * One bar as two voices. hits: [{ step, voice, i }]. Returns { hands, feet }: for each, beats of { notes: [{ step, len, hits }], rests: [[step, steps]] }.
 * A note lasts until the next one in its voice, or to the end of the beat. A voice with nothing in the bar has null.
 * divs: how many parts each beat is in, when they aren't all `sub`. Then a step can fall between two of the usual ones, and each beat counts its own parts.
 */
export function layBar(hits, beats, sub, divs = null) {
  if (divs) hits = hits.map((x) => { const b = Math.min(beats - 1, Math.floor(x.step / sub + 1e-6)); return { ...x, b, k: Math.round((x.step / sub - b) * divs[b]) }; });
  const voice = (list) => { if (!list.length) return null; return Array.from({ length: beats }, (_, b) => { const n = divs ? divs[b] : sub; const mine = list.map((x) => (divs ? x : { ...x, b: Math.floor(x.step / sub), k: x.step % sub })).filter((x) => x.b === b); const at = [...new Set(mine.map((x) => x.k))].sort((p, q) => p - q); const put = (k) => (divs ? (b + k / n) * sub : b * sub + k); return { sub: n, step: b * sub, notes: at.map((s, k) => ({ step: put(s), len: (at[k + 1] ?? n) - s, hits: mine.filter((x) => x.k === s) })), rests: at.length ? restsIn(0, at[0], n).map(([a, m]) => [put(a), m]) : [[b * sub, n]] }; }); };
  return { hands: voice(hits.filter((x) => !isFoot(x.voice))), feet: voice(hits.filter((x) => isFoot(x.voice))) };
}
/** The time signature to print: sixes are written in eighths. */
export const timeOf = (beats, sub) => (sub === 6 ? [beats * 3, 8] : [beats, 4]);

const GAP = 10; const TOP = 52; const Y = (p) => TOP + (p * GAP) / 2; const TALL = 156;
const head = (kind, x, y) => (kind === 'n' ? h`<ellipse class="hd" cx="${x}" cy="${y}" rx="6.1" ry="4.6" transform="rotate(-20 ${x} ${y})"/>` : h`<path class="xh" d="M${x - 4.8} ${y - 4.6}l9.6 9.2M${x + 4.8} ${y - 4.6}l-9.6 9.2"/>${kind === 'o' ? h`<circle class="op" cx="${x}" cy="${y - 13}" r="3.6"/>` : ''}`);
const REST = [(x, y) => `M${x - 3} ${y - 14}l6.5 8-5 6.5 6.5 9c-5.5-2-8 1.5-3.5 6-8-3-8.5-9.5-2-9.5l-5.5-8 5-6z`, (x, y) => `M${x - 4} ${y - 5}a2.8 2.8 0 105.6 0a2.8 2.8 0 10-5.6 0M${x + 1} ${y - 4}q3.5 1 5.5-4l-5.5 18`, (x, y) => `M${x - 3} ${y - 5}a2.8 2.8 0 105.6 0a2.8 2.8 0 10-5.6 0M${x + 2} ${y - 4}q3.5 1 5.5-4l-7.5 24M${x - 5} ${y + 5}a2.8 2.8 0 105.6 0a2.8 2.8 0 10-5.6 0M${x} ${y + 6}q3.5 1 5-3`];
const rest = (x, y, n, sub, six) => { const { beams, dot } = lookOf(n, sub, six); const k = Math.min(2, beams); return h`<path class="rst ${k ? 'thin' : ''}" d="${REST[k](x, y)}"/>${dot ? h`<circle class="hd" cx="${x + 11}" cy="${y - 4}" r="1.8"/>` : ''}`; };

/** Stems, beams and flags for one voice's beat. dir is -1 for hands (up) and 1 for feet (down). */
function sticks({ notes, step }, X, sub, dir, six, whole) {
  if (!notes.length) return ''; const ys = notes.map((n) => n.hits.map((x) => Y(PLACE[x.voice][0]))); const far = dir < 0 ? Math.min(...ys.flat()) - 31 : Math.max(...ys.flat()) + 27; const bar = dir < 0 ? Math.min(far, Y(-2) - 24) : Math.max(far, Y(7) + 27); const sx = notes.map((n) => X(n.step) - dir * 5.6); const look = notes.map((n) => lookOf(n.len, sub, six)); const lines = [];
  for (let k = 1; k <= 3; k++) notes.forEach((_, i) => { if (look[i].beams < k) return; const y = bar - dir * (k - 1) * 6.5; const nx = look[i + 1]?.beams >= k; const pv = look[i - 1]?.beams >= k; if (nx) lines.push([sx[i], y, sx[i + 1]]); else if (!pv && notes.length > 1 && look.some((l, j) => j !== i && l.beams)) lines.push(i + 1 < notes.length ? [sx[i], y, sx[i] + 9] : [sx[i] - 9, y, sx[i]]); });
  const alone = notes.length === 1 || look.filter((l) => l.beams).length < 2; const three = (sub === 3 || six) && (notes.length > 1 || Math.abs(notes[0].step - step) > 0.01); const mid = (X(step) + X(step + (whole * (sub - 1)) / sub)) / 2;
  return h`${notes.map((n, i) => { const y0 = dir < 0 ? Math.max(...ys[i]) : Math.min(...ys[i]); return h`<line class="stem" x1="${sx[i]}" x2="${sx[i]}" y1="${y0 - (dir < 0 ? 1.5 : -1.5)}" y2="${bar}"/>${look[i].dot ? h`<circle class="hd" cx="${X(n.step) + 11}" cy="${(dir < 0 ? Math.min(...ys[i]) : y0) - 3}" r="1.8"/>` : ''}${alone && look[i].beams ? h`<path class="flag" d="${Array.from({ length: look[i].beams }, (_, k) => `M${sx[i]} ${bar - dir * k * 7}c1 ${-dir * 7} 9 ${-dir * 8} 7 ${-dir * 17}`).join('')}"/>` : ''}`; })}${lines.map(([x1, y, x2]) => h`<rect class="bm" x="${x1 - 0.8}" y="${y - (dir < 0 ? 0 : 4)}" width="${x2 - x1 + 1.6}" height="4"/>`)}${three ? h`<text class="tri" x="${mid}" y="${dir < 0 ? bar - 5 : bar + 13}">${six ? 6 : 3}</text>` : ''}`;
}
/**
 * p: { hits: [{ bar, step, voice, accent, level, hand }], beats, sub, bars, divs }. `divs` has the beats that aren't in `sub` parts, by their number in the song. `beats` in a bar. from/to: which bars. wide: how many to a line.
 * With divs, bars are as wide as the quickest beat shown needs, so notes never touch.
 * Every note is a group with data-h, its place in p.hits, so it can be lit and marked.
 */
export function drumStaff(p, { from = 0, to = p.bars, wide = 2, id = 'pat', numbers = true } = {}) {
  const lines = []; for (let b = from; b < to; b += wide) lines.push(Array.from({ length: Math.min(wide, to - b) }, (_, k) => b + k)); const steps = p.beats * p.sub; const most = p.divs ? Math.max(4, ...Array.from({ length: (to - from) * p.beats }, (_, i) => p.divs[from * p.beats + i] || 0)) : 0; const room = Math.max(steps, p.beats * most); const BAR = Math.max(230, Math.min(most > 4 ? 660 : 520, room * 25 + 34)); const PAD = 62; const W = PAD + BAR * wide; const byBar = new Map(); p.hits.forEach((x, i) => { if (!byBar.has(x.bar)) byBar.set(x.bar, []); byBar.get(x.bar).push({ ...x, i }); }); const [n4, d4] = timeOf(p.beats, p.sub);
  return h`<div class="dstaff" id="${id}">${lines.map((row, r) => h`<svg viewBox="0 0 ${W} ${TALL}" role="group" aria-label="Bars ${row[0] + 1} to ${row.at(-1) + 1}">${[0, 2, 4, 6, 8].map((q) => h`<line class="ln" x1="0" x2="${PAD + BAR * row.length}" y1="${Y(q)}" y2="${Y(q)}"/>`)}
    <rect class="clef" x="12" y="${Y(2)}" width="4.4" height="${GAP * 2}"/><rect class="clef" x="20" y="${Y(2)}" width="4.4" height="${GAP * 2}"/>${r ? '' : h`<text class="sig" x="43" y="${Y(4) - 2}">${n4}</text><text class="sig" x="43" y="${Y(8) - 2}">${d4}</text>`}
    ${row.map((b, k) => { const x0 = PAD + k * BAR; const X = (s) => x0 + 20 + (s / steps) * (BAR - 26); const mine = byBar.get(b) || []; const divs = p.divs ? Array.from({ length: p.beats }, (_, i) => p.divs[b * p.beats + i] || p.sub) : null; const { hands, feet } = layBar(mine, p.beats, p.sub, divs); const six = (g) => !!divs && g.sub === 6;
      return h`<g data-bar="${b}"><rect class="here" x="${x0}" y="${Y(0) - 44}" width="${BAR}" height="${GAP * 4 + 88}"/>${numbers ? h`<text class="n" x="${x0 + 3}" y="12">${b + 1}</text>` : ''}<line class="ln" x1="${x0 + BAR}" x2="${x0 + BAR}" y1="${Y(0)}" y2="${Y(8)}"/>${b === p.bars - 1 ? h`<rect class="clef" x="${x0 + BAR - 3.5}" y="${Y(0)}" width="3.5" height="${GAP * 4}"/><line class="ln" x1="${x0 + BAR - 7}" x2="${x0 + BAR - 7}" y1="${Y(0)}" y2="${Y(8)}"/>` : ''}
        ${!mine.length ? h`<rect class="clef" x="${x0 + BAR / 2 - 7}" y="${Y(2)}" width="14" height="5"/>` : ''}
        ${[[hands, -1, Y(3)], [feet, 1, Y(8) + 3]].map(([v, dir, y]) => (v ? v.map((g) => h`${dir < 0 || g.notes.length ? g.rests.map(([s, n]) => rest(X(s), feet && dir < 0 ? y - 4 : y, n, g.sub, six(g))) : ''}${sticks(g, X, g.sub, dir, six(g), p.sub)}`) : ''))}
        ${mine.map((x) => { const [at, kind] = PLACE[x.voice]; const cx = X(x.step); const y = Y(at); return h`<g class="dn v-${x.voice}" data-h="${x.i}"><rect class="hit" x="${cx - 10}" y="${y - 9}" width="20" height="18" rx="6"/>${at === -2 ? h`<line class="ln" x1="${cx - 9}" x2="${cx + 9}" y1="${y}" y2="${y}"/>` : ''}${head(kind, cx, y)}${x.level < 0.45 && kind === 'n' ? h`<path class="gh" d="M${cx - 8.5} ${y - 6}q-4 6 0 12M${cx + 8.5} ${y - 6}q4 6 0 12"/>` : ''}<title>${VOICE_NAME[x.voice]}</title></g>`; })}
        ${[...new Set(mine.filter((x) => x.accent && !isFoot(x.voice)).map((x) => x.step))].map((s) => h`<path class="ac" d="M${X(s) - 5} ${Y(-2) - 41}l10 3.6-10 3.6"/>`)}${mine.filter((x) => x.hand).map((x) => h`<text class="st" x="${X(x.step)}" y="${TALL - 3}">${x.hand}</text>`)}</g>`; })}</svg>`)}</div>`;
}
/** How many bars fit on a line of this many pixels. */
export const barsWide = (px, steps) => Math.max(1, Math.min(4, Math.floor((px - 40) / Math.max(250, steps * 19))));
/** One note head by itself, to go beside a name. */
export const headOf = (v) => h`<svg class="edhd" viewBox="0 0 22 26" aria-hidden="true">${head(PLACE[v][1], 11, 17)}</svg>`;
/** The key to the notation, for the voices that are used. */
export const staffKey = (used) => h`<div class="skey">${['crash', 'closed', 'open', 'ride', 'high', 'mid', 'snare', 'low', 'kick', 'pedal'].filter((v) => used.has(v)).map((v) => { const [at, kind] = PLACE[v]; return h`<span><svg viewBox="0 0 34 76" aria-hidden="true">${[0, 2, 4, 6, 8].map((q) => h`<line class="ln" x1="0" x2="34" y1="${Y(q) - 36}" y2="${Y(q) - 36}"/>`)}${at === -2 ? h`<line class="ln" x1="8" x2="26" y1="${Y(at) - 36}" y2="${Y(at) - 36}"/>` : ''}${head(kind, 17, Y(at) - 36)}</svg>${VOICE_NAME[v].replace(/^./, (c) => c.toUpperCase())}</span>`; })}</div>`;
