import './App.css'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import './styles/retro.css'
import { useGameState } from './hooks/useGameState'
import { StartScreen } from './components/StartScreen'
import { OpeningMovie, OpeningSkipButton } from './components/OpeningMovie'
import { NoiseCanvas } from './components/NoiseCanvas'
import { FictionDisclaimer } from './components/FictionDisclaimer'
import { Cabinet } from './components/Cabinet'
import { InvestigationNote } from './components/InvestigationNote'
import { GameOverScreen } from './components/GameOverScreen'
import { SaveNotice } from './components/SaveNotice'
import { InstallBanner } from './components/InstallBanner'
import { ScreenTransition } from './components/ScreenTransition'
import { buildNote } from './utils/investigationNote'
import { currentLanguage, useLanguage } from './utils/language'
import type { Language } from './utils/language'
import {
  preloadCabinet,
  preloadCameraImages,
  preloadReportNotes,
  preloadTitleNotes,
} from './utils/uiPreload'
import { downloadMovie, WAIT_SKIP_MS } from './utils/downloadMovie'
import { SAVE_KEY, load, update } from './utils/saveData'
import type { SaveData } from './utils/saveData'
import { stage } from '@stage/stage.config'
import { hasProgress, resetProgress } from './utils/shiftProgress'
import { setUpdateSafe } from './utils/swUpdate'
import { gameAudio } from './utils/audioEngine'
import { playSynth } from './utils/synthSounds'
import { playPaper, preloadPaperSounds } from './utils/paperSounds'
import { soundOnCamera, voiceToHold } from './utils/nonImageEffects'
import { runningMonitorEffects } from './utils/monitorEffects'

/**
 * Where the first-time opening is: `notice` = the fiction notice (START shows it at once; the download goes on),
 * `wait` = the notice is over and the movie is not ready (plain noise, no words, no button), `play` = the movie.
 */
type OpeningStage = 'off' | 'notice' | 'wait' | 'play'
// A save from before the opening movie existed has progress and no `opening_movie_introduced`: its player does not
// get the movie. This is read, not written, so that starting the app saves nothing (#540); START records it.
const openingSeenIn = ({ flags, loops, foundTotal, lastShift }: SaveData) =>
  Boolean(
    flags.opening_movie_seen ||
      (!flags.opening_movie_introduced && (loops || foundTotal || lastShift))
  )
const hasSeenOpening = () => openingSeenIn(load())
/** At START, before any progress of this build can be made. */
const introduceOpening = () => {
  if (load().flags.opening_movie_introduced) return
  update(cur => ({
    ...cur,
    flags: {
      ...cur.flags,
      ...(openingSeenIn(cur) ? { opening_movie_seen: true } : {}),
      opening_movie_introduced: true,
    },
  }))
}

function App() {
  const [screenKey, screen] = useScreen()
  const previousScreen = useRef(screenKey)
  useEffect(() => {
    if (
      previousScreen.current !== screenKey &&
      (screenKey === 'memo-before' || screenKey === 'result')
    ) {
      playPaper(gameAudio, screenKey === 'memo-before' ? 'a' : 'b')
    }
    previousScreen.current = screenKey
  }, [screenKey])
  useEffect(() => {
    let last = 0
    const click = (event: MouseEvent) => {
      const target = event.target
      // A button with `data-own-sound` makes its own sound instead of the click.
      if (
        !(target instanceof Element) ||
        !target.closest('button:not(:disabled):not([data-own-sound])')
      )
        return
      const now = performance.now()
      if (now - last < 90) return
      last = now
      void gameAudio.unlock().then(() => playSynth(gameAudio, 'button'))
    }
    document.addEventListener('click', click)
    return () => document.removeEventListener('click', click)
  }, [])
  return <ScreenTransition screenKey={screenKey}>{screen}</ScreenTransition>
}

