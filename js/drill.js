// Marks drumming against a pattern that goes round and round: timing, which hand, what was missed. Pure logic, no audio.
// Parts: R right hand, L left hand, K foot. A hit with no part (a pad through the microphone) can be any of them.
const mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const stats = (l) => { const m = mean(l); return { n: l.length, off: Math.round(m), spread: Math.round(Math.sqrt(mean(l.map((x) => (x - m) ** 2)))) }; };

export function createDrill({ hits, beats }, { bpm, start = 0, onTime = 35, rounds = Infinity, reach: given = 0, loose = false } = {}) {
  const spb = 60 / bpm; const gaps = () => hits.map((h, i) => (hits.slice(i + 1).find((x) => x.beat > h.beat + 1e-6)?.beat ?? beats + hits[0].beat) - h.beat).filter((g) => g > 1e-6);
  const base = given || Math.min(0.15, Math.max(0.04, Math.min(...gaps()) * spb * 0.5));
  // Each drum has its own room: a late kick is still that kick, however busy the hi-hat is. Without a drum's name, only the gap between any two hits is safe.
  const own = {}; for (const k of new Set(hits.map((h) => h.drum).filter(Boolean))) { const b = hits.filter((h) => h.drum === k).map((h) => h.beat); const g = b.map((x, i) => (b[i + 1] ?? beats + b[0]) - x).filter((x) => x > 1e-6); own[k] = given || Math.max(base, Math.min(0.13, Math.max(0.05, Math.min(...g) * spb * 0.5))); }
  const room = (q, sure = true) => (sure && own[q.drum]) || base; const reach = Math.max(base, ...Object.values(own)); let lost = []; let round = 0; let queue = []; const marks = []; const per = [];
  const fill = (t) => { while (round < rounds && start + round * beats * spb <= t + reach + 0.5) { hits.forEach((h, i) => queue.push({ ...h, i, round, t: start + (round * beats + h.beat) * spb })); round += 1; } };
  const settle = (q, m) => { queue = queue.filter((x) => x !== q); const old = lost.find((x) => x.q === q); if (old) { lost = lost.filter((x) => x !== old); delete old.mark.state; return Object.assign(old.mark, m); } const mark = { i: q.i, round: q.round, part: q.part, ...m }; marks.push(mark); (per[q.round] ||= []).push(mark); if (m.state === 'missed') { lost.push({ q, mark }); if (lost.length > 40) lost.shift(); } return mark; };
  /** Notes this could be, nearest first. A note already called missed is still open: when the page is busy, a hit can be told to us late though it was played on time. */
  const close = (part, t, drum, voice) => [...queue, ...lost.map((x) => x.q)].filter((q) => Math.abs(q.t - t) <= room(q, drum || part === 'K') && fits(q, part, drum)).sort((a, b) => Math.abs(a.t - t) + (other(a, voice) ? 0.04 : 0) - Math.abs(b.t - t) - (other(b, voice) ? 0.04 : 0));
  const fits = (q, part, drum) => (drum ? q.drum === drum : !part || (q.part === 'K') === (part === 'K'));
  /** True when a pad was struck that isn't the one written: another tom, or another cymbal. Open and closed hi-hats are one pad here. */
  const pad = (v) => (['closed', 'open', 'pedal'].includes(v) ? 'hat' : v); const other = (q, voice) => !!voice && !!q.voice && pad(voice) !== pad(q.voice);
  let recent = null; let pedals = []; let slip = null;
  const wrongHat = (q, how) => q.how && how && (q.how === 'open') !== (how === 'open');
  return {
    reach, marks,
    /** How far a hit is from the nearest note it could be, in seconds. */
    far(part, t, drum = null, voice = null) { fill(t); const q = close(part, t, drum, voice)[0]; return q ? Math.abs(q.t - t) : Infinity; },
    /** `drum` narrows a hit to one drum when the kit says which was struck but not with what. `maybe` marks a likely echo, which only counts where a note is due. */
    hit(part, t, drum = null, how = null, maybe = false, voice = null) {
      fill(t);
      // The hi-hat pedal keeps time by itself. It's never a mistake, and it's kept in case nothing else plays the note.
      if (how === 'pedal') { pedals.push(t); return { state: 'bounce' }; }
      // The bounces after a buzz stroke, and the soft notes ahead of a flam or drag, aren't mistakes.
      if (recent?.buzz && t > recent.t && t - recent.t < recent.len * spb * 0.8 && (!part || part === recent.part)) return { state: 'bounce' };
      // A neighbouring pad can be shaken into sounding just before the one that was struck. The real one puts that note right.
      if (slip && voice && t - slip.t < 0.035 && !other(slip.q, voice)) { const { m, q: was } = slip; slip = null; m.off = Math.round((t - was.t) * 1000); m.state = Math.abs(m.off) <= onTime ? 'right' : m.off < 0 ? 'early' : 'late'; return m; }
      const near = close(part, t, drum, voice); const right = part && near.find((q) => q.part === part); const q = right && Math.abs(right.t - t) < Math.abs(near[0].t - t) + 0.03 ? right : near[0];
      const ahead = queue.find((x) => x.graces && x.t - t > (part && x.graces.includes(part) ? 0.004 : 0.02) && x.t - t < 0.05 + 0.05 * x.graces.length && (!part || x.graces.includes(part)) && (x.soft || 0) < x.graces.length);
      if (ahead && (!q || q === ahead)) { ahead.soft = (ahead.soft || 0) + 1; return { state: 'grace' }; }
      if (maybe && (!q || other(q, voice) || Math.abs(q.t - t) > 0.02)) return { state: 'bounce' };
      if (!q) { marks.push({ state: 'extra', part }); (per[Math.max(0, Math.floor((t - start) / (beats * spb)))] ||= []).push({ state: 'extra' }); return { state: 'extra' }; }
      const off = Math.round((t - q.t) * 1000); recent = { ...q, t }; const hand = !part || part === q.part;
      const m = settle(q, { off, hand, soft: q.soft || 0, graces: q.graces?.length || 0, state: !hand ? 'hand' : !loose && other(q, voice) ? 'pad' : wrongHat(q, how) ? 'pedal' : Math.abs(off) <= onTime ? 'right' : off < 0 ? 'early' : 'late' }); slip = m.state === 'pad' ? { m, q, t } : null; return m;
    },
    tick(t) { fill(t); return queue.filter((q) => q.t + room(q) < t).map((q) => { const p = q.drum === 'hat' && q.how !== 'open' ? pedals.find((x) => Math.abs(x - q.t) <= room(q)) : undefined; if (p === undefined) return settle(q, { state: 'missed' }); pedals = pedals.filter((x) => x !== p); const off = Math.round((p - q.t) * 1000); return settle(q, { off, hand: true, soft: 0, graces: 0, state: Math.abs(off) <= onTime ? 'right' : off < 0 ? 'early' : 'late' }); }); },
    /** Accuracy of one time round, 0 to 100, once it's over. */
    round(n) { const l = per[n]; if (!l) return null; const of = l.filter((m) => m.state !== 'extra').length; return of ? Math.round((l.filter((m) => m.state === 'right').length / (of + l.filter((m) => m.state === 'extra').length)) * 100) : null; },
    result() {
      const c = { right: 0, early: 0, late: 0, hand: 0, pad: 0, pedal: 0, missed: 0, extra: 0 }; marks.forEach((m) => { c[m.state] += 1; }); const total = marks.length - c.extra; const timed = marks.filter((m) => m.off !== undefined); const g = timed.filter((m) => m.graces);
      return { total, ...c, accuracy: total ? Math.round((c.right / (total + c.extra)) * 100) : 0, ...(({ off, spread }) => ({ off, spread }))(stats(timed.map((m) => m.off))), parts: Object.fromEntries(['R', 'L', 'K'].map((k) => [k, { ...stats(timed.filter((m) => m.part === k).map((m) => m.off)), of: marks.filter((m) => m.part === k && m.state !== 'extra').length }]).filter(([, v]) => v.of)), graces: g.length ? Math.round((g.filter((m) => m.soft >= m.graces).length / g.length) * 100) : null, offs: timed.map((m) => ({ off: m.off, part: m.part, state: m.state })) };
    },
  };
}
/** Adds a go at something to its history. `best` is the fastest tempo played at 90% or better. */
export function addGo(rec, r, { day, bpm, rounds = 0 }) { rec.goes.push({ day, bpm, acc: r.accuracy, off: r.off, spread: r.spread, n: r.total, rounds, R: r.parts.R ? [r.parts.R.off, r.parts.R.spread] : null, L: r.parts.L ? [r.parts.L.off, r.parts.L.spread] : null }); if (rec.goes.length > 200) rec.goes.shift(); if (r.accuracy >= 90 && r.total >= 16) rec.best = Math.max(rec.best, bpm); return rec; }
export const emptyGoes = () => ({ goes: [], best: 0 });
/** One sentence on what the hands did differently, or null. */
export function handsNote({ parts: { R, L } }) { if (!R?.n || !L?.n) return null; const d = L.off - R.off; const s = L.spread - R.spread; if (Math.abs(d) >= 10) return `Your ${d > 0 ? 'left' : 'right'} hand lands ${Math.abs(d)} ms after your ${d > 0 ? 'right' : 'left'}.`; if (Math.abs(s) >= 8) return `Your ${s > 0 ? 'left' : 'right'} hand is less steady, by about ${Math.abs(s)} ms.`; return 'Your hands match.'; }

