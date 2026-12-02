import { stage } from '@stage/stage.config'
import type { Camera } from '../types/game'
import type { StageConfig, StagePacing, StageStory } from '../types/stage'
import { finalFlagOf, personFlagsOf } from './storyConfig'

/**
 * The stage's story as the running game reads it (`story` in `stage/stage.config.ts`; `null` = a stage with no
 * story). The engine knows no flag, group or person by name: everything about the story's progress comes from here.
 */
export const STORY: StageStory | null = (stage as StageConfig).story

/** The persons' flags in the order they are found (steps, then the final person): the investigation note's frames. */
export const PERSON_FLAGS: readonly string[] = personFlagsOf(STORY)

/** The flag (stage/dialogue/flags.yaml) that means the final person has been found; null with no story. */
export const FINAL_FLAG: string | null = finalFlagOf(STORY)

/** The final person has been found. Never true on a stage with no story. */
export const isFinalFound = (flags: Readonly<Record<string, boolean>>) =>
  FINAL_FLAG !== null && flags[FINAL_FLAG] === true

/** Spawn cadence and cap once the final person is found (`story.final.pacing`); null with no story. */
export const FINAL_PACING: StagePacing | null = STORY
  ? STORY.final.pacing
  : null

/**
 * The still image the screen switches to for the true ending (`story.final.endingCamera`); null with no story.
 * A virtual camera that exists only for the ending (#273): not one of the `CAMERAS`, so while
 * it is shown no camera select key is lit and no camera operation is accepted.
 */
export const ENDING_CAMERA: Camera | null = STORY
  ? STORY.final.endingCamera
  : null

/**
 * The slow change into the ending's picture (#495, `story.final.endingFade`): it tells the player that time has
 * passed, so it is deliberately long. The screen goes black over `outMs`, stays black for `holdMs` (the picture is
 * swapped then), and comes up over `inMs`; the closing conversation starts when it has come up. No change at all
 * under prefers-reduced-motion. All 0 with no story (there is no ending to change into).
 */
export const ENDING_FADE = STORY
  ? STORY.final.endingFade
  : { outMs: 0, holdMs: 0, inMs: 0 }

/** The gated group of the anomaly ledger (`story.gated`), or null when the stage has none. */
export const GATED = STORY?.gated ?? null

/** The gated group may be drawn: its flag is saved. Never true on a stage without one. */
export const isGatedUnlocked = (flags: Readonly<Record<string, boolean>>) =>
  GATED !== null && flags[GATED.flag] === true

/**
 * Share of appearances given to the gated group once it is unlocked (#286; `story.gated.share`). The group's entries
 * form one group in the draw: this fraction of draws goes to it and the rest to the ordinary weighted draw, so a
 * handful of entries among hundreds are still met often enough. Applies only while both gated and ordinary
 * candidates exist. 0 on a stage without a gated group (never read then: no entry carries a `group`).
 */
export const GATED_DRAW_SHARE = GATED ? GATED.share : 0
