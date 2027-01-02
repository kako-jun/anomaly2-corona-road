import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { stage } from '@stage/stage.config'
import { parseLedger } from './anomalyLedger'
import {
  DIALOGUE_FILES,
  checkDialogueRules,
  checkSubtitleEn,
  checkSubtitleText,
  dialogueCountRules,
  countByCondition,
  countEnglish,
  dialogueCountShortfalls,
  parseDialogueFile,
  parseDialogueLedger,
  parseEntry,
  parseFlags,
} from './dialogueLedger'
import type { DialogueFile, ParseContext } from './dialogueLedger'
import { readLedgerYaml } from './ledgerFiles'

/** Made-up ledgers below speak with A and M; the real ledger is read with the stage's own rules. */
const SPEAKERS = ['A', 'M']
const MIN_COUNTS = stage.dialogue.minCounts
const ctx: ParseContext = {
  flagNames: new Set(['f1']),
  anomalyIds: new Set(['an1']),
  speakers: SPEAKERS,
}
const anomalyIds = new Set(['an1', 'an2'])

const lines = (n = 1) =>
  Array.from({ length: n }, () => ({ who: 'A', text: 'こんばんは' }))

const entry = (over: Record<string, unknown> = {}) => ({
  id: 'opening-1',
  tone: 'light',
  lines: lines(),
  ...over,
})

describe('checkSubtitleText', () => {
  it.each([
    ['、', 'ideographic comma'],
    ['。', 'ideographic full stop'],
    [',', 'ASCII comma'],
    ['.', 'ASCII period'],
    ['，', 'full-width comma'],
    ['．', 'full-width period'],
  ])('rejects the punctuation %s (%s)', p => {
    expect(() => checkSubtitleText(`あ${p}い`)).toThrow(/punctuation/)
  })

  it.each([
    ['half-width space', 'あ い'],
    ['tab', 'あ\tい'],
    ['line feed', 'あ\nい'],
    ['carriage return', 'あ\rい'],
  ])('rejects a %s', (_name, text) => {
    expect(() => checkSubtitleText(text)).toThrow(
      /half-width space or line break/
    )
  })

  it('allows the full-width space', () => {
    expect(() => checkSubtitleText('あ　い')).not.toThrow()
  })

  it.each(['…', '？', '！', '０', '１２'])('allows %s', c => {
    expect(() => checkSubtitleText(`あ${c}`)).not.toThrow()
  })

  it.each(['?', '!', '0', '3', '9'])(
    'rejects the half-width %s (full-width ！？０-９ only, #334 #352)',
    c => {
      expect(() => checkSubtitleText(`あ${c}い`)).toThrow(/half-width/)
    }
  )

  it.each(['', ' ', '   ', '　', '\t'])(
    'rejects the empty/blank text %j',
    t => {
      expect(() => checkSubtitleText(t)).toThrow(/empty/)
    }
  )
})

