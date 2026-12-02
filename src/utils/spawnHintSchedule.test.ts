import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DialogueLedger } from './dialogueLedger'
import { createSpawnHintSchedule } from './spawnHintSchedule'

const hint = (anomaly: string, unlock?: string) => ({
  kind: 'spawn-hint' as const,
  id: `spawn-hint-${anomaly}-1`,
  when: { anomaly },
  tone: 'light' as const,
  lines: [{ who: 'A', text: anomaly }],
  ...(unlock ? { unlock } : {}),
})
const config = {
  hintEnabled: true,
  hintDelayMs: 1000,
  hintMinGapMs: 500,
  hintChance: 1,
}
const used = { usedLines: {}, usedChatter: [] }
const ledger = (...entries: ReturnType<typeof hint>[]): DialogueLedger => ({
  flags: [],
  entries,
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(100_000)
})
afterEach(() => vi.useRealTimers())

describe('createSpawnHintSchedule', () => {
  it('is due after the delay, oldest first, and spent once settled', () => {
    const readFlags = vi.fn(() => ({}))
    const hints = createSpawnHintSchedule(
      ledger(hint('a'), hint('b')),
      config,
      readFlags
    )
    hints.see(0, ['b'])
    hints.see(100, ['a', 'b'])
    expect(hints.due(used)).toEqual([])
    hints.see(1100, ['a', 'b'])
    expect(hints.due(used)).toEqual(['b', 'a'])
    hints.settle('b', 'spawn-hint-b-1')
    expect(hints.lastLines).toEqual({ b: 'spawn-hint-b-1' })
    // the wall-clock gap holds every hint back
    expect(hints.due(used)).toEqual([])
    vi.advanceTimersByTime(config.hintMinGapMs)
    expect(hints.due(used)).toEqual(['a'])
    // no gated hint in the ledger: the save is never read
    expect(readFlags).not.toHaveBeenCalled()
  })

  it('reads the flags once per opportunity for a ledger with a gated hint', () => {
    const readFlags = vi.fn(() => ({ open: true }))
    const hints = createSpawnHintSchedule(
      ledger(hint('a', 'open')),
      config,
      readFlags
    )
    hints.see(0, ['a'])
    hints.see(1000, ['a'])
    expect(hints.due(used)).toEqual(['a'])
    expect(hints.due(used)).toEqual(['a'])
    expect(readFlags).toHaveBeenCalledTimes(1)
    hints.see(1500, ['a'])
    expect(hints.due(used)).toEqual(['a'])
    expect(readFlags).toHaveBeenCalledTimes(2)
  })

  it('rolls the dice once per opportunity', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.9)
    const hints = createSpawnHintSchedule(
      ledger(hint('a')),
      { ...config, hintChance: 0.5 },
      () => ({})
    )
    hints.see(0, ['a'])
    hints.see(1000, ['a'])
    expect(hints.due(used)).toEqual([])
    expect(hints.due(used)).toEqual([])
    expect(random).toHaveBeenCalledTimes(1)
    random.mockRestore()
  })

  it('says nothing when switched off', () => {
    const hints = createSpawnHintSchedule(
      ledger(hint('a')),
      { ...config, hintEnabled: false },
      () => ({})
    )
    hints.see(0, ['a'])
    hints.see(5000, ['a'])
    expect(hints.due(used)).toEqual([])
  })
})
