import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from './gameConfig'
import { newFinalRun, spawnCadence, timeUpEnding } from './shiftRules'

const quiet = {
  misreportCapped: false,
  final: newFinalRun(false),
  correctReports: 0,
}

describe('timeUpEnding', () => {
  it('is a dawn, won from the quota on', () => {
    expect(timeUpEnding(quiet)).toEqual({ closing: 'dawn', outcome: 'lose' })
    expect(
      timeUpEnding({
        ...quiet,
        correctReports: DEFAULT_CONFIG.minCorrectReports,
      })
    ).toEqual({ closing: 'dawn', outcome: 'win' })
  })

  it('is the ending when nothing that appeared after the final person was reported', () => {
    const final = { found: true, spawned: new Set(['a']), reported: 0 }
    expect(timeUpEnding({ ...quiet, final })).toEqual({
      closing: 'ending',
      outcome: 'win',
    })
    expect(
      timeUpEnding({ ...quiet, final: { ...final, reported: 1 } }).closing
    ).toBe('dawn')
  })

  it('stays a withdraw when the false-report limit came first', () => {
    const final = { found: true, spawned: new Set(['a']), reported: 0 }
    expect(timeUpEnding({ ...quiet, final, misreportCapped: true })).toEqual({
      closing: 'withdraw',
      outcome: 'lose',
    })
  })
})

describe('spawnCadence', () => {
  const pacing = { anomalyIntervalMs: 1000, maxConcurrentAnomalies: 2 }
  const base = {
    elapsed: 5000,
    lastSpawnAt: 4000,
    firstSpawnDone: true,
    pacing,
    activeCount: 0,
  }

  it('waits for the first delay, then for the interval of the pacing', () => {
    expect(
      spawnCadence({
        ...base,
        firstSpawnDone: false,
        lastSpawnAt: 0,
        elapsed: DEFAULT_CONFIG.firstAnomalyDelayMs - 1,
      }).step
    ).toBe('wait')
    expect(spawnCadence(base)).toEqual({ step: 'spawn', interval: 1000 })
    expect(spawnCadence({ ...base, elapsed: 4999 }).step).toBe('wait')
  })

  it('is capped at the concurrent limit', () => {
    expect(spawnCadence({ ...base, activeCount: 2 }).step).toBe('capped')
    expect(spawnCadence({ ...base, activeCount: 2, elapsed: 4999 }).step).toBe(
      'wait'
    )
  })
})