describe('parseEntry: valid entries of every kind', () => {
  it('parses an opening', () => {
    expect(parseEntry('opening', entry(), 0, ctx)).toEqual({
      id: 'opening-1',
      kind: 'opening',
      tone: 'light',
      lines: [{ who: 'A', text: 'こんばんは' }],
      when: {},
    })
  })
  it('parses a chatter', () => {
    const e = parseEntry('chatter', entry({ id: 'chatter-1' }), 0, ctx)
    expect(e.kind).toBe('chatter')
  })
  it('parses a false-report', () => {
    const e = parseEntry(
      'false-report',
      entry({ id: 'false-report-1', tone: 'serious' }),
      0,
      ctx
    )
    expect(e.kind).toBe('false-report')
    expect(e.tone).toBe('serious')
  })
  it('parses a closing with its result', () => {
    const e = parseEntry(
      'closing',
      entry({ id: 'closing-1', when: { result: 'dawn', quota: 'met' } }),
      0,
      ctx
    )
    expect(e).toMatchObject({
      kind: 'closing',
      when: { result: 'dawn', quota: 'met' },
    })
  })
  it('a dawn or a withdraw closing needs a quota; the ending takes none (#428)', () => {
    for (const result of ['dawn', 'withdraw'])
      expect(() =>
        parseEntry(
          'closing',
          entry({ id: 'closing-1', when: { result } }),
          0,
          ctx
        )
      ).toThrow(/needs "when: \{ quota \}"/)
    expect(() =>
      parseEntry(
        'closing',
        entry({ id: 'closing-1', when: { result: 'dawn', quota: 'most' } }),
        0,
        ctx
      )
    ).toThrow(/when\.quota "most" must be one of met\|unmet/)
    expect(
      parseEntry(
        'closing',
        entry({ id: 'closing-1', when: { result: 'ending' } }),
        0,
        ctx
      )
    ).toMatchObject({ when: { result: 'ending' } })
    expect(() =>
      parseEntry(
        'closing',
        entry({
          id: 'closing-1',
          when: { result: 'ending', quota: 'met' },
        }),
        0,
        ctx
      )
    ).toThrow(/ending takes no "when.quota"/)
  })
  it('a false report takes no when (before the quota) or quota: met (after it)', () => {
    expect(
      parseEntry('false-report', entry({ id: 'false-report-1' }), 0, ctx)
    ).toMatchObject({ when: {} })
    expect(
      parseEntry(
        'false-report',
        entry({ id: 'false-report-2', when: { quota: 'met' } }),
        0,
        ctx
      )
    ).toMatchObject({ when: { quota: 'met' } })
    for (const when of [{ quota: 'unmet' }, { other: 1 }])
      expect(() =>
        parseEntry(
          'false-report',
          entry({ id: 'false-report-3', when }),
          0,
          ctx
        )
      ).toThrow()
  })
  it('parses a quota-reached conversation (no when) and a situation', () => {
    expect(
      parseEntry('quota-reached', entry({ id: 'quota-reached-1' }), 0, ctx)
    ).toMatchObject({ kind: 'quota-reached', when: {} })
    expect(
      parseEntry(
        'situation',
        entry({ id: 'situation-hot-1', when: { situation: 'hot' } }),
        0,
        ctx
      )
    ).toMatchObject({ kind: 'situation', when: { situation: 'hot' } })
    expect(() =>
      parseEntry(
        'situation',
        entry({ id: 'situation-x-1', when: { situation: 'x' } }),
        0,
        ctx
      )
    ).toThrow(/when\.situation "x" must be one of hot\|cold\|brink\|tenth/)
    expect(() =>
      parseEntry(
        'situation',
        entry({ id: 'wrong-1', when: { situation: 'hot' } }),
        0,
        ctx
      )
    ).toThrow(/id must start with "situation-"/)
  })
  it('parses a midpoint with the optional rejoice marker, and refuses it elsewhere or as false', () => {
    const m = (extra: object) =>
      parseEntry(
        'midpoint',
        entry({ id: 'midpoint-1', when: { stage: 'many' }, ...extra }),
        0,
        ctx
      )
    expect(m({ rejoice: true })).toMatchObject({ rejoice: true })
    expect(m({})).not.toHaveProperty('rejoice')
    expect(() => m({ rejoice: false })).toThrow(/rejoice/)
    expect(() =>
      parseEntry('chatter', entry({ id: 'chatter-1', rejoice: true }), 0, ctx)
    ).toThrow(/rejoice/)
  })
  it('parses a midpoint with its stage', () => {
    const e = parseEntry(
      'midpoint',
      entry({ id: 'midpoint-1', when: { stage: 'many' } }),
      0,
      ctx
    )
    expect(e).toMatchObject({ kind: 'midpoint', when: { stage: 'many' } })
  })
  it('parses a story with a defined flag', () => {
    const e = parseEntry(
      'story',
      entry({ id: 'story-1', when: { flag: 'f1' } }),
      0,
      ctx
    )
    expect(e).toMatchObject({ kind: 'story', when: { flag: 'f1' } })
  })
  it('parses an anomaly-line with a known anomaly', () => {
    const e = parseEntry(
      'anomaly-lines',
      entry({ id: 'an-an1-1', when: { anomaly: 'an1' } }),
      0,
      ctx
    )
    expect(e).toMatchObject({ kind: 'anomaly-line', when: { anomaly: 'an1' } })
  })
  it('keeps a leading and trailing full-width space in the text', () => {
    const e = parseEntry(
      'opening',
      entry({ lines: [{ who: 'M', text: '　はい　' }] }),
      0,
      ctx
    )
    expect(e.lines[0].text).toBe('　はい　')
  })
})

