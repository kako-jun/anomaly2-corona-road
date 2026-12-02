import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { makeAnomaly } from '../test/factories'
import type { AnomalyCategory } from '../types/game'
import {
  isGameRecord,
  parseLedgerRecords,
  toLedgerEntry,
} from './anomalyLedger'
import { reportTargetsFor } from './reportTarget'
import { readLedgerYaml } from './ledgerFiles'

// #488: the glowing eyes at the left edge of CAM04 read as a creature (object), a dark corner (environment),
// a person-ish presence (person) and a surreal sight. Judged against the real ledger, not a hand-made fixture.
const records = parseLedgerRecords(readLedgerYaml(resolve(__dirname, '../..')))
const byId = (id: string) => {
  const r = records.find(x => x.id === id)
  if (!r) throw new Error(`${id} is not in the real ledger`)
  return r
}

const EYES = 'AR-04-left-edge-eyes'
const CONTROL = 'AR-04-rat-left-floor'

/** The running game anomaly of a ledger entry, as the game draws it (the entry's own category/categories). */
const runningOf = (id: string) => {
  const e = toLedgerEntry(byId(id))
  return makeAnomaly({
    id: e.id,
    cameraId: e.cameraId,
    category: e.category,
    categories: e.categories,
  })
}

describe(`${EYES} in the real ledger (#488)`, () => {
  const eyes = byId(EYES)

  it('lists Person (primary), Surreal, Object and Environment, in that order', () => {
    expect(eyes.category).toBe('Person')
    expect(eyes.categories).toEqual([
      'Person',
      'Surreal',
      'Object',
      'Environment',
    ])
  })

  it('is a produced image entry on CAM04 and not a story person', () => {
    expect(isGameRecord(eyes)).toBe(true)
    expect(eyes.cameraId).toBe(4)
    expect(eyes.storyFlag).toBeUndefined()
  })

  it('is not primarily Camera and repeats no category', () => {
    expect(eyes.categories?.[0]).not.toBe('Camera')
    expect(new Set(eyes.categories).size).toBe(eyes.categories?.length)
  })

  it.each<[AnomalyCategory, boolean]>([
    ['Object', true],
    ['Environment', true],
    ['Person', true],
    ['Surreal', true],
    ['Camera', false],
  ])('a %s report on CAM04 is judged correct = %s', (category, correct) => {
    const a = runningOf(EYES)
    const { hit, shown } = reportTargetsFor([a], 4, category)
    expect(hit).toBe(correct ? a : undefined)
    expect(shown).toBe(a)
  })

  it('is not reportable from another camera', () => {
    const a = runningOf(EYES)
    expect(reportTargetsFor([a], 5, 'Object')).toEqual({
      hit: undefined,
      shown: undefined,
    })
  })
})

describe(`${CONTROL}, a neighbour on the same camera, keeps following its own ledger value (#488)`, () => {
  const control = byId(CONTROL)
  const accepted = control.categories ?? [control.category]
  const all: AnomalyCategory[] = [
    'Object',
    'Environment',
    'Person',
    'Surreal',
    'Camera',
  ]

  it('is on the same camera as the eyes', () => {
    expect(control.cameraId).toBe(byId(EYES).cameraId)
  })

  it.each(all)(
    'a %s report is correct exactly when the ledger lists it',
    category => {
      const a = runningOf(CONTROL)
      const { hit } = reportTargetsFor([a], 4, category)
      expect(hit !== undefined).toBe(accepted.includes(category))
    }
  )
})
