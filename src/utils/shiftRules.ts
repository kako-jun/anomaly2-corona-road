import type { StagePacing } from '../types/stage'
import { judgeTimeUp } from './endingJudge'
import { DEFAULT_CONFIG } from './gameConfig'

/** How a shift ended: the closing conversation to play, and the result screen that follows. */
export interface Ending {
  closing: 'dawn' | 'withdraw' | 'ending'
  outcome: 'win' | 'lose'
}

/** What a shift knows about the story's final person. */
export interface FinalRun {
  /**
   * The final person has been found (flag saved): the rest of this shift, and later shifts, run at the story's own
   * pacing (Issue #86). Never true on a stage with no story.
   */
  found: boolean
  /** Ids that appeared after the final person was found in this shift. */
  spawned: Set<string>
  /** How many of them were reported. */
  reported: number
}

export const newFinalRun = (found: boolean): FinalRun => ({
  found,
  spawned: new Set(),
  reported: 0,
})

export interface TimeUpInput {
  /** The false-report limit has been reached. */
  misreportCapped: boolean
  final: FinalRun
  correctReports: number
}

/** How a shift ends when its time has run out. */
export const timeUpEnding = ({
  misreportCapped,
  final,
  correctReports,
}: TimeUpInput): Ending => {
  // The false-report cap was reached first (its withdraw is still waiting out the toast):
  // that came first, so it stays a withdraw/lose even though time ran out in between.
  if (misreportCapped) return { closing: 'withdraw', outcome: 'lose' }
  if (
    judgeTimeUp({
      spawnedAfterFinal: final.spawned.size,
      reportedAfterFinal: final.reported,
    }) === 'ending'
  )
    return { closing: 'ending', outcome: 'win' }
  return {
    closing: 'dawn',
    outcome:
      correctReports >= DEFAULT_CONFIG.minCorrectReports ? 'win' : 'lose',
  }
}

export interface CadenceInput {
  /** Play time now (ms). */
  elapsed: number
  /** Play time the interval is counted from. */
  lastSpawnAt: number
  firstSpawnDone: boolean
  pacing: StagePacing
  /** Anomalies not reported yet. */
  activeCount: number
}

/**
 * What an ordinary spawn does now: `wait` = the interval has not passed; `capped` = it has, but the concurrent cap is
 * full; `spawn` = try one. `interval` is the one that applied.
 */
export const spawnCadence = ({
  elapsed,
  lastSpawnAt,
  firstSpawnDone,
  pacing,
  activeCount,
}: CadenceInput): {
  step: 'wait' | 'capped' | 'spawn'
  interval: number
} => {
  const interval = firstSpawnDone
    ? pacing.anomalyIntervalMs
    : DEFAULT_CONFIG.firstAnomalyDelayMs
  if (elapsed - lastSpawnAt < interval) return { step: 'wait', interval }
  return {
    step: activeCount >= pacing.maxConcurrentAnomalies ? 'capped' : 'spawn',
    interval,
  }
}
