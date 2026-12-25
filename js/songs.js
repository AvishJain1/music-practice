// Your own songs: a recording goes in, Ostinato writes a drum chart for it, and you play along while it marks you.
import { $, $$, h, render, icon, toast, segmented, pickFiles, confirmSheet, promptSheet, menu } from './ui.js';
import { openDb } from './idb.js';
import { uid, todayKey, prettyDate } from './dates.js';
import { LANES, newSet, titleOf, findBeats, findPulse, makeChart, suitSnap, reachOf, together, hardest, crisp, createWaiter } from './hearsong.js';
import { createDrill, findShift, markAgain } from './drill.js';
import { TIMING } from './follow.js';
import { audio, heardAt, clickAt, drum, createTrack } from './audio.js';
import { begin, end, inputSheet, SOURCES, setShift, delayRow, delayClick } from './inputs.js';
import { keyTime, midiNames, hearMidi } from './listen.js';
import { lampRow, kitButton, kitSheet, watchKit } from './kitsheet.js';
import { timingStrip, MARK } from './play.js';
import { drumTabs } from './drumroom.js';

const KEYS = { f: 'snare', d: 'snare', ' ': 'kick', j: 'hat', k: 'hat' }; const LABEL = { snare: ['F', 'and toms'], kick: ['Space', 'pedal'], hat: ['J', 'hats, crash, ride'] }; const NAME = Object.fromEntries(LANES.map(([k, n]) => [k, n])); const ORDER = LANES.map(([k]) => k);
const SPEEDS = [0.5, 0.6, 0.7, 0.8, 0.9, 1]; const AHEAD = 2; const FOOT = 58; const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; const LIMIT = 15 * 60;

