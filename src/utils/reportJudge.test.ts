import { describe, expect, it } from 'vitest'
import type { Anomaly } from '../types/game'
import { AUTO_REPORT_GRACE_MS } from './cameraSwitch'
import { dropReleasedPerson, judgeReport, markReported } from './reportJudge'

const anomaly = (over: Partial<Anomaly> = {}): Anomaly => ({
  id: 'a',
  category: 'Object',
  cameraId: 1,
  ...over,
})

describe('judgeReport', () => {
  it('a running anomaly of the category on the watched camera is a hit', () => {
    const a = anomaly()
    expect(judgeReport([a], 1, 'Object', null, 0)).toEqual({
      kind: 'hit',
      anomaly: a,
    })
  })

  it('tells a wrong category from nothing there', () => {
    expect(judgeReport([anomaly()], 1, 'Person', null, 0)).toEqual({
      kind: 'false',
      reason: 'WRONG CATEGORY',
      anomalyId: 'a',
    })
    expect(judgeReport([anomaly()], 2, 'Object', null, 0)).toEqual({
      kind: 'false',
      reason: 'NO ANOMALY HERE',
      anomalyId: null,
    })
  })

  it('counts the camera a self-switch came from, only inside the grace time', () => {
    const a = anomaly({ category: 'Camera', feedGlitch: 'autoswitch' })
    const recent = { fromCameraId: 1, toCameraId: 2, at: 100 }
    expect(
      judgeReport([a], 2, 'Camera', recent, 100 + AUTO_REPORT_GRACE_MS).kind
    ).toBe('hit')
    expect(
      judgeReport([a], 2, 'Camera', recent, 101 + AUTO_REPORT_GRACE_MS).kind
    ).toBe('false')
  })

  it('ignores the category of a reported person who is still on screen', () => {
    const held = anomaly({ category: 'Person', detectedAt: 5, hold: true })
    expect(judgeReport([held], 1, 'Person', null, 0)).toEqual({
      kind: 'ignored',
    })
    expect(judgeReport([held], 1, 'Object', null, 0).kind).toBe('false')
  })
})

describe('markReported / dropReleasedPerson', () => {
  const person = anomaly({ id: 'p', storyFlag: 'guest' })
  const other = anomaly()

  it('holds a person only when this report raised its flag', () => {
    expect(markReported([person, other], 'p', 7, ['guest'])).toEqual([
      { ...person, detectedAt: 7, hold: true },
      other,
    ])
    expect(markReported([person], 'p', 7, [])).toEqual([
      { ...person, detectedAt: 7 },
    ])
  })

  it('drops the held person of the ended conversation only', () => {
    const held = { ...person, hold: true }
    expect(dropReleasedPerson([held, other], 'guest')).toEqual([other])
    expect(dropReleasedPerson([held, other], 'else')).toEqual([held, other])
    expect(dropReleasedPerson([person], 'guest')).toEqual([person])
  })
})
