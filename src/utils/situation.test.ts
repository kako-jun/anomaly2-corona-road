import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, DIALOGUE_CONFIG } from './gameConfig'
import type { Situation } from './dialogueLedger'
import { createSituationTracker } from './situation'
import type { SituationConfig } from './situation'

const CFG: SituationConfig = DIALOGUE_CONFIG.situations
/** A config where every opportunity speaks (chance 1) and nothing limits it, to test the detection alone. */
const ALWAYS: SituationConfig = {
  ...CFG,
  rules: {
    hot: { chance: 1, minGapMs: 0, maxPerShift: 99 },
    cold: { chance: 1, minGapMs: 0, maxPerShift: 99 },
    brink: { chance: 1, minGapMs: 0, maxPerShift: 99 },
    tenth: { chance: 1, minGapMs: 0, maxPerShift: 99 },
  },
}

/** Mulberry32: a small seeded generator, so the statistics are reproducible. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

describe('situation detection (every opportunity speaks)', () => {
  it('hot: three finds within the window, or the fifth find with no false report', () => {
    const t = createSituationTracker(ALWAYS, () => 0)
    t.found(10_000, 10_000, 1, 0)
    t.found(40_000, 40_000, 2, 0)
    expect(t.take(40_000)).toBeNull()
    t.found(70_000, 70_000, 3, 0)
    expect(t.take(70_000)).toBe('hot')

    // The clean run counts from the fifth find (hotCleanCount): the fourth is the quota find, which has its own line.
    const slow = createSituationTracker(ALWAYS, () => 0)
    const times = [0, 100_000, 200_000, 300_000, 400_000]
    for (const [i, at] of times.slice(0, 4).entries())
      slow.found(at, at, i + 1, 0)
    expect(slow.take(300_000)).toBeNull() // too far apart, and not yet the fifth
    slow.found(times[4], times[4], 5, 0)
    expect(slow.take(times[4])).toBe('hot') // fifth with a clean run

    const missed = createSituationTracker(ALWAYS, () => 0)
    for (const [i, at] of times.entries()) missed.found(at, at, i + 1, 1)
    expect(missed.take(times[4])).toBeNull() // a false report spoils the clean run
  })
  it('tenth: the tenth find of the shift offers tenth, never hot (an earlier waiting hot, if any, is the one that holds the place)', () => {
    const t = createSituationTracker(ALWAYS, () => 0)
    for (let i = 1; i <= 9; i++) t.found(i * 1000, i * 1000, i, 0)
    t.settle('hot', 1) // clear whatever hot said
    expect(t.take(9000)).toBeNull()
    t.found(10_000, 10_000, 10, 0)
    expect(t.take(10_000)).toBe('tenth')
  })
  it('stopRejoicing (the child is found, #510): a waiting hot goes, hot / tenth are not offered again, brink and cold still are', () => {
    const t = createSituationTracker(ALWAYS, () => 0)
    t.found(10_000, 10_000, 1, 0)
    t.found(40_000, 40_000, 2, 0)
    t.found(70_000, 70_000, 3, 0)
    expect(t.take(70_000)).toBe('hot')
    t.stopRejoicing()
    expect(t.take(70_000)).toBeNull()
    t.found(80_000, 80_000, 4, 0)
    t.found(90_000, 90_000, 10, 0)
    expect(t.take(90_000)).toBeNull()
    t.misreport(95_000, 2)
    expect(t.take(95_000)).toBe('brink')
    t.settle('brink', 95_000)
    t.tick(95_000 + 10 * 60_000, 96_000)
    expect(t.take(96_000)).toBe('cold')
  })
  it('a find drops a waiting cold (the long quiet it spoke of is over)', () => {
    const t = createSituationTracker(ALWAYS, () => 0)
    t.tick(CFG.coldAfterMs, 1)
    expect(t.take(1)).toBe('cold')
    t.found(CFG.coldAfterMs + 1000, 2, 1, 0)
    expect(t.take(2)).toBeNull()
  })
  it('brink: exactly when the false reports reach one short of a withdraw', () => {
    const t = createSituationTracker(ALWAYS, () => 0)
    t.misreport(1000, 1)
    expect(t.take(1000)).toBeNull()
    t.misreport(2000, DEFAULT_CONFIG.maxMisreports - 1)
    expect(t.take(2000)).toBe('brink')
  })
  it('cold: one opportunity per coldAfterMs without a find, restarted by a find', () => {
    const t = createSituationTracker(ALWAYS, () => 0)
    t.tick(CFG.coldAfterMs - 1, 1)
    expect(t.take(1)).toBeNull()
    t.tick(CFG.coldAfterMs, 2)
    expect(t.take(2)).toBe('cold')
    t.settle('cold', 3)
    t.tick(CFG.coldAfterMs + 5000, 4) // the same stretch does not offer again
    expect(t.take(4)).toBeNull()
    t.found(CFG.coldAfterMs + 6000, 5, 1, 0)
    t.tick(CFG.coldAfterMs + 6000 + CFG.coldAfterMs, 6)
    expect(t.take(6)).toBe('cold')
  })
  it('a situation that did not speak within expireMs is dropped, not carried', () => {
    const t = createSituationTracker(ALWAYS, () => 0)
    t.misreport(1000, 2)
    expect(t.take(1000 + CFG.expireMs)).toBe('brink')
    expect(t.take(1000 + CFG.expireMs + 1)).toBeNull()
  })
  it('the waiting place goes to the more pressing situation (brink > cold > hot > tenth), in either order of arrival', () => {
    const t = createSituationTracker(ALWAYS, () => 0)
    t.misreport(1000, 2)
    t.found(2000, 2000, 10, 0) // tenth arrives while brink waits: dropped
    expect(t.take(2000)).toBe('brink')

    const u = createSituationTracker(ALWAYS, () => 0)
    u.found(1000, 1000, 10, 0) // tenth waits
    u.tick(CFG.coldAfterMs + 1000, 2000) // cold replaces it
    expect(u.take(2000)).toBe('cold')
    u.misreport(3000, 2) // brink replaces cold
    expect(u.take(3000)).toBe('brink')
    u.tick(CFG.coldAfterMs * 2 + 1000, 4000) // cold does not replace brink
    expect(u.take(4000)).toBe('brink')

    const v = createSituationTracker(ALWAYS, () => 0)
    for (const [i, at] of [0, 1000, 2000].entries()) v.found(at, at, i + 1, 0) // hot waits
    expect(v.take(2000)).toBe('hot')
    v.found(3000, 3000, 10, 0) // tenth is below hot: dropped
    expect(v.take(3000)).toBe('hot')
  })
  it('a hot that already waits is dropped when the quota is reached', () => {
    const t = createSituationTracker(ALWAYS, () => 0)
    for (const [i, at] of [0, 1000, 2000].entries()) t.found(at, at, i + 1, 0)
    expect(t.take(2000)).toBe('hot') // waits (three finds in the window)
    t.found(3000, 3000, 4, 0, true) // the fourth find reaches the quota
    expect(t.take(3000)).toBeNull()
  })
  it('the find that reaches the quota does not also offer hot (the quota conversation speaks there)', () => {
    const t = createSituationTracker(ALWAYS, () => 0)
    for (const [i, at] of [0, 1000].entries()) t.found(at, at, i + 1, 0)
    t.found(2000, 2000, 3, 0, true) // the third find in the window, and the one that reached the quota
    expect(t.take(2000)).toBeNull()
    const u = createSituationTracker(ALWAYS, () => 0)
    for (const [i, at] of [0, 1000].entries()) u.found(at, at, i + 1, 0)
    u.found(2000, 2000, 3, 0, false)
    expect(u.take(2000)).toBe('hot')
  })
})

describe('situation limits', () => {
  it('a missed roll is forgotten, not carried over', () => {
    let roll = 0.99 // above every chance
    const t = createSituationTracker(CFG, () => roll)
    t.misreport(1000, 2)
    expect(t.take(1000)).toBeNull()
    roll = 0 // the next opportunity is a new one; the old miss does not come back
    expect(t.take(2000)).toBeNull()
  })
  it('the same situation keeps minGapMs and is capped at maxPerShift', () => {
    const rules = {
      ...ALWAYS.rules,
      cold: { chance: 1, minGapMs: 100_000, maxPerShift: 2 },
    }
    const t = createSituationTracker({ ...ALWAYS, rules }, () => 0)
    let wall = 0
    const say = () => {
      wall += 1
      const s = t.take(wall)
      if (s) t.settle(s, wall)
      return s
    }
    t.tick(CFG.coldAfterMs, wall)
    expect(say()).toBe('cold')
    wall = 50_000
    t.found(wall, wall, 1, 0)
    t.tick(wall + CFG.coldAfterMs, wall) // too soon after the last cold
    expect(say()).toBeNull()
    wall = 200_000
    t.found(wall, wall, 2, 0)
    t.tick(wall + CFG.coldAfterMs, wall)
    expect(say()).toBe('cold')
    wall = 400_000
    t.found(wall, wall, 3, 0)
    t.tick(wall + CFG.coldAfterMs, wall) // the cap of two
    expect(say()).toBeNull()
  })
})

/**
 * Statistics over many shifts (#428): the situation lines are not an extra subtitle and do not come too often.
 * A shift is simulated the way the hook runs it: a conversation slot every chatterIntervalMs (a situation that is due
 * takes the slot, otherwise chatter does), finds and false reports at random times.
 */