/** Gives a hit to whichever stretch it fits best. Near a join it could belong to either. list: [{ at, d }], in order. */
export function strikeIn(list, { part, t, drum, how, maybe, voice }) {
  let best = null; let far = Infinity; for (const x of list) { if (t < x.at - x.d.reach) break; const f = x.d.far(part, t, drum, voice); if (f < far) { far = f; best = x; } } return (best || list.findLast((x) => t >= x.at - 0.04) || list[0]).d.hit(part, t, drum, how, maybe, voice);
}
/** Marks the same hits again with a steady delay (ms) taken out. list: [{ pat, bpm, at, onTime, rounds, reach }]. Returns it with fresh `d`. */
export function markAgain(list, raw, ms) { const out = list.map((x) => ({ ...x, d: createDrill(x.pat, { bpm: x.bpm, start: x.at, onTime: x.onTime, rounds: x.rounds, reach: x.reach, loose: x.loose }) })); for (const e of raw) { const t = e.t - ms / 1000; if (t > out[0].at - 0.3) strikeIn(out, { ...e, t }); } return out; }
/**
 * Was it you, or the equipment? Tries the same hits with a steady delay taken out, and returns the delay (ms) that explains them, or null.
 * list is as for markAgain, raw: [{ part, t, drum, how, maybe }]. In an even roll several delays fit equally well, so a short one is believed
 * before a long one, and late before early, because equipment only ever adds time.
 * lean: when most hits are on time already but sit this many ms to one side, that's a delay too.
 */
