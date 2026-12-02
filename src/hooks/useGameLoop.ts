import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react'
import type { Anomaly, GameState, GameStats } from '../types/game'
import { pacingFor } from '../utils/endingJudge'
import { DEFAULT_CONFIG } from '../utils/gameConfig'
import {
  spawnCadence,
  timeUpEnding,
  type Ending,
  type FinalRun,
} from '../utils/shiftRules'

/** When a spawn could not happen only for lack of a free camera, try again after this (not every frame). */
const SPAWN_RETRY_MS = 1000
/** How often the game looks whether a story person (#430) may appear now (real time; they come "at once"). */
const PERSON_CHECK_MS = 250

export interface GameLoopInput {
  gameState: GameState
  setStats: Dispatch<SetStateAction<GameStats>>
  statsRef: MutableRefObject<GameStats>
  activeAnomaliesRef: MutableRefObject<Anomaly[]>
  /** The false-report limit has been reached. */
  misreportCapRef: MutableRefObject<boolean>
  finalRunRef: MutableRefObject<FinalRun>
  spawnPerson: () => boolean
  spawnAnomaly: () => 'spawned' | 'no-free-camera' | 'exhausted'
  endShift: (closing: Ending['closing'], outcome: Ending['outcome']) => void
}

/**
 * The clock of a running shift: play time, the end of the shift, and when to call for the next appearance. It runs
 * while `gameState` is 'playing'. Returns `restartClock`, to be called when a shift starts.
 */
export const useGameLoop = ({
  gameState,
  setStats,
  statsRef,
  activeAnomaliesRef,
  misreportCapRef,
  finalRunRef,
  spawnPerson,
  spawnAnomaly,
  endShift,
}: GameLoopInput) => {
  const startTimeRef = useRef<number>(0)
  const lastAnomalyTimeRef = useRef<number>(0)
  const firstSpawnDoneRef = useRef<boolean>(false)
  const lastPersonCheckRef = useRef(0)
  // Set once every ledger entry has been used: spawning stops for the rest of the shift.
  const ledgerExhaustedRef = useRef(false)

  const restartClock = useCallback(() => {
    ledgerExhaustedRef.current = false
    lastPersonCheckRef.current = 0
    startTimeRef.current = Date.now()
    lastAnomalyTimeRef.current = 0
    firstSpawnDoneRef.current = false
  }, [])

  // Built once per gameState transition; reads everything through refs. The refs and `setStats` never change.
  useEffect(() => {
    if (gameState !== 'playing') return

    let frame = 0
    const tick = () => {
      const elapsed = Date.now() - startTimeRef.current
      setStats(prev =>
        prev.currentTime === elapsed ? prev : { ...prev, currentTime: elapsed }
      )

      if (elapsed >= DEFAULT_CONFIG.totalDurationMs) {
        const end = timeUpEnding({
          misreportCapped: misreportCapRef.current,
          final: finalRunRef.current,
          correctReports: statsRef.current.correctReports,
        })
        endShift(end.closing, end.outcome)
        return
      }

      // A story person whose conditions hold comes at once, ahead of the ordinary draw (#430).
      if (elapsed - lastPersonCheckRef.current >= PERSON_CHECK_MS) {
        lastPersonCheckRef.current = elapsed
        spawnPerson()
      }

      if (!ledgerExhaustedRef.current) {
        const { step, interval } = spawnCadence({
          elapsed,
          lastSpawnAt: lastAnomalyTimeRef.current,
          firstSpawnDone: firstSpawnDoneRef.current,
          pacing: pacingFor(finalRunRef.current.found),
          activeCount: activeAnomaliesRef.current.filter(a => !a.detectedAt)
            .length,
        })
        if (step === 'capped') {
          // Advance the cadence even when the cap blocks the spawn — otherwise
          // clearing the cap immediately triggers a back-to-back burst.
          lastAnomalyTimeRef.current = elapsed
        } else if (step === 'spawn') {
          const result = spawnAnomaly()
          if (result === 'spawned') {
            lastAnomalyTimeRef.current = elapsed
            firstSpawnDoneRef.current = true
          } else if (result === 'exhausted') {
            ledgerExhaustedRef.current = true
          } else {
            // A failed attempt does not use up the interval: retry shortly (not every frame).
            lastAnomalyTimeRef.current = elapsed - interval + SPAWN_RETRY_MS
          }
        }
      }

      frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [
    gameState,
    spawnAnomaly,
    spawnPerson,
    endShift,
    setStats,
    statsRef,
    activeAnomaliesRef,
    misreportCapRef,
    finalRunRef,
  ])

  return restartClock
}