describe('situation statistics over many shifts', () => {
  const SHIFTS = 2000
  const SLOT_MS = DIALOGUE_CONFIG.chatterIntervalMs
  const TOTAL = DEFAULT_CONFIG.totalDurationMs

  interface Result {
    subtitles: number
    chatter: number
    said: Situation[]
    sameTwiceInARow: number
    opportunities: number
  }
  const shift = (seed: number, withSituations: boolean): Result => {
    const rng = seeded(seed)
    const roll = seeded(seed * 7 + 1)
    // Wrap the roller to count the opportunities (each roll is one opportunity that survived the limits).
    let opportunities = 0
    const counting = () => {
      opportunities++
      return roll()
    }
    const t = createSituationTracker(CFG, counting)
    // Random events: a find roughly every 25-60 s, a false report roughly every 120-200 s.
    const events: { at: number; kind: 'find' | 'miss' }[] = []
    for (
      let at = 20_000 + rng() * 30_000;
      at < TOTAL;
      at += 25_000 + rng() * 35_000
    )
      events.push({ at, kind: 'find' })
    for (
      let at = 60_000 + rng() * 100_000;
      at < TOTAL;
      at += 120_000 + rng() * 80_000
    )
      events.push({ at, kind: 'miss' })
    events.sort((a, b) => a.at - b.at)
    let found = 0
    let miss = 0
    let ei = 0
    const said: Situation[] = []
    let chatter = 0
    let sameTwiceInARow = 0
    let previousSlot: Situation | null = null
    // Slots: the opening at 4 s, then one slot per 30 s of silence plus a few seconds on screen (about 40 s).
    for (let at = 4000; at < TOTAL; at += SLOT_MS + 10_000) {
      while (ei < events.length && events[ei].at <= at) {
        const e = events[ei++]
        if (e.kind === 'find') {
          found++
          if (withSituations) t.found(e.at, e.at, found, miss)
        } else {
          miss++
          if (withSituations) t.misreport(e.at, miss)
        }
      }
      if (withSituations) t.tick(at, at)
      const s = withSituations ? t.take(at) : null
      if (s) {
        t.settle(s, at)
        if (previousSlot === s) sameTwiceInARow++
        said.push(s)
        previousSlot = s
      } else {
        chatter++
        previousSlot = null
      }
    }
    return {
      subtitles: said.length + chatter,
      chatter,
      said,
      sameTwiceInARow,
      opportunities,
    }
  }

  const all = Array.from({ length: SHIFTS }, (_, i) => ({
    on: shift(i + 1, true),
    off: shift(i + 1, false),
  }))

  it('the number of subtitles is exactly what chatter alone would give (a situation takes a chatter slot)', () => {
    for (const { on, off } of all) expect(on.subtitles).toBe(off.subtitles)
    const mean = (f: (r: Result) => number, k: 'on' | 'off') =>
      all.reduce((a, r) => a + f(r[k]), 0) / SHIFTS
    expect(
      Math.abs(mean(r => r.subtitles, 'on') - mean(r => r.subtitles, 'off'))
    ).toBe(0)
  })
  it('a situation is not said every time: on average well under one extra line in four slots, within the per-shift cap', () => {
    const perShift = all.map(r => r.on.said.length)
    const mean = perShift.reduce((a, b) => a + b, 0) / SHIFTS
    const slots = all[0].on.subtitles
    expect(mean).toBeGreaterThan(0.3) // they do come
    expect(mean / slots).toBeLessThan(0.25) // but a chatter slot is mostly still a chatter
    for (const r of all) {
      for (const s of ['hot', 'cold', 'brink', 'tenth'] as Situation[])
        expect(r.on.said.filter(x => x === s).length).toBeLessThanOrEqual(
          CFG.rules[s].maxPerShift
        )
    }
  })
  it('the share of opportunities that speak is near each chance (rolled once, a miss is forgotten)', () => {
    // brink: one opportunity per shift that reaches 2 false reports; the spoken share follows its chance.
    let offered = 0
    let spoken = 0
    for (let i = 0; i < SHIFTS; i++) {
      const r = seeded(i + 99)
      const t = createSituationTracker(CFG, r)
      t.misreport(1000, CFG.brinkMisreports)
      offered++
      if (t.take(1000) === 'brink') spoken++
    }
    expect(spoken / offered).toBeGreaterThan(CFG.rules.brink.chance - 0.04)
    expect(spoken / offered).toBeLessThan(CFG.rules.brink.chance + 0.04)
  })
  it('the same situation never takes two slots in a row within a shift', () => {
    expect(all.reduce((a, r) => a + r.on.sameTwiceInARow, 0)).toBe(0)
  })
})
