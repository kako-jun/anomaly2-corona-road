import { Fragment, useEffect, useRef, useState } from 'react'
import type { Language } from '../utils/language'
import { stage } from '@stage/stage.config'
import { errorDetail, recordMovieError } from '../utils/openingMovieLog'
import type { MovieErrorEntry } from '../utils/openingMovieLog'
import '../styles/openingMovie.css'
import { NoiseCanvas } from './NoiseCanvas'

/** Reads of the blob after a failure during playback, before giving up (#537). */
const MAX_RELOADS = 2
/** How long one read may take to play again. */
const RELOAD_TIMEOUT_MS = 5000
/** How much of the end is played again after the movie ran out while the app was away (#540). */
const REPLAY_TAIL_SECONDS = 2

/** The words shown when the browser refuses to start the movie by itself (#540). */
const BLOCKED_TEXT = {
  ja: {
    // One sentence a line (`pre-line` in the CSS), so that no word is split.
    guide: '自動で再生できませんでした。\n「再生」を押すと始まります。',
    play: '再生',
  },
  en: {
    guide: 'Autoplay was blocked.\nPress Play to start.',
    play: 'Play',
  },
} as const

/** The skip button of the opening: the one on the playing movie, and the one the waiting noise gets after a while. */
export const OpeningSkipButton = ({
  language,
  onClick,
}: {
  language: Language
  onClick: () => void
}) => (
  <button className="opening-movie-skip" type="button" onClick={onClick}>
    {language === 'ja' ? 'スキップ' : 'Skip'}
  </button>
)

