#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright"]
# ///
"""Check, in a real browser, that nothing on the investigation note wraps by itself (Issue #297).

Every synopsis / scribble line of the note (the stage's wording in stage/notes.ts and the engine's stock lines, both
read through src/data/investigationNotes.ts) is one handwritten line and the CSS keeps it on one
line (white-space: nowrap). This script measures each of them with the real fonts and the real paper (the paper is a
fixed 340x620, so the result does not depend on the screen), in Japanese and English, and fails when

  - a line is wider than the ruled area,
  - any stage of the table (start / none / one per person of the story, with and without last-night lines) overflows the one sheet or
    makes the page scroll at 360x640, 390x844, 768x1024 or 1280x720,
  - a line starts with a closing mark / small kana (kinsoku),
  - the end-of-night memo, rendered for real with the two memo lines of #325 (a hypothesis and an anomaly's one-liner),
    overflows the sheet or the ruled area at any stage, in either language, or a memo line is missing from it,
  - a stamp collides with the night number, the title or the first sketch frame (CALLED OFF at its longest).
  - the memo scribble of #325 (an anomaly's one-liner with its `memo_image`) is not exactly where it should be: every
    ledger scribble is rendered with the longest one-liner at the worst stage (6 synopsis lines: the longest a night with a scribble shows, #520; the widest scribble under them),
    and the squarest (largest) one at every stage / size / language; it must load, stay inside the ruled sheet, clear the
    number box, the last synopsis line and every scribble line, be hidden from assistive technology (empty alt,
    aria-hidden), be lazy, and a file that cannot be loaded must leave the words alone with no broken image;
    each file's transparent margin must be trimmed (a drawing lost in a wide margin is drawn too small).
  - a synopsis / scribble line sits off its ruled line: at either end of the line (a scribble is turned) the letters' base
    must be within RULE_BELOW_MAX below .. RULE_ABOVE_MAX above its rule, so the rules never run through the memo.

Usage: start the dev server (`npm run dev`), then `npm run check:note-wrap` (add `-- --all-sketches` to sweep every drawing at the longest sheets, slow) (URL: NOTE_URL, default
http://127.0.0.1:5173; Chromium: CHROME or the Playwright default). Exit code 1 on any problem.
"""
import json
import os
import re
import sys
import urllib.request

from playwright.sync_api import sync_playwright

from ledger_files import ledger_memos
from stage_config import FINAL_FLAG, PERSON_FLAGS, SAVE_KEY, STEP_FLAGS, STORY, flags_through

ALL_SKETCHES = "--all-sketches" in sys.argv
sys.stdout.reconfigure(line_buffering=True)  # progress shows while the long sweeps run
URL = os.environ.get("NOTE_URL", "http://127.0.0.1:5173")
CHROME = os.environ.get("CHROME")
BAD_START = re.compile(r"^[、。，．,.!?？」』）)ー…っゃゅょ]")


def seed(save):
    return f"localStorage.setItem({json.dumps(SAVE_KEY)}, {json.dumps(json.dumps(save))})"


def base(**over):
    s = {"v": 1, "foundTotal": 0, "foundIds": [], "loops": 0, "flags": {}, "usedLines": {},
         "usedChatter": [], "pendingStories": []}
    s.update(over)
    return s


# A hand-ruled frame follows its box through a ResizeObserver: after anything that resizes a box it is right within a
# frame or two. What resizes a box is mostly a webfont (the language classes switch between Caveat and the Japanese
# fonts): the text is first laid out with the fallback font and the box changes again when the real font arrives, so
# "the frames fit right now" can be true before the font and false a moment after. Settle in order, by conditions and
# never by a fixed time: two frames (layout done, the fonts the new classes need are requested), the fonts loaded,
# two more frames (the observer has seen the final size), then every frame is four edges at the size of its box. A
# frame that still does not fit after 3 s is reported by settle() as "frames did not settle" (a failure, never a silent
# pass). The fit rule in fit() (four edges, size within 1 px of the box) is the same one LAYOUT applies to every frame
# below (which also checks aria-hidden and gives the detailed message): keep the two in step.
SETTLE = """async () => {
  const frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
  await frames()
  await document.fonts.ready
  await frames()
  const fit = () => [...document.querySelectorAll('.note-hand-frame')].every(fr => {
    const b = fr.parentElement
    return fr.querySelectorAll('polygon').length === 4 && Math.abs(fr.getAttribute('width') - b.offsetWidth) <= 1 && Math.abs(fr.getAttribute('height') - b.offsetHeight) <= 1
  })
  const until = performance.now() + 3000
  while (!fit() && performance.now() < until) await frames()
  return fit()
}"""


def settle(page, problems=None, label=""):
    """Wait (by condition, up to 3 s) until every hand-ruled frame fits its box; a frame that never does is a failure."""
    if not page.evaluate(SETTLE) and problems is not None:
        problems.append(f"{label}: frames did not settle within 3 s")


def open_note(browser, save, locale=None):
    page = browser.new_page(viewport={"width": 390, "height": 844}, locale=locale)
    page.add_init_script(seed(save))
    page.goto(URL, wait_until="domcontentloaded")
    page.click(".start-deck button.start-key")
    page.wait_for_selector(".note-paper")
    settle(page)  # the checks that follow call settle() again with a label and report a frame that never fits
    return page


MEMOS = ledger_memos()
if not MEMOS:
    sys.exit("no memo found in the ledger (stage/anomalies.yaml + src/engine/anomalies.yaml)")

MEASURE = """
async ([lang, kind, memos]) => {
  const d = await import('/src/data/investigationNotes.ts')
  const screen = document.querySelector('.note-screen')
  screen.classList.remove('note-ja', 'note-en'); screen.classList.add('note-' + lang)
  await document.fonts.ready
  let host = document.querySelector(kind === 'syn' ? '.note-syn' : '.note-scrib')
  // A stage without scribbles has no scribble block: measure in a temporary one.
  if (!host) { host = document.createElement('div'); host.className = 'note-scrib note-hw'; document.querySelector('.note-notes').appendChild(host) }
  const avail = document.querySelector('.note-notes').clientWidth - (kind === 'scrib' ? 4 : 0)
  const lines = []
  const take = (where, pairs) => pairs.forEach(p => { if (p[lang]) lines.push([where, p[lang]]) })
  if (kind === 'syn') {
    for (const [k, s] of Object.entries(d.STAGES)) take('stage ' + k, s.lines)
    for (const [k, o] of Object.entries(d.OUTCOMES)) take('outcome ' + k, o.lines)
    take('last night', Object.values(d.LAST_NIGHT))
    // the memo lines (#325): the hypotheses and every one-liner of the anomaly ledger
    take('memo flag', Object.values(d.MEMO_FLAG_TEXT))
    // every `memo` of the merged ledger (stage + engine, #501 P4), read by the script (planned and non-image entries too: the game's
    // virtual module only holds the produced image ones), so the whole 374 are measured against the ruled line
    for (const m of memos) if (m[lang]) lines.push(['ledger memo ' + m.id, m[lang]])
  } else {
    for (const [k, s] of Object.entries(d.STAGES)) take('scrib stage ' + k, s.scrib)
    for (const [k, o] of Object.entries(d.OUTCOMES)) take('scrib outcome ' + k, o.scrib || [])
  }
  const out = []
  for (const [where, text] of lines) {
    const p = document.createElement('p'); const span = document.createElement('span')
    span.textContent = text; p.appendChild(span); host.appendChild(p)
    out.push({ where, text, width: span.offsetWidth, rows: Math.round(p.offsetHeight / parseFloat(getComputedStyle(p).lineHeight)), avail })
    p.remove()
  }
  return out
}
"""

