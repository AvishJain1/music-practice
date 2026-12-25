// The metronome engine, tuner microphone and reference tones, on Web Audio.
import { createClock } from './clock.js';
import { click } from './rhythm.js';
import { step } from './grooves.js';
import { detectPitch, midiToFreq } from './pitch.js';

let ctx;
export function audio() {
  if (!ctx) { ctx = new AudioContext({ latencyHint: 'interactive' }); navigator.audioSession && (navigator.audioSession.type = 'play-and-record'); }
  if (ctx.state !== 'running') ctx.resume();
  return ctx;
}

const SOUNDS = {
  wood: { type: 'triangle', f: [1900, 1300, 900], len: 0.045 },
  beep: { type: 'sine', f: [1760, 880, 660], len: 0.07 },
  click: { type: 'square', f: [2600, 1900, 1500], len: 0.012 },
  low: { type: 'sine', f: [330, 220, 180], len: 0.09 },
};
function sound(m, level, time) {
  const s = SOUNDS[m.sound] || SOUNDS.wood;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const f = s.f[level === 2 ? 0 : level === 1 ? 1 : 2];
  osc.type = s.type;
  osc.frequency.setValueAtTime(f, time);
  osc.frequency.exponentialRampToValueAtTime(f * 0.7, time + s.len);
  gain.gain.setValueAtTime(m.volume * (level === 2 ? 1 : level === 1 ? 0.65 : 0.3) * (s.type === 'square' ? 0.5 : 1), time);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + s.len);
  osc.connect(gain).connect(ctx.destination);
  osc.start(time);
  osc.stop(time + s.len + 0.01);
}

let noise;
/** One drum, made from tones and noise. */
const TOMS = { high: 175, mid: 135, low: 92 };
export function drum(name, level, time = 0) {
  const ac = audio(); const t = Math.max(time, ac.currentTime);
  if (!noise) { noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const env = (v, len) => { const g = ac.createGain(); g.gain.setValueAtTime(v * level, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); g.connect(ac.destination); return g; };
  const tone = (from, to, v, len, type = 'sine') => { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len * 0.5); o.connect(env(v, len)); o.start(t); o.stop(t + len); };
  const hiss = (type, f, v, len) => { const n = ac.createBufferSource(); n.buffer = noise; const q = ac.createBiquadFilter(); q.type = type; q.frequency.value = f; n.connect(q).connect(env(v, len)); n.start(t, Math.random() * 0.5, len); };
  if (name === 'kick') { tone(150, 46, 0.95, 0.26); tone(900, 200, 0.12, 0.02, 'triangle'); } else if (name === 'snare') { tone(230, 160, 0.35, 0.12, 'triangle'); hiss('highpass', 1600, 0.45, 0.16); } else if (name === 'hat') hiss('highpass', 7500, 0.28, 0.05); else if (name === 'closed') hiss('highpass', 7500, 0.28, 0.05); else if (name === 'open') hiss('highpass', 7000, 0.24, 0.28); else if (TOMS[name]) { const f = TOMS[name]; tone(f * 1.5, f, 0.75, 0.3); tone(f * 4, f * 2, 0.1, 0.03, 'triangle'); } else if (name === 'crash') { hiss('highpass', 4500, 0.3, 0.9); hiss('bandpass', 7800, 0.2, 0.5); } else if (name === 'ride') { hiss('highpass', 8000, 0.1, 0.3); tone(3950, 3920, 0.05, 0.32, 'square'); tone(5350, 5330, 0.04, 0.24, 'square'); } else { hiss('highpass', 6000, 0.14, 0.4); tone(5200, 5100, 0.05, 0.3, 'square'); }
}

/** Sounds are queued a fraction ahead on the audio clock, so a busy page can't make them late. */
function createEngine(first, step, play) {
  const worker = new Worker(new URL('./ticker.js', import.meta.url));
  const queue = [];
  let pos = null;
  worker.onmessage = () => {
    while (pos && pos.time < ctx.currentTime + 0.15) {
      // After a long stall, skip ahead rather than fire a burst of late clicks.
      if (pos.time < ctx.currentTime - 0.2) pos.time = ctx.currentTime + 0.05;
      const c = step(pos);
      play(c.now);
      queue.push(c.now);
      pos = c.next;
    }
  };
  return {
    get playing() { return !!pos; },
    start() { audio(); queue.length = 0; pos = { ...first(), time: ctx.currentTime + 0.1 }; worker.postMessage(1); },
    stop() { pos = null; queue.length = 0; worker.postMessage(0); },
    /** The click being heard now, for drawing. */
    current() {
      const t = heardAt();
      while (queue.length > 1 && queue[1].time <= t) queue.shift();
      return queue[0] && queue[0].time <= t ? { ...queue[0], since: t - queue[0].time } : null;
    },
  };
}
/** The point on the audio clock that is coming out of the speakers now. */
export const heardAt = () => { if (!ctx) return 0; const t = ctx.currentTime - (ctx.outputLatency || 0); if (ctx.state !== 'running') { steady.reset(); return t; } return steady.read(t, performance.now() / 1000); };
const steady = createClock();
export const createMetronome = (get) => createEngine(() => ({ bar: 0, beat: 0, sub: 0 }), (pos) => click(get(), pos), (c) => { if (c.level) sound(get(), c.level, c.time); });
/** get() -> { groove, bpm, muted, volume, sound, countIn }. expect(lane, time) is told about each muted note. */
export const createGroove = (get, expect) => createEngine(() => ({ bar: get().countIn ? -1 : 0, i: 0 }), (pos) => step(get().groove, get().bpm, pos), (c) => { const g = get(); if (c.count) sound(g, c.count, c.time); for (const [k, v] of Object.entries(c.hits)) if (g.muted.includes(k)) expect(k, c.time); else drum(k, v * g.volume, c.time); });

