// An electronic drum kit over MIDI: which note is which pad, which device and channel to hear, and what each pad counts as. Pure logic.
/** [name, usual notes]. The first note of each is what an Alesis Nitro Max sends; the rest are common on other kits. */
export const PADS = {
  kick: ['Kick', [36, 35]], snare: ['Snare', [38, 40, 37, 39]], closed: ['Hi-hat, closed', [42, 22]], open: ['Hi-hat, open', [46, 26, 23]], pedal: ['Hi-hat, pedal', [44, 21]],
  high: ['High tom', [48, 50]], mid: ['Mid tom', [45, 47]], low: ['Low tom', [43, 41, 58]], crash: ['Crash', [49, 57, 55, 52]], ride: ['Ride', [51, 59, 53]],
};
const USUAL = Object.fromEntries(Object.entries(PADS).flatMap(([k, [, l]]) => l.map((n) => [n, k])));
export const emptyKit = () => ({ device: null, any: false, map: {} });
/** The pad a note belongs to. Notes you've taught come first, and a pad you've taught no longer answers to its usual notes. */
export const padOfNote = (kit, note) => kit.map[note] || (USUAL[note] && !Object.values(kit.map).includes(USUAL[note]) ? USUAL[note] : null);
export const notesOf = (kit, pad) => { const own = Object.keys(kit.map).filter((n) => kit.map[n] === pad).map(Number); return own.length ? own : PADS[pad][1].filter((n) => !kit.map[n]); };
/** One note for one pad. If the note was another pad's, it moves. */
export function teach(kit, pad, note) { const map = Object.fromEntries(Object.entries(kit.map).filter(([n, p]) => p !== pad && +n !== note)); map[note] = pad; return { ...kit, map }; }
export const forget = (kit, pad) => ({ ...kit, map: Object.fromEntries(Object.entries(kit.map).filter(([, p]) => p !== pad)) });
/** The lane a pad plays, and how the hi-hat was. Toms share the snare's lane and cymbals the hi-hat's. */
export const LANE = { kick: ['kick'], snare: ['snare'], closed: ['hat', 'closed'], open: ['hat', 'open'], pedal: ['hat', 'pedal'], high: ['snare'], mid: ['snare'], low: ['snare'], crash: ['hat', 'other'], ride: ['hat', 'other'] };
/** Of the instruments plugged in, the one that looks most like a drum kit. */
export const likely = (list) => list.find((d) => /nitro/i.test(d.name)) || list.find((d) => /alesis|drum|kit|roland td|\btd-|dtx|simmons|surge|strata|command/i.test(d.name)) || (list.length === 1 ? list[0] : null);
export const sameDevice = (kit, d) => !kit.device || d.id === kit.device.id || d.name === kit.device.name;
/**
 * Sorts out raw messages. Returns { ok, why, pad, lane, how, ... }. `why` says what was wrong: 'device', 'channel', 'unknown' or 'double'.
 * A pad that fires twice within 25 ms was hit once.
 */
export function createKitEar(get) {
  const last = {};
  return (m) => {
    const kit = get(); const pad = padOfNote(kit, m.midi); const e = { ...m, pad, lane: pad && LANE[pad][0], how: (pad && LANE[pad][1]) || null }; if (!sameDevice(kit, { id: m.input, name: m.inputName })) return { ...e, ok: false, why: 'device' }; if (!kit.any && m.channel !== 9) return { ...e, ok: false, why: 'channel' };
    if (!pad) return { ...e, ok: false, why: 'unknown' }; const was = last[m.midi]; last[m.midi] = m.time; if (was !== undefined && m.time - was >= 0 && m.time - was < 0.025) return { ...e, ok: false, why: 'double' }; return { ...e, ok: true };
  };
}
