import { describe, expect, it } from 'vitest'
import { MEMO_FLAG_TEXT, STAGE_ORDER } from '../data/investigationNotes'
import type { LedgerEntry } from './anomalyLedger'
import {
  markShown,
  memoIndexOf,
  memoSeed,
  pickMemos,
  queueMemos,
} from './memoSelect'
import type { MemoMeta } from './memoSelect'
import { emptySave } from './saveData'
import type { SaveData } from './saveData'

const entry = (id: string, over: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id,
  cameraId: 1,
  category: 'Object',
  anomalyType: 'add_object',
  overlay: 'stage/overlays/cam01/x.webp',
  origin: { x: 0, y: 0 },
  size: { w: 1, h: 1 },
  ...over,
})
const line = (n: string) => ({ ja: `メモ${n}`, en: `memo ${n}` })
const save = (over: Partial<SaveData> = {}): SaveData => ({
  ...emptySave(),
  ...over,
})

const index = memoIndexOf([
  entry('s1', { memoFlags: ['shutter'] }),
  entry('s2', { memoFlags: ['shutter'], memo: line('s2') }),
  entry('f1', { memoFlags: ['food'], memo: line('f1') }),
  entry('r1', { group: 'reiwa' }),
  entry('fr', { memoFlags: ['food'], group: 'reiwa' }),
  entry('m1', { memo: line('m1') }),
  entry('m2', { memo: line('m2') }),
  entry('m3', { memo: line('m3') }),
  entry('plain'),
])

describe('memoIndexOf', () => {
  it('lists only entries that carry a flag or a one-liner; `group: reiwa` also raises the reiwa memo flag', () => {
    expect([...index.keys()]).toEqual([
      's1',
      's2',
      'f1',
      'r1',
      'fr',
      'm1',
      'm2',
      'm3',
    ])
    expect(index.get('r1')?.flags).toEqual(['reiwa'])
    expect(index.get('fr')?.flags).toEqual(['food', 'reiwa'])
    expect(index.get('plain')).toBeUndefined()
  })
  it('carries the scribble of a one-liner (the ledger memo_image), and only with a one-liner', () => {
    const i = memoIndexOf([
      entry('p', { memo: line('p'), memoImage: 'p.webp' }),
      entry('q', { memo: line('q') }),
      entry('r', { memoFlags: ['food'], memoImage: 'r.webp' }),
    ])
    expect(i.get('p')?.image).toBe('p.webp')
    expect(i.get('q')).not.toHaveProperty('image')
    expect(i.get('r')).not.toHaveProperty('image')
  })
  it('does not list reiwa twice when it is marked both ways', () => {
    const i = memoIndexOf([
      entry('x', { memoFlags: ['reiwa'], group: 'reiwa' }),
    ])
    expect(i.get('x')?.flags).toEqual(['reiwa'])
  })
})

describe('queueMemos', () => {
  const m = (id: string): MemoMeta | undefined => index.get(id)
  it('queues flags in the order they were raised and a one-liner id once', () => {
    let s = save()
    s = queueMemos(s, 'f1', m('f1'))
    s = queueMemos(s, 's2', m('s2'))
    s = queueMemos(s, 'f1', m('f1'))
    expect(s.pendingMemoFlags).toEqual(['food', 'shutter'])
    expect(s.pendingMemos).toEqual(['f1', 's2'])
  })
  it('a flag-only anomaly queues no one-liner; an unknown anomaly changes nothing', () => {
    const s = queueMemos(save(), 's1', m('s1'))
    expect(s.pendingMemoFlags).toEqual(['shutter'])
    expect(s.pendingMemos).toEqual([])
    const same = save()
    expect(queueMemos(same, 'plain', undefined)).toBe(same)
  })
  it('never queues what was shown before', () => {
    const s = queueMemos(
      save({ shownMemoFlags: ['shutter'], shownMemos: ['s2'] }),
      's2',
      m('s2')
    )
    expect(s.pendingMemoFlags).toEqual([])
    expect(s.pendingMemos).toEqual([])
  })
})

