// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Anomaly, GameStats } from '../types/game'
import { pacingFor } from '../utils/endingJudge'
import { DEFAULT_CONFIG } from '../utils/gameConfig'
import { newFinalRun } from '../utils/shiftRules'
import { useGameLoop } from './useGameLoop'

describe('useGameLoop', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not spawn right after the full cap clears: the interval counts from the capped time', () => {
    const { anomalyIntervalMs, maxConcurrentAnomalies } = pacingFor(false)
    const activeAnomaliesRef = { current: [] as Anomaly[] }
    const spawnAnomaly = vi.fn(() => 'spawned' as const)
    const input = {
      gameState: 'playing' as const,
      setStats: vi.fn(),
      statsRef: { current: {} as GameStats },
      activeAnomaliesRef,
      misreportCapRef: { current: false },
      finalRunRef: { current: newFinalRun(false) },
      spawnPerson: () => false,
      spawnAnomaly,
      endShift: vi.fn(),
    }
    const { result } = renderHook(() => useGameLoop(input))
    // The clock starts at "now" of the fake timers; no frame has run yet.
    act(() => result.current())
    const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
    // A frame of the fake requestAnimationFrame is 16 ms; this margin covers a few of them.
    const margin = 100

    advance(DEFAULT_CONFIG.firstAnomalyDelayMs + margin)
    expect(spawnAnomaly).toHaveBeenCalledTimes(1)

    // The cap is full when the next interval passes, and clears half an interval later.
    activeAnomaliesRef.current = Array.from(
      { length: maxConcurrentAnomalies },
      () => ({}) as Anomaly
    )
    advance(anomalyIntervalMs)
    advance(anomalyIntervalMs / 2)
    expect(spawnAnomaly).toHaveBeenCalledTimes(1)
    activeAnomaliesRef.current = []

    advance(margin)
    expect(spawnAnomaly).toHaveBeenCalledTimes(1)
    advance(anomalyIntervalMs / 2)
    expect(spawnAnomaly).toHaveBeenCalledTimes(2)
  })
})
