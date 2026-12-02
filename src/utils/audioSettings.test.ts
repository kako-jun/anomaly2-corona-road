// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createAudioEngine, DEFAULT_VOLUME } from './audioEngine'
import {
  initGameAudio,
  isAudible,
  readAudioVolume,
  saveVolume,
} from './audioSettings'
import { makeMockContext } from './audioMock'
import { load, update } from './saveData'
import { resetProgress } from './shiftProgress'

beforeEach(() => {
  update(cur => ({ ...cur, settings: undefined }))
})

describe('audio settings', () => {
  it('default to volume 100, the loudest the game can be (#499)', () => {
    expect(readAudioVolume()).toBe(100)
    expect(DEFAULT_VOLUME).toBe(100)
  })

  it('keeps a volume the player has already saved, whatever the default is (#499)', () => {
    update(cur => ({ ...cur, settings: { volume: 70 } }))
    expect(readAudioVolume()).toBe(70)
  })

  it('are saved in settings and survive START OVER', () => {
    const engine = createAudioEngine({
      createContext: () => makeMockContext().ctx,
    })
    expect(saveVolume(35, engine)).toBe(35)
    expect(load().settings).toMatchObject({ volume: 35 })
    resetProgress()
    expect(readAudioVolume()).toBe(35)
  })

  it('volume 0 is the mute: it is saved and reaches the master gain', async () => {
    const m = makeMockContext()
    const engine = createAudioEngine({ createContext: () => m.ctx })
    await engine.unlock()
    saveVolume(0, engine)
    expect(load().settings?.volume).toBe(0)
    expect(engine.effectiveGain()).toBe(0)
    expect(
      (engine.master() as unknown as { gain: { value: number } }).gain.value
    ).toBe(0)
  })

  it('clamps an out-of-range volume before saving', () => {
    const engine = createAudioEngine({
      createContext: () => makeMockContext().ctx,
    })
    expect(saveVolume(250, engine)).toBe(100)
    expect(load().settings?.volume).toBe(100)
  })

  it('initGameAudio applies the saved volume to the engine', () => {
    update(cur => ({ ...cur, settings: { volume: 20 } }))
    const engine = createAudioEngine({
      createContext: () => makeMockContext().ctx,
    })
    const remove = initGameAudio(engine)
    expect(engine.getVolume()).toBe(20)
    remove()
  })
})

describe('isAudible (the draw leaves sound anomalies out when false, #79)', () => {
  it('is true by default, false at volume 0, true again after raising it', () => {
    expect(isAudible()).toBe(true)
    update(cur => ({ ...cur, settings: { volume: 0 } }))
    expect(isAudible()).toBe(false)
    update(cur => ({ ...cur, settings: { volume: 40 } }))
    expect(isAudible()).toBe(true)
  })
})
