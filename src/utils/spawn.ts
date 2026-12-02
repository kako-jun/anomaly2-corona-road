import nonImageLedger from 'virtual:non-image-anomalies'
import type { Anomaly } from '../types/game'
import { ANOMALY_LEDGER, overlayUrlFor } from '../data/anomalyLedger'
import {
  createAnomaly,
  createNonImageAnomaly,
  exhaustedGroups,
  groupKeyOfSpawn,
  hasUnusedEntry,
  pickSpawn,
  storyPersonFor,
  type Spawn,
} from './anomalyData'
import { isAudible } from './audioSettings'
import { CAMERAS } from './gameConfig'
import { plateEffectPlayable } from './modelPlate'
import { hasFinePointer, monitorEffectPlayable } from './monitorEffects'
import { needsSecondFreeCamera } from './nonImageEffects'
import { showsOnCamera } from './reportTarget'
import { load } from './saveData'
import { prefersReducedMotion } from './screenTransition'
import { duePerson, unretire } from './shiftProgress'
import { isGatedUnlocked } from './story'
import { voiceReady } from './voiceSounds'

/*
 * What appears next: the story person due now, or an ordinary draw. These read the save and the browser (and the draw
 * releases a used-up group in the save); adding the result to the running shift is the caller's (useGameState).
 */

/**
 * The running anomaly of the story person of `flag` (#430): on its fixed camera, only while that is free and not the
 * watched one. Null = it waits.
 */
export const placeStoryPerson = (
  running: readonly Anomaly[],
  flag: string,
  watchedId: number | undefined
): Anomaly | null => {
  const entry = storyPersonFor(
    ANOMALY_LEDGER,
    flag,
    watchedId,
    new Set(
      running
        .filter(a => !a.detectedAt || a.hold)
        .flatMap(a => [a.cameraId, ...(a.feedGlitchCameraIds ?? [])])
    ),
    new Set(running.filter(a => !a.detectedAt).map(a => a.id))
  )
  if (!entry) return null
  let url: string
  try {
    url = overlayUrlFor(entry)
  } catch (e) {
    console.warn(`Skipping person "${entry.id}":`, e)
    return null
  }
  return createAnomaly(entry, url)
}

export interface DrawInput {
  running: readonly Anomaly[]
  /** The watched camera: nothing appears on it. */
  watchedId: number | undefined
  /** Ledger ids already shown this shift. The drawn (or skipped) ids are added. */
  used: Set<string>
  /** Per group (#427), the id to avoid on the next draw from that group. Updated by the draw. */
  avoidNext: Map<string, string>
  /** Dev only (`?force=`): the draw gives only these non-image anomalies. */
  forced: ReadonlySet<string> | null
  /**
   * The overlay pictures (#1). An image anomaly is drawn only when its picture is already downloaded and decoded
   * (`ready`), so it is on screen in the same frame as the camera photo when the player switches there. A
   * picture that is not ready is asked for (`request`, one per draw) and another entry is drawn instead; if
   * none is ready the draw is 'no-free-camera' and the caller retries shortly. Absent = no waiting (tests, tools).
   */
  overlay?: {
    ready: (url: string) => boolean
    request: (url: string) => void
  }
}

/**
 * 'no-free-camera' - unused entries remain but none is on a camera without an anomaly (retry soon).
 * 'exhausted' - no unused entry is left at all (stop spawning for this shift).
 * An entry whose overlay cannot be resolved is skipped (and marked used) instead of throwing, so the game loop is
 * never stopped by one bad entry.
 */
export type Draw =
  | { entry: Spawn['entry']; anomaly: Anomaly }
  | 'no-free-camera'
  | 'exhausted'