STAMPS = """
async (lang) => {
  const d = await import('/src/data/investigationNotes.ts')
  const screen = document.querySelector('.note-screen')
  screen.classList.remove('note-ja', 'note-en'); screen.classList.add('note-' + lang)
  await document.fonts.ready
  const L = d.LABELS
  document.querySelector('.note-night').textContent = L.night(30)[lang]
  const res = []
  for (const big of [L.stampDawn, L.stampWithdraw]) {
    const box = document.querySelector('.note-stamps')
    box.innerHTML = ''
    for (const [txt, isBig] of [[L.stampAfter[lang], false], [big[lang], true]]) {
      const s = document.createElement('span'); s.className = 'note-stamp' + (isBig ? ' note-big' : ''); s.textContent = txt; box.appendChild(s)
    }
    document.querySelector('.note-screen').classList.add('note-after')
    document.querySelector('.note-screen').classList.remove('note-before')
    const stamps = [...box.children].map(e => e.getBoundingClientRect())
    const others = { night: '.note-night', title: '.note-hdr h1', frame1: '.note-slot img' }
    for (const [n, sel] of Object.entries(others)) {
      const r = document.querySelector(sel).getBoundingClientRect()
      for (const [i, s] of stamps.entries()) {
        const w = Math.min(s.right, r.right) - Math.max(s.left, r.left)
        const h = Math.min(s.bottom, r.bottom) - Math.max(s.top, r.top)
        if (w > -3 && h > -3) res.push(`${big[lang]} stamp#${i} is closer than 3px to ${n} (${w.toFixed(1)}x${h.toFixed(1)} px)`)
      }
    }
    const gap = document.querySelector('.note-btn').getBoundingClientRect().top - document.querySelector('.note-form').getBoundingClientRect().bottom
    if (gap < 8) res.push(`after a night: the form is only ${gap.toFixed(1)}px above the key (need 8)`)
    document.querySelector('.note-screen').classList.remove('note-after')
    document.querySelector('.note-screen').classList.add('note-before')
    const paper = document.querySelector('.note-paper').getBoundingClientRect()
    for (const s of stamps) if (s.right > paper.right - 4) res.push(`${big[lang]} stamp leaves the paper`)
  }
  return res
}
"""


ROT = """
async () => {
  const d = await import('/src/data/noteTilt.ts')
  const box = document.querySelector('.note-stamps')
  if (!box.querySelector('.note-big')) { const s = document.createElement('span'); s.className = 'note-stamp note-big'; s.textContent = 'X'; box.appendChild(s) }
  const ang = el => { const m = new DOMMatrix(getComputedStyle(el).transform); return Math.atan2(m.b, m.a) * 180 / Math.PI }
  const tapeM = new DOMMatrix(getComputedStyle(document.querySelector('.note-paper'), '::before').transform)
  const labels = [...document.querySelectorAll('.note-slot-l')]
  const el = { tape: null, night: document.querySelector('.note-night'), stamp: box.querySelector('.note-stamp:not(.note-big)'), stampBig: box.querySelector('.note-big'),
    tag: document.querySelector('.note-slot-new'), scrib0: document.querySelectorAll('.note-scrib p')[0], scrib1: document.querySelectorAll('.note-scrib p')[1], scrib2: document.querySelectorAll('.note-scrib p')[2], action: document.querySelector('.note-btn'), label0: labels[0], label1: labels[1], label2: labels[2], label3: labels[3] }
  const got = {}
  for (const [k, e] of Object.entries(el)) if (e || !k.startsWith('scrib')) got[k] = k === 'tape' ? Math.atan2(tapeM.b, tapeM.a) * 180 / Math.PI : (e ? ang(e) : null)
  const res = []
  for (const [k, v] of Object.entries(got)) {
    if (v === null) { res.push('no element for tilt ' + k); continue }
    if (Math.abs(v - d.TILT_BY_NAME[k]) > 0.05) res.push(`${k} is tilted ${v.toFixed(2)} deg on the page, the table says ${d.TILT_BY_NAME[k]}`)
  }
  for (const [a, b] of d.NEIGHBOURS) if (got[a] !== null && got[b] !== null && Math.abs(got[a] - got[b]) < d.MIN_NEIGHBOUR_GAP) res.push(`neighbours ${a} and ${b} tilt alike (${got[a].toFixed(2)} / ${got[b].toFixed(2)})`)
  const names = Object.keys(got)
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (Math.abs(got[names[i]] - got[names[j]]) < d.MIN_ANY_GAP) res.push(`${names[i]} and ${names[j]} tilt alike`)
  return res
}
"""

FRAMEPX = """
async (urls) => {
  // A found person's frame must show the same paper as an unfound one: no fill behind the drawing. Sample the empty
  // corners inside each sketch frame (transparent = paper shows through).
  const res = []
  for (const n of urls) {
    const img = new Image(); img.src = n; await img.decode()
    const c = document.createElement('canvas'); c.width = c.height = 136
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 136, 136)
    for (const [x, y] of [[12, 14], [120, 12], [122, 120], [14, 120]]) {
      const [r, gr, b, a] = g.getImageData(x, y, 1, 1).data
      if (a > 8) res.push(`${n}: the frame has a ${a > 250 ? 'solid' : 'partial'} fill at (${x},${y}) rgb(${r},${gr},${b}) a=${a}; it must be transparent paper`)
    }
  }
  // The red "found" tag keeps 3px or more from every frame (the sketches) and every stamp, as on an after-night page.
  const screen = document.querySelector('.note-screen')
  screen.classList.add('note-after'); screen.classList.remove('note-before')
  const tag = document.querySelector('.note-slot-new')
  if (tag) {
    const tr = tag.getBoundingClientRect()
    const gapTo = r => Math.max(r.left - tr.right, tr.left - r.right, r.top - tr.bottom, tr.top - r.bottom)
    for (const img of document.querySelectorAll('.note-slot img')) if (gapTo(img.getBoundingClientRect()) < 3) res.push('the "found" tag is closer than 3px to a sketch frame')
    for (const st of document.querySelectorAll('.note-stamp')) if (gapTo(st.getBoundingClientRect()) < 3) res.push('the "found" tag is closer than 3px to a stamp')
  }
  screen.classList.remove('note-after'); screen.classList.add('note-before')
  return res
}
"""

