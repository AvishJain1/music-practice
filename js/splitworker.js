// Splits the drums out of a song, a piece at a time. A few of these run side by side. The first message brings the splitter itself.
import { loadMaths, createSplitter, splitPiece } from './drumsplit.js';

let split = null;
self.onmessage = async ({ data: d }) => { try { if (d.weights) { split = loadMaths(d.code).then((x) => createSplitter(x, d.weights)); await split; return; } const out = splitPiece(await split, ...d.cuts); postMessage({ piece: d.piece, out }, [out.buffer]); } catch (e) { postMessage({ failed: String(e?.message || e) }); } };
