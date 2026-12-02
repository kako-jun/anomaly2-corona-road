import type { Anomaly } from '../types/game'
import type { MonitorEffect } from '../types/effects'
import { EFFECTS } from './effectTable'

/**
 * The effects of the monitor-scope anomalies (ui_corruption, rule_break: reported from any camera, #404 batch 3).
 *
 * THE TABLE is the effect registry (#501 P4): the engine's in src/engine/effects.ts, a stage's own in stage/effects.ts,
 * merged by src/utils/effectRegistry.ts. The ledger says the anomaly exists; the registry says the game can draw it
 * (`hasNonImageEffect` reads it). The two must agree: effectRegistry.test.ts ties the engine's table to the engine
 * ledger both ways, and the build refuses a produced non-image entry of the stage without an effect.
 *
 * How an effect is drawn (the mechanism is the same for all, only the draw differs):
 *  - `runningMonitorEffects(anomalies)` is the set of ids running now. Whatever draws an effect asks only "is my id in
 *    the set?"; clearing on report is not done anywhere else: the reported anomaly gets `detectedAt` and drops out.
 *  - CSS-only effects: `Cabinet` writes the set on `.retro` as `data-fx="RT-UI-11 ..."`, so the style is
 *    `.retro[data-fx~='RT-UI-11'] .cabinet { ... }` in src/styles/monitorEffects.css (a stage's own: stage/effects.css).
 *  - Effects that need JS (a knob that turns by itself, a lamp, a digit window): `Cabinet` passes the set down
 *    (`monitorEffects`), and the part checks `monitorEffects.has(FX.<name>)` (`FX` of src/engine/effects.ts, the only
 *    place their ids are written in code).
 * Two effects that would contradict each other (a tilt and a mirror of the same cabinet) must share the ledger's
 * `exclusive` group, named after the part they touch (docs/engine/anomaly-ledger.md); they then never run together.
 */
export const MONITOR_EFFECTS: Readonly<Record<string, MonitorEffect>> =
  EFFECTS.monitor

/** False when the id is an effect that cannot be seen on this device (`finePointer`: hover-capable fine pointer). */
export const monitorEffectPlayable = (
  id: string,
  finePointer: boolean,
  reducedMotion = false
): boolean => {
  const e = Object.hasOwn(MONITOR_EFFECTS, id) ? MONITOR_EFFECTS[id] : undefined
  // a mouse-only effect (RT-UI-10: the cursor) shows nothing on a touch device; a motion-only one (RT-RULE-03: the
  // noise does not move with reduced motion, so a knock that "raises" it shows nothing) nothing there
  return (
    (finePointer || !e?.needsFinePointer) && (!reducedMotion || !e?.needsMotion)
  )
}

/** True on a device with a mouse-like pointer (the same media query the cursor effect's CSS is under). */
export const hasFinePointer = (): boolean =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches

export const hasMonitorEffect = (id: string): boolean =>
  Object.hasOwn(MONITOR_EFFECTS, id)

/** The ids of the monitor effects running now: unreported, monitor scope, in the table (a pure function of the anomalies). */
export const runningMonitorEffects = (
  anomalies: readonly Anomaly[]
): ReadonlySet<string> =>
  new Set(
    anomalies
      .filter(
        a => !a.detectedAt && a.scope === 'monitor' && hasMonitorEffect(a.id)
      )
      .map(a => a.id)
  )

/** The value of `data-fx` for a set of running effects (space-separated ids, for `[data-fx~='…']`), undefined when none. */
export const fxAttribute = (fx: ReadonlySet<string>): string | undefined =>
  fx.size === 0 ? undefined : [...fx].sort().join(' ')
