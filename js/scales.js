// Scales and arpeggios in any key, written out as ABC so the player can follow them like any other piece. Pure logic.
const L = 'CDEFGAB'; const SEMI = [0, 2, 4, 5, 7, 9, 11];
export const ROOTS = ['C', 'G', 'D', 'A', 'E', 'B', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'F#'];
export const SHAPES = { major: 'Major scale', minor: 'Harmonic minor scale', arpeggio: 'Major arpeggio', minorarp: 'Minor arpeggio', thirds: 'Broken thirds' };
const MINOR = { Db: 'C#', Ab: 'G#', 'F#': 'F#' };
/** id looks like scale-G-major-2: root, shape, octaves. */
export const scaleId = (root, shape, oct) => `scale-${root.replace('#', 's')}-${shape}-${oct}`;
export function scaleAbc(id) {
  const m = id.match(/^scale-([A-G][bs]?)-(\w+)-([12])$/); if (!m || !SHAPES[m[2]]) return null; const shape = m[2]; const oct = +m[3]; const minor = shape.startsWith('minor'); let root = m[1].replace('s', '#'); if (minor) root = MINOR[root] || root;
  const li = L.indexOf(root[0]); const semi = SEMI[li] + (root[1] === '#' ? 1 : root[1] === 'b' ? -1 : 0); const start = semi > 7 ? 3 : 4; const n = 7 * oct;
  const up = shape === 'thirds' ? Array.from({ length: n }, (_, i) => [i, i + 2]).flat().slice(0, -2) : shape.includes('arp') ? Array.from({ length: oct * 3 }, (_, i) => Math.floor(i / 3) * 7 + (i % 3) * 2) : Array.from({ length: n }, (_, i) => i); const down = up.slice(1).reverse(); const all = shape === 'thirds' ? [...up, ...up.slice(0, -1).reverse()] : [...up, n, ...down, 0];
  const sharp7 = (d) => shape === 'minor' && ((d % 7) + 7) % 7 === 6; const flats = /b/.test(root) || ['F', 'D', 'G', 'C'].includes(root) && minor;
  // The raised seventh of a minor key is a natural where the key signature has a flat, and a sharp anywhere else.
  const seventh = L[(li + 6) % 7]; const sig = minor ? { C: 'BEA', G: 'BE', D: 'B', F: 'BEAD', Bb: 'BEADG', Eb: 'BEADGC' }[root] || '' : ''; const mark = flats && sig.includes(seventh) ? '=' : { 'G#': '^^', 'D#': '^^' }[root] || '^';
  const one = (d, o) => { const i = li + d; const k = o + Math.floor(i / 7); const c = L[i % 7]; return (sharp7(d) ? mark : '') + (k > 4 ? c.toLowerCase() + "'".repeat(k - 5) : c + ','.repeat(4 - k)); };
  const tri = shape.includes('arp'); const bar = tri ? 6 : 8; const line = (o) => { const out = []; for (let i = 0; i < all.length - 1; i += bar) out.push(all.slice(i, Math.min(i + bar, all.length - 1)).map((d) => one(d, o)).join('').replace(tri ? /((?:[\^=_]*[A-Ga-g][,']*){3})/g : /((?:[\^=_]*[A-Ga-g][,']*){4})/g, '$1 ')); const used = (all.length - 1) % bar; const last = one(all.at(-1), o); if (used) out[out.length - 1] += `${last}${bar - used > 1 ? bar - used : ''}`; else out.push(`${last}${bar}`); return out.join(' | '); };
  const name = `${root.replace('b', ' flat').replace('#', ' sharp')} ${SHAPES[shape].toLowerCase()}`;
  return `X:1\nT:${name}, ${oct === 1 ? 'one octave' : 'two octaves'}\nC:Scale\nM:${tri ? '6/8' : '4/4'}\nL:1/8\nQ:1/4=${tri ? 90 : 80}\n%%score {1 | 2}\nV:2 clef=bass\nK:${root}${minor ? 'm' : ''}\nV:1\n${line(start)} |]\nV:2\n${line(start - oct)} |]\n`;
}
