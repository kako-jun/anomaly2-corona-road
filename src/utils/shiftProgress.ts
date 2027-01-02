import ledger from 'virtual:dialogue'
import anomalies from 'virtual:anomalies'
import nonImage from 'virtual:non-image-anomalies'
import { gatedIdsOf } from './anomalyLedger'
import type { FlagDef, FlagTrigger } from './dialogueLedger'
import {
  duePersonFlags,
  newlyRaisedFlags,
  storyFlagNames,
} from './dialogueEngine'
import { DEFAULT_CONFIG } from './gameConfig'
import { stageOf } from './investigationNote'
import { MEMO_INDEX } from './memoIndex'
import { markShown, pickMemos, queueMemos } from './memoSelect'
import { emptySave, load, nextEpoch, update } from './saveData'
import type { LastShift, SaveData } from './saveData'

/**
 * Ids of the gated group's anomalies: ledger entries (image + produced, and non_image + produced) with a `group`, passed in through
 * `virtual:anomalies` (#83). The anomaly ledger is the only source; nothing is listed here.
 */
const GATED_IDS: ReadonlySet<string> = new Set(
  gatedIdsOf([...anomalies, ...nonImage])
)

const STORY_FLAGS = storyFlagNames(ledger)

/**
 * The story persons (#430): ledger entries with `story_flag`, by flag name. A person's flag is raised by reporting the
 * person (`recordFound`), never by progress; the flag's conditions only say when the person may appear.
 */
export const PERSON_BY_FLAG: ReadonlyMap<string, string> = new Map(
  anomalies.flatMap(e => (e.storyFlag ? [[e.storyFlag, e.id] as const] : []))
)
const PERSON_FLAGS: ReadonlySet<string> = new Set(PERSON_BY_FLAG.keys())
const PERSON_ID_SET: ReadonlySet<string> = new Set(PERSON_BY_FLAG.values())

/** True for the id of a story person's anomaly (#430). */
export const isPersonId = (id: string): boolean => PERSON_ID_SET.has(id)

const progressOf = (cur: SaveData) => ({
  foundIds: cur.foundIds,
  foundTotal: cur.foundTotal,
  loops: cur.loops,
  flags: cur.flags,
  gatedIds: GATED_IDS,
})

/** The flag of the story person who may appear now (conditions hold, not reported yet), or null. At most one at a time. */
export const duePerson = (cur: SaveData): string | null =>
  duePersonFlags(ledger.flags, progressOf(cur), PERSON_FLAGS)[0] ?? null

/** Name of the flag that a trigger (#430) raises, per flags.yaml (`trigger:`); absent = no flag listens to it. */
export const flagOfTrigger = (trigger: FlagTrigger): string | undefined =>
  ledger.flags.find((d: FlagDef) => d.when.trigger === trigger)?.name

/** Raise the flag that listens to `trigger`, once. Returns its name when it rose now (its story is queued), else null. */
export const raiseTrigger = (trigger: FlagTrigger): string | null => {
  const name = flagOfTrigger(trigger)
  return name !== undefined && raiseTriggerFlag(name) ? name : null
}

/** Save a flag raised by the game itself (a trigger flag, #430): once only; its story waits to be played. Returns whether it was raised now. */
const raiseTriggerFlag = (name: string): boolean => {
  // Already raised: nothing to write (this is asked every few hundred ms while the final person waits).
  if (load().flags[name]) return false
  let raised = false
  update(cur => {
    if (cur.flags[name]) return cur
    raised = true
    return {
      ...cur,
      flags: { ...cur.flags, [name]: true },
      pendingStories: cur.pendingStories.includes(name)
        ? cur.pendingStories
        : [...cur.pendingStories, name],
    }
  })
  return raised
}

/** Raise every flag whose condition now holds; the new names go to `out` (definition order). */
const withRaisedFlags = (cur: SaveData, out: string[]): SaveData => {
  const raised = newlyRaisedFlags(ledger.flags, {
    ...progressOf(cur),
    manualFlags: PERSON_FLAGS,
  })
  if (raised.length === 0) return cur
  out.push(...raised)
  const flags = { ...cur.flags }
  for (const name of raised) flags[name] = true
  // The flag is saved as raised; its story waits (also across a reload) until it has been played.
  const pendingStories = [
    ...cur.pendingStories,
    ...raised.filter(
      n => STORY_FLAGS.has(n) && !cur.pendingStories.includes(n)
    ),
  ]
  return { ...cur, flags, pendingStories }
}

