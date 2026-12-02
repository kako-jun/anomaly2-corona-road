import type { EngineFeedGlitchKind } from '../engine/effects'
import { EFFECTS } from './effectTable'

/**
 * Camera feed glitches (#78): the picture of the watched camera goes wrong (black, noise, shift, colour fringe ...).
 * Each kind is one rendering of a `feed_glitch` ledger entry (the engine's RT-FEED-NN, or a stage's own); the ledger is
 * the source of the list of anomalies and the effect registry (src/engine/effects.ts, stage/effects.ts) says which kinds
 * draw each one. The rendering itself is CSS keyed by
 * `data-glitch` on the glass (src/styles/feedGlitch.css), the SVG filters in `FeedGlitchFilters`, and
 * `GlitchCanvas`. A glitch is switched on by an appearing `feed_glitch` anomaly (#77: the camera is drawn at random, the
 * kind is one of `feedGlitchKindsOf(id)`, see nonImageEffects.ts) and off when it is reported, or by the dev-only forced
 * path below.
 */

/**
 * A feed-glitch kind: one of the engine's (`ENGINE_FEED_KINDS`, src/engine/effects.ts) or one a stage registers (the
 * kind of a walking figure, or of the stage's own feed effect in stage/effects.ts, styled in stage/effects.css).
 */
export type FeedGlitchKind = EngineFeedGlitchKind | (string & {})

/** Every kind the game can draw now (the merged registry, src/utils/effectRegistry.ts). */
export const FEED_GLITCH_KINDS: readonly FeedGlitchKind[] = EFFECTS.feedKinds

/** The ledger entry each kind draws (one entry may have several kinds: exposure is bright or dark, shake is small or hard). */
export const FEED_GLITCH_LEDGER_ID: Readonly<Record<string, string>> =
  EFFECTS.feedKindId

/** The kinds that draw one ledger entry (exposure has two, shake has two); empty for an entry no kind draws. */
export const feedGlitchKindsOf = (ledgerId: string): FeedGlitchKind[] =>
  Object.hasOwn(EFFECTS.feed, ledgerId) ? [...EFFECTS.feed[ledgerId].kinds] : []

export const isFeedGlitchKind = (v: unknown): v is FeedGlitchKind =>
  typeof v === 'string' && (FEED_GLITCH_KINDS as readonly string[]).includes(v)

/**
 * Dev-only forced glitch: `?glitch=<kind>` in the URL. `dev` is `import.meta.env.DEV`, so a production build never
 * reads the URL and the game is unchanged. An unknown kind is ignored.
 */
export const forcedFeedGlitch = (
  search: string,
  dev: boolean
): FeedGlitchKind | undefined => {
  if (!dev) return undefined
  const v = new URLSearchParams(search).get('glitch')
  return isFeedGlitchKind(v) ? v : undefined
}

/** Tiny seeded generator (mulberry32) so fixed things (dead pixels) sit in the same places every time. */
export const seededRandom = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
