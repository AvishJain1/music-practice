// Free practice: play anything, and see what was heard, whether it fits a key, and how steady it was.
import { $, h, render, icon } from './ui.js';
import { audio, playNote } from './audio.js';
import { begin, end, inputSheet, SOURCES, noteName, PIANO_KEYS } from './inputs.js';
import { loadAbc, timingStrip } from './play.js';
import { keyTime } from './listen.js';
import { ROOTS } from './scales.js';
import { TIMING } from './follow.js';

const SEMI = { C: 0, G: 7, D: 2, A: 9, E: 4, B: 11, F: 5, Bb: 10, Eb: 3, Ab: 8, Db: 1, 'F#': 6 }; const MAJOR = [0, 2, 4, 5, 7, 9, 11];
export const inKey = (midi, root) => MAJOR.includes((((midi - SEMI[root]) % 12) + 12) % 12);
/** How even a run of notes is: the usual gap, and how far gaps stray from it as a percentage. Pauses are left out. */
export function evenness(times) { const gaps = times.slice(1).map((t, i) => t - times[i]).filter((g) => g > 0.05 && g < 2); if (gaps.length < 4) return null; const s = [...gaps].sort((a, b) => a - b); const m = s[Math.floor(s.length / 2)]; const near = gaps.filter((g) => g > m * 0.6 && g < m * 1.6); return { gap: m, stray: Math.round((near.reduce((a, g) => a + Math.abs(g - m), 0) / near.length / m) * 100) }; }
/** How far a time is from the nearest click, in ms. c is the click being heard: { time, bpm }. */
export function offClick(t, c, sub) { const gap = 60 / c.bpm / sub; const d = (t - c.time) / gap; return Math.round((d - Math.round(d)) * gap * 1000); }
const NAMES = ['C', '^C', 'D', '_E', 'E', 'F', '^F', 'G', '_A', 'A', '_B', 'B'];
/** Notes as ABC, with a natural sign only where the same letter was altered earlier in the line. */
export function writeOut(midis) { const alt = {}; return midis.map((m) => { const N = NAMES[m % 12]; const o = Math.floor(m / 12) - 1; const l = N.at(-1); const a = N.slice(0, -1); const was = alt[l + o] || ''; alt[l + o] = a; return (a === was ? '' : a || '=') + (o > 4 ? l.toLowerCase() + "'".repeat(o - 5) : l + ','.repeat(4 - o)); }).join(' '); }

