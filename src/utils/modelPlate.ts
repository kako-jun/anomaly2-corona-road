import ledger from 'virtual:dialogue'
import type { FlagDef } from './dialogueLedger'
import { stage } from '@stage/stage.config'
import { FINAL_FLAG } from './story'
import { FX } from '../engine/effects'

/** The plate image and its alt text before the number (`modelPlate` in `stage/stage.config.ts`). */
export const PLATE_IMAGE = stage.modelPlate.image
export const PLATE_ALT_PREFIX = stage.modelPlate.altPrefix

/** The model number as printed on the plate image ("Video Monitor CR-42"). */
export const PLATE_MODEL = stage.modelPlate.model

/** RT-UI-14: the printed digits swapped. */
export const SWAPPED_MODEL = stage.modelPlate.swappedModel

/** RT-UI-28: the plate's number becomes the story's milestone (see `finalMilestone`). */
export const MILESTONE_EFFECT_ID: string = FX.plateMilestone

/**
 * RT-UI-28: the number of anomalies needed to meet the story's final person: read from that person's flag
 * (`foundUnique` of the flag `story.final.flag` in stage/dialogue/flags.yaml), never written in code, so changing the
 * milestone follows. Null when there is no such number: a stage with no story, or a final flag without `foundUnique`.
 */
export const finalMilestone = (): string | null => {
  if (FINAL_FLAG === null) return null
  const n = ledger.flags.find((f: FlagDef) => f.name === FINAL_FLAG)?.when
    .foundUnique
  return n === undefined ? null : String(n)
}

/** False for RT-UI-28 on a stage whose plate has no milestone to show: the draw leaves it out (`drawAnomaly`). */
export const plateEffectPlayable = (id: string): boolean =>
  id !== MILESTONE_EFFECT_ID || finalMilestone() !== null

/** The digits drawn over the plate now (undefined = the plate as printed). RT-UI-14 and 28 never run together. */
export const plateNumber = (fx: ReadonlySet<string>): string | undefined =>
  fx.has(MILESTONE_EFFECT_ID)
    ? (finalMilestone() ?? undefined)
    : fx.has(FX.plateSwapped)
      ? SWAPPED_MODEL
      : undefined
