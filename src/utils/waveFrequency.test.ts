import { describe, expect, it } from 'vitest'
import { WAVE_PERIOD_MS, waveBaseFrequency } from './waveFrequency'

const parse = (s: string) => s.split(' ').map(Number)

describe('waveBaseFrequency', () => {
  it('starts at the still base state', () => {
    expect(parse(waveBaseFrequency(0))).toEqual([0.002, 0.03])
  })

  it('moves at once: a frame later it is already off the base state', () => {
    const [x, y] = parse(waveBaseFrequency(16))
    expect(y).toBeGreaterThan(0.03)
    expect(x).toBeGreaterThanOrEqual(0.002)
  })

  it('reaches the far state at half a period and comes back after a full one', () => {
    expect(parse(waveBaseFrequency(WAVE_PERIOD_MS / 2))).toEqual([0.003, 0.055])
    expect(parse(waveBaseFrequency(WAVE_PERIOD_MS))).toEqual([0.002, 0.03])
    expect(waveBaseFrequency(WAVE_PERIOD_MS * 3 + 700)).toBe(
      waveBaseFrequency(700)
    )
  })

  it('stays inside the two states', () => {
    for (let t = 0; t < WAVE_PERIOD_MS * 2; t += 97) {
      const [x, y] = parse(waveBaseFrequency(t))
      expect(x).toBeGreaterThanOrEqual(0.002)
      expect(x).toBeLessThanOrEqual(0.003)
      expect(y).toBeGreaterThanOrEqual(0.03)
      expect(y).toBeLessThanOrEqual(0.055)
    }
  })
})
