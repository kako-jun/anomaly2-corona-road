import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, RefObject } from 'react'
import { LABELS } from '../data/investigationNotes'
import type { NoteLang } from '../data/investigationNotes'
import { noteDigitLevel } from '../utils/investigationNote'
import type { NoteRow, NoteView } from '../utils/investigationNote'
import { HandFrame } from './HandFrame'
import { NoteAction } from './NoteAction'
import { ShareFound } from './ShareFound'
import type { ShareItem } from '../utils/shareFound'
import { TILT, tiltVars } from '../data/noteTilt'
import { STORY } from '../utils/story'
import './investigationNote.css'

/** The paper is drawn at this fixed size and scaled to fit the screen, so it never scrolls. */
const PAPER_W = 340
const PAPER_H = 620
const MARGIN = 12

/** The scale that fits the paper into the window (both width and height), recomputed on resize. */
const fitScale = (winW: number, winH: number): number =>
  Math.max(0.1, Math.min((winW - MARGIN) / PAPER_W, (winH - MARGIN) / PAPER_H))

/** The screen's own padding (the safe area under the status bar / home bar, #467): the paper must fit inside it. */
const padOf = (el: HTMLElement | null): { w: number; h: number } => {
  if (!el || typeof getComputedStyle !== 'function') return { w: 0, h: 0 }
  const cs = getComputedStyle(el)
  const n = (v: string) => Number.parseFloat(v) || 0
  return {
    w: n(cs.paddingLeft) + n(cs.paddingRight),
    h: n(cs.paddingTop) + n(cs.paddingBottom),
  }
}

const useFitScale = (screen: RefObject<HTMLElement | null>): number => {
  const [scale, setScale] = useState(() =>
    fitScale(window.innerWidth, window.innerHeight)
  )
  useEffect(() => {
    const onResize = () => {
      const pad = padOf(screen.current)
      setScale(fitScale(window.innerWidth - pad.w, window.innerHeight - pad.h))
    }
    window.addEventListener('resize', onResize)
    onResize()
    return () => window.removeEventListener('resize', onResize)
  }, [screen])
  return scale
}

/**
 * Sketches of the missing people (the detective's poor drawings), in frame order: the story's steps, then its final
 * person (`story` in `stage/stage.config.ts`). None on a stage with no story (the note then has no frame at all).
 */
const FOUND_SKETCH: readonly string[] = STORY
  ? [...STORY.steps.map(s => s.sketch), STORY.final.sketch]
  : []
/** The frame of a person not found yet; the last frame (the final person) has its own. */
const unknownSketch = (i: number) =>
  i === FOUND_SKETCH.length - 1 ? '/note/unknown-last.svg' : '/note/unknown.svg'

/**
 * The scribble that goes with an anomaly's one-liner (#325): a decoration, so it has no alt text and is hidden from
 * assistive technology (the one-liner is what is read). It is fetched only when a result shows it (`loading="lazy"`,
 * never preloaded), and a file that cannot be loaded is simply not drawn (no broken-image box).
 */
const Sketch = ({ src }: { src: string }) => {
  const [failed, setFailed] = useState<string | null>(null)
  if (failed === src) return null
  return (
    <img
      className="note-sketch"
      src={src}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(src)}
    />
  )
}

const Rows = ({ rows }: { rows: NoteRow[] }) => (
  <>
    {rows.map(r => (
      <div className="note-fr" key={r.label}>
        <span className="note-fl">{r.label}</span>
        {r.value === null ? <span className="note-blank" /> : <b>{r.value}</b>}
        <small>{r.unit}</small>
      </div>
    ))}
  </>
)

interface InvestigationNoteProps {
  view: NoteView
  onAction: () => void
  /** The handwritten action's words (default: "Start the shift" before a night, "Once more" after it). */
  actionLabel?: string
  /** The action is waiting (assets loading): it shows the loading label and cannot be pressed. */
  busy?: boolean
  /** The picture anomalies found this shift, shareable from the result (#455). Without any, no share key is drawn. */
  shareItems?: ShareItem[]
}

