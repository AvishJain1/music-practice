import { $, $$, h, raw, render, icon, toast, sheet, download, pickFiles, applyTheme, segmented, isTyping, registerServiceWorker } from './ui.js';
import { createStore } from './store.js';
import { chart } from './charts.js';
import { todayKey, prettyDate, fromKey, diffDays, fmtClock, fmtMinutes, addDays } from './dates.js';
import { clampBpm, tempoTerm, tapTempo, resizeBeats, GROUPS, groupBeats, MIN_BPM, MAX_BPM } from './rhythm.js';
import { noteOf, midiToFreq } from './pitch.js';
import { emptyState, migrate, makePiece, addSession, pieceState, suggest, week, totals, tempoLine, forPiece, minutesOn, runSeconds, addExample, hasExample, dropExample } from './practice.js';
import { LANES, GROOVES, withEdits, setStep, createJudge } from './grooves.js';
import { createPlayer } from './play.js';
import { createShelf, findMusic } from './shelf.js';
import { createDrumroom, drumTabs } from './drumroom.js';
import { createSongs } from './songs.js';
import { createFree } from './free.js';
import { inputSheet } from './inputs.js';
import { kitSheet } from './kitsheet.js';
import { LIBRARY } from './library.js';
import { createMetronome, createGroove, drum, heardAt, startMic, stopMic, playTone, stopTone } from './audio.js';
import { setupTour, tourRow } from './tour.js';
import { TOUR } from './steps.js';

const first = !localStorage.getItem('ostinato.v1');
const store = createStore({ key: 'ostinato.v1', empty: emptyState, migrate });
if (first) store.update((s) => { s.pieces = [makePiece({ title: 'Prelude in C, BWV 846', by: 'J.S. Bach', target: 66, notes: 'Keep the left hand quiet.', score: 'prelude-in-c-bwv-846' }), makePiece({ title: 'C major scale, two octaves', by: 'Warm-up', target: 120, score: 'scale-C-major-2' })]; });
const S = () => store.get();
const M = () => S().metro;
const app = $('#app');
const go = (path) => { if (location.hash !== `#/${path}`) history.pushState(null, '', `#/${path}`); route(); };
const undoToast = (msg) => toast(msg, { action: 'Undo', onAction: () => { store.undo(); drawAll(); } });

render(app, h`
  <section class="rig" aria-label="Metronome">
    <a class="brand" href="#/">Ostinato</a>
    <svg class="arm" viewBox="0 0 320 210" aria-hidden="true">${[-40, -30, -20, -10, 0, 10, 20, 30, 40].map((a) => h`<line class="scale" x1="160" y1="${a % 20 ? 26 : 18}" x2="160" y2="34" transform="rotate(${a} 160 200)"/>`)}<g id="arm"><line class="rod" x1="160" y1="200" x2="160" y2="44"/><circle class="bob" cx="160" cy="92" r="15"/></g></svg>
    <div class="tempo"><button class="round" data-bpm="-1" aria-label="Slower">${icon('minus')}</button><div class="mid"><input id="bpm" type="number" inputmode="numeric" min="${MIN_BPM}" max="${MAX_BPM}" aria-label="Beats per minute"><div class="term" id="term"></div></div><button class="round" data-bpm="1" aria-label="Faster">${icon('plus')}</button></div>
    <input type="range" id="slide" min="${MIN_BPM}" max="${MAX_BPM}" aria-label="Tempo">
    <div class="beats" id="beats" role="group" aria-label="Beats. Press one to change its accent."></div>
    <div class="play"><button class="go" id="go"></button><button class="tap" id="tap">Tap</button></div>
    <div class="opts"><label><span class="vh">Beats in a bar</span><select id="n">${Array.from({ length: 12 }, (_, i) => h`<option value="${i + 1}">${i + 1} ${i ? 'beats' : 'beat'}</option>`)}<optgroup label="Grouped">${GROUPS.map(([m, g]) => h`<option value="${g}">${m} as ${g}</option>`)}</optgroup></select></label>
      <label><span class="vh">Notes per beat</span><select id="sub"><option value="1">Quarters</option><option value="2">Eighths</option><option value="3">Triplets</option><option value="4">Sixteenths</option></select></label>
      <button id="drill">Drills</button></div>
    <p class="trainer-line" id="tl" aria-live="polite"></p>
  </section>
  <div class="stage"><nav class="tabs" aria-label="Sections">
    ${[['', 'Practice', 'book'], ['metronome', 'Metronome', 'metronome', 'only'], ['library', 'Library', 'music'], ['drums', 'Drums', 'drum'], ['tuner', 'Tuner', 'fork'], ['progress', 'Progress', 'chart']].map(([p, t, i, c]) => h`<a href="#/${p}" data-tab="${p}" class="${c}">${icon(i)}<span>${t}</span></a>`)}
    <button class="icon-btn" id="settings" aria-label="Settings" title="Settings">${icon('gear')}</button></nav><main id="main"></main></div>
  <div class="mini" id="mini"></div>`);