export const drawAnomaly = ({
  running,
  watchedId,
  used,
  avoidNext,
  forced,
  overlay,
}: DrawInput): Draw => {
  let requested = false
  // Never on the camera being watched (#418): the player must not see an anomaly pop in. It appears on a camera
  // out of sight, so switching there shows it already present. No exception: when the watched camera is the only
  // free one, this returns 'no-free-camera' and the caller retries. Every camera of a multi-camera glitch
  // (RT-FEED-28) is drawn from this same list, so none of them is the watched one either.
  const freeNow = CAMERAS.filter(
    c =>
      c.id !== watchedId &&
      !running.some(a => showsOnCamera(a, c.id) && (!a.detectedAt || a.hold))
  ).map(c => c.id)
  const save = load()
  // A story person waiting to appear keeps its camera (#430): the ordinary draw does not take it meanwhile.
  const waitingFlag = duePerson(save)
  const waitingCameraId =
    waitingFlag === null
      ? undefined
      : ANOMALY_LEDGER.find(e => e.storyFlag === waitingFlag)?.cameraId
  const freeCameraIds = freeNow.filter(id => id !== waitingCameraId)
  // The gated group joins the draw once its flag is saved; one raised mid-shift counts from the next spawn.
  const gatedUnlocked = isGatedUnlocked(save.flags)
  const finePointer = hasFinePointer()
  const reducedMotion = prefersReducedMotion()
  const playableNonImages = nonImageLedger.filter(
    entry =>
      voiceReady(entry.id) &&
      monitorEffectPlayable(entry.id, finePointer, reducedMotion) &&
      plateEffectPlayable(entry.id) &&
      (forced === null || forced.has(entry.id))
  )
  // What can be drawn THIS time: an entry that needs a second free camera (RT-FEED-08) waits while there is none.
  // It is only left out of the draw below; the refill check (#427) looks at `playableNonImages`, so a moment
  // without a free camera never makes the group look used up.
  const drawableNonImages = playableNonImages.filter(
    entry => !needsSecondFreeCamera(entry.id) || freeCameraIds.length >= 2
  )
  // A group (one camera's images / the non-image entries) whose candidates have all been found is refilled now
  // (#427): its retired ids are released. The one found last is remembered per group and avoided on the next draw
  // FROM THAT GROUP (it may take several spawns to come to it, e.g. when its camera is the watched one), so it does
  // not come straight back while the group has another choice.
  const refilled = exhaustedGroups(
    ANOMALY_LEDGER,
    playableNonImages,
    save.retiredIds,
    gatedUnlocked,
    save.flags
  )
  unretire(refilled.flatMap(g => g.ids))
  for (const g of refilled) avoidNext.set(g.key, g.last)
  const released = new Set(refilled.flatMap(g => g.ids))
  // Retired (found) ids are out of the draw like the ones already shown this shift.
  const blocked = new Set([
    ...used,
    ...save.retiredIds.filter(id => !released.has(id)),
  ])
  for (;;) {
    const draw = (skip: ReadonlySet<string>) =>
      pickSpawn(
        forced === null ? ANOMALY_LEDGER : [],
        drawableNonImages,
        freeCameraIds,
        skip,
        {
          gatedUnlocked,
          flags: save.flags,
          audible: isAudible(),
          busyGroups: new Set(
            running
              .filter(a => !a.detectedAt && a.exclusiveGroup)
              .map(a => a.exclusiveGroup as string)
          ),
        }
      )
    const avoid = new Set(avoidNext.values())
    const spawn =
      (avoid.size > 0 ? draw(new Set([...blocked, ...avoid])) : null) ??
      draw(blocked)
    if (!spawn) break
    used.add(spawn.entry.id)
    blocked.add(spawn.entry.id)
    if (spawn.kind === 'image') {
      let url: string
      try {
        url = overlayUrlFor(spawn.entry)
      } catch (e) {
        console.warn(`Skipping anomaly "${spawn.entry.id}":`, e)
        continue
      }
      if (overlay && !overlay.ready(url)) {
        // Not shown yet: ask for this one picture (not for every candidate) and leave the entry unused.
        if (!requested) overlay.request(url)
        requested = true
        used.delete(spawn.entry.id)
        continue
      }
      avoidNext.delete(groupKeyOfSpawn(spawn))
      return { entry: spawn.entry, anomaly: createAnomaly(spawn.entry, url) }
    }
    // This group has now been drawn from: the avoided id is free again (not when the pick was left for its picture).
    avoidNext.delete(groupKeyOfSpawn(spawn))
    return {
      entry: spawn.entry,
      anomaly: createNonImageAnomaly(
        spawn.entry,
        spawn.cameraId,
        Math.random,
        freeCameraIds
      ),
    }
  }
  // Not filtered by voiceReady: a voice whose file has not answered yet must keep the shift from being called
  // exhausted (that is permanent for the shift). A voice whose probe failed (404, under 60 s) is never used up,
  // so it counts as unused for the rest of the shift; that only keeps the cheap retry going, nothing is drawn.
  // 'Exhausted' is decided on the ids shown THIS shift only. Found (retired) ids that are not yet released
  // (their group still has an unfound candidate) do not stop the shift: the spawner keeps its 1 s retry, so the
  // shift can never end up unable to show anything for good.
  return hasUnusedEntry(ANOMALY_LEDGER, nonImageLedger, used, gatedUnlocked)
    ? 'no-free-camera'
    : 'exhausted'
}