LAYOUT = """
async () => {
  const T = await import('/src/data/noteTilt.ts')
  // each scribble line is turned by itself: its extent is the union of the lines' (rotated) boxes
  const scribBox = () => { const ps = [...document.querySelectorAll('.note-scrib p')].map(p => p.getBoundingClientRect()); return ps.length ? { top: Math.min(...ps.map(b => b.top)), bottom: Math.max(...ps.map(b => b.bottom)), left: Math.min(...ps.map(b => b.left)), right: Math.max(...ps.map(b => b.right)) } : null }
  const r = s => document.querySelector(s).getBoundingClientRect()
  const res = []
  const gap = r('.note-btn').top - r('.note-form').bottom
  if (gap < 8) res.push(`the form is only ${gap.toFixed(1)}px above the key (need 8)`)
  // The handwritten action at the bottom: its circle and arrow stay on the paper and 3px or more from the form and
  // from each other's neighbours (the tap area is the whole button, 44px or more in both directions).
  const actPaper = document.querySelector('.note-paper').getBoundingClientRect()
  const act = document.querySelector('.note-btn')
  const ar = act.getBoundingClientRect(), form = r('.note-form')
  const scale = actPaper.width / 340
  // logical size (before the small tilt and the paper's fit scale): the rotated bounding box would read about 5px too big
  if (act.offsetHeight < 43.5 || act.offsetWidth < 43.5) res.push(`the action's tap area is only ${act.offsetWidth}x${act.offsetHeight} (need 44x44)`)
  if (act.tagName !== 'BUTTON' || act.getAttribute('aria-label') !== act.textContent) res.push('the action is not a <button> named by its words')
  const parts = [...act.querySelectorAll('.note-act-ring, .note-act-arrow, .note-act-text')]
  if (parts.length !== 3) res.push('the action lacks words, circle or arrow')
  for (const el of act.querySelectorAll('svg')) if (el.getAttribute('aria-hidden') !== 'true') res.push('an action stroke is not aria-hidden')
  for (const el of parts) {
    const b = el.getBoundingClientRect()
    if (b.left < actPaper.left + 2 || b.right > actPaper.right - 2 || b.bottom > actPaper.bottom - 2) res.push(`the action's ${el.getAttribute('class')} leaves the paper`)
    const gap = (b.top - form.bottom) / scale
    if (gap < 3) res.push(`the action's ${el.getAttribute('class')} is only ${gap.toFixed(1)}px below the number box (need 3)`)
    const scEl = scribBox() // absent on stages without a scribble
    if (scEl && (b.top - scEl.bottom) / scale < 3) res.push(`the action's ${el.getAttribute('class')} is closer than 3px to the scribble`)
  }
  // The scribble is turned line by line, glyphs and all: no element inside a line carries its own offset, and the
  // baseline through each line's letters leans by the angle of the table (a row of upright letters stepped along a
  // slope would read as a slope here, but not as a turned glyph: the line's own transform must carry the angle).
  document.querySelectorAll('.note-scrib p').forEach((p, i) => {
    if (p.children.length) res.push('a scribble line has child elements (per-letter offsets)')
    const m = new DOMMatrix(getComputedStyle(p).transform), turn = Math.atan2(m.b, m.a) * 180 / Math.PI
    if (Math.abs(turn - T.TILT.scrib[i]) > 0.05) res.push(`scribble line ${i} is turned ${turn.toFixed(2)} deg, the table says ${T.TILT.scrib[i]}`)
    for (let el = p.parentElement; el && !el.classList.contains('note-paper'); el = el.parentElement) if (getComputedStyle(el).transform !== 'none') res.push(`${el.className} above a scribble line carries a transform of its own`)
    const tn = p.firstChild, pts = []
    for (let k = 0; k < tn.length; k++) { const rg = document.createRange(); rg.setStart(tn, k); rg.setEnd(tn, k + 1); const b = rg.getBoundingClientRect(); if (b.width > 0) pts.push([(b.left + b.right) / 2, (b.top + b.bottom) / 2]) }
    const n = pts.length, mx = pts.reduce((a, q) => a + q[0], 0) / n, my = pts.reduce((a, q) => a + q[1], 0) / n
    let sxy = 0, sxx = 0; for (const q of pts) { sxy += (q[0] - mx) * (q[1] - my); sxx += (q[0] - mx) ** 2 }
    const slope = Math.atan2(sxy, sxx) * 180 / Math.PI
    if (n > 4 && Math.abs(slope - T.TILT.scrib[i]) > 0.6) res.push(`scribble line ${i}: the letters sit on a ${slope.toFixed(2)} deg slope, the line is turned ${T.TILT.scrib[i]} deg`)
  })
  const rows = [...document.querySelectorAll('.note-form .note-fr')].map(e => e.offsetHeight)
  if (new Set(rows).size > 1) res.push(`form rows differ in height: ${rows}`)
  const tag = document.querySelector('.note-slot-new')
  if (tag) {
    const tr = tag.getBoundingClientRect()
    const slots = [...document.querySelectorAll('.note-slot')].map(e => e.getBoundingClientRect())
    const own = tag.parentElement.getBoundingClientRect()
    for (const s of slots) if (s !== own && s.left !== own.left && Math.min(tr.right, s.right) - Math.max(tr.left, s.left) > 0 && Math.min(tr.bottom, s.bottom) - Math.max(tr.top, s.top) > 0) res.push('the "found" tag overlaps the neighbouring frame')
  }
  // Every hand-ruled frame is four separate edges, sized to its box, and hidden from assistive technology.
  // (The same fit rule is SETTLE's fit() at the top of this file: keep the two in step.)
  for (const fr of document.querySelectorAll('.note-hand-frame')) {
    const box = fr.parentElement
    if (fr.querySelectorAll('polygon').length !== 4) res.push('a hand-ruled frame does not have four edges')
    if (Math.abs(fr.getAttribute('width') - box.offsetWidth) > 1 || Math.abs(fr.getAttribute('height') - box.offsetHeight) > 1) res.push(`a hand-ruled frame does not fit its box (svg ${fr.getAttribute('width')}x${fr.getAttribute('height')}, box ${box.offsetWidth}x${box.offsetHeight}, ${box.className})`)
    if (fr.getAttribute('aria-hidden') !== 'true') res.push('a hand-ruled frame is not aria-hidden')
  }
  // Scribbles continue right under the last synopsis line (on the next rule) and stay inside the ruled sheet.
  const notes = document.querySelector('.note-notes'), syn = document.querySelector('.note-syn'), sc = document.querySelector('.note-scrib')
  const synBottom = syn.offsetTop + syn.offsetHeight
  const gapAbove = sc ? sc.offsetTop - synBottom : 0
  // A scribble is a separate jotting: exactly one rule pitch below the synopsis (--note-rule, 22px; +-1 for rounding), so its
  // lines stay in phase with the rules (RULEFIT).
  const pitch = parseFloat(getComputedStyle(notes).getPropertyValue('--note-rule'))
  if (!(pitch > 0)) res.push('--note-rule is not set on .note-notes (the rule pitch is read from it)')
  else if (sc && Math.abs(gapAbove - pitch) > 1) res.push(`the scribble starts ${gapAbove}px below the last synopsis line (want the rule pitch, ${pitch}px)`)
  const lastSyn = syn.querySelector('p:last-child').getBoundingClientRect()
  const clear = scribBox() ? scribBox().top - lastSyn.bottom : 99
  if (clear < 8) res.push(`the tilted scribble is only ${clear.toFixed(1)}px below the last synopsis line (need 8)`)
  for (const fl of document.querySelectorAll('.note-fl')) if (fl.scrollWidth > fl.clientWidth + 1) res.push(`form label "${fl.textContent}" does not fit its column`)
  const nr = notes.getBoundingClientRect(), fr = r('.note-form')
  const sr = scribBox() ? scribBox() : syn.getBoundingClientRect() // no scribble: the synopsis itself must stay on the sheet
  const who = scribBox() ? 'the tilted scribble' : 'the synopsis'
  if (sr.bottom > nr.bottom || sr.top < nr.top) res.push(`${who} leaves the ruled sheet`)
  if (fr.top - sr.bottom < 10) res.push(`${who} is only ${(fr.top - sr.bottom).toFixed(1)}px above the number box (need 10)`)
  // One sheet: nothing inside the paper overflows it, and the page itself never scrolls.
  const paper = r('.note-paper')
  for (const sel of ['.note-hdr', '.note-stamps', '.note-board', '.note-notes', '.note-form', '.note-btn']) {
    const b = r(sel)
    if (b.left < paper.left - 1 || b.right > paper.right + 1 || b.top < paper.top - 1 || b.bottom > paper.bottom + 1) res.push(`${sel} leaves the paper`)
  }
  const de = document.documentElement
  if (de.scrollHeight > innerHeight + 1 || de.scrollWidth > innerWidth + 1) res.push(`the page scrolls (${de.scrollWidth}x${de.scrollHeight} in ${innerWidth}x${innerHeight})`)
  return res
}
"""