/* ---------- Metronome ---------- */
const metro = createMetronome(() => { const m = M(); return { ...m, trainer: m.trainerOn ? m.trainer : null, gap: m.gapOn ? m.gap : null }; });
const judge = createJudge();
const grooveNow = () => { const g = GROOVES.find((x) => x.id === S().groove.id) || GROOVES[0]; return withEdits(g, S().groove.edits[g.id]); };
const drums = createGroove(() => ({ groove: grooveNow(), bpm: M().bpm, muted: S().groove.muted, volume: M().volume, sound: M().sound, countIn: S().groove.countIn }), (lane, time) => judge.expect(lane, time));
const playing = () => metro.playing || drums.playing;
const kit = { S, store, go, metro, bpm: () => M().bpm, setBpm: (b) => setBpm(b), find: async (id) => { const m = await findMusic(S, id); return { ...m, practice: S().pieces.some((p) => p.score === id), ...(cameFrom ? { back: '#/' } : {}) }; }, keep: (m) => { store.update((s) => { s.pieces.push(makePiece({ title: m.title, by: m.by, target: m.target, score: m.id })); }); toast('Added to what you\'re practising'); }, ran: (m, r) => logRun(S().pieces.find((p) => p.score === m.id)?.id || null, m.title, r.sec, r.result.mode === 'time' && r.result.accuracy >= 80 ? r.bpm : 0), drummed: (d, sec) => logRun(null, d.name, sec, 0) };
let cameFrom = false;
const player = createPlayer(kit); const shelf = createShelf(kit); const room = createDrumroom(kit); const songs = createSongs(kit); const free = createFree(kit);
const onSongs = () => location.hash.startsWith('#/drums/songs');
/** The screen with its own Start and keys, if one is open. */
const deep = () => { const [, , at, id] = location.hash.split('/'); return { play: player, drums: onSongs() ? (id ? songs : null) : at && at !== 'kit' ? room : null, free }[view()] || null; };
/** Playing counts as practice. Without the timer running, each run is added to today's entry for that piece. */
function logRun(piece, title, sec, tempo) { if (S().running || sec < 5) return; store.update((s) => { const day = todayKey(); let e = s.sessions.find((x) => x.auto === title && x.day === day && x.piece === piece); if (!e) e = addSession(s, { piece, auto: title, sec: 0, }); e.sec += sec; e.min = Math.max(1, Math.round(e.sec / 60)); e.bpm = Math.max(e.bpm, tempo); }); }
let lock = null;
let taps = [];

function drawRig() {
  const m = M();
  if (document.activeElement !== $('#bpm')) $('#bpm').value = m.bpm;
  $('#slide').value = m.bpm;
  $('#term').textContent = tempoTerm(m.bpm);
  $('#n').value = GROUPS.find(([, g]) => String(groupBeats(g)) === String(m.beats))?.[1] || m.beats.length;
  $('#sub').value = m.sub;
  render($('#beats'), m.beats.map((b, i) => h`<button data-beat="${i}" class="b${b}" aria-label="Beat ${i + 1}: ${['silent', 'normal', 'accent'][b]}"><i></i></button>`));
  render($('#go'), playing() ? h`${icon('stop')}Stop` : h`${icon('play')}Start`);
  $('#drill').classList.toggle('on', m.trainerOn || m.gapOn);
  if (!metro.playing) $('#tl').textContent = [m.trainerOn ? `${m.trainer.from} to ${m.trainer.to}, ${m.trainer.step} every ${m.trainer.bars} bars` : '', m.gapOn ? `${m.gap.play} bars on, ${m.gap.rest} silent` : ''].filter(Boolean).join('. ');
  render($('#mini'), h`<b><span class="num">${m.bpm}</span> bpm, ${tempoTerm(m.bpm)}</b><button data-toggle aria-label="${playing() ? 'Stop' : 'Start'} metronome">${icon(playing() ? 'stop' : 'play')}</button>`);
}
function setBpm(b) {
  store.update((s) => { s.metro.bpm = clampBpm(b); });
  // Moving the tempo by hand takes over from the speed trainer.
  if (metro.playing && M().trainerOn) { store.update((s) => { s.metro.trainerOn = false; }); toast('Speed trainer off'); }
  if (player.busy && view() === 'play') player.stop(); if (room.busy && !room.moving && view() === 'drums') room.stop();
  drawRig(); player.tempo();
}
async function toggle() {
  if (deep()?.toggle && !playing()) { deep().toggle(); return; }
  if (playing()) { metro.stop(); drums.stop(); lock?.release(); lock = null; } else {
    const kit = view() === 'grooves'; judge.reset();
    if (!kit && M().trainerOn) store.update((s) => { s.metro.bpm = s.metro.trainer.from; });
    (kit ? drums : metro).start(); frame();
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* the screen may dim; the sound carries on */ }
  }
  drawRig();
}
const still = matchMedia('(prefers-reduced-motion: reduce)');
function frame() {
  const arm = $('#arm');
  if (!playing()) { $$('.steps .now').forEach((b) => b.classList.remove('now')); arm.removeAttribute('transform'); $$('#beats .now').forEach((b) => b.classList.remove('now')); return; }
  const beating = metro.playing; const c = (beating ? metro : drums).current();
  if (c) {
    const g = grooveNow(); const m = beating ? M() : { ...M(), sub: g.sub, beats: Array(g.beats), trainerOn: false, gapOn: false };
    if (!beating) grooveFrame(c);
    $$('#beats button').forEach((b, i) => b.classList.toggle('now', beating && i === c.beat && c.sub === 0 && c.since < 0.16));
    // The arm crosses the middle on each beat.
    const phase = (c.sub + Math.min(1, (c.since * c.bpm * m.sub) / 60)) / m.sub;
    const count = c.bar * m.beats.length + c.beat;
    if (!still.matches) arm.setAttribute('transform', `rotate(${Math.sin(phase * Math.PI) * 32 * (count % 2 ? -1 : 1)} 160 200)`);
    if (m.trainerOn && c.bpm !== m.bpm) { store.update((s) => { s.metro.bpm = c.bpm; }); drawRig(); }
    if (m.gapOn || m.trainerOn) { const text = c.silent ? `Bar ${c.bar + 1}: silent, keep counting` : `Bar ${c.bar + 1}`; if ($('#tl').textContent !== text) $('#tl').textContent = text; }
  }
  requestAnimationFrame(frame);
}
function drillSheet() {
  const m = M();
  const num = (k, f, label, max = 320) => h`<label class="field"><span>${label}</span><input type="number" name="${k}.${f}" min="1" max="${max}" value="${m[k][f]}"></label>`;
  const sh = sheet({ title: 'Drills', body: h`
    <label class="row"><input type="checkbox" name="trainerOn" ${m.trainerOn ? 'checked' : ''}><b>Speed trainer</b></label><p class="muted">Starts slow and speeds up as you play.</p>
    <div class="two">${num('trainer', 'from', 'From (bpm)')}${num('trainer', 'to', 'To (bpm)')}${num('trainer', 'step', 'Change by', 50)}${num('trainer', 'bars', 'Every (bars)', 64)}</div>
    <hr style="width:100%;border:0;border-top:1px solid var(--line)"><label class="row"><input type="checkbox" name="gapOn" ${m.gapOn ? 'checked' : ''}><b>Silent bars</b></label><p class="muted">Drops out for a few bars, to test whether you hold the tempo.</p>
    <div class="two">${num('gap', 'play', 'Bars with clicks', 32)}${num('gap', 'rest', 'Silent bars', 32)}</div>
    <hr style="width:100%;border:0;border-top:1px solid var(--line)"><div class="two"><label class="field"><span>Sound</span><select name="sound">${[['wood', 'Wood block'], ['beep', 'Beep'], ['click', 'Tick'], ['low', 'Low drum']].map(([v, t]) => h`<option value="${v}" ${v === m.sound ? 'selected' : ''}>${t}</option>`)}</select></label><label class="field"><span>Volume</span><input type="range" name="volume" min="0.1" max="1" step="0.05" value="${m.volume}"></label></div>`,
  foot: h`<button class="btn primary" data-close>Done</button>`, onClose: () => { if (metro.playing) { metro.stop(); metro.start(); if (M().trainerOn) setTrainerStart(); } drawRig(); } });
  sh.el.addEventListener('change', (e) => {
    const t = e.target;
    store.update((s) => {
      if (t.name.includes('.')) {
        const [k, f] = t.name.split('.');
        s.metro[k][f] = f === 'from' || f === 'to' ? clampBpm(t.value) : Math.min(+t.max, Math.max(1, Math.round(+t.value) || 1));
        t.value = s.metro[k][f];
        // Editing a drill's numbers means you want it on.
        s.metro[`${k}On`] = true; $(`[name=${k}On]`, sh.el).checked = true;
      } else s.metro[t.name] = t.type === 'checkbox' ? t.checked : t.name === 'volume' ? +t.value : t.value;
    });
  });
}
const setTrainerStart = () => store.update((s) => { s.metro.bpm = s.metro.trainer.from; });

