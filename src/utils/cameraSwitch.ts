import { FX } from '../engine/effects'

/**
 * THE ONE ENTRANCE of camera switching (#442, parent #404).
 *
 * Every way to change the watched camera goes through `planSwitch`: a tap on the screen edge, the arrow keys / A / D,
 * the number keys 1..8 and the CAMERA SELECT keys. `Cabinet` turns each of them into a `SwitchRequest`
 * (`useCameraSwitch`), and the plan that comes back says where to go, whether to go, and how late.
 *
 * The rule-break anomalies are `SwitchRule`s: small pure functions `(plan, context) => plan`, applied in the order of
 * `SWITCH_RULES`. A rule that does not apply returns the plan unchanged.
 *  - It may change the direction (`to`), forbid the move (`blocked`) or hold it back (`delayMs`).
 *  - The order matters where two rules touch the same thing: a direction is reversed BEFORE the end of the line is
 *    checked, so the end that stops the player is the end they are really heading for.
 *
 * RT-FEED-14 / 15 (#458) use it like this:
 *  - RT-FEED-14 (camera locked) is the `lockAfterArrival` rule: `ctx.lock` is set by `useCameraSwitch` while the camera
 *    the player stands on holds that anomaly, and says when they arrived; for `CAMERA_LOCK_MS` after that every request
 *    from the player is `blocked`. The camera that was arrived at stays open (reporting is not a switch).
 *  - RT-FEED-15 (camera auto switch) is a request with source 'auto' that the hook makes by itself
 *    (`AUTO_SWITCH_MS` after arriving at the camera that holds it). It is a direct selection, so the direction rules
 *    leave it alone; the lock does not apply to it and the lag (RT-RULE-06) is not added to it: the game switches at once.
 *    The hook never makes it while a switch of the player's is still waiting (the player's choice wins) or while the
 *    REPORT picker is open (`hold`: the camera must not change under a report in progress).
 * RT-FEED-07 / 08 / 13 are about what is DRAWN (TIME, the picture, the CAM label): they are drawing-side changes
 * (Cabinet / CameraView) and do not touch this entrance.
 */

/** Where a request came from (a rule may care: RT-RULE-01 only turns the steps, which have a direction). */
export type SwitchSource = 'edge' | 'arrow' | 'digit' | 'strip' | 'auto'
// 'auto' is a switch the game makes by itself (RT-FEED-15): not a press of the player's

/** `prev` / `next` = a step in a direction; a number = a direct selection of that camera index. */
export type SwitchTo = 'prev' | 'next' | number

export interface SwitchRequest {
  source: SwitchSource
  to: SwitchTo
}

export interface SwitchPlan {
  to: SwitchTo
  /** True: the move does not happen at all. */
  blocked: boolean
  /** The picture changes this long after the press (the selection lamp moves at once). */
  delayMs: number
}

export interface SwitchContext {
  /** Monitor effects running now (`runningMonitorEffects`). */
  fx: ReadonlySet<string>
  /** The camera the player is on, or heading to: a step is counted from here. */
  index: number
  count: number
  source: SwitchSource
  /** When the request arrived (ms, `performance.now()`): for rules that depend on timing (e.g. a switch refused for a while). */
  now: number
  /**
   * Set while the camera the player is on holds RT-FEED-14 (camera locked): when they arrived at it (ms,
   * `performance.now()`). Absent = no lock.
   */
  lock?: { arrivedAt: number }
}

export type SwitchRule = (plan: SwitchPlan, ctx: SwitchContext) => SwitchPlan

/** RT-RULE-06: the picture lags this long behind the key (to tune; the ledger says about one second). */
export const SWITCH_LAG_MS = 1000

/** RT-RULE-01: the steps (screen edge, arrows) go the other way. A direct selection has no direction and is left alone. */
const reverseDirection: SwitchRule = (plan, ctx) =>
  ctx.fx.has(FX.switchReversed) && (plan.to === 'prev' || plan.to === 'next')
    ? { ...plan, to: plan.to === 'next' ? 'prev' : 'next' }
    : plan

/** RT-RULE-05: stepping forward from the last camera does not come round to the first. Backwards and direct selection still do. */
const noWrap: SwitchRule = (plan, ctx) =>
  ctx.fx.has(FX.switchNoWrap) &&
  plan.to === 'next' &&
  ctx.index >= ctx.count - 1
    ? { ...plan, blocked: true }
    : plan

/** RT-RULE-06: every kind of switching answers late (the lamp moves first). A switch the game makes itself is not late. */
const lag: SwitchRule = (plan, ctx) =>
  ctx.fx.has(FX.switchLag) && ctx.source !== 'auto'
    ? { ...plan, delayMs: SWITCH_LAG_MS }
    : plan

/** RT-FEED-14: for a while after arriving at the locked camera, no switch of the player's happens. */
const lockAfterArrival: SwitchRule = (plan, ctx) =>
  ctx.lock &&
  ctx.source !== 'auto' &&
  ctx.now - ctx.lock.arrivedAt < CAMERA_LOCK_MS
    ? { ...plan, blocked: true }
    : plan

/** RT-FEED-14: how long the locked camera holds the player after they arrive (PROVISIONAL; the ledger says about 3 seconds). */
export const CAMERA_LOCK_MS = 3000

/** RT-FEED-15: how long after arriving at the camera that holds it the game switches away by itself (PROVISIONAL). */
export const AUTO_SWITCH_MS = 6000

/**
 * RT-FEED-15: after the game switched by itself, a Camera report from the camera it switched TO still clears the
 * anomaly it switched FROM, for this long (10 s, CONFIRMED). The game never switches while the REPORT
 * picker is open, so what this guards is the player who was about to report, got switched away at that moment, and opens
 * the picker only after it: they would be judged on the new camera and get a false report. The window is fixed from the
 * moment of the switch (an open picker does not extend it; a category chosen inside it counts) and ends when the
 * player leaves the camera it switched to (choosing the camera they are already on does not).
 */
export const AUTO_REPORT_GRACE_MS = 10000

export const SWITCH_RULES: readonly SwitchRule[] = [
  reverseDirection,
  noWrap,
  lockAfterArrival,
  lag,
]

/** The plan for one request: the request itself, passed through every rule in order. */
export const planSwitch = (
  request: SwitchRequest,
  ctx: Omit<SwitchContext, 'source' | 'now'> & { now?: number }
): SwitchPlan => {
  // read the clock once, so every rule sees the same arrival time
  const full: SwitchContext = {
    ...ctx,
    source: request.source,
    now: ctx.now ?? performance.now(),
  }
  return SWITCH_RULES.reduce<SwitchPlan>((plan, rule) => rule(plan, full), {
    to: request.to,
    blocked: false,
    delayMs: 0,
  })
}

/** RT-FEED-15: the camera the game switches to by itself: any camera but `from`, uniformly (`rng` in [0, 1)). */
export const autoTarget = (
  from: number,
  count: number,
  rng: () => number = Math.random
): number => {
  if (count <= 1) return from
  const n = Math.floor(rng() * (count - 1))
  return n >= from ? n + 1 : n
}

/** The camera index a plan leads to, counted from `from` (steps wrap round; a selection is clamped to the cameras). */
export const targetIndex = (
  to: SwitchTo,
  from: number,
  count: number
): number => {
  if (typeof to === 'number') return Math.max(0, Math.min(count - 1, to))
  return to === 'next' ? (from + 1) % count : from === 0 ? count - 1 : from - 1
}