describe('parseEntry: unlock', () => {
  const cases: [DialogueFile, Record<string, unknown>][] = [
    ['opening', { id: 'opening-1' }],
    ['chatter', { id: 'chatter-1' }],
    ['false-report', { id: 'false-report-1' }],
    ['closing', { id: 'closing-1', when: { result: 'dawn', quota: 'met' } }],
    ['midpoint', { id: 'midpoint-1', when: { stage: 'few' } }],
    ['story', { id: 'story-1', when: { flag: 'f1' } }],
    ['anomaly-lines', { id: 'an-an1-1', when: { anomaly: 'an1' } }],
    ['spawn-hints', { id: 'spawn-hint-an1-1', when: { anomaly: 'an1' } }],
  ]
  it.each(cases)('%s accepts a defined unlock flag', (file, over) => {
    const e = parseEntry(file, entry({ ...over, unlock: 'f1' }), 0, ctx)
    expect(e.unlock).toBe('f1')
  })
  it.each(cases)('%s rejects an undefined unlock flag', (file, over) => {
    expect(() =>
      parseEntry(file, entry({ ...over, unlock: 'ghost' }), 0, ctx)
    ).toThrow(/unlock "ghost" is not defined in flags\.yaml/)
  })
  it('leaves unlock out when not given', () => {
    expect('unlock' in parseEntry('opening', entry(), 0, ctx)).toBe(false)
  })
  it.each([[1], [''], [null], [['f1']]])(
    'rejects a non-string or empty unlock %j',
    v => {
      expect(() =>
        parseEntry('opening', entry({ unlock: v }), 0, ctx)
      ).toThrow()
    }
  )
})

describe('parseEntry: when', () => {
  it.each(['opening', 'chatter', 'quota-reached'] as const)(
    '%s rejects a non-empty when',
    file => {
      expect(() =>
        parseEntry(file, entry({ id: `${file}-1`, when: { x: 1 } }), 0, ctx)
      ).toThrow(/takes no "when"/)
    }
  )
  it('accepts an empty when', () => {
    expect(() =>
      parseEntry('opening', entry({ when: {} }), 0, ctx)
    ).not.toThrow()
  })
  it('accepts a missing when', () => {
    expect(() => parseEntry('opening', entry(), 0, ctx)).not.toThrow()
  })
  it('accepts a null when', () => {
    expect(() =>
      parseEntry('opening', entry({ when: null }), 0, ctx)
    ).not.toThrow()
  })
  it.each([
    ['closing', 'closing-1', 'result'],
    ['midpoint', 'midpoint-1', 'stage'],
    ['story', 'story-1', 'flag'],
    ['anomaly-lines', 'an-an1-1', 'anomaly'],
  ] as const)('%s requires when.%s', (file, id, key) => {
    expect(() => parseEntry(file, entry({ id }), 0, ctx)).toThrow(
      new RegExp(`needs "when: \\{ ${key} \\}"`)
    )
  })
  it.each([
    ['closing', 'closing-1', { result: 'dawn', quota: 'met', extra: 1 }],
    ['midpoint', 'midpoint-1', { stage: 'few', extra: 1 }],
    ['story', 'story-1', { flag: 'f1', extra: 1 }],
    ['anomaly-lines', 'an-an1-1', { anomaly: 'an1', extra: 1 }],
  ] as const)('%s rejects an extra key in when', (file, id, when) => {
    expect(() => parseEntry(file, entry({ id, when }), 0, ctx)).toThrow(
      /unknown key "extra"/
    )
  })
  it('rejects a when.result outside the enum', () => {
    expect(() =>
      parseEntry(
        'closing',
        entry({ id: 'closing-1', when: { result: 'win' } }),
        0,
        ctx
      )
    ).toThrow(/when\.result "win" must be one of dawn\|withdraw\|ending/)
  })
  it('rejects a when.stage outside the enum', () => {
    expect(() =>
      parseEntry(
        'midpoint',
        entry({ id: 'midpoint-1', when: { stage: 'lots' } }),
        0,
        ctx
      )
    ).toThrow(/when\.stage "lots" must be one of few\|mid\|many/)
  })
  it('rejects a story whose flag is not in flags.yaml', () => {
    expect(() =>
      parseEntry(
        'story',
        entry({ id: 'story-1', when: { flag: 'nope' } }),
        0,
        ctx
      )
    ).toThrow(/when\.flag "nope" is not defined in flags\.yaml/)
  })
  it('rejects an anomaly-line whose anomaly is not in the ledger', () => {
    expect(() =>
      parseEntry(
        'anomaly-lines',
        entry({ id: 'an-zzz-1', when: { anomaly: 'zzz' } }),
        0,
        ctx
      )
    ).toThrow(/when\.anomaly "zzz" is not in stage\/anomalies\.yaml/)
  })
})