/* ---------- Practice ---------- */
const ago = (d) => (d == null ? 'Not started' : d === 0 ? 'Practised today' : d === 1 ? 'Yesterday' : `${d} days ago`);

/** The week as notes on a staff: higher and filled means more practice. */
function staff() {
  const days = week(S());
  const goal = S().settings.goal;
  const today = todayKey();
  const y = (m) => 66 - Math.min(1.25, m / goal) * 40;
  const W = Math.max(280, $('#main').clientWidth);
  const names = days.map((d) => fromKey(d.day).toLocaleDateString(undefined, { weekday: 'long' }));
  return h`<div class="staff"><svg viewBox="0 0 ${W} 96" role="img" aria-label="This week: ${days.map((d, i) => `${names[i]} ${d.min} minutes`).join(', ')}">
    ${[26, 36, 46, 56, 66].map((v) => h`<line x1="0" x2="${W}" y1="${v}" y2="${v}"/>`)}
    ${days.map((d, i) => { const x = (W / 7) * (i + 0.5); return h`${d.min ? h`<ellipse class="n" cx="${x}" cy="${y(d.min)}" rx="8" ry="6" transform="rotate(-18 ${x} ${y(d.min)})"/><line class="stem" x1="${x + 7}" x2="${x + 7}" y1="${y(d.min) - 2}" y2="${y(d.min) - 24}"/>` : d.day <= today ? h`<ellipse class="n open" cx="${x}" cy="66" rx="7" ry="5"/>` : ''}<text x="${x}" y="92" ${d.day === today ? raw('style="font-weight:700;fill:var(--ink)"') : ''}>${names[i].slice(0, 3)}</text>`; })}</svg></div>`;
}
function runningBar() {
  const r = S().running;
  if (!r) return '';
  const p = S().pieces.find((x) => x.id === r.piece);
  return h`<section class="running" aria-label="Practice timer"><span class="clock" id="clock">${fmtClock(runSeconds(r))}</span><span class="grow">${p ? p.title : 'Free practice'}</span><button class="btn" data-run="pause">${r.since ? 'Pause' : 'Carry on'}</button><button class="btn solid" data-run="finish">Finish</button></section>`;
}
const eg = h`<div class="eg"><span class="grow">Example practice is mixed in with yours.</span><button class="btn small" data-eg="drop">Remove it</button></div>`;
const egAdd = h`<button class="btn small" data-eg="add">Fill with example practice</button>`;
function practice() {
  const s = S();
  const today = minutesOn(s, todayKey());
  const list = suggest(s);
  const done = s.pieces.filter((p) => p.done);
  const row = ({ p, st }) => h`<div class="piece"><button class="t" data-piece="${p.id}">${p.title}<small>${[p.by, p.done ? 'In repertoire' : ago(st.days)].filter(Boolean).join(', ')}</small></button>
    <div class="meter">${p.target ? h`<span class="num">${st.best ? `${st.best} of ${p.target} bpm` : `Aim: ${p.target} bpm`}</span><div><i style="width:${st.pct}%"></i></div>` : st.minutes ? fmtMinutes(st.minutes) : ''}</div>
    <button class="btn small" data-start="${p.id}">Practise</button></div>`;
  render($('#main'), h`${runningBar()}${hasExample(s) ? eg : ''}<div class="lead"><div><h1>${today >= s.settings.goal ? 'Goal met today' : today ? `${s.settings.goal - today} minutes to go` : 'Ready to play?'}</h1><p class="muted">${today} of ${s.settings.goal} minutes today</p></div><button class="btn" data-start="">${icon('mic')}Free practice</button></div>
    ${staff()}
    <div class="row"><h2 class="grow" style="margin:0 0 10px">What to practise</h2><button class="btn small" data-new>${icon('plus')}Add a piece</button></div>
    ${list.length ? h`<p class="muted" style="margin-bottom:10px">Longest left alone comes first.</p>${list.map(row)}` : h`<p class="muted">Add a piece, scale or exercise, and Ostinato will keep track of time and tempo.</p>`}
    ${done.length ? h`<h2>In repertoire</h2>${done.map((p) => row({ p, st: pieceState(s, p) }))}` : ''}${s.sessions.length ? '' : h`<p class="muted" style="margin-top:26px">Want to see it filled in? <span style="margin-left:6px">${egAdd}</span></p>`}`);
}
/** Practise opens the music if there is some. Otherwise it asks which music this is, or just keeps time. */
function start(id) {
  const p = S().pieces.find((x) => x.id === id); if (p && !p.score) { musicSheet(p); return; } begin(id); cameFrom = true; go(p ? `play/${p.score}` : 'free'); }