/** The movie has no sound; the original carries no audio track. */
export const OpeningMovie = ({
  src,
  language,
  preparing = false,
  startCovered = false,
  onFinish,
  onError,
}: {
  src: string
  language: Language
  /**
   * Under the fiction notice (#537): the same video element is already in the page, loading and getting its
   * decoder ready, and does not play. Nothing waits for it to say it is ready.
   */
  preparing?: boolean
  /** Mounted at the moment the waiting noise ends: the noise stays over the picture until playback has begun. */
  startCovered?: boolean
  onFinish: () => void
  onError: () => void
}) => {
  const video = useRef<HTMLVideoElement>(null)
  const [time, setTime] = useState(0)
  const stopPlayback = useRef(() => {})
  const [covered, setCovered] = useState(startCovered)
  // play() was refused until the player taps (#540). The tap calls play() through this ref, inside its handler.
  const [blocked, setBlocked] = useState(false)
  const tapPlay = useRef(() => {})
  // No subtitle over the noise of a recovery.
  const subtitle = covered
    ? undefined
    : stage.title.openingSubtitles?.find(
        line => time >= line.start && time < line.end
      )
  const callbacks = useRef({ onFinish, onError })
  callbacks.current = { onFinish, onError }
  // A failure while preparing is not shown: the same blob is read again, once.
  useEffect(() => {
    const element = video.current
    if (!element || !preparing) return
    let reloaded = false
    const failed = () => {
      recordMovieError({
        route: 'media-error',
        phase: 'prepare',
        ...errorDetail(element.error),
        currentTime: element.currentTime,
        readyState: element.readyState,
      })
      if (reloaded) return
      reloaded = true
      element.load()
    }
    element.addEventListener('error', failed)
    return () => element.removeEventListener('error', failed)
  }, [src, preparing])
  useEffect(() => {
    const element = video.current
    if (!element || preparing) return

    let pageActive = true
    let playingInForeground = false
    let playAttempt = 0
    // Recovery (#537): the noise covers the picture, the same blob is read again and goes on from `position`.
    let reloads = 0
    let reloading = false
    let waitingForTap = false
    let brokenInBackground = false
    let position = element.currentTime
    let timer: number | undefined
    // Over: skipped, finished or given up. The screen is still mounted while it fades out.
    let over = false
    const isForeground = () =>
      pageActive && document.visibilityState === 'visible'
    const log = (route: MovieErrorEntry['route'], error: unknown) =>
      recordMovieError({
        route,
        phase: reloading ? 'retry' : 'play',
        ...errorDetail(error),
        currentTime: reloading ? position : element.currentTime,
        readyState: element.readyState,
      })
    const stop = () => {
      over = true
      window.clearTimeout(timer)
    }
    stopPlayback.current = stop

    const waitForTap = (waiting: boolean) => {
      waitingForTap = waiting
      setBlocked(waiting)
    }
    const play = () => {
      const attempt = ++playAttempt
      // Pausing or reloading can reject a pending play, even after a newer play has begun.
      const isCurrent = () => !over && attempt === playAttempt && isForeground()
      void element.play().then(
        () => {
          if (!isCurrent()) return
          if (reloading) {
            reloading = false
            window.clearTimeout(timer)
          }
          // Also lifts the noise that covered the picture from the start (the movie came late, #3).
          setCovered(false)
        },
        error => {
          if (!isCurrent()) return
          if (errorDetail(error).name !== 'NotAllowedError') {
            fail('play-rejected', error)
            return
          }
          // Reading again cannot lift a refusal: neither counted nor timed, the player is asked to tap (#540).
          log('play-rejected', error)
          window.clearTimeout(timer)
          setCovered(false)
          waitForTap(true)
        }
      )
    }
    tapPlay.current = () => {
      waitForTap(false)
      play()
    }
    const reload = () => {
      reloading = true
      waitForTap(false)
      setCovered(true)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => fail('timeout'), RELOAD_TIMEOUT_MS)
      element.load()
      play()
    }
    const fail = (route: MovieErrorEntry['route'], error?: unknown) => {
      log(route, error)
      if (!reloading && element.currentTime > 0) position = element.currentTime
      if (reloads >= MAX_RELOADS) {
        stop()
        callbacks.current.onError()
        return
      }
      reloads++
      reload()
    }
    const mediaError = () => {
      if (over) return
      if (isForeground()) {
        fail('media-error', element.error)
        return
      }
      // Not counted while away: it is read again on the way back.
      log('media-error', element.error)
      if (!reloading && element.currentTime > 0) position = element.currentTime
      brokenInBackground = true
    }
    // Reading the blob again starts at 0.
    const loadedMetadata = () => {
      if (reloading) element.currentTime = position
    }

    const syncPlayback = () => {
      const foreground = isForeground()
      if (over || foreground === playingInForeground) return
      playingInForeground = foreground
      if (!foreground) {
        ++playAttempt
        window.clearTimeout(timer)
        element.pause()
        return
      }
      // An attempt cut short by leaving starts again without being counted.
      // Still waiting for the tap: coming back does not try by itself.
      if (waitingForTap && !brokenInBackground) return
      if (reloading || brokenInBackground) {
        brokenInBackground = false
        reload()
        return
      }
      // It ran out while away, which does not count as seen, and play() would start over from the beginning:
      // only the end is played again, so that it ends in the foreground (#540).
      if (element.ended && Number.isFinite(element.duration))
        element.currentTime = Math.max(
          0,
          element.duration - REPLAY_TAIL_SECONDS
        )
      play()
    }
    const pageHide = () => {
      pageActive = false
      syncPlayback()
    }
    const pageShow = () => {
      pageActive = true
      syncPlayback()
    }
    const ended = () => {
      // An event queued before playback resumed may arrive after pageshow.
      if (!over && playingInForeground && isForeground() && element.ended) {
        stop()
        callbacks.current.onFinish()
      }
    }

    element.addEventListener('ended', ended)
    element.addEventListener('error', mediaError)
    element.addEventListener('loadedmetadata', loadedMetadata)
    document.addEventListener('visibilitychange', syncPlayback)
    window.addEventListener('pagehide', pageHide)
    window.addEventListener('pageshow', pageShow)
    syncPlayback()
    // It failed while preparing and the silent read did not bring it back (nor has an event left to come).
    if (element.error && !reloading) mediaError()
    return () => {
      pageActive = false
      window.clearTimeout(timer)
      element.removeEventListener('ended', ended)
      element.removeEventListener('error', mediaError)
      element.removeEventListener('loadedmetadata', loadedMetadata)
      document.removeEventListener('visibilitychange', syncPlayback)
      window.removeEventListener('pagehide', pageHide)
      window.removeEventListener('pageshow', pageShow)
      element.pause()
    }
  }, [src, preparing])
  const skip = () => {
    stopPlayback.current()
    onFinish()
  }
  return (
    <main className="opening-movie" aria-hidden={preparing || undefined}>
      <div className="opening-movie-picture">
        <video
          ref={video}
          src={src}
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
          onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
        />
        {/* The movie has no sound: these lines are all it says, so unlike the monitor's chatter they are read out. */}
        <div
          className={subtitle ? 'movie-sub show' : 'movie-sub'}
          aria-live="polite"
          aria-atomic="true"
        >
          {subtitle &&
            (language === 'en' ? (
              <div className="en" lang="en">
                {subtitle.text.en}
              </div>
            ) : (
              <div lang="ja">
                {subtitle.text.ja.split('　').map((phrase, i) => (
                  <Fragment key={i}>
                    {i > 0 && '　'}
                    <span className="seg">{phrase}</span>
                  </Fragment>
                ))}
              </div>
            ))}
        </div>
        {covered && (
          <div className="opening-movie-noise">
            <NoiseCanvas />
          </div>
        )}
      </div>
      {blocked && (
        <div className="opening-movie-blocked" lang={language}>
          <p role="alert">{BLOCKED_TEXT[language].guide}</p>
          <button
            className="opening-movie-button"
            type="button"
            onClick={() => tapPlay.current()}
          >
            {BLOCKED_TEXT[language].play}
          </button>
        </div>
      )}
      {!preparing && <OpeningSkipButton language={language} onClick={skip} />}
    </main>
  )
}
