import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { parseLedgerRecords } from './anomalyLedger'
import type { LedgerRecord } from './anomalyLedger'
import {
  checkEffectsAgainstLedger,
  mergeEffects,
  missingEffectFiles,
  tableOf,
} from './effectRegistry'
import { EFFECTS } from './effectTable'
import { ENGINE_EFFECTS, FIGURE_SLOTS, FLICKER_ID, FX } from '../engine/effects'
import { effects as stageEffects } from '@stage/effects'
import { ENGINE_LEDGER_PATH, engineIdsIn, readLedgerYaml } from './ledgerFiles'
import type { FigureDef, StageEffects } from '../types/effects'

const root = process.cwd()
const engineRecords = parseLedgerRecords(
  parseYaml(readFileSync(join(root, ENGINE_LEDGER_PATH), 'utf8'))
)
const merged = parseLedgerRecords(readLedgerYaml(root))
const engineIds = engineIdsIn(
  parseYaml(readFileSync(join(root, ENGINE_LEDGER_PATH), 'utf8'))
)
const isEngine = (id: string) => engineIds.has(id)
/** A made-up stage ledger beside the real engine ledger (the engine registers effects for its own entries). */
const withEngine = (own: LedgerRecord[]) => [...engineRecords, ...own]
const fig = (kind: string, camera: number): FigureDef => ({
  kind,
  camera,
  url: `/images/${kind}.webp`,
  ratio: 0.5,
  footY: 70,
  height: 30,
})
const flickerAll = Object.fromEntries(
  [1, 2, 3, 4, 5, 6, 7, 8].map(n => [
    n,
    { element: `E${n}`, url: `/f/${n}.webp`, x: 0, y: 0, w: 1, h: 1 },
  ])
)
const rec = (over: Partial<LedgerRecord>): LedgerRecord => ({
  id: 'CR-X-01',
  status: 'produced',
  kind: 'non_image',
  anomalyType: 'ui_corruption',
  ...over,
})

describe("the engine's registry and the engine's ledger agree both ways (#501 P4)", () => {
  it('every produced engine entry has an engine effect or is a material slot (a figure, the light)', () => {
    const bare = mergeEffects(ENGINE_EFFECTS, {})
    for (const r of engineRecords.filter(r => r.status === 'produced'))
      expect(
        tableOf(bare, r.id) !== undefined ||
          FIGURE_SLOTS.includes(r.id) ||
          r.id === FLICKER_ID,
        r.id
      ).toBe(true)
  })
  it('every engine effect (and slot) is an engine ledger entry of the right type', () => {
    expect(() =>
      checkEffectsAgainstLedger(
        mergeEffects(ENGINE_EFFECTS, { flicker: flickerAll }),
        engineRecords,
        isEngine
      )
    ).not.toThrow()
    for (const id of FIGURE_SLOTS) {
      const r = engineRecords.find(e => e.id === id)
      expect(r?.anomalyType, id).toBe('feed_glitch')
      expect(r?.cameraId, id).toBeDefined()
    }
    // one slot per camera
    expect(
      new Set(
        FIGURE_SLOTS.map(id => engineRecords.find(e => e.id === id)!.cameraId)
      ).size
    ).toBe(8)
  })
  it('every FX name is a monitor effect of the engine', () => {
    for (const id of Object.values(FX))
      expect(ENGINE_EFFECTS.monitor[id], id).toBeDefined()
  })
  it("the engine's CSS styles only engine monitor ids", () => {
    const css = readFileSync(
      join(root, 'src/styles/monitorEffects.css'),
      'utf8'
    )
    const used = [...css.matchAll(/data-fx~='([^']+)'/g)].map(m => m[1])
    expect(used.length).toBeGreaterThan(0)
    expect(used.filter(id => !(id in ENGINE_EFFECTS.monitor))).toEqual([])
  })
})

