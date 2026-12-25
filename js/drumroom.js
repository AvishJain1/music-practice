// The drum room: the 40 rudiments, a random one at a time, and graded kit exercises, all marked hit by hit.
import { $, $$, h, render, icon, toast, segmented } from './ui.js';
import { chart } from './charts.js';
import { fromKey, todayKey, prettyDate } from './dates.js';
import { RUDIMENTS, FAMILIES, TRINITY_GRADE, rudiment, readPattern, mirror, pickRudiment } from './rudiments.js';
import { KIT, readKit } from './kit.js';
import { createDrill, addGo, emptyGoes, handsNote, findShift, markAgain, strikeIn } from './drill.js';
import { LEVEL, LEVELS, makeRun } from './runs.js';
import { staff } from './staff.js';
import { drumStaff, staffKey, barsWide, VOICE_NAME } from './drumstaff.js';
import { nextTempo, TIMING } from './follow.js';
import { GRADES } from './library.js';
import { DRUM_KIT } from './trinity.js';
import { createTrack, clickAt, drum, heardAt, audio } from './audio.js';
import { begin, end, inputSheet, lag, SOURCES, shiftOf, setShift, delayRow, delayClick } from './inputs.js';
import { keyTime, midiCan, hearMidi } from './listen.js';
import { lampRow, kitButton, kitSheet, watchKit } from './kitsheet.js';
import { timingStrip, MARK } from './play.js';

const PART = { R: 'Right', L: 'Left', K: 'Foot' }; export const DRUM_KEYS = { f: 'L', d: 'L', j: 'R', k: 'R', ' ': 'K' };
const FIRST = [RUDIMENTS.find((r) => r.id === 'single-roll'), RUDIMENTS.find((r) => r.id === 'double-roll'), RUDIMENTS.find((r) => r.id === 'paradiddle')];

/** A YouTube search for a set piece, opened only when pressed. */
export const videos = (title, what) => h`<a href="https://www.youtube.com/results?search_query=${encodeURIComponent(`Trinity ${what} ${title}`)}" target="_blank" rel="noopener noreferrer" aria-label="Find videos of ${title}">Find videos</a>`;
export const drumTabs = (on) => h`<div class="subtabs">${[['drums', 'Rudiments'], ['drums/random', 'Random bars'], ['drums/kit', 'By grade'], ['drums/songs', 'Your songs'], ['grooves', 'Grooves']].map(([p, t]) => h`<a href="#/${p}" ${p === on ? h`aria-current="page"` : ''}>${t}</a>`)}</div>`;

