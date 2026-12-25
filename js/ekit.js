// An electronic drum kit over MIDI: which note is which pad, which device and channel to hear, and what each pad counts as. Pure logic.
/** [name, usual notes]. The first note of each is what an Alesis Nitro Max sends; the rest are common on other kits. */
export const PADS = {
  kick: ['Kick', [36, 35]], snare: ['Snare', [38, 40, 37, 39]], closed: ['Hi-hat, closed', [42, 22]], open: ['Hi-hat, open', [46, 26, 23]], pedal: ['Hi-hat, pedal', [44, 21]],
  high: ['High tom', [48, 50]], mid: ['Mid tom', [45, 47]], low: ['Low tom', [43, 41, 58]], crash: ['Crash', [49, 57, 55, 52]], ride: ['Ride', [51, 59, 53]],
};
const USUAL = Object.fromEntries(Object.entries(PADS).flatMap(([k, [, l]]) => l.map((n) => [n, k])));
export const emptyKit = () => ({ device: null, any: false, map: {}, all: false });
/** The pad a note belongs to. Notes you've taught come first, and a pad you've taught no longer answers to its usual notes. */
export const padOfNote = (kit, note) => kit.map[note] || (USUAL[note] && !Object.values(kit.map).includes(USUAL[note]) ? USUAL[note] : null);
export const notesOf = (kit, pad) => { const own = Object.keys(kit.map).filter((n) => kit.map[n] === pad).map(Number); return own.length ? own : PADS[pad][1].filter((n) => !kit.map[n]); };
/** One note for one pad. If the note was another pad's, it moves. */
export function teach(kit, pad, note) { const map = Object.fromEntries(Object.entries(kit.map).filter(([n, p]) => p !== pad && +n !== note)); map[note] = pad; return { ...kit, map }; }
export const forget = (kit, pad) => ({ ...kit, map: Object.fromEntries(Object.entries(kit.map).filter(([, p]) => p !== pad)) });
/** The family a pad belongs to, and how the hi-hat was. Every pad is told apart; the family is for keyboards, which only have three keys. */
export const LANE = { kick: ['kick'], snare: ['snare'], closed: ['hat', 'closed'], open: ['hat', 'open'], pedal: ['hat', 'pedal'], high: ['snare'], mid: ['snare'], low: ['snare'], crash: ['hat', 'other'], ride: ['hat', 'other'] };
/** Of the instruments plugged in, the one that looks most like a drum kit. */
export const likely = (list) => list.find((d) => /nitro/i.test(d.name)) || list.find((d) => /alesis|drum|kit|roland td|\btd-|dtx|simmons|surge|strata|command/i.test(d.name)) || (list.length === 1 ? list[0] : null);
export const sameDevice = (kit, d) => !kit.device || d.id === kit.device.id || d.name === kit.device.name;
/**
 * Sorts out raw messages. Returns { ok, why, pad, lane, how, maybe, ... }. `why` says what was wrong: 'device', 'channel', 'unknown' or 'double'.
 * One blow can set off a pad twice, or shake the one beside it. Only a repeat too quick for any hand (6 ms) is dropped. Anything else that looks
 * like an echo is passed on as `maybe`: it counts if the music wants a note there, and is never held against you if it doesn't. kit.all turns this off.
 */
export function createKitEar(get) {
  let past = [];
  return (m) => {
    const kit = get(); const pad = padOfNote(kit, m.midi); const e = { ...m, pad, lane: pad && LANE[pad][0], how: (pad && LANE[pad][1]) || null }; if (!sameDevice(kit, { id: m.input, name: m.inputName })) return { ...e, ok: false, why: 'device' }; if (!kit.any && m.channel !== 9) return { ...e, ok: false, why: 'channel' };
    if (!pad) return { ...e, ok: false, why: 'unknown' }; if (kit.all) return { ...e, ok: true, maybe: false };
    // The kit's own time stamp says how far apart two hits were, however busy the page is.
    const at = m.stamp ?? m.time; past = past.filter((x) => at - x.at >= 0 && at - x.at < 0.03); if (past.some((x) => x.midi === m.midi && at - x.at < 0.006)) return { ...e, ok: false, why: 'double' };
    const maybe = past.some((x) => (x.midi === m.midi ? m.level < x.level * 0.6 : x.lane === e.lane || m.level < x.level * 0.25)); past.push({ at, midi: m.midi, level: m.level, lane: e.lane }); return { ...e, ok: true, maybe };
  };
}
