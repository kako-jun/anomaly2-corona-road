import { useLayoutEffect, useState } from 'react'
import type { Camera } from '../types/game'
import { LABEL_SHUFFLE_MS, pickLabelCamera } from '../utils/cameraLabel'
import { prefersReducedMotion } from '../utils/screenTransition'

/**
 * RT-FEED-13: the camera whose label is shown instead of `own` while `active`, or undefined when not active. It is
 * drawn when `active` turns on (or the watched camera changes) and again every `LABEL_SHUFFLE_MS`; with
 * prefers-reduced-motion the first wrong label stays (no changing text).
 */
export const useShuffledCamera = (
  active: boolean,
  own: Camera,
  pool: readonly Camera[]
): Camera | undefined => {
  const [shown, setShown] = useState<Camera | undefined>(undefined)
  // a layout effect: the first wrong label is set before the browser paints, so the real one is never on screen
  useLayoutEffect(() => {
    if (!active) {
      setShown(undefined)
      return
    }
    let last: number | undefined
    const draw = () => {
      const next = pickLabelCamera(pool, own.id, last)
      last = next?.id
      setShown(next)
    }
    draw()
    if (prefersReducedMotion()) return
    const t = window.setInterval(draw, LABEL_SHUFFLE_MS)
    return () => window.clearInterval(t)
  }, [active, own.id, pool])
  // a stale pick (the player moved to another camera) is never shown as the label of the new one
  return active && shown && shown.id !== own.id ? shown : undefined
}