/** The rows of the grid, from the top of the kit down. */
const ROWS = [['crash', 'Crash'], ['ride', 'Ride'], ['hat', 'Hi-hat'], ['high', 'High tom'], ['mid', 'Mid tom'], ['snare', 'Snare'], ['low', 'Floor tom'], ['kick', 'Kick']]; const rowOf = (v) => (['closed', 'open', 'pedal'].includes(v) ? 'hat' : v);
export function createDrumroom(ctx) {
  const { S, store, setBpm, bpm, go } = ctx; const track = createTrack(); const E = () => S().ear; const main = () => $('#main'); let D = null; let run = null; let state = 'idle'; let result = null; let family = 'all'; let hard = 0; let level = 0; let page = () => {};
  const rec = (id) => S().goes[id]; const onTime = () => Math.round(TIMING[E().timing].ms / 2); const recent = (id) => { const g = rec(id)?.goes.slice(-3) || []; return { n: rec(id)?.goes.length || 0, acc: g.length ? g.reduce((a, x) => a + x.acc, 0) / g.length : 0 }; };

  function list() {
    stop(); D = null; page = list; const shown = RUDIMENTS.filter((r) => (family === 'all' || r.family === family) && (!hard || LEVEL[r.id] === hard)); const learnt = RUDIMENTS.filter((r) => rec(r.id)?.best >= r.bpm).length;
    const row = (r) => { const g = rec(r.id); return h`<a class="rud" href="#/drums/${r.id}"><b>${r.name}<small>${LEVELS[LEVEL[r.id]][0]}</small></b><span class="stick" aria-label="Sticking">${readPattern(r).hits.slice(0, 8).map((x) => h`<i class="${x.part === 'L' ? 'l' : 'r'}${x.accent ? ' acc' : ''}">${x.graces.toLowerCase()}${x.part}</i>`)}</span><span class="num muted">${g?.best ? `${g.best} bpm` : g ? `${g.goes.at(-1).acc}%` : 'New'}</span></a>`; };
    render(main(), h`${drumTabs('drums')}<div class="lead"><div><h1>Rudiments</h1><p class="muted">${learnt ? `${learnt} of 40 clean at their usual tempo.` : 'The 40 every drummer learns, with the sticking shown.'}</p></div><div class="row wrap">${kitButton(S)}<button class="btn primary" data-d="random">${icon('shuffle')}Give me one at random</button></div></div>
      ${S().goes[FIRST[0].id] ? '' : h`<p class="muted" style="margin-bottom:12px">New to this? Start with ${FIRST.map((r, i) => h`${i ? (i === 2 ? ' and ' : ', ') : ''}<a href="#/drums/${r.id}">${r.name.toLowerCase()}</a>`)}.</p>`}
      <div class="rowseg">${segmented('family', family, [['all', 'All'], ...Object.entries(FAMILIES)])}${segmented('hard', String(hard), [['0', 'Any level'], ...Object.entries(LEVELS).map(([k, v]) => [k, v[0]])])}</div><div class="ruds">${shown.length ? shown.map(row) : h`<p class="muted" style="padding:16px 0">Nothing in this family at that level.</p>`}</div><p class="muted small" style="margin-top:14px">The list and its order come from the Percussive Arts Society. R and L are your hands, small letters are the soft notes just before a stroke. The levels are Ostinato's own.</p>`);
  }
  function kit() {
    stop(); D = null; page = kit; const at = Math.min(8, S().drill.grade ?? 0); const set = DRUM_KIT[at];
    render(main(), h`${drumTabs('drums/kit')}<div class="lead" style="margin-bottom:0"><div><h1>Drum kit by grade</h1><p class="muted">Exercises written for Ostinato, and what Trinity sets at the same grade.</p></div>${kitButton(S)}</div>${gradePick(at)}
      <div class="ruds">${KIT.filter((x) => x.grade === at).map((x) => { const g = rec(x.id); return h`<a class="rud kit" href="#/drums/${x.id}"><b>${x.title}</b><span class="muted">${x.why}</span><span class="num muted">${g?.best ? `${g.best} bpm` : g ? `${g.goes.at(-1).acc}%` : `${x.bpm} bpm`}</span></a>`; })}</div>
      ${RUDIMENTS.some((r) => TRINITY_GRADE[r.id] === at) ? h`<h2>Rudiments that start at this grade</h2><div class="row wrap">${RUDIMENTS.filter((r) => TRINITY_GRADE[r.id] === at).map((r) => h`<a class="btn small" href="#/drums/${r.id}">${r.name}</a>`)}</div>` : ''}
      <h2>Trinity's pieces at ${at ? GRADES[at] : 'Initial'}</h2><p class="muted">These are still in copyright, so only the titles are here. Titles in the first group are played with a backing track, the second on your own.</p>${['A', 'B'].map((k) => h`<ul class="setlist">${set.filter((x) => x[2] === k).map(([t, c]) => h`<li><span>${t}</span><span class="muted">${c} ${videos(t, `drum kit ${at ? GRADES[at] : 'Initial'}`)}</span></li>`)}</ul>`)}`);
  }
  /** Ten fresh bars at the level you chose, built around one rudiment. */
  function random(fresh = true) {
    stop(); result = null; const at = S().drill.run; const src = fresh || !D?.src?.hits ? makeRun(at, { last: D?.src?.rudiment }) : D.src; D = { id: `run-${at}`, kind: 'run', name: src.name, about: LEVELS[at][1], bpm: src.bpm, src, grade: at }; const last = rec(D.id)?.goes.at(-1); if (fresh) setBpm(last ? Math.min(last.bpm, src.bpm + 30) : Math.round(src.bpm * 0.85)); draw();
  }
  function open(id) {
    stop(); result = null; const r = rudiment(id); const k = KIT.find((x) => x.id === id); if (!r && !k) { go('drums'); return; } D = r ? { id, kind: 'rudiment', name: r.name, about: r.tip, bpm: r.bpm, src: r } : { id, kind: 'kit', name: k.title, about: k.why, bpm: k.bpm, src: k, grade: k.grade };
    const last = rec(id)?.goes.at(-1); setBpm(last?.bpm || Math.round(D.bpm * 0.85)); draw();
  }
  const pattern = () => { if (D.kind === 'run') return S().drill.lead === 'L' ? { ...mirror(D.src) } : D.src; if (D.kind === 'kit') return readKit(D.src); const p = readPattern(D.src); return S().drill.lead === 'L' ? mirror(p) : p; };
  function draw() {
    if (!D) return; const p = D.pat = pattern(); const s = S().drill; const g = rec(D.id); const kitty = D.kind === 'kit'; const rnd = D.kind === 'run';
    const top = rnd ? h`${drumTabs('drums/random')}<div class="lead"><div><h1>Random bars</h1><p class="muted">Ten bars built around the <a href="#/drums/${D.src.rudiment}">${D.name.toLowerCase()}</a>, marked in colour. ${D.about}</p></div><button class="btn primary" data-d="fresh">${icon('shuffle')}Ten new bars</button></div><div class="grades" role="group" aria-label="Level">${Object.entries(LEVELS).map(([k, v]) => h`<button data-run="${k}" aria-pressed="${+k === D.grade}">${v[0]}</button>`)}</div>` : h`<div class="phead"><a class="icon-btn" href="#/${kitty ? 'drums/kit' : 'drums'}" aria-label="Back">${icon('left')}</a><div class="grow"><h1>${D.name}</h1><p class="muted">${D.about}</p></div>${kitty ? '' : h`<button class="btn small" data-d="random">${icon('shuffle')}Another</button>`}</div>`;
    render(main(), h`${top}
      ${kitty ? h`<div class="viewpick">${segmented('view', s.view || 'staff', [['staff', 'Drum notation'], ['grid', 'Grid']])}</div>${(s.view || 'staff') === 'staff' ? notes(p) : lanes(p)}` : rnd ? staff(p) : sticks(p)}
      <div class="pbar"><div class="row wrap"><button class="btn primary pgo" data-d="go">${state === 'idle' ? h`${icon('play')}Start` : h`${icon('stop')}Stop`}</button><span class="ptempo"><button class="icon-btn" data-d="slower" aria-label="Slower">${icon('minus')}</button><b class="num" id="pbpm">${bpm()}</b><button class="icon-btn" data-d="faster" aria-label="Faster">${icon('plus')}</button></span>${kitty ? '' : segmented('lead', s.lead, [['R', 'Right first'], ['L', 'Left first']])}<button class="btn small" data-d="input">${icon(SOURCES[E().source].icon)}${SOURCES[E().source].name}</button></div>${E().source === 'midi' && midiCan() ? lampRow('The last pad you hit shows here.') : ''}
        <div class="row wrap opts2">${rnd ? '' : h`<label class="row"><input type="checkbox" data-opt="faster" ${s.faster ? 'checked' : ''}>Speed up when I'm accurate</label>`}<label class="row"><input type="checkbox" data-opt="hear" ${s.hear ? 'checked' : ''}>Play it along with me</label>${E().source === 'keys' ? h`<label class="row"><input type="checkbox" data-opt="sound" ${s.sound ? 'checked' : ''}>Sound when I hit</label>` : ''}</div>${delayRow(S)}
        <p class="say" id="say" aria-live="polite">${g?.best ? `Cleanest so far: ${g.best} bpm.` : `Usual tempo: ${D.bpm} bpm.`} One bar of clicks first.</p><div class="lvl" aria-hidden="true"><i id="lvl"></i></div>
        <div class="limbs">${(kitty ? ['L', 'K', 'R'] : ['L', 'R']).map((k) => h`<button data-limb="${k}">${PART[k]}<small>${{ R: 'J', L: 'F', K: 'Space' }[k]}</small></button>`)}</div></div>
      ${result ? card() : ''}<div id="past"></div>`); past(); watchKit(S, fromKit, () => state === 'idle' && !!D);
  }
  const sticks = (p) => h`<div class="sticks ${p.hits.length > 20 ? 'dense' : ''}" id="pat">${Array.from({ length: Math.ceil(p.beats) }, (_, b) => h`<div class="beat">${p.hits.map((x, i) => [x, i]).filter(([x]) => Math.floor(x.beat + 1e-6) === b).map(([x, i]) => h`<span class="stk ${x.part === 'L' ? 'l' : 'r'} ${x.accent ? 'acc' : ''}" data-h="${i}" style="--w:${Math.max(1, Math.min(4, x.len * D.src.per))}"><sup>${x.graces.toLowerCase()}</sup><b>${x.part}</b>${x.buzz ? h`<em>buzz</em>` : ''}</span>`)}</div>`)}</div><p class="muted small">Bold with a line on top is an accent. ${p.hits.some((x) => x.graces) ? 'Small letters are soft notes just before the stroke.' : ''}</p>`;
  const notes = (p) => { const steps = D.src.beats * D.src.sub; return h`${drumStaff({ hits: p.hits.map((x) => ({ ...x, hand: x.stick ? x.part : '' })), beats: D.src.beats, sub: D.src.sub, bars: D.src.bars.length }, { wide: barsWide($('#main').clientWidth, steps) })}${staffKey(new Set(p.hits.map((x) => x.voice)))}`; };
  const lanes = (p) => { const x = D.src; const n = x.beats * x.sub; return h`<div class="kitbars" id="pat">${x.bars.map((b, k) => h`<div class="kitbar" style="--n:${n}">${ROWS.filter(([v]) => p.hits.some((q) => rowOf(q.voice) === v)).map(([row, name]) => h`<span class="kn">${name}</span>${Array.from({ length: n }, (_, i) => { const j = p.hits.findIndex((q) => q.bar === k && q.step === i && rowOf(q.voice) === row); const q = p.hits[j]; return h`<span class="kc ${i % x.sub ? '' : 'beat'} ${q ? `on ${q.accent ? 'loud' : q.level < 0.5 ? 'soft' : ''}` : ''}" ${q ? h`data-h="${j}"` : ''}>${q?.stick ? q.part : q?.how === 'open' ? 'o' : ''}</span>`; })}`)}</div>`)}</div>`; };
  function card() {
    const r = result; const hands = handsNote(r); const parts = Object.entries(r.parts);
    return h`<section class="panel res" id="res" aria-label="How it went"><div class="res-top"><b class="pct num">${r.accuracy}%</b><div class="grow"><h2>${r.accuracy >= 95 ? 'Clean.' : r.accuracy >= 85 ? 'Nearly clean.' : r.accuracy >= 60 ? 'Getting there. Drop the tempo a little.' : 'Too fast for now. Slow it right down.'}</h2><p class="muted">${r.right} of ${r.total} hits on time, up to ${r.top} bpm.${hands ? ` ${hands}` : ''}</p></div></div>
      <div class="counts">${[['early', 'early'], ['late', 'late'], ['hand', 'with the wrong hand'], ['pad', 'on the wrong pad'], ['pedal', 'with the hi-hat open or closed the wrong way'], ['missed', 'missed'], ['extra', 'extra']].filter(([k]) => r[k]).map(([k, t]) => h`<span><i class="k-${['hand', 'pad', 'pedal', 'extra'].includes(k) ? 'wrong' : k}">${MARK[k] || '×'}</i>${r[k]} ${t}</span>`)}${r.graces !== null && E().source !== 'mic' ? h`<span>${r.graces}% of the soft notes heard</span>` : ''}</div>
      ${r.shift ? h`<p class="fix">Your hits fit the rhythm if they're moved ${Math.abs(r.shift)} ms ${r.shift > 0 ? 'earlier' : 'later'}. That's usually delay in the speaker or microphone, not you. <button class="btn small" data-d="fix">Take it out and mark again</button></p>` : ''}
      ${timingStrip(r.offs.slice(-120), onTime(), { reach: 100, ends: ['First', 'last hit'] })}
      ${parts.length > 1 ? h`<table class="hands"><thead><tr><th></th><th>Average</th><th>Spread</th><th>Hits</th></tr></thead><tbody>${parts.map(([k, v]) => h`<tr><th scope="row">${PART[k]}</th><td>${v.n ? `${Math.abs(v.off)} ms ${v.off < 0 ? 'early' : 'late'}` : ''}</td><td>${v.n ? `±${v.spread} ms` : ''}</td><td>${v.n} of ${v.of}</td></tr>`)}</tbody></table>${E().source === 'mic' || (E().source === 'midi' && !E().pads && D.kind !== 'kit') ? h`<p class="muted small">Which hand is taken from the sticking, because one pad can't tell them apart.</p>` : ''}` : ''}</section>`;
  }
  function past() {
    const el = $('#past'); const g = rec(D.id); if (!el || !g?.goes.length) return; const l = g.goes.slice(-30); const label = (x, i) => (!i || x.day !== l[i - 1].day ? fromKey(x.day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');
    render(el, h`<h2>Over time</h2>${l.length > 1 ? h`<h3>Accuracy</h3><div id="ca"></div><h3>Tempo</h3><div id="ct"></div>` : ''}<div>${[...g.goes].reverse().slice(0, 8).map((x) => h`<div class="logrow"><time class="muted">${prettyDate(x.day)}</time><span>${x.bpm} bpm${x.R && x.L ? h`<span class="muted">, right ±${x.R[1]} ms, left ±${x.L[1]} ms</span>` : ''}</span><span class="num">${x.acc}%</span></div>`)}</div>`);
    if (l.length > 1) { chart($('#ca'), { type: 'line', height: 140, whole: true, fmt: (v) => `${v}%`, label: 'Accuracy, go by go', rows: l.map((x, i) => ({ label: label(x, i), tip: `${prettyDate(x.day)}, ${x.bpm} bpm`, value: x.acc })) }); chart($('#ct'), { type: 'line', height: 140, whole: true, target: D.bpm, label: 'Tempo, go by go', rows: l.map((x, i) => ({ label: label(x, i), tip: prettyDate(x.day), value: x.bpm })) }); }
  }

  // ---- a go: stretches of at least eight beats, each at one tempo, laid end to end
  function stretch(at, tempo) {
    const p = D.pat; const spb = 60 / tempo; const rounds = Math.max(1, Math.ceil(8 / p.beats)); const len = rounds * p.beats * spb; const s = S(); const ev = []; 
    for (let b = 0; b < rounds * p.beats - 1e-6; b++) ev.push({ t: b * spb, play: (t) => clickAt(s.metro, b % (D.kind === 'kit' ? D.src.beats : 4) ? 1 : 2, t) });
    if (S().drill.hear) for (let r = 0; r < rounds; r++) for (const x of p.hits) ev.push({ t: (r * p.beats + x.beat) * spb, play: (t) => { drum(x.voice || x.drum || 'snare', (x.level || (x.accent ? 0.9 : 0.5)) * 0.4 * s.metro.volume, t); } });
    track.add(ev, at); return { at, end: at + len, bpm: tempo, rounds, pat: p, onTime: onTime(), d: createDrill(p, { bpm: tempo, start: at, onTime: onTime(), rounds }) };
  }
  /** A pad on the kit. In rudiments only the rhythm counts, unless two pads have been set for the two hands. */
  function fromKit(e) { const pads = E().pads; if (D.kind === 'kit') strike(null, e.time, e.lane, e.how, e.maybe, e.pad); else strike(e.pad === 'kick' ? null : pads?.R === e.midi ? 'R' : pads?.L === e.midi ? 'L' : null, e.time, null, null, e.maybe); }
  async function start() {
    if (!D || state !== 'idle') return; audio(); state = 'starting'; result = null; const kitty = D.kind === 'kit';
    if (!await begin(ctx, { want: 'hits', rhythmOnly: !kitty }, (e) => { if (e.from === 'mic') strike(null, e.time); else if (e.from === 'midi') fromKit(e); }, (l, f) => { level = Math.max(level * 0.8, Math.min(1, l / (f * 14))); })) { state = 'idle'; return; }
    if (state !== 'starting') { end(); return; } state = 'on'; draw(); const spb = 60 / bpm(); const count = kitty ? D.src.beats : 4; const zero = track.start(Array.from({ length: count }, (_, i) => ({ t: i * spb, play: (t) => clickAt(S().metro, i ? 1 : 2, t) })), 0.2); run = { raw: [], list: [stretch(zero + count * spb, bpm())], from: zero, count, spb, t0: performance.now(), top: 0, lit: -1 }; requestAnimationFrame(frame);
  }
  function strike(part, t, dr = null, how = null, maybe = false, voice = null) {
    const limb = part || { kick: 'K', snare: 'L', hat: 'R' }[dr]; const lit = limb ? $(`[data-limb="${limb}"]`) : null; if (lit) { lit.classList.add('hit'); setTimeout(() => lit.classList.remove('hit'), 90); } if (state !== 'on' || !run) return; const e = { part, t, drum: dr, how, maybe, voice }; if (t < run.list[0].at - 0.3) return; run.raw.push(e); const m = strikeIn(run.list, e); if (E().source === 'midi' && run.raw.length % 12 === 0 && run.raw.length <= 60 && learn()) return; if (['grace', 'bounce'].includes(m.state)) return; mark(m);
    const el = $('#say'); if (el) { el.textContent = m.state === 'extra' ? 'One too many' : m.state === 'hand' ? `Other hand: ${PART[m.part].toLowerCase()}` : m.state === 'pad' ? `That's the ${VOICE_NAME[D.pat.hits[m.i].voice]} there` : m.state === 'pedal' ? (D.pat.hits[m.i].how === 'open' ? 'Open the hi-hat there' : 'Close the hi-hat there') : m.state === 'right' ? `On time (${m.off > 0 ? '+' : ''}${m.off} ms)` : `${Math.abs(m.off)} ms ${m.off < 0 ? 'early' : 'late'}`; el.dataset.k = m.state === 'right' ? 'good' : ['extra', 'hand', 'pad', 'pedal'].includes(m.state) ? 'bad' : ''; }
  }
  /** A kit through a computer is often steadily late. Once a dozen hits agree on by how much, it's taken out there and then. */
  function learn() {
    const ms = findShift(run.list, run.raw, { sure: 0.7, lean: run.raw.length >= 24 ? 20 : 0 }); if (!ms || E().shift.midi + ms < 0) return false; setShift(store, E().shift.midi + ms); run.raw.forEach((e) => { e.t -= ms / 1000; }); run.list = markAgain(run.list, run.raw, 0); const now = heardAt() - lag(S); $$('#pat [data-h]').forEach((el) => el.classList.remove('m-right', 'm-early', 'm-late', 'm-hand', 'm-pad', 'm-pedal', 'm-missed')); for (const x of run.list) { x.d.tick(now); x.d.marks.slice(-D.pat.hits.length).forEach(mark); }
    const n = $('#shift'); if (n) n.textContent = `${E().shift.midi} ms`; const el = $('#say'); if (el) { el.textContent = `Your kit arrives ${Math.abs(ms)} ms ${ms > 0 ? 'late' : 'early'}, so that's taken out now`; el.dataset.k = 'good'; } return true;
  }
  function mark(m) { if (m.i === undefined) return; const el = $(`#pat [data-h="${m.i}"]`); if (!el) return; el.classList.remove('m-right', 'm-early', 'm-late', 'm-hand', 'm-pad', 'm-pedal', 'm-missed'); void el.offsetWidth; el.classList.add(`m-${m.state}`); }
  function frame() {
    if (state !== 'on' || !run) return; const now = heardAt(); const behind = lag(S); const lv = $('#lvl'); if (lv) { lv.style.transform = `scaleX(${level.toFixed(3)})`; level *= 0.92; }
    for (const x of run.list) x.d.tick(now - behind).forEach(mark); const last = run.list.at(-1);
    if (now < run.list[0].at) { const el = $('#say'); const n = Math.min(run.count, Math.floor((now - run.from) / run.spb) + 1); if (el && n > 0) { el.textContent = `Counting in: ${n}`; el.dataset.k = ''; } } else { const x = run.list.find((y) => now < y.end) || last; const beat = (((now - x.at) / 60) * x.bpm) % D.pat.beats; let i = D.pat.hits.findIndex((q) => q.beat > beat + 1e-3) - 1; if (i === -2) i = D.pat.hits.length - 1; const b = D.pat.hits[i]?.beat; if (i !== run.lit) { run.lit = i; $$('#pat .now').forEach((e) => e.classList.remove('now')); D.pat.hits.forEach((q, j) => { if (q.beat === b) $(`#pat [data-h="${j}"]`)?.classList.add('now'); }); const el = $('#pat .now'); if (el && D.kind === 'kit') { const r = el.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight - 90) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } } }
    // The next stretch is laid just before this one ends, at a tempo set by how it's going.
    if (D.kind === 'run') { if (now > last.end + lag(S) + 0.2) { last.d.tick(last.end + 1).forEach(mark); stop(); return; } } else if (now > last.end - Math.max(0.45, 0.6 * (60 / last.bpm)) - 0.15) { const done = last.d.marks.length; const acc = last.d.result().accuracy; let n = last.bpm; if (S().drill.faster && done >= Math.min(8, D.pat.hits.length)) n = nextTempo(last.bpm, acc, { target: Math.round(D.bpm * 1.6), step: 0.04 }); if (last.d.result().accuracy >= 90) run.top = Math.max(run.top, last.bpm); run.list.push(stretch(last.end, n)); if (n !== last.bpm) { run.quiet = true; setBpm(n); run.quiet = false; toast(`${n > last.bpm ? 'Up' : 'Down'} to ${n} bpm`, { timeout: 1200 }); } }
    requestAnimationFrame(frame);
  }
  function stop() {
    if (state === 'idle') return; const r = run; track.stop(); end(); state = 'idle'; run = null; if (!r) return; const full = r.list.filter((x) => x.d.marks.some((m) => m.state !== 'missed')) ; const marks = full.flatMap((x) => x.d.marks); if (marks.length >= 4) {
      const shift = findShift(full, r.raw); result = merge(full); result.shift = shift; result.again = { full, raw: r.raw }; result.top = Math.max(...full.map((x) => x.bpm)); const best = full.filter((x) => x.d.result().accuracy >= 90 && x.d.result().total >= 8).map((x) => x.bpm); const keep = { ...result }; delete keep.again; store.update((s) => { const g = (s.goes[D.id] ||= emptyGoes()); addGo(g, keep, { day: todayKey(), bpm: result.top, rounds: full.reduce((n, x) => n + x.rounds, 0) }); if (best.length) g.best = Math.max(g.best, ...best); else if (g.goes.length === 1) g.best = 0; }); ctx.drummed?.(D, Math.round((performance.now() - r.t0) / 1000)); }
    if ($('#pat')) { draw(); if (D.kind === 'run' && result) r.list[0].d.marks.forEach(mark); $('#res')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  /** The marks from every stretch, added up as one. */
  function merge(list) { const all = createDrill(D.pat, { bpm: list[0].bpm }); all.marks.push(...list.flatMap((x) => x.d.marks)); return all.result(); }

  /** Takes a steady delay out of the last go, marks it again, and corrects what was saved. */
  function fix() {
    const { full, raw } = result.again; const ms = result.shift; setShift(store, E().shift[E().source] + ms); const redone = markAgain(full, raw, ms); redone.forEach((x) => x.d.tick(x.end + 1));
    const top = result.top; result = merge(redone); result.top = top; const keep = { ...result }; store.update((s) => { const g = s.goes[D.id]; const last = g.goes.pop(); addGo(g, keep, last); }); draw(); if (D.kind === 'run') redone[0].d.marks.forEach(mark); toast('Delay taken out');
  }
  const pick = () => { const stats = Object.fromEntries(RUDIMENTS.map((r) => [r.id, recent(r.id)])); const r = pickRudiment({ families: family === 'all' ? undefined : [family], ids: hard ? RUDIMENTS.filter((x) => LEVEL[x.id] === hard).map((x) => x.id) : null, last: D?.id, stats }); go(`drums/${r.id}`); };
  function click(e) {
    const t = e.target.closest('button'); if (!t) return; const d = t.dataset; if ('ekit' in d) { stop(); kitSheet(ctx, () => { if (D) draw(); else page(); }); return; } if (d.shift) { stop(); delayClick(ctx, t, draw); return; } if (d.d === 'random') { stop(); pick(); } if (d.d === 'fresh') random(); if (d.run) { store.update((s) => { s.drill.run = +d.run; }); random(); } if (d.d === 'fix') { fix(); return; } if (d.seg === 'hard') { hard = +d.value; list(); } if (d.seg === 'family') { family = d.value; list(); } if (d.grade) { store.update((s) => { s.drill.grade = +d.grade; }); kit(); } if (!D) return;
    if (d.seg === 'view') { stop(); store.update((s) => { s.drill.view = d.value; }); draw(); return; }
    if (d.d === 'go') { if (state === 'idle') start(); else stop(); } if (d.d === 'slower') tempo(-4); if (d.d === 'faster') tempo(4); if (d.d === 'input') { stop(); inputSheet(ctx, { kind: 'hits', onClose: draw }); } if (d.seg === 'lead') { stop(); store.update((s) => { s.drill.lead = d.value; }); result = null; draw(); }
  }
  const tempo = (by) => { if (state !== 'idle') stop(); setBpm(bpm() + by); };
  const change = (e) => { const o = e.target.dataset.opt; if (o && D) store.update((s) => { s.drill[o] = e.target.checked; }); };
  const hitLimb = (part, e) => { audio(); if ((E().source === 'keys' && S().drill.sound) || state !== 'on') drum(part === 'K' ? 'kick' : D.kind === 'kit' && part === 'R' ? 'hat' : 'snare', part === 'L' && D.kind !== 'kit' ? 0.6 : 0.75); strike(part, keyTime(e) - shiftOf(S, 'keys')); };
  function key(e) { if (!D) return false; const p = DRUM_KEYS[e.key === ' ' ? ' ' : e.key.toLowerCase()]; if (p && (p !== 'K' || state === 'on')) { if (!e.repeat) hitLimb(p, e); return true; } if (e.key === 'Escape' && state !== 'idle') { stop(); return true; } return false; }
  const down = (e) => { const b = e.target.closest('[data-limb]'); if (b && D) { e.preventDefault(); hitLimb(b.dataset.limb, e); } };
  return { list, kit, open, random: () => random(D?.kind !== 'run'), stop, start, click, change, key, down, toggle: () => (state === 'idle' ? start() : stop()), tempo: () => { const el = $('#pbpm'); if (el) el.textContent = bpm(); }, get moving() { return !!run?.quiet; }, get busy() { return state !== 'idle'; }, leave() { stop(); hearMidi(null); D = null; } };
}
export const gradePick = (at) => h`<div class="grades" role="group" aria-label="Grade">${GRADES.map((g, i) => h`<button data-grade="${i}" aria-pressed="${i === at}" aria-label="${g}">${i || 'Initial'}</button>`)}</div>`;
