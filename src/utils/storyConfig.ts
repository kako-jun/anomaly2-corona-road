import type { StageStory } from '../types/stage'
import {
  checkGroups,
  checkStoryPersons,
  checkUnlockFlags,
} from './anomalyLedger.ts'
import type { DialogueLedger } from './dialogueLedger'

// NOTE: imported by the build (vite.config.ts) and, through Node's type stripping, by scripts/check-stage-pack.mjs: the
// imports of values carry the `.ts` extension, and the TypeScript stays erasable (see anomalyLedger.ts).

/**
 * The story of a stage (`story` in `stage/stage.config.ts`), read as plain data: the helpers here take the story as
 * an argument and know no flag, group or person by name. `null` = a stage with no story (docs/stage-pack/stage-config.md).
 */

/** The flags of the persons in the order they are found: the steps, then the final person. Empty with no story. */
export const personFlagsOf = (story: StageStory | null): string[] =>
  story ? [...story.steps.map(s => s.flag), story.final.flag] : []

/** The flag of the story's final person, or null with no story. */
export const finalFlagOf = (story: StageStory | null): string | null =>
  story ? story.final.flag : null

/** The name of the gated group (the ledger's `group`), or null when the stage has none. */
export const gatedGroupOf = (story: StageStory | null): string | null =>
  story?.gated ? story.gated.group : null

/**
 * The checks the build runs on the anomaly ledger against flags.yaml and the stage's story (vite.config.ts calls
 * only this, so the wiring is testable): an `unlock` flag is defined, a story person's flag is defined, one person
 * per flag and camera, and every `group` is the gated group of the story (none when it has none).
 */
export const checkLedgerAgainstStage = (
  records: readonly {
    id: string
    group?: string
    storyFlag?: string
    cameraId?: number
    unlockFlag?: string
  }[],
  flagNames: ReadonlySet<string>,
  story: StageStory | null
): void => {
  checkUnlockFlags(records, flagNames)
  checkStoryPersons(records, flagNames)
  checkGroups(records, gatedGroupOf(story))
}

const inUnit = (n: unknown): boolean =>
  typeof n === 'number' && n >= 0 && n <= 1

const positiveInt = (n: unknown): boolean =>
  typeof n === 'number' && Number.isInteger(n) && n > 0

const nonNegative = (n: unknown): boolean =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0

/**
 * The story must agree with the two ledgers (a mismatch fails the build, and the message says what to fix):
 * - every person's flag (steps and final) is defined in `flags.yaml`, appears once, and has its person in the
 *   anomaly ledger (`story_flag`);
 * - the gated group's flag is defined, and its share is within [0, 1];
 * - the final person's pacing and the ending's fade are usable numbers;
 * - the gated group has at least as many ledger entries the game can draw (`isDrawable`: not a `planned` one, nor one
 *   without its effect or material) as the largest `gatedFound` asks for (else the final person can never be found), the ending camera's id is not one of the stage's cameras, the sketch files exist
 *   (`fileExists`, given the URL path as written in the story), and a closing conversation `result: ending` exists;
 * - what belongs to a part the stage does not have is not used: with no story, no `final: true` closing or opening and no
 *   `finalDue` trigger; with no gated group (or no story), no `gatedFound` condition and no `gatedAppeared` trigger.
 * (That every ledger `group` is the gated group's name is `checkGroups` in anomalyLedger.ts.)
 */
export const checkStory = <
  R extends { id: string; storyFlag?: string; group?: string },
