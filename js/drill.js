// Marks drumming against a pattern that goes round and round: timing, which hand, what was missed. Pure logic, no audio.
// Parts: R right hand, L left hand, K foot. A hit with no part (a pad through the microphone) can be any of them.
const mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const stats = (l) => { const m = mean(l); return { n: l.length, off: Math.round(m), spread: Math.round(Math.sqrt(mean(l.map((x) => (x - m) ** 2)))) }; };

export function createDrill({ hits, beats }, { bpm, start = 0, onTime = 35, rounds = Infinity, reach: given = 0 } = {}) {
  const spb = 60 / bpm; const gaps = () => hits.map((h, i) => (hits.slice(i + 1).find((x) => x.beat > h.beat + 1e-6)?.beat ?? beats + hits[0].beat) - h.beat).filter((g) => g > 1e-6);
  const reach = given || Math.min(0.15, Math.max(0.04, Math.min(...gaps()) * spb * 0.5)); let round = 0; let queue = []; const marks = []; const per = [];
  const fill = (t) => { while (round < rounds && start + round * beats * spb <= t + reach + 0.5) { hits.forEach((h, i) => queue.push({ ...h, i, round, t: start + (round * beats + h.beat) * spb })); round += 1; } };
  const settle = (q, m) => { queue = queue.filter((x) => x !== q); const mark = { i: q.i, round: q.round, part: q.part, ...m }; marks.push(mark); (per[q.round] ||= []).push(mark); return mark; };
  const fits = (q, part, drum) => (drum ? q.drum === drum : !part || (q.part === 'K') === (part === 'K'));
  let recent = null; let pedals = [];
  const wrongHat = (q, how) => q.how && how && (q.how === 'open') !== (how === 'open');
  return {
    reach, marks,
    /** `drum` narrows a hit to one drum when the kit says which was struck but not with what. */
    hit(part, t, drum = null, how = null) {
      fill(t);
      // The hi-hat pedal keeps time by itself. It's never a mistake, and it's kept in case nothing else plays the note.
      if (how === 'pedal') { pedals.push(t); return { state: 'bounce' }; }
      // The bounces after a buzz stroke, and the soft notes ahead of a flam or drag, aren't mistakes.
      if (recent?.buzz && t > recent.t && t - recent.t < recent.len * spb * 0.8 && (!part || part === recent.part)) return { state: 'bounce' };
      const near = queue.filter((q) => Math.abs(q.t - t) <= reach && fits(q, part, drum)).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t)); const right = part && near.find((q) => q.part === part); const q = right && Math.abs(right.t - t) < Math.abs(near[0].t - t) + 0.03 ? right : near[0];
      const ahead = queue.find((x) => x.graces && x.t - t > (part && x.graces.includes(part) ? 0.004 : 0.02) && x.t - t < 0.05 + 0.05 * x.graces.length && (!part || x.graces.includes(part)) && (x.soft || 0) < x.graces.length);
      if (ahead && (!q || q === ahead)) { ahead.soft = (ahead.soft || 0) + 1; return { state: 'grace' }; }
      if (!q) { marks.push({ state: 'extra', part }); (per[Math.max(0, Math.floor((t - start) / (beats * spb)))] ||= []).push({ state: 'extra' }); return { state: 'extra' }; }
      const off = Math.round((t - q.t) * 1000); recent = { ...q, t }; const hand = !part || part === q.part;
      return settle(q, { off, hand, soft: q.soft || 0, graces: q.graces?.length || 0, state: !hand ? 'hand' : wrongHat(q, how) ? 'pedal' : Math.abs(off) <= onTime ? 'right' : off < 0 ? 'early' : 'late' });
    },
    tick(t) { fill(t); return queue.filter((q) => q.t + reach < t).map((q) => { const p = q.drum === 'hat' && q.how !== 'open' ? pedals.find((x) => Math.abs(x - q.t) <= reach) : undefined; if (p === undefined) return settle(q, { state: 'missed' }); pedals = pedals.filter((x) => x !== p); const off = Math.round((p - q.t) * 1000); return settle(q, { off, hand: true, soft: 0, graces: 0, state: Math.abs(off) <= onTime ? 'right' : off < 0 ? 'early' : 'late' }); }); },
    /** Accuracy of one time round, 0 to 100, once it's over. */
    round(n) { const l = per[n]; if (!l) return null; const of = l.filter((m) => m.state !== 'extra').length; return of ? Math.round((l.filter((m) => m.state === 'right').length / (of + l.filter((m) => m.state === 'extra').length)) * 100) : null; },
    result() {
      const c = { right: 0, early: 0, late: 0, hand: 0, pedal: 0, missed: 0, extra: 0 }; marks.forEach((m) => { c[m.state] += 1; }); const total = marks.length - c.extra; const timed = marks.filter((m) => m.off !== undefined); const g = timed.filter((m) => m.graces);
      return { total, ...c, accuracy: total ? Math.round((c.right / (total + c.extra)) * 100) : 0, ...(({ off, spread }) => ({ off, spread }))(stats(timed.map((m) => m.off))), parts: Object.fromEntries(['R', 'L', 'K'].map((k) => [k, { ...stats(timed.filter((m) => m.part === k).map((m) => m.off)), of: marks.filter((m) => m.part === k && m.state !== 'extra').length }]).filter(([, v]) => v.of)), graces: g.length ? Math.round((g.filter((m) => m.soft >= m.graces).length / g.length) * 100) : null, offs: timed.map((m) => ({ off: m.off, part: m.part, state: m.state })) };
    },
  };
}
/** Adds a go at something to its history. `best` is the fastest tempo played at 90% or better. */
export function addGo(rec, r, { day, bpm, rounds = 0 }) { rec.goes.push({ day, bpm, acc: r.accuracy, off: r.off, spread: r.spread, n: r.total, rounds, R: r.parts.R ? [r.parts.R.off, r.parts.R.spread] : null, L: r.parts.L ? [r.parts.L.off, r.parts.L.spread] : null }); if (rec.goes.length > 200) rec.goes.shift(); if (r.accuracy >= 90 && r.total >= 16) rec.best = Math.max(rec.best, bpm); return rec; }
export const emptyGoes = () => ({ goes: [], best: 0 });
/** One sentence on what the hands did differently, or null. */
export function handsNote({ parts: { R, L } }) { if (!R?.n || !L?.n) return null; const d = L.off - R.off; const s = L.spread - R.spread; if (Math.abs(d) >= 10) return `Your ${d > 0 ? 'left' : 'right'} hand lands ${Math.abs(d)} ms after your ${d > 0 ? 'right' : 'left'}.`; if (Math.abs(s) >= 8) return `Your ${s > 0 ? 'left' : 'right'} hand is less steady, by about ${Math.abs(s)} ms.`; return 'Your hands match.'; }

