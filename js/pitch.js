// Pitch detection (McLeod's method: normalised autocorrelation) and note names. Pure logic.
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

export const midiToFreq = (midi, a4 = 440) => a4 * 2 ** ((midi - 69) / 12);
export function noteOf(freq, a4 = 440) {
  const exact = 69 + 12 * Math.log2(freq / a4);
  const midi = Math.round(exact);
  return { midi, name: NAMES[((midi % 12) + 12) % 12], octave: Math.floor(midi / 12) - 1, cents: Math.round((exact - midi) * 100) };
}

/** Frequency in Hz, or null if the sound is too quiet or has no clear pitch. */
export function detectPitch(buf, rate, { min = 27, max = 2000, quiet = 0.008 } = {}) {
  let energy = 0;
  for (const v of buf) energy += v * v;
  if (Math.sqrt(energy / buf.length) < quiet) return null;
  const n = buf.length;
  const maxLag = Math.min(Math.floor(n / 2), Math.ceil(rate / min));
  const minLag = Math.max(2, Math.floor(rate / max));
  const nsdf = new Float32Array(maxLag + 1);
  let m = 2 * energy;
  for (let lag = 0; lag <= maxLag; lag++) {
    let ac = 0;
    for (let i = 0; i < n - lag; i++) ac += buf[i] * buf[i + lag];
    nsdf[lag] = m > 1e-9 ? (2 * ac) / m : 0;
    m -= buf[lag] ** 2 + buf[n - lag - 1] ** 2;
  }
  // One peak between each pair of upward and downward zero crossings.
  const peaks = [];
  let lag = 1;
  while (lag < maxLag && nsdf[lag] > 0) lag += 1;
  while (lag < maxLag) {
    while (lag < maxLag && nsdf[lag] <= 0) lag += 1;
    let best = lag;
    while (lag < maxLag && nsdf[lag] > 0) { if (nsdf[lag] > nsdf[best]) best = lag; lag += 1; }
    if (best >= minLag && best < maxLag) peaks.push(best);
  }
  if (!peaks.length) return null;
  const top = Math.max(...peaks.map((p) => nsdf[p]));
  if (top < 0.82) return null;
  // The first strong peak is the note itself; later ones are its octaves below.
  const p = peaks.find((x) => nsdf[x] >= top * 0.92);
  const [a, b, c] = [nsdf[p - 1], nsdf[p], nsdf[p + 1]];
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
  return rate / (p + shift);
}
