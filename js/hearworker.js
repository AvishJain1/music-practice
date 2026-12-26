// Does the slow listening away from the page, so nothing freezes while it works.
import { hearSong, findPulse, stretch } from './hearsong.js';
import { loadMaths, drumsOnly } from './drumsplit.js';
import { createEars, pairEars } from './listener.js';

const file = async (path) => { const r = await fetch(new URL(path, import.meta.url)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.arrayBuffer(); };
let ears = null;
self.onmessage = async ({ data: d }) => {
  try {
    if (d.do === 'hear') { if (d.shares) ears ||= Promise.all(['listen', 'listen2'].map(async (name) => { const [code, w] = await Promise.all([file('../models/conv.wasm'), file(`../models/${name}.bin`)]); return createEars(await loadMaths(code), w); })).then(([a, b]) => pairEars(a, b)); const read = d.shares && await ears; const s = hearSong(d.samples, d.rate, (p) => postMessage({ n: d.n, progress: p }), read && { shares: d.shares, read }); postMessage({ n: d.n, done: { ...s, ...findPulse(s) } }, [s.env.buffer]); }
    if (d.do === 'drums') { const out = drumsOnly(d.sides, d.shares, (p) => postMessage({ n: d.n, progress: p })); postMessage({ n: d.n, done: out }, out.map((c) => c.buffer)); }
    if (d.do === 'slow') { const out = stretch(d.channels, d.rate, d.speed, d.strikes).map((c) => c.slice()); postMessage({ n: d.n, done: out }, out.map((c) => c.buffer)); }
  } catch (e) { ears = null; postMessage({ n: d.n, failed: String(e?.message || e) }); }
};