describe('parseEntry: tone, who, lines', () => {
  it('rejects a tone outside the enum', () => {
    expect(() => parseEntry('opening', entry({ tone: 'sad' }), 0, ctx)).toThrow(
      /tone "sad" must be one of light\|serious/
    )
  })
  it('rejects a missing tone', () => {
    expect(() =>
      parseEntry('opening', { id: 'opening-1', lines: lines() }, 0, ctx)
    ).toThrow(/"tone" is missing/)
  })
  it('rejects a who outside the enum', () => {
    expect(() =>
      parseEntry(
        'opening',
        entry({ lines: [{ who: 'X', text: 'あ' }] }),
        0,
        ctx
      )
    ).toThrow(/lines\[0\]\.who "X"/)
  })
  it("the speakers are the stage's (`dialogue.speakers`): a who is accepted exactly when it is one of them (#501 P6)", () => {
    const line = entry({ lines: [{ who: 'B', text: 'あ' }] })
    expect(() => parseEntry('opening', line, 0, ctx)).toThrow(
      /lines\[0\]\.who "B" must be one of A\|M/
    )
    expect(
      parseEntry('opening', line, 0, { ...ctx, speakers: ['B'] }).lines[0].who
    ).toBe('B')
    expect(() =>
      parseEntry('opening', entry(), 0, { ...ctx, speakers: ['B'] })
    ).toThrow(/who "A" must be one of B/)
  })
  it('rejects a missing who', () => {
    expect(() =>
      parseEntry('opening', entry({ lines: [{ text: 'あ' }] }), 0, ctx)
    ).toThrow(/"who" is missing/)
  })
  it('rejects an empty lines list', () => {
    expect(() => parseEntry('opening', entry({ lines: [] }), 0, ctx)).toThrow(
      /"lines" must be a non-empty list/
    )
  })
  it('rejects lines that is not a list', () => {
    expect(() => parseEntry('opening', entry({ lines: 'あ' }), 0, ctx)).toThrow(
      /"lines" must be a non-empty list/
    )
  })
  it('rejects a missing lines', () => {
    expect(() =>
      parseEntry('opening', { id: 'opening-1', tone: 'light' }, 0, ctx)
    ).toThrow(/"lines" must be a non-empty list/)
  })
  it('rejects a line that is not a mapping', () => {
    expect(() =>
      parseEntry('opening', entry({ lines: ['あ'] }), 0, ctx)
    ).toThrow(/lines\[0\] is not a mapping/)
  })
  it('rejects an extra key in a line', () => {
    expect(() =>
      parseEntry(
        'opening',
        entry({ lines: [{ who: 'A', text: 'あ', mood: 'x' }] }),
        0,
        ctx
      )
    ).toThrow(/lines\[0\]: unknown key "mood"/)
  })
  it('rejects a non-string text', () => {
    expect(() =>
      parseEntry('opening', entry({ lines: [{ who: 'A', text: 5 }] }), 0, ctx)
    ).toThrow(/lines\[0\]\.text is not a string/)
  })
  it('applies the subtitle text check to every line', () => {
    expect(() =>
      parseEntry(
        'opening',
        entry({
          lines: [
            { who: 'A', text: 'あ' },
            { who: 'M', text: 'い。' },
          ],
        }),
        0,
        ctx
      )
    ).toThrow(/punctuation/)
  })
  it('rejects an extra key in the entry', () => {
    expect(() =>
      parseEntry('opening', entry({ note: 'memo' }), 0, ctx)
    ).toThrow(/entry: unknown key "note"/)
  })
  it('rejects an entry that is not a mapping', () => {
    expect(() => parseEntry('opening', 'x', 3, ctx)).toThrow(/not a mapping/)
  })
})

describe('parseEntry: chatter tone', () => {
  it('allows tone light', () => {
    expect(() =>
      parseEntry('chatter', entry({ id: 'chatter-1' }), 0, ctx)
    ).not.toThrow()
  })
  it('rejects tone serious and names the id', () => {
    expect(() =>
      parseEntry('chatter', entry({ id: 'chatter-9', tone: 'serious' }), 0, ctx)
    ).toThrow(/"chatter-9".*chatter takes only tone "light"/)
  })
})

describe('parseEntry: id prefix', () => {
  it.each([
    ['opening', {}],
    ['chatter', {}],
    ['false-report', {}],
    ['closing', { when: { result: 'dawn', quota: 'met' } }],
    ['midpoint', { when: { stage: 'few' } }],
    ['story', { when: { flag: 'f1' } }],
  ] as [DialogueFile, Record<string, unknown>][])(
    '%s rejects an id without its prefix',
    (file, extra) => {
      expect(() =>
        parseEntry(file, entry({ id: 'wrong-1', ...extra }), 0, ctx)
      ).toThrow(new RegExp(`id must start with "${file}-"`))
    }
  )
  it('an anomaly-line needs the prefix an-<anomaly id>-', () => {
    expect(() =>
      parseEntry(
        'anomaly-lines',
        entry({ id: 'an-an2-1', when: { anomaly: 'an1' } }),
        0,
        { ...ctx, anomalyIds: new Set(['an1', 'an2']) }
      )
    ).toThrow(/id must start with "an-an1-"/)
  })
  it('parses a spawn-hint (prefix spawn-hint-<anomaly id>-)', () => {
    const e = parseEntry(
      'spawn-hints',
      entry({ id: 'spawn-hint-an1-1', when: { anomaly: 'an1' } }),
      0,
      ctx
    )
    expect(e).toMatchObject({ kind: 'spawn-hint', when: { anomaly: 'an1' } })
    expect(() =>
      parseEntry(
        'spawn-hints',
        entry({ id: 'an-an1-1', when: { anomaly: 'an1' } }),
        0,
        ctx
      )
    ).toThrow(/id must start with "spawn-hint-an1-"/)
    expect(() =>
      parseEntry(
        'spawn-hints',
        entry({ id: 'spawn-hint-zzz-1', when: { anomaly: 'zzz' } }),
        0,
        ctx
      )
    ).toThrow(/anomaly "zzz"/)
  })
  it('an anomaly-line with a bare an- prefix is rejected', () => {
    expect(() =>
      parseEntry(
        'anomaly-lines',
        entry({ id: 'an-1', when: { anomaly: 'an1' } }),
        0,
        ctx
      )
    ).toThrow(/id must start with "an-an1-"/)
  })
})