export function createFree(ctx) {
  const { S, metro } = ctx; let on = false; let list = []; let root = ''; let octave = 4; let level = 0; const main = () => $('#main');
  function draw() {
    render(main(), h`<div class="phead"><a class="icon-btn" href="#/" aria-label="Back">${icon('left')}</a><div class="grow"><h1>Free practice</h1><p class="muted">Play anything. Ostinato writes down what it hears.</p></div></div>
      <div class="pbar"><div class="row wrap"><button class="btn primary pgo" data-r="go">${on ? h`${icon('stop')}Stop listening` : h`${icon('mic')}Start listening`}</button><button class="btn small" data-r="input">${icon(SOURCES[S().ear.source].icon)}${SOURCES[S().ear.source].name}</button><label class="row">Key <select id="froot" style="width:auto"><option value="">Any</option>${ROOTS.map((r) => h`<option value="${r}" ${r === root ? 'selected' : ''}>${r.replace('b', '♭').replace('#', '♯')} major</option>`)}</select></label></div><p class="muted small">Switch the metronome on as well and each note is timed against the click.</p><div class="lvl" aria-hidden="true"><i id="lvl"></i></div></div>
      <div class="bignote num" id="fnote" aria-live="polite">${list.length ? noteName(list.at(-1).midi) : ''}</div><div class="paper" id="fpaper"></div><div id="fstat"></div><p class="muted" style="margin-top:22px">Looking for something to play? Try <a href="#/library">a piece from the library</a>, <a href="#/play/scale-C-major-2">a scale</a> or <a href="#/drums">a rudiment</a>.</p>`); stats(); staff();
  }
  async function staff() { const el = $('#fpaper'); if (!el) return; const last = list.slice(-16); if (!last.length) { render(el, h`<p class="muted" style="padding:18px">${on ? 'Listening. Play a note.' : 'Your notes will appear here.'}</p>`); return; } const lib = await loadAbc().catch(() => null); if (!lib || !el.isConnected) return; const low = last.reduce((a, n) => a + n.midi, 0) / last.length < 57; lib.renderAbc(el, `X:1\nL:1/4\nK:C${low ? ' clef=bass' : ''}\n${writeOut(last.map((n) => n.midi))}`, { staffwidth: Math.max(260, el.clientWidth - 40), add_classes: true, paddingtop: 4, paddingbottom: 4, stretchlast: 0.3 }); if (root) el.querySelectorAll('.abcjs-note').forEach((g, i) => { if (last[i] && !inKey(last[i].midi, root)) g.querySelector('.abcjs-notehead')?.classList.add('n-wrong'); }); }
  function stats() {
    const el = $('#fstat'); if (!el || !list.length) return; const ev = evenness(list.slice(-24).map((n) => n.time)); const out = root ? list.filter((n) => !inKey(n.midi, root)) : []; const timed = list.filter((n) => n.off !== undefined).slice(-60); const t = TIMING[S().ear.timing].ms; const mean = timed.length ? Math.round(timed.reduce((a, n) => a + n.off, 0) / timed.length) : 0;
    render(el, h`<div class="panel facts" style="margin-top:16px"><div><b>${list.length}</b><span>${list.length === 1 ? 'note' : 'notes'}</span></div>${ev ? h`<div><b>${ev.stray}%</b><span>off a perfectly even beat</span></div>` : ''}${root ? h`<div><b>${out.length}</b><span>outside ${root.replace('b', ' flat').replace('#', ' sharp')} major</span></div>` : ''}${timed.length > 2 ? h`<div><b>${Math.abs(mean)} ms</b><span>${mean < 0 ? 'ahead of' : 'behind'} the click on average</span></div>` : ''}</div>${timed.length > 2 ? timingStrip(timed.map((n) => ({ off: n.off, state: Math.abs(n.off) <= t ? 'right' : n.off < 0 ? 'early' : 'late' })), t, { ends: ['Oldest', 'newest'] }) : ''}`);
  }
  function heard(e) { if (!on) return; const c = metro.playing ? metro.current() : null; list.push({ midi: e.midi, time: e.time, ...(c ? { off: offClick(e.time, c, S().metro.sub) } : {}) }); if (list.length > 2000) list.shift(); const el = $('#fnote'); if (el) el.textContent = noteName(e.midi); staff(); stats(); }
  function frame() { if (!on) return; const l = $('#lvl'); if (l) { l.style.transform = `scaleX(${level.toFixed(3)})`; level *= 0.92; } requestAnimationFrame(frame); }
  async function start() { audio(); list = []; on = true; if (!await begin(ctx, { want: 'notes', range: [30, 100] }, heard, (l, f) => { level = Math.max(level * 0.8, Math.min(1, l / (f * 12))); })) { on = false; } if (!main() || !$('#fpaper')) { stop(); return; } draw(); requestAnimationFrame(frame); }
  function stop() { if (on) { on = false; end(); if ($('#fpaper')) draw(); } }
  return { draw, stop, click(e) { const d = e.target.closest('button')?.dataset; if (d?.r === 'go') { if (on) stop(); else start(); } if (d?.r === 'input') { stop(); inputSheet(ctx, { onClose: draw }); } }, change(e) { if (e.target.id === 'froot') { root = e.target.value; staff(); stats(); } }, key(e) { if (S().ear.source !== 'keys') return false; const k = e.key.toLowerCase(); const i = PIANO_KEYS.indexOf(k); if (k === 'z' || k === 'x') { octave = Math.max(1, Math.min(7, octave + (k === 'x' ? 1 : -1))); return true; } if (i < 0) return false; if (!e.repeat) { const m = (octave + 1) * 12 + i; playNote(m, 0, 0.4, 0.5, S().settings.a4); heard({ midi: m, time: keyTime(e) }); } return true; } };
}