/**
 * The detective's investigation note (#297). One paper for both the start of a night and its end: only the
 * stamps, the synopsis, the scribbles and the numbers change (see `buildNote`). The body text is real text in
 * a handwriting-style font; ruled lines, frames and the paper are CSS; only the sketches are images.
 */
export const InvestigationNote = ({
  view,
  onAction,
  actionLabel,
  busy = false,
  shareItems = [],
}: InvestigationNoteProps) => {
  const screenRef = useRef<HTMLElement>(null)
  // The share key is only on the result, and only when something picture-like was found.
  const sharing = view.mode === 'after' && shareItems.length > 0
  const scale = useFitScale(screenRef)
  const lang: NoteLang = view.lang
  const label = busy
    ? LABELS.btnLoading[lang]
    : (actionLabel ??
      (view.mode === 'before' ? LABELS.btnStart[lang] : LABELS.btnAgain[lang]))
  return (
    <main
      ref={screenRef}
      className={[
        'note-screen',
        `note-${lang}`,
        `note-${view.mode}`,
        view.slots.some(s => s.isNew) ? 'note-tagged' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      lang={lang}
      style={tiltVars() as CSSProperties}
    >
      <div
        className="note-fit"
        style={{ width: PAPER_W * scale, height: PAPER_H * scale }}
      >
        <article
          className="note-paper"
          aria-label={view.summary}
          style={{ transform: `scale(${scale})` }}
        >
          <div className="note-hdr" aria-hidden="true">
            <h1>{LABELS.title[lang]}</h1>
            <div className="note-night note-hw">{view.night}</div>
          </div>
          <div className="note-stamps" aria-hidden="true">
            {view.stamps.map(s => (
              <span
                key={s.text}
                className={s.big ? 'note-stamp note-big' : 'note-stamp'}
              >
                {s.text}
                <HandFrame name={s.big ? 'stampBig' : 'stamp'} />
              </span>
            ))}
          </div>
          <div className="note-board">
            {view.slots.map((s, i) => (
              <div className="note-slot" key={s.label}>
                <img
                  src={s.found ? FOUND_SKETCH[i] : unknownSketch(i)}
                  width={68}
                  height={68}
                  alt={s.alt}
                />
                <span
                  className="note-slot-l"
                  style={{
                    transform: `rotate(${TILT.label[i % TILT.label.length]}deg)`,
                  }}
                >
                  {s.label}
                </span>
                {s.isNew && (
                  <span className="note-slot-new">{LABELS.slotNew[lang]}</span>
                )}
              </div>
            ))}
          </div>
          <div className="note-notes">
            <div className="note-syn">
              {view.lines.map(l => (
                <p key={l.text}>{l.text}</p>
              ))}
            </div>
            {(view.scrib.length > 0 || view.sketch) && (
              <div className="note-tail">
                {view.scrib.length > 0 && (
                  <div className="note-scrib note-hw">
                    {view.scrib.map((s, i) => (
                      <p
                        key={s}
                        style={{ transform: `rotate(var(--tilt-scrib-${i}))` }}
                      >
                        {s}
                      </p>
                    ))}
                  </div>
                )}
                {view.sketch && (
                  <div className="note-bay">
                    <Sketch src={view.sketch} />
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="note-form note-hw" data-digits={noteDigitLevel(view)}>
            <HandFrame name="form" />
            <div className="note-fcols">
              <div className="note-fcol">
                <div className="note-fh">{view.left.head}</div>
                <Rows rows={view.left.rows} />
              </div>
              <div className="note-fcol">
                <div className="note-fh">{view.right.head}</div>
                <Rows rows={view.right.rows} />
              </div>
            </div>
            <div className="note-fshift">
              <Rows rows={[view.shiftRow]} />
            </div>
          </div>
          <NoteAction label={label} onClick={onAction} busy={busy} />
        </article>
      </div>
      {sharing && <ShareFound items={shareItems} lang={lang} />}
    </main>
  )
}
