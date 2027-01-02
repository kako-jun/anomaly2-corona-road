import { describe, expect, it } from 'vitest'
import type { StageStory } from '../types/stage'
import type { DialogueLedger } from './dialogueLedger'
import { checkLedgerAgainstStage, checkStory } from './storyConfig'

const STORY: StageStory = {
  steps: [{ flag: 'p1', sketch: '/note/p1.svg' }],
  final: {
    flag: 'p2',
    sketch: '/note/p2.svg',
    pacing: { anomalyIntervalMs: 1000, maxConcurrentAnomalies: 2 },
    endingCamera: {
      id: 9,
      name: 'CAM 09',
      osdNumber: '09',
      location: 'X',
      image: '/images/x.webp',
    },
    endingFade: { outMs: 1, holdMs: 1, inMs: 1 },
  },
  gated: { flag: 'p1', group: 'g', share: 0.5 },
}
const dialogue = (
  over: { gatedFound?: number; ending?: boolean } = {}
): DialogueLedger =>
  ({
    flags: [
      { name: 'p1', when: { foundUnique: 1 } },
      { name: 'p2', when: { gatedFound: over.gatedFound ?? 2 } },
    ],
    entries:
      over.ending === false
        ? []
        : [{ id: 'e', kind: 'closing', when: { result: 'ending' }, lines: [] }],
  }) as unknown as DialogueLedger
const records = [
  { id: 'a', storyFlag: 'p1' },
  { id: 'b', storyFlag: 'p2' },
  { id: 'g1', group: 'g' },
  { id: 'g2', group: 'g' },
]
const ctx = { cameraIds: [1, 2, 3], fileExists: () => true }

describe('checkStory: the checks that need the stage around the story', () => {
  it('accepts a consistent story', () => {
    expect(() => checkStory(STORY, dialogue(), records, ctx)).not.toThrow()
  })
  it('refuses a `final: true` opening without a story', () => {
    const led = {
      flags: [],
      entries: [
        {
          id: 'opening-x',
          kind: 'opening',
          when: {},
          final: true,
          lines: [],
        },
      ],
    } as unknown as DialogueLedger
    expect(() => checkStory(null, led, records, {})).toThrow(
      /opening\.yaml entry "opening-x": "final: true" needs a story/
    )
  })
  it('refuses a gated group with fewer entries than gatedFound asks for', () => {
    expect(() =>
      checkStory(STORY, dialogue({ gatedFound: 3 }), records, ctx)
    ).toThrow(/gated\.group "g" has 2 entries.*asks for 3/)
  })
  it('counts only the gated entries the game can draw (isDrawable), and says how many those are', () => {
    // two entries are in the group and two are asked for, but one of them is never drawn
    const isDrawable = (r: { id: string }) => r.id !== 'g2'
    expect(() =>
      checkStory(STORY, dialogue(), records, { ...ctx, isDrawable })
    ).toThrow(/gated\.group "g" has 1 entries the game can draw.*asks for 2/)
    expect(() =>
      checkStory(STORY, dialogue({ gatedFound: 1 }), records, {
        ...ctx,
        isDrawable,
      })
    ).not.toThrow()
  })
  it('refuses an ending camera whose id is a camera of the stage', () => {
    const story = {
      ...STORY,
      final: {
        ...STORY.final,
        endingCamera: { ...STORY.final.endingCamera, id: 2 },
      },
    }
    expect(() => checkStory(story, dialogue(), records, ctx)).toThrow(
      /endingCamera\.id 2 is also a camera/
    )
  })
  it('refuses a sketch that is not a file, naming which one', () => {
    expect(() =>
      checkStory(STORY, dialogue(), records, {
        ...ctx,
        fileExists: p => p !== '/note/p1.svg',
      })
    ).toThrow(/steps\[0\]\.sketch "\/note\/p1\.svg"/)
  })
  it('refuses a story with no `result: ending` closing', () => {
    expect(() =>
      checkStory(STORY, dialogue({ ending: false }), records, ctx)
    ).toThrow(/result: ending/)
  })
  it('skips camera and file checks when no context is given, and asks nothing of a stage with no story', () => {
    expect(() => checkStory(STORY, dialogue(), records)).not.toThrow()
    expect(() => checkStory(null, { flags: [], entries: [] }, [])).not.toThrow()
  })
})

describe('checkLedgerAgainstStage: the three ledger checks of the build, in one call', () => {
  const names = new Set(['p1', 'p2'])
  it('passes a ledger that agrees', () => {
    expect(() => checkLedgerAgainstStage(records, names, STORY)).not.toThrow()
  })
  it('runs the unlock, person and group checks', () => {
    expect(() =>
      checkLedgerAgainstStage([{ id: 'x', unlockFlag: 'zz' }], names, STORY)
    ).toThrow(/zz/)
    expect(() =>
      checkLedgerAgainstStage([{ id: 'x', storyFlag: 'zz' }], names, STORY)
    ).toThrow(/zz/)
    expect(() =>
      checkLedgerAgainstStage([{ id: 'x', group: 'other' }], names, STORY)
    ).toThrow(/group "other" is unknown/)
    expect(() =>
      checkLedgerAgainstStage([{ id: 'x', group: 'g' }], names, null)
    ).toThrow(/no gated group/)
  })
})
