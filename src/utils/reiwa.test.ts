// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { resolve } from 'node:path'
import {
  parseLedger,
  parseLedgerRecords,
  checkGroups,
  gatedIdsOf,
  type LedgerEntry,
} from './anomalyLedger'
import { pickLedgerEntry, spawnableEntries } from './anomalyData'
import { GATED, GATED_DRAW_SHARE } from './story'
import { readLedgerYaml } from './ledgerFiles'

const raw = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  camera_id: 'CAM01',
  category: 'object',
  anomaly_type: 'add_object',
  overlay: `stage/overlays/cam01/${id}.webp`,
  overlay_origin: '(1,2)',
  dimensions: '3x4',
  ...over,
})
const ledgerOf = (...anomalies: unknown[]) => ({ anomalies })

describe('Reiwa ids from the ledger (#83)', () => {
  it('marks only entries with a group', () => {
    const entries = parseLedger(
      ledgerOf(
        raw('a', { group: 'reiwa' }),
        raw('b', { candidate_id: 'CR-RZ-01' }),
        raw('c'),
        raw('e', { group: 'reiwa' })
      )
    )
    expect(gatedIdsOf(entries)).toEqual(['a', 'e'])
  })
  it('does not include planned or non-image entries', () => {
    const entries = parseLedger(
      ledgerOf(
        raw('a', { group: 'reiwa' }),
        raw('p', { group: 'reiwa', status: 'planned' }),
        {
          id: 'n',
          group: 'reiwa',
          status: 'planned',
          kind: 'non_image',
          category: 'environment',
          anomaly_type: 'sound',
          detail: 'x',
        }
      )
    )
    expect(gatedIdsOf(entries)).toEqual(['a'])
  })
  it('the parser accepts a group on any kind, rejects a bad name, and names the new key for the old `reiwa`', () => {
    const nonImage = {
      id: 'n',
      status: 'planned',
      kind: 'non_image',
      category: 'environment',
      anomaly_type: 'sound',
      detail: 'x',
    }
    expect(
      parseLedgerRecords(ledgerOf({ ...nonImage, group: 'reiwa' }))[0].group
    ).toBe('reiwa')
    expect(parseLedgerRecords(ledgerOf(raw('a')))[0].group).toBeUndefined()
    for (const bad of [true, false, 1, 'Reiwa', 'a b', ''])
      expect(() =>
        parseLedgerRecords(ledgerOf(raw('a', { group: bad })))
      ).toThrow(/"a".*group/)
    for (const old of [true, false, 'yes'])
      expect(() =>
        parseLedgerRecords(ledgerOf(raw('a', { reiwa: old })))
      ).toThrow(/"a".*"reiwa" was renamed.*group/)
  })
  it('has no duplicate ids', () => {
    const e = parseLedger(ledgerOf(raw('a', { group: 'reiwa' })))
    expect(gatedIdsOf([...e, ...e])).toEqual(['a'])
  })
  it('real ledger: six image and three sound Reiwa entries are produced', () => {
    const yaml = readLedgerYaml(resolve(__dirname, '../..'))
    const marked = parseLedgerRecords(yaml).filter(r => r.group)
    expect(marked).toHaveLength(9)
    expect(marked.every(r => r.status === 'produced')).toBe(true)
    expect(
      marked
        .filter(r => r.kind === 'non_image')
        .map(r => r.id)
        .sort()
    ).toEqual(['CR-RZ-07', 'CR-RZ-08', 'CR-RZ-09'])
    const ids = gatedIdsOf(parseLedger(yaml))
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.sort()).toEqual([
      'AR-01-power-bank',
      'AR-02-smartphone-facedown',
      'AR-03-silver-can',
      'AR-04-earbud-single',
      'AR-05-pet-bottle',
      'AR-07-mask-on-floor',
    ])
  })
})