function useScreen(): [string, ReactNode] {
  // The title's own download of the movie comes first: the other, low-priority preloads (paper sounds, report
  // notes, camera photos) wait for this gate, which opens once the movie has settled (done or failed), when
  // there is no movie to fetch, or when the game goes on without waiting for it (the note before a shift or a shift).
  const lowGate = useRef<{ promise: Promise<void>; open: () => void }>(null!)
  if (!lowGate.current) {
    let open = () => {}
    const promise = new Promise<void>(resolve => {
      open = resolve
    })
    lowGate.current = { promise, open }
  }
  useEffect(() => {
    let live = true
    void lowGate.current.promise.then(() => {
      if (live) preloadPaperSounds()
    })
    return () => {
      live = false
    }
  }, [])
  const ready = useRef<Promise<void>>(Promise.resolve())
  const heldVoice = useRef<string | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  // The title's start key opens the investigation note; its key starts the shift (#297).
  const [memo, setMemo] = useState(false)
  const [openingStage, setOpeningStage] = useState<OpeningStage>('off')
  // The movie's blob URL once the download has settled: `undefined` = still going, `null` = failed.
  const [movieSrc, setMovieSrc] = useState<string | null | undefined>(undefined)
  const movieEpoch = useRef(0)
  // The movie came while the noise waited: it mounts under that noise's look until it plays (no black frame).
  const startCovered = useRef(false)
  const [movieError, setMovieError] = useState(false)
  const [movieAttempt, setMovieAttempt] = useState(0)
  const [waitSkip, setWaitSkip] = useState(false)
  const movieFetch = useRef<Promise<string | null> | string | null>(null)
  const movieAbort = useRef<AbortController | null>(null)
  const starting = useRef(false)
  const startId = useRef(0)
  const [language, setLanguage] = useLanguage()
  // The ending reached in another tab closes the note (storage events re-render this): without this the note
  // would open by itself after START OVER, without START SHIFT being pressed.
  const endingReached = load().endingReached
  const movieSeen = hasSeenOpening()
  const epoch = load().epoch
  useEffect(() => {
    if (endingReached) setMemo(false)
  }, [endingReached])
  useEffect(() => {
    if (
      (openingStage === 'wait' || openingStage === 'play') &&
      (movieSeen || epoch !== movieEpoch.current)
    ) {
      setOpeningStage('off')
      setMovieSrc(undefined)
      if (movieSeen) setMemo(true)
    }
  }, [openingStage, movieSeen, epoch])
  // The notice is over and the download has settled: play, or give up (the two-choice screen).
  useEffect(() => {
    if (openingStage !== 'wait' || movieSrc === undefined) return
    if (movieSrc) setOpeningStage('play')
    else {
      setOpeningStage('off')
      setMovieSrc(undefined)
      setMovieError(true)
    }
  }, [openingStage, movieSrc])
  // The noise has gone on for long: it gets the skip button, so a download that stalls does not trap the player.
  useEffect(() => {
    if (openingStage !== 'wait' || movieSrc !== undefined) return
    const timer = window.setTimeout(() => setWaitSkip(true), WAIT_SKIP_MS)
    return () => {
      window.clearTimeout(timer)
      setWaitSkip(false)
    }
  }, [openingStage, movieSrc])
  // Bumped to re-read the save: after "start over", and when another tab changes it.
  const [, refresh] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== SAVE_KEY) return
      load()
      refresh()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  useEffect(() => {
    ready.current = preloadCabinet()
    // The report dialog's notes (this language), then the cameras' photos, come after the UI parts and the
    // fonts, at low priority; START does not wait for them (#396).
    void ready.current
      .then(() => lowGate.current.promise)
      .then(() => preloadReportNotes(currentLanguage()))
      .then(() => preloadCameraImages())
  }, [])
  // The title notes of the chosen language only (a switch fetches the other one).
  useEffect(() => {
    void preloadTitleNotes(language)
  }, [language])
  // The title's language switch (#37): the report notes of the new language are preloaded like the first ones.
  const changeLanguage = (next: Language) => {
    setLanguage(next)
    void lowGate.current.promise.then(() => preloadReportNotes(next))
  }
  // Starts a new download when the last one has failed (set by the effect below, which owns the download).
  const refetchFailedMovie = useRef(() => {})
  // Fetch the entire movie while the title is visible, only until this save has seen it.
  useEffect(() => {
    const url = stage.title.openingMovie
    if (hasSeenOpening() || endingReached || !url) {
      movieFetch.current = null
      lowGate.current.open()
      return
    }
    let controller: AbortController
    let objectUrl: string | null = null
    const download = () => {
      const own = new AbortController()
      controller = own
      movieAbort.current = own
      movieFetch.current = downloadMovie(url, own.signal)
        .then(blob => {
          if (!blob || own.signal.aborted) return null
          objectUrl = URL.createObjectURL(blob)
          return objectUrl
        })
        .catch(() => null)
        .then(source => {
          // Keep the settled result so START can show the next screen without a loading frame.
          if (movieAbort.current === own && !own.signal.aborted)
            movieFetch.current = source
          // Settled (done or failed): the low-priority preloads may begin.
          if (!own.signal.aborted) lowGate.current.open()
          return source
        })
    }
    download()
    // `null` here is a settled failure: a download in progress or done is left alone.
    refetchFailedMovie.current = () => {
      if (movieFetch.current === null) download()
    }
    return () => {
      refetchFailedMovie.current = () => {}
      controller.abort()
      if (movieAbort.current === controller) movieAbort.current = null
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [movieSeen, endingReached, epoch, movieAttempt])
  const {
    gameState,
    stats,
    cameras,
    currentCameraIndex,
    currentCamera,
    activeAnomalyHere,
    feedGlitchHere,
    dupFeedFrom,
    activeAnomalies,
    unreportedCount,
    feedback,
    ending,
    flagEvent,
    finishEnding,
    returnToTitle,
    startGame,
    switchCamera,
    reportAnomaly,
    withdrawAnomaly,
    releasePerson,
    gameTime,
  } = useGameState()
  const monitorEffects = useMemo(
    () => runningMonitorEffects(activeAnomalies),
    [activeAnomalies]
  )

  // A new version of the app is applied (reload) only while the player is on the title itself (not in a shift, a
  // result, an ending or the note before a shift), in every tab, so a reload never costs progress (#388).
  const onTitleItself =
    gameState === 'idle' &&
    !memo &&
    !loading &&
    openingStage === 'off' &&
    !movieError
  useEffect(() => {
    setUpdateSafe(onTitleItself)
  }, [onTitleItself])
  // The game goes on (the note before a shift, or a shift): the low-priority preloads no longer wait for the movie.
  useEffect(() => {
    if (memo || gameState !== 'idle') lowGate.current.open()
  }, [memo, gameState])
  // Back on the title after a failed download: fetch again ahead of START (#537).
  useEffect(() => {
    if (onTitleItself) refetchFailedMovie.current()
  }, [onTitleItself])
  useEffect(
    () => () => {
      ++startId.current
    },
    []
  )

  const enterShift = async () => {
    setLoading(true)
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      ready.current,
      new Promise<void>(resolve => {
        timer = setTimeout(resolve, 5000)
      }),
    ])
    clearTimeout(timer)
    setLoading(false)
    // If the save cannot start a shift any more (another tab reached the ending), startGame does nothing
    // and the player is back on the title.
    setMemo(false)
    startGame()
  }

  const startFromTitle = async () => {
    if (starting.current) return
    if (stage.title.openingMovie) introduceOpening()
    if (hasSeenOpening() || !stage.title.openingMovie) {
      setMemo(true)
      return
    }
    starting.current = true
    const id = ++startId.current
    const startEpoch = load().epoch
    // The download may have failed while the title was showing: try again now (#537).
    refetchFailedMovie.current()
    // The notice comes at once; the download (begun on the title) goes on under it and nothing shows its progress.
    movieEpoch.current = startEpoch
    startCovered.current = false
    setMovieSrc(undefined)
    setOpeningStage('notice')
    const source = await movieFetch.current
    if (id !== startId.current) return
    starting.current = false
    if (load().epoch !== startEpoch || load().endingReached) return
    setMovieSrc(source)
  }

  if (gameState === 'idle' && movieError) {
    return [
      'movie-error',
      <main className="opening-movie-error" lang={language}>
        <p role="alert">
          {language === 'ja'
            ? '動画を再生できませんでした。'
            : 'The movie could not be played.'}
        </p>
        <button
          className="opening-movie-button"
          type="button"
          onClick={() => {
            setMovieError(false)
            setMovieAttempt(n => n + 1)
          }}
        >
          {language === 'ja' ? '再試行' : 'Retry'}
        </button>
        <button
          className="opening-movie-button"
          type="button"
          onClick={() => {
            setMovieError(false)
            setMemo(true)
          }}
        >
          {language === 'ja' ? 'ゲームへ進む' : 'Continue'}
        </button>
      </main>,
    ]
  }

  // The fiction notice and the movie are two screens (the dip between them stays), but the movie's element is
  // the same one in both: it is mounted under the notice as soon as the download is done, to get ready (#537).
  // If the notice ends first, plain noise (no words, no progress, no button) stands in until the movie plays.
  // Seen: played to the end, or skipped (the button of the playing movie, or the one on the long-waiting noise).
  const finishOpening = () => {
    update(cur =>
      cur.epoch === movieEpoch.current
        ? { ...cur, flags: { ...cur.flags, opening_movie_seen: true } }
        : cur
    )
    setOpeningStage('off')
    setMovieSrc(undefined)
    setMemo(true)
  }

  if (gameState === 'idle' && openingStage !== 'off') {
    return [
      openingStage === 'notice' ? 'fiction-disclaimer' : 'movie',
      <>
        {movieSrc && (
          <OpeningMovie
            src={movieSrc}
            language={language}
            preparing={openingStage !== 'play'}
            startCovered={startCovered.current}
            onFinish={finishOpening}
            onError={() => {
              setOpeningStage('off')
              setMovieSrc(undefined)
              setMovieError(true)
            }}
          />
        )}
        {openingStage === 'wait' && !movieSrc && (
          <main className="opening-movie">
            <div className="opening-movie-picture">
              <div className="opening-movie-noise">
                <NoiseCanvas />
              </div>
            </div>
            {waitSkip && (
              <OpeningSkipButton
                language={language}
                onClick={() => {
                  // Stops the download that is going on; what arrives later is dropped.
                  ++startId.current
                  starting.current = false
                  movieAbort.current?.abort()
                  finishOpening()
                }}
              />
            )}
          </main>
        )}
        {openingStage === 'notice' && (
          <FictionDisclaimer
            language={language}
            onFinish={() => {
              if (load().epoch !== movieEpoch.current || load().endingReached) {
                setOpeningStage('off')
                setMovieSrc(undefined)
                return
              }
              if (hasSeenOpening()) {
                setOpeningStage('off')
                setMovieSrc(undefined)
                setMemo(true)
                return
              }
              startCovered.current = !movieSrc
              setOpeningStage(movieSrc ? 'play' : 'wait')
            }}
          />
        )}
      </>,
    ]
  }

  if (gameState === 'idle' && memo && !endingReached) {
    return [
      'memo-before',
      <>
        <InvestigationNote
          view={buildNote({ mode: 'before', save: load() }, language)}
          onAction={enterShift}
          busy={loading}
        />
        <SaveNotice />
      </>,
    ]
  }

  if (gameState === 'idle') {
    return [
      'title',
      <>
        <StartScreen
          onStart={() => void startFromTitle()}
          loading={loading}
          language={language}
          onLanguageChange={changeLanguage}
          endingReached={load().endingReached}
          hasProgress={hasProgress(load())}
          onStartOver={() => {
            resetProgress()
            refresh()
          }}
        />
        <SaveNotice />
        <InstallBanner language={language} />
      </>,
    ]
  }

  if (gameState === 'win' || gameState === 'lose') {
    return [
      'result',
      <>
        <GameOverScreen
          closing={
            ending?.closing ?? (gameState === 'win' ? 'dawn' : 'withdraw')
          }
          outcome={gameState}
          stats={stats}
          language={language}
          endingReached={load().endingReached}
          onRestart={startGame}
          onTitle={returnToTitle}
        />
        <SaveNotice />
      </>,
    ]
  }

  heldVoice.current = voiceToHold(
    activeAnomalies,
    currentCamera.id,
    heldVoice.current
  )
  return [
    'shift',
    <>
      <Cabinet
        stats={stats}
        cameras={cameras}
        currentCameraIndex={currentCameraIndex}
        currentCamera={currentCamera}
        anomalyHere={activeAnomalyHere}
        soundAnomalyHere={soundOnCamera(activeAnomalies, currentCamera.id)}
        heldVoiceId={heldVoice.current}
        feedGlitchHere={feedGlitchHere}
        dupFeedFrom={dupFeedFrom}
        monitorEffects={monitorEffects}
        openAnomalyIds={activeAnomalies
          .filter(a => !a.detectedAt)
          .map(a => a.id)}
        unreportedCount={unreportedCount}
        feedback={feedback}
        gameTime={gameTime}
        flagEvent={flagEvent}
        ending={ending?.closing ?? null}
        onEndingDone={finishEnding}
        onStoryDone={releasePerson}
        onSwitch={switchCamera}
        onReport={reportAnomaly}
        onVoiceUnavailable={withdrawAnomaly}
      />
      <SaveNotice />
    </>,
  ]
}

export default App