describe('material-bound engine effects are left out without the stage material (#501 P4)', () => {
  const bare = mergeEffects(ENGINE_EFFECTS, {})
  it('no figures: the figure slots have no effect; no light cuts: RT-FEED-10 has none', () => {
    for (const id of [...FIGURE_SLOTS, FLICKER_ID])
      expect(tableOf(bare, id), id).toBeUndefined()
    expect(Object.keys(bare.withoutMaterial).sort()).toEqual(
      [...FIGURE_SLOTS, FLICKER_ID].sort()
    )
    expect(bare.feedKinds).not.toContain('flicker')
    // the other engine effects are all there
    expect(Object.keys(bare.feed)).toHaveLength(
      Object.keys(ENGINE_EFFECTS.feed).length - 1
    )
  })
  it('a stage without material still passes the ledger check (an unfilled engine slot is not an error)', () => {
    expect(() =>
      checkEffectsAgainstLedger(bare, engineRecords, isEngine)
    ).not.toThrow()
  })
  it('one figure fills only its slot', () => {
    const one = mergeEffects(ENGINE_EFFECTS, {
      figures: { 'RT-FEED-09': fig('walker', 1) },
    })
    expect(one.feed['RT-FEED-09'].kinds).toEqual(['walker'])
    expect(one.feedKindId.walker).toBe('RT-FEED-09')
    expect(tableOf(one, 'RT-FEED-30')).toBeUndefined()
  })
  it('light cuts for some cameras only are refused (all eight or none)', () => {
    const { 8: _, ...seven } = flickerAll
    void _
    expect(() => mergeEffects(ENGINE_EFFECTS, { flicker: seven })).toThrow(
      /give all eight cameras one or none/
    )
  })
})

describe("a stage's own effects through the registration point (#501 P4)", () => {
  const own: StageEffects = {
    monitor: { 'CR-UI-01': { what: 'the clock face turns oldphoto' } },
    feed: { 'CR-FEED-01': { kinds: ['oldphoto'] } },
    sound: { 'CR-SND-01': { synth: 'chime' }, 'CR-SND-02': { voice: true } },
  }
  const reg = mergeEffects(ENGINE_EFFECTS, own)
  it('are added beside the engine ones', () => {
    expect(reg.monitor['CR-UI-01'].what).toMatch(/oldphoto/)
    expect(reg.feedKindId.oldphoto).toBe('CR-FEED-01')
    expect(reg.feedKinds.at(-1)).toBe('oldphoto')
    expect(reg.synth['CR-SND-01']).toBe('chime')
    // the engine ships no voice: only the stage's are asked for
    expect(reg.voices).toEqual(['CR-SND-02'])
  })
  it('refuse an id the engine registers, an id twice, a figure on a non-slot engine id, an engine kind, a kind twice', () => {
    expect(() =>
      mergeEffects(ENGINE_EFFECTS, { monitor: { 'RT-UI-01': { what: 'x' } } })
    ).toThrow(
      /stage\/effects\.ts monitor "RT-UI-01": the engine already registers/
    )
    expect(() =>
      mergeEffects(ENGINE_EFFECTS, {
        monitor: { 'CR-A-01': { what: 'x' } },
        sound: { 'CR-A-01': { synth: 'beat' } },
      })
    ).toThrow(/sound "CR-A-01": already registered in monitor/)
    expect(() =>
      mergeEffects(ENGINE_EFFECTS, { figures: { 'RT-FEED-01': fig('a', 1) } })
    ).toThrow(/not a walking-figure slot/)
    expect(() =>
      mergeEffects(ENGINE_EFFECTS, { feed: { 'CR-F-01': { kinds: ['zoom'] } } })
    ).toThrow(/kind "zoom" is one of the engine's feed kinds/)
    expect(() =>
      mergeEffects(ENGINE_EFFECTS, {
        feed: { 'CR-F-01': { kinds: ['x'] } },
        figures: { 'CR-F-02': fig('x', 2) },
      })
    ).toThrow(/kind "x" is already used/)
  })
  it('the ledger check: an unregistered produced stage entry fails, so does a wrong type and a figure off its camera', () => {
    const ledger = [
      rec({ id: 'CR-UI-01' }),
      rec({ id: 'CR-FEED-01', anomalyType: 'feed_glitch' }),
      rec({ id: 'CR-SND-01', anomalyType: 'sound' }),
      rec({ id: 'CR-SND-02', anomalyType: 'sound' }),
    ]
    expect(() =>
      checkEffectsAgainstLedger(reg, withEngine(ledger), isEngine)
    ).not.toThrow()
    expect(() =>
      checkEffectsAgainstLedger(
        reg,
        withEngine([...ledger, rec({ id: 'CR-UI-02' })]),
        isEngine
      )
    ).toThrow(
      /"CR-UI-02": produced non-image anomaly with no effect; register it in stage\/effects\.ts/
    )
    // planned: not drawn, so no effect is needed yet
    expect(() =>
      checkEffectsAgainstLedger(
        reg,
        withEngine([...ledger, rec({ id: 'CR-UI-02', status: 'planned' })]),
        isEngine
      )
    ).not.toThrow()
    expect(() =>
      checkEffectsAgainstLedger(
        reg,
        withEngine([
          rec({ id: 'CR-UI-01', anomalyType: 'sound' }),
          ...ledger.slice(1),
        ]),
        isEngine
      )
    ).toThrow(
      /"CR-UI-01" is a monitor effect but the ledger entry is anomaly_type sound/
    )
    expect(() =>
      checkEffectsAgainstLedger(reg, withEngine(ledger.slice(1)), isEngine)
    ).toThrow(/effect "CR-UI-01" \(monitor\): no non-image entry/)
    const walker = mergeEffects(ENGINE_EFFECTS, {
      figures: { 'CR-FEED-09': fig('walker', 2) },
    })
    expect(() =>
      checkEffectsAgainstLedger(
        walker,
        withEngine([
          rec({ id: 'CR-FEED-09', anomalyType: 'feed_glitch', cameraId: 3 }),
        ]),
        isEngine
      )
    ).toThrow(/camera 2 but the ledger entry has camera_id CAM03/)
  })
  it('missing files: a figure sheet, a light cut, either file of a voice', () => {
    const files = new Set(['/audio/cr-snd-02.ogg'])
    expect(missingEffectFiles(reg, u => files.has(u))).toEqual([
      '/audio/cr-snd-02.m4a',
    ])
    const drawn = mergeEffects(ENGINE_EFFECTS, {
      figures: { 'RT-FEED-09': fig('walker', 1) },
      flicker: flickerAll,
    })
    expect(missingEffectFiles(drawn, () => false)).toEqual([
      '/images/walker.webp',
      ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => `/f/${n}.webp`),
    ])
  })
})

