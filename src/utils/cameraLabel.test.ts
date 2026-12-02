import { describe, expect, it } from 'vitest'
import { makeCameras } from '../test/factories'
import { LABEL_SHUFFLE_MS, pickLabelCamera } from './cameraLabel'

describe('pickLabelCamera (RT-FEED-13)', () => {
  const pool = makeCameras(8)
  it('never the camera itself nor the one shown last, and reaches every other camera', () => {
    const seen = new Set<number>()
    for (let i = 0; i < 60; i++) {
      const c = pickLabelCamera(pool, 3, 5, () => i / 60)
      expect(c).toBeDefined()
      expect(c!.id).not.toBe(3)
      expect(c!.id).not.toBe(5)
      seen.add(c!.id)
    }
    expect(seen).toEqual(new Set([1, 2, 4, 6, 7, 8]))
  })
  it('with a single other camera it is chosen again (the previous one is dropped only when there is a choice)', () => {
    expect(pickLabelCamera(makeCameras(2), 1, 2)?.id).toBe(2)
    expect(pickLabelCamera(makeCameras(1), 1, undefined)).toBeUndefined()
  })
  it('changes at a readable pace (PROVISIONAL), well under the flashing limit', () => {
    expect(LABEL_SHUFFLE_MS).toBeGreaterThanOrEqual(1000)
  })
})