function musicSheet(p) {
  const words = p.title.toLowerCase().split(/[^a-zà-ÿ0-9]+/).filter((w) => w.length > 3); const near = LIBRARY.map((x) => ({ x, n: words.filter((w) => x.title.toLowerCase().includes(w)).length })).filter((k) => k.n).sort((a, b) => b.n - a.n).slice(0, 4).map((k) => k.x);
  const own = S().own.slice(-6); const pick = (x) => h`<button type="button" class="pick" data-score="${x.id}"><b>${x.title}</b><span class="muted">${x.by}</span></button>`;
  const sh = sheet({ title: `Music for ${p.title}`, body: h`<p>Ostinato can follow you if it has the music.</p>${near.length || own.length ? h`<div class="picks">${near.map(pick)}${own.map(pick)}</div>` : ''}<div class="row wrap"><button class="btn small" type="button" data-m="add">${icon('plus')}Add the music</button><button class="btn small" type="button" data-m="free">${icon('mic')}Just listen to me</button></div>`, foot: h`<button class="btn quiet" type="button" data-m="time">Only keep time</button>` });
  sh.el.addEventListener('click', (e) => { const b = e.target.closest('[data-score], [data-m]'); if (!b) return; const link = (id) => { store.update((s) => { s.pieces.find((x) => x.id === p.id).score = id; }); start(p.id); }; sh.close(); if (b.dataset.score) link(b.dataset.score); if (b.dataset.m === 'add') shelf.add(null, (o) => link(o.id)); if (b.dataset.m === 'time') begin(p.id); if (b.dataset.m === 'free') { begin(p.id); cameFrom = true; go('free'); } });
}
function begin(id) {
  store.update((s) => { if (!s.running) s.running = { piece: id || null, since: Date.now(), banked: 0 }; });
  const p = S().pieces.find((x) => x.id === id);
  const best = p && pieceState(S(), p).best;
  if (best) setBpm(best);
  if (!view()) practice(); scrollTo(0, 0);
}
function finish() {
  const r = S().running;
  const sec = runSeconds(r);
  store.update((s) => { s.running.banked = sec; s.running.since = 0; });
  if (playing()) toggle();
  const p = S().pieces.find((x) => x.id === r.piece);
  const sh = sheet({ title: 'Finish practice', body: h`<form id="ff"><div class="two"><label class="field"><span>Minutes</span><input type="number" name="min" min="1" max="1440" value="${Math.max(1, Math.round(sec / 60))}" required></label><label class="field"><span>Tempo reached (bpm)</span><input type="number" name="bpm" min="0" max="${MAX_BPM}" value="${p ? M().bpm : ''}" placeholder="Optional"></label></div><label class="field"><span>Note for next time</span><textarea name="note" rows="2" maxlength="500" placeholder="Bars 9 to 12 still uneven"></textarea></label></form>`, foot: h`<button class="btn quiet push" type="button" data-x>Don't save</button><button class="btn primary" form="ff">Save</button>`, onClose: drawAll });
  $('[data-x]', sh.el).addEventListener('click', () => { store.update((s) => { s.running = null; }, 'Discard'); sh.close(); undoToast('Practice not saved'); });
  $('form', sh.el).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const min = Math.max(1, Math.round(+f.min.value)); const bpm = f.bpm.value ? clampBpm(f.bpm.value) : 0;
    const best = p ? pieceState(S(), p).best : 0;
    store.update((s) => { addSession(s, { piece: r.piece, min, bpm, note: f.note.value.trim() }); s.running = null; });
    sh.close();
    toast(best && bpm > best ? `New best for this piece: ${bpm} bpm` : `Saved ${min} minutes`);
  });
}
function pieceSheet(id) {
  const p = S().pieces.find((x) => x.id === id);
  const sh = sheet({ title: p ? 'Piece' : 'Add a piece', className: p ? 'wide' : '', body: h`<form id="pf"><label class="field"><span>Title</span><input name="title" required maxlength="120" value="${p?.title}" autocomplete="off"></label><div class="two"><label class="field"><span>Composer or type</span><input name="by" maxlength="80" value="${p?.by}" autocomplete="off"></label><label class="field"><span>Tempo to reach (bpm)</span><input type="number" name="target" min="0" max="${MAX_BPM}" value="${p?.target || ''}" placeholder="Optional"></label></div><label class="field"><span>Notes</span><textarea name="notes" rows="2" maxlength="2000">${p?.notes}</textarea></label>${p ? h`<label class="row"><input type="checkbox" name="done" ${p.done ? 'checked' : ''}>Learned: move to repertoire</label>` : ''}</form>${p ? h`<div class="row wrap">${p.score ? h`<button class="btn small" type="button" data-open>${icon('music')}Open the music</button>` : ''}<button class="btn small" type="button" data-music>${p.score ? 'Change the music' : 'Choose the music'}</button></div>` : ''}${p ? h`<div id="pc"></div><div>${pastSessions(forPiece(S(), id))}</div>` : ''}`,
    foot: h`${p ? h`<button class="btn quiet push" type="button" data-x>Delete piece</button>` : ''}<button class="btn primary" form="pf">${p ? 'Save' : 'Add piece'}</button>` });
  if (!p) $('[name=title]', sh.el).focus();
  const line = p ? tempoLine(S(), id) : [];
  if (line.length > 1) {
    const span = Math.max(1, diffDays(line.at(-1).day, line[0].day));
    render($('#pc', sh.el), h`<h3>Tempo</h3><div></div>`);
    chart($('#pc div', sh.el), { type: 'line', rows: line.map((x) => ({ at: diffDays(x.day, line[0].day) / span, label: fromKey(x.day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), value: x.bpm })), label: 'Best tempo by day', target: p.target || null, whole: true, height: 170 });
  }
  $('[data-open]', sh.el)?.addEventListener('click', () => { sh.close(); start(id); });
  $('[data-music]', sh.el)?.addEventListener('click', () => { sh.close(); musicSheet(p); });
  $('[data-x]', sh.el)?.addEventListener('click', () => { store.update((s) => { s.pieces = s.pieces.filter((x) => x.id !== id); if (s.running?.piece === id) s.running.piece = null; }, 'Delete'); sh.close(); drawAll(); undoToast('Piece deleted. Its practice time is kept.'); });
  sh.el.addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) { dropSession(b.dataset.del); sh.close(); } });
  $('form', sh.el).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const data = { title: f.title.value.trim(), by: f.by.value.trim(), target: f.target.value ? clampBpm(f.target.value) : 0, notes: f.notes.value.trim(), done: !!f.done?.checked };
    if (!data.title) return;
    store.update((s) => { if (p) Object.assign(s.pieces.find((x) => x.id === id), data); else s.pieces.push(makePiece(data)); });
    sh.close(); drawAll();
  });
}
const pastSessions = (list) => (list.length ? [...list].reverse().slice(0, 60).map((x) => { const p = S().pieces.find((k) => k.id === x.piece); return h`<div class="logrow"><time class="muted">${prettyDate(x.day)}</time><span>${p ? p.title : x.auto || 'Free practice'}</span><span class="num">${fmtMinutes(x.min)}${x.bpm ? `, ${x.bpm} bpm` : ''}</span><button type="button" class="icon-btn" data-del="${x.id}" aria-label="Delete this session">${icon('close')}</button>${x.note ? h`<p>${x.note}</p>` : ''}</div>`; }) : h`<p class="muted">No practice saved yet.</p>`);
function dropSession(id) { store.update((s) => { s.sessions = s.sessions.filter((x) => x.id !== id); }, 'Delete'); drawAll(); undoToast('Session deleted'); }

