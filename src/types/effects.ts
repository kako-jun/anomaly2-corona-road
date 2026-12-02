import type { SynthName } from '../utils/synthSounds'

/**
 * The registry of non-image anomaly effects (#501 P4): which ledger id is drawn how. The engine registers its own
 * (src/engine/effects.ts, the RT-* of src/engine/anomalies.yaml) and a stage adds its own (stage/effects.ts) through
 * the same shapes; src/utils/effectRegistry.ts merges the two and refuses a collision. How to add one:
 * docs/stage-pack/stage-config.md "非画像異変の足し方".
 */

/** How a `sound` anomaly changes the always-on hum instead of adding a sound. */
export type HumMode = 'off' | 'loud' | 'wobble'

/**
 * A `sound` anomaly: one of the engine's WebAudio recipes (src/utils/synthSounds.ts), a change of the hum, or a
 * recorded voice (`/audio/<id in lower case>.ogg` and `.m4a`, at least 60 s, looped; drawn only once its file
 * answered, taken back when it cannot be loaded, src/utils/voiceSounds.ts).
 */
export type SoundEffect =
  | { synth: SynthName }
  | { hum: HumMode }
  | { voice: true }

/**
 * A monitor-scope effect (`ui_corruption`, `rule_break`): the id is written on `.retro` as `data-fx` while it runs,
 * so a CSS-only effect is a rule `.retro[data-fx~='<id>'] … {}` (the engine's in src/styles/monitorEffects.css, a
 * stage's in stage/effects.css); an engine effect that needs code reads its id through `FX` (src/engine/effects.ts).
 */
export interface MonitorEffect {
  /** One line for people: what the player sees. */
  what: string
  /** Visible only with a mouse-like pointer (left out of the draw on a touch device). */
  needsFinePointer?: true
  /** Invisible with prefers-reduced-motion (left out of the draw there). */
  needsMotion?: true
}

/**
 * A `feed_glitch` effect: the kinds that draw it (one is picked at random when it appears; each kind is the value of
 * `data-glitch` on the watched camera's glass, styled by src/styles/feedGlitch.css or stage/effects.css).
 */
export interface FeedEffect {
  kinds: readonly string[]
  /** Borrows the picture of a second free camera (RT-FEED-08): left out of the draw with fewer than two free cameras. */
  needsSecondFreeCamera?: true
}

/** One registry table: ledger id -> effect, per kind of effect. */
export interface EffectTable {
  feed: Readonly<Record<string, FeedEffect>>
  monitor: Readonly<Record<string, MonitorEffect>>
  sound: Readonly<Record<string, SoundEffect>>
}

/**
 * One walking figure (a person, a cat ...) of one camera: a `feed_glitch` entry whose `camera_id` is that camera.
 * `kind` is its feed-glitch kind (the class `fig--<kind>` for stage/effects.css tweaks); `ratio` = width / height of one
 * frame of the 4-frame walk sheet `url`; `footY` (where the feet touch the floor) and `height` are in % of the frame
 * height. Every number is in the camera photo's own frame.
 */
export interface FigureDef {
  kind: string
  camera: number
  url: string
  ratio: number
  footY: number
  height: number
}

/** A cut of a camera's ceiling light (a transparent webp of the photo's own pixels; RT-FEED-10 flickers it). */
export interface FlickerPatch {
  /** The element id (stage/production/camera-element-inventory.md) the patch lies on. */
  element: string
  url: string
  /** Left / top of the cut in the photo's pixels, and its size. */
  x: number
  y: number
  w: number
  h: number
}

/**
 * What a stage registers (stage/effects.ts): its own effects (same tables as the engine's) and the material that the
 * engine's material-bound effects need. An engine effect whose material the stage does not bring is left out of the
 * draw (it stays in the ledger).
 */
export interface StageEffects {
  /** The stage's own feed effects (ids of its own ledger; kinds styled in stage/effects.css). */
  feed?: Readonly<Record<string, FeedEffect>>
  /** The stage's own monitor effects (CSS only, in stage/effects.css). */
  monitor?: Readonly<Record<string, MonitorEffect>>
  /** The stage's own sounds (a recipe, a hum change or a voice file in stage/public/audio/). */
  sound?: Readonly<Record<string, SoundEffect>>
  /**
   * Walking figures by ledger id: an engine figure slot (RT-FEED-09 / 30-36, one per camera) or an id of the stage's own
   * ledger (a `feed_glitch` entry with a `camera_id`). The picture files are in stage/public/.
   */
  figures?: Readonly<Record<string, FigureDef>>
  /** The ceiling-light cuts of RT-FEED-10, by camera number: none (RT-FEED-10 is left out) or all eight. */
  flicker?: Readonly<Record<number, FlickerPatch>>
}
