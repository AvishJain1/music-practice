// Connecting an electronic drum kit: the button, the device list, a light for every pad, and teaching it your notes.
import { $, $$, h, render, icon, sheet, toast } from './ui.js';
import { PADS, notesOf, teach, forget, emptyKit, likely, sameDevice, createKitEar } from './ekit.js';
import { midiCan, midiInputs, midiOpen, midiAllowed, openMidi, hearMidi } from './listen.js';
import { delayRow, delayClick } from './inputs.js';

const WHY = { device: 'from another device, so it isn\'t used', unknown: 'not a pad yet. Press Teach beside one, then hit it again', double: 'a second trigger from the same hit, ignored' };
export const kitMessage = (e) => { const what = `Note ${e.midi}`; return e.ok ? `${what}, ${PADS[e.pad][0].toLowerCase()}` : e.why === 'channel' ? `${what}, on channel ${e.channel + 1}. Drums should be on 10` : `${what}, ${WHY[e.why]}`; };
/** A line that lights up with the last thing the kit sent. Used on the drum pages too. */
export const lampRow = (text = 'Hit a pad to test it.') => h`<p class="lamp" id="lamp" aria-live="off"><i></i><span class="num">${text}</span></p>`;
export function lamp(e, root = document) { const el = $('#lamp', root); if (!el) return; el.lastElementChild.textContent = kitMessage(e); el.classList.toggle('odd', !e.ok); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }

