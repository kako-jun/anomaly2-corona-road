// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createTrace, hashOf, seeded } from '../test/trace'
import { CAMERAS } from '../utils/gameConfig'
import { useGameState } from './useGameState'

/**
 * Characterization test (#501 P7): whole shifts played by a scripted player with a seeded `Math.random` and fake
 * timers. The list of random draws, timers, save reads / writes and every distinct state the hook returned must stay
 * the same (the snapshot was made by the hook before it was split). See `src/test/trace.ts`.
 */

// <mocks>
const H = vi.hoisted(() => {
  const image = (
    id: string,
    cameraId: number,
    category: string,
    anomalyType: string,
    extra: Record<string, unknown> = {}
  ) => ({
    id,
    cameraId,
    category,
    anomalyType,
    overlay: `assets/${id}.webp`,
    origin: { x: 1, y: 2 },
    size: { w: 3, h: 4 },
    ...extra,
  })
  const ledger = [
    ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap(c => [
      image(`obj-${c}`, c, 'Object', 'move'),
      image(`env-${c}`, c, 'Environment', 'light'),
      ...(c % 2 === 0 ? [image(`sur-${c}`, c, 'Surreal', 'surreal')] : []),
    ]),
    image('broken-1', 3, 'Object', 'move'),
    image('gated-1', 2, 'Object', 'move', { group: 'reiwa' }),
    image('gated-2', 5, 'Object', 'move', { group: 'reiwa' }),
    ...['elder1', 'elder2', 'elder3', 'child'].map((flag, i) =>
      image(`person-${flag}`, [6, 7, 8, 4][i], 'Person', 'add_person', {
        storyFlag: flag,
      })
    ),
  ]
  const flags = [
    { name: 'elder1', when: { foundUnique: 3 } },
    { name: 'elder2', when: { foundUnique: 6, requires: ['elder1'] } },
    { name: 'elder3', when: { foundUnique: 9, requires: ['elder2'] } },
    { name: 'child', when: { foundTotal: 60, requires: ['elder3'] } },
    { name: 'second', when: { loops: 1 } },
    { name: 'gatedSeen', when: { trigger: 'gatedAppeared' } },
    { name: 'prelude', when: { trigger: 'finalDue' } },
  ]
  // real non-image entries: a doubled feed, a feed on several cameras, the self-switch, a sound, monitor effects
  const nonImageIds = [
    'RT-FEED-08',
    'RT-FEED-15',
    'RT-FEED-28',
    'RT-SND-01',
    'RT-UI-05',
    'RT-UI-13',
    'RT-RULE-02',
  ]
  return { ledger, flags, nonImageIds }
})
// Overlay pictures count as already downloaded and decoded, so a spawn is not held back (#1; held back in spawn.test.ts).
vi.mock('../utils/preload', async importOriginal => ({
  ...(await importOriginal<typeof import('../utils/preload')>()),
  isOverlayReady: () => true,
}))

vi.mock('virtual:non-image-anomalies', async importOriginal => {
  const actual = await importOriginal<{ default: { id: string }[] }>()
  return {
    default: actual.default.filter(e => H.nonImageIds.includes(e.id)),
  }
})
vi.mock('virtual:anomalies', () => ({ default: H.ledger }))
vi.mock('../data/anomalyLedger', () => ({
  ANOMALY_LEDGER: H.ledger,
  overlayUrlFor: (e: { id: string }) => {
    if (e.id.startsWith('broken')) throw new Error('Overlay image not bundled')
    return `/overlay/${e.id}.webp`
  },
  preloadOverlays: () => {},
}))
vi.mock('virtual:dialogue', () => ({
  default: {
    flags: H.flags,
    entries: H.flags.map(f => ({
      kind: 'story',
      id: `story-${f.name}`,
      tone: 'serious',
      when: { flag: f.name },
      lines: [{ who: 'A', text: f.name }],
    })),
  },
}))
// </mocks>

const STEP_MS = 500

