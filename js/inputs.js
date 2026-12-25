// Choosing and setting up what Ostinato listens to. One sheet, used by the player, free practice and the drum room.
import { $, $$, h, render, icon, sheet, segmented, toast } from './ui.js';
import { TIMING } from './follow.js';
import { calibrate, calibrateByPlaying, hearMic, stopHearing, hearMidi, openMidi, midiNames, midiCan, midiOpen, micError, keyTime } from './listen.js';
import { shiftFrom } from './ear.js';
import { createKitEar } from './ekit.js';
import { kitSheet, lamp } from './kitsheet.js';
import { audio, clickAt } from './audio.js';
import { noteOf, midiToFreq } from './pitch.js';

export const SOURCES = { mic: { name: 'Microphone', icon: 'mic' }, midi: { name: 'MIDI', icon: 'link' }, keys: { name: 'Keyboard', icon: 'keyboard' } };
export const noteName = (m) => { const n = noteOf(midiToFreq(m)); return `${n.name}${n.octave}`; };
/** Computer keys as a piano, from the C given by the octave. */
export const PIANO_KEYS = 'awsedftgyhujkolp;';

/** The delay you've set for an input, in seconds. */
export const shiftOf = (S, source = S().ear.source) => (S().ear.shift[source] || 0) / 1000;
export const setShift = (store, ms, source) => store.update((s) => { s.ear.shift[source || s.ear.source] = Math.max(-200, Math.min(500, Math.round(ms))); });
/** The delay row: a number to nudge, and a test that finds it. Used here and in the drum room. */
export const delayRow = (S) => { const ms = S().ear.shift[S().ear.source]; return h`<div class="delay"><b>Delay</b><button class="icon-btn" type="button" data-shift="-5" aria-label="5 milliseconds less">${icon('minus')}</button><span class="num" id="shift">${ms} ms</span><button class="icon-btn" type="button" data-shift="5" aria-label="5 milliseconds more">${icon('plus')}</button><button class="btn small" type="button" data-shift="find">${icon('timer')}Find it for me</button></div>`; };
/** You tap along with twelve clicks, and the usual gap becomes the delay. */
export function delaySheet(ctx, onClose = () => {}) {
  const { S, store } = ctx; let taps = []; let sent = []; let state = 'ready'; let note = ''; let timer; let on = true; const src = S().ear.source; const how = { mic: 'Hit your pad or play one short note', midi: 'Hit your pad or play one note', keys: 'Press any letter key, or the big button,' }[src];
  const tap = (t) => { if (state !== 'on') return; taps.push(t); const b = $('[data-tap]', sh.el); if (b) { b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 90); } };
  const press = (e) => { if (e.repeat || e.ctrlKey || e.metaKey || !/^[a-z ]$/i.test(e.key)) return; if (state === 'on') { e.preventDefault(); e.stopPropagation(); tap(keyTime(e)); } }; addEventListener('keydown', press, true);
  const sh = sheet({ title: 'Find the delay', body: h`<div id="fd" class="inputs"></div>`, foot: h`<button class="btn" data-close>Done</button>`, onClose: () => { on = false; clearTimeout(timer); removeEventListener('keydown', press, true); end(); onClose(); } });
  const draw = () => render($('#fd', sh.el), h`<p>Speakers, headphones and microphones all add a little delay, and Bluetooth adds a lot. ${how} along with the clicks for about ten seconds, and Ostinato takes the delay out from then on.</p><p>Close your eyes if it helps, and follow the sound, not the screen.</p>${state === 'on' ? h`<button class="btn tapbig" type="button" data-tap>${src === 'keys' ? 'Tap here' : 'Listening'}</button>` : h`<button class="btn primary" type="button" data-find>${note ? 'Try again' : 'Start the clicks'}</button>`}${note ? h`<p role="status"><b>${note}</b></p>` : ''}`);
  async function go() {
    note = ''; taps = []; if (src !== 'keys' && !await begin(ctx, { want: 'hits', raw: true }, (e) => tap(e.time))) return; if (!on) { end(); return; } state = 'on'; draw(); const at = audio().currentTime + 0.7; const gap = 0.75; sent = Array.from({ length: 14 }, (_, i) => at + i * gap); sent.forEach((t, i) => clickAt({ ...S().metro, volume: 1 }, i % 4 ? 1 : 2, t));
    timer = setTimeout(() => { end(); state = 'ready'; const d = shiftFrom(sent.slice(2), taps); if (d === null) note = taps.length < 6 ? 'Not enough taps came through. Tap once on every click.' : 'Those were too uneven to use. Tap once on every click, and take your time.'; else { const ms = Math.round((d * 1000) / 5) * 5; setShift(store, ms, src); note = Math.abs(ms) < 15 ? 'There\'s hardly any delay, so nothing needs changing.' : `${Math.abs(S().ear.shift[src])} ms ${ms > 0 ? 'of delay' : 'early'}, and now it's taken out.${ms > 120 ? ' That much usually means Bluetooth. A cable or the built-in speaker will feel much better, because the clicks reach you late too.' : ''}`; } draw(); }, (0.7 + 14 * gap + 0.4) * 1000);
  }
  sh.el.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-tap]')) { e.preventDefault(); tap(keyTime(e)); } }); sh.el.addEventListener('click', (e) => { if (e.target.closest('[data-find]')) go(); }); draw(); return sh;
}
/** Handles a press on the delay row. True if it was one. */
export function delayClick(ctx, b, redraw) { const v = b?.dataset.shift; if (!v) return false; if (v === 'find') { delaySheet(ctx, redraw); return true; } setShift(ctx.store, ctx.S().ear.shift[ctx.S().ear.source] + +v, ctx.S().ear.source); const el = b.parentElement.querySelector('#shift'); if (el) el.textContent = `${ctx.S().ear.shift[ctx.S().ear.source]} ms`; return true; }

