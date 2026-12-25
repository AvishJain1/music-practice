// The player: shows a piece as notation, follows you through it and says how it went.
import { $, $$, h, render, icon, toast, segmented } from './ui.js';
import { chart } from './charts.js';
import { fromKey, todayKey, prettyDate } from './dates.js';
import { readTune, chords, pulse } from './score.js';
import { createFollower, worstBars, addRun, emptyTake, drills, nextTempo, TIMING } from './follow.js';
import { createTrack, clickAt, playNote, heardAt, audio } from './audio.js';
import { shiftOf, setShift, begin, end, inputSheet, lag, SOURCES, PIANO_KEYS, noteName } from './inputs.js';
import { keyTime } from './listen.js';

let loading = null;
/** The notation library is only fetched when there is music to draw. */
export const loadAbc = () => (loading ||= new Promise((ok, no) => { if (globalThis.ABCJS) { ok(globalThis.ABCJS); return; } const s = document.createElement('script'); s.src = new URL('../vendor/abcjs.js', import.meta.url); s.onload = () => ok(globalThis.ABCJS); s.onerror = () => { loading = null; no(new Error('The notation part of the app didn\'t load.')); }; document.head.append(s); }));
const NAMES = { right: 'On time', early: 'Early', late: 'Late', wrong: 'Wrong note', missed: 'Missed' };
export const MARK = { right: '', early: '‹', late: '›', wrong: '×', missed: '–' };

/** A strip with every note at the moment you played it. The band is what counts as on time. */
export function timingStrip(offs, onTime, { ends = ['Start', 'End'], reach = 200 } = {}) {
  if (!offs.length) return ''; const W = 640; const H = 132; const x = (i) => 14 + (i / Math.max(1, offs.length - 1)) * (W - 28); const y = (o) => 58 + (Math.max(-reach, Math.min(reach, o)) / reach) * 46;
  return h`<figure class="strip"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Timing of ${offs.length} notes. Above the line is early, below is late."><rect class="band" x="0" width="${W}" y="${y(-onTime)}" height="${y(onTime) - y(-onTime)}"/><line x1="0" x2="${W}" y1="58" y2="58"/>${offs.map((o, i) => h`<circle class="s-${o.state} ${o.part === 'L' ? 'left' : ''}" cx="${x(i)}" cy="${y(o.off)}" r="4.5"><title>${o.bar ? `Bar ${o.bar}: ` : ''}${Math.abs(o.off)} ms ${o.off < 0 ? 'early' : 'late'}</title></circle>`)}<text x="4" y="13">Early</text><text x="4" y="110">Late</text><text x="${W / 2}" y="128" text-anchor="middle">${ends[0]} to ${ends[1]}</text></svg></figure>`;
}