FOCUS = """
() => {
  // Keyboard focus draws a second hand-drawn loop around the circled words: it must exist and be visible, stay inside
  // the paper (not touching its bottom edge) and clear of the arrow.
  const res = []
  const ring = document.querySelector('.note-btn .note-act-focus')
  if (!ring) return ['the action has no focus loop']
  if (getComputedStyle(ring).opacity !== '1') res.push('the focus loop is not shown while the action has keyboard focus')
  const path = ring.querySelector('path').getBoundingClientRect(), paper = document.querySelector('.note-paper').getBoundingClientRect()
  const arrow = document.querySelector('.note-act-arrow').getBoundingClientRect()
  if (path.left < paper.left + 2 || path.right > paper.right - 2 || path.bottom > paper.bottom - 2) res.push(`the focus loop touches or leaves the paper (bottom gap ${(paper.bottom - path.bottom).toFixed(1)}px)`)
  if (path.right > arrow.left - 1) res.push('the focus loop runs into the arrow')
  return res
}
"""

AFTER = """
async ([over, shiftIn, lang, main, sketch]) => {
  let shift = shiftIn
  // Render the end-of-night note for real (the same React component and view builder the game uses) in place of the
  // title, so the memo lines sit on the paper exactly as they will in play. React comes from the dev server's own
  // pre-bundled copies (the URLs the app's entry module imports).
  const url = re => main.match(re)[1]
  const rd = (await import(url(/"(\\/node_modules\\/\\.vite\\/deps\\/react-dom_client\\.js[^"]*)"/))).default
  const R = (await import(url(/"(\\/node_modules\\/\\.vite\\/deps\\/react\\.js[^"]*)"/))).default
  await import('/src/index.css')
  await import('/src/styles/retro.css') // the Caveat @font-face of the English hand lives here: without it the baselines measured are a fallback font's
  const { emptySave } = await import('/src/utils/saveData.ts')
  const { buildNote } = await import('/src/utils/investigationNote.ts')
  const { InvestigationNote } = await import('/src/components/InvestigationNote.tsx')
  const { shareItems } = await import('/src/utils/shareFound.ts')
  const { ANOMALY_LEDGER } = await import('/src/data/anomalyLedger.ts')
  // '@ledger3' = the first three picture anomalies of the ledger: the result then carries the share key of #455
  if (shift.foundIds && shift.foundIds[0] === '@ledger3') shift = { ...shift, foundIds: ANOMALY_LEDGER.slice(0, 3).map(e => e.id) }
  const save = { ...emptySave(), ...over }
  const view = buildNote({ mode: 'after', save, shift }, lang)
  if (sketch) view.sketch = '/note-sketches/' + sketch // the longest one-liner with this drawing (the pair is the worst case)
  document.querySelectorAll('.note-screen').forEach(e => e.remove())
  const host = document.createElement('div'); document.body.appendChild(host)
  rd.createRoot(host).render(R.createElement(InvestigationNote, { view, onAction() {}, shareItems: shareItems(shift.foundIds) }))
  await new Promise(r => setTimeout(r, 200))
  await Promise.all([...document.fonts].map(f => f.load().catch(() => null)))
  await document.fonts.ready
  // the scribble is lazy: wait until it has loaded (or failed) before anything is measured
  for (let i = 0; i < 100; i++) {
    const im = document.querySelector('.note-sketch')
    if (!im || im.complete) break
    await new Promise(r => setTimeout(r, 50))
  }
  return view.lines.map(l => l.text)
}
"""

SHARE = """
() => {
  // The share key of #455 (the result with picture anomalies found): it never changes the paper (its size is the fit
  // formula of InvestigationNote, as before the key existed), it is a real tap target inside the screen, it stays off the
  // circled action, the number box and the ruled notes, and the sheet it opens fits the screen (a low landscape one too).
  const res = []
  const key = document.querySelector('.share-open')
  if (!key) return ['the result with picture anomalies has no share key']
  const R = e => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom } }
  const hit = (a, b) => !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t)
  const k = R(key)
  if (getComputedStyle(key).display === 'none') res.push('the share key is not displayed')
  if (k.b - k.t < 44 || k.r - k.l < 44) res.push(`the share key is smaller than 44px (${(k.r - k.l).toFixed(0)}x${(k.b - k.t).toFixed(0)})`)
  if (k.l < 0 || k.t < 0 || k.r > innerWidth || k.b > innerHeight) res.push('the share key leaves the screen')
  for (const sel of ['.note-btn', '.note-form', '.note-notes', '.note-stamps', '.note-board', '.note-hdr'])
    if (hit(k, R(document.querySelector(sel)))) res.push(`the share key covers ${sel}`)
  const screen = document.querySelector('.note-screen'), cs = getComputedStyle(screen)
  const padW = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), padH = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
  const want = 340 * Math.max(0.1, Math.min((innerWidth - padW - 12) / 340, (innerHeight - padH - 12) / 620))
  const got = document.querySelector('.note-paper').getBoundingClientRect().width
  if (Math.abs(got - want) > 0.5) res.push(`the paper is ${got.toFixed(2)}px wide, the fit formula says ${want.toFixed(2)}px (the share key must not change it)`)
  if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight + 1) res.push('the page scrolls with the share key')
  return res
}
"""

SKETCH = """
() => {
  // The memo scribble (#325): on the sheet, clear of the text around it, decorative, lazy. Rotated boxes (the real ones)
  // are measured, in px of the 340px paper (the fit scale divided out).
  const res = []
  const sc = document.querySelector('.note-paper').getBoundingClientRect().width / 340
  const img = document.querySelector('.note-sketch')
  if (!img) return ['the memo scribble is not on the sheet']
  if (!img.complete || img.naturalWidth === 0) return ['the memo scribble did not load']
  if (img.getAttribute('alt') !== '' || img.getAttribute('aria-hidden') !== 'true') res.push('the memo scribble is not hidden from assistive technology (alt="" and aria-hidden)')
  if (img.getAttribute('loading') !== 'lazy') res.push('the memo scribble is not lazy (it must be fetched only when shown)')
  if (document.querySelectorAll('.note-sketch').length !== 1) res.push('more than one memo scribble on the sheet')
  if (img.parentElement.className !== 'note-bay') res.push('the memo scribble is not in the bay beside the scribbles')
  const R = b => ({ l: b.left / sc, r: b.right / sc, t: b.top / sc, b: b.bottom / sc })
  const ib = R(img.getBoundingClientRect()), notes = R(document.querySelector('.note-notes').getBoundingClientRect())
  const form = R(document.querySelector('.note-form').getBoundingClientRect())
  const paper = R(document.querySelector('.note-paper').getBoundingClientRect())
  if (ib.r > notes.r + 0.5 || ib.l < notes.l) res.push(`the memo scribble leaves the ruled sheet sideways (${ib.l.toFixed(1)}..${ib.r.toFixed(1)} of ${notes.l.toFixed(1)}..${notes.r.toFixed(1)})`)
  if (ib.b > notes.b + 0.5) res.push(`the memo scribble leaves the ruled sheet at the bottom (${ib.b.toFixed(1)} > ${notes.b.toFixed(1)})`)
  if (form.t - ib.b < 6) res.push(`the memo scribble is only ${(form.t - ib.b).toFixed(1)}px above the number box (need 6)`)
  if (ib.l < paper.l || ib.r > paper.r || ib.t < paper.t || ib.b > paper.b) res.push('the memo scribble leaves the paper')
  const apart = (a, b, m) => a.r + m <= b.l || b.r + m <= a.l || a.b + m <= b.t || b.b + m <= a.t
  const textBox = p => { const r = document.createRange(); r.selectNodeContents(p); return R(r.getBoundingClientRect()) }
  const syn = [...document.querySelectorAll('.note-syn p')]
  const last = textBox(syn[syn.length - 1])
  if (ib.t - last.b < 1) res.push(`the memo scribble touches the last synopsis line (${(ib.t - last.b).toFixed(1)}px below it, need 1)`)
  for (const p of syn) if (!apart(ib, textBox(p), 2)) res.push('the memo scribble overlaps a synopsis line: ' + p.textContent)
  for (const p of document.querySelectorAll('.note-scrib p')) {
    // the scribble line is a turned line: its text box (Range) is the turned glyph run, so the gap is a real one
    if (!apart(ib, R(p.getBoundingClientRect()), 3)) res.push('the memo scribble is closer than 3px to a handwritten scribble line: ' + p.textContent)
  }
  for (const sel of ['.note-btn', '.note-stamps', '.note-board']) if (!apart(ib, R(document.querySelector(sel).getBoundingClientRect()), 3)) res.push(`the memo scribble is closer than 3px to ${sel}`)
  const m = new DOMMatrix(getComputedStyle(img).transform), turn = Math.atan2(m.b, m.a) * 180 / Math.PI
  if (Math.abs(turn) < 0.5 || Math.abs(turn) > 4) res.push(`the memo scribble is turned ${turn.toFixed(2)} deg (the hand-made range is 0.5..4)`)
  return res
}
"""

