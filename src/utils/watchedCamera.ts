import type { Anomaly, Camera } from '../types/game'
import { showsOnCamera } from './reportTarget'

/** What the running anomalies show on the watched camera. */
export const watchedCameraView = (
  running: readonly Anomaly[],
  watchedId: number,
  cameras: readonly Camera[]
) => {
  // The image anomaly on the watched camera (the one with an overlay), if any.
  const activeAnomalyHere = running.find(
    a => a.cameraId === watchedId && (!a.detectedAt || a.hold) && a.overlay
  )
  // The feed glitch to draw now: a running (not yet reported) feed_glitch on the watched camera only (#77).
  const feedGlitchHere = running.find(
    a => showsOnCamera(a, watchedId) && !a.detectedAt && a.feedGlitch
  )?.feedGlitch

  // RT-FEED-08: the camera whose picture the watched camera shows now (only on the camera the anomaly sits on; the
  // borrowed camera itself shows its own picture, and a report from either one clears it).
  const dupFeedFromId = running.find(
    a =>
      a.feedGlitch === 'dupfeed' &&
      !a.detectedAt &&
      a.cameraId === watchedId &&
      a.feedSourceCameraId !== undefined
  )?.feedSourceCameraId
  const dupFeedFrom =
    dupFeedFromId === undefined
      ? undefined
      : cameras.find(c => c.id === dupFeedFromId)

  return { activeAnomalyHere, feedGlitchHere, dupFeedFrom }
}
