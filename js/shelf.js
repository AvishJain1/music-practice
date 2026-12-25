// The library: pieces by grade, what Trinity sets, scales in every key, and music you add yourself.
import { $, h, render, icon, toast, sheet, pickFiles, segmented, download } from './ui.js';
import { uid } from './dates.js';
import { LIBRARY, GRADES } from './library.js';
import { PIANO } from './trinity.js';
import { ROOTS, SHAPES, scaleId, scaleAbc } from './scales.js';
import { gradePick } from './drumroom.js';
import { loadAbc } from './play.js';
import { readTune } from './score.js';
import { musicXmlToAbc, openMxl } from './musicxml.js';
import { drills } from './follow.js';

const field = (abc, k) => abc.match(new RegExp(`^${k}:\\s*(.+)$`, 'm'))?.[1].trim() || '';
export const listing = (id) => LIBRARY.find((x) => x.id === id);

/** Everything the player needs to know about one piece. */
export async function findMusic(S, id) {
  if (id.startsWith('scale-')) { const abc = scaleAbc(id); if (!abc) throw new Error('There\'s no scale like that.'); return { abc, title: field(abc, 'T'), by: '', back: '#/library' }; }
  if (id.startsWith('own-')) { const o = S().own.find((x) => x.id === id); if (!o) throw new Error('That piece has been deleted.'); return { abc: o.abc, title: o.title, by: o.by, source: field(o.abc, 'S'), back: '#/library' }; }
  const x = listing(id); if (!x) throw new Error('That piece isn\'t in the library.'); const res = await fetch(new URL(`../library/${id}.abc`, import.meta.url)); if (!res.ok) throw new Error('The music file didn\'t load. Check your connection and try again.');
  return { ...x, abc: await res.text(), gradeName: x.listed !== undefined ? `Trinity ${GRADES[x.listed]}` : `About ${GRADES[x.grade] === 'Initial' ? 'Initial grade' : GRADES[x.grade]}`, listed: x.listed !== undefined, back: '#/library' };
}