/* ---------- Tuner ---------- */
let listening = false; let tone = null; let smooth = []; let quiet = 0;
function tuner() {
  render($('#main'), h`<div class="tuner"><h1 style="margin:22px 0 10px">Tuner</h1><div class="note" id="note"><span style="opacity:.15">A</span></div><p class="muted" id="cents">${listening ? 'Play a single note' : 'Uses your microphone. Nothing is recorded.'}</p>
    <svg class="dial" viewBox="0 0 560 130" role="img" aria-label="How far off the note is">${Array.from({ length: 21 }, (_, i) => { const x = 40 + i * 24; return h`<line class="${i === 10 ? 'zero' : 'tick'}" x1="${x}" x2="${x}" y1="${i % 5 ? 52 : 40}" y2="70"/>`; })}<text x="40" y="26">50 flat</text><text x="280" y="26">in tune</text><text x="520" y="26">50 sharp</text><line class="needle" id="needle" x1="280" x2="280" y1="36" y2="108" opacity="0"/></svg>
    <button class="btn ${listening ? '' : 'primary'}" id="listen">${icon('mic')}${listening ? 'Stop listening' : 'Start listening'}</button>
    <h2>Reference tones</h2><div class="tones">${Array.from({ length: 12 }, (_, i) => { const m = 60 + i; const n = noteOf(midiToFreq(m)); return h`<button data-tone="${m}" aria-pressed="${tone === m}">${n.name}</button>`; })}</div>
    <div class="row" style="justify-content:center;margin-top:22px"><button class="round" style="width:44px;height:44px;border-color:var(--line-2)" data-a="-1" aria-label="Lower A">${icon('minus')}</button><span class="num">A = ${S().settings.a4} Hz</span><button class="round" style="width:44px;height:44px;border-color:var(--line-2)" data-a="1" aria-label="Raise A">${icon('plus')}</button></div></div>`);
}
function onPitch(f) {
  if (!$('#needle')) return;
  if (!f) { quiet += 1; if (quiet > 8) { smooth = []; $('#needle').setAttribute('opacity', '.25'); } return; }
  quiet = 0;
  // The middle of the last few readings steadies the needle.
  if (smooth.length && Math.abs(Math.log2(f / smooth.at(-1))) > 0.04) smooth = [];
  smooth = [...smooth, f].slice(-5);
  const mid = [...smooth].sort((a, b) => a - b)[Math.floor(smooth.length / 2)];
  const n = noteOf(mid, S().settings.a4);
  const hit = Math.abs(n.cents) <= 4;
  render($('#note'), h`<span class="${hit ? 'hit' : ''}">${n.name[0]}<sup>${n.name[1]}</sup><sub>${n.octave}</sub></span>`);
  $('#cents').textContent = hit ? `In tune, ${mid.toFixed(1)} Hz` : `${Math.abs(n.cents)} cents ${n.cents > 0 ? 'sharp' : 'flat'}, ${mid.toFixed(1)} Hz`;
  const nd = $('#needle');
  nd.setAttribute('opacity', '1'); nd.classList.toggle('hit', hit); nd.style.transform = `translateX(${n.cents * 4.8}px)`;
}
async function listen() {
  if (listening) { stopMic(); listening = false; tuner(); return; }
  if (tone) { stopTone(); tone = null; }
  try { await startMic(onPitch); listening = true; tuner(); } catch (err) {
    toast(err.name === 'NotAllowedError' ? 'Microphone blocked. Allow it in your browser’s site settings, then try again.' : 'No microphone found');
  }
}

