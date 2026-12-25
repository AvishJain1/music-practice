// Does the slow listening away from the page, so nothing freezes while it works.
import { hearSong, findPulse, stretch } from './hearsong.js';

self.onmessage = ({ data: d }) => {
  try {
    if (d.do === 'hear') { const s = hearSong(d.samples, d.rate, (p) => postMessage({ n: d.n, progress: p })); postMessage({ n: d.n, done: { ...s, ...findPulse(s) } }, [s.env.buffer]); }
    if (d.do === 'slow') { const out = stretch(d.channels, d.rate, d.speed, d.strikes).map((c) => c.slice()); postMessage({ n: d.n, done: out }, out.map((c) => c.buffer)); }
  } catch (e) { postMessage({ n: d.n, failed: String(e?.message || e) }); }
};
