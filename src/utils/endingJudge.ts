import { DEFAULT_CONFIG } from './gameConfig'
import { FINAL_PACING } from './story'
import type { StagePacing } from '../types/stage'

/**
 * Spawn cadence and concurrent cap: the story's own (`story.final.pacing`) once
 * the final person is found. A stage with no story has no such pacing, so it is always the default.
 */
export const pacingFor = (
  finalFound: boolean,
  finalPacing: StagePacing | null = FINAL_PACING
): StagePacing =>
  finalFound && finalPacing
    ? finalPacing
    : {
        anomalyIntervalMs: DEFAULT_CONFIG.anomalyIntervalMs,
        maxConcurrentAnomalies: DEFAULT_CONFIG.maxConcurrentAnomalies,
      }

export interface TimeUpFacts {
  /** Anomalies that appeared in this shift after the final person was found. */
  spawnedAfterFinal: number
  /** Correct reports of those anomalies (older ones and false reports do not count). */
  reportedAfterFinal: number
}

/**
 * Time ran out: the true ending when anomalies appeared after the final person was found and not one of
 * them was reported. Otherwise the ordinary dawn. Withdraw (too many false reports) never reaches
 * here as an ending; the caller decides that first. On a stage with no story the final person is never
 * found, so nothing "appeared after" and the answer is always dawn.
 */
export const judgeTimeUp = (f: TimeUpFacts): 'ending' | 'dawn' =>
  f.spawnedAfterFinal >= 1 && f.reportedAfterFinal === 0 ? 'ending' : 'dawn'
