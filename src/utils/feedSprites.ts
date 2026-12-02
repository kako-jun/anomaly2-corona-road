/**
 * The pictures behind two camera feed glitches that are not a filter (#461): a figure (a person RT-FEED-09, a cat
 * RT-FEED-30) that keeps walking to and fro across the frame, and a ceiling light that flickers (RT-FEED-10).
 * Like the other feed glitches the ledger says what exists; the pictures and their places are the stage's material
 * (`figures` / `flicker` of stage/effects.ts, #501 P4) and this file only turns them into placements. Every number is
 * in the camera photo's own frame (percent of its width / height), so the same table places the picture on the
 * monitor and in the loupe.
 */
import type { FeedGlitchKind } from './feedGlitch'
import type { FigureDef, FlickerPatch } from '../types/effects'
import { EFFECTS } from './effectTable'
import { stage } from '@stage/stage.config'

export type { FigureDef, FlickerPatch }

/** The frames of a walk-cycle sheet (poses side by side; `steps()` plays them). */
export const FIGURE_FRAMES = 4

/** The frame is 3:4 (675-676 x 900), so a width in % of the frame width is `height * ratio * FRAME_ASPECT`. */
export const FRAME_ASPECT = 900 / 675

/**
 * The walking figures by kind (#461: each camera has its own person or cat, a separate ledger entry with that
 * `camera_id`): the stage's (`figures` of stage/effects.ts, through the merged registry). A figure slot of the engine
 * whose figure the stage does not bring is not drawn at all (left out of the draw).
 */
export const FIGURES: Readonly<Record<string, FigureDef>> = EFFECTS.figures

export const isFigureKind = (k: FeedGlitchKind | undefined): boolean =>
  k !== undefined && Object.hasOwn(FIGURES, k)

/** The geometry a figure is drawn with, or undefined when the kind is not that camera's own figure (dev `?glitch=`). */
export const figureGeometry = (kind: FeedGlitchKind, cameraId: number) => {
  const f = FIGURES[kind]
  if (!f || f.camera !== cameraId) return undefined
  return {
    url: f.url,
    ratio: f.ratio,
    footY: f.footY,
    height: f.height,
    top: f.footY - f.height,
    /** Width in % of the frame width: the figure starts and ends exactly outside the frame. */
    width: f.height * f.ratio * FRAME_ASPECT,
  }
}

/** The base photos' sizes are the stage's (`cameras[].width / height` in `stage/stage.config.ts`); an unknown camera reads as the first one. */
const photoOf = (cameraId: number) =>
  stage.cameras.find(c => c.id === cameraId) ?? stage.cameras[0]
export const photoWidth = (cameraId: number): number => photoOf(cameraId).width
export const photoHeight = (cameraId: number): number =>
  photoOf(cameraId).height

/** The ceiling-light cuts of RT-FEED-10 by camera (the stage's `flicker` of stage/effects.ts; none = RT-FEED-10 is not drawn). */
export const FLICKER_PATCHES: Readonly<Record<number, FlickerPatch>> =
  EFFECTS.flicker

/** The patch as percentages of the frame (left, top, width, height), or undefined for an unknown camera. */
export const flickerPlacement = (cameraId: number) => {
  const p = FLICKER_PATCHES[cameraId]
  if (!p) return undefined
  const W = photoWidth(cameraId)
  const H = photoHeight(cameraId)
  return {
    url: p.url,
    left: (p.x / W) * 100,
    top: (p.y / H) * 100,
    width: (p.w / W) * 100,
    height: (p.h / H) * 100,
  }
}
