import { useState, useEffect, useCallback, useRef } from 'react'
import { GameState, GameStats, Anomaly, AnomalyCategory } from '../types/game'
import { DEFAULT_CONFIG, CAMERAS, msToGameTime } from '../utils/gameConfig'
import { FINAL_FLAG, isFinalFound } from '../utils/story'
import { load } from '../utils/saveData'
import { isGated } from '../utils/anomalyData'
import { forcedSpawnIds } from '../utils/forcedSpawn'
import { resetVoiceHistory } from '../utils/voiceSounds'
import {
  duePerson,
  flagOfTrigger,
  raiseFlagsAtStart,
  raiseTrigger,
  recordFound,
  recordShiftEnd,
  shiftDurationMs,
  recordEndingReached,
} from '../utils/shiftProgress'
import {
  dropReleasedPerson,
  judgeReport,
  markReported,
} from '../utils/reportJudge'
import { drawAnomaly, placeStoryPerson } from '../utils/spawn'
import { newFinalRun, type Ending } from '../utils/shiftRules'
import { watchedCameraView } from '../utils/watchedCamera'
import { preloadOverlays } from '../data/anomalyLedger'
import { isOverlayReady, warmOverlay } from '../utils/preload'
import { useCameraSelection } from './useCameraSelection'
import { useFlagEvents } from './useFlagEvents'
import { useGameLoop } from './useGameLoop'

export type { Ending }

export type FeedbackKind = 'correct' | 'wrong' | null

export interface Feedback {
  id: number
  kind: Exclude<FeedbackKind, null>
  message: string
  /** Wrong reports only: the anomaly showing on the watched camera at that moment (null = none). */
  anomalyId?: string | null
}

// Dev only (`?force=<id,...>`, ignored by a production build): the draw gives only these non-image anomalies (#442).
const FORCED_SPAWN = forcedSpawnIds(window.location.search, import.meta.env.DEV)

const TOAST_MS = 1500