describe('parseEntry: error messages', () => {
  it('names the file and the id', () => {
    expect(() =>
      parseEntry('opening', entry({ id: 'opening-7', tone: 'bad' }), 0, ctx)
    ).toThrow(/dialogue\/opening\.yaml entry "opening-7":/)
  })
  it('names the index when the entry has no id', () => {
    expect(() =>
      parseEntry('closing', { tone: 'light', lines: lines() }, 4, ctx)
    ).toThrow(/dialogue\/closing\.yaml entry at index 4 \(no id\):/)
  })
  it('names the index when the entry is not a mapping', () => {
    expect(() => parseEntry('opening', null, 2, ctx)).toThrow(
      /entry at index 2 \(no id\): not a mapping/
    )
  })
})

describe('parseFlags', () => {
  it('parses a valid flags mapping in definition order', () => {
    expect(
      parseFlags(
        {
          flags: {
            a: { foundUnique: 3 },
            b: { gatedFound: 1, requires: ['a'] },
            c: { loops: 2, found: ['an1'] },
          },
        },
        anomalyIds
      )
    ).toEqual([
      { name: 'a', when: { foundUnique: 3 } },
      { name: 'b', when: { gatedFound: 1, requires: ['a'] } },
      { name: 'c', when: { loops: 2, found: ['an1'] } },
    ])
  })
  it.each([
    ['missing flags', {}],
    ['empty flags', { flags: {} }],
    ['null flags', { flags: null }],
    ['null document', null],
    ['list flags', { flags: [] }],
  ])('rejects %s', (_n, doc) => {
    expect(() => parseFlags(doc, anomalyIds)).toThrow(
      /top-level "flags" mapping is missing/
    )
  })
  it.each([
    [0, false],
    [1, true],
    [1.5, false],
    ['3', false],
    [-1, false],
  ])('foundUnique %j accepted=%s', (v, ok) => {
    const run = () =>
      parseFlags({ flags: { a: { foundUnique: v } } }, anomalyIds)
    if (ok) expect(run).not.toThrow()
    else expect(run).toThrow(/"foundUnique" must be a positive integer/)
  })
  it('parses foundTotal', () => {
    expect(parseFlags({ flags: { a: { foundTotal: 5 } } }, anomalyIds)).toEqual(
      [{ name: 'a', when: { foundTotal: 5 } }]
    )
  })
  it.each([[0], [1.5], ['3'], [-1]])('rejects foundTotal %j', v => {
    expect(() =>
      parseFlags({ flags: { a: { foundTotal: v } } }, anomalyIds)
    ).toThrow(/"foundTotal" must be a positive integer/)
  })
  it('applies the same number check to gatedFound and loops', () => {
    expect(() =>
      parseFlags({ flags: { a: { gatedFound: 0 } } }, anomalyIds)
    ).toThrow(/"gatedFound"/)
    expect(() =>
      parseFlags({ flags: { a: { loops: 1.5 } } }, anomalyIds)
    ).toThrow(/"loops"/)
  })
  it('rejects a found id that is not in the anomaly ledger', () => {
    expect(() =>
      parseFlags({ flags: { a: { found: ['ghost'] } } }, anomalyIds)
    ).toThrow(
      /flag "a".*found: anomaly "ghost" is not in stage\/anomalies\.yaml/
    )
  })
  it('rejects an empty found list', () => {
    expect(() =>
      parseFlags({ flags: { a: { found: [] } } }, anomalyIds)
    ).toThrow(/"found" must be a non-empty list of strings/)
  })
  it('rejects a requires of an undefined flag', () => {
    expect(() =>
      parseFlags({ flags: { a: { requires: ['nope'] } } }, anomalyIds)
    ).toThrow(/requires: flag "nope" is not defined/)
  })
  it('rejects a flag that requires itself', () => {
    expect(() =>
      parseFlags({ flags: { a: { requires: ['a'] } } }, anomalyIds)
    ).toThrow(/requires itself/)
  })
  it('rejects a cycle of two flags', () => {
    expect(() =>
      parseFlags(
        { flags: { a: { requires: ['b'] }, b: { requires: ['a'] } } },
        anomalyIds
      )
    ).toThrow(/requires forms a cycle/)
  })
  it('rejects a cycle of three flags', () => {
    expect(() =>
      parseFlags(
        {
          flags: {
            a: { requires: ['b'] },
            b: { requires: ['c'] },
            c: { requires: ['a'] },
          },
        },
        anomalyIds
      )
    ).toThrow(/requires forms a cycle \(.*->.*->.*->.*\)/)
  })
  it('accepts a chain that is not a cycle', () => {
    expect(() =>
      parseFlags(
        {
          flags: {
            a: { loops: 1 },
            b: { requires: ['a'] },
            c: { requires: ['a', 'b'] },
          },
        },
        anomalyIds
      )
    ).not.toThrow()
  })
  it('rejects an empty condition', () => {
    expect(() => parseFlags({ flags: { a: {} } }, anomalyIds)).toThrow(
      /condition must be a non-empty mapping/
    )
  })
  it('rejects an unknown condition key and names the flag', () => {
    expect(() =>
      parseFlags({ flags: { a: { loops: 1, mood: 2 } } }, anomalyIds)
    ).toThrow(/flag "a": condition: unknown key "mood"/)
  })
})