RULEFIT = """
([lo, hi]) => {
  // Every synopsis / scribble line sits on its own ruled line (the rules are CSS, the lines are text). For both ends of each
  // line (a scribble line is turned, so its ends differ) the letters' base must be within [lo, hi] px above the rule OF THAT
  // LINE (line i of the sheet = rule i; a window that also fits another rule would let a line sit on the wrong one),
  // measured on the 340px paper (the fit scale divided out). The pitch comes from the CSS (--note-rule).
  const res = []
  // The loop below flips the language class on a page whose text stays in one language: English words in the Japanese
  // hand do not exist in the game, so that pairing is skipped (main() opens a real ja-JP page for the Japanese lines).
  const screen = document.querySelector('.note-screen')
  if (!screen.classList.contains('note-' + screen.lang)) return res
  const scale = document.querySelector('.note-paper').getBoundingClientRect().width / 340
  const notes = document.querySelector('.note-notes')
  const pitch = parseFloat(getComputedStyle(notes).getPropertyValue('--note-rule'))
  const top = notes.getBoundingClientRect().top
  if (!(pitch > 0)) return ['--note-rule is not set on .note-notes (the rule pitch is read from it)']
  for (const p of document.querySelectorAll('.note-syn p, .note-scrib p')) {
    const mk = () => { const e = document.createElement('span'); e.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'; return e }
    const a = mk(), b = mk()
    p.insertBefore(a, p.firstChild); p.appendChild(b)
    const ends = [a, b].map(e => (e.getBoundingClientRect().bottom - top) / scale)
    a.remove(); b.remove()
    // the line's box starts at k * pitch (offsetTop ignores the turn), so its rule is the one that ends the box: (k + 1) * pitch
    const rule = (Math.round(p.offsetTop / pitch) + 1) * pitch
    ends.forEach((y, i) => {
      const above = rule - y
      if (above < lo || above > hi) res.push(`"${p.textContent.slice(0, 14)}" ${i ? 'right' : 'left'} end sits ${above.toFixed(1)}px above its rule (allowed ${lo}..${hi})`)
    })
  }
  return res
}
"""

# How far the letters' base may stray from the line's own rule, in px above it (negative = below it). Ground: a rule may
# run through the letters only by about a quarter to a third of their height. Measured heights above the base: Caveat at
# 20px has an x-height of 8px (OS/2 sxHeight 400 of 1000) and a cap height of about 12.2px (sCapHeight 610); the Japanese
# glyphs stand 13.2px. Below: the rule may cut 3px up into the letters = 37% of the English x-height, 25% of its caps,
# 23% of the Japanese glyphs. Above: the rule over the line is then 22 - 13 = 9px above the base, i.e. over the top of the
# English lowercase (8px: no cut at all), 3.2px (26%) under the English caps and 4.2px (32%) under the Japanese tops.
# Past either the memo reads as struck through. (A scribble is turned, so its two ends differ; its middle sits about 5px
# up.)
# A memo scribble's transparent margin, per side, in its own pixels: the files are trimmed to the drawing with 2px of air
# (docs/engine/anomaly-ledger.md), so 4px is that air plus the encoder's soft edge; a drawing lost in a wider margin is drawn too small.
SKETCH_MARGIN_MAX = 4
RULE_BELOW_MAX = 3
RULE_ABOVE_MAX = 13

VIEWPORTS = ((360, 640), (390, 844), (768, 1024), (1280, 720))
# The note's stages and the saved flags of each: start, none, then one per person of the story (stage settings).
FLAGS = {"start": {}, "none": {}, **{f: flags_through(f) for f in PERSON_FLAGS}}
# The sketches of the frames: the story's found persons (stage settings) and the engine's two "not found yet".
SKETCH_URLS = (([s["sketch"] for s in STORY["steps"]] + [STORY["final"]["sketch"]]) if STORY else []) + [
    "/note/unknown.svg", "/note/unknown-last.svg"]