/** One metronome click by hand: level 2 accent, 1 normal, 0.5 soft. */
export const clickAt = (m, level, time) => { audio(); sound(m, level, Math.max(time, ctx.currentTime)); };
/** Plays a list of [{ t, play(time) }] once, t in seconds from the start, queued just ahead like the metronome. */
export function createTrack() {
  const worker = new Worker(new URL('./ticker.js', import.meta.url)); let list = []; let i = 0; let zero = 0; let on = false;
  worker.onmessage = () => { while (on && i < list.length && zero + list[i].t < ctx.currentTime + 0.15) { const e = list[i]; i += 1; e.play(zero + e.t); } };
  return { get playing() { return on; }, get zero() { return zero; }, add(events, base) { list.push(...events.map((e) => ({ ...e, t: base - zero + e.t })).sort((a, b) => a.t - b.t)); }, start(events, lead = 0.12) { audio(); list = [...events].sort((a, b) => a.t - b.t); i = 0; zero = ctx.currentTime + lead; on = true; worker.postMessage(1); return zero; }, stop() { on = false; list = []; worker.postMessage(0); hush(); } };
}
let ringing = [];
const hush = () => { ringing.forEach((g) => { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, 0.02); }); ringing = []; };
/** A plain struck-string sound, for hearing how the music goes. */
export function playNote(midi, time, len, level = 0.5, a4 = 440) {
  const ac = audio(); const t = Math.max(time, ac.currentTime); const f = midiToFreq(midi, a4); const g = ac.createGain(); const end = t + Math.max(0.12, len); const v = level * 0.32;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(v * 0.25, t + 0.6); g.gain.setTargetAtTime(0, end, 0.06); g.connect(ac.destination); ringing.push(g); if (ringing.length > 60) ringing.splice(0, 20);
  for (const [k, w] of [[1, 1], [2, 0.45], [3, 0.18], [4, 0.08]]) { if (f * k > 9000) continue; const o = ac.createOscillator(); const q = ac.createGain(); o.type = k === 1 ? 'triangle' : 'sine'; o.frequency.value = f * k; q.gain.value = w; o.connect(q).connect(g); o.start(t); o.stop(end + 0.4); }
}

export const MIC = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } };
let mic = null;
export async function startMic(onPitch) {
  const ac = audio();
  const stream = await navigator.mediaDevices.getUserMedia(MIC);
  const an = ac.createAnalyser();
  an.fftSize = 4096;
  const src = ac.createMediaStreamSource(stream);
  src.connect(an);
  const buf = new Float32Array(an.fftSize);
  const id = setInterval(() => { an.getFloatTimeDomainData(buf); onPitch(detectPitch(buf, ac.sampleRate)); }, 70);
  mic = { stop() { clearInterval(id); src.disconnect(); stream.getTracks().forEach((t) => t.stop()); mic = null; } };
}
export const stopMic = () => mic?.stop();

let tone = null;
export function playTone(freq) {
  stopTone();
  const ac = audio();
  const out = ac.createGain();
  out.gain.setValueAtTime(0, ac.currentTime);
  out.gain.linearRampToValueAtTime(0.22, ac.currentTime + 0.08);
  out.connect(ac.destination);
  const oscs = [1, 2, 3].map((k) => { const o = ac.createOscillator(); const g = ac.createGain(); o.frequency.value = freq * k; g.gain.value = [1, 0.35, 0.14][k - 1]; o.connect(g).connect(out); o.start(); return o; });
  tone = { out, oscs };
}
export function stopTone() {
  if (!tone) return;
  const { out, oscs } = tone;
  out.gain.cancelScheduledValues(ctx.currentTime);
  out.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
  oscs.forEach((o) => o.stop(ctx.currentTime + 0.3));
  tone = null;
}
