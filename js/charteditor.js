// The page for putting a song's chart right: pick a bar on the staff, and press squares under it to add or take out notes. What a change does is in edit.js.
import { $, $$, h, render, icon, toast, segmented, promptSheet } from './ui.js';
import { TICKS } from './grid.js';
import { HOW, DIVS, RUNG, takeBar, keepBar, putBar, press, divideBeat, copyOf } from './edit.js';
import { VOICE_NAME, headOf } from './drumstaff.js';
import { drum } from './audio.js';

const COUNT = { 4: ['', 'e', '&', 'a'], 3: ['', 'trip', 'let'] }; const SAID = { 4: ['', ' e', ' and', ' a'], 3: ['', ', second of three', ', third of three'] }; const up = (s) => s.replace(/^./, (c) => c.toUpperCase());
/**
 * host: { chart(): the chart now, edits(): your changed bars, keep(edits): uses and saves them, show(bar): brings a bar into view, play(bar): plays it, stop(), playing(): is it, volume() }.
 */
export function createEditor(host) {
  let bar = 0; let loud = 'normal'; let clip = null; let past = []; let next = []; const now = () => takeBar(host.chart(), bar); const mine = () => host.chart().mine?.includes(bar);
  const span = () => { const c = host.chart(); return { from: c.bars[bar], to: c.bars[bar + 1] ?? c.bars[bar] + (c.per * 60) / c.bpm }; };
  const use = (edits) => { host.keep(edits); draw(); }; const change = (edits) => { past.push(host.edits()); if (past.length > 100) past.shift(); next = []; use(edits); };
  const write = (what) => change(putBar(host.edits(), keepBar(host.chart(), bar, what)));
  const step = (a, b) => { if (!a.length) return; b.push(host.edits()); use(a.pop()); };
  function pick(b) { host.stop(); bar = Math.max(0, Math.min(host.chart().bars.length - 1, b)); host.show(bar); draw(); }
  function pasteTo(l) { let edits = host.edits(); const c = host.chart(); for (const b of l) edits = putBar(edits, keepBar(c, b, copyOf({ notes: clip.notes, divs: clip.divs }))); change(edits); }

  const grid = () => {
    const c = host.chart(); const { notes, divs } = now(); const at = new Map(notes.map((n) => [`${n.voice}${n.tick}`, n])); const narrow = ($('#main')?.clientWidth || 900) < 640; const size = narrow ? (Math.max(...divs) > 6 ? 1 : 2) : c.per > 4 ? Math.ceil(c.per / 2) : c.per; const rows = []; for (let b = 0; b < c.per; b += size) rows.push(Array.from({ length: Math.min(size, c.per - b) }, (_, i) => b + i));
    return h`${rows.map((beats) => h`<div class="edg" style="--b:${size}"><div class="edr edh"><span></span>${beats.map((b) => h`<label><b>${b + 1}</b><select data-eb="${b}" aria-label="Beat ${b + 1} is written in">${(DIVS.some(([d]) => d === divs[b]) ? DIVS : [[divs[b], `${divs[b]} to a beat`], ...DIVS]).map(([d, name]) => h`<option value="${d}" ${d === divs[b] ? h`selected` : ''}>${name}</option>`)}</select></label>`)}</div>
      ${RUNG.map((v) => h`<div class="edr v-${v}"><span class="edn">${headOf(v)}${up(VOICE_NAME[v])}</span>${beats.map((b) => h`<span class="edb" style="--d:${divs[b]}">${Array.from({ length: divs[b] }, (_, i) => { const tick = b * TICKS + (i * TICKS) / divs[b]; const n = at.get(`${v}${tick}`); const how = !n ? '' : n.level >= 0.95 ? 'loud' : n.level < 0.45 ? 'soft' : 'on'; return h`<button class="edc ${how}" data-v="${v}" data-tick="${tick}" tabindex="${v === RUNG[0] && !tick ? 0 : -1}" aria-pressed="${!!n}" aria-label="${up(VOICE_NAME[v])}, beat ${b + 1}${SAID[divs[b]]?.[i] ?? (i ? `, part ${i + 1}` : '')}${n ? `, ${{ loud: 'accent', soft: 'soft', on: 'normal' }[how]}` : ''}"></button>`; })}</span>`)}</div>`)}
      <div class="edr edt" aria-hidden="true"><span></span>${beats.map((b) => h`<span class="edb" style="--d:${divs[b]}">${Array.from({ length: divs[b] }, (_, i) => h`<i>${i ? COUNT[divs[b]]?.[i] ?? i + 1 : b + 1}</i>`)}</span>`)}</div></div>`)}`;
  };
  const tools = () => { const n = host.chart().bars.length; const some = now().notes.length; return h`<div class="row wrap edbar"><button class="icon-btn" data-e="back" aria-label="The bar before" ${bar ? '' : h`disabled`}>${icon('left')}</button><label class="row">Bar <input type="number" id="ebar" min="1" max="${n}" value="${bar + 1}"> of ${n}</label><button class="icon-btn" data-e="on" aria-label="The next bar" ${bar < n - 1 ? '' : h`disabled`}>${icon('right')}</button>
      <button class="btn primary" data-e="play">${host.playing() ? h`${icon('stop')}Stop` : h`${icon('play')}Play this bar`}</button><span class="grow"></span><span class="row wrap"><span class="muted">New notes are</span>${segmented('eloud', loud, [['soft', 'Soft'], ['normal', 'Normal'], ['accent', 'Accent']])}</span></div>
      <div id="edgrid">${grid()}</div>
      <div class="row wrap edbar"><button class="btn small" data-e="copy" ${some ? '' : h`disabled`}>Copy this bar</button><button class="btn small" data-e="paste" ${clip ? '' : h`disabled`}>Paste here</button><button class="btn small" data-e="many" ${clip ? '' : h`disabled`}>Paste to several bars</button><button class="btn small" data-e="clear" ${some ? '' : h`disabled`}>Clear this bar</button>${mine() ? h`<button class="btn small" data-e="heard">Put this bar back as it was heard</button>` : ''}</div>`; };
  function draw() { const el = $('#edtools'); if (!el) return; const f = document.activeElement?.closest?.('#edtools') ? document.activeElement : null; const keep = f?.dataset.tick !== undefined ? `[data-v="${f.dataset.v}"][data-tick="${f.dataset.tick}"]` : f?.dataset.eb ? `[data-eb="${f.dataset.eb}"]` : f?.dataset.e ? `[data-e="${f.dataset.e}"]` : f?.dataset.value ? `[data-seg=eloud][data-value=${f.dataset.value}]` : f?.id ? `#${f.id}` : null; render(el, tools()); if (keep) { const g = $(keep, el); if (g && g.dataset.tick !== undefined) rove(g); g?.focus({ preventScroll: true }); } for (const [k, l] of [['undo', past], ['redo', next]]) { const b = $(`[data-e=${k}]`); if (b) b.disabled = !l.length; } }
  const rove = (to) => { $$('.edc[tabindex="0"]').forEach((b) => { b.tabIndex = -1; }); to.tabIndex = 0; };
  let lit = -1;
  return {
    get bar() { return bar; }, draw, pick,
    /** Forgets what can be undone, for another song. */
    fresh(b = 0) { bar = b; past = []; next = []; clip = null; },
    clamp() { bar = Math.max(0, Math.min(host.chart().bars.length - 1, bar)); },
    buttons: () => h`<button class="btn small" data-e="undo" ${past.length ? '' : h`disabled`}>Undo</button><button class="btn small" data-e="redo" ${next.length ? '' : h`disabled`}>Redo</button><button class="btn small primary" data-e="done">Done</button>`,
    /** Lights the squares being played. */
    light(p) { const { from, to } = span(); const x = p < from || p >= to ? -1 : Math.floor(((p - from) / (to - from)) * host.chart().per * TICKS); if (x === lit) return; lit = x; let at = -1; $$('#edgrid .edc').forEach((b) => { const t = +b.dataset.tick; if (t <= x && t > at) at = t; }); $$('#edgrid .edc').forEach((b) => b.classList.toggle('now', x >= 0 && +b.dataset.tick === at)); },
    click(t) {
      const d = t.dataset; if (d.seg === 'eloud') { loud = d.value; draw(); return true; }
      if (d.tick !== undefined) { const had = now().notes.length; const what = press(now(), d.v, +d.tick, HOW[loud]); rove(t); if (what.notes.length >= had && !host.playing()) drum(d.v, HOW[loud] * host.volume()); write(what); return true; }
      const act = { back: () => pick(bar - 1), on: () => pick(bar + 1), play: () => (host.playing() ? host.stop() : host.play(bar)), undo: () => step(past, next), redo: () => step(next, past), copy: () => { clip = copyOf(now()); draw(); toast(`Bar ${bar + 1} copied`); }, paste: () => pasteTo([bar]), clear: () => write({ ...now(), notes: [] }), heard: () => change(putBar(host.edits(), null, span())), many }[d.e]; if (!act) return false; act(); return true;
    },
    change(t) { if (t.id === 'ebar') { pick((Math.round(+t.value) || 1) - 1); return true; } if (t.dataset.eb) { write(divideBeat(now(), +t.dataset.eb, +t.value)); return true; } return false; },
    key(e) { const t = e.target.closest?.('.edc'); if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { step(e.shiftKey ? next : past, e.shiftKey ? past : next); return true; } if (!t) return false; const row = $$(`.edc[data-v="${t.dataset.v}"]`); const i = row.indexOf(t); const col = [...new Set($$('#edgrid .edc').map((b) => b.dataset.v))]; const to = { ArrowLeft: row[i - 1], ArrowRight: row[i + 1], Home: row[0], End: row.at(-1), ArrowUp: $(`.edc[data-v="${col[col.indexOf(t.dataset.v) - 1]}"][data-tick="${t.dataset.tick}"]`), ArrowDown: $(`.edc[data-v="${col[col.indexOf(t.dataset.v) + 1]}"][data-tick="${t.dataset.tick}"]`) }[e.key]; if (!/^(Arrow|Home|End)/.test(e.key)) return false; if (to) { rove(to); to.focus(); } return true; },
  };
  async function many() { const n = host.chart().bars.length; const v = await promptSheet({ title: 'Paste to several bars', label: `Bars, such as 5-8 or 5, 7, 9. The song has ${n}.`, value: `${bar + 1}-${Math.min(n, bar + 4)}` }); if (!v) return; const l = barsIn(v, n); if (!l.length) { toast('Type bar numbers, such as 5-8.'); return; } pasteTo(l); toast(`Pasted to ${l.length} ${l.length === 1 ? 'bar' : 'bars'}`); }
}
/** "5-8, 12" as bar numbers counted from 0. */
export function barsIn(text, n) { const out = new Set(); for (const w of text.split(/[,;\s]+(?![-–])/).filter(Boolean)) { const m = /^(\d+)\s*(?:[-–]|to)?\s*(\d+)?$/.exec(w); if (!m) continue; const a = +m[1]; const b = m[2] ? +m[2] : a; for (let i = Math.min(a, b); i <= Math.max(a, b) && i <= n; i++) if (i > 0) out.add(i - 1); } return [...out].sort((a, b) => a - b); }
