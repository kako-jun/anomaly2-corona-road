// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LedgerEntry, NonImageEntry } from '../utils/anomalyLedger'
import type { DialogueEntry, DialogueLedger } from '../utils/dialogueLedger'
import * as saveData from '../utils/saveData'
import { DEFAULT_CONFIG } from '../utils/gameConfig'
import { DEFAULT_STAGE_NOTES } from '../data/defaultStageNotes'
import { useGameState } from './useGameState'

// A stage with no story (`story: null` in stage/stage.config.ts, #501 P5): the engine must run a whole night with
// no person, no final person and no ending. The stage settings are replaced by the real ones with `story: null`;
// the ledgers are small made-up ones. The save deliberately carries flags named like another stage's persons
// (`child`, `elder3`): with no story they mean nothing.
// Overlay pictures count as already downloaded and decoded, so a spawn is not held back (#1; held back in spawn.test.ts).
vi.mock('../utils/preload', async importOriginal => ({
  ...(await importOriginal<typeof import('../utils/preload')>()),
  isOverlayReady: () => true,
}))

vi.mock('@stage/stage.config', async importOriginal => {
  const actual = await importOriginal<typeof import('@stage/stage.config')>()
  return { stage: { ...actual.stage, story: null } }
})
// Its note wording is the engine's minimal template (src/data/defaultStageNotes.ts, #501 P6): only `start` and
// `none`, no memo flag, no final person's line, no ending.
vi.mock('@stage/notes', async () => ({
  notes: (await import('../data/defaultStageNotes')).DEFAULT_STAGE_NOTES,
}))
const ledger = vi.hoisted(() => [] as LedgerEntry[])
const nonImages = vi.hoisted(() => [] as NonImageEntry[])
vi.mock('virtual:non-image-anomalies', () => ({ default: nonImages }))
vi.mock('virtual:anomalies', () => ({ default: ledger }))
vi.mock('../data/anomalyLedger', () => ({
  ANOMALY_LEDGER: ledger,
  overlayUrlFor: (e: { id: string }) => `/overlay/${e.id}.webp`,
  preloadOverlays: vi.fn(),
}))
const dialogue = vi.hoisted(() => {
  const closing = (id: string, result: string, quota: string, final = false) =>
    ({
      kind: 'closing',
      id,
      tone: 'light',
      when: { result, quota },
      lines: [{ who: 'A', text: id }],
      ...(final ? { final: true } : {}),
    }) as unknown as DialogueEntry
  return {
    // One flag is all a stage with no story needs (docs/stage-pack/stage-config.md).
    flags: [{ name: 'veteran', when: { foundTotal: 1 } }],
    entries: [
      closing('closing-dawn-met', 'dawn', 'met'),
      closing('closing-dawn-unmet', 'dawn', 'unmet'),
      closing('closing-withdraw-unmet', 'withdraw', 'unmet'),
      // Never in a real no-story stage (the build refuses it); here to show the engine does not pick it either.
      closing('closing-final-dawn-unmet', 'dawn', 'unmet', true),
      {
        kind: 'spawn-hint',
        id: 'spawn-hint-a1-1',
        tone: 'light',
        when: { anomaly: 'a1' },
        lines: [{ who: 'A', text: 'hint' }],
      } as unknown as DialogueEntry,
    ],
  } satisfies DialogueLedger
})
vi.mock('virtual:dialogue', () => ({ default: dialogue }))
vi.mock('../utils/saveData', async importOriginal => {
  const actual = await importOriginal<typeof import('../utils/saveData')>()
  const make = () => actual.createSaveStore({ getStorage: () => localStorage })
  const holder = { store: make() }
  return {
    ...actual,
    load: () => holder.store.load(),
    update: (fn: Parameters<typeof actual.update>[0]) =>
      holder.store.update(fn),
    canPersist: () => holder.store.canPersist(),
    resetStore: () => {
      holder.store = make()
    },
  }
})

const image = (id: string, cameraId: number): LedgerEntry => ({
  id,
  cameraId,
  category: 'Object',
  anomalyType: 'add_object',
  overlay: `stage/overlays/cam0${cameraId}/${id}.webp`,
  origin: { x: 1, y: 2 },
  size: { w: 3, h: 4 },
})