export function kitSheet(ctx, onClose = () => {}) {
  const { S, store } = ctx; const kit = () => S().ear.kit; const set = (k) => store.update((s) => { s.ear.kit = { ...s.ear.kit, ...k }; }); let learn = null; let blocked = false; let log = []; const ear = createKitEar(kit);
  const sh = sheet({ title: 'Electronic drum kit', className: 'wide', body: h`<div id="kit" class="inputs"></div>`, foot: h`<button class="btn primary" data-close>Done</button>`, onClose: () => { hearMidi(null); onClose(); } });
  const draw = () => {
    const list = midiInputs(); const open = midiOpen(); const k = kit(); const here = k.device && list.some((d) => sameDevice(k, d));
    render($('#kit', sh.el), h`${!midiCan() ? h`<p><b>This browser can't use MIDI.</b> Open Ostinato in Chrome, Edge or Firefox on a computer or Android. Safari, and every browser on iPhone and iPad, can't.</p>` : !open ? h`<p>Plug the kit into this device with its USB cable and switch it on. Then press the button, and say yes when the browser asks about MIDI.</p><div><button class="btn primary" data-k="connect">${icon('link')}Connect e-kit</button></div>${blocked ? h`<p class="fix">MIDI is blocked for this site. Allow it in the browser's site settings, beside the address, then press Connect again.</p>` : ''}`
      : h`<label class="setting"><b>Device</b><select id="kitdev">${k.device && !here ? h`<option value="gone" selected>${k.device.name} (not connected)</option>` : ''}<option value="" ${k.device ? '' : 'selected'}>Any that's plugged in</option>${list.map((d) => h`<option value="${d.id}" ${k.device && here && sameDevice(k, d) ? 'selected' : ''}>${d.name}</option>`)}</select></label>
        ${list.length ? '' : h`<p class="fix">Nothing is plugged in yet. Check that the kit is on and the cable carries data, not only power. It'll appear here by itself.</p>`}
        ${lampRow(log[0] ? kitMessage(log[0]) : undefined)}
        <div class="setting"><div><b>Pads</b><p>These are the notes an Alesis Nitro Max sends, so it should work as it is. If a pad lights the wrong name, press Teach beside the right one and hit the pad.</p></div></div>
        <ul class="pads">${Object.entries(PADS).map(([id, [name]]) => h`<li data-pad-id="${id}" class="${learn === id ? 'wait' : ''}"><i></i><b>${name}</b><span class="num muted">${learn === id ? 'Hit it now' : notesOf(k, id).length ? `Note ${notesOf(k, id).slice(0, 3).join(', ')}` : 'None'}</span><button class="btn small" data-learn="${id}" aria-label="${learn === id ? 'Stop teaching' : 'Teach'} ${name}">${learn === id ? 'Cancel' : 'Teach'}</button></li>`)}</ul>
        <p class="muted small">Toms count in the snare's lane, and the crash and ride in the cymbals' lane. Where an exercise marks an open hi-hat, open and closed are told apart. The pedal on its own is never a mistake.</p>
        <label class="row"><input type="checkbox" id="kitany" ${k.any ? 'checked' : ''}>Listen on every channel, not only 10</label>
        ${delayRow(S)}
        <details><summary>Everything the kit has sent</summary><ol class="num kitlog" id="kitlog">${rows()}</ol></details>
        ${Object.keys(k.map).length ? h`<div><button class="btn small" data-k="reset">Forget what I've taught it</button></div>` : ''}`}`);
  };
  const rows = () => (log.length ? log.map((e) => h`<li>${kitMessage(e)} <span class="muted">velocity ${Math.round(e.level * 127)}</span></li>`) : h`<li class="muted">Nothing yet.</li>`);
  const heard = (m) => {
    if (!m.on) return; const e = ear(m); if (learn && (e.ok || e.why === 'unknown')) { const pad = learn; learn = null; set(teach(kit(), pad, m.midi)); log = [{ ...e, ok: true, pad }, ...log].slice(0, 20); draw(); lamp(log[0], sh.el); toast(`${PADS[pad][0]} is note ${m.midi}`, { timeout: 1600 }); $(`[data-learn=${pad}]`, sh.el)?.focus(); return; }
    log = [e, ...log].slice(0, 20); lamp(e, sh.el); const el = $('#kitlog', sh.el); if (el) render(el, h`${rows()}`); if (e.ok) { const p = $(`[data-pad-id=${e.pad}]`, sh.el); if (p) { p.classList.remove('on'); void p.offsetWidth; p.classList.add('on'); } }
  };
  const changed = () => { if (sh.el.isConnected) draw(); };
  async function connect() { try { await openMidi(changed); blocked = false; hearMidi(heard); store.update((s) => { s.ear.source = 'midi'; }); const d = kit().device ? null : likely(midiInputs()); if (d) set({ device: { id: d.id, name: d.name } }); } catch { blocked = true; } changed(); }
  sh.el.addEventListener('click', (e) => { if (delayClick(ctx, e.target.closest('[data-shift]'), () => { hearMidi(heard); changed(); })) return; const b = e.target.closest('button') || e.target.closest('[data-pad-id]')?.querySelector('button'); if (!b) return; const { k, learn: l } = b.dataset; if (k === 'connect') connect(); if (k === 'reset') { set(emptyKit().map ? { map: {} } : {}); draw(); } if (l) { learn = learn === l ? null : l; draw(); $(`[data-learn=${l}]`, sh.el)?.focus(); } });
  sh.el.addEventListener('change', (e) => { if (e.target.id === 'kitdev') { const d = midiInputs().find((x) => x.id === e.target.value); if (e.target.value !== 'gone') set({ device: d ? { id: d.id, name: d.name } : null }); draw(); } if (e.target.id === 'kitany') { set({ any: e.target.checked }); } });
  draw(); if (midiOpen()) connect(); else if (midiCan()) midiAllowed().then((ok) => { if (ok && sh.el.isConnected) connect(); }); return sh;
}
/** Between goes the pads still light up, so you can see the kit is talking. `still` says whether that's wanted by the time MIDI is open. */
export function watchKit(S, fn, still = () => true) {
  if (S().ear.source !== 'midi' || !midiCan()) return; const ear = createKitEar(() => S().ear.kit); const on = () => { if (still()) hearMidi((m) => { if (!m.on) return; const e = ear(m); lamp(e); if (e.ok) fn(e); }); };
  if (midiOpen()) on(); else midiAllowed().then((ok) => (ok ? openMidi().then(on) : null)).catch(() => {});
}
/** The button on the drum pages. */
export const kitButton = (S) => h`<button class="btn small" data-ekit>${icon('drum')}${S().ear.source === 'midi' && S().ear.kit.device ? S().ear.kit.device.name : 'Connect e-kit'}</button>`;
