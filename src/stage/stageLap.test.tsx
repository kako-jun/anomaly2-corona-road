// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stage } from '@stage/stage.config'
import ledger from 'virtual:anomalies'
import dialogue from 'virtual:dialogue'
import { overlayUrlFor } from '../data/anomalyLedger'
import { buildNote } from '../utils/investigationNote'
import {
  pickClosing,
  pickOpening,
  pickQuotaReached,
} from '../utils/dialogueEngine'
import { DEFAULT_CONFIG } from '../utils/gameConfig'
import * as saveData from '../utils/saveData'
import type { DialogueEntry } from '../utils/dialogueLedger'
import type { StageConfig } from '../types/stage'
import { useGameState } from '../hooks/useGameState'

/**
 * One lap of whichever stage pack is selected (`STAGE_DIR`; #501 P10): a shift from "start" through a correct report to
 * dawn, and the dialogue and note it brings along, on the real virtual modules with no browser. It asserts nothing that
 * belongs to one pack (no anomaly count, no names): only what every complete pack, with or without a story, must hold.
 * `npm run check` runs it for every pack (`STAGE_DIR=starter`, `STAGE_DIR=starter-story`, a stage forked from this
 * repository) and for Corona Road's own.
 */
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

const advance = (ms: number) => {
  for (let left = ms; left > 0; left -= 250)
    act(() => void vi.advanceTimersByTime(Math.min(250, left)))
}
const WHOLE_NIGHT = DEFAULT_CONFIG.totalDurationMs + 1000
const story = (stage as StageConfig).story

describe('the stage pack: what the game asks of every pack', () => {
  it('has eight cameras and a produced image anomaly on each', () => {
    expect(stage.cameras).toHaveLength(8)
    expect(new Set(ledger.map(e => e.cameraId))).toEqual(
      new Set(stage.cameras.map(c => c.id))
    )
  })

  it('every produced image anomaly has an overlay the game can resolve', () => {
    for (const e of ledger) expect(overlayUrlFor(e)).toMatch(/\.webp/)
  })

  it('has every kind of conversation the game asks for, and enough hints for every anomaly', () => {
    const used = { usedLines: {}, usedChatter: [] }
    expect(pickOpening(dialogue, used)).not.toBeNull()
    expect(pickQuotaReached(dialogue, used)).not.toBeNull()
    for (const result of ['dawn', 'withdraw'] as const)
      for (const quota of ['met', 'unmet'] as const)
        expect(
          pickClosing(dialogue, result, used, Math.random, {}, quota),
          `${result} / ${quota}`
        ).not.toBeNull()
    const hints = new Map<string, number>()
    for (const e of dialogue.entries as DialogueEntry[])
      if (e.kind === 'spawn-hint')
        hints.set(e.when.anomaly, (hints.get(e.when.anomaly) ?? 0) + 1)
    expect(
      ledger
        .filter(e => (hints.get(e.id) ?? 0) < stage.dialogue.minSpawnHints)
        .map(e => e.id)
    ).toEqual([])
  })

  it('has, for a pack with a story, the closings after the final person and the ending', () => {
    const entries = dialogue.entries as DialogueEntry[]
    const closings = entries.filter(e => e.kind === 'closing')
    if (story === null) {
      expect(closings.filter(e => e.final)).toEqual([])
      return
    }
    for (const result of ['dawn', 'withdraw'])
      for (const quota of ['met', 'unmet'])
        expect(
          closings.filter(
            e =>
              e.final &&
              e.when.result === result &&
              (e.when as { quota?: string }).quota === quota
          ),
          `after the final person: ${result} / ${quota}`
        ).not.toHaveLength(0)
    expect(closings.filter(e => e.when.result === 'ending')).not.toHaveLength(0)
  })

  it('writes the investigation note from the pack wording', () => {
    const fresh = saveData.emptySave()
    for (const lang of ['ja', 'en'] as const)
      expect(
        buildNote({ mode: 'before', save: fresh }, lang).lines.length
      ).toBeGreaterThan(0)
  })
})

describe('the stage pack: one lap', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
    ;(saveData as unknown as { resetStore: () => void }).resetStore()
  })
  afterEach(() => vi.useRealTimers())

  const start = () => {
    const hook = renderHook(() => useGameState())
    act(() => hook.result.current.startGame())
    return hook
  }

  it('starts a shift, takes a correct report, and ends it at dawn with the quota counted', () => {
    const hook = start()
    expect(hook.result.current.gameState).toBe('playing')
    let reported = 0
    for (
      let t = 0;
      t < DEFAULT_CONFIG.totalDurationMs - 2000 && reported < 1;
      t += 1000
    ) {
      advance(1000)
      const open = hook.result.current.activeAnomalies.find(a => !a.detectedAt)
      if (!open) continue
      const index = hook.result.current.cameras.findIndex(
        c => c.id === open.cameraId
      )
      act(() => hook.result.current.switchCamera(index))
      act(() => hook.result.current.reportAnomaly(open.category))
      reported++
    }
    expect(reported).toBe(1)
    expect(hook.result.current.stats.correctReports).toBe(1)
    expect(hook.result.current.feedback?.kind).toBe('correct')
    // nothing else is reported: the night runs out, at dawn
    advance(WHOLE_NIGHT)
    expect(hook.result.current.gameState).toBe('ending')
    expect(hook.result.current.ending?.closing).toBe('dawn')
    const save = saveData.load()
    expect(save.loops).toBe(1)
    expect(save.lastShift?.closing).toBe('dawn')
    // one found anomaly is nowhere near the story's last person: the true ending is not reached on the first lap
    expect(save.endingReached).toBe(false)
    act(() => hook.result.current.finishEnding())
    expect(['win', 'lose']).toContain(hook.result.current.gameState)
  })
})