/* ---------- Grooves ---------- */
const KEYS = { hat: 'd', ride: 'f', snare: 's', kick: 'a' };
function grooves() {
  const g = grooveNow(); const s = S().groove; const base = GROOVES.find((x) => x.id === g.id); const mine = s.muted.filter((k) => g[k]);
  render($('#main'), h`${drumTabs('grooves')}<h1 style="margin:22px 0 4px">Grooves</h1><p class="muted">Play along, or mute a drum and play it yourself.</p>
    <div class="kits" role="group" aria-label="Grooves">${GROOVES.map((x) => h`<button data-groove="${x.id}" aria-pressed="${x.id === g.id}"><b>${x.name}</b><small>${x.meter}</small></button>`)}</div>
    <div class="row wrap"><div class="grow"><h2 style="margin:0">${g.name}, ${g.meter}</h2><p class="muted">${g.about}</p></div>${M().bpm !== g.bpm ? h`<button class="btn small" data-gbpm="${g.bpm}">Usual tempo, ${g.bpm}</button>` : ''}${s.edits[g.id] && JSON.stringify(withEdits(base, s.edits[g.id])) !== JSON.stringify(base) ? h`<button class="btn small" data-greset>Undo my changes</button>` : ''}</div>
    <div class="steps" style="--n:${g.beats * g.sub}">${Object.keys(LANES).filter((k) => g[k]).map((k) => h`<div class="lane ${s.muted.includes(k) ? 'mine' : ''}"><button class="nm" data-mute="${k}" aria-pressed="${s.muted.includes(k)}" title="${s.muted.includes(k) ? 'Let the app play it' : 'Mute it and play it yourself'}">${LANES[k]}<small>${s.muted.includes(k) ? 'You' : 'On'}</small></button>${[...g[k]].map((c, i) => h`<button class="st ${c === '.' ? '' : c === 'X' ? 'loud' : c === 'o' ? 'soft' : 'on'} ${i % g.sub ? '' : 'beat'}" data-lane="${k}" data-step="${i}" aria-label="${LANES[k]}, beat ${Math.floor(i / g.sub) + 1}, part ${(i % g.sub) + 1}: ${{ '.': 'rest', x: 'normal', X: 'accent', o: 'soft' }[c]}"></button>`)}</div>`)}</div>
    <p class="muted">Press a square to change it: normal, accent, soft, rest.</p>
    ${mine.length ? h`<div class="pads">${mine.map((k) => h`<button data-pad="${k}">${LANES[k]}<small>Key ${KEYS[k].toUpperCase()}</small></button>`)}</div><p class="score" id="score" aria-live="polite">${drums.playing ? 'Play along' : 'Press Start, then play your part on the pad or the keyboard.'}</p>` : ''}
    <label class="row" style="margin-top:14px"><input type="checkbox" data-count ${s.countIn ? 'checked' : ''}>Count in one bar first</label>`);
}
let lit = -1;
function grooveFrame(c) {
  const at = c.bar < 0 ? -1 : c.i;
  if (at !== lit) { lit = at; $$('.steps .now').forEach((b) => b.classList.remove('now')); if (at >= 0) $$(`.steps [data-step="${at}"]`).forEach((b) => b.classList.add('now')); const text = c.bar < 0 ? `Counting in: ${c.beat + 1}` : ''; if ($('#tl').textContent !== text) $('#tl').textContent = text; }
  if (judge.sweep(heardAt(), S().groove.muted)) showScore();
}
function showScore(last) {
  const el = $('#score'); if (!el) return; const r = judge.score(); if (!r.of) return; const lean = r.off > 8 ? `${r.off} ms late` : r.off < -8 ? `${-r.off} ms early` : 'right on the beat';
  const now = !last ? '' : last.extra ? 'Not in this groove. ' : Math.abs(last.off) <= 15 ? 'Spot on. ' : `${Math.abs(last.off)} ms ${last.off > 0 ? 'late' : 'early'}. `;
  el.textContent = `${now}${r.played} of the last ${r.of} notes, ${r.played ? `${lean} on average` : 'waiting for you'}`;
}
function playPad(k) {
  drum(k, 0.8 * M().volume); const b = $(`[data-pad=${k}]`); b?.classList.add('hit'); setTimeout(() => b?.classList.remove('hit'), 90);
  if (drums.playing) showScore(judge.hit(k, heardAt() - (S().ear.shift.keys || 0) / 1000));
}