let frame: FrameRequestCallback | null = null
let uninstall = () => {}
const trace = createTrace()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
  localStorage.clear()
  frame = null
  // One game-loop frame per step of the script (a whole shift at 60 fps would be tens of thousands of renders).
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    frame = fn
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    frame = null
    trace.log('cancel frame')
  })
})
afterEach(() => {
  uninstall()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('plays whole shifts exactly as before', () => {
  uninstall = trace.install(20261202)
  // The broken overlay is skipped with a warning (expected here; the setup fails a test on any other console output).
  const warn = vi.mocked(console.warn)
  warn.mockImplementation(message => trace.log(`warn ${String(message)}`))
  // The player's own dice: not part of the game's random sequence.
  const player = seeded(7)
  let renders = 0
  let last = ''
  const hook = renderHook(() => {
    const game = useGameState()
    renders += 1
    const state = JSON.stringify({
      state: game.gameState,
      camera: game.currentCameraIndex,
      stats: { ...game.stats, currentTime: undefined },
      anomalies: game.activeAnomalies.map(a => ({
        ...a,
        overlay: a.overlay?.url,
      })),
      here: game.activeAnomalyHere?.id,
      glitch: game.feedGlitchHere,
      dup: game.dupFeedFrom?.id,
      unreported: game.unreportedCount,
      feedback: game.feedback,
      ending: game.ending,
      flagEvent: game.flagEvent,
    })
    if (state !== last) {
      last = state
      trace.log(`state @${game.stats.currentTime} ${state}`)
    }
    return game
  })
  const game = () => hook.result.current
  const run = (what: string, fn: () => void) => {
    trace.log(`do ${what}`)
    act(fn)
  }
  const step = () =>
    act(() => {
      vi.advanceTimersByTime(STEP_MS)
      const fn = frame
      frame = null
      fn?.(0)
    })

  const endings: string[] = []
  const reached = new Set<string>()
  for (let shift = 0; shift < 20; shift += 1) {
    run(`start ${shift}`, () => game().startGame())
    if (game().gameState !== 'playing') break
    // flags waiting for their conversation to end, and the step at which it does
    const talks: { flag: string; at: number }[] = []
    for (const flag of game().flagEvent?.flags ?? []) reached.add(flag)
    let seenSeq = game().flagEvent?.seq
    for (let n = 0; n < 1200 && game().gameState === 'playing'; n += 1) {
      step()
      const event = game().flagEvent
      if (event && event.seq !== seenSeq) {
        seenSeq = event.seq
        for (const flag of event.flags) {
          talks.push({ flag, at: n + 4 + Math.floor(player() * 10) })
          reached.add(flag)
        }
      }
      for (const talk of talks.filter(t => t.at === n))
        run(`talk done ${talk.flag}`, () => game().releasePerson(talk.flag))
      // Once the final person is found, nothing more is reported (the way to the ending).
      const quiet = reached.has('child')
      if (n % 6 !== 5) continue
      const open = game().activeAnomalies.filter(a => !a.detectedAt)
      const dice = player()
      // shift 1 is withdrawn by false reports; shift 2 is left alone (a lost dawn)
      if (shift === 1) {
        if (dice < 0.2)
          run('false report', () => game().reportAnomaly('Surreal'))
        continue
      }
      if (shift === 2) continue
      const target = open.find(a => a.storyFlag) ?? open[0]
      if (dice < 0.5 && target && !quiet) {
        const index = CAMERAS.findIndex(c => c.id === target.cameraId)
        run(`look ${index}`, () => game().switchCamera(index))
        run(`report ${target.id}`, () => game().reportAnomaly(target.category))
        if (target.storyFlag)
          run('report again', () => game().reportAnomaly(target.category))
      } else if (
        dice < 0.6 &&
        target &&
        !quiet &&
        (game().stats.misreports < 2 || shift === 3)
      ) {
        // switched away by the game right before the report (RT-FEED-15), sometimes too late for it
        const index = CAMERAS.findIndex(c => c.id === target.cameraId)
        run(`look ${index}`, () => game().switchCamera(index))
        run('auto switch', () =>
          game().switchCamera((index + 3) % CAMERAS.length, 'auto')
        )
        if (player() < 0.3)
          run('hand switch', () => game().switchCamera('next'))
        if (player() < 0.3) for (let i = 0; i < 12; i += 1) step()
        run(`late report ${target.id}`, () =>
          game().reportAnomaly(target.category)
        )
      } else if (dice < 0.75) {
        const to = player() < 0.5 ? 'next' : 'prev'
        run(`switch ${to}`, () => game().switchCamera(to))
      } else if (dice < 0.78 && target) {
        run(`withdraw ${target.id}`, () => game().withdrawAnomaly(target.id))
      } else if (dice < 0.785 && game().stats.misreports < 2) {
        run('one false report', () => game().reportAnomaly('Camera'))
      }
    }
    // let the pending toast / withdraw timers run
    for (let i = 0; i < 4; i += 1) step()
    endings.push(
      `${game().ending?.closing}/${game().ending?.outcome} after ${renders} renders`
    )
    trace.log(`end of shift ${shift}: ${endings.at(-1)}`)
    run('finish', () => game().finishEnding())
    run('title', () => game().returnToTitle())
  }
  hook.unmount()
  uninstall()
  uninstall = () => {}

  expect(warn.mock.calls.every(c => String(c[0]).includes('broken-1'))).toBe(
    true
  )
  warn.mockClear()

  expect({
    endings,
    flags: [...reached].sort(),
    save: hashOf(JSON.stringify({ ...localStorage })),
    trace: trace.summary('use-game-state'),
  }).toMatchSnapshot()
}, 120_000)
