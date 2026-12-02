import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { HandFrame } from './HandFrame'
import { LABELS } from '../data/investigationNotes'
import type { NoteLang } from '../data/investigationNotes'
import { overlayPlacement } from '../utils/anomalyOverlay'
import { gameAudio } from '../utils/audioEngine'
import { playPaper } from '../utils/paperSounds'
import { renderShareBlob, shareOrDownload } from '../utils/shareFound'
import type { ShareItem } from '../utils/shareFound'

/** Waits for an idle moment (a short timer where the browser has none), so composing never competes with an animation. */
const idle = () =>
  new Promise<void>(resolve => {
    if (typeof requestIdleCallback === 'function')
      requestIdleCallback(() => resolve(), { timeout: 800 })
    else setTimeout(resolve, 50)
  })

/** The photos are 675-676 x 900 until the real size is read (as in `CameraView`). */
const GUESS = { w: 676, h: 900 }

/**
 * One finished anomaly as a small picture: the camera photo with its overlay on it, exactly as it looked on the monitor.
 * No frame around the changed part and no category (the answer is not given away).
 */
const Thumb = ({ item }: { item: ShareItem }) => {
  const [size, setSize] = useState(GUESS)
  const place = overlayPlacement(item.overlay, size.w, size.h)
  return (
    <span className="share-pic">
      <img
        src={item.photoUrl}
        alt=""
        aria-hidden="true"
        draggable={false}
        onLoad={e => {
          const { naturalWidth: w, naturalHeight: h } = e.currentTarget
          if (w > 0 && h > 0)
            setSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }))
        }}
      />
      {place && (
        <img
          className="share-pic-ov"
          src={item.overlayUrl}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={
            {
              left: `${place.left}%`,
              top: `${place.top}%`,
              width: `${place.width}%`,
              height: `${place.height}%`,
            } as CSSProperties
          }
        />
      )}
    </span>
  )
}

/**
 * The picture that will be shared, large (#498): the composed blob itself, so what is judged is what is sent. While
 * it is being made the box keeps its size (dark, same ratio) so nothing jumps; the button keeps its word.
 */
const Preview = ({
  blob,
  label,
}: {
  blob: Blob | undefined
  label: string
}) => {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob || typeof URL.createObjectURL !== 'function') {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return (
    <div className="share-preview">
      {url && <img src={url} alt={label} draggable={false} />}
    </div>
  )
}

interface ShareFoundProps {
  /** The picture anomalies found this shift (`shareItems`). Nothing is drawn when there are none. */
  items: ShareItem[]
  lang: NoteLang
}

const FOCUSABLE = 'button:not(:disabled):not([tabindex="-1"])'

/**
 * Share what was found tonight (#455), on the result only. A small key in the bottom-left corner of the screen (over
 * the paper's empty corner, or beside the paper on a wide screen: the paper's own size is never touched) opens a
 * sheet with the thumbnails of the shift's picture anomalies, one chosen, and a button that opens the OS share sheet
 * with a picture of the monitor (or saves the picture where the browser cannot share a file). The picture is
 * composed ahead from the moment the result mounts (the chosen thumbnail first), so the button can hand it over inside
 * the tap (browsers open a share sheet only from a user gesture). A picture that could not be made says so and is tried again by the button.
 */
