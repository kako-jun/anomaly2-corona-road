import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from './gameConfig'
import { judgeTimeUp, pacingFor } from './endingJudge'
import { ENDING_FADE, FINAL_FLAG, FINAL_PACING, isFinalFound } from './story'

describe('isFinalFound (Corona Road: the final person is the child)', () => {
  it("is true only when the final person's flag is raised", () => {
    expect(FINAL_FLAG).toBe('child')
    expect(isFinalFound({})).toBe(false)
    expect(isFinalFound({ child: false })).toBe(false)
    expect(isFinalFound({ elder3: true })).toBe(false)
    expect(isFinalFound({ child: true })).toBe(true)
  })
})

describe('pacingFor', () => {
  it('keeps the ordinary pacing before the child is found', () => {
    expect(pacingFor(false)).toEqual({
      anomalyIntervalMs: DEFAULT_CONFIG.anomalyIntervalMs,
      maxConcurrentAnomalies: DEFAULT_CONFIG.maxConcurrentAnomalies,
    })
  })
  it('makes anomalies come more often and allows more at once after it', () => {
    const p = pacingFor(true)
    expect(pacingFor(false).maxConcurrentAnomalies).toBe(4)
    expect(p.maxConcurrentAnomalies).toBe(8)
    expect(p).toEqual(FINAL_PACING)
    expect(p).toEqual({ anomalyIntervalMs: 15_000, maxConcurrentAnomalies: 8 })
    expect(p.anomalyIntervalMs).toBeLessThan(DEFAULT_CONFIG.anomalyIntervalMs)
    expect(p.maxConcurrentAnomalies).toBeGreaterThan(
      DEFAULT_CONFIG.maxConcurrentAnomalies
    )
  })
})

describe('the ending fade (#495, story.final.endingFade)', () => {
  it('is deliberately long: 3 s to black, 1.2 s black, 3 s back up', () => {
    expect(ENDING_FADE).toEqual({ outMs: 3000, holdMs: 1200, inMs: 3000 })
  })
})

describe('pacingFor on a stage with no story', () => {
  it('is the ordinary pacing whatever is asked: there is no pacing of a final person', () => {
    expect(pacingFor(true, null)).toEqual(pacingFor(false))
    expect(pacingFor(false, null)).toEqual(pacingFor(false))
  })
})

describe('judgeTimeUp', () => {
  it('is dawn when nothing appeared after the child was found (also before the child)', () => {
    expect(judgeTimeUp({ spawnedAfterFinal: 0, reportedAfterFinal: 0 })).toBe(
      'dawn'
    )
  })
  it('is the ending when some appeared and none was reported', () => {
    expect(judgeTimeUp({ spawnedAfterFinal: 1, reportedAfterFinal: 0 })).toBe(
      'ending'
    )
    expect(judgeTimeUp({ spawnedAfterFinal: 9, reportedAfterFinal: 0 })).toBe(
      'ending'
    )
  })
  it('is dawn when even one of them was reported', () => {
    expect(judgeTimeUp({ spawnedAfterFinal: 2, reportedAfterFinal: 1 })).toBe(
      'dawn'
    )
    expect(judgeTimeUp({ spawnedAfterFinal: 1, reportedAfterFinal: 1 })).toBe(
      'dawn'
    )
  })
})