export function createPlayer(ctx) {
  const { S, store, find, setBpm, bpm } = ctx; const track = createTrack(); const E = () => S().ear;
  let P = null; let run = null; let state = 'idle'; let result = null; let level = 0; let octave = 4; let shown = 0;
  const main = () => $('#main'); const take = () => S().takes[P.id]; const status = (t, k = '') => { const el = $('#say'); if (el && (el.textContent !== t || el.dataset.k !== k)) { el.textContent = t; el.dataset.k = k; } };
  const twoHands = () => P.written.notes.some((n) => n.hand === 1); const q = () => (bpm() * P.pulse.unit); // quarter notes a minute
  const lastBar = () => P.written.bars.at(-1)?.n || 1; const firstBar = () => P.written.bars[0]?.n ?? 1;

  async function open(id) {
    stop(); result = null; const token = {}; P = { token }; render(main(), h`<p class="muted" style="padding:40px 0">Opening the music…</p>`);
    let piece; let abcjs; try { [piece, abcjs] = await Promise.all([find(id), loadAbc()]); } catch (e) { if (P?.token === token) render(main(), h`<h1 style="margin:22px 0 6px">That didn't open</h1><p class="muted">${e.message}</p><p style="margin-top:16px"><a class="btn" href="#/library">Go to the library</a></p>`); return; }
    if (P?.token !== token) return; // you've moved on
    const [tune] = abcjs.parseOnly(piece.abc); const written = readTune(tune, { repeats: false }); const beat = pulse(written.meter);
    P = { ...piece, id, abcjs, written, pulse: beat, token, from: written.bars[0]?.n ?? 1, to: written.bars.at(-1)?.n || 1, loop: false, hand: null }; if (twoHands() && E().source !== 'midi') P.hand = 0; // one line at a time unless there's a cable
    const mids = written.notes.filter((n) => n.hand !== 1).map((n) => n.midi); octave = Math.max(1, Math.min(7, Math.floor((mids.length ? Math.min(...mids) : 60) / 12) - 1)); P.target = Math.max(20, Math.round((piece.bpm || written.bpm) / beat.unit));
    const last = take()?.runs.at(-1); setBpm(last?.bpm || Math.max(30, Math.round(P.target * 0.6))); draw();
  }
  function draw() {
    if (!P?.written) return; const s = S(); const m = s.play.mode; const two = twoHands(); const t = take(); const hands = [['', 'Both'], ['0', 'Right'], ['1', 'Left']];
    render(main(), h`<div class="phead"><a class="icon-btn" href="${P.back || '#/library'}" aria-label="Back">${icon('left')}</a><div class="grow"><h1>${P.title}</h1><p class="muted">${[P.by, P.gradeName, P.listed ? 'on Trinity\'s list' : ''].filter(Boolean).join(', ')}</p></div>${P.practice === undefined ? '' : P.practice ? h`<span class="muted">On your practice list</span>` : h`<button class="btn small" data-p="keep">${icon('plus')}Practice list</button>`}</div>
      ${P.why ? h`<p class="muted" style="margin:-6px 0 14px">${P.why}</p>` : ''}
      <div class="pbar"><div class="row wrap">${segmented('pmode', m, [['wait', 'Wait for me'], ['time', 'Keep time'], ['hear', 'Play it to me']])}${two ? segmented('phand', P.hand === null ? '' : String(P.hand), hands) : ''}</div>
        <div class="row wrap"><button class="btn primary pgo" data-p="go">${state === 'idle' ? h`${icon('play')}${m === 'hear' ? 'Play' : 'Start'}` : h`${icon('stop')}Stop`}</button>
          <span class="ptempo"><button class="icon-btn" data-p="slower" aria-label="Slower">${icon('minus')}</button><b class="num" id="pbpm">${bpm()}</b><button class="icon-btn" data-p="faster" aria-label="Faster">${icon('plus')}</button></span>
          <span class="pbars">Bars <input type="number" id="pfrom" value="${P.from}" min="${firstBar()}" max="${lastBar()}" aria-label="First bar"> to <input type="number" id="pto" value="${P.to}" min="${firstBar()}" max="${lastBar()}" aria-label="Last bar"></span>
          <label class="row"><input type="checkbox" id="ploop" ${P.loop ? 'checked' : ''}>Loop</label>
          <button class="btn small" data-p="input">${icon(SOURCES[E().source].icon)}${SOURCES[E().source].name}</button></div>
        ${m === 'time' ? h`<div class="row wrap opts2">${P.loop ? h`<label class="row"><input type="checkbox" data-opt="faster" ${s.play.faster ? 'checked' : ''}>Speed up when a loop goes well</label>` : ''}${two && P.hand !== null ? h`<label class="row"><input type="checkbox" data-opt="other" ${s.play.other ? 'checked' : ''}>Play the other hand for me</label>` : ''}</div>` : ''}
        <p id="say" class="say" aria-live="polite">${m === 'hear' ? 'Listen first, then have a go.' : m === 'wait' ? 'The music waits until you play the right note.' : 'One bar of clicks, then you\'re in.'}</p><div class="lvl" aria-hidden="true"><i id="lvl"></i></div></div>
      ${result ? card() : ''}
      <div class="paper" id="paper"></div>${E().source === 'keys' ? h`<div class="piano" id="piano" aria-label="Piano">${piano()}</div>` : ''}
      <p class="legend">${['right', 'early', 'late', 'wrong', 'missed'].map((k) => h`<span><i class="k-${k}">${MARK[k] || '●'}</i>${NAMES[k]}</span>`)}</p>
      <div id="past"></div>${P.source ? h`<p class="muted small" style="margin-top:22px">${P.source}.</p>` : ''}`);
    engrave(); past(t);
  }
  const steady = () => { const l = result?.mode === 'time' ? result.offs.map((x) => x.off).sort((a, b) => a - b) : []; if (l.length < 8) return 0; const m = l[Math.floor(l.length / 2)]; return Math.abs(m) >= 35 && l.filter((x) => Math.abs(x - m) < 45).length >= l.length * 0.7 ? Math.round(m / 5) * 5 : 0; };
  function card() {
    const late = steady(); const r = result; const onTime = TIMING[E().timing].ms; const worst = worstBars(r.bars); const timed = r.mode === 'time' && r.offs.length;
    const say = r.accuracy >= 95 ? 'That\'s ready to go faster.' : r.accuracy >= 80 ? 'Nearly there.' : r.pitch >= 90 && timed ? 'The notes are right. Now the timing.' : r.accuracy >= 50 ? 'Coming together. Slow down over the hard bars.' : 'Try it slower, or a few bars at a time.';
    const lean = timed && Math.abs(r.off) >= 15 ? ` You were about ${Math.abs(r.off)} ms ${r.off > 0 ? 'late' : 'early'} overall.` : timed ? ' No lean early or late.' : '';
    return h`<section class="panel res" id="res" aria-label="How it went"><div class="res-top"><b class="pct num">${r.accuracy}%</b><div class="grow"><h2>${say}</h2><p class="muted">${r.mode === 'wait' ? `${r.right} of ${r.total} notes right first time.${r.slips ? ` ${r.slips} wrong ${r.slips === 1 ? 'note' : 'notes'} on the way.` : ''}` : `${r.right} of ${r.total} notes right and on time. ${r.pitch}% were the right note.${lean}`}</p></div></div>
      ${timed ? h`<div class="counts">${['early', 'late', 'wrong', 'missed'].filter((k) => r[k]).map((k) => h`<span><i class="k-${k}">${MARK[k]}</i>${r[k]} ${NAMES[k].toLowerCase()}</span>`)}</div>${late ? h`<p class="fix">Nearly every note came about ${Math.abs(late)} ms ${late > 0 ? 'late' : 'early'}. That's usually delay in the speaker or microphone, not you. <button class="btn small" data-p="fix" data-ms="${late}">Take it out</button></p>` : ''}${timingStrip(r.offs, onTime, { ends: [`Bar ${r.offs[0].bar}`, `bar ${r.offs.at(-1).bar}`] })}` : ''}
      ${worst.length ? h`<p><b>Bars that went wrong most</b></p><div class="row wrap">${worst.map((b) => h`<button class="btn small" data-drill="${Math.max(firstBar(), b.bar - 1)}-${b.bar}">Loop bar ${b.bar}<span class="muted">${b.bad} of ${b.n} notes</span></button>`)}</div>` : ''}</section>`;
  }
  function past(t) {
    const el = $('#past'); if (!el || !t?.runs.length) return; const list = drills(t); const runs = t.runs.slice(-30);
    render(el, h`${list.length ? h`<h2>Bars to work on</h2><p class="muted">From everything you've played of this piece, not just the last run.</p><div class="row wrap" style="margin-top:10px">${list.map((d) => h`<button class="btn small" data-drill="${d.from}-${d.to}">${icon('repeat')}Bars ${d.from} to ${d.to}</button>`)}</div>` : ''}
      <h2>Your runs</h2>${runs.length > 1 ? h`<div id="pc"></div>` : ''}<div>${[...t.runs].reverse().slice(0, 8).map((r) => h`<div class="logrow"><time class="muted">${prettyDate(r.day)}</time><span>${r.mode === 'wait' ? 'Waiting' : `At ${r.bpm} bpm`}${r.range ? `, bars ${r.range[0]} to ${r.range[1]}` : ''}</span><span class="num">${r.acc}%</span></div>`)}</div>`);
    if (runs.length > 1) chart($('#pc'), { type: 'line', rows: runs.map((r, i) => ({ label: i === 0 || r.day !== runs[i - 1].day ? fromKey(r.day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '', tip: `${prettyDate(r.day)}, ${r.bpm} bpm`, value: r.acc })), label: 'Accuracy, run by run', fmt: (v) => `${v}%`, whole: true, height: 160 });
  }

  // ---- the page of music
  let heads = new Map(); let spots = []; let line = null;
  function engrave() {
    const el = $('#paper'); if (!el) return; const w = Math.max(300, el.clientWidth - (innerWidth < 600 ? 12 : 36)); const scale = innerWidth < 600 ? 0.68 : 1.05;
    // The title and tempo are on the page already. They're commented out, not removed, so places in the text still match.
    const src = P.abc.replace(/^(T|C|S|N|Z|Q):.*$/gm, (x) => `%${x.slice(1)}`);
    const [tune] = P.abcjs.renderAbc(el, src, { staffwidth: w, scale, add_classes: true, paddingleft: 0, paddingright: 0, paddingtop: 10, paddingbottom: 30, wrap: { minSpacing: 1.6, maxSpacing: 2.8, preferredMeasuresPerLine: innerWidth < 600 ? 2 : 4 } });
    heads = new Map(); const svg = $('svg', el); if (!svg) return; svg.removeAttribute('role'); { const W = parseFloat(svg.getAttribute('width')); const H = parseFloat(svg.getAttribute('height')); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.removeAttribute('height'); svg.setAttribute('width', W * scale); svg.style.transform = 'none'; } svg.setAttribute('aria-label', `Notation of ${P.title}`);
    for (const ln of tune.lines) for (const st of ln.staff || []) for (const v of st.voices) for (const e of v) if (e.el_type === 'note' && e.abselem?.elemset?.[0]) heads.set(e.startChar, e.abselem.elemset[0]);
    const boxes = new Map(); const box = (g) => { if (!boxes.has(g)) boxes.set(g, g.getBBox()); return boxes.get(g); }; const rows = [...svg.querySelectorAll('.abcjs-staff-wrapper')]; const at = new Map(); const nums = [];
    for (const n of P.written.notes) { const g = heads.get(n.at); if (!g) continue; const k = n.beat.toFixed(3); const b = box(g); const row = g.closest('.abcjs-staff-wrapper'); const old = at.get(k); if (!old || b.x < old.x) at.set(k, { beat: n.beat, x: b.x, row: rows.indexOf(row), bar: n.bar }); }
    spots = [...at.values()].sort((a, b) => a.beat - b.beat); const rowBox = rows.map((r) => { const l = [...r.querySelectorAll('.abcjs-staff')].map((s) => s.getBBox()); const y = Math.min(...l.map((b) => b.y)); return { y, h: Math.max(...l.map((b) => b.y + b.height)) - y, x: Math.min(...l.map((b) => b.x)), w: Math.max(...l.map((b) => b.width)) }; });
    const NS = 'http://www.w3.org/2000/svg'; const add = (tag, a, text) => { const x = document.createElementNS(NS, tag); for (const k in a) x.setAttribute(k, a[k]); if (text) x.textContent = text; return x; };
    const bars = new Map(); spots.forEach((s) => { const k = `${s.bar}/${s.row}`; if (!bars.has(k)) bars.set(k, { ...s }); }); const list = [...bars.values()]; list.forEach((b, i) => { const next = list[i + 1]; const r = rowBox[b.row]; b.x2 = next && next.row === b.row ? next.x - 9 : r.x + r.w; b.x1 = b.x - 9; });
    const partial = P.from !== firstBar() || P.to !== lastBar(); const under = add('g', { class: 'marks-under' });
    for (const b of list) { const r = rowBox[b.row]; const inside = b.bar >= P.from && b.bar <= P.to; if (partial && inside) under.append(add('rect', { class: 'chosen', x: b.x1, y: r.y - 12, width: Math.max(4, b.x2 - b.x1), height: r.h + 24 })); if (b.bar > 0 && !nums.includes(b.row)) { nums.push(b.row); svg.append(add('text', { class: 'barno', x: r.x, y: r.y - 6 }, String(b.bar))); } }
    line = add('rect', { class: 'cursor', width: 15, rx: 3, x: -99, y: 0, height: 10 }); under.append(line); svg.prepend(under); P.rows = rowBox; if (run?.f) run.f.marks.forEach(paint);
  }
  function paint(m) {
    const g = heads.get(m.at); if (!g) return; const n = P.written.notes.filter((x) => x.at === m.at); const idx = n.find((x) => x.midi === m.midi)?.k ?? 0; const el = g.querySelectorAll('.abcjs-notehead')[idx]; if (!el) return; el.classList.remove('n-right', 'n-early', 'n-late', 'n-wrong', 'n-missed'); el.classList.add(`n-${m.state}`);
    if (MARK[m.state]) { const b = el.getBBox(); const t = document.createElementNS('http://www.w3.org/2000/svg', 'text'); t.setAttribute('class', `n-mark n-${m.state}`); t.setAttribute('x', m.state === 'early' ? b.x - 8 : m.state === 'late' ? b.x + b.width + 2 : b.x + b.width / 2 - 4); t.setAttribute('y', m.state === 'early' || m.state === 'late' ? b.y + b.height : b.y - 3); t.textContent = MARK[m.state]; el.ownerSVGElement.append(t); }
  }
  const wipe = () => { $$('#paper .n-mark').forEach((x) => x.remove()); $$('#paper .abcjs-notehead').forEach((x) => x.classList.remove('n-right', 'n-early', 'n-late', 'n-wrong', 'n-missed')); };
  function cursor(beat, glide) {
    if (!line || !spots.length) return; let i = spots.findIndex((s) => s.beat > beat + 1e-3) - 1; if (i === -2) i = spots.length - 1; if (i < 0) i = 0; const a = spots[i]; const b = spots[i + 1]; const x = glide && b && b.row === a.row ? a.x + (b.x - a.x) * Math.max(0, Math.min(1, (beat - a.beat) / (b.beat - a.beat))) : a.x; const r = P.rows[a.row];
    line.setAttribute('x', x - 3); line.setAttribute('y', r.y - 8); line.setAttribute('height', r.h + 16);
    if (a.row !== shown) { shown = a.row; const box = line.getBoundingClientRect(); const top = innerWidth < 980 ? 70 : 90; if (box.top < top || box.bottom > innerHeight - 110) scrollBy({ top: box.top - top - 40, behavior: 'smooth' }); }
  }

  // ---- a run
  const inRange = () => { const bars = P.written.bars.filter((b) => b.n >= P.from && b.n <= P.to); const a = bars[0]; const z = bars.at(-1); return { a: a.beat, z: z.beat + z.len, bars }; };
  async function start() {
    if (!P?.written || state !== 'idle') return; audio(); state = 'starting'; result = null; shown = -1; const s = S(); const mode = s.play.mode; const { a, z, bars } = inRange(); const src = E().source; const notes = P.written.notes.filter((n) => n.beat >= a - 1e-6 && n.beat < z - 1e-6); if (mode !== 'hear' && !notes.some((n) => P.hand === null || n.hand === null || n.hand === P.hand)) { state = 'idle'; toast(P.hand === 1 ? 'The left hand has nothing in those bars' : 'There\'s nothing to play in those bars'); return; }
    let steps = chords(notes, P.hand); if (src === 'mic') steps = steps.map((c) => ({ ...c, notes: [c.notes.reduce((x, y) => (y.midi > x.midi ? y : x))] })); // the microphone listens for the top note
    if (mode !== 'hear') { const mids = steps.flatMap((c) => c.notes.map((n) => n.midi)); if (!await begin(ctx, { want: 'notes', range: [Math.min(...mids) - 5, Math.max(...mids) + 14] }, heard, (l, f) => { level = Math.max(level * 0.8, Math.min(1, l / (f * 12))); })) { state = 'idle'; draw(); return; } }
    if (state !== 'starting') { end(); return; } // stopped while the microphone was opening
    state = 'on'; draw(); wipe(); const qb = q(); const spb = 60 / qb; const unit = P.pulse.unit; const day = performance.now();
    if (mode === 'wait') { run = { mode, steps, f: createFollower({ steps, mode, octave: E().octave && src !== 'keys' }), t0: day }; ask(); requestAnimationFrame(frame); return; }
    const pick = bars[0].len < P.pulse.count * unit - 1e-3 ? bars[0].len : 0; const countIn = mode === 'hear' ? 0 : P.pulse.count * unit + (pick ? P.pulse.count * unit - pick : 0); const ev = []; const click = (t, l) => ev.push({ t: t * spb, play: (at) => clickAt(S().metro, l, at) });
    for (let b = 0; b < countIn - 1e-6; b += unit) click(b, Math.abs((b / unit) % P.pulse.count) < 1e-6 ? 2 : 1); if (mode === 'time') for (const b of bars) { const shift = b.len < P.pulse.count * unit - 1e-3 && b === bars[0] ? P.pulse.count * unit - b.len : 0; for (let k = 0; k * unit < shift + b.len - 1e-6; k++) if (k * unit >= shift - 1e-6) click(countIn + b.beat - a + k * unit - shift, k ? 1 : 2); }
    const sounding = mode === 'hear' ? notes.filter((n) => P.hand === null || n.hand === null || n.hand === P.hand) : s.play.other && P.hand !== null ? notes.filter((n) => n.hand !== P.hand) : []; for (const n of sounding) ev.push({ t: (countIn + n.beat - a) * spb, play: (at) => playNote(n.midi, at, n.dur * spb * 0.95, mode === 'hear' ? 0.6 : 0.35, S().settings.a4) });
    const zero = track.start(ev, 0.15) + countIn * spb; run = { mode, steps, zero, a, z, spb, t0: day, f: mode === 'time' ? createFollower({ steps, mode, bpm: qb, start: zero + (steps[0].beat - a) * spb, onTime: TIMING[E().timing].ms, octave: E().octave && src !== 'keys' }) : null, bpm: bpm() }; requestAnimationFrame(frame);
  }
  const ask = () => { const w = run.f.wanted(); if (w.length) { cursor(run.steps[run.f.at].beat); status(`Play ${w.map((n) => noteName(n.midi)).join(' and ')}`); } };
  function heard(e) {
    if (state !== 'on' || !run?.f) return; const m = run.f.note(e.midi, e.time); flash(e.midi);
    if (run.mode === 'wait') { if (m.at !== undefined && m.midi !== undefined) paint(m); if (m.state === 'wrong' && !m.fixed) { status(`That was ${noteName(e.midi)}. Play ${run.f.wanted().map((n) => noteName(n.midi)).join(' and ')}`, 'bad'); return; } if (run.f.done) finish(); else ask(); return; }
    if (m.at !== undefined) { paint(m); status(m.state === 'right' ? 'On time' : `${Math.abs(m.off)} ms ${m.off < 0 ? 'early' : 'late'}`, m.state === 'right' ? 'good' : ''); } else status(`${noteName(e.midi)} isn't written there`, 'bad');
  }
  function frame() {
    if (state !== 'on' || !run) return; const lv = $('#lvl'); if (lv) { lv.style.transform = `scaleX(${level.toFixed(3)})`; level *= 0.94; }
    if (run.mode !== 'wait') { const now = heardAt(); const beat = run.a + (now - run.zero) / run.spb; if (beat < run.a) { cursor(run.a); const left = Math.ceil((run.a - beat) / P.pulse.unit); status(`Ready: ${left}`); } else cursor(Math.min(beat, run.z), true); if (run.f) run.f.tick(now - lag(S)).forEach(paint); if (now > run.zero + (run.z - run.a) * run.spb + (run.f ? lag(S) + 0.35 : 0.3)) { finish(); return; } }
    requestAnimationFrame(frame);
  }
  function finish() {
    const r = run; const sec = Math.round((performance.now() - r.t0) / 1000); track.stop(); end(); state = 'idle'; run = null; if (!r.f) { if (P.loop) start(); else draw(); return; }
    result = r.f.result(true); const whole = P.from === firstBar() && P.to === lastBar(); store.update((s) => { s.takes[P.id] ||= emptyTake(); addRun(s.takes[P.id], result, { day: todayKey(), bpm: r.bpm || bpm(), sec, range: whole ? null : [P.from, P.to], hand: P.hand }); }); ctx.ran?.(P, { sec, result, bpm: r.bpm || bpm() });
    const marks = r.f.marks; if (P.loop) { const acc = result.accuracy; if (r.mode === 'time' && S().play.faster) { const n = nextTempo(bpm(), acc, { target: P.target }); if (n !== bpm()) { toast(`${acc}%. ${n > bpm() ? 'Up' : 'Down'} to ${n} bpm`); setBpm(n); } else toast(`${acc}%. Again at ${n} bpm`); } else toast(`${acc}%. Again`); start(); return; }
    draw(); marks.forEach(paint); $('#res')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  /** Stops where you are. What you've played so far still counts if there was enough of it. */
  function stop() {
    if (state === 'idle') return; const r = run; const mid = r?.f && r.f.marks.length >= 4; const marks = r?.f?.marks; track.stop(); end(); state = 'idle'; run = null; if (mid) { result = r.f.result(); store.update((s) => { s.takes[P.id] ||= emptyTake(); addRun(s.takes[P.id], result, { day: todayKey(), bpm: r.bpm || bpm(), sec: Math.round((performance.now() - r.t0) / 1000), range: [Math.min(...marks.map((m) => m.bar)), Math.max(...marks.map((m) => m.bar))], hand: P.hand }); }); ctx.ran?.(P, { sec: Math.round((performance.now() - r.t0) / 1000), result, bpm: r.bpm || bpm() }); } if ($('#paper')) { draw(); if (mid) marks.forEach(paint); }
  }

  // ---- the piano on the screen, and the computer's keys
  function piano() { const lo = (octave + 1) * 12; return Array.from({ length: 25 }, (_, i) => { const m = lo + i; const black = [1, 3, 6, 8, 10].includes(i % 12); return h`<button data-key="${m}" class="${black ? 'bk' : 'wk'}" aria-label="${noteName(m)}">${black ? '' : i % 12 === 0 ? noteName(m) : ''}</button>`; }); }
  const flash = (m) => { const b = $(`[data-key="${m}"]`); if (b) { b.classList.add('down'); setTimeout(() => b.classList.remove('down'), 140); } };
  function press(m, e) { audio(); if (state !== 'on' || E().source === 'keys') playNote(m, 0, 0.4, 0.5, S().settings.a4); flash(m); heard({ midi: m, time: keyTime(e) - shiftOf(S, 'keys') }); }

  function click(e) {
    const t = e.target.closest('button'); if (!t || !P?.written) return; const d = t.dataset;
    if (d.p === 'fix') { setShift(store, E().shift[E().source] + +d.ms); t.closest('.fix').textContent = 'Done. The next run will have it taken out.'; } if (d.p === 'go') { if (state === 'idle') start(); else stop(); } if (d.p === 'slower') setBpm(bpm() - (e.shiftKey ? 1 : 4)); if (d.p === 'faster') setBpm(bpm() + (e.shiftKey ? 1 : 4)); if (d.p === 'input') { stop(); inputSheet(ctx, { onClose: draw }); } if (d.p === 'keep') { ctx.keep(P); P.practice = true; draw(); }
    if (d.seg === 'pmode') { stop(); result = null; store.update((s) => { s.play.mode = d.value; }); draw(); } if (d.seg === 'phand') { stop(); result = null; P.hand = d.value === '' ? null : +d.value; if (P.hand === null && E().source === 'mic') toast('The microphone will listen for the top note only. For both hands, use a MIDI cable.'); draw(); }
    if (d.drill) { stop(); const [a, b] = d.drill.split('-').map(Number); P.from = a; P.to = b; P.loop = true; result = null; store.update((s) => { if (s.play.mode === 'hear') s.play.mode = 'time'; }); draw(); $('.pbar').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  }
  function change(e) {
    const t = e.target; if (!P?.written) return; if (t.id === 'pfrom' || t.id === 'pto') { stop(); const v = Math.min(lastBar(), Math.max(firstBar(), Math.round(+t.value) || firstBar())); if (t.id === 'pfrom') { P.from = v; P.to = Math.max(v, P.to); } else { P.to = v; P.from = Math.min(v, P.from); } result = null; draw(); }
    if (t.id === 'ploop') { P.loop = t.checked; if (state === 'idle') draw(); } if (t.dataset.opt) store.update((s) => { s.play[t.dataset.opt] = t.checked; });
  }
  function key(e) { if (!P?.written) return false; const k = e.key.toLowerCase(); if (E().source === 'keys') { const i = PIANO_KEYS.indexOf(k); if (i >= 0) { if (!e.repeat) press((octave + 1) * 12 + i, e); return true; } if (k === 'z' || k === 'x') { octave = Math.max(1, Math.min(7, octave + (k === 'x' ? 1 : -1))); const el = $('#piano'); if (el) render(el, h`${piano()}`); return true; } } if (e.key === 'Escape' && state !== 'idle') { stop(); return true; } return false; }
  const down = (e) => { const k = e.target.closest('[data-key]'); if (k) { e.preventDefault(); press(+k.dataset.key, e); } };
  return { open, draw, stop, start, click, change, key, down, resize: () => { if (P?.written && state === 'idle') engrave(); }, tempo: () => { const el = $('#pbpm'); if (el) el.textContent = bpm(); }, toggle: () => (state === 'idle' ? start() : stop()), get busy() { return state !== 'idle'; }, leave() { stop(); P = null; } };
}