const mk = (id: string, cameraId: number, reiwa = false): LedgerEntry => ({
  id,
  cameraId,
  category: 'Object',
  anomalyType: 'add_object',
  overlay: `stage/overlays/cam01/${id}.webp`,
  origin: { x: 1, y: 2 },
  size: { w: 3, h: 4 },
  ...(reiwa ? { group: 'reiwa' } : {}),
})

/** Deterministic rng whose successive calls differ (a constant one would pin every stage to one value). */
const lcg = (seed: number) => {
  let x = (seed + 1) * 104729
  return () => {
    x = (x * 48271) % 2147483647
    return x / 2147483647
  }
}

describe('Reiwa gate on the draw (#83)', () => {
  const entries = [mk('old', 1), mk('rz', 1, true), mk('rz2', 2, true)]
  const sweep = (unlocked: boolean) => {
    const got = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const r = pickLedgerEntry(
        entries,
        [1, 2],
        new Set(),
        lcg(i),
        0.75,
        unlocked
      )
      if (r) got.add(r.id)
    }
    return got
  }
  it('uses elder3 as the unlock flag', () => {
    expect(GATED?.flag).toBe('elder3')
  })
  it('never returns a Reiwa entry before elder3', () => {
    expect([...sweep(false)]).toEqual(['old'])
  })
  it('returns Reiwa entries after elder3', () => {
    const got = sweep(true)
    expect(got.has('rz')).toBe(true)
    expect(got.has('rz2')).toBe(true)
  })
  it('defaults to locked', () => {
    expect(pickLedgerEntry([mk('rz', 1, true)], [1], new Set())).toBeNull()
  })
  it('spawnableEntries filters only while locked', () => {
    expect(spawnableEntries(entries, false).map(e => e.id)).toEqual(['old'])
    expect(spawnableEntries(entries, true)).toHaveLength(3)
  })
})

describe('child through three Reiwa reports (#83)', () => {
  const fresh = async () => {
    localStorage.clear()
    vi.resetModules()
    vi.doMock('virtual:anomalies', () => ({
      default: [
        mk('x', 1),
        mk('r1', 1, true),
        mk('r2', 2, true),
        mk('r3', 3, true),
      ],
    }))
    vi.doMock('virtual:dialogue', () => ({
      default: {
        flags: [
          { name: 'elder3', when: { foundUnique: 2 } },
          {
            name: 'child',
            when: { foundUnique: 4, gatedFound: 3, requires: ['elder3'] },
          },
        ],
        entries: [],
      },
    }))
    const progress = await import('./shiftProgress')
    const saveData = await import('./saveData')
    return { ...progress, load: saveData.load }
  }
  it('raises child on the third distinct Reiwa report', async () => {
    const { recordFound, load } = await fresh()
    expect(recordFound('x')).toEqual([])
    expect(recordFound('r1')).toEqual(['elder3'])
    expect(recordFound('r2')).toEqual([])
    expect(recordFound('r2')).toEqual([])
    expect(load().flags.child).toBeUndefined()
    expect(recordFound('r3')).toEqual(['child'])
  })
  it('does not raise child when the three are not all Reiwa', async () => {
    const { recordFound, load } = await fresh()
    recordFound('x')
    recordFound('r1')
    recordFound('r2')
    recordFound('x')
    expect(load().flags.child).toBeUndefined()
  })
})

/** Good-quality seeded rng for share measurement. */
const mulberry32 = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

