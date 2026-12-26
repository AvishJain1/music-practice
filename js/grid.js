// From when each hit was heard to where it's written. The beat is moved to where the drummer really plays, and then each beat is written in whatever
// it was played in: sixteenths, triplets, or six or eight to a beat in a fast fill. Two hits that were heard apart are never written as one.

/** Ticks to a beat. Quarters, thirds, sixths and eighths of a beat are all whole numbers of them. */
export const TICKS = 24;
/** groups: moments something is struck, as [beat, how sure (0 to 1)]. Moves the beats, a few at a time, onto the sixteenths or triplets that are played around them. */
export function settleBeats(beats, groups, bpm, snap = 4, { wide = 6, most = 0.045 } = {}) {
  const sec = 60 / bpm; const n = beats.length; const sum = new Float64Array(n + 1); const all = new Float64Array(n + 1);
  for (const [x, p] of groups) { const q = x * snap; const off = ((q - Math.round(q)) / snap) * sec; if (Math.abs(off) > 0.05) continue; const i = Math.max(0, Math.min(n - 1, Math.round(x))); const w = p * (Math.abs(x - Math.round(x)) < 0.12 ? 2 : 1); sum[i] += w * off; all[i] += w; }
  return beats.map((t, i) => { let s = 0; let w = 3; for (let k = Math.max(0, i - wide * 2); k <= Math.min(n - 1, i + wide * 2); k++) { const g = Math.exp(-0.5 * ((k - i) / wide) ** 2); s += g * sum[k]; w += g * all[k]; } return t + Math.max(-most, Math.min(most, s / w)); });
}
/** What it costs to write a beat in something unusual, against how far (in seconds) its hits would otherwise be moved. */
export const WRITE = { slack: 0.022, odd: 6, fast: 6, faster: 9, crowd: 12 };
/**
 * How each beat is best written. groups: [beat, how sure] of every moment something is struck, in order. usual: 4, or 3 for a shuffle.
 * Returns { divs, ticks }: how many parts beat number i (from `from`) is in, and the tick each group is written on.
 */
export function divide(groups, bpm, usual = 4, { slack, odd, fast, faster, crowd } = WRITE) {
  const sec = 60 / bpm; const divs = new Map(); const ticks = Array(groups.length); const by = new Map(); groups.forEach(([x], i) => { const b = Math.floor(x + 0.07); if (!by.has(b)) by.set(b, []); by.get(b).push(i); });
  const price = { [usual]: 0, [usual === 4 ? 3 : 4]: odd, 6: usual === 3 ? fast : odd + fast, 8: usual === 4 ? faster : odd + faster }; let last = usual;
  for (const [b, list] of [...by].sort((p, q) => p[0] - q[0])) {
    let best = null; for (const d of usual === 4 ? [4, 3, 6, 8] : [3, 4, 6, 8]) {
      if (d > 4 && (sec / d < 0.045 || !list.some((i, k) => k && groups[i][0] - groups[list[k - 1]][0] < 1.3 / d))) continue; let cost = price[d] * (d === last ? 0.6 : 1); let was = -1; let lastX = 0; const at = []; let odds = 0;
      for (const i of list) { const [x, p] = groups[i]; const q = Math.max(0, Math.round((x - b) * d)); const off = ((x - b) * d - q) * (sec / d); cost += Math.min(9, (off / slack) ** 2) * (0.3 + 0.7 * p); if (q === was) cost += crowd * p * Math.min(1, Math.max(0, (x - lastX) * sec - 0.03) / 0.04); was = q; lastX = x; at.push(q); if (d > 4 && q % (d / (d === 6 ? 3 : 4)) || (d === 3 && q) || (d === 4 && usual === 3 && q % 4 && q % 4 !== 2)) odds += p; }
      if (d !== usual && odds < 1.2) cost += 6; if (!best || cost < best.cost) best = { cost, d, at };
    }
    divs.set(b, best.d); last = best.d; list.forEach((i, k) => { ticks[i] = b * TICKS + (best.at[k] * TICKS) / best.d; });
  }
  return { divs, ticks };
}