describe("this stage's registry (Corona Road)", () => {
  it('passes the ledger check and every file it names exists', () => {
    expect(() =>
      checkEffectsAgainstLedger(EFFECTS, merged, isEngine)
    ).not.toThrow()
    const exists = (u: string) =>
      ['stage/public', 'public'].some(d => {
        try {
          readFileSync(join(root, d, u))
          return true
        } catch {
          return false
        }
      })
    expect(missingEffectFiles(EFFECTS, exists)).toEqual([])
  })
  it('fills every material slot (all eight figures, all eight light cuts), so nothing of the engine is left out', () => {
    expect(EFFECTS.withoutMaterial).toEqual({})
    expect(Object.keys(stageEffects.figures ?? {}).sort()).toEqual(
      [...FIGURE_SLOTS].sort()
    )
  })
  it("the voices are asked for in the order they had: the ids that were the engine's first", () => {
    expect(EFFECTS.voices).toEqual([
      'RT-SND-06',
      'RT-SND-07',
      'RT-SND-12',
      'CR-SH-04',
      'CR-SH-06',
    ])
  })
  it("registers the stage's own non-image anomalies and nothing of the engine", () => {
    const own = merged
      .filter(r => r.kind === 'non_image' && !isEngine(r.id))
      .map(r => r.id)
    expect(own.length).toBeGreaterThan(0)
    for (const id of own) expect(tableOf(EFFECTS, id), id).toBe('sound')
    expect(Object.keys(stageEffects.sound ?? {}).sort()).toEqual(
      [...own].sort()
    )
  })
})
