// Connecting an electronic drum kit: the button, the device list, a light for every pad, and teaching it your notes.
import { $, $$, h, render, icon, sheet, toast } from './ui.js';
import { PADS, notesOf, teach, forget, emptyKit, likely, sameDevice, createKitEar } from './ekit.js';
import { midiCan, midiInputs, midiOpen, midiAllowed, openMidi, hearMidi } from './listen.js';
import { delayRow, delayClick } from './inputs.js';

const WHY = { device: 'from another device, so it isn\'t used', unknown: 'not a pad yet. Press Teach beside one, then hit it again', double: 'sent twice for one hit, so it counts once' };
export const kitMessage = (e) => { const what = `Note ${e.midi}`; return e.ok ? `${what}, ${PADS[e.pad][0].toLowerCase()}${e.maybe ? '. Maybe an echo of the last hit' : ''}` : e.why === 'channel' ? `${what}, on channel ${e.channel + 1}. Drums should be on 10` : `${what}, ${WHY[e.why]}`; };
/** A line that lights up with the last thing the kit sent, or everything struck together. Used on the drum pages too. */
export const lampRow = (text = 'Hit a pad to test it.') => h`<p class="lamp" id="lamp" aria-live="off"><i></i><span class="num">${text}</span></p>`;
let chord = [];
export function lamp(e, root = document) {
  const at = e.stamp ?? e.time; chord = [...chord.filter((x) => Math.abs(at - (x.stamp ?? x.time)) < 0.045), e]; const el = $('#lamp', root); if (!el) return; const pads = [...new Set(chord.filter((x) => x.ok && !x.maybe).map((x) => PADS[x.pad][0].toLowerCase().replace(/^(.*), (.*)$/, '$2 $1')))]; const many = pads.length > 1;
  el.lastElementChild.textContent = many ? `${pads.slice(0, -1).join(', ')} and ${pads.at(-1)} together`.replace(/^./, (c) => c.toUpperCase()) : kitMessage(e); el.classList.toggle('odd', !e.ok && !many); el.classList.remove('on'); requestAnimationFrame(() => el.classList.add('on'));
}

