// Everything that can tell Ostinato what you played: the microphone, a MIDI instrument, or the computer's keys.
// Every event is { midi?, part?, time, level }, with `time` on the audio clock and already corrected for delay,
// so it can be set straight against the time a click was sent.
import { audio, heardAt, clickAt, MIC } from './audio.js';
import { createNotes, createOnsets, readMidi, padOf, rms, floorFrom, delayFrom } from './ear.js';

let mic = null; let ready = null;
async function openMic(onBlock) {
  const ac = audio(); const stream = await navigator.mediaDevices.getUserMedia(MIC); await (ready ||= ac.audioWorklet.addModule(new URL('./ear-worklet.js', import.meta.url)));
  const src = ac.createMediaStreamSource(stream); const node = new AudioWorkletNode(ac, 'ear', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' }); src.connect(node);
  node.port.onmessage = ({ data }) => onBlock(data.b, data.t); return { stop() { node.port.onmessage = null; src.disconnect(); stream.getTracks().forEach((t) => t.stop()); } };
}
const guess = () => { const ac = audio(); return (ac.outputLatency || 0.02) + (ac.baseLatency || 0.01) + 0.02; };
/** What went wrong, in words the person can act on. */
export const micError = (e) => (!navigator.mediaDevices ? 'The microphone only works on a secure page (https).' : e?.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it in the browser\'s site settings and try again.' : e?.name === 'NotFoundError' ? 'No microphone was found. Plug one in, or use a MIDI instrument or the keyboard.' : 'The microphone couldn\'t start.');

/** want: 'notes' for tunes, 'hits' for drums. set: { delay, floor } from calibration, or nothing. */
export async function hearMic({ want, set, a4 = 440, range = [36, 96] }, onEvent, onLevel = () => {}) {
  stopHearing(); const rate = audio().sampleRate; const floor = set?.floor || 0.008; const delay = set?.delay ?? guess();
  const ear = want === 'hits' ? createOnsets({ rate, floor }) : createNotes({ rate, a4, floor, low: range[0], high: range[1] });
  mic = await openMic((b, t) => { onLevel(rms(b), floor); for (const e of ear.push(b, t)) onEvent({ ...e, time: e.time - delay, from: 'mic' }); });
}
export const stopHearing = () => { mic?.stop(); mic = null; };
export const hearing = () => !!mic;

// ---- MIDI: every instrument plugged in is listened to at once
let access = null; let onMidi = null; const names = () => (access ? [...access.inputs.values()].filter((i) => i.state === 'connected').map((i) => i.name) : []);
export const midiCan = () => 'requestMIDIAccess' in navigator;
export const midiNames = names;
export const midiOpen = () => !!access;
/** The instruments plugged in now, as [{ id, name, maker }]. */
export const midiInputs = () => (access ? [...access.inputs.values()].filter((i) => i.state === 'connected').map((i) => ({ id: i.id, name: i.name || 'MIDI instrument', maker: i.manufacturer || '' })) : []);
/** True if the browser already lets this site use MIDI, so asking again won't show a question. */
export const midiAllowed = async () => { try { return (await navigator.permissions.query({ name: 'midi' })).state === 'granted'; } catch { return false; } };
export async function openMidi(changed = () => {}) {
  if (!midiCan()) return []; access ||= await navigator.requestMIDIAccess(); const wire = () => { for (const i of access.inputs.values()) i.onmidimessage = (e) => { const m = readMidi(e.data); if (m && onMidi) { const now = performance.now(); const age = now - e.timeStamp; const ago = age > 0 && age < 2000 ? age : 0; onMidi({ ...m, part: padOf(m.midi), input: i.id, inputName: i.name, time: heardAt() - ago / 1000, stamp: (now - ago) / 1000, from: 'midi' }); } }; }; wire(); access.onstatechange = () => { wire(); changed(names()); }; return names();
}
export const hearMidi = (fn) => { onMidi = fn; };
/** The time of a key press, on the same clock as everything else. */
export const keyTime = (e) => heardAt() - Math.max(0, Math.min(0.2, (performance.now() - (e?.timeStamp || performance.now())) / 1000));

// ---- calibration
const wait = (s) => new Promise((r) => { setTimeout(r, s * 1000); });
/** Listens to the room, then to its own clicks. Returns { floor, delay }, with delay null if the clicks weren't heard. */
export async function calibrate(metro, step = () => {}) {
  stopHearing(); const levels = []; let on = null; const heard = []; const rate = audio().sampleRate; let floor = 0.008;
  const m = await openMic((b, t) => { if (on) heard.push(...on.push(b, t).map((x) => x.time)); else levels.push(rms(b)); });
  try {
    step('room'); await wait(1.8); floor = floorFrom(levels.slice(20)); step('clicks'); on = createOnsets({ rate, floor: Math.max(0.003, floor * 0.7), gap: 0.12 }); const at = audio().currentTime + 0.4; const sent = Array.from({ length: 8 }, (_, i) => at + i * 0.45);
    sent.forEach((t) => clickAt({ sound: 'click', volume: 1 }, 2, t)); await wait(0.4 + 8 * 0.45 + 0.3); return { floor, delay: delayFrom(sent, heard) };
  } finally { m.stop(); }
}
/** For headphones: you play along with eight clicks, and the middle of your timing is taken as the delay. */
export async function calibrateByPlaying(metro, floor = 0.008) {
  stopHearing(); const heard = []; const on = createOnsets({ rate: audio().sampleRate, floor }); const m = await openMic((b, t) => heard.push(...on.push(b, t).map((x) => x.time)));
  try { const at = audio().currentTime + 0.6; const sent = Array.from({ length: 12 }, (_, i) => at + i * 0.6); sent.forEach((t, i) => clickAt({ ...metro, volume: 1 }, i % 4 ? 1 : 2, t)); await wait(0.6 + 12 * 0.6 + 0.3); return delayFrom(sent.slice(4), heard); } finally { m.stop(); }
}
