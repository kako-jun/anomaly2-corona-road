import { ENGINE_EFFECTS } from '../engine/effects'
import { effects as stageEffects } from '@stage/effects'
import { mergeEffects, type EffectRegistry } from './effectRegistry'

/**
 * The registry the game uses: the engine's effects and this stage's (`@stage/effects`, the stage pack folder). Kept
 * apart from effectRegistry.ts so that the build (vite.config.ts) can merge the same two with the stage it loaded itself.
 */
export const EFFECTS: EffectRegistry = mergeEffects(
  ENGINE_EFFECTS,
  stageEffects
)
