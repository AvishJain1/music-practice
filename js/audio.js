// The metronome engine, tuner microphone and reference tones, on Web Audio.
import { click } from './rhythm.js';
import { detectPitch } from './pitch.js';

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

/** Clicks are queued a fraction ahead on the audio clock, so a busy page can't make them late. */
export function createMetronome(getSettings) {
  const worker = new Worker(new URL('./ticker.js', import.meta.url));
  const queue = [];
  let pos = null;
  worker.onmessage = () => {
    while (pos && pos.time < ctx.currentTime + 0.15) {
      // After a long stall, skip ahead rather than fire a burst of late clicks.
      if (pos.time < ctx.currentTime - 0.2) pos.time = ctx.currentTime + 0.05;
      const m = getSettings();
      const c = click(m, pos);
      if (c.now.level) sound(m, c.now.level, c.now.time);
      queue.push(c.now);
      pos = c.next;
    }
  };
  return {
    get playing() { return !!pos; },
    start() { audio(); queue.length = 0; pos = { bar: 0, beat: 0, sub: 0, time: ctx.currentTime + 0.1 }; worker.postMessage(1); },
    stop() { pos = null; queue.length = 0; worker.postMessage(0); },
    /** The click being heard now, for drawing. */
    current() {
      const t = ctx ? ctx.currentTime - (ctx.outputLatency || 0) : 0;
      while (queue.length > 1 && queue[1].time <= t) queue.shift();
      return queue[0] && queue[0].time <= t ? { ...queue[0], since: t - queue[0].time } : null;
    },
  };
}

let mic = null;
export async function startMic(onPitch) {
  const ac = audio();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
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