/* ---------- Progress ---------- */
let range = 14;
function progress() {
  const s = S(); const t = totals(s); const today = todayKey();
  render($('#main'), h`${hasExample(s) ? eg : ''}<h1 style="margin:22px 0">Progress</h1><div class="panel facts"><div><b>${fmtMinutes(t.month)}</b><span>in the last 30 days</span></div><div><b>${t.days}</b><span>days practised of 30</span></div><div><b>${t.streak}</b><span>days in a row</span></div></div>
    <div class="row" style="margin-top:30px"><h2 class="grow" style="margin:0">Minutes a day</h2>${segmented('range', range, [[14, '2 weeks'], [30, '30 days'], [90, '90 days']])}</div><div class="panel" style="margin-top:12px" id="mc"></div>
    <h2>Every session</h2><div>${pastSessions(s.sessions)}</div>`);
  if (s.sessions.length) chart($('#mc'), { rows: Array.from({ length: range }, (_, i) => { const d = addDays(today, i - range + 1); return { label: range > 14 || innerWidth < 600 ? String(fromKey(d).getDate()) : fromKey(d).toLocaleDateString(undefined, { weekday: 'short' }), tip: prettyDate(d), value: minutesOn(s, d) }; }), label: `Minutes practised, last ${range} days`, whole: true, target: s.settings.goal, fmt: (v) => `${v}m` });
  else render($('#mc'), h`<p class="muted">Finish a practice session and your days will build up here.</p>${egAdd}`);
}
function settingsSheet() {
  const s = S().settings;
  const sh = sheet({ title: 'Settings', body: h`<div class="settings">${tourRow}<div class="setting"><b>Theme</b>${segmented('theme', s.theme, [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']])}</div><div class="setting"><b>Daily goal, minutes</b><input type="number" name="goal" min="5" max="600" step="5" value="${s.goal}" style="width:100px"></div><div class="setting"><div><b>Backup</b><p>Your practice log lives only in this browser.</p></div><div class="row"><button class="btn small" data-x="b">Back up</button><button class="btn small" data-x="r">Restore</button></div></div><div class="setting"><div><b>Listening</b><p>Microphone, MIDI instrument or computer keyboard, and how strict to be about timing.</p></div><button class="btn small" data-x="ear">Set up</button></div><div class="setting"><div><b>Electronic drum kit</b><p>Connect one by USB, and teach Ostinato your pads.</p></div><button class="btn small" data-x="kit">Set up</button></div><div class="setting"><div><b>Keys</b><p>Space starts and stops the metronome, T taps the tempo, up and down arrows change it. In Drums, F is your right hand, J your left and Space the kick. In Grooves, A, S, D and F play the muted kick, snare, hi-hat and ride.</p></div></div></div>`, onClose: drawAll });
  $('[name=goal]', sh.el).addEventListener('change', (e) => store.update((st) => { st.settings.goal = Math.min(600, Math.max(5, Math.round(+e.target.value) || 30)); }));
  sh.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-seg]'); const x = e.target.closest('[data-x]')?.dataset.x;
    if (b) { store.update((st) => { st.settings.theme = b.dataset.value; }); $$('[data-seg]', sh.el).forEach((k) => k.setAttribute('aria-pressed', k === b)); applyTheme(b.dataset.value); }
    if (x === 'ear') { sh.close(); inputSheet(kit); } if (x === 'kit') { sh.close(); kitSheet(kit, drawAll); }
    if (x === 'b') download(`ostinato-backup-${todayKey()}.json`, JSON.stringify(S()));
    if (x === 'r') { const [f] = await pickFiles('.json,application/json'); if (!f) return; try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.pieces) || !Array.isArray(d.sessions)) throw new Error(); store.replace(d); sh.close(); undoToast('Backup restored'); } catch { toast("That file isn't an Ostinato backup"); } }
  });
}

