import { GameConfig, Camera } from '../types/game'
import type { SituationConfig } from './situation'
import { stage } from '@stage/stage.config'

export const DEFAULT_CONFIG: GameConfig = {
  totalDurationMs: 480_000, // 8 real minutes = 22:00 -> 06:00 in game
  firstAnomalyDelayMs: 12_000, // first anomaly within 12 s — no dead opening
  anomalyIntervalMs: 30_000, // 30 s between spawns
  maxConcurrentAnomalies: 4, // 4 decided (#344)
  maxMisreports: 3,
  minCorrectReports: 4,
}

/** The eight cameras of the stage (names, places and base photos: `stage/stage.config.ts`). */
export const CAMERAS: Camera[] = [...stage.cameras]

/** In-game clock starts at 22:00 (night shift). 1 real second = 1 in-game minute, so 480 s -> 06:00. */
export const GAME_START_MINUTE_OF_DAY = 22 * 60

export const msToGameTime = (ms: number): string => {
  // Clamp to the shift: before 0 -> 22:00, after the end -> stop at 06:00.
  const clamped = Math.min(Math.max(0, ms), DEFAULT_CONFIG.totalDurationMs)
  const elapsedGameMinutes = Math.floor(clamped / 1000)
  const minuteOfDay =
    (GAME_START_MINUTE_OF_DAY + elapsedGameMinutes) % (24 * 60)
  const hours = Math.floor(minuteOfDay / 60)
  const minutes = minuteOfDay % 60
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`
}

/**
 * Anomaly draw (#221): at the category and type steps a group's weight is (its unused count) ^ this.
 * The count is the unused entries inside the camera already chosen. 0 = uniform, 1 = proportional
 * to count (at these two steps; the old behaviour there. The camera step and the final entry step
 * are always uniform). 0.75 was picked by simulating the real ledger (299 entries,
 * 6-11 per shift, 50k shifts; the shift was 6 minutes at the time of that simulation, now 8): at 0.5 an entry that is the only one of its category in a camera
 * showed up about 3x as often as before (up to 9.5%), which worsens repeats; at 0.75 the maximum
 * is about 5.4% (about 1.9x the mean) and the add_object share falls from 36% to 28%.
 */
export const DRAW_WEIGHT_EXPONENT = 0.75

/**
 * Share of appearances given to non-image anomalies (#77), PROVISIONAL (20%; tune by playing; phase weights are
 * undecided). It is the share of the ORDINARY draws: the stage's gated group (`story.gated`, `GATED_DRAW_SHARE` in
 * story.ts) is split off first at its own share of all draws, then, while both non-image and image candidates exist,
 * this fraction of the group's draws is a non-image anomaly and the rest an image one. Must be within [0, 1]:
 * `checkedShare` throws otherwise. When only one side has candidates it is used with no extra rng call.
 */
export const NON_IMAGE_DRAW_SHARE = 0.2

/** A draw share must be a number in [0, 1]; anything else (NaN, <0, >1) is a bug and throws instead of acting as 0 or 1. */
export const checkedShare = (name: string, share: number): number => {
  if (!(share >= 0 && share <= 1)) {
    throw new Error(`${name} must be within [0, 1], got ${share}`)
  }
  return share
}
checkedShare('NON_IMAGE_DRAW_SHARE', NON_IMAGE_DRAW_SHARE)

/** Dialogue timing and thresholds (docs/engine/save-data.md and docs/engine/dialogue-ledger.md describe the behaviour). */
export const DIALOGUE_CONFIG = {
  /** Wait after the shift starts before the opening conversation. */
  openingDelayMs: 4_000,
  /** Silence between conversations (chatter, and after any other conversation). */
  chatterIntervalMs: 30_000,
  /** When the single midpoint comment is due, in seconds of play time (the middle of the shift, derived from totalDurationMs). */
  midpointAtSec: DEFAULT_CONFIG.totalDurationMs / 2 / 1000,
  /** Quiet time after a `serious` conversation before chatter may appear. */
  seriousQuietMs: 20_000,
  /** Master switch of the spawn hint (#343): a hint subtitle for an anomaly left unreported too long (repeats, `spawn-hints.yaml`). */
  hintEnabled: true,
  /** How long an anomaly may stay unreported before its hint subtitle becomes due (play-time ms; provisional, tune by playing). */
  hintDelayMs: 45_000,
  /** Minimum gap between two spawn hints (wall-clock ms; provisional). */
  hintMinGapMs: 20_000,
  /** Chance (0-1) that a hint opportunity (once per `hintMinGapMs` of play time after `hintDelayMs`, per unreported anomaly) actually speaks; a miss waits for the next opportunity. */
  hintChance: 0.5,
  /**
   * Situation lines (#428, `situation.ts`): conversations that react to the state of the shift. Provisional values to
   * tune by playing. Each situation speaks with its own `chance` (a miss is forgotten), takes the place of a chatter
   * (not an extra subtitle), keeps `minGapMs` (wall clock) from its own last line and speaks at most `maxPerShift` times.
   */
  situations: {
    rules: {
      hot: { chance: 0.5, minGapMs: 90_000, maxPerShift: 2 },
      cold: { chance: 0.5, minGapMs: 120_000, maxPerShift: 2 },
      // brink and tenth are one-time moments by construction (the false-report count passes `brinkMisreports` once,
      // the find number passes `tenthCount` once), so a gap and a repeat limit mean nothing: 0 and 1 say so.
      brink: { chance: 0.7, minGapMs: 0, maxPerShift: 1 },
      tenth: { chance: 0.5, minGapMs: 0, maxPerShift: 1 },
    },
    hotCount: 3,
    hotWindowMs: 90_000,
    hotCleanCount: 5,
    coldAfterMs: 120_000,
    brinkMisreports: DEFAULT_CONFIG.maxMisreports - 1,
    tenthCount: 10,
    expireMs: 60_000,
  } satisfies SituationConfig,
}

/**
 * Master switch of the English subtitles (#326). While false, the subtitles stay Japanese even in an English
 * environment; turn it on once the `en` lines of `stage/dialogue/` are in and the Japanese has been playtested enough
 * (language policy, 2026-11-10). The only place this is read is `useSubtitle.ts` (through `pickSubtitle`).
 */
export const SUBTITLE_EN_ENABLED = false

/** The REPORT lamp blinks while this many anomalies or more are unreported (#344). */
export const ALERT_UNREPORTED_MIN = 3
