import { describe, expect, it } from 'vitest'
import { makeAnomaly } from '../test/factories'
import { autoSwitchHit } from './reportTarget'

describe('autoSwitchHit (RT-FEED-15, #458)', () => {
  const a15 = makeAnomaly({
    id: 'RT-FEED-15',
    cameraId: 2,
    category: 'Camera',
    feedGlitch: 'autoswitch',
    overlay: undefined,
  })
  const recent = { fromCameraId: 2, toCameraId: 5, at: 1000 }
  const hit = (over: Partial<Parameters<typeof autoSwitchHit>[1]> | null) =>
    autoSwitchHit(
      [a15],
      over === null ? null : { ...recent, ...over },
      5,
      'Camera',
      2000,
      10000
    )

  it('finds the anomaly of the camera the player was switched away from, inside the window', () => {
    expect(hit({})).toBe(a15)
    expect(autoSwitchHit([a15], recent, 5, 'Camera', 11000, 10000)).toBe(a15)
  })
  it('nothing after the window, on another camera, for another category, without a switch, or once reported', () => {
    expect(autoSwitchHit([a15], recent, 5, 'Camera', 11001, 10000)).toBe(
      undefined
    )
    expect(autoSwitchHit([a15], recent, 6, 'Camera', 2000, 10000)).toBe(
      undefined
    )
    expect(autoSwitchHit([a15], recent, 5, 'Object', 2000, 10000)).toBe(
      undefined
    )
    expect(hit(null)).toBeUndefined()
    expect(
      autoSwitchHit(
        [{ ...a15, detectedAt: 5 }],
        recent,
        5,
        'Camera',
        2000,
        10000
      )
    ).toBeUndefined()
  })
  it('only an RT-FEED-15 counts, not another anomaly on the camera it came from', () => {
    const other = makeAnomaly({ id: 'x', cameraId: 2 })
    expect(autoSwitchHit([other], recent, 5, 'Object', 2000, 10000)).toBe(
      undefined
    )
  })
})
