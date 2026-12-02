import { pickSpawnHint, type UsedState } from './dialogueEngine'
import type { DialogueLedger } from './dialogueLedger'

/**
 * When a spawn hint (#343) is due, per unreported anomaly: the play time it was first seen, one opportunity per
 * `hintMinGapMs` of play time once `hintDelayMs` has passed, the dice of the current opportunity (`hintChance`, rolled
 * once) and the wall-clock gap between two hints.
 *
 * No React and no timers: `useSubtitle` reports what it sees and asks which hints are due. The saved flags are read
 * through `readFlags`, and only for a ledger that has a gated hint.
 */

export interface SpawnHintConfig {
  hintEnabled: boolean
  hintDelayMs: number
  hintMinGapMs: number
  hintChance: number
}

export interface SpawnHintSchedule {
  /** Play time moved on: `openIds` are the anomalies on the cameras that are not reported yet. */
  see: (elapsedMs: number, openIds: readonly string[]) => void
  /**
   * Anomalies due for a hint now (oldest first): unreported, in a fresh opportunity whose dice came up, with a
   * conversation to say. Cheap checks first; the save is read only when one passes them.
   */
  due: (used: UsedState) => string[]
  /** The hint for `id` is on screen (`line` = the conversation shown): its opportunity is spent. */
  settle: (id: string, line: string | undefined) => void
  /** Per anomaly, the hint conversation shown last. */
  lastLines: Readonly<Record<string, string>>
}

export const createSpawnHintSchedule = (
  ledger: DialogueLedger,
  cfg: SpawnHintConfig,
  readFlags: () => Readonly<Record<string, boolean>>
): SpawnHintSchedule => {
  let openIds: readonly string[] = []
  const firstSeen = new Map<string, number>()
  let elapsedNow = 0
  // The last opportunity that spoke ("spent"), the dice of the current one, and the last hint's wall time.
  const spent = new Map<string, number>()
  const rolls = new Map<string, { n: number; pass: boolean }>()
  const lastHintLine: Record<string, string> = {}
  let lastHintAt = -Infinity
  let flagsKey = -2
  let flagsCache: Readonly<Record<string, boolean>> = {}
  // Only a gated (`unlock`) spawn hint needs the saved flags; without one the per-frame check never reads the save.
  const hintsGated = ledger.entries.some(
    (e: { kind: string; unlock?: string }) =>
      e.kind === 'spawn-hint' && e.unlock !== undefined
  )

  /** Opportunity number of an anomaly (-1 = not yet). */
  const opportunity = (id: string): number => {
    const waited = elapsedNow - (firstSeen.get(id) ?? elapsedNow)
    return waited < cfg.hintDelayMs
      ? -1
      : Math.floor((waited - cfg.hintDelayMs) / cfg.hintMinGapMs)
  }

  return {
    see: (elapsedMs, ids) => {
      elapsedNow = elapsedMs
      openIds = ids
      for (const id of ids) if (!firstSeen.has(id)) firstSeen.set(id, elapsedMs)
    },
    due: used => {
      if (!cfg.hintEnabled) return []
      if (Date.now() - lastHintAt < cfg.hintMinGapMs) return []
      const open = openIds.filter(id => {
        const n = opportunity(id)
        return n >= 0 && n > (spent.get(id) ?? -1)
      })
      if (open.length === 0) return []
      // Gated: read the saved flags once per opportunity, not on every frame.
      let flags: Readonly<Record<string, boolean>> = {}
      if (hintsGated) {
        const key = Math.max(...open.map(opportunity))
        if (key !== flagsKey) {
          flagsKey = key
          flagsCache = readFlags()
        }
        flags = flagsCache
      }
      return open
        .filter(id => {
          if (
            pickSpawnHint(
              ledger,
              id,
              used,
              () => 0,
              flags,
              lastHintLine[id]
            ) === null
          )
            return false
          const n = opportunity(id)
          let r = rolls.get(id)
          if (!r || r.n !== n) {
            r = { n, pass: Math.random() < cfg.hintChance }
            rolls.set(id, r)
          }
          return r.pass
        })
        .sort((a, b) => (firstSeen.get(a) ?? 0) - (firstSeen.get(b) ?? 0))
    },
    settle: (id, line) => {
      spent.set(id, opportunity(id))
      if (line !== undefined) lastHintLine[id] = line
      lastHintAt = Date.now()
    },
    lastLines: lastHintLine,
  }
}