describe('parseDialogueFile', () => {
  it('parses every entry of the list', () => {
    const out = parseDialogueFile(
      'opening',
      { dialogues: [entry(), entry({ id: 'opening-2' })] },
      ctx
    )
    expect(out.map(e => e.id)).toEqual(['opening-1', 'opening-2'])
  })
  it('rejects a missing dialogues key', () => {
    expect(() => parseDialogueFile('opening', {}, ctx)).toThrow(
      /dialogue\/opening\.yaml: top-level "dialogues" list is missing/
    )
  })
  it('rejects a null document (empty YAML)', () => {
    expect(() => parseDialogueFile('chatter', null, ctx)).toThrow(
      /dialogue\/chatter\.yaml: top-level "dialogues" list is missing/
    )
  })
  it('rejects a null dialogues value', () => {
    expect(() =>
      parseDialogueFile('chatter', { dialogues: null }, ctx)
    ).toThrow(/"dialogues" list is missing/)
  })
  it('accepts an empty list', () => {
    expect(parseDialogueFile('chatter', { dialogues: [] }, ctx)).toEqual([])
  })
})

describe('parseDialogueLedger', () => {
  const emptyParsed = () =>
    ({
      flags: { flags: { f1: { loops: 1 } } },
      ...Object.fromEntries(DIALOGUE_FILES.map(f => [f, { dialogues: [] }])),
    }) as Parameters<typeof parseDialogueLedger>[0]

  it('merges flags and the entries of every file', () => {
    const parsed = emptyParsed()
    parsed.opening = { dialogues: [entry()] }
    parsed.story = {
      dialogues: [entry({ id: 'story-1', when: { flag: 'f1' } })],
    }
    const out = parseDialogueLedger(parsed, anomalyIds, SPEAKERS)
    expect(out.flags.map(f => f.name)).toEqual(['f1'])
    expect(out.entries.map(e => e.id).sort()).toEqual(['opening-1', 'story-1'])
  })
  it('rejects a duplicate id', () => {
    const parsed = emptyParsed()
    parsed.opening = { dialogues: [entry(), entry()] }
    expect(() => parseDialogueLedger(parsed, anomalyIds, SPEAKERS)).toThrow(
      /dialogue\/opening\.yaml: duplicate id "opening-1"/
    )
  })
  it('a story may only point at a flag defined in the same ledger', () => {
    const parsed = emptyParsed()
    parsed.story = {
      dialogues: [entry({ id: 'story-1', when: { flag: 'other' } })],
    }
    expect(() => parseDialogueLedger(parsed, anomalyIds, SPEAKERS)).toThrow(
      /when\.flag "other"/
    )
  })
})