export function createShelf({ S, store, go }) {
  let tab = 'grade'; let find = ''; let root = 'C'; let oct = 1; const main = () => $('#main'); const grade = () => Math.min(8, S().settings.grade ?? 0);
  const row = (id, title, by, extra = '') => { const t = S().takes[id]; const last = t?.runs.at(-1); const d = t ? drills(t, 1)[0] : null; return h`<a class="rud" href="#/play/${id}"><b>${title}</b><span class="muted">${by}${extra ? h`<i class="on-list">${extra}</i>` : ''}</span><span class="num muted">${last ? `${last.acc}%${d ? `, bars ${d.from} to ${d.to}` : ''}` : ''}</span></a>`; };
  function draw() {
    const g = grade(); const words = find.toLowerCase().split(/\s+/).filter(Boolean); const hit = (s) => words.every((w) => s.toLowerCase().includes(w));
    render(main(), h`<div class="lead"><div><h1>Library</h1><p class="muted">Music you can play here, with Ostinato listening.</p></div><button class="btn" data-l="add">${icon('plus')}Add your own</button></div>
      <div class="row wrap">${segmented('shelf', tab, [['grade', 'By grade'], ['scales', 'Scales'], ['own', 'Yours']])}<label class="grow search"><span class="vh">Search</span><input type="search" id="lfind" placeholder="Search title or composer" value="${find}"></label></div><div id="shelf"></div>`);
    if (words.length) { const mine = LIBRARY.filter((x) => hit(`${x.title} ${x.by}`)); const own = S().own.filter((x) => hit(`${x.title} ${x.by}`)); const set = PIANO.flatMap((l, i) => l.filter(([t, c]) => hit(`${t} ${c}`)).map((x) => [i, ...x])).slice(0, 40); render($('#shelf'), h`<div class="ruds">${own.map((x) => row(x.id, x.title, x.by, 'yours'))}${mine.map((x) => row(x.id, x.title, x.by, GRADES[x.grade]))}</div>${set.length ? h`<h2>Titles on Trinity's list</h2>${titles(set.map(([i, t, c]) => [t, c, GRADES[i]]))}` : ''}${own.length + mine.length + set.length ? '' : h`<p class="muted" style="margin-top:18px">Nothing matches. You can add music from a file or paste it in.</p>`}`); return; }
    if (tab === 'grade') { const at = LIBRARY.filter((x) => x.grade === g); const pieces = at.filter((x) => x.kind === 'piece'); render($('#shelf'), h`${gradePick(g)}<h2>Pieces</h2><p class="muted">${pieces.some((x) => x.listed !== undefined) ? 'The ones marked are on Trinity\'s piano list for this grade. The others are about as hard.' : 'None of these are on Trinity\'s list, but they\'re about as hard.'}</p><div class="ruds">${pieces.map((x) => row(x.id, x.title, x.by, x.listed !== undefined ? 'on Trinity\'s list' : ''))}</div>
      <h2>Exercises</h2><p class="muted">Written for Ostinato at this level.</p><div class="ruds">${at.filter((x) => x.kind === 'exercise').map((x) => row(x.id, x.title, x.why))}</div>
      <h2>Trinity's piano list for ${g ? GRADES[g] : 'Initial'}</h2><p class="muted">All ${PIANO[g].length} titles from the August 2026 list. Most are in copyright, so the music isn't here. If you own a copy as MusicXML or ABC, you can add it.</p>${titles(PIANO[g])}<p class="muted small" style="margin-top:12px">Lists change. Check trinitycollege.com before you enter.</p>`); }
    if (tab === 'scales') render($('#shelf'), h`<div class="roots" role="group" aria-label="Key">${ROOTS.map((r) => h`<button data-root="${r}" aria-pressed="${r === root}">${r.replace('b', '♭').replace('#', '♯')}</button>`)}</div>${segmented('oct', oct, [[1, 'One octave'], [2, 'Two octaves']])}<div class="ruds">${Object.entries(SHAPES).map(([k, n]) => { const id = scaleId(root, k, oct); return row(id, scaleAbc(id).match(/^T:([^,\n]+)/m)[1], n === 'Broken thirds' ? 'Up in skips, down in skips' : 'Hands together or apart'); })}</div>`);
    if (tab === 'own') render($('#shelf'), S().own.length ? h`<div class="ruds">${S().own.map((x) => h`<div class="ownrow">${row(x.id, x.title, x.by)}<button class="icon-btn" data-l="save" data-id="${x.id}" aria-label="Save ${x.title} as an ABC file">${icon('download')}</button><button class="icon-btn" data-l="edit" data-id="${x.id}" aria-label="Edit ${x.title}">${icon('edit')}</button></div>`)}</div>` : h`<p class="muted" style="margin:22px 0 12px">Music you add shows up here. Ostinato reads MusicXML, which MuseScore, Sibelius, Dorico and Finale can export, and ABC, which is what most folk tune sites use.</p><button class="btn primary" data-l="add">${icon('plus')}Add your own</button>`);
  }
  const titles = (l) => h`<ul class="setlist">${l.map(([t, c, g]) => h`<li><span>${t}</span><span class="muted">${c}${g ? `, ${g}` : ''}</span></li>`)}</ul>`;

  /** Reads and checks some ABC. Throws with a reason a person can act on. */
  async function check(abc) { if (!/^K:/m.test(abc)) throw new Error('No notes found. ABC starts with lines like X:1, T:Title and K:C, then the notes.'); const lib = await loadAbc(); let t; try { [t] = lib.parseOnly(abc); } catch { throw new Error('That couldn\'t be read as ABC.'); } const r = t && readTune(t, { repeats: false }); if (!r?.notes.length) throw new Error('No notes found. ABC starts with lines like X:1, T:Title and K:C, then the notes.'); return r; }
  function add(id = null, then = null) {
    const old = S().own.find((x) => x.id === id); const sh = sheet({ title: old ? 'Edit music' : 'Add your own music', className: 'wide', body: h`<form id="af">${old ? '' : h`<div class="row wrap"><button class="btn" type="button" data-f>${icon('upload')}Choose a file</button><span class="muted">.musicxml, .xml, .mxl or .abc</span></div>`}<label class="field"><span>${old ? 'ABC' : 'Or paste ABC'}</span><textarea name="abc" rows="10" class="mono" spellcheck="false" placeholder="X:1&#10;T:My tune&#10;M:4/4&#10;L:1/4&#10;K:G&#10;GABc | d2 B2 | c2 A2 | G4 |]">${old?.abc}</textarea></label><p id="amsg" role="status" class="muted">Only add music you have the right to copy. It stays in this browser.</p></form>`, foot: h`${old ? h`<button class="btn quiet push" type="button" data-x>Delete</button>` : ''}<button class="btn primary" form="af">${old ? 'Save' : 'Add to library'}</button>` });
    const ta = $('[name=abc]', sh.el); const say = (t, bad) => { const m = $('#amsg', sh.el); m.textContent = t; m.className = bad ? 'bad' : 'muted'; };
    const look = async () => { if (!ta.value.trim()) return null; try { const r = await check(ta.value); const n = r.bars.at(-1).n; say(`${field(ta.value, 'T') || 'Untitled'}: ${n} ${n === 1 ? 'bar' : 'bars'}, ${r.notes.length} notes.${r.uneven ? ' Some bars are different lengths in different voices, so check it before you practise.' : ''}`); return r; } catch (e) { say(e.message, true); return null; } }; let wait; ta.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(look, 350); });
    $('[data-f]', sh.el)?.addEventListener('click', async () => { const [f] = await pickFiles('.musicxml,.xml,.mxl,.abc,.txt'); if (!f) return; try { const b = new Uint8Array(await f.arrayBuffer()); const text = b[0] === 0x50 && b[1] === 0x4b ? await openMxl(b) : new TextDecoder(b[0] === 0xff ? 'utf-16le' : b[0] === 0xfe ? 'utf-16be' : 'utf-8').decode(b); ta.value = /<score-|<\?xml/.test(text) ? musicXmlToAbc(text) : text.replace(/\r\n?/g, '\n'); if (!field(ta.value, 'T') || field(ta.value, 'T') === 'Untitled') ta.value = ta.value.replace(/^T:.*\n/m, '').replace(/^(X:.*\n)?/, (x) => `${x || 'X:1\n'}T:${f.name.replace(/\.\w+$/, '')}\n`); look(); } catch (e) { say(e.message || 'That file couldn\'t be read.', true); } });
    $('[data-x]', sh.el)?.addEventListener('click', () => { store.update((s) => { s.own = s.own.filter((x) => x.id !== id); }, 'Delete music'); sh.close(); draw(); toast('Music deleted', { action: 'Undo', onAction: () => { store.undo(); draw(); } }); });
    $('form', sh.el).addEventListener('submit', async (e) => { e.preventDefault(); if (!await look()) { if (!ta.value.trim()) say('Paste some ABC or choose a file first.', true); return; } const o = { id: id || `own-${uid()}`, title: (field(ta.value, 'T') || 'Untitled').slice(0, 120), by: field(ta.value, 'C').slice(0, 80), abc: ta.value.trim() }; store.update((s) => { const i = s.own.findIndex((x) => x.id === o.id); if (i < 0) s.own.push(o); else s.own[i] = o; }); sh.close(); if (then) then(o); else if (id) draw(); else go(`play/${o.id}`); });
    if (old) look();
  }
  return { draw, add, input(e) { if (e.target.id !== 'lfind') return; find = e.target.value; const at = e.target.selectionStart; draw(); const i = $('#lfind'); i.focus(); i.setSelectionRange(at, at); }, click(e) {
    const t = e.target.closest('button'); if (!t) return; const d = t.dataset; if (d.l === 'add') add(); if (d.l === 'edit') add(d.id); if (d.l === 'save') { const o = S().own.find((x) => x.id === d.id); download(`${o.title}.abc`, o.abc, 'text/vnd.abc'); } if (d.seg === 'shelf') { tab = d.value; find = ''; draw(); } if (d.seg === 'oct') { oct = +d.value; draw(); } if (d.root) { root = d.root; draw(); } if (d.grade) { store.update((s) => { s.settings.grade = +d.grade; }); draw(); }
  } };
}
