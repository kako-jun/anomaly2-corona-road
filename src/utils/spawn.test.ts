// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Anomaly } from '../types/game'
import { CAMERAS } from './gameConfig'
import { drawAnomaly, placeStoryPerson } from './spawn'

const entries = vi.hoisted(() => {
  const image = (id: string, cameraId: number, storyFlag?: string) => ({
    id,
    cameraId,
    category: 'Object' as const,
    anomalyType: 'move' as const,
    overlay: `assets/${id}.webp`,
    origin: { x: 1, y: 2 },
    size: { w: 3, h: 4 },
    ...(storyFlag ? { storyFlag } : {}),
  })
  return [image('one', 1), image('guest', 2, 'guest')]
})
vi.mock('virtual:non-image-anomalies', () => ({ default: [] }))
vi.mock('virtual:anomalies', () => ({ default: entries }))
vi.mock('../data/anomalyLedger', () => ({
  ANOMALY_LEDGER: entries,
  overlayUrlFor: (e: { id: string }) => `/overlay/${e.id}.webp`,
}))

const draw = (
  watchedId: number,
  used = new Set<string>(),
  overlay?: Parameters<typeof drawAnomaly>[0]['overlay']
) =>
  drawAnomaly({
    overlay,
    running: [],
    watchedId,
    used,
    avoidNext: new Map(),
    forced: null,
  })

beforeEach(() => localStorage.clear())

describe('drawAnomaly', () => {
  it('draws on a camera out of sight and marks the id used', () => {
    const used = new Set<string>()
    const drawn = draw(CAMERAS[1].id, used)
    expect(typeof drawn).not.toBe('string')
    if (typeof drawn === 'string') return
    expect(drawn.anomaly.id).toBe('one')
    expect([...used]).toEqual(['one'])
  })

  it('waits for the overlay picture (#1): asks for it once, keeps the entry unused, draws it once ready', () => {
    const ready = new Set<string>()
    const request = vi.fn()
    const overlay = { ready: (u: string) => ready.has(u), request }
    const used = new Set<string>()
    expect(draw(CAMERAS[1].id, used, overlay)).toBe('no-free-camera')
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('/overlay/one.webp')
    expect(used.size).toBe(0)
    ready.add('/overlay/one.webp')
    const drawn = draw(CAMERAS[1].id, used, overlay)
    expect(typeof drawn).not.toBe('string')
    expect(request).toHaveBeenCalledTimes(1)
    expect([...used]).toEqual(['one'])
  })

  it('when no picture is ready (all failed) the draw is no-free-camera, and the entry is drawn again once they are back', () => {
    const ready = new Set<string>()
    const request = vi.fn()
    const overlay = { ready: (u: string) => ready.has(u), request }
    const used = new Set<string>()
    for (let i = 0; i < 3; i++)
      expect(draw(CAMERAS[1].id, used, overlay)).toBe('no-free-camera')
    expect(request).toHaveBeenCalledTimes(3) // one per draw, never more
    expect(used.size).toBe(0)
    ready.add('/overlay/one.webp')
    expect(typeof draw(CAMERAS[1].id, used, overlay)).not.toBe('string')
  })

  it('leaves the avoided id of a group alone while its pick waits for a picture', () => {
    const avoidNext = new Map([['g', 'x']])
    const r = drawAnomaly({
      running: [],
      watchedId: CAMERAS[1].id,
      used: new Set(),
      avoidNext,
      forced: null,
      overlay: { ready: () => false, request: () => {} },
    })
    expect(r).toBe('no-free-camera')
    expect([...avoidNext]).toEqual([['g', 'x']])
  })

  it('tells a busy camera from a used-up ledger', () => {
    expect(draw(1)).toBe('no-free-camera')
    expect(draw(2, new Set(['one']))).toBe('exhausted')
  })
})

describe('placeStoryPerson', () => {
  it('places the person only on a free camera that is not watched', () => {
    expect(placeStoryPerson([], 'guest', 1)?.id).toBe('guest')
    expect(placeStoryPerson([], 'guest', 2)).toBeNull()
    const busy: Anomaly = { id: 'x', category: 'Object', cameraId: 2 }
    expect(placeStoryPerson([busy], 'guest', 1)).toBeNull()
  })
})
