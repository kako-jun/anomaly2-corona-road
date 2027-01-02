// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { emptySave, load, update } from './saveData'
import type { SaveData } from './saveData'
import { hasProgress, resetProgress } from './shiftProgress'

const save = (part: Partial<SaveData>): SaveData => ({
  ...emptySave(),
  ...part,
})

describe('hasProgress (anomaly3 #117)', () => {
  beforeEach(() => localStorage.clear())

  it.each<[string, Partial<SaveData>]>([
    ['flags', { flags: { opening_movie_seen: true } }],
    ['usedChatter', { usedChatter: ['a'] }],
    [
      'lastShift',
      {
        lastShift: {
          found: 0,
          fresh: 0,
          misreports: 0,
          durationMs: 1,
          closing: 'withdraw',
          raised: [],
        },
      },
    ],
  ])('is true with %s only', (_, part) => {
    expect(hasProgress(save(part))).toBe(true)
  })

  it('is false for an empty save, also with a generation number and settings', () => {
    expect(hasProgress(load())).toBe(false)
    expect(hasProgress(save({ epoch: 3, settings: { volume: 40 } }))).toBe(
      false
    )
  })

  it('is false right after resetProgress', () => {
    update(cur => ({
      ...cur,
      loops: 2,
      flags: { a: true },
      settings: { volume: 40 },
    }))
    expect(hasProgress(load())).toBe(true)
    resetProgress()
    expect(hasProgress(load())).toBe(false)
  })
})