describe('the real ledger in the repository', () => {
  const root = resolve(__dirname, '../..')
  const read = (p: string) => parseYaml(readFileSync(resolve(root, p), 'utf8'))
  const realIds = new Set(parseLedger(readLedgerYaml(root)).map(e => e.id))
  const parsed = { flags: read('stage/dialogue/flags.yaml') } as Parameters<
    typeof parseDialogueLedger
  >[0]
  for (const f of DIALOGUE_FILES) parsed[f] = read(`stage/dialogue/${f}.yaml`)

  it('passes validation', () => {
    expect(() =>
      parseDialogueLedger(parsed, realIds, stage.dialogue.speakers)
    ).not.toThrow()
  })

  const ledger = parseDialogueLedger(parsed, realIds, stage.dialogue.speakers)
  const count = (pred: (e: (typeof ledger.entries)[number]) => boolean) =>
    ledger.entries.filter(pred).length

  it.each(['dawn', 'withdraw'] as const)(
    'has at least one closing for %s',
    result => {
      expect(
        count(e => e.kind === 'closing' && e.when.result === result)
      ).toBeGreaterThanOrEqual(1)
    }
  )
  it.each(['few', 'mid', 'many'] as const)(
    'has at least one midpoint for stage %s',
    stage => {
      expect(
        count(e => e.kind === 'midpoint' && e.when.stage === stage)
      ).toBeGreaterThanOrEqual(1)
    }
  )
  it('every quota / situation condition has at least its minimum number of conversations (#428)', () => {
    expect(dialogueCountShortfalls(ledger.entries, MIN_COUNTS, true)).toEqual(
      []
    )
    // The rules cover every condition the engine branches on.
    expect(
      countByCondition(ledger.entries, MIN_COUNTS, true).map(c => c.label)
    ).toEqual(
      expect.arrayContaining([
        'closing dawn / quota met',
        'closing dawn / quota unmet',
        'closing withdraw / quota met',
        'false-report / quota met',
        'quota-reached',
        'situation hot',
        'situation cold',
        'situation brink',
        'situation tenth',
      ])
    )
  })
  it('the minimums are the ones asked for (#428)', () => {
    const min = Object.fromEntries(
      dialogueCountRules(MIN_COUNTS, true).map(r => [r.label, r.min])
    )
    expect(min['closing dawn / quota met']).toBeGreaterThanOrEqual(10)
    expect(min['closing dawn / quota unmet']).toBeGreaterThanOrEqual(10)
    expect(min['false-report / quota met']).toBeGreaterThanOrEqual(8)
    expect(min['closing withdraw / quota met']).toBeGreaterThanOrEqual(5)
    expect(min['quota-reached']).toBeGreaterThanOrEqual(5)
  })
  it("the minimums are read from the stage's rules, not fixed in the engine (#501 P6)", () => {
    const rules = dialogueCountRules({ ...MIN_COUNTS, quotaReached: 2 }, true)
    expect(rules.find(r => r.label === 'quota-reached')?.min).toBe(2)
    const zero = Object.fromEntries(
      Object.keys(MIN_COUNTS).map(k => [k, 0])
    ) as unknown as typeof MIN_COUNTS
    expect(dialogueCountShortfalls([], zero, true)).toEqual([])
  })
  it('a count below a minimum is reported (the build and check:dialogue-counts fail on it)', () => {
    const fewer = ledger.entries.filter(
      e => !(e.kind === 'situation' && e.id.endsWith('-06'))
    )
    expect(dialogueCountShortfalls(fewer, MIN_COUNTS, true)).toEqual([])
    const wiped = ledger.entries.filter(e => e.kind !== 'quota-reached')
    expect(dialogueCountShortfalls(wiped, MIN_COUNTS, true)).toEqual([
      'quota-reached: 0 (needs 5 or more)',
    ])
    const noFinalOpenings = ledger.entries.filter(
      e => !(e.kind === 'opening' && e.final)
    )
    expect(dialogueCountShortfalls(noFinalOpenings, MIN_COUNTS, true)).toEqual(
      ['opening / after the final person: 0 (needs 4 or more)']
    )
  })
  it('every dawn / withdraw closing has a quota, and the ending has none', () => {
    for (const e of ledger.entries) {
      if (e.kind !== 'closing') continue
      if (e.when.result === 'ending') expect(e.when.quota).toBeUndefined()
      else expect(['met', 'unmet']).toContain(e.when.quota)
    }
  })
  it.each(['opening', 'chatter', 'false-report'] as const)(
    'has at least one %s',
    kind => {
      expect(count(e => e.kind === kind)).toBeGreaterThanOrEqual(1)
    }
  )
})

