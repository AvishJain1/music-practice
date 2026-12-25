// The 40 rudiments of the Percussive Arts Society, written out with sticking. Pure data and reading, no audio.
// Capitals are strokes, small letters are the grace notes before them: lR is a right-hand flam, llR a right-hand drag.
// > is an accent, z a buzz, :2 lasts two units. `per` is how many units go in a beat.
export const FAMILIES = { roll: 'Rolls', diddle: 'Paradiddles', flam: 'Flams', drag: 'Drags' };
const r = (n, id, name, family, per, bpm, p, tip) => ({ n, id, name, family, per, bpm, p, tip });
export const RUDIMENTS = [
  r(1, 'single-roll', 'Single stroke roll', 'roll', 4, 70, 'R> L R L R> L R L', 'Match the height of both sticks. The weaker hand decides the tempo.'),
  r(2, 'single-four', 'Single stroke four', 'roll', 3, 80, 'R L R L>:3 R L R L>:3', 'Three quick notes that land on the fourth.'),
  r(3, 'single-seven', 'Single stroke seven', 'roll', 6, 60, 'R L R L R L R>:6 L R L R L R L>:6', 'Six in a beat, then land. It changes hands each time.'),
  r(4, 'buzz-roll', 'Multiple bounce roll', 'roll', 2, 80, 'Rz Lz Rz Lz', 'Press and let the stick bounce as long as it likes. Only the first contact is timed.'),
  r(5, 'triple-roll', 'Triple stroke roll', 'roll', 3, 80, 'R> R R L> L L', 'Push the third note, which always wants to be quiet.'),
  r(6, 'double-roll', 'Double stroke open roll', 'roll', 4, 70, 'R R L L R R L L', 'The second of each pair should be as loud as the first.'),
  r(7, 'five', 'Five stroke roll', 'roll', 4, 80, 'R R L L R>:4 L L R R L>:4', 'Two doubles and an accent. It changes hands.'),
  r(8, 'six', 'Six stroke roll', 'roll', 6, 60, 'R> L L R R L> R> L L R R L>', 'Accents on the outside, doubles in the middle.'),
  r(9, 'seven', 'Seven stroke roll', 'roll', 4, 80, 'R R L L R R L>:2 R R L L R R L>:2', 'Three doubles and an accent. It stays on the same hand.'),
  r(10, 'nine', 'Nine stroke roll', 'roll', 8, 56, 'R R L L R R L L R>:8 L L R R L L R R L>:8', 'One full beat of doubles, then land.'),
  r(11, 'ten', 'Ten stroke roll', 'roll', 8, 56, 'R R L L R R L L R>:4 L>:4 R R L L R R L L R>:4 L>:4', 'Four doubles with two accents to finish.'),
  r(12, 'eleven', 'Eleven stroke roll', 'roll', 8, 56, 'R R L L R R L L R R L>:6 R R L L R R L L R R L>:6', 'Five doubles. The accent comes on the "and".'),
  r(13, 'thirteen', 'Thirteen stroke roll', 'roll', 8, 56, 'R R L L R R L L R R L L R>:4 L L R R L L R R L L R R L>:4', 'Six doubles, then an accent on the other hand.'),
  r(14, 'fifteen', 'Fifteen stroke roll', 'roll', 8, 56, 'R R L L R R L L R R L L R R L>:2 R R L L R R L L R R L L R R L>:2', 'Seven doubles and hardly any rest.'),
  r(15, 'seventeen', 'Seventeen stroke roll', 'roll', 8, 56, 'R R L L R R L L R R L L R R L L R>:16 L L R R L L R R L L R R L L R R L>:16', 'Two whole beats of doubles, then land.'),
  r(16, 'paradiddle', 'Single paradiddle', 'diddle', 4, 70, 'R> L R R L> R L L', 'Keep the double quiet so the accent stands out.'),
  r(17, 'double-paradiddle', 'Double paradiddle', 'diddle', 3, 90, 'R> L R L R R L> R L R L L', 'Two more singles before the double.'),
  r(18, 'triple-paradiddle', 'Triple paradiddle', 'diddle', 4, 70, 'R> L R L R L R R L> R L R L R L L', 'Six singles, one double.'),
  r(19, 'paradiddle-diddle', 'Single paradiddle-diddle', 'diddle', 6, 56, 'R> L R R L L R> L R R L L', 'It never changes hands, which is what makes it fast.'),
  r(20, 'flam', 'Flam', 'flam', 1, 70, 'lR> rL>', 'One stick low, one high, dropped together. The low one gets there just first.'),
  r(21, 'flam-accent', 'Flam accent', 'flam', 3, 80, 'lR> L R rL> R L', 'Flam on every beat, changing hands.'),
  r(22, 'flam-tap', 'Flam tap', 'flam', 2, 80, 'lR> R rL> L', 'Doubles with a flam on the front. Three in a row on each hand once you count the grace note.'),
  r(23, 'flamacue', 'Flamacue', 'flam', 4, 70, 'lR L> R L lR:4 rL R> L R rL:4', 'The accent is on the second note, not the first.'),
  r(24, 'flam-paradiddle', 'Flam paradiddle', 'flam', 4, 66, 'lR> L R R rL> R L L', 'A paradiddle with a flam on each accent.'),
  r(25, 'flammed-mill', 'Single flammed mill', 'flam', 4, 66, 'lR> R L R rL> L R L', 'The double comes first.'),
  r(26, 'flam-paradiddle-diddle', 'Flam paradiddle-diddle', 'flam', 6, 50, 'lR> L R R L L rL> R L L R R', 'Two doubles in a row leave time to lift for the flam.'),
  r(27, 'pataflafla', 'Pataflafla', 'flam', 4, 60, 'lR> L R rL> lR> L R rL>', 'Two flams back to back. Go slowly.'),
  r(28, 'swiss-triplet', 'Swiss army triplet', 'flam', 3, 80, 'lR> R L lR> R L', 'It stays on one hand. Try it the other way round too.'),
  r(29, 'inverted-flam-tap', 'Inverted flam tap', 'flam', 2, 76, 'lR> L rL> R', 'The hand that played the grace note plays again straight after.'),
  r(30, 'flam-drag', 'Flam drag', 'flam', 6, 50, 'lR>:2 L L R:2 rL>:2 R R L:2', 'A flam, a quick double and a tap.'),
  r(31, 'drag', 'Drag', 'drag', 1, 70, 'llR> rrL>', 'Two soft bounces, then the stroke.'),
  r(32, 'drag-tap', 'Single drag tap', 'drag', 2, 76, 'llR L> rrL R>', 'The tap is louder than the drag.'),
  r(33, 'double-drag-tap', 'Double drag tap', 'drag', 3, 76, 'llR llR L> rrL rrL R>', 'Two drags on one hand, then a tap on the other.'),
  r(34, 'lesson-25', 'Lesson 25', 'drag', 4, 66, 'llR L R>:2 llR L R>:2', 'Named after its number in an old drum book. It ends on the accent.'),
  r(35, 'dragadiddle', 'Single dragadiddle', 'drag', 8, 44, 'R> R L:2 R:2 R:2 L> L R:2 L:2 L:2', 'A paradiddle whose first note is split in two.'),
  r(36, 'drag-paradiddle-1', 'Drag paradiddle no. 1', 'drag', 4, 60, 'R>:2 llR L R R L>:2 rrL R L L', 'An accent, then a paradiddle that starts with a drag.'),
  r(37, 'drag-paradiddle-2', 'Drag paradiddle no. 2', 'drag', 4, 60, 'R>:2 llR:2 llR L R R L>:2 rrL:2 rrL R L L', 'The same with one more drag.'),
  r(38, 'ratamacue', 'Single ratamacue', 'drag', 3, 70, 'llR L R L>:3 rrL R L R>:3', 'Say it out loud: ra-ta-ma-cue.'),
  r(39, 'double-ratamacue', 'Double ratamacue', 'drag', 3, 70, 'llR:3 llR L R L>:3 rrL:3 rrL R L R>:3', 'One drag in front of a ratamacue.'),
  r(40, 'triple-ratamacue', 'Triple ratamacue', 'drag', 3, 70, 'llR:3 llR:3 llR L R L>:3 rrL:3 rrL:3 rrL R L R>:3', 'Two drags in front of a ratamacue.'),
];
export const rudiment = (id) => RUDIMENTS.find((x) => x.id === id);