export function inputSheet(ctx, { kind = 'notes', onClose = () => {} } = {}) {
  const { S, store } = ctx; let busy = ''; let note = ''; let learn = null; const drums = kind === 'hits';
  const sh = sheet({ title: 'What should Ostinato listen to?', body: h`<div id="in" class="inputs"></div>`, foot: h`<button class="btn primary" data-close>Done</button>`, onClose: () => { stopHearing(); hearMidi(null); onClose(); } });
  const draw = () => {
    const e = S().ear; const mic = e.mic; const names = midiNames();
    render($('#in', sh.el), h`${segmented('source', e.source, Object.entries(SOURCES).map(([k, v]) => [k, v.name]))}
      ${e.source === 'mic' ? h`<p>${drums ? 'Put the device near the pad. The microphone hears when you hit, but not which hand, so it follows the written sticking. Wear headphones, or it will hear the clicks too.' : h`<b>The microphone works best for one note at a time.</b> It can't pick apart chords, so when a chord is written it listens for the top note. For two hands at once, use a MIDI cable.`} Nothing is recorded or sent anywhere.</p>
        <div class="setting"><div><b>Set up the microphone</b><p>${busy === 'room' ? 'Listening to the room. Keep quiet for a moment.' : busy === 'clicks' ? 'Playing eight clicks through the speaker and listening for them.' : busy === 'play' ? 'Play any note on each click, twelve times.' : note || (mic ? `Set up. Delay ${Math.round((mic.delay ?? 0) * 1000)} ms, room noise ${mic.floor <= 0.004 ? 'very low' : mic.floor < 0.012 ? 'low' : mic.floor < 0.03 ? 'medium' : 'high'}.` : 'Takes seven seconds. Measures the noise in the room and the delay between playing and hearing, so you aren\'t marked late for it.')}</p></div></div>
        <div class="row wrap"><button class="btn small ${mic ? '' : 'primary'}" data-in="cal" ${busy ? 'disabled' : ''}>${icon('sound')}Measure with the speaker</button><button class="btn small" data-in="calplay" ${busy ? 'disabled' : ''}>${icon('mic')}Measure by playing along</button></div><p class="muted small">Use the second one if you wear headphones. Measure again if you change either.</p>` : ''}
      ${e.source === 'midi' && drums ? h`<p>${midiCan() ? names.length ? h`Plugged in: <b>${names.join(', ')}</b>.` : 'Plug in an electronic drum kit by USB, switch it on, and connect it here.' : 'This browser can\'t use MIDI. Chrome, Edge and Firefox can.'}</p>${midiCan() ? h`<div class="row wrap"><button class="btn small ${names.length ? '' : 'primary'}" data-in="kit">${icon('drum')}${names.length ? 'Pads and device' : 'Connect e-kit'}</button><span class="heard num" id="heard"></span></div>` : ''}
        ${drums && names.length ? h`<div class="setting"><div><b>Tell the hands apart</b><p>${learn === 'R' ? 'Hit the pad you\'ll use for your right hand.' : learn === 'L' ? 'Now the one for your left hand.' : e.pads ? 'Two pads are set, one for each hand.' : 'With one pad, Ostinato can\'t see which hand hit it. Use two and it can.'}</p></div><button class="btn small" data-in="pads">${e.pads ? 'Change' : 'Set two pads'}</button></div>` : ''}` : ''}
      ${e.source === 'midi' && !drums ? h`<p>${midiCan() ? names.length ? h`Connected: <b>${names.join(', ')}</b>. ${learn ? '' : 'Play something to test it.'}` : 'No instrument found yet. Plug in a digital piano or electronic kit by USB and switch it on, then press Look again.' : 'This browser can\'t use MIDI. Chrome and Edge can, and so can Firefox. Safari can\'t.'}</p>${midiCan() ? h`<div class="row wrap"><button class="btn small" data-in="midi">${names.length ? 'Look again' : 'Look for instruments'}</button><span class="heard num" id="heard"></span></div>` : ''}
` : ''}
      ${e.source === 'keys' ? (drums ? h`<p><kbd>F</kbd> is your left hand, <kbd>J</kbd> your right and <kbd>Space</kbd> your foot.</p>` : h`<p>The middle row of letters is a piano, with <kbd>A</kbd> as C. <kbd>W</kbd> <kbd>E</kbd> <kbd>T</kbd> <kbd>Y</kbd> <kbd>U</kbd> are the black keys, and <kbd>Z</kbd> and <kbd>X</kbd> move it down or up an octave. You can also press the keys on the screen.</p>`) : ''}
      ${delayRow(S)}<p class="muted small">If everything you play is marked late, or early, the delay is off. Each input keeps its own.</p>
      <div class="setting"><div><b>Timing</b><p>A note counts as on time within ${TIMING[e.timing].ms}${drums ? ' ms for tunes, or half that for drums.' : ' ms of the beat.'}</p></div>${segmented('timing', e.timing, Object.entries(TIMING).map(([k, v]) => [k, v.name]))}</div>
      ${drums ? '' : h`<label class="row"><input type="checkbox" data-in="octave" ${e.octave ? 'checked' : ''}>Accept the right note in any octave</label><p class="muted small">Leave this on for the microphone, which sometimes hears a note an octave out, and for guitars and voices, which sound lower than written.</p>`}`);
  };
  const saveMic = (r) => { if (r.delay === null) { note = 'The clicks didn\'t come through clearly. Turn the speaker up, or measure by playing along.'; store.update((s) => { s.ear.mic = { delay: s.ear.mic?.delay ?? null, floor: r.floor }; }); } else { note = ''; store.update((s) => { s.ear.mic = r; }); } };
  const listenMidi = () => hearMidi((e) => { if (!e.on) return; const el = $('#heard', sh.el); if (learn) { const first = learn === 'R'; store.update((s) => { s.ear.pads = { ...(first ? {} : s.ear.pads), [learn]: e.midi }; }); learn = first ? 'L' : null; draw(); } else if (el) el.textContent = drums ? `Pad ${e.midi}` : noteName(e.midi); });
  sh.el.addEventListener('click', async (e) => {
    if (delayClick(ctx, e.target.closest('[data-shift]'), () => { if (sh.el.isConnected) draw(); })) return; const b = e.target.closest('[data-in], [data-seg]'); if (!b || b.tagName !== 'BUTTON') return;
    if (b.dataset.seg === 'source') { store.update((s) => { s.ear.source = b.dataset.value; s.ear.picked = true; s.ear.octave = b.dataset.value === 'mic'; }); if (b.dataset.value === 'midi' && !drums) { try { await openMidi(draw); listenMidi(); } catch { note = 'MIDI is blocked in this browser\'s site settings.'; } } draw(); }
    if (b.dataset.seg === 'timing') { store.update((s) => { s.ear.timing = b.dataset.value; }); draw(); }
    const act = b.dataset.in;
    if (act === 'midi') { try { await openMidi(draw); listenMidi(); if (!midiNames().length) toast('No MIDI instrument found'); } catch { toast('MIDI is blocked in this browser\'s site settings'); } draw(); }
    if (act === 'kit') { learn = null; kitSheet(ctx, () => { if (sh.el.isConnected) { listenMidi(); draw(); } }); }
    if (act === 'pads') { learn = 'R'; listenMidi(); draw(); }
    if (act === 'cal' || act === 'calplay') {
      try { if (act === 'cal') saveMic(await calibrate(S().metro, (w) => { busy = w; draw(); })); else { busy = 'play'; draw(); const d = await calibrateByPlaying(S().metro, S().ear.mic?.floor); if (d === null) note = 'That was too uneven to use. Play one short note on each click.'; else { note = ''; store.update((s) => { s.ear.mic = { floor: s.ear.mic?.floor || 0.008, delay: d }; }); } } } catch (err) { note = micError(err); }
      busy = ''; if (sh.el.isConnected) draw();
    }
  });
  sh.el.addEventListener('change', (e) => { if (e.target.dataset.in === 'octave') store.update((s) => { s.ear.octave = e.target.checked; }); });
  if (S().ear.source === 'midi' && (!drums || midiOpen())) openMidi(draw).then(() => { listenMidi(); draw(); }).catch(() => {}); draw(); return sh;
}

