import { describe, expect, it } from 'vitest'
import type { Anomaly } from '../types/game'
import { makeCameras } from '../test/factories'
import { watchedCameraView } from './watchedCamera'

const cameras = makeCameras(8)
const [first, second] = cameras

describe('watchedCameraView', () => {
  it('shows nothing of another camera or of a reported anomaly', () => {
    const running: Anomaly[] = [
      {
        id: 'dup',
        category: 'Camera',
        cameraId: first.id,
        feedGlitch: 'dupfeed',
        feedSourceCameraId: second.id,
        detectedAt: 1,
      },
    ]
    expect(watchedCameraView(running, first.id, cameras)).toEqual({
      activeAnomalyHere: undefined,
      feedGlitchHere: undefined,
      dupFeedFrom: undefined,
    })
  })

  it('borrows the source picture only on the camera the doubled feed sits on', () => {
    const running: Anomaly[] = [
      {
        id: 'dup',
        category: 'Camera',
        cameraId: first.id,
        feedGlitch: 'dupfeed',
        feedSourceCameraId: second.id,
      },
    ]
    const here = watchedCameraView(running, first.id, cameras)
    expect(here.feedGlitchHere).toBe('dupfeed')
    expect(here.dupFeedFrom).toBe(second)
    expect(
      watchedCameraView(running, second.id, cameras).dupFeedFrom
    ).toBeUndefined()
  })

  it('keeps the overlay of a reported person while it is held', () => {
    const held: Anomaly = {
      id: 'p',
      category: 'Person',
      cameraId: first.id,
      detectedAt: 1,
      hold: true,
      overlay: { url: 'p.webp', origin: { x: 0, y: 0 }, size: { w: 1, h: 1 } },
    }
    expect(watchedCameraView([held], first.id, cameras).activeAnomalyHere).toBe(
      held
    )
  })
})
