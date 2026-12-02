import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { Language } from '../utils/language'
import { prefersReducedMotion } from '../utils/screenTransition'
import '../styles/fictionDisclaimer.css'

/** The notice's own timing, not tied to the screen transitions (#540). */
const FADE_MS = 3000
const HOLD_MS = 3000

export const FictionDisclaimer = ({
  language,
  onFinish,
}: {
  language: Language
  onFinish: () => void
}) => {
  const [visible, setVisible] = useState(false)
  const [fadingOut, setFadingOut] = useState(false)
  const picture = useRef<HTMLDivElement>(null)
  const lines =
    language === 'ja'
      ? [
          'この記録に登場する人物・団体・事件はフィクションです。',
          '実在の人物・団体・事件とは関係ありません。',
        ]
      : [
          'The people, groups, and events here are fictional.',
          'Unrelated to real people, groups, or events.',
        ]
  const finish = useRef(onFinish)
  finish.current = onFinish

  useEffect(() => {
    const reduced = prefersReducedMotion()
    const fadeOutAt = reduced ? HOLD_MS : FADE_MS + HOLD_MS
    const finishAt = reduced ? HOLD_MS : FADE_MS * 2 + HOLD_MS
    // Only the time in the foreground counts (#540): leaving stops the clock, coming back goes on with the rest.
    let shown = 0
    let since: number | null = null
    let pageActive = true
    let fadeIn = 0
    let holdTimer: number | undefined
    let finishTimer: number | undefined
    const stop = () => {
      cancelAnimationFrame(fadeIn)
      clearTimeout(holdTimer)
      clearTimeout(finishTimer)
    }
    const sync = () => {
      const foreground = pageActive && document.visibilityState === 'visible'
      if (foreground === (since !== null)) return
      if (since !== null) {
        shown += performance.now() - since
        since = null
        stop()
        return
      }
      since = performance.now()
      if (shown < fadeOutAt) {
        fadeIn = requestAnimationFrame(() => setVisible(true))
        holdTimer = window.setTimeout(() => {
          setVisible(false)
          setFadingOut(true)
        }, fadeOutAt - shown)
      }
      finishTimer = window.setTimeout(() => finish.current(), finishAt - shown)
    }
    const pageHide = () => {
      pageActive = false
      sync()
    }
    const pageShow = () => {
      pageActive = true
      sync()
    }
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pagehide', pageHide)
    window.addEventListener('pageshow', pageShow)
    sync()
    return () => {
      stop()
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pagehide', pageHide)
      window.removeEventListener('pageshow', pageShow)
    }
  }, [])

  useLayoutEffect(() => {
    const element = picture.current
    if (!element) return
    const fitText = (width: number) => {
      if (width <= 0) return

      // Always measure from the subtitle-sized maximum. Measuring after a prior
      // shrink makes the next ResizeObserver pass see a different width and can
      // bounce between the maximum and the fitted size.
      const maxFontSize = width * 0.049
      element.style.setProperty('--notice-font-size', `${maxFontSize}px`)
      const textWidths = [
        ...element.querySelectorAll<HTMLElement>('.notice-line'),
      ].map(line => line.getBoundingClientRect().width)
      const widest = Math.max(0, ...textWidths)
      if (widest > width)
        element.style.setProperty(
          '--notice-font-size',
          `${(maxFontSize * (width / widest)).toFixed(2)}px`
        )
    }
    let observedWidth = element.getBoundingClientRect().width
    fitText(observedWidth)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const width = element.getBoundingClientRect().width
      // Fitting changes the picture's height. Ignore those notifications and
      // only remeasure when its responsive 9:16 width has actually changed.
      if (Math.abs(width - observedWidth) < 0.01) return
      observedWidth = width
      fitText(width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [language])

  return (
    <main
      className={[
        'fiction-disclaimer',
        visible && 'is-visible',
        fadingOut && 'is-fading-out',
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        {
          '--disclaimer-fade-in-ms': `${FADE_MS}ms`,
          '--disclaimer-fade-out-ms': `${FADE_MS}ms`,
        } as CSSProperties
      }
    >
      {/* role="alert": read out when it appears (a live region mounted with its words already in it may not be). */}
      <div className="fiction-disclaimer-picture" ref={picture} role="alert">
        <p lang={language === 'ja' ? 'ja' : 'en'}>
          {lines.map((line, i) => (
            <span className="notice-line" key={i}>
              {line}
            </span>
          ))}
        </p>
      </div>
    </main>
  )
}