/**
 * Was it you, or the equipment? Tries the same hits with a steady delay taken out, and returns the delay (ms) that explains them, or null.
 * list: [{ pat, bpm, start, onTime, rounds }], raw: [{ part, t, drum, how }].
 */
export function findShift(list, raw, { from = -120, to = 450, step = 10 } = {}) {
  if (raw.length < 6) return null; const score = (ms) => { let right = 0; let of = 0; let off = 0; let n = 0; for (const x of list) { const d = createDrill(x.pat, x); const end = x.start + (x.rounds * x.pat.beats * 60) / x.bpm; for (const e of raw) { const t = e.t - ms / 1000; if (t >= x.start - d.reach && t < end - d.reach) d.hit(e.part, t, e.drum, e.how); } const r = d.result(); right += r.right; of += Math.max(r.right, d.marks.length); const m = d.marks.filter((y) => y.state === 'right'); off += m.reduce((a, y) => a + y.off, 0); n += m.length; } return { ms, acc: of ? right / of : 0, off: n ? off / n : 0 }; };
  const now = score(0); let best = now; for (let ms = from; ms <= to; ms += step) { const s = score(ms); if (s.acc > best.acc + 0.02 || (s.acc > best.acc - 0.02 && Math.abs(s.off) < Math.abs(best.off) && Math.abs(s.ms - best.ms) <= 60)) best = s; }
  const ms = Math.round((best.ms + best.off) / 5) * 5; return Math.abs(ms) >= 25 && best.acc >= 0.5 && best.acc - now.acc >= 0.12 ? ms : null;
}
