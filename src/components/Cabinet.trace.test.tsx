// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createTrace, hashOf } from '../test/trace'
import { makeCameras, makeStats } from '../test/factories'
import { FX } from '../engine/effects'
import { gameAudio } from '../utils/audioEngine'
import { makeMockContext } from '../utils/audioMock'
import { HUM_MODES, SOUND_EFFECTS } from '../utils/nonImageEffects'
import { VOICE_IDS } from '../utils/voiceSounds'
import { ENDING_FADE } from '../utils/story'
import type { Anomaly } from '../types/game'
import { Cabinet } from './Cabinet'

/**
 * Characterization test (#501 P7): one scripted run through everything the cabinet does by itself (sounds, voices, the
 * volume save, the monitor effects, the report key, the slow change into the ending, the subtitles), with a seeded
 * `Math.random` and fake timers. The ordered list of random draws, timers, sound calls, save accesses and what is on
 * screen must stay the same (the snapshot was made by the code before it was split). See `src/test/trace.ts`.
 */

const sounds = vi.hoisted(() => ({
  log: (line: string) => void line,
  // what the next voice loads answer, in order (default: loaded)
  loads: [] as boolean[],
}))
vi.mock('./NoiseCanvas', () => ({ NoiseCanvas: () => null }))
vi.mock('../utils/synthSounds', async importOriginal => ({
  ...(await importOriginal<typeof import('../utils/synthSounds')>()),
  playSynth: (_engine: unknown, name: string) => {
    sounds.log(`synth play ${name}`)
    return { stop: () => sounds.log(`synth stop ${name}`) }
  },
}))
vi.mock('../utils/voiceSounds', async importOriginal => ({
  ...(await importOriginal<typeof import('../utils/voiceSounds')>()),
  probeVoices: () => {
    sounds.log('voice probe')
    return Promise.resolve()
  },
  holdVoice: (_engine: unknown, id: string) => {
    const ok = sounds.loads.shift() ?? true
    sounds.log(`voice hold ${id} ${ok}`)
    return Promise.resolve(ok)
  },
  releaseVoice: (id: string) => sounds.log(`voice release ${id}`),
  voiceWasLoaded: (id: string) => {
    sounds.log(`voice wasLoaded ${id}`)
    return false
  },
  playVoice: (_engine: unknown, id: string) => {
    sounds.log(`voice play ${id}`)
    return { stop: () => sounds.log(`voice stop ${id}`) }
  },
}))
// <mocks>
vi.mock('virtual:dialogue', () => {
  const entry = (
    kind: string,
    id: string,
    when: Record<string, string> = {}
  ) => ({
    kind,
    id,
    when,
    tone: 'light',
    lines: [
      { who: 'A', text: `${id} first` },
      { who: 'M', text: `${id} second` },
    ],
  })
  return {
    default: {
      flags: [{ name: 'f1', when: {} }],
      entries: [
        entry('opening', 'opening-1'),
        entry('opening', 'opening-2'),
        entry('chatter', 'chatter-1'),
        entry('chatter', 'chatter-2'),
        entry('chatter', 'chatter-3'),
        entry('false-report', 'false-report-1'),
        entry('false-report', 'false-report-2'),
        entry('story', 'story-f1', { flag: 'f1' }),
        entry('spawn-hint', 'spawn-hint-y-1', { anomaly: 'y' }),
        entry('spawn-hint', 'spawn-hint-y-2', { anomaly: 'y' }),
        entry('spawn-hint', 'spawn-hint-z-1', { anomaly: 'z' }),
        {
          ...entry('spawn-hint', 'spawn-hint-w-1', { anomaly: 'w' }),
          unlock: 'f1',
        },
        entry('closing', 'closing-dawn-1', {
          result: 'dawn',
          quota: 'unmet',
        }),
        entry('closing', 'closing-ending-1', { result: 'ending' }),
        entry('closing', 'closing-ending-2', { result: 'ending' }),
      ],
    },
  }
})
// </mocks>

type Props = ComponentProps<typeof Cabinet>