# Which stage is the worst case of a check is a fact of the note's wording (stage/notes.ts). The cases are named by
# their place in the story, not by a person's name:
# the stage with the widest handwritten scribble = the last person before the final one,
WIDEST_SCRIB_STAGE = STEP_FLAGS[-1] if STEP_FLAGS else "none"
# and the stage the one-off measurements run on (any stage without a scribble does) = the middle one.
PROBE_STAGE = STEP_FLAGS[len(STEP_FLAGS) // 2] if STEP_FLAGS else "none"
WIDEST_RAISED = [WIDEST_SCRIB_STAGE] if WIDEST_SCRIB_STAGE in PERSON_FLAGS else []


def stage_save(stage, last=None):
    """A save that stageOf() puts at `stage` (every stage of the table, so no state can overflow unseen)."""
    played = stage != "start"
    over = {"flags": FLAGS[stage], "loops": 7 if played else 0, "foundTotal": 9 if played else 0,
            "foundIds": ["a", "b"] if played else []}
    if last and played:
        over["lastShift"] = last
    return base(**over)


PROBE = """
async () => {
  const d = await import('/src/data/investigationNotes.ts')
  const { MEMO_INDEX } = await import('/src/utils/memoIndex.ts')
  const flags = Object.fromEntries(Object.entries(d.MEMO_FLAG_TEXT).map(([f, t]) => [f, { ja: t.ja, en: t.en }]))
  const memos = [...MEMO_INDEX].filter(([, m]) => m.memo).map(([id, m]) => ({ id, ja: m.memo.ja, en: m.memo.en, image: m.image || null }))
  // every memo scribble of the ledger: its natural size and the transparent margin around the drawing (alpha > 12)
  const sketches = []
  for (const m of memos) {
    if (!m.image) continue
    const img = new Image(); img.src = '/note-sketches/' + m.image
    await img.decode()
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
    const g = c.getContext('2d'); g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, c.width, c.height).data
    let l = c.width, t = c.height, r = -1, b = -1
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 12) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y }
    sketches.push({ id: m.id, file: m.image, w: c.width, h: c.height, margin: { l, t, r: c.width - 1 - r, b: c.height - 1 - b } })
  }
  return { flags, memos, sketches }
}
"""


def check_after(browser, problems):
    """The end-of-night note with both memo lines, rendered for real, at every stage and viewport.

    Every hypothesis (shutter / food / reiwa) is drawn with the longest one-liner of the ledger in that language, so the
    longest combination is the one measured; the expected lines are read from the data itself (no copy of the wording
    here). Besides the layout, each line must sit on its own rule (RULEFIT). Returns how many sheets were measured."""
    with urllib.request.urlopen(URL + "/src/main.tsx") as resp:  # the dev server's own pre-bundled React URLs
        main_src = resp.read().decode()
    if not all(re.search(p, main_src) for p in (r'"(/node_modules/\.vite/deps/react-dom_client\.js[^"]*)"', r'"(/node_modules/\.vite/deps/react\.js[^"]*)"')):
        problems.append("after: could not find the dev server's pre-bundled react / react-dom URLs in /src/main.tsx (is NOTE_URL a running Vite dev server with its dependency pre-bundling done?)")
        return 0
    blank = lambda route: route.fulfill(
        body="<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'>"
             "<script type='module'>import R from '/@react-refresh'; R.injectIntoGlobalHook(window); window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => t => t; window.__vite_plugin_react_preamble_installed__ = true</script>"
             "</head><body></body></html>",
        content_type="text/html")
    probe_page = browser.new_page()
    probe_page.route("**/__note-blank", blank)
    probe_page.goto(URL + "/__note-blank", wait_until="domcontentloaded")
    probe = probe_page.evaluate(PROBE)
    # the stages whose note carries a handwritten scribble (they cap the synopsis at 6 lines, #520)
    scrib_stages = probe_page.evaluate(
        "async () => { const d = await import('/src/data/investigationNotes.ts'); "
        "return Object.entries(d.STAGES).filter(([, s]) => s.scrib.length > 0).map(([k]) => k) }")
    probe_page.close()
    if not probe["memos"] or not probe["flags"]:
        problems.append("after: the ledger has no one-line memo (or no hypothesis) to measure")
        return 0
    sketches = probe["sketches"]
    if not sketches:
        problems.append("after: the ledger has no memo_image to measure")
        return 0
    for k in sketches:
        mg = k["margin"]
        if k["w"] > 384 or k["h"] > 384:
            problems.append(f"sketch {k['file']}: {k['w']}x{k['h']}, the long side must be 384px or less")
        if max(mg.values()) > SKETCH_MARGIN_MAX:
            problems.append(f"sketch {k['file']}: transparent margin {mg} (trim it to {SKETCH_MARGIN_MAX}px or less per side, see docs/engine/anomaly-ledger.md)")
    # the squarest drawing is drawn the largest in the box, so it is the worst case for every stage; every other one is
    # swept at the worst stage below
    square = max(sketches, key=lambda k: min(k["w"] / k["h"], k["h"] / k["w"]))
    measured = 0
    for stage in FLAGS:
        if stage == "start":
            continue
        raised = [stage] if stage not in ("none",) else []
        shifts = {
            "dawn": {"found": 12, "fresh": 3, "misreports": 0, "durationMs": 480000, "closing": "dawn", "raised": raised, "foundIds": ["@ledger3"]},
            "withdraw": {"found": 2, "fresh": 1, "misreports": 4, "durationMs": 200000, "closing": "withdraw", "raised": []},
            "ending": {"found": 5, "fresh": 1, "misreports": 0, "durationMs": 480000, "closing": "ending", "raised": []},
        }
        if stage != FINAL_FLAG:
            del shifts["ending"]  # only reachable after the final person
        for name, base_shift in shifts.items():
            for lang in ("ja", "en"):
                weight = 2 if lang == "ja" else 1  # a Japanese glyph is about two Latin letters wide
                longest = max(probe["memos"], key=lambda m: len(m[lang]) * weight)
                for flag, texts in probe["flags"].items():
                    shift = {**base_shift, "memoFlag": flag, "memo": longest["id"]}
                    page = browser.new_page(viewport={"width": 390, "height": 844})
                    # The app itself is not needed (and its title animation is heavy): a bare page of the same origin,
                    # on which this check renders the note component by itself.
                    page.route("**/__note-blank", blank)
                    page.goto(URL + "/__note-blank", wait_until="domcontentloaded")
                    page.wait_for_timeout(300)  # a bare page just loaded: no layout under test yet (AFTER renders and awaits fonts itself)
                    lines = page.evaluate(AFTER, [stage_save(stage), shift, lang, main_src, square["file"]])
                    label = f"after {stage}/{name}/{flag}"
                    if texts[lang] not in lines:
                        problems.append(f"[{lang}] {label}: the hypothesis memo line {texts[lang]!r} is missing from {lines}")
                    if longest[lang] not in lines:
                        problems.append(f"[{lang}] {label}: the one-line memo {longest[lang]!r} is missing from {lines}")
                    if not page.evaluate("(() => { const s = document.querySelector('.note-screen'); return s.lang === arguments[0] && s.classList.contains('note-' + arguments[0]) })()".replace("arguments[0]", json.dumps(lang))):
                        problems.append(f"[{lang}] {label}: the sheet is not in {lang}, so RULEFIT would skip its lines")
                    for w, h in VIEWPORTS:
                        page.set_viewport_size({"width": w, "height": h})
                        settle(page, problems, f"[{lang} {w}x{h}] {label}")
                        for msg in page.evaluate(LAYOUT):
                            problems.append(f"[{lang} {w}x{h}] {label}: {msg}")
                        for msg in page.evaluate(RULEFIT, [-RULE_BELOW_MAX, RULE_ABOVE_MAX]):
                            problems.append(f"[{lang} {w}x{h}] {label}: {msg}")
                        for msg in page.evaluate(SKETCH):
                            problems.append(f"[{lang} {w}x{h}] {label} + {square['file']}: {msg}")
                        for msg in (page.evaluate(SHARE) if "foundIds" in shift else []):
                            problems.append(f"[{lang} {w}x{h}] {label}: {msg}")
                    page.close()
                    measured += 1
    # Every scribble of the ledger at the worst sheet: the longest hypothesis + the longest one-liner (6 synopsis lines, a night with a scribble) and
    # the widest handwritten scribble (WIDEST_SCRIB_STAGE, dawn), in both languages.
    worst = next(iter(probe["flags"]))
    for lang in ("ja", "en"):
        weight = 2 if lang == "ja" else 1
        longest = max(probe["memos"], key=lambda m: len(m[lang]) * weight)
        shift = {"found": 12, "fresh": 3, "misreports": 0, "durationMs": 480000, "closing": "dawn", "raised": WIDEST_RAISED,
                 "memoFlag": worst, "memo": longest["id"]}
        for k in sketches:
            page = browser.new_page(viewport={"width": 390, "height": 844})
            page.route("**/__note-blank", blank)
            page.goto(URL + "/__note-blank", wait_until="domcontentloaded")
            page.wait_for_timeout(300)  # a bare page just loaded: no layout under test yet (AFTER renders and awaits fonts itself)
            lines = page.evaluate(AFTER, [stage_save(WIDEST_SCRIB_STAGE), shift, lang, main_src, k["file"]])
            for w, h in ((360, 640), (1280, 720)):
                page.set_viewport_size({"width": w, "height": h})
                settle(page, problems, f"[{lang} {w}x{h}] sketch {k['file']}")
                if (w, h) == (360, 640):
                    size = page.evaluate("(() => { const i = document.querySelector('.note-sketch'); return i ? [i.offsetWidth, i.offsetHeight] : null })()")
                    print(f"sketch [{lang}] {k['file']}: drawn {size[0]}x{size[1]}px at the worst sheet" if size else f"sketch [{lang}] {k['file']}: missing")
                for msg in page.evaluate(SKETCH) + page.evaluate(LAYOUT) + page.evaluate(RULEFIT, [-RULE_BELOW_MAX, RULE_ABOVE_MAX]):
                    problems.append(f"[{lang} {w}x{h}] {WIDEST_SCRIB_STAGE}/dawn + {k['file']}: {msg}")
            page.close()
            measured += 1
    # The longest synopsis a result can have: 7 lines (new kinds + quota met + the stage's kept tail + hypothesis +
    # one-liner), reachable only where there is no scribble; a night with a scribble (`scrib_stages`)
    # keeps the tail to one line, 6 lines in all (a 7th ran the scribble over the numbers box, #520). The paper (#497) is a fixed 340x620 and the numbers box
    # keeps its distance to the buttons, so the drawing must be fitted to the sheet's rest (.note-sketch max-height), never
    # grow the sheet. Built like real play: the result carries the share key (foundIds), so the buttons stand where they
    # do in the game. Representative drawings (the tallest, the widest, the squarest, the one that failed on main); every
    # drawing with --all-sketches (slow: minutes).
    by_ratio = sorted(sketches, key=lambda k: k["w"] / k["h"])
    picks = {by_ratio[0]["file"], by_ratio[-1]["file"], square["file"], "AR-06-reflected-umbrella.webp"}
    long_set = [k for k in sketches if ALL_SKETCHES or k["file"] in picks]
    long_sheets = 0
    for lang in ("ja", "en"):
        weight = 2 if lang == "ja" else 1
        longest = max(probe["memos"], key=lambda m: len(m[lang]) * weight)
        for stage in PERSON_FLAGS:
            for flag in probe["flags"]:
                shift = {"found": 12, "fresh": 1, "misreports": 0, "durationMs": 480000, "closing": "dawn",
                         "raised": [], "memoFlag": flag, "memo": longest["id"], "foundIds": ["@ledger3"]}
                for k in long_set:
                    page = browser.new_page(viewport={"width": 390, "height": 844})
                    page.route("**/__note-blank", blank)
                    page.goto(URL + "/__note-blank", wait_until="domcontentloaded")
                    page.wait_for_timeout(300)  # a bare page just loaded: no layout under test yet (AFTER renders and awaits fonts itself)
                    lines = page.evaluate(AFTER, [stage_save(stage), shift, lang, main_src, k["file"]])
                    label = f"[{lang}] {stage}/dawn/{flag} longest sheet + {k['file']}"
                    want = 6 if stage in scrib_stages else 7  # a scribble caps the synopsis at 6 (#520)
                    if len(lines) != want:
                        problems.append(f"{label}: expected {want} synopsis lines, got {len(lines)}")
                    for w, h in ((360, 640), (1280, 720)):
                        page.set_viewport_size({"width": w, "height": h})
                        settle(page, problems, f"{label} {w}x{h}")
                        layout = page.evaluate(LAYOUT)
                        for msg in page.evaluate(SKETCH) + layout + page.evaluate(SHARE):
                            problems.append(f"{label} {w}x{h}: {msg}")
                    page.close()
                    long_sheets += 1
    print(f"long sheets (7 lines without a scribble, 6 with one; drawing + share key): {long_sheets} measured, {len(long_set)} drawings", flush=True)
    measured += long_sheets
    # A scribble that cannot be loaded leaves the words alone and no broken image.
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.route("**/note-sketches/*", lambda route: route.abort())
    page.route("**/__note-blank", blank)
    page.goto(URL + "/__note-blank", wait_until="domcontentloaded")
    page.wait_for_timeout(300)  # a bare page just loaded: no layout under test yet
    memo_with = next(m for m in probe["memos"] if m["image"])
    lines = page.evaluate(AFTER, [stage_save(WIDEST_SCRIB_STAGE), {"found": 12, "fresh": 3, "misreports": 0, "durationMs": 480000, "closing": "dawn", "raised": WIDEST_RAISED, "memo": memo_with["id"]}, "en", main_src, None])
    page.wait_for_timeout(300)  # intentionally fixed: waits for an aborted image request to fail; there is no condition to poll for "nothing appears"
    if page.evaluate("document.querySelectorAll('.note-sketch').length") != 0:
        problems.append("a memo scribble that cannot be loaded is still drawn (a broken image)")
    if memo_with["en"] not in lines:
        problems.append("a memo scribble that cannot be loaded took the one-liner with it")
    page.close()
    return measured


DIGITS = """() => {
  const res = [], form = document.querySelector('.note-form'), fr = form.getBoundingClientRect()
  const cols = document.querySelector('.note-fcols')
  // The two columns must keep 3px of air in total, not just fit: the full-width digits are about 3% wider in another engine
  // (headless shell, phones). A column's air is the least slack its rows leave after the label's own text (the widest row sets it).
  const sc = document.querySelector('.note-paper').getBoundingClientRect().width / 340
  let air = 0
  for (const col of document.querySelectorAll('.note-fcol')) {
    let least = Infinity
    for (const fl of col.querySelectorAll('.note-fl')) { const rg = document.createRange(); rg.selectNodeContents(fl); least = Math.min(least, (fl.getBoundingClientRect().width - rg.getBoundingClientRect().width) / sc) }
    air += least
  }
  if (cols.scrollWidth > cols.clientWidth + 1) res.push('the two columns of the numbers box are wider than the box')
  else if (air < 3) res.push(`the two columns of the numbers box leave only ${air.toFixed(1)}px of air (need 3)`)
  for (const row of form.querySelectorAll('.note-fr')) {
    const fl = row.querySelector('.note-fl'), b = row.querySelector('b'), sm = row.querySelector('small'), name = fl.textContent
    if (fl.scrollWidth > fl.clientWidth + 1) res.push(`label "${name}" does not fit its column`)
    const lg = document.createRange(); lg.selectNodeContents(fl)
    const llines = new Set([...lg.getClientRects()].map(x => Math.round(x.top))).size
    if (llines !== 1) res.push(`the label "${name}" wraps onto ${llines} lines`)
    if (row.scrollWidth > row.clientWidth + 1) res.push(`row "${name}" overflows its column`)
    if (b) {
      const rg = document.createRange(); rg.selectNodeContents(b)
      const lines = new Set([...rg.getClientRects()].map(x => Math.round(x.top))).size
      if (lines !== 1) res.push(`the number "${b.textContent}" of "${name}" wraps onto ${lines} lines`)
      if (b.scrollWidth > b.clientWidth + 1) res.push(`the number "${b.textContent}" of "${name}" overflows its own box`)
      const lr = fl.getBoundingClientRect(), br = b.getBoundingClientRect()
      if (br.left < lr.right - 1) res.push(`the number of "${name}" overlaps its label`)
    }
    if (sm && sm.textContent && sm.getBoundingClientRect().right > fr.right + 1) res.push(`the unit of "${name}" leaves the numbers box`)
  }
  return res
}"""


def check_digits(browser, problems):
    """The numbers box with every count at 1..3 digits (the most the note shows, #429), in both languages, at every viewport:
    no number wraps, nothing leaves its column or the box, no label is cut. A count above 999 reads as 999 (NOTE_MAX_COUNT), so 9999
    must look like 999."""
    measured = 0
    for locale, lang in (("ja-JP", "ja"), ("en-US", "en")):
        # (found, fresh, misreports, total, kinds): equal counts, and one mixed row set (2 new kinds a night, #430; the clock-time shift row is separate)
        cases = [(n, n, n, n, n) for n in (1, 12, 123, 999, 9999)] + [(12, 12, 3, 123, 345), (2, 2, 0, 345, 120)]
        for found, fresh, miss, total, kinds in cases:
            shift = {"found": found, "fresh": fresh, "misreports": miss, "durationMs": 200000, "closing": "withdraw", "raised": []}
            page = open_note(browser, base(foundTotal=total, foundIds=[f"X{i}" for i in range(kinds)], loops=3, lastShift=shift), locale=locale)
            if not page.evaluate("document.querySelector('.note-screen').classList.contains('note-%s')" % lang):
                problems.append(f"[{locale}] digits: the page did not open in the expected language")
            for w, h in VIEWPORTS:
                page.set_viewport_size({"width": w, "height": h})
                settle(page, problems, f"[{lang} {w}x{h}] digits {found}/{fresh}/{miss}/{total}/{kinds}")
                for msg in page.evaluate(DIGITS):
                    problems.append(f"[{lang} {w}x{h}] {found}/{fresh}/{miss}/{total}/{kinds}: {msg}")
                measured += 1
            level = page.evaluate("document.querySelector('.note-form').dataset.digits")
            want = min(max(len(str(v)) for v in (found, fresh, miss, total, kinds)), 3)
            if level != str(want):
                problems.append(f"[{lang}] {found}/{fresh}/{miss}/{total}/{kinds}: data-digits is {level}, want {want} (9999 must read as 999)")
            page.close()
    return measured


def main():
    problems = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--disable-dev-shm-usage"]) if CHROME else pw.chromium.launch(args=["--no-sandbox", "--disable-dev-shm-usage"])
        last = {"found": 12, "fresh": 3, "misreports": 0, "durationMs": 480000, "closing": "dawn", "raised": WIDEST_RAISED}
        withdrew = {"found": 2, "fresh": 0, "misreports": 4, "durationMs": 200000, "closing": "withdraw", "raised": []}
        measured = False
        if "--digits-only" in sys.argv:
            n = check_digits(browser, problems)
            browser.close()
            if problems:
                print("\nPROBLEMS:", *problems, sep="\n  ")
                sys.exit(1)
            print(f"\nnote wrap check (numbers box only): 1-3 digits fit at every viewport ({n} sheets measured)")
            return
        if "--after-only" in sys.argv:
            measured_after = check_after(browser, problems)
            browser.close()
            if problems:
                print("\nPROBLEMS:", *problems, sep="\n  ")
                sys.exit(1)
            print("\nnote wrap check (after-night only): the memo lines fit the sheet at every stage and viewport (" + str(measured_after) + " sheets measured)")
            return
        for stage in FLAGS:
            for variant, lastshift in (("plain", None), ("fresh", last), ("withdraw", withdrew)):
                if stage == "start" and variant != "plain":
                    continue
                label = f"{stage}/{variant}"
                page = open_note(browser, stage_save(stage, lastshift))
                for lang in ("ja", "en"):
                    page.evaluate("l => { const s = document.querySelector('.note-screen'); s.classList.remove('note-ja','note-en'); s.classList.add('note-' + l) }", lang)
                    settle(page, problems, f"[{lang}] {label}")
                    for w, h in VIEWPORTS:
                        page.set_viewport_size({"width": w, "height": h})
                        settle(page, problems, f"[{lang} {w}x{h}] {label}")
                        for msg in page.evaluate(LAYOUT):
                            problems.append(f"[{lang} {w}x{h}] {label}: {msg}")
                        for msg in page.evaluate(RULEFIT, [-RULE_BELOW_MAX, RULE_ABOVE_MAX]):
                            problems.append(f"[{lang} {w}x{h}] {label}: {msg}")
                    if (stage, variant) in (("start", "plain"), (FINAL_FLAG, "fresh")):
                        for w, h in VIEWPORTS:
                            page.set_viewport_size({"width": w, "height": h})
                            page.keyboard.press("Shift")  # keyboard modality, so :focus-visible applies
                            page.focus(".note-btn")
                            settle(page, problems, f"[{lang} {w}x{h}] {label}")
                            for msg in page.evaluate(FOCUS):
                                problems.append(f"[{lang} {w}x{h}] {label}: {msg}")
                            page.evaluate("document.activeElement && document.activeElement.blur()")
                    page.set_viewport_size({"width": 390, "height": 844})
                    if stage == PROBE_STAGE and variant == "plain" and lang == "ja":
                        for msg in page.evaluate(FRAMEPX, SKETCH_URLS):
                            problems.append(msg)
                    if stage == WIDEST_SCRIB_STAGE and variant == "fresh":
                        settle(page, problems, f"[{lang}] {label}")
                        for msg in page.evaluate(ROT):
                            problems.append(f"[{lang}] {msg}")
                    if stage == PROBE_STAGE and variant == "plain":
                        for kind in ("syn", "scrib"):
                            for r in page.evaluate(MEASURE, [lang, kind, MEMOS]):
                                tag = f'[{lang}] {r["where"]}: "{r["text"]}" {r["width"]}/{r["avail"]}px'
                                if r["width"] > r["avail"]:
                                    problems.append("too wide " + tag)
                                if r["rows"] != 1:
                                    problems.append("wrapped " + tag)
                                if BAD_START.match(r["text"]):
                                    problems.append("kinsoku " + tag)
                                print("ok " if r["width"] <= r["avail"] else "NG ", tag)
                        settle(page, problems, f"[{lang}] {label}")
                        for msg in page.evaluate(STAMPS, lang):
                            problems.append(f"[{lang}] {msg}")
                page.close()
        measured_after = check_after(browser, problems)
        print(f"after-night sheets measured: {measured_after}")
        # The Japanese lines, on a real ja-JP page (the loop above only reaches the language the browser is in).
        for stage, shift in [(WIDEST_SCRIB_STAGE, last)] + ([(FINAL_FLAG, None), (FINAL_FLAG, last)] if FINAL_FLAG else []):
            page = open_note(browser, stage_save(stage, shift), locale="ja-JP")
            # The page must really be Japanese, or RULEFIT would skip every line and pass for nothing.
            if not page.evaluate("(() => { const s = document.querySelector('.note-screen'); return s.lang === 'ja' && s.classList.contains('note-ja') })()"):
                problems.append(f"[ja-JP] {stage}: the page did not open as Japanese (note-ja), so its lines were not measured")
            for w, h in VIEWPORTS:
                page.set_viewport_size({"width": w, "height": h})
                settle(page, problems, f"[ja-JP {w}x{h}] {stage}")
                for msg in page.evaluate(RULEFIT, [-RULE_BELOW_MAX, RULE_ABOVE_MAX]):
                    problems.append(f"[ja-JP {w}x{h}] {stage}/{'fresh' if shift else 'plain'}: {msg}")
            page.close()
        print(f"numbers box sheets measured (1-3 digits): {check_digits(browser, problems)}")
        browser.close()
    if problems:
        print("\nPROBLEMS:", *problems, sep="\n  ")
        sys.exit(1)
    print("\nnote wrap check: every stage fits one sheet at every viewport, all lines stay on one line, no stamp collisions")


if __name__ == "__main__":
    main()