describe('pickMemos', () => {
  it('shows nothing on a night that raised nothing', () => {
    expect(pickMemos(save(), 'child', index)).toEqual({})
  })
  it('shows one hypothesis (the oldest waiting) and one one-liner at once, never two of a kind', () => {
    const s = save({
      pendingMemoFlags: ['food', 'shutter'],
      pendingMemos: ['m1', 'm2'],
    })
    const pick = pickMemos(s, 'child', index)
    expect(pick.memoFlag).toBe('food')
    expect(['m1', 'm2']).toContain(pick.memo)
  })
  it('keeps a flag waiting until the stage its wording is known from, and moves to the next one meanwhile', () => {
    const s = save({ pendingMemoFlags: ['shutter', 'food', 'reiwa'] })
    // shutter and reiwa are known only from the child; food from the first elder.
    expect(pickMemos(s, 'none', index).memoFlag).toBeUndefined()
    expect(pickMemos(s, 'elder1', index).memoFlag).toBe('food')
    expect(pickMemos(s, 'child', index).memoFlag).toBe('shutter')
  })
  it('every flag becomes pickable at the stage of its text, and not a stage earlier', () => {
    for (const [flag, text] of Object.entries(MEMO_FLAG_TEXT)) {
      const at = STAGE_ORDER.indexOf(text.knownFrom)
      STAGE_ORDER.forEach((stage, i) => {
        const got = pickMemos(save({ pendingMemoFlags: [flag] }), stage, index)
        expect(got.memoFlag === flag, `${flag} at ${stage}`).toBe(i >= at)
      })
    }
  })
  it('fails closed: a stage that is not in STAGE_ORDER reaches nothing, and a knownFrom that is not listed is never reached', () => {
    const s = save({ pendingMemoFlags: ['food'], pendingMemos: ['m1'] })
    expect(pickMemos(s, 'nonexistent', index)).toEqual({})
    const known = MEMO_FLAG_TEXT.food.knownFrom
    try {
      MEMO_FLAG_TEXT.food.knownFrom = 'typo'
      expect(pickMemos(s, 'child', index).memoFlag).toBeUndefined()
    } finally {
      MEMO_FLAG_TEXT.food.knownFrom = known
    }
  })
  it('skips a flag the build does not know and an anomaly no longer in the ledger', () => {
    const s = save({
      pendingMemoFlags: ['gone', 'food'],
      pendingMemos: ['removed', 'plain', 'm1'],
    })
    expect(pickMemos(s, 'child', index)).toEqual({
      memoFlag: 'food',
      memo: 'm1',
    })
  })
  it('picks the same one-liner for the same save, every time', () => {
    const s = save({
      loops: 4,
      foundTotal: 11,
      foundIds: ['m1', 'm2', 'm3'],
      pendingMemos: ['m1', 'm2', 'm3'],
    })
    const first = pickMemos(s, 'elder1', index).memo
    for (let i = 0; i < 20; i++)
      expect(pickMemos({ ...s }, 'elder1', index).memo).toBe(first)
    expect(memoSeed(s)).toBe(memoSeed({ ...s }))
  })
  it('spreads over the waiting one-liners as the save changes (random, not always the first)', () => {
    const seen = new Set<string>()
    for (let loops = 0; loops < 60; loops++) {
      const s = save({ loops, pendingMemos: ['m1', 'm2', 'm3'] })
      const p = pickMemos(s, 'elder1', index).memo
      if (p) seen.add(p)
    }
    expect(seen).toEqual(new Set(['m1', 'm2', 'm3']))
  })
})

describe('markShown', () => {
  it('moves the picked ones from waiting to shown and leaves the rest waiting', () => {
    const s = save({
      pendingMemoFlags: ['food', 'shutter'],
      pendingMemos: ['m1', 'm2'],
    })
    const next = markShown(s, { memoFlag: 'food', memo: 'm2' })
    expect(next.pendingMemoFlags).toEqual(['shutter'])
    expect(next.shownMemoFlags).toEqual(['food'])
    expect(next.pendingMemos).toEqual(['m1'])
    expect(next.shownMemos).toEqual(['m2'])
  })
  it('changes nothing when nothing was picked', () => {
    const s = save({ pendingMemoFlags: ['food'] })
    expect(markShown(s, {})).toEqual(s)
  })
})