const advance = (ms: number) => {
  for (let left = ms; left > 0; left -= 250)
    act(() => void vi.advanceTimersByTime(Math.min(250, left)))
}
/** Requestanimationframe runs on the fake timers; a whole night and a little more. */
const WHOLE_NIGHT = DEFAULT_CONFIG.totalDurationMs + 1000

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  ;(saveData as unknown as { resetStore: () => void }).resetStore()
  ledger.length = 0
  nonImages.length = 0
  for (let cam = 2; cam <= 8; cam++)
    for (const n of [1, 2, 3, 4, 5]) ledger.push(image(`a${cam}-${n}`, cam))
})
afterEach(() => vi.useRealTimers())

const start = () => {
  const hook = renderHook(() => useGameState())
  act(() => hook.result.current.startGame())
  return hook
}

describe('a stage with no story: what the engine reads (story: null)', () => {
  it('has no person, no final person, no gated group and no ending camera', async () => {
    const story = await import('../utils/story')
    expect(story.STORY).toBeNull()
    expect(story.PERSON_FLAGS).toEqual([])
    expect(story.FINAL_FLAG).toBeNull()
    expect(story.FINAL_PACING).toBeNull()
    expect(story.ENDING_CAMERA).toBeNull()
    expect(story.GATED).toBeNull()
    expect(story.isFinalFound({ child: true, elder3: true })).toBe(false)
    expect(story.isGatedUnlocked({ child: true, elder3: true })).toBe(false)
  })

  it('the pacing never changes, whatever flags the save carries', async () => {
    const { pacingFor } = await import('../utils/endingJudge')
    const ordinary = {
      anomalyIntervalMs: DEFAULT_CONFIG.anomalyIntervalMs,
      maxConcurrentAnomalies: DEFAULT_CONFIG.maxConcurrentAnomalies,
    }
    expect(pacingFor(false)).toEqual(ordinary)
    expect(pacingFor(true)).toEqual(ordinary)
  })

  it('the model plate has no milestone: RT-UI-28 is not playable and draws no number', async () => {
    const plate = await import('../utils/modelPlate')
    expect(plate.finalMilestone()).toBeNull()
    expect(plate.plateEffectPlayable('RT-UI-28')).toBe(false)
    expect(plate.plateEffectPlayable('RT-UI-14')).toBe(true)
    expect(plate.plateNumber(new Set(['RT-UI-28']))).toBeUndefined()
    expect(plate.plateNumber(new Set(['RT-UI-14']))).toBe(plate.SWAPPED_MODEL)
  })

  it('the closing is always an ordinary one, and hints and the quota line go on', async () => {
    const { pickClosing, selectNext } = await import('../utils/dialogueEngine')
    const used = { usedLines: {}, usedChatter: [] }
    const flags = { child: true }
    for (const r of [0, 0.5, 0.99])
      expect(
        pickClosing(dialogue, 'dawn', used, () => r, flags, 'unmet')?.entry.id
      ).toBe('closing-dawn-unmet')
    expect(
      selectNext({
        ledger: dialogue,
        used,
        flags,
        pendingSpawnHints: ['a1'],
      })?.source
    ).toBe('spawn-hint')
  })

  it('the investigation note has no person frame, and its stage is only start or none', async () => {
    const { buildNote, stageOf } = await import('../utils/investigationNote')
    const { STAGE_ORDER } = await import('../data/investigationNotes')
    expect(STAGE_ORDER).toEqual(['start', 'none'])
    const fresh = saveData.emptySave()
    expect(stageOf(fresh)).toBe('start')
    const played = {
      ...fresh,
      loops: 3,
      foundTotal: 9,
      flags: { child: true, elder1: true },
    }
    expect(stageOf(played)).toBe('none')
    for (const lang of ['ja', 'en'] as const) {
      expect(buildNote({ mode: 'before', save: played }, lang).slots).toEqual(
        []
      )
      const after = buildNote(
        {
          mode: 'after',
          save: played,
          shift: {
            found: 5,
            fresh: 2,
            misreports: 0,
            durationMs: DEFAULT_CONFIG.totalDurationMs,
            closing: 'dawn',
            raised: ['child'],
            foundIds: [],
          },
        },
        lang
      )
      expect(after.slots).toEqual([])
      expect(after.lines.length).toBeGreaterThan(0)
      // the template's lines, and no final person's line although the save raised a flag named like one
      const before = buildNote({ mode: 'before', save: played }, lang)
      expect(before.lines.map(l => l.text)).toEqual([
        DEFAULT_STAGE_NOTES.stages.none.lines[0][lang],
      ])
      expect(after.lines.map(l => l.text)).toContain(
        DEFAULT_STAGE_NOTES.stages.none.lines[0][lang]
      )
      expect(after.scrib).toEqual([])
    }
    const first = buildNote({ mode: 'before', save: fresh }, 'ja')
    expect(first.lines.map(l => l.text)).toEqual(['夜に張り込む。'])
    // the build-time check accepts the template for a stage with no story
    const { checkStageNotes } = await import('../utils/stageNotes')
    expect(() => checkStageNotes(DEFAULT_STAGE_NOTES, null)).not.toThrow()
  })
})