>(
  story: StageStory | null,
  dialogue: DialogueLedger,
  records: readonly R[],
  /**
   * The ids of the stage's cameras and a test for a file under public/ (both folders): each check runs only when given.
   * `isDrawable`: whether the game can draw an entry (only these count for the gated group; all count when not given).
   */
  context: {
    cameraIds?: readonly number[]
    fileExists?: (urlPath: string) => boolean
    isDrawable?: (record: R) => boolean
  } = {}
): void => {
  const where = 'stage/stage.config.ts story'
  const flagNames = new Set(dialogue.flags.map(f => f.name))
  if (story) {
    const seen = new Set<string>()
    for (const [what, flag] of [
      ...story.steps.map((s, i) => [`steps[${i}].flag`, s.flag] as const),
      ['final.flag', story.final.flag] as const,
    ]) {
      if (!flagNames.has(flag))
        throw new Error(
          `${where}.${what} "${flag}" is not defined in stage/dialogue/flags.yaml`
        )
      if (seen.has(flag))
        throw new Error(`${where}.${what} "${flag}" is listed twice`)
      seen.add(flag)
      if (!records.some(r => r.storyFlag === flag))
        throw new Error(
          `${where}.${what} "${flag}" has no person in stage/anomalies.yaml (an entry with story_flag: ${flag})`
        )
    }
    const { pacing, endingFade } = story.final
    if (
      !positiveInt(pacing.anomalyIntervalMs) ||
      !positiveInt(pacing.maxConcurrentAnomalies)
    )
      throw new Error(`${where}.final.pacing must be two positive integers`)
    if (
      !nonNegative(endingFade.outMs) ||
      !nonNegative(endingFade.holdMs) ||
      !nonNegative(endingFade.inMs)
    )
      throw new Error(
        `${where}.final.endingFade must be three times in ms (0 or more)`
      )
    if (story.gated) {
      if (!flagNames.has(story.gated.flag))
        throw new Error(
          `${where}.gated.flag "${story.gated.flag}" is not defined in stage/dialogue/flags.yaml`
        )
      if (!inUnit(story.gated.share))
        throw new Error(
          `${where}.gated.share must be within [0, 1], got ${String(story.gated.share)}`
        )
      const { group } = story.gated
      const size = records.filter(
        r => r.group === group && (context.isDrawable?.(r) ?? true)
      ).length
      const need = Math.max(
        0,
        ...dialogue.flags.map(f => f.when.gatedFound ?? 0)
      )
      if (size < need)
        throw new Error(
          `${where}.gated.group "${group}" has ${size} entries the game can draw (stage/anomalies.yaml) but stage/dialogue/flags.yaml asks for ${need} found (gatedFound): the final person could never appear`
        )
    }
    if (context.cameraIds?.includes(story.final.endingCamera.id))
      throw new Error(
        `${where}.final.endingCamera.id ${story.final.endingCamera.id} is also a camera of the stage (cameras in stage/stage.config.ts): the ending's camera must be its own`
      )
    if (context.fileExists) {
      for (const [what, step] of [
        ...story.steps.map((s, i) => [`steps[${i}]`, s] as const),
        ['final', story.final] as const,
      ])
        if (!context.fileExists(step.sketch))
          throw new Error(
            `${where}.${what}.sketch "${step.sketch}" is not a file in stage/public/ or public/`
          )
    }
    if (
      !dialogue.entries.some(
        e => e.kind === 'closing' && e.when.result === 'ending'
      )
    )
      throw new Error(
        `stage/dialogue/closing.yaml needs at least one closing with "when: { result: ending }" (${where} is set, so the true ending can be reached)`
      )
  }
  const noFinal = story === null
  const noGated = !story?.gated
  if (noFinal) {
    const closing = dialogue.entries.find(
      e => e.kind === 'closing' && e.final === true
    )
    if (closing)
      throw new Error(
        `stage/dialogue/closing.yaml entry "${closing.id}": "final: true" needs a story (${where} is null)`
      )
    const opening = dialogue.entries.find(
      e => e.kind === 'opening' && e.final === true
    )
    if (opening)
      throw new Error(
        `stage/dialogue/opening.yaml entry "${opening.id}": "final: true" needs a story (${where} is null)`
      )
  }
  for (const f of dialogue.flags) {
    const at = `stage/dialogue/flags.yaml flag "${f.name}"`
    if (noFinal && f.when.trigger === 'finalDue')
      throw new Error(
        `${at}: trigger "finalDue" needs a story (${where} is null)`
      )
    if (noGated && f.when.trigger === 'gatedAppeared')
      throw new Error(
        `${at}: trigger "gatedAppeared" needs a gated group (${where}.gated)`
      )
    if (noGated && f.when.gatedFound !== undefined)
      throw new Error(
        `${at}: "gatedFound" needs a gated group (${where}.gated)`
      )
  }
}
