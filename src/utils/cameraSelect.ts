import type { Camera } from '../types/game'
import type { RecentAutoSwitch } from './reportTarget'

export type SwitchTo = 'next' | 'prev' | number

/** The camera index a switch leads to from `here`: a number is clamped to the cameras, next / prev wrap around. */
export const cameraIndexAfter = (
  here: number,
  to: SwitchTo,
  length: number
): number => {
  if (typeof to === 'number') return Math.max(0, Math.min(length - 1, to))
  if (to === 'next') return (here + 1) % length
  return here === 0 ? length - 1 : here - 1
}

/**
 * RT-FEED-15: the remembered self-switch after one more switch. A switch the game made itself (`auto`) remembers where
 * it led from and to. A hand switch closes the window ("until the player leaves the camera the game switched them to");
 * choosing the camera they are already on is not leaving it.
 */
export const recentAutoAfter = (
  recent: RecentAutoSwitch | null,
  cameras: readonly Camera[],
  here: number,
  to: SwitchTo,
  source: 'auto' | undefined,
  now: number
): RecentAutoSwitch | null => {
  const target = cameraIndexAfter(here, to, cameras.length)
  if (source === 'auto' && typeof to === 'number') {
    const from = cameras[here]
    const into = cameras[target]
    return from && into && from.id !== into.id
      ? { fromCameraId: from.id, toCameraId: into.id, at: now }
      : null
  }
  return target !== here ? null : recent
}
