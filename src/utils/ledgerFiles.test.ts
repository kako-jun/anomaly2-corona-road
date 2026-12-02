import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { parseLedgerRecords } from './anomalyLedger'
import {
  ENGINE_LEDGER_PATH,
  STAGE_LEDGER_PATH,
  mergeLedgers,
  readLedgerYaml,
} from './ledgerFiles'

// The ledger is two files merged at build time (#501 P4): the engine's RT-* and the stage's. These are made-up ledgers.
const rt = (id: string, extra = '') =>
  `  - id: '${id}'\n    kind: 'non_image'\n    category: 'camera'\n    anomaly_type: 'feed_glitch'\n    detail: 'x'\n${extra}`
const img = (id: string) =>
  `  - id: '${id}'\n    camera_id: 'CAM01'\n    category: 'object'\n    anomaly_type: 'add_object'\n    overlay: 'stage/overlays/cam01/${id}.webp'\n    overlay_origin: '(1,2)'\n    dimensions: '3x4'\n`
const engine = (...entries: string[]) =>
  parseYaml(`anomalies:\n${entries.join('')}`)
const stage = (entries: string[], overrides = '') =>
  parseYaml(
    `anomalies:${entries.length > 0 ? `\n${entries.join('')}` : ' []\n'}${overrides}`
  )
const ids = (doc: { anomalies: unknown[] }) =>
  doc.anomalies.map(e => (e as { id: string }).id)