export function findShift(list, raw, { from = -120, to = 450, step = 10, sure = 0.5, lean = 0 } = {}) {
  if (raw.length < 6) return null; const score = (ms) => { const done = markAgain(list, raw, ms); let right = 0; let of = 0; let off = 0; for (const { d } of done) { const m = d.marks.filter((y) => y.state === 'right'); right += m.length; of += d.marks.length; off += m.reduce((a, y) => a + y.off, 0); } const acc = of ? right / of : 0; return { ms, acc, off: right ? off / right : 0, side: mean(done.flatMap(({ d }) => d.marks.filter((y) => y.off !== undefined).map((y) => y.off))), v: acc - Math.abs(ms) * (ms < 0 ? 0.0005 : 0.00015) }; };
  const now = score(0); if (lean && now.acc >= 0.7 && Math.abs(now.side) >= lean) return Math.round(now.side / 5) * 5; const all = [now]; for (let ms = from; ms <= to; ms += step) if (ms) all.push(score(ms)); const top = all.reduce((a, b) => (b.v > a.v ? b : a)); const best = all.filter((s) => Math.abs(s.ms - top.ms) <= 40 && s.acc >= top.acc - 0.02).reduce((a, b) => (Math.abs(b.off) < Math.abs(a.off) ? b : a));
  const ms = Math.round((best.ms + best.off) / 5) * 5; return Math.abs(ms) >= 25 && best.acc >= sure && best.acc - now.acc >= 0.12 ? ms : null;
}
