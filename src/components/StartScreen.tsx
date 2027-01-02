import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import '../styles/start.css'
import { NEXT_HINT, NOTES_LABEL, titleNotes } from '../data/titleNotes'
import { gameAudio } from '../utils/audioEngine'
import type { Language } from '../utils/language'
import { playPaper } from '../utils/paperSounds'
import { nextPage, prevPage, swipeDirection } from '../utils/titlePager'
import { initialPerf, stepPerf } from '../utils/titlePerf'
import type { PerfLevel } from '../utils/titlePerf'
import { LanguageSwitch } from './LanguageSwitch'
import { ShareButton } from './ShareButton'
import { TitleNoise } from './TitleNoise'
import { stage } from '@stage/stage.config'

// The photo's drift starts at a different point of its loops (70 s and 53 s) on each load; CSS only after that.
const panOffsets = () =>
  ({
    '--start-pan-x-delay': `${-Math.floor(Math.random() * 70)}s`,
    '--start-pan-y-delay': `${-Math.floor(Math.random() * 53)}s`,
    // the blur patch (#331): loops of 61 s, 47 s and 37 s
    '--start-blur-x-delay': `${-Math.floor(Math.random() * 61)}s`,
    '--start-blur-y-delay': `${-Math.floor(Math.random() * 47)}s`,
    '--start-blur-power-delay': `${-Math.floor(Math.random() * 37)}s`,
  }) as CSSProperties

interface StartScreenProps {
  onStart: () => void
  loading?: boolean
  /** The true ending was reached: the only choice is to start over from scratch (#294). */
  endingReached?: boolean
  /** The save holds progress: START OVER is offered under the start key before the ending too (anomaly3 #117). */
  hasProgress?: boolean
  /** Wipe the progress (called after the confirmation). */
  onStartOver?: () => void
  /** The language of the notes' pictures (#292) and of the START OVER note and confirmation (#494), decided by the app. */
  language?: Language
  /** The player picked a language with the globe at the top right (#37). */
  onLanguageChange?: (language: Language) => void
}

const startKeyClass = 'key start-key'
const COUNTER_ID = stage.site.visitCounter.id
const counterEnabled =
  window.location.hostname === stage.site.visitCounter.hostname
let counterRequest: Promise<number | null> | undefined

// One increment per page load, even when React remounts the title or the player returns to it.
const visitCount = () => {
  counterRequest ??= fetch(
    `https://api.nostalgic.llll-ll.com/visit?action=increment&id=${COUNTER_ID}`
  )
    .then(response => (response.ok ? response.json() : null))
    .then(result => {
      const total = result?.data?.total
      return result?.success && Number.isSafeInteger(total) && total >= 0
        ? (total as number)
        : null
    })
    .catch(() => null)
  return counterRequest
}

/** The words above the START OVER key and in its confirmation (#494, anomaly3 #117). The key labels stay English; these follow the language. */
const OVER_NOTE: Record<Language, string> = {
  ja: '捜査は終了しました。最初からやり直せます。',
  en: 'The investigation is closed. You can start over from the beginning.',
}
const OVER_WARN: Record<Language, string> = {
  ja: '見つけた異変・捜査メモなど、すべて消えます。元には戻せません。',
  en: 'Erases everything — found anomalies, case memos, all of it. This cannot be undone.',
}

/** Before the ending the investigation is not closed: only that sentence is left out. The warning is the same (anomaly3 #117). */
const RESTART_NOTE: Record<Language, string> = {
  ja: '最初からやり直せます。',
  en: 'You can start over from the beginning.',
}

/** The lamp beside the key: green when the key can be pressed, amber while the shift is loading. */
const KeyLamp = ({ amber = false }: { amber?: boolean }) => (
  <i
    className={`lamp on ${amber ? 'amber' : 'green'} start-lamp`}
    aria-hidden="true"
  />
)