/** Reporting a story person raises that person's flag (#430), with its story waiting to be played. */
const raisePersonFlag = (
  cur: SaveData,
  anomalyId: string,
  out: string[]
): SaveData => {
  const flag = [...PERSON_BY_FLAG].find(([, id]) => id === anomalyId)?.[0]
  if (flag === undefined || cur.flags[flag]) return cur
  out.push(flag)
  return {
    ...cur,
    flags: { ...cur.flags, [flag]: true },
    pendingStories: STORY_FLAGS.has(flag)
      ? [...cur.pendingStories.filter(f => f !== flag), flag]
      : cur.pendingStories,
  }
}

/** A correct report: count it, remember the id (and retire it from the draw, #427), save, and return the flags that just rose. */
export const recordFound = (anomalyId: string): string[] => {
  const out: string[] = []
  update(cur =>
    withRaisedFlags(
      raisePersonFlag(
        queueMemos(
          {
            ...cur,
            foundTotal: cur.foundTotal + 1,
            foundIds: cur.foundIds.includes(anomalyId)
              ? cur.foundIds
              : [...cur.foundIds, anomalyId],
            retiredIds: cur.retiredIds.includes(anomalyId)
              ? cur.retiredIds
              : [...cur.retiredIds, anomalyId],
          },
          anomalyId,
          MEMO_INDEX.get(anomalyId)
        ),
        anomalyId,
        out
      ),
      out
    )
  )
  return out
}

/**
 * A shift ended (dawn, withdraw or the true ending): one more loop, and how it went is kept for the
 * investigation note (#297). Flags that depend on loops rise at the next shift start.
 *
 * The result's memos are chosen here, once (#325): what is picked moves from waiting to shown and is written into
 * `lastShift`, so opening the result again shows the same memos. What is not picked stays waiting for a later shift.
 */
export const recordShiftEnd = (shift: LastShift): void => {
  update(cur => {
    const pick = pickMemos(cur, stageOf(cur), MEMO_INDEX)
    return {
      ...markShown(cur, pick),
      loops: cur.loops + 1,
      lastShift: {
        ...shift,
        ...(pick.memoFlag ? { memoFlag: pick.memoFlag } : {}),
        ...(pick.memo ? { memo: pick.memo } : {}),
      },
    }
  })
}

/** Shift start: raise flags that became true between shifts (loop-based ones) and return them. */
export const raiseFlagsAtStart = (): string[] => {
  const out: string[] = []
  update(cur => withRaisedFlags(cur, out))
  return out
}

/** The true ending was reached: from now on this save only offers "start over" (#294). */
export const recordEndingReached = (): void => {
  update(cur => ({ ...cur, endingReached: true }))
}

/**
 * Whether the save holds anything `resetProgress` would wipe: the title offers START OVER only then (anomaly3 #117). The
 * generation number and the settings are not progress.
 */
export const hasProgress = (save: SaveData): boolean => {
  const empty = emptySave() as unknown as Record<string, unknown>
  return Object.entries(save).some(
    ([key, value]) =>
      !['v', 'epoch', 'settings'].includes(key) &&
      value !== undefined &&
      JSON.stringify(value) !== JSON.stringify(empty[key])
  )
}

/** Start over (#294): wipe all progress. Only the settings (brightness, contrast, volume) survive; they are not progress (the confirmation text does not mention them). */
export const resetProgress = (): void => {
  update(cur => ({
    ...emptySave(),
    epoch: nextEpoch(cur.epoch),
    ...(cur.settings ? { settings: cur.settings } : {}),
  }))
}

/**
 * The shift length for the investigation note. Time ran out (dawn, true ending) = the whole shift, whatever the
 * last animation frame happened to read (a tick can land a few ms before the end and show 7:59). A withdraw is
 * cut short, so it keeps the real time.
 */
export const shiftDurationMs = (
  closing: LastShift['closing'],
  elapsedMs: number
): number =>
  closing === 'withdraw'
    ? Math.min(Math.max(0, elapsedMs), DEFAULT_CONFIG.totalDurationMs)
    : DEFAULT_CONFIG.totalDurationMs

/**
 * Un-retire ids (#427): a group of anomalies was used up, so all of its ids may be drawn again. `foundIds` is not
 * touched (statistics, milestones and the flag conditions keep counting what was ever found).
 */
export const unretire = (ids: readonly string[]): void => {
  if (ids.length === 0) return
  const drop = new Set(ids)
  update(cur => ({
    ...cur,
    retiredIds: cur.retiredIds.filter(id => !drop.has(id)),
  }))
}
