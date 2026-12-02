import type { Camera } from '../types/game'

/**
 * RT-FEED-13 (camera label shuffle): while the camera that holds it is watched, the OSD shows the number (and the
 * picture's alt text the name and place) of ANOTHER camera, and changes it every `LABEL_SHUFFLE_MS`.
 */

/** How often the wrong label changes (PROVISIONAL; slow enough to read, and far under the flashing limit). */
export const LABEL_SHUFFLE_MS = 2500

/**
 * A camera of `pool` that is neither `ownId` nor `previousId` (the one shown last), uniformly; undefined when the pool
 * has no other camera. `previousId` is dropped only when another choice remains, so two cameras still alternate.
 */
export const pickLabelCamera = (
  pool: readonly Camera[],
  ownId: number,
  previousId: number | undefined,
  rng: () => number = Math.random
): Camera | undefined => {
  const others = pool.filter(c => c.id !== ownId)
  const fresh = others.filter(c => c.id !== previousId)
  const list = fresh.length > 0 ? fresh : others
  return list.length > 0 ? list[Math.floor(rng() * list.length)] : undefined
}