describe('Reiwa group share of the draw (#286)', () => {
  const many = [
    ...Array.from({ length: 60 }, (_, i) => mk(`o${i}`, 1 + (i % 3))),
    ...Array.from({ length: 6 }, (_, i) => mk(`rz${i}`, 1 + (i % 3), true)),
  ]
  it('uses a provisional share of 6%', () => {
    expect(GATED_DRAW_SHARE).toBe(0.06)
  })
  it('gives Reiwa about 6% of 50000 draws', () => {
    const rng = mulberry32(286)
    let n = 0
    const N = 50000
    for (let i = 0; i < N; i++) {
      const r = pickLedgerEntry(many, [1, 2, 3], new Set(), rng, 0.75, true)
      if (r?.group === 'reiwa') n++
    }
    const share = n / N
    console.log(`reiwa share over ${N} draws: ${(share * 100).toFixed(3)}%`)
    expect(share).toBeGreaterThan(0.055)
    expect(share).toBeLessThan(0.065)
  })
  it('never draws Reiwa while locked, however large the share', () => {
    const rng = mulberry32(1)
    for (let i = 0; i < 2000; i++) {
      const r = pickLedgerEntry(many, [1, 2, 3], new Set(), rng, 0.75, false, 1)
      expect(r?.group).toBeUndefined()
    }
  })
  it('honours the share argument at both ends', () => {
    const rng = mulberry32(2)
    for (let i = 0; i < 200; i++) {
      expect(
        pickLedgerEntry(many, [1, 2, 3], new Set(), rng, 0.75, true, 1)?.group
      ).toBe('reiwa')
      expect(
        pickLedgerEntry(many, [1, 2, 3], new Set(), rng, 0.75, true, 0)?.group
      ).toBeUndefined()
    }
  })
  it('falls back to the other side when one has no candidate', () => {
    // only Reiwa left (all ordinary used): still returned
    const used = new Set(many.filter(e => !e.group).map(e => e.id))
    expect(
      pickLedgerEntry(many, [1, 2, 3], used, () => 0.99, 0.75, true)?.group
    ).toBe('reiwa')
    // Reiwa cameras full: ordinary returned even when the roll says Reiwa
    const r = pickLedgerEntry(
      [mk('o', 1), mk('rz', 2, true)],
      [1],
      new Set(),
      () => 0,
      0.75,
      true
    )
    expect(r?.id).toBe('o')
    // nothing left
    expect(
      pickLedgerEntry(
        many,
        [1, 2, 3],
        new Set(many.map(e => e.id)),
        Math.random,
        0.75,
        true
      )
    ).toBeNull()
  })
  it('never repeats a used entry', () => {
    const rng = mulberry32(3)
    const used = new Set<string>()
    for (let i = 0; i < 66; i++) {
      const r = pickLedgerEntry(many, [1, 2, 3], used, rng, 0.75, true)!
      expect(used.has(r.id)).toBe(false)
      used.add(r.id)
    }
    expect(pickLedgerEntry(many, [1, 2, 3], used, rng, 0.75, true)).toBeNull()
  })
})

describe("every ledger group is the stage's gated group (#501)", () => {
  const records = [
    { id: 'a', group: 'reiwa' },
    { id: 'b' },
    { id: 'c', group: 'reiwa' },
  ]
  it("accepts the gated group's name and entries without a group", () => {
    expect(() => checkGroups(records, 'reiwa')).not.toThrow()
    expect(() => checkGroups([{ id: 'b' }], null)).not.toThrow()
  })
  it("refuses another name, naming the entry and the stage's group", () => {
    expect(() => checkGroups(records, 'future')).toThrow(
      /entry "a": group "reiwa" is unknown \(the stage's gated group is "future"/
    )
  })
  it('refuses any group on a stage without a gated group (no story, or story.gated: null)', () => {
    expect(() => checkGroups(records, null)).toThrow(
      /entry "a": group "reiwa" is set but the stage has no gated group/
    )
  })
  it('the real ledger passes against the real stage settings, and its groups are all the gated one', async () => {
    const { stage } = await import('@stage/stage.config')
    const all = parseLedgerRecords(readLedgerYaml(resolve(__dirname, '../..')))
    expect(() => checkGroups(all, stage.story.gated.group)).not.toThrow()
    expect(new Set(all.flatMap(r => (r.group ? [r.group] : [])))).toEqual(
      new Set([stage.story.gated.group])
    )
  })
})