describe('mergeLedgers (#501 P4)', () => {
  it("puts the stage's entries first, then the engine's, each list in its own order", () => {
    const merged = mergeLedgers(
      engine(rt('RT-FEED-02'), rt('RT-FEED-01')),
      stage([img('b'), img('a')])
    )
    expect(ids(merged)).toEqual(['b', 'a', 'RT-FEED-02', 'RT-FEED-01'])
    expect(parseLedgerRecords(merged)).toHaveLength(4)
  })

  it('applies an override: replaces the listed keys, removes a key given null, leaves the rest', () => {
    const merged = mergeLedgers(
      engine(rt('RT-FEED-01', "    note: 'engine note'\n")),
      stage(
        [img('a')],
        "engine_overrides:\n  RT-FEED-01:\n    category: ['camera', 'person']\n    note: null\n    unlock:\n      flag: 'f1'\n"
      )
    )
    const e = merged.anomalies[1] as Record<string, unknown>
    expect(e.category).toEqual(['camera', 'person'])
    expect(e.unlock).toEqual({ flag: 'f1' })
    expect('note' in e).toBe(false)
    expect(e.anomaly_type).toBe('feed_glitch')
  })

  it('refuses an id in both ledgers, an RT-* id in the stage, and an engine id without RT-', () => {
    expect(() =>
      mergeLedgers(engine(rt('RT-FEED-01')), stage([rt('RT-FEED-01')]))
    ).toThrow(/stage\/anomalies\.yaml entry "RT-FEED-01".*also in src\/engine/)
    expect(() =>
      mergeLedgers(engine(rt('RT-FEED-01')), stage([rt('RT-FEED-02')]))
    ).toThrow(/RT-\* ids are the engine's/)
    expect(() => mergeLedgers(engine(rt('CR-FEED-01')), stage([]))).toThrow(
      /src\/engine\/anomalies\.yaml entry "CR-FEED-01": an engine entry's id starts with RT-/
    )
  })

  it('refuses an image entry or a stage key (flag, group, scribble) in the engine ledger', () => {
    expect(() => mergeLedgers(engine(img('RT-X-01')), stage([]))).toThrow(
      /only non-image anomalies/
    )
    for (const key of [
      "    unlock:\n      flag: 'f'\n",
      "    group: 'g'\n",
      "    memo_flag: 'm'\n",
    ])
      expect(() =>
        mergeLedgers(engine(rt('RT-FEED-01', key)), stage([]))
      ).toThrow(/names something of a stage; set it from the stage/)
  })

  it('refuses an override of an unknown engine id, of a key the engine owns, and a stray top-level key', () => {
    expect(() =>
      mergeLedgers(
        engine(rt('RT-FEED-01')),
        stage([], "engine_overrides:\n  RT-FEED-09:\n    note: 'x'\n")
      )
    ).toThrow(/engine_overrides "RT-FEED-09": no such engine entry/)
    for (const key of ['anomaly_type', 'camera_id', 'exclusive', 'kind'])
      expect(() =>
        mergeLedgers(
          engine(rt('RT-FEED-01')),
          stage([], `engine_overrides:\n  RT-FEED-01:\n    ${key}: 'x'\n`)
        )
      ).toThrow(new RegExp(`"${key}" cannot be overridden`))
    expect(() =>
      mergeLedgers(engine(rt('RT-FEED-01')), {
        anomalies: [],
        extra: 1,
      })
    ).toThrow(/stage\/anomalies\.yaml: unknown top-level key "extra"/)
  })
})

describe('engine_insertions: stage entries that stand between the engine entries (#501 P4)', () => {
  const own = (id: string) =>
    `      - id: '${id}'\n        kind: 'non_image'\n        category: 'camera'\n        anomaly_type: 'sound'\n        detail: 'x'\n`
  const block = (after: string, ...entries: string[]) =>
    `  - after: '${after}'\n    anomalies:\n${entries.join('')}`
  const eng = () => engine(rt('RT-SND-01'), rt('RT-SND-03'), rt('RT-SND-05'))
  const withBlocks = (...blocks: string[]) =>
    stage([img('a')], `engine_insertions:\n${blocks.join('')}`)

  it('puts each list right after its anchor, in its own order; an RT-* id the engine does not have is allowed here', () => {
    const merged = mergeLedgers(
      eng(),
      withBlocks(
        block('RT-SND-03', own('RT-SND-04')),
        block('RT-SND-01', own('RT-SND-02'), own('CR-SND-01'))
      )
    )
    expect(ids(merged)).toEqual([
      'a',
      'RT-SND-01',
      'RT-SND-02',
      'CR-SND-01',
      'RT-SND-03',
      'RT-SND-04',
      'RT-SND-05',
    ])
    expect(parseLedgerRecords(merged)).toHaveLength(7)
  })

  it('refuses an unknown or repeated anchor, an id the engine or the stage already has, an image entry, a bad block', () => {
    const refused = (message: RegExp, ...blocks: string[]) =>
      expect(() => mergeLedgers(eng(), withBlocks(...blocks))).toThrow(message)
    refused(
      /after "RT-SND-09": no such engine entry/,
      block('RT-SND-09', own('CR-A'))
    )
    refused(
      /after "RT-SND-01": listed twice/,
      block('RT-SND-01', own('CR-A')),
      block('RT-SND-01', own('CR-B'))
    )
    refused(
      /entry "RT-SND-05": the id is also in src\/engine/,
      block('RT-SND-01', own('RT-SND-05'))
    )
    refused(
      /entry "a": the id is in the stage's ledger twice/,
      block('RT-SND-01', own('a'))
    )
    refused(
      /entry "CR-A": the id is in the stage's ledger twice/,
      block('RT-SND-01', own('CR-A')),
      block('RT-SND-03', own('CR-A'))
    )
    refused(
      /entry "CR-A": only non-image anomalies/,
      block(
        'RT-SND-01',
        own('CR-A').replace("kind: 'non_image'", "kind: 'image'")
      )
    )
    refused(
      /must be \{ after: <engine id>, anomalies/,
      "  - after: 'RT-SND-01'\n    anomalies: []\n"
    )
    refused(
      /must be \{ after: <engine id>, anomalies/,
      `${block('RT-SND-01', own('CR-A'))}    before: 'x'\n`
    )
  })
})

describe('the real ledgers', () => {
  const read = (path: string) =>
    parseYaml(readFileSync(path, 'utf8')) as { anomalies: { id: string }[] }
  it("the engine holds only RT-*, the stage's list none; merged, the stage's list comes first, then the engine's with the insertions in place, and no id is twice", () => {
    const e = read(ENGINE_LEDGER_PATH).anomalies.map(a => a.id)
    const stageDoc = read(STAGE_LEDGER_PATH) as ReturnType<typeof read> & {
      engine_insertions: { after: string; anomalies: { id: string }[] }[]
    }
    const s = stageDoc.anomalies.map(a => a.id)
    expect(e.every(id => id.startsWith('RT-'))).toBe(true)
    expect(s.some(id => id.startsWith('RT-'))).toBe(false)
    const merged = parseLedgerRecords(readLedgerYaml(process.cwd()))
    expect(merged.map(r => r.id)).toEqual([
      ...s,
      ...e.flatMap(id => [
        id,
        ...stageDoc.engine_insertions
          .filter(b => b.after === id)
          .flatMap(b => b.anomalies.map(a => a.id)),
      ]),
    ])
    // the voices stand where they stood in the single ledger (saved ids and the order the draw walks are unchanged)
    const order = merged.map(r => r.id)
    const from = order.indexOf('RT-SND-05')
    expect(order.slice(from, from + 8)).toEqual(
      [5, 6, 7, 8, 9, 10, 11, 12].map(
        n => `RT-SND-${String(n).padStart(2, '0')}`
      )
    )
    expect(new Set(merged.map(r => r.id)).size).toBe(merged.length)
  })
})