/** Starts listening to the chosen source. Returns false, with a message, if it can't. */
export async function begin({ S }, { want, range, raw = false, rhythmOnly = true }, onEvent0, onLevel) {
  const e = S().ear; const onEvent = (m) => { const late = raw ? 0 : shiftOf(S); onEvent0(late && ['mic', 'midi'].includes(m.from) ? { ...m, time: m.time - late } : m); }; try {
    if (e.source === 'mic') await hearMic({ want, set: e.mic, a4: S().settings.a4, range }, onEvent, onLevel);
    if (e.source === 'midi') { await openMidi(); if (!midiNames().length) { toast('No MIDI instrument is connected. Check the cable, or choose another input.'); return false; } }
    if (want !== 'hits') { hearMidi((m) => { if (m.on) onEvent(m); }); return true; }
    const ear = createKitEar(() => S().ear.kit); let told = false; hearMidi((m) => { if (!m.on) return; const k = ear(m); lamp(k); if (k.ok) onEvent(k); else if (k.why === 'unknown' && !rhythmOnly) return; else if (k.why === 'unknown') onEvent(k); else if (k.why === 'channel' && !told) { told = true; toast(`Your kit is on channel ${m.channel + 1}, not 10. Change that in the kit's settings here, or on the kit.`, { timeout: 6000 }); } }); return true;
  } catch (err) { toast(e.source === 'mic' ? micError(err) : 'MIDI is blocked in this browser\'s site settings'); return false; }
}
export const end = () => { stopHearing(); hearMidi(null); };
/** How to lag behind the clock before calling a note missed: sound through a microphone takes a while to be named. */
export const lag = (S) => Math.max(0, shiftOf(S)) + (S().ear.source === 'mic' ? 0.32 + (S().ear.mic?.delay || 0.06) : 0.03);