export function kitSheet(ctx, onClose = () => {}) {
  const { S, store } = ctx; const kit = () => S().ear.kit; const set = (k) => store.update((s) => { s.ear.kit = { ...s.ear.kit, ...k }; }); let learn = null; let blocked = false; let log = []; const sent = {}; const ear = createKitEar(kit);
  const sh = sheet({ title: 'Electronic drum kit', className: 'wide', body: h`<div id="kit" class="inputs"></div>`, foot: h`<button class="btn primary" data-close>Done</button>`, onClose: () => { hearMidi(null); onClose(); } });
  const draw = () => {
    const list = midiInputs(); const open = midiOpen(); const k = kit(); const here = k.device && list.some((d) => sameDevice(k, d));
    render($('#kit', sh.el), h`${!midiCan() ? h`<p><b>This browser can't use MIDI.</b> Open Ostinato in Chrome, Edge or Firefox on a computer or Android. Safari, and every browser on iPhone and iPad, can't.</p>` : !open ? h`<p>Plug the kit into this device with its USB cable and switch it on. Then press the button, and say yes when the browser asks about MIDI.</p><div><button class="btn primary" data-k="connect">${icon('link')}Connect e-kit</button></div>${blocked ? h`<p class="fix">MIDI is blocked for this site. Allow it in the browser's site settings, beside the address, then press Connect again.</p>` : ''}`
      : h`<label class="setting"><b>Device</b><select id="kitdev">${k.device && !here ? h`<option value="gone" selected>${k.device.name} (not connected)</option>` : ''}<option value="" ${k.device ? '' : 'selected'}>Any that's plugged in</option>${list.map((d) => h`<option value="${d.id}" ${k.device && here && sameDevice(k, d) ? 'selected' : ''}>${d.name}</option>`)}</select></label>
        ${list.length ? '' : h`<p class="fix">Nothing is plugged in yet. Check that the kit is on and the cable carries data, not only power. It'll appear here by itself.</p>`}
        ${lampRow(log[0] ? kitMessage(log[0]) : undefined)}
        <div class="setting"><div><b>Pads</b><p>These are the notes an Alesis Nitro Max sends, so it should work as it is. If a pad lights the wrong name, press Teach beside the right one and hit the pad.</p></div></div>
        <ul class="pads">${Object.entries(PADS).map(([id, [name]]) => h`<li data-pad-id="${id}" class="${learn === id ? 'wait' : ''}"><i></i><b>${name}<small class="num" data-sent="${id}">${count(id)}</small></b><span class="num muted">${learn === id ? 'Hit it now' : notesOf(k, id).length ? `Note ${notesOf(k, id).slice(0, 3).join(', ')}` : 'None'}</span><button class="btn small" data-learn="${id}" aria-label="${learn === id ? 'Stop teaching' : 'Teach'} ${name}">${learn === id ? 'Cancel' : 'Teach'}</button></li>`)}</ul>
        <details><summary>Is a pad missing hits?</summary><p>Hit it ten times. The count beside its name should go up by ten. If it doesn't, the kit never sent the hit, and no app can see it.</p><p>On a Nitro Max, press Utility until you reach the pad settings. Raise SEN (sensitivity) or lower THR (threshold) if soft hits vanish. If hits vanish only when you play several pads at once, lower CRO (crosstalk), which quietens a pad when its neighbours are struck.</p></details>
        <p class="muted small">Toms count in the snare's lane, and the crash and ride in the cymbals' lane. Where an exercise marks an open hi-hat, open and closed are told apart. The pedal on its own is never a mistake.</p>
        <label class="row"><input type="checkbox" id="kitany" ${k.any ? 'checked' : ''}>Listen on every channel, not only 10</label>
        <label class="row"><input type="checkbox" id="kitecho" ${k.all ? '' : 'checked'}>Forgive second triggers</label><p class="muted small">One blow can set off a pad twice, or shake the pad beside it. With this on, a likely echo isn't marked as a mistake. It still counts wherever the music has a note.</p>
        ${delayRow(S)}
        <details><summary>Everything the kit has sent</summary><ol class="num kitlog" id="kitlog">${rows()}</ol></details>
        ${Object.keys(k.map).length ? h`<div><button class="btn small" data-k="reset">Forget what I've taught it</button></div>` : ''}`}`);
  };
  const rows = () => (log.length ? log.map((e) => h`<li>${kitMessage(e)} <span class="muted">velocity ${Math.round(e.level * 127)}</span></li>`) : h`<li class="muted">Nothing yet.</li>`);
  const count = (id) => (sent[id] ? `${sent[id]} ${sent[id] === 1 ? 'hit' : 'hits'}` : ''); let painting = false; const paintLog = () => { if (painting) return; painting = true; requestAnimationFrame(() => { painting = false; const el = $('#kitlog', sh.el); if (el) render(el, h`${rows()}`); }); };
  const heard = (m) => {
    if (!m.on) return; const e = ear(m); if (learn && (e.ok || e.why === 'unknown')) { const pad = learn; learn = null; set(teach(kit(), pad, m.midi)); log = [{ ...e, ok: true, pad }, ...log].slice(0, 20); draw(); lamp(log[0], sh.el); toast(`${PADS[pad][0]} is note ${m.midi}`, { timeout: 1600 }); $(`[data-learn=${pad}]`, sh.el)?.focus(); return; }
    log = [e, ...log].slice(0, 20); lamp(e, sh.el); paintLog(); if (e.ok) { sent[e.pad] = (sent[e.pad] || 0) + 1; const n = $(`[data-sent=${e.pad}]`, sh.el); if (n) n.textContent = count(e.pad); const p = $(`[data-pad-id=${e.pad}]`, sh.el); if (p) { p.classList.remove('on'); requestAnimationFrame(() => p.classList.add('on')); } }
  };
  const changed = () => { if (sh.el.isConnected) draw(); };
  async function connect() { try { await openMidi(changed); blocked = false; hearMidi(heard); store.update((s) => { s.ear.source = 'midi'; }); const d = kit().device ? null : likely(midiInputs()); if (d) set({ device: { id: d.id, name: d.name } }); } catch { blocked = true; } changed(); }
  sh.el.addEventListener('click', (e) => { if (delayClick(ctx, e.target.closest('[data-shift]'), () => { hearMidi(heard); changed(); })) return; const b = e.target.closest('button') || e.target.closest('[data-pad-id]')?.querySelector('button'); if (!b) return; const { k, learn: l } = b.dataset; if (k === 'connect') connect(); if (k === 'reset') { set(emptyKit().map ? { map: {} } : {}); draw(); } if (l) { learn = learn === l ? null : l; draw(); $(`[data-learn=${l}]`, sh.el)?.focus(); } });
  sh.el.addEventListener('change', (e) => { if (e.target.id === 'kitdev') { const d = midiInputs().find((x) => x.id === e.target.value); if (e.target.value !== 'gone') set({ device: d ? { id: d.id, name: d.name } : null }); draw(); } if (e.target.id === 'kitany') set({ any: e.target.checked }); if (e.target.id === 'kitecho') set({ all: !e.target.checked }); });
  draw(); if (midiOpen()) connect(); else if (midiCan()) midiAllowed().then((ok) => { if (ok && sh.el.isConnected) connect(); }); return sh;
}
/** Between goes the pads still light up, so you can see the kit is talking. `still` says whether that's wanted by the time MIDI is open. */
export function watchKit(S, fn, still = () => true) {
  if (S().ear.source !== 'midi' || !midiCan()) return; const ear = createKitEar(() => S().ear.kit); const on = () => { if (still()) hearMidi((m) => { if (!m.on) return; const e = ear(m); lamp(e); if (e.ok) fn(e); }); };
  if (midiOpen()) on(); else midiAllowed().then((ok) => (ok ? openMidi().then(on) : null)).catch(() => {});
}
/** The button on the drum pages. */
export const kitButton = (S) => h`<button class="btn small" data-ekit>${icon('drum')}${S().ear.source === 'midi' && S().ear.kit.device ? S().ear.kit.device.name : 'Connect e-kit'}</button>`;