describe('pickMemos prefers a one-liner with a scribble (#484)', () => {
  const sk = (id: string) =>
    entry(id, { memo: line(id), memoImage: `${id}.webp` })
  const plain = (id: string) => entry(id, { memo: line(id) })
  const idx = memoIndexOf([
    sk('k1'),
    sk('k2'),
    sk('k3'),
    plain('p1'),
    plain('p2'),
    plain('p3'),
    plain('p4'),
    entry('flagOnly', { memoFlags: ['food'] }),
  ])
  const sketched = new Set(['k1', 'k2', 'k3'])

  it('picks only from the ones with a scribble when plain ones wait too, whatever the save', () => {
    for (let loops = 0; loops < 50; loops++) {
      const s = save({
        loops,
        foundTotal: loops * 3,
        pendingMemos: ['p1', 'k1', 'p2', 'k3', 'p3', 'p4'],
      })
      expect(['k1', 'k3'], `loops ${loops}`).toContain(
        pickMemos(s, 'elder1', idx).memo
      )
    }
  })
  it('picks among the ones with a scribble when several wait, the same every time for the same save', () => {
    const seen = new Set<string>()
    for (let loops = 0; loops < 60; loops++) {
      const s = save({
        loops,
        pendingMemos: ['p1', 'k1', 'p2', 'k2', 'k3', 'p3'],
      })
      const pick = pickMemos(s, 'elder1', idx).memo as string
      expect(sketched.has(pick), `loops ${loops}`).toBe(true)
      expect(pickMemos({ ...s }, 'elder1', idx).memo).toBe(pick)
      seen.add(pick)
    }
    expect(seen).toEqual(sketched)
  })
  it('with only scribbled ones waiting, picks from all of them as before', () => {
    const seen = new Set<string>()
    for (let loops = 0; loops < 60; loops++) {
      const s = save({ loops, pendingMemos: ['k1', 'k2', 'k3'] })
      const pick = pickMemos(s, 'elder1', idx).memo as string
      expect(sketched.has(pick)).toBe(true)
      seen.add(pick)
    }
    expect(seen).toEqual(sketched)
  })
  it('with only plain ones waiting, the pick is the one the code gave before #484 (values measured on the pre-#484 pickMemos)', () => {
    // Same save fields and ledger as measured on origin/main before #484: loops 0..7, foundTotal loops*3,
    // foundIds p1/p2, waiting p1..p4, no scribbles anywhere.
    const expected = ['p1', 'p1', 'p4', 'p4', 'p4', 'p1', 'p4', 'p1']
    const got = expected.map(
      (_, loops) =>
        pickMemos(
          save({
            loops,
            foundTotal: loops * 3,
            foundIds: ['p1', 'p2'],
            pendingMemos: ['p1', 'p2', 'p3', 'p4'],
          }),
          'elder1',
          idx
        ).memo
    )
    expect(got).toEqual(expected)
  })
  it('sets no memo when nothing waits, or only flag-only anomalies wait', () => {
    expect(pickMemos(save(), 'elder1', idx).memo).toBeUndefined()
    const s = save({ pendingMemos: ['flagOnly'] })
    expect(pickMemos(s, 'elder1', idx)).not.toHaveProperty('memo')
  })
  it('shows no memo before the stage the one-liners are known from, scribble or not', () => {
    const s = save({ pendingMemos: ['k1', 'p1'] })
    expect(pickMemos(s, 'start', idx)).not.toHaveProperty('memo')
    expect(pickMemos(s, 'none', idx).memo).toBe('k1')
  })
  it('ignores an id missing from the ledger: it is neither a candidate nor a scribble', () => {
    const s = save({ pendingMemos: ['ghost', 'p1', 'p2'] })
    const pick = pickMemos(s, 'elder1', idx).memo
    expect(['p1', 'p2']).toContain(pick)
    const only = save({ pendingMemos: ['ghost'] })
    expect(pickMemos(only, 'elder1', idx)).not.toHaveProperty('memo')
    // a ghost does not stop a real scribble from being chosen
    const mixed = save({ pendingMemos: ['ghost', 'p1', 'k3'] })
    expect(pickMemos(mixed, 'elder1', idx).memo).toBe('k3')
  })
  it('draining: scribbled ones come first while any wait, then the plain ones; every one-liner appears exactly once', () => {
    const all = ['p1', 'k1', 'p2', 'k2', 'p3', 'k3', 'p4']
    let s = save({ pendingMemos: all })
    const order: string[] = []
    for (let i = 0; i < all.length + 3; i++) {
      s = { ...s, loops: s.loops + 1 }
      const pick = pickMemos(s, 'elder1', idx)
      if (!pick.memo) break
      order.push(pick.memo)
      s = markShown(s, pick)
    }
    expect(order).toHaveLength(all.length)
    expect([...order].sort()).toEqual([...all].sort())
    expect(order.slice(0, 3).every(id => sketched.has(id))).toBe(true)
    expect(order.slice(3).every(id => !sketched.has(id))).toBe(true)
    expect(s.pendingMemos).toEqual([])
    expect(s.shownMemos).toHaveLength(all.length)
  })
  it('does not change which hypothesis flag is chosen, whatever one-liners wait', () => {
    const flags = ['shutter', 'food']
    const variants = [[], ['p1', 'p2'], ['k1'], ['p1', 'k1', 'k2'], ['ghost']]
    for (const pendingMemos of variants)
      expect(
        pickMemos(save({ pendingMemoFlags: flags, pendingMemos }), 'child', idx)
          .memoFlag
      ).toBe('shutter')
  })
})