describe('English subtitles `en` (#326)', () => {
  const withLines = (l: Record<string, unknown>[]) =>
    parseEntry('opening', entry({ lines: l }), 0, ctx)

  it('keeps a valid en, and a line without en has none', () => {
    const e = withLines([
      { who: 'A', text: 'こんばんは', en: "Evening. Wasn't expecting you." },
      { who: 'M', text: 'どうも' },
    ])
    expect(e.lines[0]).toEqual({
      who: 'A',
      text: 'こんばんは',
      en: "Evening. Wasn't expecting you.",
    })
    expect(e.lines[1]).toEqual({ who: 'M', text: 'どうも' })
    expect('en' in e.lines[1]).toBe(false)
  })

  it.each([
    ['a full-width space', 'Good　evening'],
    ['a line break', 'Good\nevening'],
    ['a tab', 'Good\tevening'],
    ['an empty string', ''],
    ['only spaces', '   '],
  ])('rejects an en with %s', (_, en) => {
    expect(() => withLines([{ who: 'A', text: 'あ', en }])).toThrow(/en/)
  })

  it.each([[1], [null], [['a']]])('rejects a non-string en %j', en => {
    expect(() => withLines([{ who: 'A', text: 'あ', en }])).toThrow(/en/)
  })

  it('still needs who (it pairs with the Japanese text) and valid Japanese text', () => {
    expect(() => withLines([{ text: 'あ', en: 'a' }])).toThrow()
    expect(() => withLines([{ who: 'A', text: '、', en: 'a' }])).toThrow()
  })

  it('checkSubtitleEn allows ordinary punctuation and half-width spaces', () => {
    expect(() => checkSubtitleEn('Wait, what? Really...!')).not.toThrow()
  })

  it('countEnglish counts translated and untranslated lines', () => {
    const entries = [
      { lines: [{ en: 'a' }, {}] },
      { lines: [{}, { en: 'b' }, {}] },
    ]
    expect(countEnglish(entries)).toEqual({
      total: 5,
      translated: 2,
      untranslated: 3,
    })
    expect(countEnglish([])).toEqual({
      total: 0,
      translated: 0,
      untranslated: 0,
    })
  })
})

describe('closing final marker (#512)', () => {
  const c = (extra: object, when: object = { result: 'dawn', quota: 'met' }) =>
    parseEntry('closing', entry({ id: 'closing-1', when, ...extra }), 0, ctx)
  it('parses `final: true` on a dawn or a withdraw, and refuses it on the ending, as false, or elsewhere', () => {
    expect(c({ final: true })).toMatchObject({ final: true })
    expect(
      c({ final: true }, { result: 'withdraw', quota: 'unmet' })
    ).toMatchObject({ final: true })
    expect(c({})).not.toHaveProperty('final')
    expect(() => c({ final: false })).toThrow(/final/)
    expect(() => c({ final: true }, { result: 'ending' })).toThrow(/final/)
    expect(() =>
      parseEntry('chatter', entry({ id: 'chatter-1', final: true }), 0, ctx)
    ).toThrow(/final/)
  })
  it('refuses the old key `child` (renamed to `final`, #501) as an unknown key', () => {
    expect(() => c({ child: true })).toThrow(/unknown key "child"/)
  })
})

describe('opening final marker', () => {
  const o = (extra: object) =>
    parseEntry('opening', entry({ id: 'opening-1', ...extra }), 0, ctx)
  it('parses `final: true` on an opening, and refuses it as false', () => {
    expect(o({ final: true })).toMatchObject({ final: true })
    expect(o({})).not.toHaveProperty('final')
    expect(() => o({ final: false })).toThrow(/final/)
  })
})

describe("checkDialogueRules: the stage's dialogue rules (`dialogue` of stage/stage.config.ts, #501 P6)", () => {
  const ok = stage.dialogue
  it("accepts this stage's rules", () => {
    expect(() => checkDialogueRules(ok)).not.toThrow()
    expect(ok.speakers).toEqual(['A', 'M'])
  })
  it.each([
    [{ ...ok, speakers: [] }, /at least one speaker/],
    [{ ...ok, speakers: ['A', 'A'] }, /"A" is listed twice/],
    [{ ...ok, speakers: ['A', ' '] }, /speakers\[1\] is not a name/],
    [
      { ...ok, minCounts: { ...ok.minCounts, situation: -1 } },
      /minCounts\.situation must be a whole number/,
    ],
    [
      { ...ok, minCounts: { ...ok.minCounts, quotaReached: 1.5 } },
      /minCounts\.quotaReached/,
    ],
    [
      { ...ok, minCounts: { ...ok.minCounts, extra: 1 } },
      /unknown key "extra"/,
    ],
    [{ ...ok, minSpawnHints: -2 }, /minSpawnHints/],
  ])('refuses %j', (rules, msg) => {
    expect(() =>
      checkDialogueRules(rules as unknown as typeof stage.dialogue)
    ).toThrow(msg)
  })
})
