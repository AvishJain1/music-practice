// Turns MusicXML into ABC, so scores from MuseScore, Sibelius and the rest can be added. Pure logic, no page.
let lens = []; let divs = []; let pres = [];
/** A small XML reader: { name, attr, text, kids }. Enough for scores, which have no mixed text. */
export function parseXml(src) {
  const root = { name: '#', attr: {}, text: '', kids: [] }; const stack = [root]; const un = (s) => s.replace(/&(lt|gt|amp|quot|apos|#x?[\da-f]+);/gi, (_, c) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[c] ?? String.fromCodePoint(/^#x/i.test(c) ? parseInt(c.slice(2), 16) : +c.slice(1))));
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?[^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g; let m;
  while ((m = re.exec(src))) { const top = stack.at(-1); if (m[1] !== undefined) top.text += m[1]; else if (m[6]) top.text += un(m[6]); else if (m[3]) { if (m[2]) { if (stack.length > 1) stack.pop(); } else { const n = { name: m[3], attr: {}, text: '', kids: [] }; for (const a of (m[4] || '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) n.attr[a[1]] = un(a[2] ?? a[3]); top.kids.push(n); if (!m[5]) stack.push(n); } } }
  return root;
}
const kid = (n, name) => n?.kids.find((k) => k.name === name); const kids = (n, name) => n?.kids.filter((k) => k.name === name) || []; const val = (n, ...path) => { for (const p of path) n = kid(n, p); return n?.text.trim() || ''; };
const KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']; const ACC = { '-2': '__', '-1': '_', 0: '=', 1: '^', 2: '^^' };
const gcd = (a, b) => (b ? gcd(b, a % b) : a); const len = (n, d) => { const g = gcd(n, d) || 1; n /= g; d /= g; return d === 1 ? (n === 1 ? '' : `${n}`) : n === 1 ? `/${d}` : `${n}/${d}`; };
const clefOf = (c) => ({ F: 'bass', C: val(c, 'line') === '4' ? 'tenor' : 'alto', percussion: 'perc' }[val(c, 'sign')] || 'treble');
const clean = (s) => s.replace(/[\r\n%]+/g, ' ').trim();

export function musicXmlToAbc(src) {
  const score = kid(parseXml(src), 'score-partwise'); if (!score) throw new Error('This isn\'t a MusicXML score that can be read. In your music program, export it as MusicXML, uncompressed or .mxl.');
  const title = clean(val(score, 'work', 'work-title') || val(score, 'movement-title') || 'Untitled'); const by = clean(kids(kid(score, 'identification'), 'creator').find((c) => c.attr.type === 'composer')?.text || ''); let tempo = 0; let meter = ''; let firstKey = null; const voices = [];
  kids(score, 'part').forEach((part, pi) => {
    let div = 1; let key = 0; const acc = {}; const v = new Map(); const clefs = {}; const measures = kids(part, 'measure'); const sig = () => { const m = {}; 'FCGDAEB'.split('').slice(0, Math.max(0, key)).forEach((l) => { m[l] = 1; }); 'BEADGCF'.split('').slice(0, Math.max(0, -key)).forEach((l) => { m[l] = -1; }); return m; };
    measures.forEach((ms, mi) => {
      let at = 0; let end = 0; for (const k of Object.keys(acc)) delete acc[k]; const pre = []; let left = ''; let right = ''; let last = null; const bar = new Map(); let nextKey = '';
      for (const el of ms.kids) {
        if (el.name === 'attributes') {
          div = +val(el, 'divisions') || div; const k = kid(el, 'key'); if (k) { key = +val(k, 'fifths') || 0; if (firstKey === null && !mi) firstKey = key; if (mi) nextKey = `[K:${KEYS[key + 7]}]`; }
          const t = kid(el, 'time'); if (t) { const s = `${val(t, 'beats')}/${val(t, 'beat-type')}`; if (!meter) meter = s; else if (mi && s !== meter) pre.push(`[M:${s}]`); }
          for (const c of kids(el, 'clef')) { const st = c.attr.number || '1'; if (!clefs[st]) clefs[st] = clefOf(c); }
        } else if (el.name === 'backup') { at -= +val(el, 'duration'); last = null; } else if (el.name === 'forward') { at += +val(el, 'duration'); end = Math.max(end, at); last = null; } else if (el.name === 'direction' || el.name === 'sound') { const s = el.name === 'sound' ? el : kid(el, 'sound'); if (s?.attr.tempo && !tempo) tempo = Math.round(+s.attr.tempo); } else if (el.name === 'barline') {
          const rep = kid(el, 'repeat')?.attr.direction; const e = kid(el, 'ending'); if (rep === 'forward') left = '|:'; if (rep === 'backward') right = ':|'; if (e?.attr.type === 'start') pre.push(`[${e.attr.number.replace(/\s/g, '')} `);
        } else if (el.name === 'note') {
          const chord = !!kid(el, 'chord'); const grace = !!kid(el, 'grace'); const dur = grace ? 0 : +val(el, 'duration'); const staff = val(el, 'staff') || '1'; const id = `${staff}/${val(el, 'voice') || '1'}`; const p = kid(el, 'pitch'); const un = kid(el, 'unpitched');
          let text = 'z'; if (p || un) { const L = val(p || un, p ? 'step' : 'display-step') || 'C'; const o = +val(p || un, p ? 'octave' : 'display-octave') || 4; const a = Math.round(+val(p, 'alter')) || 0; const slot = `${staff}/${L}${o}`; const now = acc[slot] ?? sig()[L] ?? 0; let mark = ''; if (p && a !== now) { mark = ACC[a] || ''; acc[slot] = a; } text = mark + (o > 4 ? L.toLowerCase() + "'".repeat(o - 5) : L + ','.repeat(4 - o)); }
          const tie = kids(el, 'tie').some((t) => t.attr.type === 'start') && (p || un) ? '-' : ''; const tm = kid(el, 'time-modification'); const hidden = el.attr['print-object'] === 'no' && text === 'z';
          if (chord && last) { last.notes.push(text + tie); continue; }
          const n = { at, dur, notes: [text + tie], grace, x: hidden, rest: text === 'z', tup: tm ? [+val(tm, 'actual-notes'), +val(tm, 'normal-notes')] : null }; last = n; if (!bar.has(id)) bar.set(id, []); bar.get(id).push(n); at += dur; end = Math.max(end, at);
        }
      }
      for (const id of bar.keys()) if (!v.has(id)) v.set(id, { staff: id.split('/')[0], bars: Array.from({ length: mi }, (_, i) => ({ len: lens[i], div: divs[i], notes: [], pre: pres[i] })) });
      lens.push(end); divs.push(div); pres.push({ pre: pre.join(''), left, right, key: nextKey }); for (const [id, x] of v) x.bars.push({ len: end, div, notes: bar.get(id) || [], pre: pres.at(-1) });
    });
    const order = [...v.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); const staves = [...new Set(order.map((k) => v.get(k).staff))]; voices.push({ staves: staves.map((s) => ({ clef: clefs[s] || 'treble', voices: order.filter((k) => v.get(k).staff === s).map((k) => v.get(k)) })), pi });
    lens = []; divs = []; pres = [];
  });
  let n = 0; const map = []; const body = []; const heads = [];
  for (const part of voices) { const groups = part.staves.map((st) => { const ids = st.voices.map((x) => { n += 1; heads.push(`V:${n} clef=${st.clef}`); body.push(`V:${n}\n${writeVoice(x.bars)}`); return n; }); return ids.length > 1 ? `(${ids.join(' ')})` : `${ids[0]}`; }); map.push(groups.length > 1 ? `{${groups.join(' | ')}}` : groups[0]); }
  if (!n) throw new Error('There are no notes in that file.');
  return `X:1\nT:${title}\n${by ? `C:${by}\n` : ''}M:${meter || '4/4'}\nL:1/8\nQ:1/4=${tempo || 90}\n%%score ${map.join(' ')}\n${heads.join('\n')}\nK:${KEYS[(firstKey || 0) + 7]}\n${body.join('\n')}\n`;
}

// Rests are split into lengths that can be drawn.
const gap = (d, div) => { let e = (d * 2) / div; let s = ''; for (const n of [8, 6, 4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25]) while (e >= n - 1e-9) { s += `x${len(n * 4, 4)}`; e -= n; } return e > 1e-6 ? `${s}x${len(Math.round(e * 48), 48)}` : s; };
function writeVoice(bars) {
  const out = bars.map((b, i) => {
    let at = 0; let s = `${i && b.pre.left ? '' : b.pre.left}${b.pre.key}${b.pre.pre}`; const unit = (d) => len(d * 2, b.div); let grace = []; let k = 0;
    while (k < b.notes.length) {
      const x = b.notes[k]; if (x.at > at) s += `${gap(x.at - at, b.div)} `; if (x.grace) { grace.push(x.notes.length > 1 ? `[${x.notes.join('')}]` : x.notes[0]); k += 1; continue; }
      let group = [x]; let head = ''; if (x.tup) { const need = x.tup[1]; let sum = 0; group = []; const base = Math.min(...b.notes.slice(k, k + x.tup[0]).filter((y) => y.tup && !y.grace).map((y) => y.dur)); const full = base * x.tup[0]; let j = k; while (j < b.notes.length && b.notes[j].tup && sum < full) { if (b.notes[j].grace) break; group.push(b.notes[j]); sum += b.notes[j].dur; j += 1; } head = `(${x.tup[0]}:${need}:${group.length}`; }
      if (grace.length) { head = `{${grace.join('')}}${head}`; grace = []; }
      s += head; for (const g of group) { const d = g.tup ? g.dur * g.tup[0] : g.dur; const L = g.tup ? len(d * 2, b.div * g.tup[1]) : unit(d); const ties = g.notes.every((t) => t.endsWith('-')); s += g.rest ? `${g.x ? 'x' : 'z'}${L}` : g.notes.length > 1 ? `[${g.notes.map((t) => (ties ? t.slice(0, -1) : t)).join('')}]${L}${ties ? '-' : ''}` : `${g.notes[0].replace(/-$/, '')}${L}${ties ? '-' : ''}`; at = g.at + g.dur; if (Number.isInteger(((at / b.div) * 1)) || g.tup) s += g.tup ? '' : ' '; } if (x.tup) s += ' '; k += group.length;
    }
    if (at < b.len) s += gap(b.len - at, b.div); return s.trimEnd() || 'x'; });
  let text = ''; out.forEach((s, i) => { const end = bars[i].pre.right; const next = bars[i + 1]?.pre.left; text += `${s} ${i === out.length - 1 ? (end || '|]') : end && next ? '::' : end || next || '|'}${(i + 1) % 4 ? ' ' : '\n'}`; }); return text.trimEnd();
}
/** The score inside a compressed .mxl file (a zip). */
export async function openMxl(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const files = {}; let e = bytes.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e -= 1; if (e < 0) throw new Error('That .mxl file is damaged.');
  let p = v.getUint32(e + 16, true); const td = new TextDecoder(); for (let i = v.getUint16(e + 10, true); i > 0; i--) { const nl = v.getUint16(p + 28, true); const name = td.decode(bytes.subarray(p + 46, p + 46 + nl)); files[name] = { how: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) }; p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
  const read = async (n) => { const f = files[n]; if (!f) return ''; const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true); const raw = bytes.subarray(s, s + f.size); return td.decode(f.how ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : raw); };
  const box = await read('META-INF/container.xml'); const main = box.match(/full-path="([^"]+)"/)?.[1] || Object.keys(files).find((n) => /\.(musicxml|xml)$/.test(n) && !n.startsWith('META')); return read(main);
}
