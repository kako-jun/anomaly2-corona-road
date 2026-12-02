import type { NonImageAnomalyType, NonImageEntry } from './anomalyLedger'
import { feedGlitchKindsOf } from './feedGlitch'
import type { FeedGlitchKind } from './feedGlitch'
import type { ReportScope } from '../types/game'
import type { Anomaly } from '../types/game'
import type { SynthName } from './synthSounds'
import type { HumMode } from '../types/effects'
import { EFFECTS } from './effectTable'
import { VOICE_IDS } from './voiceSounds'
import { hasMonitorEffect } from './monitorEffects'

/** The sounds made by a WebAudio recipe (the merged effect registry: src/engine/effects.ts, stage/effects.ts). */
export const SOUND_EFFECTS: Readonly<Record<string, SynthName>> = EFFECTS.synth
/** The anomalies that change the always-on hum instead of adding a sound (the registry's `hum` sounds). */
export const HUM_MODES: Readonly<Record<string, HumMode>> = EFFECTS.hum
export const hasSoundEffect = (id: string): boolean =>
  Object.hasOwn(SOUND_EFFECTS, id) ||
  Object.hasOwn(HUM_MODES, id) ||
  VOICE_IDS.has(id)

/**
 * The voice to keep decoded: the one on the watched camera; on a camera without a voice, the one already held while
 * it is still unreported (sticky, so switching cameras never frees and re-decodes it); else any other unreported one.
 */
export const voiceToHold = (
  anomalies: Anomaly[],
  cameraId: number,
  current?: string
): string | undefined => {
  const open = anomalies.filter(a => !a.detectedAt && VOICE_IDS.has(a.id))
  return (
    open.find(a => a.cameraId === cameraId) ??
    open.find(a => a.id === current) ??
    open[0]
  )?.id
}
export const soundOnCamera = (
  anomalies: Anomaly[],
  cameraId: number
): Anomaly | undefined =>
  anomalies.find(
    a => a.cameraId === cameraId && !a.detectedAt && hasSoundEffect(a.id)
  )

/**
 * Which non-image ledger entries have an effect the game can show (#77), and how each is reported.
 *
 * The ledger says which anomalies exist; the effect registry (src/engine/effects.ts, stage/effects.ts, merged by
 * effectRegistry.ts) says how they are drawn. A produced entry without an effect is never drawn, so the player is never
 * given an anomaly nobody can see: for a stage's own entry the build refuses it, and an engine entry is without one
 * only when the stage brings no material for it (a walking figure, the light cuts), which leaves it out on purpose. Sound, UI and rule effects join the same way as they are built.
 * Removing an effect on report is not done here: the anomaly just becomes `detectedAt`, and whatever draws the
 * effect stops (see `useGameState`), so an effect only has to be a pure function of "is this anomaly running".
 */

/** Where an anomaly of this type is reported from (docs/engine/anomaly-ledger.md "報告できる範囲"). */
export const reportScopeOf = (type: NonImageAnomalyType): ReportScope =>
  type === 'ui_corruption' || type === 'rule_break' ? 'monitor' : 'camera'

/** The feed glitch kinds that draw this entry (one is picked at random when it appears). */
export const feedGlitchKindsFor = (entry: NonImageEntry): FeedGlitchKind[] =>
  entry.anomalyType === 'feed_glitch' ? feedGlitchKindsOf(entry.id) : []

/**
 * Entries that need a second free camera to be drawn (RT-FEED-08 borrows the picture of one): with fewer than two free
 * cameras the spawner leaves them out of the draw (they still count as unused, so the shift is not called exhausted).
 */
export const needsSecondFreeCamera = (id: string): boolean =>
  Object.hasOwn(EFFECTS.feed, id) && !!EFFECTS.feed[id].needsSecondFreeCamera

/** True when the game has an effect for this entry (so it may be drawn). */
export const hasNonImageEffect = (entry: NonImageEntry): boolean =>
  feedGlitchKindsFor(entry).length > 0 ||
  // The voices are drawn like the other sounds; `voiceReady` still keeps one out until its file answered.
  (entry.anomalyType === 'sound' && hasSoundEffect(entry.id)) ||
  // ui_corruption / rule_break: the table in monitorEffects.ts
  ((entry.anomalyType === 'ui_corruption' ||
    entry.anomalyType === 'rule_break') &&
    hasMonitorEffect(entry.id))

/** The kind to draw this time (random among the kinds of the entry), or undefined when it has no feed glitch. */
export const pickFeedGlitchKind = (
  entry: NonImageEntry,
  rng: () => number = Math.random
): FeedGlitchKind | undefined => {
  const kinds = feedGlitchKindsFor(entry)
  return kinds.length === 0
    ? undefined
    : kinds[Math.floor(rng() * kinds.length)]
}
