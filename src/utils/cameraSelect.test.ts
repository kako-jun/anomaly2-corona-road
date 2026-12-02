import { describe, expect, it } from 'vitest'
import { makeCameras } from '../test/factories'
import { cameraIndexAfter, recentAutoAfter } from './cameraSelect'

describe('cameraIndexAfter', () => {
  it('wraps next / prev and clamps a number', () => {
    expect(cameraIndexAfter(7, 'next', 8)).toBe(0)
    expect(cameraIndexAfter(0, 'prev', 8)).toBe(7)
    expect(cameraIndexAfter(3, 'prev', 8)).toBe(2)
    expect(cameraIndexAfter(3, -4, 8)).toBe(0)
    expect(cameraIndexAfter(3, 20, 8)).toBe(7)
  })
})

describe('recentAutoAfter', () => {
  const cameras = makeCameras(8)
  const recent = { fromCameraId: 1, toCameraId: 4, at: 10 }

  it('remembers where a switch made by the game led from and to', () => {
    expect(recentAutoAfter(null, cameras, 0, 3, 'auto', 50)).toEqual({
      fromCameraId: cameras[0].id,
      toCameraId: cameras[3].id,
      at: 50,
    })
  })

  it('a self-switch to the same camera leaves nothing to remember', () => {
    expect(recentAutoAfter(recent, cameras, 2, 2, 'auto', 50)).toBeNull()
  })

  it('a hand switch away forgets it; choosing the watched camera keeps it', () => {
    expect(
      recentAutoAfter(recent, cameras, 3, 'next', undefined, 50)
    ).toBeNull()
    expect(recentAutoAfter(recent, cameras, 3, 3, undefined, 50)).toBe(recent)
  })
})