export const ShareFound = ({ items, lang }: ShareFoundProps) => {
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [blobs, setBlobs] = useState<Record<string, Blob>>({})
  const [failed, setFailed] = useState<Record<string, true>>({})
  const [sendFailed, setSendFailed] = useState(false)
  const sendingRef = useRef(false)
  const [saved, setSaved] = useState(false)
  const [nonce, setNonce] = useState(0)
  const started = useRef(new Set<string>())
  /** The thumbnail whose share was pressed before its picture was ready: it is handed over as soon as it is (#498). */
  const pending = useRef<string | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  const current = items.find(i => i.id === picked) ?? items[0]
  const id = current?.id

  // Pre-generation (#498): the pictures are composed one after another in the background from the moment the result
  // shows (this component is mounted with it), the chosen thumbnail first, each step waiting for an idle moment so the
  // result's animation is not held up (the sheet being open skips the wait: someone is looking at it). Finished
  // pictures are kept (a Blob of a JPEG, about 100-200KB each; the canvas of a step is dropped before the next) and
  // reused by every choice and reopening. Leaving the result unmounts this: the loop stops and nothing is kept.
  const alive = useRef(true)
  const running = useRef(false)
  const itemsRef = useRef(items)
  const pickedRef = useRef<string | null>(null)
  const openRef = useRef(false)
  const failedRef = useRef(new Set<string>())
  itemsRef.current = items
  openRef.current = open
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    if (running.current) return
    running.current = true
    const next = () => {
      const list = itemsRef.current
      const todo = (id: string) =>
        !started.current.has(id) && !failedRef.current.has(id)
      const first = list.find(i => i.id === pickedRef.current)
      return first && todo(first.id) ? first : list.find(i => todo(i.id))
    }
    void (async () => {
      try {
        for (;;) {
          const it = next()
          if (!it || !alive.current) break
          started.current.add(it.id)
          if (!openRef.current) await idle()
          if (!alive.current) break
          try {
            const b = await renderShareBlob(it)
            if (!alive.current) break
            setBlobs(prev => ({ ...prev, [it.id]: b }))
          } catch {
            if (!alive.current) break
            failedRef.current.add(it.id)
            setFailed(prev => ({ ...prev, [it.id]: true }))
          }
        }
      } finally {
        running.current = false
      }
    })()
  }, [items, nonce])

  // Focus: into the sheet itself when it opens (it takes focus, `tabIndex={-1}`, so a click on its heading keeps the focus
  // inside), back to the key when it closes. The page behind is inert while the sheet is open, as behind the report
  // dialog (`Cabinet`): nothing there can be reached by Tab, click or Enter. Safari < 15.5 ignores `inert`; the Tab trap
  // below covers it.
  useEffect(() => {
    if (!open) return
    const back = opener.current
    const behind = [...(back?.parentElement?.children ?? [])].filter(
      el => !el.classList.contains('share-back')
    ) as HTMLElement[]
    behind.forEach(el => (el.inert = true))
    panel.current?.focus()
    return () => {
      pending.current = null
      behind.forEach(el => (el.inert = false))
      back?.focus()
    }
  }, [open])

  // Keys are taken on the document (as `ReportPanel` does), so Escape and Tab work whatever has the focus.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      const box = panel.current
      if (!box) return
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        return
      }
      const active = document.activeElement
      if (
        e.key.startsWith('Arrow') &&
        active?.getAttribute('role') === 'radio'
      ) {
        const radios = [...box.querySelectorAll<HTMLElement>('[role="radio"]')]
        const at = radios.indexOf(active as HTMLElement)
        const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1
        const next = radios[(at + step + radios.length) % radios.length]
        e.preventDefault()
        next.focus()
        next.click()
        return
      }
      if (e.key !== 'Tab') return
      const list = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)]
      if (list.length === 0) return
      const first = list[0]
      const last = list[list.length - 1]
      if (!box.contains(active) || active === box) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      } else if (e.shiftKey && active === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  // The chosen thumbnail stays in view (a long list scrolls inside the sheet).
  useEffect(() => {
    if (!open) return
    panel.current
      ?.querySelector<HTMLElement>('[aria-checked="true"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [open, id])

  const blob = id ? blobs[id] : undefined
  const broken = id ? failed[id] === true : false

  const hand = async (b: Blob) => {
    if (sendingRef.current) return
    sendingRef.current = true
    setSaved(false)
    setSendFailed(false)
    try {
      const outcome = await shareOrDownload(b, lang)
      setSaved(outcome === 'downloaded')
    } catch {
      setSendFailed(true)
    } finally {
      sendingRef.current = false
    }
  }

  // A share pressed before the picture was ready waits for it (the button never changes or disables meanwhile, #498).
  // A different thumbnail chosen, the sheet closed, or a picture that failed cancels it.
  useEffect(() => {
    const want = pending.current
    if (!want) return
    if (want !== id || failed[want]) {
      pending.current = null
      return
    }
    const b = blobs[want]
    if (b) {
      pending.current = null
      void hand(b)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blobs, failed, id])

  if (!current || !id) return null

  const send = () => {
    if (broken) {
      pending.current = id
      failedRef.current.delete(id)
      started.current.delete(id)
      setFailed(prev =>
        Object.fromEntries(Object.entries(prev).filter(([k]) => k !== id))
      )
      setNonce(n => n + 1)
      return
    }
    if (sendingRef.current || pending.current) return
    if (!blob) {
      pending.current = id
      return
    }
    void hand(blob)
  }

  const status =
    broken || sendFailed
      ? LABELS.shareFailed[lang]
      : saved
        ? LABELS.shareSaved[lang]
        : ''

  return (
    <>
      <button
        ref={opener}
        type="button"
        className="share-open note-hw"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setSaved(false)
          setSendFailed(false)
          // Opening the sheet turns a sheet of paper (#482): once per opening, never on closing.
          if (!open) playPaper(gameAudio, 'a')
          setOpen(true)
        }}
      >
        {LABELS.shareSend[lang]}
      </button>
      {open && (
        <div className="share-back" onClick={() => setOpen(false)}>
          <div
            ref={panel}
            className="share-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-head"
            onClick={e => e.stopPropagation()}
            tabIndex={-1}
          >
            <p id="share-head" className="share-head note-hw">
              {LABELS.shareHead[lang]}
            </p>
            <div
              className="share-list"
              role="radiogroup"
              aria-label={LABELS.shareList[lang]}
            >
              {items.map((it, i) => (
                <button
                  key={it.id}
                  type="button"
                  className="share-thumb"
                  role="radio"
                  aria-checked={it.id === id}
                  tabIndex={it.id === id ? 0 : -1}
                  aria-label={`${i + 1}/${items.length} ${it.alt}`}
                  onClick={() => {
                    pending.current = null
                    pickedRef.current = it.id
                    setPicked(it.id)
                    setSaved(false)
                    setSendFailed(false)
                  }}
                >
                  <Thumb item={it} />
                </button>
              ))}
            </div>
            <Preview blob={blob} label={current.alt} />
            <div className="share-acts">
              <button
                type="button"
                className="share-btn note-hw"
                onClick={send}
              >
                {broken ? LABELS.shareRetry[lang] : LABELS.shareDo[lang]}
                <HandFrame name="stamp" />
              </button>
              <button
                type="button"
                className="share-btn share-close note-hw"
                onClick={() => setOpen(false)}
              >
                {LABELS.shareClose[lang]}
                <HandFrame name="form" />
              </button>
            </div>
            <p className="share-status note-hw" role="status">
              {status}
            </p>
          </div>
        </div>
      )}
    </>
  )
}