export const useGameState = () => {
  const [gameState, setGameState] = useState<GameState>('idle')
  const [stats, setStats] = useState<GameStats>({
    currentTime: 0,
    correctReports: 0,
    misreports: 0,
    totalAnomalies: 0,
    detectedAnomalies: 0,
  })
  const [activeAnomalies, setActiveAnomalies] = useState<Anomaly[]>([])
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [ending, setEnding] = useState<Ending | null>(null)
  const { flagEvent, raisedRef, beginShiftFlags, raiseFlags, announce } =
    useFlagEvents()

  // Refs hold the latest game state so the rAF loop and event handlers
  // avoid stale closures without forcing the loop to be re-created on every spawn.
  const statsRef = useRef(stats)
  const activeAnomaliesRef = useRef(activeAnomalies)
  const feedbackIdRef = useRef(0)
  // Set when the shift is over (the closing conversation is playing); blocks further reports and a second end.
  const endedRef = useRef(false)
  // Set when the false-report limit is reached: reports stop being accepted while the withdraw ending is pending.
  const misreportCapRef = useRef(false)
  const endingRef = useRef<Ending | null>(null)
  // Ledger ids already shown this shift (no repeats within a shift).
  const usedLedgerIdsRef = useRef<Set<string>>(new Set())
  // Per group (#427): the id found last before the group was refilled, avoided on the next draw from that group.
  // Deliberately kept across shifts and START OVER (the ref lives as long as the page): it is only a one-draw preference
  // for variety, never a rule, and a draw falls back to it when the group has no other choice.
  const avoidNextRef = useRef<Map<string, string>>(new Map())
  // The story's final person in this shift: found yet, and what appeared / was reported since.
  const finalRunRef = useRef(newFinalRun(false))
  // The final person's foreshadowing conversation (the `finalDue` trigger flag) has been played to its end (#430).
  const preludeDoneRef = useRef(false)
  // For the investigation note (#297): distinct finds before this shift.
  const startUniqueRef = useRef(0)
  // The ids correctly reported in this shift (#455), in report order, no duplicates: the result's share sheet.
  const shiftFoundRef = useRef<string[]>([])

  useEffect(() => {
    statsRef.current = stats
  }, [stats])
  const {
    currentCameraIndex,
    setCurrentCameraIndex,
    currentIndexRef,
    recentAutoRef,
    switchCamera,
  } = useCameraSelection()
  useEffect(() => {
    activeAnomaliesRef.current = activeAnomalies
  }, [activeAnomalies])

  /**
   * Take back a running anomaly that can never be shown (a voice whose file failed to load for good, #407): it counts
   * as if it never appeared - gone from the slots, the cap, the REPORT lamp and the false-report check - and its id
   * stays used, so it is not drawn again this shift. A reported or unknown id is left alone.
   */
  const withdrawAnomaly = useCallback((id: string) => {
    if (!activeAnomaliesRef.current.some(a => a.id === id && !a.detectedAt))
      return
    activeAnomaliesRef.current = activeAnomaliesRef.current.filter(
      a => a.id !== id || a.detectedAt
    )
    setActiveAnomalies(prev => prev.filter(a => a.id !== id || a.detectedAt))
    setStats(prev => ({
      ...prev,
      totalAnomalies: Math.max(0, prev.totalAnomalies - 1),
    }))
    finalRunRef.current.spawned.delete(id)
  }, [])

  const pushFeedback = useCallback(
    (
      kind: Exclude<FeedbackKind, null>,
      message: string,
      anomalyId?: string | null
    ) => {
      feedbackIdRef.current += 1
      setFeedback({ id: feedbackIdRef.current, kind, message, anomalyId })
    },
    []
  )

  const clearFeedback = useCallback((id: number) => {
    setFeedback(prev => (prev && prev.id === id ? null : prev))
  }, [])

  /**
   * The shift is over: count the loop and hand over to the closing conversation (`Cabinet` plays it,
   * then calls `finishEnding`). 'dawn' = time ran out, 'withdraw' = too many false reports,
   * 'ending' = time ran out after the story's final person was found without reporting any anomaly that appeared
   * since (Issue #86; it counts as a win and one loop, like dawn). Never on a stage with no story.
   */
  const endShift = useCallback(
    (closing: Ending['closing'], outcome: Ending['outcome']) => {
      if (endedRef.current) return
      endedRef.current = true
      recordShiftEnd({
        found: statsRef.current.correctReports,
        fresh: Math.max(0, load().foundIds.length - startUniqueRef.current),
        misreports: statsRef.current.misreports,
        durationMs: shiftDurationMs(closing, statsRef.current.currentTime),
        closing,
        raised: [...raisedRef.current],
        foundIds: [...shiftFoundRef.current],
      })
      if (closing === 'ending') recordEndingReached()
      const e = { closing, outcome }
      endingRef.current = e
      setEnding(e)
      setGameState('ending')
    },
    [raisedRef]
  )

  const returnToTitle = useCallback(() => setGameState('idle'), [])

  const finishEnding = useCallback(() => {
    const e = endingRef.current
    if (e) setGameState(e.outcome)
  }, [])

  // Ref-symmetric report — same pattern as the game loop, so we never depend on
  // freshly-rendered `cameras` / `activeAnomalies` props inside the callback.
  const reportAnomaly = useCallback(
    (category: AnomalyCategory) => {
      if (endedRef.current || misreportCapRef.current) return
      const currentCamera = CAMERAS[currentIndexRef.current]
      const verdict = judgeReport(
        activeAnomaliesRef.current,
        currentCamera.id,
        category,
        recentAutoRef.current,
        performance.now()
      )
      if (verdict.kind === 'ignored') return

      if (verdict.kind === 'hit') {
        const { id } = verdict.anomaly
        setStats(prev => ({
          ...prev,
          correctReports: prev.correctReports + 1,
          detectedAnomalies: prev.detectedAnomalies + 1,
        }))
        const raised = recordFound(id)
        if (!shiftFoundRef.current.includes(id)) shiftFoundRef.current.push(id)
        // The ref is updated here too (not only by the effect after render), so a withdrawal in the same tick sees
        // this anomaly as reported and leaves it alone.
        const reportedAt = statsRef.current.currentTime
        const mark = (list: Anomaly[]) =>
          markReported(list, id, reportedAt, raised)
        activeAnomaliesRef.current = mark(activeAnomaliesRef.current)
        // The state update is a function of the latest state (not the ref's value), so an anomaly that spawned in
        // the same batch is not overwritten.
        setActiveAnomalies(mark)
        // The category the player chose, never the ledger's first one: a ledger may accept several, and the
        // player must not see that (#423).
        pushFeedback('correct', `CONFIRMED — ${category}`)
        if (finalRunRef.current.spawned.has(id)) {
          finalRunRef.current.reported += 1
        }
        if (FINAL_FLAG !== null && raised.includes(FINAL_FLAG))
          finalRunRef.current.found = true
        raiseFlags(raised)
        return
      }

      // Misreport — pure state, no setGameState inside the updater (React StrictMode safe).
      const newMisreports = statsRef.current.misreports + 1
      setStats(prev => ({ ...prev, misreports: prev.misreports + 1 }))
      pushFeedback(
        'wrong',
        `FALSE REPORT — ${verdict.reason}`,
        verdict.anomalyId
      )
      if (newMisreports >= DEFAULT_CONFIG.maxMisreports) {
        misreportCapRef.current = true
        // Brief delay so the result OSD is visible before the game-over screen.
        window.setTimeout(() => endShift('withdraw', 'lose'), TOAST_MS)
      }
    },
    [pushFeedback, endShift, raiseFlags, currentIndexRef, recentAutoRef]
  )

  /**
   * The story person (#430) whose conditions hold appears at once: the subtitle for the final person's arrival is raised
   * first, then the person is placed on its fixed camera if that is free and not the watched one (otherwise it waits).
   * It takes a slot like any anomaly but is not held back by the concurrent cap. Returns whether one appeared.
   */
  const spawnPerson = useCallback((): boolean => {
    const running = activeAnomaliesRef.current
    // A person is already out there waiting to be reported: nothing to do (and no save is read).
    if (running.some(a => a.storyFlag && !a.detectedAt)) return false
    const flag = duePerson(load())
    if (flag === null || FORCED_SPAWN !== null) return false
    if (flag === FINAL_FLAG) {
      // The final person comes only after the foreshadowing conversation has been played to its end (#430).
      announce(raiseTrigger('finalDue'))
      if (flagOfTrigger('finalDue') !== undefined && !preludeDoneRef.current)
        return false
    }
    const person = placeStoryPerson(
      running,
      flag,
      CAMERAS[currentIndexRef.current]?.id
    )
    if (!person) return false
    activeAnomaliesRef.current = [...activeAnomaliesRef.current, person]
    setActiveAnomalies(prev => [...prev, person])
    setStats(prev => ({ ...prev, totalAnomalies: prev.totalAnomalies + 1 }))
    return true
  }, [announce, currentIndexRef])

  /** The conversation of a story person's flag has ended: its picture goes now (#430). */
  const releasePerson = useCallback((flag: string) => {
    if (flag === flagOfTrigger('finalDue')) preludeDoneRef.current = true
    const drop = (list: Anomaly[]) => dropReleasedPerson(list, flag)
    activeAnomaliesRef.current = drop(activeAnomaliesRef.current)
    setActiveAnomalies(drop)
  }, [])

  /**
   * One ordinary appearance (the draw is `drawAnomaly`, src/utils/spawn.ts).
   * 'spawned'  - an anomaly was added.
   * 'no-free-camera' / 'exhausted' - nothing was: see `Draw`.
   */
  const spawnAnomaly = useCallback(():
    | 'spawned'
    | 'no-free-camera'
    | 'exhausted' => {
    const drawn = drawAnomaly({
      running: activeAnomaliesRef.current,
      watchedId: CAMERAS[currentIndexRef.current]?.id,
      used: usedLedgerIdsRef.current,
      avoidNext: avoidNextRef.current,
      forced: FORCED_SPAWN,
      overlay: { ready: isOverlayReady, request: url => void warmOverlay(url) },
    })
    if (typeof drawn === 'string') return drawn
    // The first anomaly of the gated group to appear is announced once, by subtitle only (#430).
    if (isGated(drawn.entry)) announce(raiseTrigger('gatedAppeared'))
    if (finalRunRef.current.found)
      finalRunRef.current.spawned.add(drawn.entry.id)
    activeAnomaliesRef.current = [...activeAnomaliesRef.current, drawn.anomaly]
    setActiveAnomalies(prev => [...prev, drawn.anomaly])
    setStats(prev => ({
      ...prev,
      totalAnomalies: prev.totalAnomalies + 1,
    }))
    return 'spawned'
  }, [announce, currentIndexRef])

  // Warm the cache for the overlay images once play starts (runs once per page, see preload.ts).
  useEffect(() => {
    if (gameState === 'playing') preloadOverlays()
  }, [gameState])

  // Game loop (src/hooks/useGameLoop.ts). Kept between the preload and the toast effects.
  const restartClock = useGameLoop({
    gameState,
    setStats,
    statsRef,
    activeAnomaliesRef,
    misreportCapRef,
    finalRunRef,
    spawnPerson,
    spawnAnomaly,
    endShift,
  })

  const startGame = useCallback(() => {
    // After the true ending the save cannot start a shift; the title offers "start over" only (#294).
    if (load().endingReached) return
    resetVoiceHistory()
    setStats({
      currentTime: 0,
      correctReports: 0,
      misreports: 0,
      totalAnomalies: 0,
      detectedAnomalies: 0,
    })
    usedLedgerIdsRef.current = new Set()
    setActiveAnomalies([])
    setFeedback(null)
    setEnding(null)
    endedRef.current = false
    misreportCapRef.current = false
    endingRef.current = null
    // Flags that became true between shifts (loop-based ones) cut in once the shift is running.
    const raised = raiseFlagsAtStart()
    shiftFoundRef.current = []
    startUniqueRef.current = load().foundIds.length
    // The flag is saved, so a shift that starts after the final person was found is such a shift from the start.
    finalRunRef.current = newFinalRun(isFinalFound(load().flags))
    {
      // Played in an earlier shift (raised and no longer waiting) counts as done; one waiting plays at this start.
      const prelude = flagOfTrigger('finalDue')
      const cur = load()
      preludeDoneRef.current =
        prelude !== undefined &&
        cur.flags[prelude] === true &&
        !cur.pendingStories.includes(prelude)
    }
    beginShiftFlags(raised)
    setCurrentCameraIndex(0)
    restartClock()
    setGameState('playing')
  }, [beginShiftFlags, setCurrentCameraIndex, restartClock])

  useEffect(() => {
    if (!feedback) return
    const id = feedback.id
    const timer = window.setTimeout(() => clearFeedback(id), TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [feedback, clearFeedback])

  const { activeAnomalyHere, feedGlitchHere, dupFeedFrom } = watchedCameraView(
    activeAnomalies,
    CAMERAS[currentCameraIndex].id,
    CAMERAS
  )

  const unreportedCount = activeAnomalies.filter(a => !a.detectedAt).length

  return {
    gameState,
    stats,
    cameras: CAMERAS,
    currentCameraIndex,
    currentCamera: CAMERAS[currentCameraIndex],
    activeAnomalies,
    activeAnomalyHere,
    feedGlitchHere,
    dupFeedFrom,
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
    gameTime: msToGameTime(stats.currentTime),
  }
}
