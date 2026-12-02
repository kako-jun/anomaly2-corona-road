import { describe, expect, it } from 'vitest'
import { notes } from '@stage/notes'
import { stage } from '@stage/stage.config'
import { DEFAULT_STAGE_NOTES } from '../data/defaultStageNotes'
import type { NoteKnownPair, StageNotes } from '../types/notes'
import type { StageConfig, StageStory } from '../types/stage'
import { checkMemoFlags } from './anomalyLedger'
import { checkStageNotes, noteStagesOf } from './stageNotes'

const story = (stage as StageConfig).story as StageStory
const k = (knownFrom: string, ja = 'あ', en = 'a'): NoteKnownPair => ({
  ja,
  en,
  knownFrom,
})
const minimal = (over: Partial<StageNotes> = {}): StageNotes => ({
  ...DEFAULT_STAGE_NOTES,
  ...over,
})
/** A made-up story of one step and a final person. */
const tiny: StageStory = {
  ...story,
  steps: [{ flag: 'p1', sketch: '/note/p1.svg' }],
  final: { ...story.final, flag: 'p2' },
  gated: null,
}
const tinyNotes = (over: Partial<StageNotes> = {}): StageNotes => ({
  stages: {
    start: { tail: 1, lines: [k('start')], scrib: [] },
    none: { tail: 1, lines: [k('start')], scrib: [] },
    p1: { tail: 1, lines: [k('p1')], scrib: [] },
    p2: { tail: 1, lines: [k('p2')], scrib: [k('p2')] },
  },
  memoFlags: { idea: k('p1') },
  finalFound: k('p2'),
  ending: { lines: [k('p2')] },
  fontKeep: '',
  ...over,
})