/** Reads a pattern into { hits: [{ beat, len, part: 'R'|'L', graces, accent, buzz }], beats }. */
export function readPattern({ p, per }) {
  let at = 0; const hits = p.trim().split(/\s+/).map((tok) => { const m = tok.match(/^([rl]*)([RL])(>?)(z?)(?::(\d+))?$/); if (!m) throw new Error(`Can't read ${tok}`); const len = +(m[5] || 1); const h = { beat: at / per, len: len / per, part: m[2], graces: m[1].toUpperCase(), accent: !!m[3], buzz: !!m[4] }; at += len; return h; });
  return { hits, beats: at / per };
}
/** Swaps right and left, for leading with the other hand. */
export const mirror = (pat) => { const o = (s) => s.replace(/[RL]/g, (c) => (c === 'R' ? 'L' : 'R')); return { ...pat, hits: pat.hits.map((h) => ({ ...h, part: o(h.part), graces: o(h.graces) })) }; };
/** A rudiment at random: not the last one, and more often one you rarely play or play badly. stats: { id: { n, acc } } */
export function pickRudiment({ families = Object.keys(FAMILIES), last = null, stats = {}, ids = null } = {}, rnd = Math.random) {
  const pool = RUDIMENTS.filter((x) => families.includes(x.family) && (!ids || ids.includes(x.id)) && x.id !== last); const list = pool.length ? pool : RUDIMENTS; const w = list.map((x) => { const s = stats[x.id]; return !s?.n ? 3 : 1 + (100 - s.acc) / 25; }); let at = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) { at -= w[i]; if (at < 0) return list[i]; } return list.at(-1);
}
/** The grade where each one first appears in Trinity's drum syllabus. The rest aren't in it. */
export const TRINITY_GRADE = { 'single-roll': 0, 'double-roll': 0, paradiddle: 0, flam: 2, drag: 2, five: 3, seven: 3, nine: 3, 'flam-tap': 4, 'flam-accent': 4, flamacue: 4, 'flam-paradiddle': 4, 'double-paradiddle': 4, 'paradiddle-diddle': 4, 'drag-tap': 5, 'double-drag-tap': 5, 'drag-paradiddle-1': 5, ratamacue: 5, 'double-ratamacue': 5, 'triple-ratamacue': 5, 'triple-paradiddle': 6, pataflafla: 7, 'swiss-triplet': 7 };