describe('a stage with no story: one whole night (story: null)', () => {
  it("ends at dawn when nothing is reported, never at the ending - even with a save that carries another stage's flags", () => {
    saveData.update(cur => ({
      ...cur,
      flags: { elder1: true, elder2: true, elder3: true, child: true },
    }))
    const hook = start()
    advance(WHOLE_NIGHT)
    // With a story and its final person found, a night with nothing reported is the true ending. Not here.
    expect(hook.result.current.gameState).toBe('ending')
    expect(hook.result.current.ending).toEqual({
      closing: 'dawn',
      outcome: 'lose',
    })
    expect(hook.result.current.stats.totalAnomalies).toBeGreaterThan(0)
    const save = saveData.load()
    expect(save.loops).toBe(1)
    expect(save.lastShift?.closing).toBe('dawn')
    expect(save.endingReached).toBe(false)
    act(() => hook.result.current.finishEnding())
    expect(hook.result.current.gameState).toBe('lose')
  })

  it('keeps the ordinary cadence and cap for the whole night (4 at once, one per 30 s)', () => {
    saveData.update(cur => ({ ...cur, flags: { child: true } }))
    const hook = start()
    let most = 0
    for (let t = 0; t < DEFAULT_CONFIG.totalDurationMs - 2000; t += 1000) {
      advance(1000)
      most = Math.max(
        most,
        hook.result.current.activeAnomalies.filter(a => !a.detectedAt).length
      )
    }
    expect(most).toBe(DEFAULT_CONFIG.maxConcurrentAnomalies)
    // first at 12 s, then one per 30 s until the cap of 4 is reached: never more than those four
    expect(hook.result.current.stats.totalAnomalies).toBe(
      DEFAULT_CONFIG.maxConcurrentAnomalies
    )
  })

  it('a night with the quota met is a win at dawn, and the flag that needs no story still rises', () => {
    const hook = start()
    let reported = 0
    for (
      let t = 0;
      t < DEFAULT_CONFIG.totalDurationMs - 2000 && reported < 4;
      t += 1000
    ) {
      advance(1000)
      const open = hook.result.current.activeAnomalies.find(a => !a.detectedAt)
      if (!open) continue
      const index = hook.result.current.cameras.findIndex(
        c => c.id === open.cameraId
      )
      act(() => hook.result.current.switchCamera(index))
      act(() => hook.result.current.reportAnomaly('Object'))
      reported++
    }
    expect(reported).toBe(4)
    expect(saveData.load().flags.veteran).toBe(true)
    advance(WHOLE_NIGHT)
    expect(hook.result.current.ending).toEqual({
      closing: 'dawn',
      outcome: 'win',
    })
    expect(saveData.load().endingReached).toBe(false)
    expect(saveData.load().lastShift?.raised).toEqual([])
  })

  it("RT-UI-28 (the plate's milestone) never appears: with nothing else in the ledger, nothing appears at all", () => {
    ledger.length = 0
    nonImages.push({
      id: 'RT-UI-28',
      category: 'Object',
      anomalyType: 'ui_corruption',
    })
    const hook = start()
    advance(120_000)
    expect(hook.result.current.stats.totalAnomalies).toBe(0)
    expect(hook.result.current.activeAnomalies).toEqual([])
  })
})
