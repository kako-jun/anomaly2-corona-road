import type { StageEffects } from '../src/types/effects'

/**
 * The starter stage registers no effect of its own. The engine's non-image anomalies (RT-*) that need no material of
 * the stage are drawn as they are; the ones that need a walking figure, a light cut or a voice file of the stage are left
 * out of the draw until they are added here (docs/stage-pack/stage-config.md "非画像異変の足し方").
 */
export const effects: StageEffects = {}