export const StartScreen = ({
  onStart,
  loading = false,
  endingReached = false,
  hasProgress = false,
  onStartOver,
  language = 'ja',
  onLanguageChange,
}: StartScreenProps) => {
  const [views, setViews] = useState<number | null>(null)
  useEffect(() => {
    if (!counterEnabled) return
    let active = true
    void visitCount().then(count => {
      if (active) setViews(count)
    })
    return () => {
      active = false
    }
  }, [])
  const [asked, setConfirming] = useState(false)
  // nothing left to erase (another tab did it): the confirmation is gone
  const canStartOver = endingReached || hasProgress
  const confirming = asked && canStartOver
  useEffect(() => {
    if (!canStartOver) setConfirming(false)
  }, [canStartOver])
  // Keyboard focus follows the confirmation: CANCEL (the safe side) when it opens, START OVER when
  // it is cancelled, and START SHIFT once the erase has taken effect.
  const cancelRef = useRef<HTMLButtonElement>(null)
  const startOverRef = useRef<HTMLButtonElement>(null)
  const goRef = useRef<HTMLButtonElement>(null)
  const focusAfter = useRef<'cancel' | 'erase' | null>(null)
  useEffect(() => {
    if (confirming) cancelRef.current?.focus()
    else if (focusAfter.current === 'cancel') {
      focusAfter.current = null
      startOverRef.current?.focus()
    }
  }, [confirming])
  // Escape cancels the confirmation wherever the focus is (a click on the margin moves it to body).
  useEffect(() => {
    if (!confirming) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      focusAfter.current = 'cancel'
      setConfirming(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [confirming])
  useEffect(() => {
    if (!endingReached && !confirming && focusAfter.current === 'erase') {
      focusAfter.current = null
      goRef.current?.focus()
    }
  }, [endingReached, confirming])
  // A held Enter must not run through the confirmation into the next key that takes the focus (anomaly3 #117).
  const noRepeat = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && e.repeat) e.preventDefault()
  }
  // Lock body scrolling only while this screen is mounted (no :has() dependency).
  useEffect(() => {
    document.body.classList.add('start-open')
    return () => document.body.classList.remove('start-open')
  }, [])

  // A slow device: the blur patch and the noise step down, once and for good (utils/titlePerf.ts, #331).
  const [perf, setPerf] = useState<PerfLevel>('full')
  useEffect(() => {
    if (typeof requestAnimationFrame !== 'function') return
    let state = initialPerf
    let id = 0
    const tick = (now: number) => {
      state = stepPerf(state, now)
      setPerf(state.level)
      if (state.level !== 'off') id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [])

  const notes = useMemo(() => titleNotes(language), [language])
  const [page, setPage] = useState(0)
  const swipeStart = useRef<number | null>(null)
  const swiped = useRef(false)
  const [pan] = useState(panOffsets)
  // Every turn of a note sounds like a sheet of the investigation note. Called from the gesture handlers only (not an
  // effect or the state updater), so mount, a language change and a re-render stay silent.
  const go = (dir: 'next' | 'prev') => {
    // An arrow key can be the page's first gesture, and it reaches this handler before the window's unlock listener.
    void gameAudio.unlock()
    playPaper(gameAudio, 'a')
    setPage(p =>
      dir === 'next' ? nextPage(p, notes.length) : prevPage(p, notes.length)
    )
  }
  const current = Math.min(page, notes.length - 1)

  return (
    <main
      className={
        perf === 'full' ? 'start-screen' : `start-screen start-perf-${perf}`
      }
      style={pan}
    >
      <div className="start-photo" aria-hidden="true">
        {/* two nested slow drifts (x outside, y inside) with different periods: no corner where the speed jumps */}
        <div className="start-pan-x">
          <img src={stage.title.logo} alt="" draggable={false} />
        </div>
        <div className="start-blur-x">
          <div className="start-blur-y">
            <div className="start-blur" />
          </div>
        </div>
        {perf !== 'off' && <TitleNoise />}
      </div>
      <h1 className="start-sr-only">{stage.title.heading}</h1>
      <ShareButton
        language={language}
        name={stage.title.full}
        url={stage.site.url}
      />
      <div className="start-meta">
        <span>v{__BUILD_DATE__}</span>
        {views !== null && <span>{views.toLocaleString()} views</span>}
        <a
          href="https://llll-ll.com/"
          aria-label={language === 'ja' ? '作者のサイト' : 'Creator’s website'}
          title={language === 'ja' ? '作者のサイト' : 'Creator’s website'}
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
            <path d="M6.906.664a1.749 1.749 0 0 1 2.187 0l5.25 4.2c.415.332.657.835.657 1.367v7.019A1.75 1.75 0 0 1 13.25 15h-3.5a.75.75 0 0 1-.75-.75V9H7v5.25a.75.75 0 0 1-.75.75h-3.5A1.75 1.75 0 0 1 1 13.25V6.23c0-.531.242-1.034.657-1.366l5.25-4.2Zm1.25 1.171a.25.25 0 0 0-.312 0l-5.25 4.2a.25.25 0 0 0-.094.196v7.019c0 .138.112.25.25.25H5.5V8.25a.75.75 0 0 1 .75-.75h3.5a.75.75 0 0 1 .75.75v5.25h2.75a.25.25 0 0 0 .25-.25V6.23a.25.25 0 0 0-.094-.195Z" />
          </svg>
        </a>
      </div>
      <LanguageSwitch language={language} onChange={onLanguageChange} />
      <div
        className={[
          'start-foot',
          !endingReached && hasProgress && 'start-foot--restart',
          confirming && 'start-foot--confirm',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <section
          className="start-notes"
          aria-label={NOTES_LABEL[language]}
          lang={language}
        >
          <button
            type="button"
            className="start-page"
            // the paper sound replaces the app's button click here
            data-own-sound
            onPointerDown={e => {
              swipeStart.current = e.clientX
              swiped.current = false
            }}
            onPointerUp={e => {
              if (swipeStart.current == null) return
              const dir = swipeDirection(e.clientX - swipeStart.current)
              swipeStart.current = null
              if (dir) {
                swiped.current = true
                go(dir)
              }
            }}
            onPointerCancel={() => {
              swipeStart.current = null
            }}
            onClick={() => {
              if (swiped.current) swiped.current = false
              else go('next')
            }}
            onKeyDown={e => {
              // a touch swipe sends no click: its mark must not swallow the click of Enter / Space
              swiped.current = false
              if (e.key === 'ArrowRight') go('next')
              else if (e.key === 'ArrowLeft') go('prev')
              else return
              e.preventDefault()
            }}
          >
            {/* every page sits in the same cell, so the block keeps the height of the tallest one and the photo above never jumps */}
            <span className="start-stack">
              {notes.map((n, i) => (
                <img
                  key={n.src}
                  className={i === current ? undefined : 'start-off'}
                  src={n.src}
                  width={n.width}
                  height={n.height}
                  style={{ '--ar': n.width / n.height } as CSSProperties}
                  alt={i === current ? n.alt : ''}
                  aria-hidden={i === current ? undefined : true}
                  draggable={false}
                />
              ))}
            </span>
            <span className="start-sr-only">{NEXT_HINT[language]}</span>
          </button>
        </section>
        <div className="start-pager">
          <span role="status" className="start-pager-status">
            <span className="start-pager-num">
              {current + 1}/{notes.length}
            </span>
            {/* the new note's words are read out when the page turns */}
            <span className="start-sr-only">{notes[current].alt}</span>
            <span className="start-pager-dots" aria-hidden="true">
              {notes.map((n, i) => (
                <i key={n.id} className={i === current ? 'on' : undefined} />
              ))}
            </span>
          </span>
        </div>

        <div className="start-deck" onKeyDown={noRepeat}>
          {endingReached || confirming ? (
            <div
              className={
                endingReached ? 'start-over' : 'start-over start-over--early'
              }
            >
              <p className="start-over-note" lang={language}>
                {(endingReached ? OVER_NOTE : RESTART_NOTE)[language]}
              </p>
              {confirming ? (
                <div className="start-over-confirm">
                  <p className="start-over-warn" role="alert" lang={language}>
                    {OVER_WARN[language]}
                  </p>
                  {/* like the report dialog: the choice on top, CANCEL below it; the same part, same width and height, only colour and word differ */}
                  <div className="start-confirm-keys">
                    <button
                      type="button"
                      className="key key-report start-key"
                      onClick={() => {
                        focusAfter.current = 'erase'
                        setConfirming(false)
                        onStartOver?.()
                      }}
                    >
                      ERASE ALL
                    </button>
                    <button
                      ref={cancelRef}
                      type="button"
                      className="key start-key"
                      onClick={() => {
                        focusAfter.current = 'cancel'
                        setConfirming(false)
                      }}
                    >
                      CANCEL
                    </button>
                  </div>
                </div>
              ) : (
                <div className="start-keyrow">
                  <KeyLamp />
                  <button
                    ref={startOverRef}
                    type="button"
                    className={startKeyClass}
                    onClick={() => setConfirming(true)}
                  >
                    START OVER
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* before the ending only a small link, over the start key (anomaly3 #117) */}
              {hasProgress && (
                <button
                  ref={startOverRef}
                  type="button"
                  className="start-restart"
                  onClick={() => setConfirming(true)}
                  disabled={loading}
                >
                  START OVER
                </button>
              )}
              <div className="start-keyrow start-go">
                <KeyLamp amber={loading} />
                <button
                  ref={goRef}
                  type="button"
                  className={startKeyClass}
                  onClick={onStart}
                  disabled={loading}
                >
                  {loading ? 'LOADING…' : 'START SHIFT'}
                </button>
              </div>
            </>
          )}
          {/* the room of START SHIFT, held empty during the confirmation before the ending: CANCEL is then never where
              START SHIFT comes back, and lies over the link that opened it */}
          {confirming && !endingReached && (
            <div className="start-keyrow start-hold" aria-hidden="true">
              <KeyLamp />
              <button
                type="button"
                className={startKeyClass}
                tabIndex={-1}
                disabled
              >
                START SHIFT
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