/* ---------- Events ---------- */
$('#go').addEventListener('click', toggle);
$('#mini').addEventListener('click', (e) => { if (e.target.closest('[data-toggle]')) toggle(); });
$('#bpm').addEventListener('change', (e) => { setBpm(e.target.value); e.target.value = M().bpm; });
$('#bpm').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
$('#slide').addEventListener('input', (e) => setBpm(e.target.value));
let hold;
$$('[data-bpm]').forEach((b) => {
  const d = +b.dataset.bpm;
  b.addEventListener('pointerdown', () => { const run = () => { setBpm(M().bpm + d); hold = setTimeout(run, 70); }; hold = setTimeout(run, 420); });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(t, () => clearTimeout(hold));
  b.addEventListener('click', () => setBpm(M().bpm + d));
});
const tap = () => { const r = tapTempo(taps, performance.now()); taps = r.taps; if (r.bpm) setBpm(r.bpm); };
$('#tap').addEventListener('pointerdown', tap);
$('#tap').addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); tap(); } });
$('#beats').addEventListener('click', (e) => { const b = e.target.closest('[data-beat]'); if (!b) return; const i = b.dataset.beat; store.update((s) => { s.metro.beats[i] = (s.metro.beats[i] + 1) % 3; }); drawRig(); $(`[data-beat="${i}"]`).focus(); });
$('#n').addEventListener('change', (e) => { const v = e.target.value; store.update((s) => { s.metro.beats = v.includes('+') ? groupBeats(v) : resizeBeats(s.metro.beats, +v); }); drawRig(); });
$('#sub').addEventListener('change', (e) => { store.update((s) => { s.metro.sub = +e.target.value; }); drawRig(); });
$('#drill').addEventListener('click', drillSheet);
$('#settings').addEventListener('click', settingsSheet);
$('#main').addEventListener('click', (e) => { const w = e.target.closest('[data-eg]')?.dataset.eg; if (!w) return; store.update((s) => (w === 'add' ? addExample : dropExample)(s), 'Example'); drawAll(); undoToast(w === 'add' ? 'Example practice added' : 'Example practice removed'); });
for (const type of ['click', 'change', 'input']) $('#main').addEventListener(type, (e) => { const v = view(); ({ library: shelf, play: player, drums: onSongs() ? songs : room, free }[v])?.[type]?.(e); });
$('#main').addEventListener('pointerdown', (e) => deep()?.down?.(e));
$('#main').addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t || ['library', 'play', 'drums', 'free'].includes(view())) return;
  const d = t.dataset;
  if ('start' in d) start(d.start);
  if (d.piece) pieceSheet(d.piece);
  if ('new' in d) pieceSheet();
  if (d.del) dropSession(d.del);
  if (d.run === 'finish') finish();
  if (d.run === 'pause') { store.update((s) => { const r = s.running; if (r.since) { r.banked = runSeconds(r); r.since = 0; } else r.since = Date.now(); }); practice(); }
  if (t.id === 'listen') listen();
  if (d.a) { store.update((s) => { s.settings.a4 = Math.min(466, Math.max(415, s.settings.a4 + +d.a)); }); if (tone) playTone(midiToFreq(tone, S().settings.a4)); tuner(); }
  if (d.tone) { if (listening) { stopMic(); listening = false; } if (tone === +d.tone) { stopTone(); tone = null; } else { tone = +d.tone; playTone(midiToFreq(tone, S().settings.a4)); } tuner(); }
  if (d.groove) { store.update((s) => { s.groove.id = d.groove; s.groove.muted = []; }); judge.reset(); setBpm(grooveNow().bpm); if (drums.playing) { drums.stop(); drums.start(); } grooves(); }
  if (d.gbpm) { setBpm(d.gbpm); grooves(); }
  if (d.mute) { store.update((s) => { const m = s.groove.muted; s.groove.muted = m.includes(d.mute) ? m.filter((k) => k !== d.mute) : [...m, d.mute]; }); judge.reset(); grooves(); $(`[data-mute=${d.mute}]`).focus(); }
  if (d.step) { const g = grooveNow(); store.update((s) => { s.groove.edits[g.id] = { ...s.groove.edits[g.id], [d.lane]: setStep(g[d.lane], +d.step) }; }); const y = $('.steps').scrollLeft; grooves(); $('.steps').scrollLeft = y; $(`[data-lane=${d.lane}][data-step="${d.step}"]`).focus({ preventScroll: true }); }
  if ('greset' in d) { store.update((s) => { delete s.groove.edits[s.groove.id]; }, 'Reset groove'); grooves(); undoToast('Back to the original'); }
  if (d.seg === 'range') { range = +d.value; progress(); }
});
$('#main').addEventListener('pointerdown', (e) => { const p = e.target.closest('[data-pad]'); if (p) { e.preventDefault(); playPad(p.dataset.pad); } });
$('#main').addEventListener('change', (e) => { if ('count' in e.target.dataset) store.update((s) => { s.groove.countIn = e.target.checked; }); });
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z' && !isTyping(e) && !$('dialog[open]') && deep()?.undo?.(e)) { e.preventDefault(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || (isTyping(e) && !e.target.matches?.('[type=checkbox]')) || $('dialog[open]')) return;
  if (deep()?.key?.(e)) { e.preventDefault(); return; }
  if (e.key === ' ' && !e.target.closest?.('button, a')) { e.preventDefault(); toggle(); }
  if (e.key === 't' && !e.repeat) tap();
  const pad = view() === 'grooves' && !e.repeat && Object.keys(KEYS).find((k) => KEYS[k] === e.key.toLowerCase() && S().groove.muted.includes(k)); if (pad) playPad(pad);
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setBpm(M().bpm + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)); }
});
setInterval(() => { const r = S().running; if (r?.since && $('#clock')) $('#clock').textContent = fmtClock(runSeconds(r)); }, 500);

const view = () => location.hash.split('/')[1] || '';
const drums2 = () => { const [, , id, song] = location.hash.split('/'); if (id === 'songs') { if (song) songs.open(song); else songs.list(); } else if (!id) room.list(); else if (id === 'kit') room.kit(); else if (id === 'random') room.random(); else room.open(id); };
const drawAll = () => { applyTheme(S().settings.theme); drawRig(); ({ tuner, progress, grooves, library: shelf.draw, drums: drums2, free: free.draw, play: () => player.open(decodeURIComponent(location.hash.split('/')[2] || '')) }[view()] || practice)(); };
function route() {
  const v = view(); player.leave(); room.leave(); songs.leave(); free.stop(); if (playing() && ['play', 'drums'].includes(v)) toggle();
  if (!['play', 'free'].includes(v)) cameFrom = false;
  app.classList.toggle('at-metronome', v === 'metronome');
  $$('[data-tab]').forEach((a) => (a.dataset.tab === ({ play: cameFrom ? '' : 'library', free: '', grooves: 'drums' }[v] ?? v) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (v !== 'tuner') { if (listening) stopMic(); listening = false; if (tone) stopTone(); tone = null; }
  drawAll();
}
let resizing;
addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { const v = view(); if (v === 'play') player.resize(); else if (onSongs()) songs.resize(); else if (!['tuner', 'drums', 'free'].includes(v) && !isTyping({ target: document.activeElement })) drawAll(); }, 150); });
addEventListener('popstate', () => { scrollTo(0, 0); route(); });
document.addEventListener('visibilitychange', async () => { if (!document.hidden && playing()) try { lock = await navigator.wakeLock?.request('screen'); } catch { /* fine without it */ } });
addEventListener('store:save-error', () => toast("This browser is out of space, so that wasn't saved."));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(S().settings.theme));
route();
setupTour(TOUR);
registerServiceWorker();