describe("checkStageNotes: the stage's note wording against its story (#501 P6)", () => {
  it("accepts this stage's wording (Corona Road) with its story", () => {
    expect(noteStagesOf(story)).toEqual([
      'start',
      'none',
      'elder1',
      'elder2',
      'elder3',
      'child',
    ])
    expect(() => checkStageNotes(notes, story)).not.toThrow()
  })

  it('a stage with no story builds with the default template: only start and none, no final line, no ending', () => {
    expect(noteStagesOf(null)).toEqual(['start', 'none'])
    expect(() => checkStageNotes(DEFAULT_STAGE_NOTES, null)).not.toThrow()
    expect(Object.keys(DEFAULT_STAGE_NOTES.stages)).toEqual(['start', 'none'])
    expect(DEFAULT_STAGE_NOTES.memoFlags).toEqual({})
    expect(DEFAULT_STAGE_NOTES.finalFound).toBeNull()
    expect(DEFAULT_STAGE_NOTES.ending).toBeNull()
  })

  it('the default template cannot stand in for a story, and a story wording cannot be used without one', () => {
    expect(() => checkStageNotes(DEFAULT_STAGE_NOTES, story)).toThrow(
      /no wording for the stage\(s\) elder1, elder2, elder3, child/
    )
    expect(() => checkStageNotes(notes, null)).toThrow(
      /wording for elder1, elder2, elder3, child, which is not a stage/
    )
  })

  it('accepts a made-up story whose stages, final line and ending are all given', () => {
    expect(() => checkStageNotes(tinyNotes(), tiny)).not.toThrow()
  })

  it.each([
    [
      'a missing stage',
      tinyNotes({
        stages: Object.fromEntries(
          Object.entries(tinyNotes().stages).filter(([s]) => s !== 'p1')
        ),
      }),
      /no wording for the stage\(s\) p1/,
    ],
    [
      'an extra stage',
      tinyNotes({
        stages: {
          ...tinyNotes().stages,
          p3: { tail: 1, lines: [k('p2')], scrib: [] },
        },
      }),
      /wording for p3, which is not a stage/,
    ],
    [
      'a knownFrom that is not a stage',
      tinyNotes({
        stages: {
          ...tinyNotes().stages,
          p1: { tail: 1, lines: [k('elder1')], scrib: [] },
        },
      }),
      /stages\.p1\.lines\[0\] "あ": knownFrom "elder1" is not a stage/,
    ],
    [
      'a memo flag known from no stage',
      tinyNotes({ memoFlags: { idea: k('later') } }),
      /memoFlags\.idea .*knownFrom "later"/,
    ],
    [
      'a stage line known only from a later stage (it would show what is not known yet)',
      tinyNotes({
        stages: {
          ...tinyNotes().stages,
          none: { tail: 1, lines: [k('p2')], scrib: [] },
        },
      }),
      /known only from "p2", later than its own stage "none"/,
    ],
    [
      'a scribble known only from a later stage',
      tinyNotes({
        stages: {
          ...tinyNotes().stages,
          p1: { tail: 1, lines: [k('p1')], scrib: [k('p2')] },
        },
      }),
      /stages\.p1\.scrib\[0\].*later than its own stage "p1"/,
    ],
    [
      'a stage without a line',
      tinyNotes({
        stages: {
          ...tinyNotes().stages,
          p1: { tail: 1, lines: [], scrib: [] },
        },
      }),
      /stages\.p1 has no synopsis line/,
    ],
    [
      'a tail longer than the lines',
      tinyNotes({
        stages: {
          ...tinyNotes().stages,
          p1: { tail: 2, lines: [k('p1')], scrib: [] },
        },
      }),
      /stages\.p1\.tail must be 1 or 2/,
    ],
    [
      'four scribbles',
      tinyNotes({
        stages: {
          ...tinyNotes().stages,
          p1: {
            tail: 1,
            lines: [k('p1')],
            scrib: [1, 2, 3, 4].map(() => k('p1')),
          },
        },
      }),
      /more than 3 scribbles/,
    ],
    [
      'a line without Japanese',
      tinyNotes({ finalFound: { ja: '', en: 'a', knownFrom: 'p2' } }),
      /finalFound must be \{ ja, en, knownFrom \}/,
    ],
    [
      'no final line with a story',
      tinyNotes({ finalFound: null }),
      /finalFound .* is missing/,
    ],
    [
      'no ending with a story',
      tinyNotes({ ending: null }),
      /ending .* is missing/,
    ],
    [
      'an ending without a line',
      tinyNotes({ ending: { lines: [] } }),
      /ending has no line/,
    ],
  ] as [string, StageNotes, RegExp][])('refuses %s', (_, n, msg) => {
    expect(() => checkStageNotes(n, tiny)).toThrow(msg)
  })

  it('refuses a final line or an ending on a stage with no story', () => {
    expect(() =>
      checkStageNotes(minimal({ finalFound: k('start') }), null)
    ).toThrow(/finalFound must be null on a stage with no story/)
    expect(() =>
      checkStageNotes(minimal({ ending: { lines: [k('start')] } }), null)
    ).toThrow(/ending must be null on a stage with no story/)
  })
})

describe("checkMemoFlags: the ledger's memo_flag names come from the stage (#501 P6)", () => {
  const records = [
    { id: 'a1', memoFlags: ['shutter'] },
    { id: 'a2', memoFlags: ['food', 'reiwa'] },
    { id: 'a3' },
  ]
  it("accepts the names of this stage's memo flags", () => {
    expect(Object.keys(notes.memoFlags)).toEqual(['shutter', 'food', 'reiwa'])
    expect(() =>
      checkMemoFlags(records, Object.keys(notes.memoFlags))
    ).not.toThrow()
  })
  it('refuses a name the stage does not define, naming the entry', () => {
    expect(() => checkMemoFlags(records, ['shutter', 'food'])).toThrow(
      /entry "a2": memo_flag "reiwa" is unknown \(one of shutter, food/
    )
  })
  it('a stage with no memo flag (the default template) refuses every memo_flag, and a ledger without one is fine', () => {
    const none = Object.keys(DEFAULT_STAGE_NOTES.memoFlags)
    expect(() => checkMemoFlags(records, none)).toThrow(
      /entry "a1".*none: the stage defines no memo flag/
    )
    expect(() => checkMemoFlags([{ id: 'a3' }], none)).not.toThrow()
  })
})