const trace = createTrace()
let uninstall = () => {}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
  localStorage.clear()
  // jsdom has no pointer capture
  HTMLElement.prototype.setPointerCapture = () => {}
  window.history.replaceState(null, '', '/')
})
afterEach(() => {
  uninstall()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('does everything in the same order as before', async () => {
  const { ctx } = makeMockContext('running')
  vi.spyOn(gameAudio, 'ctx').mockReturnValue(ctx)
  vi.spyOn(gameAudio, 'unlock').mockImplementation(() => {
    sounds.log('audio unlock')
    return Promise.resolve()
  })
  const setVolume = gameAudio.setVolume
  vi.spyOn(gameAudio, 'setVolume').mockImplementation(v => {
    sounds.log(`audio volume ${v}`)
    setVolume(v)
  })
  sounds.log = trace.log
  uninstall = trace.install(5012)

  const cameras = makeCameras(8)
  let props: Props = {
    stats: makeStats(),
    cameras,
    currentCameraIndex: 0,
    currentCamera: cameras[0],
    unreportedCount: 0,
    feedback: null,
    gameTime: '22:00',
    flagEvent: null,
    ending: null,
    onEndingDone: () => trace.log('call onEndingDone'),
    onStoryDone: flag => trace.log(`call onStoryDone ${flag}`),
    onSwitch: (to, source) => trace.log(`call onSwitch ${to} ${source}`),
    onReport: category => trace.log(`call onReport ${category}`),
    onVoiceUnavailable: id => trace.log(`call onVoiceUnavailable ${id}`),
  }
  let view = render(<Cabinet {...props} />)

  // The whole DOM of every step, for a before / after comparison on one machine (not part of the snapshot).
  const domFile = process.env.TRACE_OUT
    ? join(process.env.TRACE_OUT, 'cabinet.dom')
    : null

  let shown = ''
  const look = () => {
    const q = (s: string) => view.container.querySelector(s)
    const all = (s: string) => [...view.container.querySelectorAll(s)]
    const state = JSON.stringify({
      fx: q('.retro')?.getAttribute('data-fx') ?? null,
      inert: (q('.cabinet') as HTMLElement & { inert?: boolean })?.inert,
      status: q('.status')?.textContent,
      colon: q('.clock-colon')?.className,
      knobs: all('.knob').map(k => k.getAttribute('aria-valuenow')),
      keys: all('.cam-grid button').map(k => k.className),
      lamp: q('.lamp-big')?.className,
      report: q('.key-report')?.textContent,
      plate: q('.model-plate')?.getAttribute('alt'),
      plateNum: q('.plate-num')?.textContent ?? null,
      veil: `${q('.ending-veil')?.getAttribute('data-dark')} ${q('.ending-veil')?.getAttribute('style')}`,
      dialog: q('[role="dialog"]') !== null,
      pictures: all('.cabinet img').map(i => i.getAttribute('src')),
      monitor: q('.cabinet')?.firstElementChild?.textContent,
      focus: document.activeElement?.getAttribute('aria-label'),
    })
    if (state !== shown) {
      shown = state
      trace.log(`screen ${state}`)
    }
    if (domFile)
      appendFileSync(
        domFile,
        `${trace.lines.length} ${hashOf(document.body.innerHTML)}\n`
      )
  }
  if (domFile) {
    mkdirSync(process.env.TRACE_OUT!, { recursive: true })
    writeFileSync(domFile, '')
  }

  const settle = async () => {
    await act(async () => {
      for (let i = 0; i < 8; i += 1) await Promise.resolve()
    })
    look()
  }
  const wait = async (ms: number, slice = 500) => {
    for (let left = ms; left > 0; left -= slice) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(Math.min(slice, left))
      })
      look()
    }
  }
  let playMs = 0
  const set = async (what: string, next: Partial<Props>) => {
    trace.log(`do ${what}`)
    playMs += 1000
    props = { ...props, stats: makeStats({ currentTime: playMs }), ...next }
    view.rerender(<Cabinet {...props} />)
    await settle()
  }
  const run = async (what: string, fn: () => void) => {
    trace.log(`do ${what}`)
    act(fn)
    await settle()
  }
  const camera = (i: number) => ({
    currentCameraIndex: i,
    currentCamera: cameras[i],
  })
  const fx = (...ids: string[]) => ({ monitorEffects: new Set(ids) })
  const sound = (id: string): Anomaly => ({
    id,
    category: 'Surreal',
    cameraId: 1,
  })
  const slider = (name: string) => screen.getByRole('slider', { name })
  const press = (name: string) =>
    run(`press ${name}`, () =>
      fireEvent.click(screen.getByRole('button', { name }))
    )

  await settle()
  await wait(12_000)

  // reports: a correct one, a false one, the picker
  await set('correct', {
    feedback: { id: 1, kind: 'correct', message: 'CONFIRMED' },
  })
  await set('clear feedback', { feedback: null })
  await set('false report', {
    feedback: { id: 2, kind: 'wrong', message: 'FALSE', anomalyId: null },
    openAnomalyIds: ['y'],
  })
  await wait(10_000)
  await press('REPORT')
  await press('OBJECT')
  await press('REPORT')
  await press('CANCEL')
  await set('flag', { flagEvent: { seq: 1, flags: ['f1'] } })
  await wait(30_000)
  // an anomaly left open: the spawn hint
  for (let i = 0; i < 12; i += 1) {
    await set('time passes', i === 3 ? { openAnomalyIds: ['y', 'w', 'z'] } : {})
    playMs += 9000
    await wait(8000, 2000)
  }

  // sounds
  for (const id of Object.keys(SOUND_EFFECTS)) {
    await set(`sound ${id}`, { soundAnomalyHere: sound(id) })
    await wait(30_000, 5000)
  }
  await set('sound switch camera', camera(2))
  for (const id of Object.keys(HUM_MODES)) {
    await set(`hum ${id}`, { soundAnomalyHere: sound(id) })
    await wait(1000)
  }
  await set('no sound', { soundAnomalyHere: undefined, ...camera(0) })

  // voices: two failed loads then success; one that never loads
  const [voiceA, voiceB] = [...VOICE_IDS]
  sounds.loads = [false, false, true]
  await set('voice held', { heldVoiceId: voiceA })
  await set('voice heard', { soundAnomalyHere: sound(voiceA) })
  await wait(20_000, 1000)
  await set('voice camera', camera(1))
  sounds.loads = [false, false, false, false, false]
  await set('voice never', {
    heldVoiceId: voiceB,
    soundAnomalyHere: undefined,
  })
  await wait(90_000, 1000)
  await set('voice kept', {
    heldVoiceId: voiceA,
    soundAnomalyHere: sound(voiceA),
  })

  // the knobs and the volume save; volume 0 frees the voice
  for (const key of ['ArrowLeft', 'ArrowLeft', 'Home']) {
    await run(`volume ${key}`, () =>
      fireEvent.keyDown(slider('Volume'), { key })
    )
    await wait(100)
  }
  await wait(1000)
  await run('volume End', () =>
    fireEvent.keyDown(slider('Volume'), { key: 'End' })
  )
  await wait(1000)
  await set('voice off', {
    heldVoiceId: undefined,
    soundAnomalyHere: undefined,
  })
  await run('brightness', () =>
    fireEvent.keyDown(slider('Brightness'), { key: 'ArrowRight' })
  )

  // monitor effects drawn with a random choice, together and one by one
  await set(
    'effects together',
    fx(
      FX.clockFault,
      FX.colonFault,
      FX.reportMisspelled,
      FX.keyGone,
      FX.loupeBroken,
      FX.noiseInverted
    )
  )
  for (const gameTime of ['22:10', '22:17', '22:25']) {
    await set(`time ${gameTime}`, { gameTime })
  }
  await set('effects off', fx())
  for (let i = 0; i < 4; i += 1) {
    await set(
      'colon and clock',
      fx(FX.colonFault, FX.clockFault, FX.reportMisspelled, FX.keyGone)
    )
    await set('effects off', fx())
  }
  for (const feedGlitchHere of ['timestop', 'timefast', undefined] as const) {
    await set(`glitch ${feedGlitchHere}`, { feedGlitchHere })
    await set('time 22:40', { gameTime: '22:40' })
    await set('time 22:52', { gameTime: '22:52' })
  }
  await set('dup feed', { dupFeedFrom: cameras[5] })
  await set('dup feed off', { dupFeedFrom: undefined })
  await set('plate swapped', fx(FX.plateSwapped, FX.speakerChecker))
  await set('plate and hud', fx(FX.hudSwapped, FX.digitDrop, FX.extraStrike))

  // knob drift and reversed knobs, ended in both orders
  for (const order of [0, 1]) {
    await set('drift', fx(FX.knobDrift))
    await wait(2000, 100)
    await run('hold knob', () => fireEvent.pointerDown(slider('Contrast')))
    await wait(1000, 100)
    await run('release knob', () => fireEvent.pointerUp(slider('Contrast')))
    await wait(2500, 100)
    await set('drift and reversed', fx(FX.knobDrift, FX.knobReversed))
    await wait(1000, 100)
    await run('turn while reversed', () =>
      fireEvent.keyDown(slider('Brightness'), { key: 'ArrowLeft' })
    )
    await wait(2000, 100)
    await set('one ends', fx(order === 0 ? FX.knobDrift : FX.knobReversed))
    await wait(1000, 100)
    await set('both end', fx())
  }

  // RT-RULE-02: the report key needs two presses
  await set('double', fx(FX.reportDouble))
  await press('REPORT')
  await wait(500, 100)
  await press('REPORT')
  await press('CANCEL')
  await press('REPORT')
  await set('double off', fx())
  await press('REPORT')
  await press('CANCEL')

  // the slow change into the ending, with the picker closed and effects running
  await set('before ending', {
    ...fx(FX.keyGone, FX.plateSwapped, FX.speakerChecker),
    soundAnomalyHere: sound(Object.keys(SOUND_EFFECTS)[0]),
    heldVoiceId: voiceA,
  })
  await set('ending', { ending: 'ending' })
  await wait(ENDING_FADE.outMs + ENDING_FADE.holdMs + ENDING_FADE.inMs, 600)
  await run('keys in the ending', () =>
    fireEvent.keyDown(window, { key: 'ArrowRight' })
  )
  await wait(60_000, 1000)
  await run('volume dirty', () =>
    fireEvent.keyDown(slider('Volume'), { key: 'ArrowLeft' })
  )
  trace.log('do unmount')
  view.unmount()
  await settle()

  // another shift that ends at dawn; an ending left half way
  view = render(<Cabinet {...props} {...fx()} ending={null} />)
  props = { ...props, ...fx(), ending: null }
  await settle()
  await wait(6000)
  await set('dawn', { ending: 'dawn' })
  await wait(30_000, 1000)
  await set('back', { ending: null })
  await set('ending half', { ending: 'ending' })
  await wait(ENDING_FADE.outMs + 100)
  trace.log('do unmount')
  view.unmount()
  await settle()
  await wait(5000)

  uninstall()
  uninstall = () => {}
  expect(trace.summary('cabinet')).toMatchSnapshot()
}, 120_000)
