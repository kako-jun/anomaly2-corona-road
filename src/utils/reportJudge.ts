import type { Anomaly, AnomalyCategory } from '../types/game'
import { AUTO_REPORT_GRACE_MS } from './cameraSwitch'
import {
  autoSwitchHit,
  reportTargetsFor,
  showsOnCamera,
  type RecentAutoSwitch,
} from './reportTarget'

export type ReportVerdict =
  | { kind: 'hit'; anomaly: Anomaly }
  /** Neither a find nor a false report. */
  | { kind: 'ignored' }
  | {
      kind: 'false'
      reason: 'WRONG CATEGORY' | 'NO ANOMALY HERE'
      /** The anomaly showing on the watched camera at that moment (null = none). */
      anomalyId: string | null
    }

/** What a report of `category`, made while `cameraId` is watched, is worth. */
export const judgeReport = (
  running: Anomaly[],
  cameraId: number,
  category: AnomalyCategory,
  recentAuto: RecentAutoSwitch | null,
  now: number
): ReportVerdict => {
  // Camera-scope anomalies count only on the watched camera; monitor-scope ones from any camera (#77).
  const { hit: watchedHit, shown } = reportTargetsFor(
    running,
    cameraId,
    category
  )
  // RT-FEED-15: right after the game switched the player away, the camera it came from is still the one reported
  // (the watched camera's own anomaly, if any, was judged first)
  const hit =
    watchedHit ??
    autoSwitchHit(
      running,
      recentAuto,
      cameraId,
      category,
      now,
      AUTO_REPORT_GRACE_MS
    )
  if (hit) return { kind: 'hit', anomaly: hit }

  // A story person already reported is still on screen while its conversation runs (#430): pressing its category
  // again is ignored, not a false report (and it does not stop the conversation).
  const heldPerson = running.some(
    a =>
      a.hold &&
      showsOnCamera(a, cameraId) &&
      (a.categories ?? [a.category]).includes(category)
  )
  if (heldPerson) return { kind: 'ignored' }

  return {
    kind: 'false',
    reason: shown ? 'WRONG CATEGORY' : 'NO ANOMALY HERE',
    anomalyId: shown?.id ?? null,
  }
}

/**
 * `list` with the anomaly `id` reported at `reportedAt`. A story person stays on screen until its conversation has
 * ended (#430) - but only when this report raised its flag now (`raised`), so a conversation is queued that will end
 * (not when another tab had already raised it).
 */
export const markReported = (
  list: Anomaly[],
  id: string,
  reportedAt: number,
  raised: readonly string[]
): Anomaly[] =>
  list.map(a =>
    a.id === id
      ? {
          ...a,
          detectedAt: reportedAt,
          ...(a.storyFlag && raised.includes(a.storyFlag)
            ? { hold: true }
            : {}),
        }
      : a
  )

/** `list` without the reported story person whose conversation (`flag`) has ended (#430). */
export const dropReleasedPerson = (list: Anomaly[], flag: string): Anomaly[] =>
  list.filter(a => !(a.hold && a.storyFlag === flag))