export function createSongs(outer) {
  // Until you've chosen or set up the microphone, a song is played on the keyboard. The microphone would hear the song itself.
  const S = () => { const s = outer.S(); const e = s.ear; return e.source === 'mic' && !e.mic && !e.picked ? { ...s, ear: { ...e, source: 'keys' } } : s; };
  const ctx = { ...outer, S }; const { store, go } = ctx; const P = () => S().song; const E = () => S().ear; const main = () => $('#main'); const here = () => location.hash.startsWith('#/drums/songs'); const track = createTrack();
  let song = null; let buf = null; let bufOf = null; let slow = null; let chart = null; let part = null; let pos = 0; let state = 'idle'; let run = null; let result = null; let marks = new Map(); let level = 0; let busy = null; let lock = null; const flash = {}; let ink = null; const mem = new Map();
  const source = () => E().source; const shift = () => (E().shift[source()] || 0) / 1000; const behind = () => Math.max(0, shift()) + (source() === 'mic' ? 0.32 + (E().mic?.delay || 0.06) : 0.03);
  const onTime = () => Math.round(TIMING[E().timing].ms / 2) + 10; const from = () => (part ? chart.bars[part[0]] : barAt(pos + 0.05) > 0 ? chart.bars[barAt(pos + 0.05)] : 0); const to = () => (part ? chart.bars[part[1] + 1] ?? song.length : song.length); const barAt = (t) => { let a = 0; while (a + 1 < chart.bars.length && chart.bars[a + 1] <= t) a += 1; return a; };

  // ---- keeping songs on the device
  let db = null; const shelf = () => (db ||= openDb('ostinato', ['songs', 'files'])); const save = async () => { try { await shelf().put('songs', song.id, song); } catch { mem.set(song.id, { ...mem.get(song.id), song }); } };
  const all = async () => { let l = []; try { l = await shelf().all('songs'); } catch { /* private windows may refuse */ } for (const m of mem.values()) if (m.song && !l.some((s) => s.id === m.song.id)) l.push(m.song); return l.sort((a, b) => b.added - a.added); };

  // ---- work done away from the page
  let worker = null; let count = 0; const asked = new Map();
  function ask(msg, moved, progress = () => {}) {
    if (!worker) { worker = new Worker(new URL('./hearworker.js', import.meta.url), { type: 'module' }); worker.onmessage = ({ data: d }) => { const q = asked.get(d.n); if (!q) return; if (d.progress !== undefined) { q.progress(d.progress); return; } asked.delete(d.n); if (d.failed) q.no(new Error(d.failed)); else q.ok(d.done); }; worker.onerror = (e) => { e.preventDefault?.(); worker = null; for (const q of asked.values()) q.no(new Error(e.message || 'The worker stopped')); asked.clear(); }; }
    return new Promise((ok, no) => { count += 1; asked.set(count, { ok, no, progress }); worker.postMessage({ ...msg, n: count }, moved); });
  }
  const mono = (b) => { const o = new Float32Array(b.length); const n = b.numberOfChannels; for (let c = 0; c < n; c++) { const x = b.getChannelData(c); for (let i = 0; i < o.length; i++) o[i] += x[i] / n; } return o; };
  const work = (text, p = null) => { busy = text ? { text, p } : null; const el = $('#work'); if (!el) return; el.hidden = !busy; if (busy) { $('#workt').textContent = text; $('#workp').style.width = `${Math.round((p ?? 0) * 100)}%`; } };

  async function add(files) {
    if (busy) return; const f = files.find((x) => /^audio\//.test(x.type) || /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac)$/i.test(x.name)); if (!f) { if (files.length) toast('That isn\'t a sound file. Choose an MP3 or WAV.'); return; }
    const name = titleOf(f.name); try {
      work(`Opening ${name}`, 0.03); let b; try { b = await audio().decodeAudioData(await f.arrayBuffer()); } catch { toast('This browser couldn\'t open that file. If it plays elsewhere, save it as an MP3 or WAV first.', { timeout: 6000 }); return; }
      if (b.duration < 8) { toast('That\'s too short to find a beat in. Choose something over 8 seconds.'); return; } if (b.duration > LIMIT) { toast('That\'s longer than 15 minutes. Choose a single song.'); return; }
      work('Finding the drums and the beat', 0.12); const x = mono(b); const s = await ask({ do: 'hear', samples: x, rate: b.sampleRate }, [x.buffer], (p) => work('Finding the drums and the beat', 0.12 + p * 0.85));
      const one = { id: uid(), name, added: Date.now(), set: newSet(), goes: [], ...s }; let kept = true; try { await shelf().put('files', one.id, new Blob([f], { type: f.type })); await shelf().put('songs', one.id, one); } catch { kept = false; mem.set(one.id, { song: one, file: f }); } free(); buf = b; bufOf = one.id; if (!kept) toast('There isn\'t room to keep this song. It\'ll be here until you close the page.', { timeout: 6000 }); work(null); if (here()) go(`drums/songs/${one.id}`);
    } catch (err) { console.warn(err); toast('Something went wrong while listening to that song. Try it again.'); } finally { work(null); }
  }
  const choose = async () => add(await pickFiles('audio/*,.mp3,.wav,.m4a,.flac,.ogg'));

  // ---- the list
  async function list() {
    stop(); song = null; free(); const songs = await all(); if (location.hash !== '#/drums/songs') return;
    render(main(), h`${drumTabs('drums/songs')}<div class="lead"><div><h1>Your songs</h1><p class="muted">Add a song you have as a file. Ostinato finds the beat and the drums, and you play along.</p></div><div class="row wrap">${kitButton(S)}<button class="btn primary" data-g="add">${icon('upload')}Add a song</button></div></div>
      <div class="panel work" id="work" ${busy ? '' : h`hidden`} role="status"><b id="workt">${busy?.text || ''}</b><div class="fill"><i id="workp" style="width:${Math.round((busy?.p || 0) * 100)}%"></i></div></div>
      ${songs.length ? h`<div class="ruds">${songs.map((s) => { const best = Math.max(0, ...s.goes.filter((g) => g.mode === 'time').map((g) => g.acc)); return h`<a class="rud song" href="#/drums/songs/${s.id}"><b>${s.name}</b><span class="muted num">${clock(s.length)}, about ${Math.round(s.bpm)} bpm</span><span class="num muted">${best ? `Best ${best}%` : s.goes.length ? 'Started' : 'New'}</span></a>`; })}</div>` : ''}
      <button class="drop" data-g="add">${icon('music')}<b>Drop an MP3 or WAV here</b><span>or press to choose one</span></button>
      <p class="muted small" style="margin-top:14px">Songs stay on this device. They aren't sent anywhere, and they aren't in your backup file. The chart is worked out by ear, so expect some wrong notes in a busy recording. Kicks and cymbals come out best, then the snare.</p>`);
  }

  // ---- one song
  async function open(id) {
    if (song?.id !== id || !chart) { stop(); if (bufOf !== id) free(); if (song?.id !== id) song = null; result = null; marks.clear(); part = null; pos = 0; chart = null; try { song ||= (await shelf().get('songs', id)) || null; } catch { /* below */ } song ||= mem.get(id)?.song || null; if (location.hash !== `#/drums/songs/${id}`) return; if (!song) { render(main(), h`${drumTabs('drums/songs')}<h1 style="margin:22px 0 8px">That song isn't here</h1><p>It may have been removed, or added on another device. <a href="#/drums/songs">See your songs</a></p>`); return; } song.set = { ...newSet(), ...song.set }; chart = makeChart(song, song.set); }
    draw();
  }
  async function load() { if (buf && bufOf === song.id) return true; let f = mem.get(song.id)?.file; try { f ||= await shelf().get('files', song.id); } catch { /* below */ } if (!f) { toast('The recording for this song is missing. Add the file again.'); return false; } say('Opening the song'); try { buf = await audio().decodeAudioData(await f.arrayBuffer()); bufOf = song.id; return true; } catch { toast('The recording couldn\'t be opened. Add the file again.'); return false; } }
  /** The recording at this speed, at the same pitch. */
  async function atSpeed(v) {
    if (v === 1) return buf; if (slow?.v === v) return slow.buf; say('Slowing the song down'); const ch = buf.numberOfChannels > 1 && buf.duration < 420 ? [0, 1].map((c) => buf.getChannelData(c).slice()) : [mono(buf)]; const out = await ask({ do: 'slow', channels: ch, rate: buf.sampleRate, speed: v, strikes: crisp(song.found) }, ch.map((c) => c.buffer)); const b = audio().createBuffer(out.length, out[0].length, buf.sampleRate); out.forEach((c, i) => b.copyToChannel(c, i)); slow = { v, buf: b }; return b;
  }
  /** A decoded song can be a hundred megabytes, so it's dropped as soon as it isn't needed. */
  function free() { buf = null; bufOf = null; slow = null; }
  const say = (text, k = '') => { const el = $('#say'); if (el) { el.textContent = text; el.dataset.k = k; } };
  const count3 = () => h`${ORDER.filter((d) => song.set.lanes.includes(d)).map((d, i, l) => `${i ? (i === l.length - 1 ? ' and ' : ', ') : ''}${chart.hits.filter((x) => x.drum === d).length} ${{ snare: 'snare', kick: 'kick', hat: 'cymbal' }[d]}`)} hits`;
  const ready = () => ({ wait: 'The song stops at each hit until you play it.', time: `${chart.per} clicks, then you're in.`, hear: 'Listen, and watch which drums fall.' }[P().mode]);
  function draw() {
    const p = P(); const m = p.mode; const src = source(); const t = song.set; const n = chart.bars.length; const wide = part ? part : [0, n - 1];
    render(main(), h`${drumTabs('drums/songs')}<div class="phead"><a class="icon-btn" href="#/drums/songs" aria-label="Back to your songs">${icon('left')}</a><h1 class="grow">${song.name}</h1><button class="icon-btn" data-g="more" aria-label="Rename or delete">${icon('more')}</button></div>
      <div class="pbar"><div class="row wrap">${segmented('smode', m, [['wait', 'Wait for me'], ['time', 'Keep time'], ['hear', 'Play it to me']])}<label class="row spd"><span>Speed</span><select id="sspeed">${SPEEDS.map((v) => h`<option value="${v}" ${v === p.speed ? h`selected` : ''}>${Math.round(v * 100)}%</option>`)}</select></label></div>
        <div class="row wrap"><button class="btn primary pgo" data-g="go">${goText()}</button><button class="btn small" data-g="input">${icon(SOURCES[src].icon)}${SOURCES[src].name}</button>${kitButton(S)}</div>
        <div class="row wrap opts2">${m === 'wait' ? '' : h`<label class="row"><input type="checkbox" data-opt="click" ${p.click ? h`checked` : ''}>Click along</label><label class="row"><input type="checkbox" data-opt="drums" ${p.drums ? h`checked` : ''}>Play the chart's drums too</label>`}${src === 'keys' && m !== 'hear' ? h`<label class="row"><input type="checkbox" data-opt="sound" ${p.sound ? h`checked` : ''}>Sound when I hit</label>` : ''}</div>
        ${m === 'time' ? delayRow(S) : ''}${src === 'mic' && m !== 'hear' ? h`<p class="muted small">Wear headphones, or the microphone will hear the song's own drums. It can't tell drums apart, so any strike counts for what's due.</p>` : ''}${src === 'midi' ? lampRow('The last pad you hit shows here.') : ''}</div>
      <section class="wayw panel" aria-label="The chart"><p class="say" id="say" aria-live="polite">${ready()}</p><div class="wayg"><div><canvas id="way" class="way" role="img" aria-label="Notes fall towards the three pads: snare, kick and cymbals"></canvas><div class="limbs">${ORDER.map((d) => h`<button data-limb="${d}" class="p-${d}">${NAME[d]}<small>${LABEL[d][src === 'midi' ? 1 : 0]}</small></button>`)}</div></div><dl class="tally num" id="tally">${tally()}</dl></div>
        <canvas id="map" class="map" aria-hidden="true"></canvas><input type="range" id="seek" min="0" max="${Math.floor(song.length)}" step="1" value="${Math.round(part ? chart.bars[part[0]] : pos)}" aria-label="Where to start" ${part ? h`disabled` : ''}>
        <div class="row wrap maprow"><span class="num muted" id="stime">${clock(part ? chart.bars[part[0]] : pos)} of ${clock(song.length)}</span><span class="pbars">Bars <input type="number" id="ba" min="1" max="${n}" value="${wide[0] + 1}" aria-label="First bar"> to <input type="number" id="bb" min="1" max="${n}" value="${wide[1] + 1}" aria-label="Last bar"></span>${part ? h`<button class="btn small" data-g="whole">Whole song</button><label class="row"><input type="checkbox" data-opt="repeat" ${p.repeat ? h`checked` : ''}>Go round again</label>` : ''}</div></section>
      ${result ? card() : ''}
      <section class="panel tune"><h2>The chart</h2><p class="muted" id="sum">${summary()}</p>
        <div class="setting"><div><b>Sensitivity</b><p>Turn it up if hits are missing, down if there are too many.</p></div><span class="row"><input type="range" id="sens" min="0" max="100" step="1" value="${t.sensitivity}" aria-label="Sensitivity"><output class="num" id="sensv">${t.sensitivity}</output></span></div>
        <div class="setting"><div><b>Smallest gap</b><p>One loud hit can sound like two. Anything closer than this on the same drum is one hit.</p></div><span class="row"><input type="range" id="gap" min="30" max="250" step="10" value="${t.gap}" aria-label="Smallest gap in milliseconds"><output class="num" id="gapv">${t.gap} ms</output></span></div>
        <div class="setting"><div><b>Snap to the beat</b><p id="snaph">${snapHint()}</p></div>${segmented('snap', t.snap, [['0', 'Off'], ['2', '8ths'], ['3', 'Triplets'], ['4', '16ths']])}</div>
        <div class="setting"><b>Drums to play</b><span class="row wrap">${LANES.map(([d, name]) => h`<label class="row"><input type="checkbox" data-lane="${d}" ${t.lanes.includes(d) ? h`checked` : ''}>${name}</label>`)}</span></div>
        <div class="setting"><div><b>Tempo</b><p>If it's counting half or double what you'd tap, change it here.</p></div><span class="row wrap"><button class="btn small" data-g="half">Half</button><input type="number" id="sbpm" min="40" max="260" step="0.1" value="${song.bpm}" aria-label="Beats a minute"><button class="btn small" data-g="double">Double</button></span></div>
        <div class="setting"><div><b>Bar lines</b><p>If bar 1 doesn't start on beat 1, move them half a beat at a time.</p></div><span class="row wrap"><button class="icon-btn" data-g="earlier" aria-label="Move bar lines half a beat earlier">${icon('left')}</button><button class="icon-btn" data-g="later" aria-label="Move bar lines half a beat later">${icon('right')}</button><select id="per" aria-label="Beats in a bar">${[2, 3, 4, 5, 6, 7].map((v) => h`<option value="${v}" ${v === t.per ? h`selected` : ''}>${v} beats in a bar</option>`)}</select></span></div>
        <div><button class="btn small" data-g="fresh">Put the chart back as it was</button></div></section>
      <div id="past"></div>`); past(); ink = null; paint(); map(); watchKit(S, (e) => { if (state === 'idle') light(e.lane); }, () => state === 'idle' && !!song && here());
  }
  const goText = () => (state === 'idle' ? h`${icon('play')}Start` : h`${icon('stop')}Stop`); const summary = () => h`${count3()} in ${chart.bars.length} bars, at about ${Math.round(song.bpm)} bpm.`;
  const snapHint = () => ({ 0: 'This song\'s beat wanders, so leave this off to stay with the players.', 3: 'Off keeps each hit where the drummer played it. This one sounds like a shuffle, so triplets suit it.', 4: 'Off keeps each hit where the drummer played it. Snapping tidies the chart onto the beat.' }[suitSnap(song)]);
  const tally = () => { const c = run?.tally || result?.tally; if (!c) return ''; const rows = (run?.mode || result?.mode) === 'wait' ? [['right', 'First time'], ['wrong', 'Wrong drum']] : [['right', 'On time'], ['early', 'Early'], ['late', 'Late'], ['missed', 'Missed'], ['extra', 'Extra']]; return h`${rows.map(([k, t]) => h`<div><dt>${t}</dt><dd class="k-${k === 'extra' ? 'wrong' : k}">${c[k] || 0}</dd></div>`)}<div><dt>In a row</dt><dd>${c.row || 0}</dd></div>`; }; const count1 = (k) => { const c = run.tally; c[k] = (c[k] || 0) + 1; c.row = k === 'right' ? (c.row || 0) + 1 : 0; c.top = Math.max(c.top || 0, c.row); const el = $('#tally'); if (el) render(el, h`${tally()}`); };
  function card() {
    const r = result; const wait = r.mode === 'wait'; const drums = ORDER.map((d) => [d, r.drums?.[d]]).filter(([, v]) => v?.of);
    return h`<section class="panel res songres" id="res" aria-label="How it went"><div class="res-top"><b class="pct num">${r.accuracy}%</b><div class="grow"><h2>${r.accuracy >= 95 ? 'You\'ve got it.' : r.accuracy >= 85 ? 'Nearly there.' : r.accuracy >= 60 ? 'Coming along.' : wait ? 'Slow it down, or take a few bars at a time.' : P().speed > 0.5 ? 'Try it slower, or wait for each hit first.' : 'Take a few bars at a time.'}</h2><p class="muted">${wait ? `${r.right} of ${r.played} right first time.` : `${r.right} of ${r.total} hits on time at ${Math.round(r.speed * 100)}% speed.`}${r.tally.top > 9 ? ` Longest run ${r.tally.top}.` : ''}</p></div></div>
      ${wait ? '' : h`<div class="counts">${[['early', 'early'], ['late', 'late'], ['missed', 'missed'], ['extra', 'extra']].filter(([k]) => r[k]).map(([k, t]) => h`<span><i class="k-${k === 'extra' ? 'wrong' : k}">${MARK[k] || '×'}</i>${r[k]} ${t}</span>`)}</div>`}
      ${r.shift ? h`<p class="fix">Your hits fit the song if they're moved ${Math.abs(r.shift)} ms ${r.shift > 0 ? 'earlier' : 'later'}. That's usually delay in the speaker, headphones or cable, not you. <button class="btn small" data-g="fix">Take it out and mark again</button></p>` : ''}
      ${wait ? '' : timingStrip(r.offs.slice(-140), onTime(), { reach: 130, ends: ['First', 'last hit'] })}
      ${drums.length ? h`<table class="hands"><thead><tr><th></th><th>Average</th><th>Spread</th><th>Hits</th></tr></thead><tbody>${drums.map(([d, v]) => h`<tr><th scope="row">${NAME[d]}</th><td>${v.n ? `${Math.abs(v.off)} ms ${v.off < 0 ? 'early' : 'late'}` : ''}</td><td>${v.n ? `±${v.spread} ms` : ''}</td><td>${v.n} of ${v.of}</td></tr>`)}</tbody></table>` : ''}
      ${r.hard ? h`<div><button class="btn" data-g="hard">${icon('repeat')}Practise bars ${r.hard.from + 1} to ${Math.min(chart.bars.length, r.hard.to + 1)}<span class="muted">went worst</span></button></div>` : ''}</section>`;
  }
  function past() { const el = $('#past'); if (!el || !song.goes.length) return; const how = { wait: 'Waiting', time: 'In time' }; render(el, h`<h2>Your goes</h2><div>${[...song.goes].reverse().slice(0, 8).map((g) => h`<div class="logrow"><time class="muted">${prettyDate(g.day)}</time><span>${how[g.mode]} at ${Math.round(g.speed * 100)}%${g.part ? `, bars ${g.part[0] + 1} to ${g.part[1] + 1}` : ''}</span><span class="num">${g.acc}%</span></div>`)}</div>`); }

  // ---- drawing the falling notes
  const where = () => { if (!run) return part ? chart.bars[part[0]] : pos; if (run.held !== null) return run.held; const p = run.from + (heardAt() - run.base) * run.speed; return run.mode === 'wait' && run.base > heardAt() ? run.from : p; };
  const colours = () => { const c = getComputedStyle($('#way')); const v = (k) => c.getPropertyValue(k).trim(); return { ink: v('--ink'), soft: v('--ink-3'), line: v('--line'), line2: v('--line-2'), surface: v('--surface'), good: v('--good'), snare: v('--w-snare'), kick: v('--w-kick'), hat: v('--w-hat'), early: v('--w-early'), late: v('--w-late'), missed: v('--w-missed'), font: c.fontFamily }; };
  const fit = (cv) => { const d = Math.min(2, devicePixelRatio || 1); const W = cv.clientWidth; const H = cv.clientHeight; if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); } const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); return [g, W, H]; };
  const firstAt = (l, t) => { let a = 0; let b = l.length; while (a < b) { const m = (a + b) >> 1; if (l[m] < t) a = m + 1; else b = m; } return a; };
  function paint() {
    const cv = $('#way'); if (!cv || !chart) return; const [g, W, H] = fit(cv); if (!W) return; ink ||= colours(); const p = where(); const now = performance.now(); const line = H - FOOT; const px = line / (AHEAD * (run?.speed ?? P().speed)); const y = (t) => line - (t - p) * px; const lane = W / 3; const low = p - (FOOT + 20) / px; const high = p + line / px + 0.05;
    ORDER.forEach((d, i) => { const f = 1 - (now - (flash[d] || -1e4)) / 160; if (f > 0) { g.globalAlpha = f * 0.28; g.fillStyle = ink[d]; g.fillRect(i * lane, 0, lane, H); } g.globalAlpha = 1; if (i) { g.fillStyle = ink.line; g.fillRect(i * lane - 0.5, 0, 1, H); } });
    for (let i = Math.max(0, firstAt(chart.grid, low)); i < chart.grid.length && chart.grid[i] < high; i++) { g.fillStyle = ink.line; g.fillRect(0, y(chart.grid[i]) - 0.5, W, 1); }
    g.font = `500 13px ${ink.font}`; for (let i = Math.max(0, firstAt(chart.bars, low)); i < chart.bars.length && chart.bars[i] < high; i++) { const q = y(chart.bars[i]); g.fillStyle = ink.line2; g.fillRect(0, q - 1, W, 2); g.fillStyle = ink.soft; g.textAlign = 'left'; g.fillText(String(i + 1), 5, q - 6); }
    g.fillStyle = ink.ink; g.fillRect(0, line - 1.5, W, 3); const owed = run?.mode === 'wait' ? new Set(run.w.wanted.flatMap((x) => x.ns)) : null; const a = part ? chart.bars[part[0]] - 1e-3 : -1; const z = to(); const pill = (x, q, w, t) => { g.beginPath(); g.roundRect(x, q - t / 2, w, t, t / 2); };
    for (let i = firstAt(times, low); i < times.length && times[i] < high; i++) {
      const n = chart.hits[i]; const m = marks.get(i); const x = ORDER.indexOf(n.drum) * lane; const t = n.accent ? 22 : n.level < 0.5 ? 12 : 17; const w = lane * (n.level < 0.5 ? 0.5 : 0.72); const left = x + (lane - w) / 2; const q = y(n.t); g.globalAlpha = n.t < a || n.t >= z ? 0.25 : 1;
      if (m?.state === 'right' && m.at < 0) { g.fillStyle = ink[n.drum]; pill(left, q, w, t); g.fill(); g.strokeStyle = ink.good; g.lineWidth = 3; pill(left - 4, q, w + 8, t + 8); g.stroke(); continue; }
      if (m && (m.state === 'right' || m.state === 'played')) { const k = (now - m.at) / 260; if (k < 1) { g.globalAlpha = 1 - k; g.strokeStyle = m.state === 'right' ? ink.good : ink[n.drum]; g.lineWidth = 3; pill(left - k * 14, line, w + k * 28, t + k * 22); g.stroke(); } g.globalAlpha = 1; continue; }
      if (m) { g.strokeStyle = ink[m.state] || ink.missed; g.fillStyle = g.strokeStyle; g.lineWidth = 2.5; pill(left, q, w, t); g.stroke(); g.font = `700 16px ${ink.font}`; g.textAlign = 'center'; g.fillText(MARK[m.state] || '', x + lane / 2, q + 5); continue; }
      g.fillStyle = ink[n.drum]; pill(left, q, w, t); g.fill(); if (owed?.has(i)) { g.strokeStyle = ink[n.drum]; g.lineWidth = 2; pill(left - 5, q, w + 10, t + 10); g.stroke(); }
    } g.globalAlpha = 1;
  }
  let times = []; const index = () => { times = chart.hits.map((x) => x.t); };
  /** The whole song in miniature, so a change to the sliders shows everywhere at once. */
  function map() { const cv = $('#map'); if (!cv || !chart) return; const [g, W, H] = fit(cv); if (!W) return; ink ||= colours(); const row = H / 3; const x = (t) => (t / song.length) * W; if (part) { g.fillStyle = ink.line; g.fillRect(x(chart.bars[part[0]]), 0, x(to()) - x(chart.bars[part[0]]), H); } for (const n of chart.hits) { g.globalAlpha = 0.35 + n.level * 0.4; g.fillStyle = ink[n.drum]; g.fillRect(x(n.t), ORDER.indexOf(n.drum) * row + 2, 1.4, row - 4); } if (state === 'idle') { g.globalAlpha = 1; for (const [i, m] of marks) if (['missed', 'wrong'].includes(m.state) && chart.hits[i]) { g.fillStyle = ink.missed; g.fillRect(x(chart.hits[i].t) - 0.5, ORDER.indexOf(chart.hits[i].drum) * row + 1, 2.4, row - 2); } } g.globalAlpha = 1; g.fillStyle = ink.ink; g.fillRect(x(where()) - 1, 0, 2, H); }
  function remake(keep = true) { chart = makeChart(song, song.set); if (part && part[1] >= chart.bars.length) part = null; index(); marks.clear(); result = null; $('#res')?.remove(); const el = $('#sum'); if (el) render(el, h`${summary()}`); paint(); map(); if (keep) save(); }
  /** Changes how the chart is made. `whole` redraws the page too, for the parts that show other numbers. */
  const tune = (fn, whole = true) => { stop(); fn(song.set); remake(); if (whole) draw(); };
  function retempo(bpm) { stop(); const v = Math.round(Math.max(40, Math.min(260, +bpm || song.bpm)) * 10) / 10; const b = findBeats(song, v); song.bpm = b.bpm; song.beats = b.beats; song.set.first = null; part = null; remake(); draw(); }

  // ---- playing
  async function start(again = false) {
    if (!song || state !== 'idle') return; audio(); document.activeElement?.blur?.(); state = 'starting'; result = null; marks.clear(); if (!again) { $('#res')?.remove(); } goLabel(); const { mode, speed } = P(); const src = source();
    // In "play it to me" a kit still lights the pads, if one is plugged in.
    if (mode !== 'hear' || (src === 'midi' && midiNames().length)) if (!await begin(ctx, { want: 'hits', rhythmOnly: false }, (e) => { if (e.from === 'mic') strike(null, e.time); else if (e.lane) strike(e.lane, e.time, e.how, e.maybe); }, (l, f) => { level = Math.max(level * 0.8, Math.min(1, l / (f * 14))); }) && mode !== 'hear') { idle(); return; }
    let b; try { b = await load() && await atSpeed(speed); } catch (err) { console.warn(err); toast('The song couldn\'t be slowed down on this device.'); } if (!b || state !== 'starting' || !song) { idle(); return; }
    const a = from(); const z = to(); let hits = chart.hits.map((x, i) => ({ ...x, ns: [i] })).filter((x) => x.t >= a - 1e-3 && x.t < z); if (src === 'mic') hits = together(hits); if (!hits.length && mode !== 'hear') { idle(); toast('There\'s nothing to play here. Turn the sensitivity up, or choose more drums.'); say(ready()); return; }
    const ac = audio(); run = { mode, speed, buf: b, from: a, to: z, base: 0, held: null, src: null, raw: [], tally: {}, t0: performance.now(), cue: firstAt(times, a - 1e-3), part, seen: 0 }; state = 'on'; run.hits = hits;
    if (mode === 'wait') { run.w = createWaiter(hits); sound(a, ac.currentTime + 0.35); ask1(); } else {
      const g0 = Math.max(0, firstAt(chart.grid, a - 0.02)); const beat = (chart.grid[g0 + 1] - chart.grid[g0]) || 60 / song.bpm; const lead = mode === 'time' ? Math.max(0, chart.per * beat - (chart.grid[g0] - a)) / speed : 0; const at = (t) => lead + (t - a) / speed; const ev = [];
      if (mode === 'time') for (let i = 0; i < chart.per; i++) ev.push({ t: at(chart.grid[g0] - (chart.per - i) * beat), play: (t) => clickAt(S().metro, i ? 1 : 2, t) });
      if (P().click) for (let i = g0; i < chart.grid.length && chart.grid[i] < z; i++) ev.push({ t: at(chart.grid[i]), play: (t) => clickAt(S().metro, (i - (chart.first >> 1)) % chart.per ? 1 : 2, t) });
      if (P().drums) for (const x of hits) for (const i of x.ns) { const n = chart.hits[i]; ev.push({ t: at(n.t), play: (t) => drum(n.drum, n.level * 0.55 * S().metro.volume, t) }); }
      const zero = track.start(ev, 0.15); sound(a, zero + lead); run.count = { from: zero + at(chart.grid[g0] - chart.per * beat), beat: beat / speed }; if (mode === 'time') { run.opt = { bpm: chart.bpm * speed, start: zero + lead - a / speed, onTime: onTime(), rounds: 1, reach: Math.max((onTime() + 8) / 1000, reachOf(hits, speed)) }; run.pat = { hits, beats: chart.beats }; run.d = createDrill(run.pat, run.opt); } else say('Listen, and watch which drums fall.');
    }
    goLabel(); navigator.wakeLock?.request('screen').then((l) => { if (state === 'on') lock = l; else l.release(); }).catch(() => {}); if (!again) { const r = $('.wayw')?.getBoundingClientRect(); if (r && (r.top < 0 || r.bottom > innerHeight)) $('.wayw').scrollIntoView({ block: innerHeight < r.height ? 'start' : 'end', behavior: 'smooth' }); } requestAnimationFrame(frame);
  }
  const idle = () => { end(); state = 'idle'; run = null; goLabel(); if (song && chart) say(ready()); }; const goLabel = () => { const el = $('[data-g=go]'); if (el) render(el, goText()); };
  /** Plays the recording from song time `p`, with that moment leaving the speakers at `when`. */
  function sound(p, when) { const ac = audio(); const s = ac.createBufferSource(); const g = ac.createGain(); s.buffer = run.buf; s.connect(g).connect(ac.destination); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(0.9, when + 0.006); s.start(when, Math.max(0, p / run.speed)); run.src = s; run.gain = g; run.from = p; run.base = when; run.held = null; }
  function hush() { if (!run?.src) return; const ac = audio(); const { src, gain } = run; gain.gain.cancelScheduledValues(ac.currentTime); gain.gain.setTargetAtTime(0, ac.currentTime, 0.008); try { src.stop(ac.currentTime + 0.05); } catch { /* it had ended */ } run.src = null; }
  const ask1 = () => { const w = run.w.wanted; if (w.length) say(source() === 'mic' ? 'Hit it' : w.map((x) => NAME[x.drum]).join(' and ').replace(/^(.)(.*)$/, (_, a, b) => a + b.toLowerCase())); };
  const light = (d, cue) => { flash[d] = performance.now(); const el = $(`[data-limb="${d}"]`); if (!el) return; el.classList.add(cue ? 'cue' : 'hit'); setTimeout(() => el.classList.remove('hit', 'cue'), 110); if (state === 'idle') { paint(); setTimeout(paint, 90); setTimeout(paint, 180); } };

  function strike(d, t, how = null, maybe = false) {
    if (d) light(d); if (state !== 'on' || !run || run.mode === 'hear') return;
    if (run.mode === 'wait') {
      const p = run.held ?? run.from + (t - run.base) * run.speed; const m = run.w.hit(d, p, how, maybe); if (m.state === 'extra' || m.state === 'bounce') return; if (m.state === 'wrong') { count1('wrong'); say(`Not the ${NAME[d].toLowerCase()}. ${run.w.wanted.map((x) => NAME[x.drum]).join(' and ')}`, 'bad'); return; }
      m.got.forEach((x) => x.ns.forEach((i) => marks.set(i, { state: 'right', at: performance.now() }))); if (m.clean && run.w.at > run.seen) count1('right'); run.seen = run.w.at; if (run.w.done) { say('That\'s the end.', 'good'); run.over = performance.now() + 900; } else ask1(); if (run.held !== null && (run.w.done || run.w.next > run.held + 0.004)) sound(run.held, audio().currentTime + 0.012); return;
    }
    if (t < run.base - 0.2) return; run.raw.push({ part: null, t, drum: d, how, maybe }); const m = run.d.hit(null, t, d, how, maybe); if (source() === 'midi' && run.raw.length % 16 === 0 && run.raw.length <= 64 && learn()) return; if (m.state === 'bounce') return; put(m); say(m.state === 'extra' ? (d ? `No ${NAME[d].toLowerCase()} there` : 'One too many') : m.state === 'right' ? `On time (${m.off > 0 ? '+' : ''}${m.off} ms)` : `${Math.abs(m.off)} ms ${m.state}`, m.state === 'right' ? 'good' : m.state === 'extra' ? 'bad' : '');
  }
  /** The hits so far, as findShift and markAgain want them, with only the notes that are due by `z`. */
  const sofar = (r, z) => [{ ...r.opt, at: r.opt.start, pat: { beats: r.pat.beats, hits: r.pat.hits.filter((x) => r.opt.start + x.t / r.speed < z) } }];
  /** Takes out a steady delay as soon as sixteen hits agree on it, and marks them again. */
  function learn() {
    const r = run; const list = sofar(r, r.raw.at(-1).t + 0.2); const was = E().shift.midi || 0; if (list[0].pat.hits.length < 8) return false; const ms = findShift(list, r.raw, { sure: 0.7, lean: r.raw.length >= 32 ? 20 : 0 }); if (!ms || was + ms < 0) return false; setShift(store, was + ms, 'midi'); r.raw.forEach((e) => { e.t -= ms / 1000; });
    r.d = markAgain([{ ...r.opt, at: r.opt.start, pat: r.pat }], r.raw, 0)[0].d; r.d.tick(heardAt() - behind()); marks.clear(); r.tally = {}; r.d.marks.forEach(put); const n = $('#shift'); if (n) n.textContent = `${E().shift.midi} ms`; say(`Your kit arrives ${Math.abs(ms)} ms ${ms > 0 ? 'late' : 'early'}, so that's taken out now`, 'good'); return true;
  }
  const put = (m) => { if (m.state !== 'extra') run.hits[m.i].ns.forEach((i) => marks.set(i, { state: m.state, at: performance.now() })); count1(m.state); };
  function frame() {
    if (state !== 'on' || !run) return; const now = heardAt(); const p = where(); const lv = $('#lvl'); if (lv) { lv.style.transform = `scaleX(${level.toFixed(3)})`; level *= 0.92; }
    if (run.mode === 'wait') { const s = run.held === null ? run.w.stop(p - 0.05) : null; if (s !== null) { hush(); run.held = Math.max(0, s); } if (run.over ? performance.now() > run.over : p > run.to + 0.4) { stop(true); return; } }
    if (run.mode === 'time') { run.d.tick(now - behind()).forEach(put); if (now < run.base) { const n = Math.floor((now - run.count.from) / run.count.beat) + 1; if (n > 0 && n <= chart.per) say(`Counting in: ${n}`); } }
    if (run.mode === 'hear') while (run.cue < times.length && times[run.cue] <= p) { const n = chart.hits[run.cue]; if (times[run.cue] > p - 0.1) light(n.drum, true); marks.set(run.cue, { state: 'played', at: performance.now() }); run.cue += 1; }
    if (run.mode !== 'wait' && now > run.base + (run.to - run.from) / run.speed + (run.mode === 'time' ? behind() + run.opt.reach : 0.1)) { stop(true); return; }
    paint(); if (!(run.tick = ((run.tick || 0) + 1) % 6)) { map(); const s = $('#seek'); const v = Math.max(0, p); if (s) s.value = v; const c = $('#stime'); if (c) c.textContent = `${clock(v)} of ${clock(song.length)}`; } requestAnimationFrame(frame);
  }
  /** `ended` is true when it ran to its end by itself. */
  function stop(ended = false) {
    if (state === 'idle') return; if (state === 'starting') { idle(); say(ready()); return; } const r = run; const p = Math.max(0, where()); hush(); track.stop(); end(); lock?.release?.(); lock = null; state = 'idle'; run = null; if (!part) pos = ended ? 0 : chart.bars[barAt(p)] || 0; const sec = Math.round((performance.now() - r.t0) / 1000);
    if (r.mode === 'wait') { const w = r.w.result(); if (w.played >= 6) keep({ ...w, mode: 'wait', speed: r.speed, tally: r.tally, hard: hardest(r.w.groups.slice(0, w.played).map((g) => ({ bar: r.hits.find((x) => x.t === g.t)?.bar ?? 0, good: !g.slip }))) }, r); }
    if (r.mode === 'time' && r.d.marks.filter((m) => m.state !== 'missed').length >= 4) { const cut = r.raw.slice(0, 160); const list = cut.length ? sofar(r, cut.at(-1).t + 0.2) : null; keep(sumUp(r.d, r, list?.[0].pat.hits.length > 7 ? findShift(list, cut) : null), r); }
    if (r.mode !== 'hear') ctx.drummed?.({ name: song.name }, sec); if (!here()) return; if (ended && part && P().repeat && r.mode !== 'hear') { draw(); setTimeout(() => { if (state === 'idle' && song && here()) start(true); }, 900); return; } marksAfter(r); draw(); if (result) $('#res')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  const marksAfter = (r) => { if (r.mode === 'hear') marks.clear(); else for (const [i, m] of marks) if (m.state === 'right') m.at = -1e4; };
  function sumUp(d, r, shiftBy) { const x = d.result(); const drums = Object.fromEntries(ORDER.map((k) => { const l = d.marks.filter((m) => m.state !== 'extra' && r.hits[m.i].drum === k); const o = l.filter((m) => m.off !== undefined).map((m) => m.off); const av = o.reduce((a, b) => a + b, 0) / (o.length || 1); return [k, { of: l.length, n: o.length, off: Math.round(av), spread: Math.round(Math.sqrt(o.reduce((a, b) => a + (b - av) ** 2, 0) / (o.length || 1))) }]; })); return { ...x, mode: 'time', speed: r.speed, tally: { ...r.tally, right: x.right, early: x.early, late: x.late, missed: x.missed, extra: x.extra }, drums: source() === 'mic' ? null : drums, shift: shiftBy, again: r, hard: hardest(d.marks.filter((m) => m.state !== 'extra').map((m) => ({ bar: r.hits[m.i].bar, good: m.state === 'right' }))) }; }
  function keep(x, r) { result = x; song.goes.push({ day: todayKey(), mode: x.mode, speed: x.speed, acc: x.accuracy, n: x.total, part: r.part ? [...r.part] : null }); if (song.goes.length > 100) song.goes.shift(); save(); }
  /** Takes a steady delay out of the last go, marks it again, and corrects what was saved. */
  function fix() { const { again: r, shift: ms } = result; setShift(store, (E().shift[source()] || 0) + ms, source()); const d = createDrill(r.pat, r.opt); const last = r.d.marks.length ? r.opt.start + Math.max(...r.d.marks.filter((m) => m.i !== undefined).map((m) => r.hits[m.i].t)) / r.speed : 0; marks.clear(); const lay = (m) => { if (m.i !== undefined) r.hits[m.i].ns.forEach((i) => marks.set(i, { state: m.state, at: -1e4 })); }; for (const e of r.raw) { const t = e.t - ms / 1000; d.tick(t - r.opt.reach).forEach(lay); lay(d.hit(null, t, e.drum, e.how, e.maybe)); } d.tick(last + r.opt.reach + 0.001).forEach(lay); result = sumUp(d, r, null); song.goes.at(-1).acc = result.accuracy; save(); draw(); toast('Delay taken out'); }

  // ---- what you press
  function click(e) {
    const t = e.target.closest('button'); if (!t) return; const d = t.dataset; if ('ekit' in d) { stop(); kitSheet(ctx, () => { if (song) draw(); else list(); }); return; } if (d.shift) { stop(); delayClick(ctx, t, draw); return; }
    const again = () => { stop(); draw(); }; if (d.g === 'add') choose(); if (!song || !chart) return;
    if (d.seg === 'smode') { stop(); store.update((s) => { s.song.mode = d.value; }); result = null; marks.clear(); draw(); $(`[data-seg=smode][data-value=${d.value}]`)?.focus(); } if (d.seg === 'snap') { tune((s) => { s.snap = +d.value; }); $(`[data-seg=snap][data-value="${d.value}"]`)?.focus(); }
    const act = { go: () => (state === 'idle' ? start() : stop()), input: () => { stop(); inputSheet(ctx, { kind: 'hits', onClose: draw }); }, whole: () => { stop(); part = null; again(); }, half: () => retempo(song.bpm / 2), double: () => retempo(song.bpm * 2), earlier: () => tune((s) => { s.first = (chart.first + s.per * 2 - 1) % (s.per * 2); }), later: () => tune((s) => { s.first = (chart.first + 1) % (s.per * 2); }), fresh: () => { const b = findPulse(song); song.bpm = b.bpm; song.beats = b.beats; part = null; tune((s) => Object.assign(s, newSet())); toast('The chart is back as it was'); }, fix, hard: () => { part = [result.hard.from, Math.min(chart.bars.length - 1, result.hard.to)]; result = null; marks.clear(); draw(); $('.wayw')?.scrollIntoView({ block: 'nearest' }); }, more: () => menu(t, [{ label: 'Rename', icon: 'edit', run: rename }, { label: 'Delete', icon: 'trash', danger: true, run: drop }]) }[d.g]; act?.();
  }
  async function rename() { const v = await promptSheet({ title: 'Rename this song', label: 'Name', value: song.name }); if (!v || !song) return; song.name = v; save(); draw(); }
  async function drop() { const one = song; if (!await confirmSheet({ title: `Delete ${one.name}?`, text: 'The chart, your goes and Ostinato\'s copy of the recording all go. The file you added isn\'t touched.', action: 'Delete', danger: true })) return; stop(); mem.delete(one.id); try { await shelf().del('songs', one.id); await shelf().del('files', one.id); } catch { /* it was never stored */ } song = null; go('drums/songs'); toast('Song deleted'); }
  function change(e) {
    const t = e.target; if (!song) return; if (t.dataset.opt) { store.update((s) => { s.song[t.dataset.opt] = t.checked; }); if (t.dataset.opt !== 'repeat' && t.dataset.opt !== 'sound') stop(); return; } if (t.id === 'sspeed') { stop(); store.update((s) => { s.song.speed = +t.value; }); result = null; marks.clear(); draw(); $('#sspeed').focus(); }
    if (t.dataset.lane) tune((s) => { s.lanes = ORDER.filter((k) => (k === t.dataset.lane ? t.checked : s.lanes.includes(k))); }, false); if (t.id === 'sbpm') retempo(t.value); if (t.id === 'per') tune((s) => { s.per = +t.value; s.first = null; }); if (t.id === 'sens' || t.id === 'gap') save();
    if (t.id === 'ba' || t.id === 'bb') { stop(); const n = chart.bars.length; let a = Math.max(1, Math.min(n, Math.round(+$('#ba').value) || 1)); let b = Math.max(1, Math.min(n, Math.round(+$('#bb').value) || n)); if (a > b) { if (t.id === 'ba') b = Math.min(n, a + 3); else a = Math.max(1, b - 3); } part = a === 1 && b === n ? null : [a - 1, b - 1]; result = null; marks.clear(); draw(); $(`#${t.id}`)?.focus(); }
  }
  let later = 0; function input(e) { const t = e.target; if (!song) return; if (t.id === 'seek') { if (state !== 'idle') stop(); pos = +t.value; $('#stime').textContent = `${clock(pos)} of ${clock(song.length)}`; paint(); map(); } if (t.id === 'sens' || t.id === 'gap') { if (state !== 'idle') stop(); song.set[t.id === 'sens' ? 'sensitivity' : 'gap'] = +t.value; const o = $(`#${t.id}v`); if (o) o.textContent = t.id === 'gap' ? `${t.value} ms` : t.value; cancelAnimationFrame(later); later = requestAnimationFrame(() => remake(false)); } }
  const hitLane = (d, e) => { audio(); if (source() === 'keys' && P().sound && (state !== 'on' || run?.mode !== 'hear')) drum(d, 0.7); strike(d, keyTime(e) - (E().shift.keys || 0) / 1000); };
  const key = (e) => { if (!song || !chart) return false; const d = KEYS[e.key === ' ' ? ' ' : e.key.toLowerCase()]; if (d && (d !== 'kick' || state === 'on')) { if (!e.repeat) hitLane(d, e); return true; } if (e.key === 'Escape' && state !== 'idle') { stop(); return true; } return false; };
  const down = (e) => { const b = e.target.closest('[data-limb]'); if (b && song) { e.preventDefault(); hitLane(b.dataset.limb, e); } const m = e.target.closest('#map'); if (m && song && !part) { stop(); pos = Math.max(0, Math.min(song.length - 1, ((e.clientX - m.getBoundingClientRect().left) / m.clientWidth) * song.length)); const s = $('#seek'); if (s) s.value = pos; $('#stime').textContent = `${clock(pos)} of ${clock(song.length)}`; paint(); map(); } };
  document.addEventListener('dragover', (e) => { if (here() && e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); $('.drop')?.classList.add('over'); } }); document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('.drop')?.classList.remove('over'); }); document.addEventListener('drop', (e) => { if (!here()) return; e.preventDefault(); $('.drop')?.classList.remove('over'); add([...(e.dataTransfer?.files || [])]); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state !== 'idle') stop(); });
  return { list, open: async (id) => { await open(id); if (chart) { index(); paint(); map(); } }, stop, click, change, input, key, down, resize() { paint(); map(); }, toggle: () => (state === 'idle' ? start() : stop()), get busy() { return state !== 'idle'; }, leave() { stop(); hearMidi(null); song = null; chart = null; setTimeout(() => { if (!here()) free(); }, 0); } };
}
