import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The dialogue-ledger plugin in vite.config.ts reads stage/dialogue/*.yaml and stage/anomalies.yaml.
// Its failure modes are build errors, so exercise load() directly with fs replaced for those files.
const fsMock = vi.hoisted(() => ({
  files: {} as Record<string, string>,
  missing: [] as string[],
}))
vi.mock('node:fs', async importOriginal => {
  const actual = await importOriginal<typeof import('node:fs')>()
  const key = (p: unknown): string | undefined => {
    const s = String(p)
    if (s.endsWith('stage/anomalies.yaml')) return 'anomalies'
    const m = /dialogue\/([^/]+)\.yaml$/.exec(s)
    return m ? m[1] : undefined
  }
  return {
    ...actual,
    // The story's picture files (/note/p1.svg ...) are made up: they "exist" unless a test says otherwise.
    existsSync: ((p: never) =>
      /\/note\/p\d\.svg$/.test(String(p))
        ? !fsMock.missing.some(m => String(p).endsWith(m))
        : (actual.existsSync as (...a: unknown[]) => unknown)(
            p
          )) as typeof actual.existsSync,
    readFileSync: ((p: never, ...rest: never[]) => {
      const k = key(p)
      return k !== undefined && k in fsMock.files
        ? fsMock.files[k]
        : (actual.readFileSync as (...a: unknown[]) => unknown)(p, ...rest)
    }) as typeof actual.readFileSync,
  }
})

// The plugin checks the ledgers against the stage's story (stage/stage.config.ts). The files here are a made-up
// stage, so the story is replaced too: null (a stage with no story) unless a test sets one.
const stageMock = vi.hoisted(() => ({
  story: null as import('../types/stage').StageStory | null,
}))
vi.mock('@stage/stage.config', async importOriginal => {
  const actual = await importOriginal<typeof import('@stage/stage.config')>()
  return {
    stage: {
      ...actual.stage,
      get story() {
        return stageMock.story
      },
    },
  }
})

// The note wording (stage/notes.ts) is the real one unless a test sets another (`notesMock.notes`).
const notesMock = vi.hoisted(() => ({
  notes: undefined as import('../types/notes').StageNotes | undefined,
}))
vi.mock('@stage/notes', async importOriginal => {
  const actual = await importOriginal<typeof import('@stage/notes')>()
  return {
    get notes() {
      return notesMock.notes ?? actual.notes
    },
  }
})

// The stage's effect registrations (stage/effects.ts, #501 P4) name the real stage's own sounds (CR-*), which the
// made-up ledgers here do not have: the made-up stage registers no effect of its own.
vi.mock('@stage/effects', () => ({ effects: {} }))

type Hook = {
  resolveId: (id: string) => string | undefined
  load: (this: { addWatchFile: (p: string) => void }, id: string) => unknown
}

const loadPlugin = async (name = 'dialogue-ledger'): Promise<Hook> => {
  const config = (await import('../../vite.config')).default as {
    plugins: unknown[]
  }
  const plugin = (config.plugins.flat(Infinity) as { name?: string }[]).find(
    p => p?.name === name
  )
  if (!plugin) throw new Error(`${name} plugin not found`)
  return plugin as unknown as Hook
}

const anomalies = `anomalies:
  - id: 'a1'
    camera_id: 'CAM01'
    category: 'object'
    anomaly_type: 'add_object'
    overlay: 'stage/overlays/cam01/a1.webp'
    overlay_origin: '(1,2)'
    dimensions: '3x4'
`

const entry = (id: string, extra = '') =>
  `  - id: ${id}\n    tone: light\n${extra}    lines:\n      - { who: A, text: 'あ' }\n`

/** n entries of one condition, enough to meet the minimum count of the build (#428). */
const many = (prefix: string, n: number, extra = '') =>
  Array.from({ length: n }, (_, i) =>
    entry(`${prefix}${String(i + 1).padStart(2, '0')}`, extra)
  ).join('')

const good = (): Record<string, string> => ({
  anomalies,
  flags: 'flags:\n  f1:\n    loops: 1\n',
  opening: `dialogues:\n${entry('opening-1')}`,
  closing: `dialogues:\n${many('closing-dm-', 10, '    when: { result: dawn, quota: met }\n')}${many('closing-du-', 10, '    when: { result: dawn, quota: unmet }\n')}${many('closing-wm-', 5, '    when: { result: withdraw, quota: met }\n')}`,
  midpoint: `dialogues:\n${['few', 'mid', 'many'].map(k => many(`midpoint-${k}-`, 3, `    when: { stage: ${k} }\n`)).join('')}`,
  chatter: 'dialogues: []\n',
  story: `dialogues:\n${entry('story-1', '    when: { flag: f1 }\n')}`,
  'false-report': `dialogues:\n${many('false-report-met-', 8, '    when: { quota: met }\n')}`,
  'quota-reached': `dialogues:\n${many('quota-reached-', 5)}`,
  situation: `dialogues:\n${['hot', 'cold', 'brink', 'tenth'].map(k => many(`situation-${k}-`, 5, `    when: { situation: ${k} }\n`)).join('')}`,
  'anomaly-lines': `dialogues:\n${entry('an-a1-1', '    when: { anomaly: a1 }\n')}`,
  'spawn-hints': `dialogues:\n${entry('spawn-hint-a1-1', '    when: { anomaly: a1 }\n')}`,
})

const run = async (files: Record<string, string>) => {
  fsMock.files = files
  const p = await loadPlugin()
  const addWatchFile = vi.fn()
  const out = p.load.call({ addWatchFile }, '\0virtual:dialogue')
  return { out, addWatchFile }
}

beforeEach(() => {
  fsMock.files = {}
  fsMock.missing = []
  stageMock.story = null
  notesMock.notes = undefined
})
afterEach(() => {
  fsMock.files = {}
  fsMock.missing = []
  stageMock.story = null
  notesMock.notes = undefined
})

/** The closings said after the final person, enough of each (`n` per bag; the build asks for 6). */
const finalClosings = (n = 6) =>
  [
    ['dawn', 'met'],
    ['dawn', 'unmet'],
    ['withdraw', 'met'],
    ['withdraw', 'unmet'],
  ]
    .map(([r, q]) =>
      many(
        `closing-cc-${r}-${q}-`,
        n,
        `    final: true\n    when: { result: ${r}, quota: ${q} }\n`
      )
    )
    .join('')

/** A made-up stage with a story: one step (p1), a final person (p2) and a gated group (g, after p1). */
const withStory = (): Record<string, string> => {
  const files = good()
  const person = (id: string, cam: number, flag: string) =>
    `  - id: '${id}'\n    camera_id: 'CAM0${cam}'\n    category: 'person'\n    anomaly_type: 'add_person'\n    overlay: 'stage/overlays/cam0${cam}/${id}.webp'\n    overlay_origin: '(1,2)'\n    dimensions: '3x4'\n    story_flag: ${flag}\n`
  files.anomalies = `${anomalies}${person('who1', 2, 'p1')}${person('who2', 3, 'p2')}  - id: 'g1'\n    camera_id: 'CAM04'\n    category: 'object'\n    anomaly_type: 'add_object'\n    overlay: 'stage/overlays/cam04/g1.webp'\n    overlay_origin: '(1,2)'\n    dimensions: '3x4'\n    group: g\n`
  files.flags =
    'flags:\n  f1:\n    loops: 1\n  p1:\n    foundUnique: 1\n  p2:\n    foundUnique: 2\n    gatedFound: 1\n    requires: [p1]\n  seen:\n    trigger: gatedAppeared\n  due:\n    trigger: finalDue\n'
  files.story = `dialogues:\n${['f1', 'p1', 'p2', 'seen', 'due'].map(f => entry(`story-${f}`, `    when: { flag: ${f} }\n`)).join('')}`
  files.closing +=
    finalClosings() +
    many('closing-ending-', 1, '    when: { result: ending }\n')
  files.opening += many('opening-cc-', 4, '    final: true\n')
  return files
}
const STORY: import('../types/stage').StageStory = {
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

describe('dialogue-ledger vite plugin: a stage with no story (story: null, #501)', () => {
  it('builds without any closing for after the final person: those bags are not asked for', async () => {
    const { out } = await run(good())
    const json = JSON.parse((out as string).replace('export default ', ''))
    expect(json.entries.some((e: { final?: true }) => e.final === true)).toBe(
      false
    )
  })

  it('needs only one flag of any kind in flags.yaml (no person, no milestone)', async () => {
    const files = good()
    files.flags = 'flags:\n  f1:\n    foundTotal: 1\n'
    await expect(run(files)).resolves.toBeDefined()
  })

  it('refuses what belongs to a story: a `final` closing, the two triggers, `gatedFound`', async () => {
    const closing = good()
    closing.closing += finalClosings(1)
    await expect(run(closing)).rejects.toThrow(
      /closing\.yaml entry "closing-cc-dawn-met-01": "final: true" needs a story/
    )
    for (const [cond, message] of [
      ['trigger: finalDue', /flag "x": trigger "finalDue" needs a story/],
      [
        'trigger: gatedAppeared',
        /flag "x": trigger "gatedAppeared" needs a gated group/,
      ],
      ['gatedFound: 1', /flag "x": "gatedFound" needs a gated group/],
    ] as const) {
      const files = good()
      files.flags = `flags:\n  f1:\n    loops: 1\n  x:\n    ${cond}\n`
      files.story += entry('story-x', '    when: { flag: x }\n')
      await expect(run(files)).rejects.toThrow(message)
    }
  })
})

describe('a stage with no story builds with the default note wording (stage-notes plugin, #501 P6)', () => {
  const buildStart = async () => {
    const p = (await loadPlugin('stage-notes')) as unknown as {
      buildStart: () => void
    }
    return p.buildStart()
  }
  // The non-image side reads the same checked ledger and needs no overlay file on disk.
  const loadLedger = async () => {
    const p = await loadPlugin('non-image-ledger')
    return p.load.call(
      { addWatchFile: vi.fn() },
      '\0virtual:non-image-anomalies'
    )
  }
  it('the template (only start and none, no memo flag, no final line, no ending) passes every build check', async () => {
    const { DEFAULT_STAGE_NOTES } = await import('../data/defaultStageNotes')
    notesMock.notes = DEFAULT_STAGE_NOTES
    await expect(buildStart()).resolves.toBeUndefined()
    fsMock.files = good()
    await expect(loadLedger()).resolves.toBeTypeOf('string')
    const { out } = await run(good())
    expect(out).toBeTypeOf('string')
  })
  it("refuses wording written for a story (Corona Road's person stages, final line and ending)", async () => {
    await expect(buildStart()).rejects.toThrow(
      /wording for elder1, elder2, elder3, child, which is not a stage/
    )
  })
  it('refuses a memo_flag in the ledger when the stage defines no memo flag', async () => {
    const { DEFAULT_STAGE_NOTES } = await import('../data/defaultStageNotes')
    notesMock.notes = DEFAULT_STAGE_NOTES
    fsMock.files = { ...good(), anomalies: anomalies + '    memo_flag: food\n' }
    await expect(loadLedger()).rejects.toThrow(
      /memo_flag "food" is unknown \(one of none/
    )
  })
})

describe('dialogue-ledger vite plugin: a stage with a story (#501)', () => {
  beforeEach(() => {
    stageMock.story = STORY
  })

  it('builds when the flags, the persons and the closings agree with the story', async () => {
    await expect(run(withStory())).resolves.toBeDefined()
  })

  it('asks for the four bags of closings said after the final person', async () => {
    const files = withStory()
    files.closing =
      good().closing +
      finalClosings(5) +
      many('closing-ending-', 1, '    when: { result: ending }\n')
    await expect(run(files)).rejects.toThrow(
      /too few conversations.*closing dawn \/ quota met \/ after the final person: 5 \(needs 6 or more\)/
    )
  })

  it('refuses a person flag that flags.yaml does not define, or that has no person in the anomaly ledger', async () => {
    stageMock.story = {
      ...STORY,
      steps: [{ flag: 'nobody', sketch: '/x.svg' }],
    }
    await expect(run(withStory())).rejects.toThrow(
      /story\.steps\[0\]\.flag "nobody" is not defined in stage\/dialogue\/flags\.yaml/
    )
    stageMock.story = { ...STORY, steps: [{ flag: 'f1', sketch: '/x.svg' }] }
    await expect(run(withStory())).rejects.toThrow(
      /story\.steps\[0\]\.flag "f1" has no person in stage\/anomalies\.yaml/
    )
    stageMock.story = {
      ...STORY,
      final: { ...STORY.final, flag: 'p1' },
    }
    await expect(run(withStory())).rejects.toThrow(
      /story\.final\.flag "p1" is listed twice/
    )
  })

  it('refuses a gated group whose flag is undefined or whose share is out of range', async () => {
    stageMock.story = {
      ...STORY,
      gated: { flag: 'no', group: 'g', share: 0.5 },
    }
    await expect(run(withStory())).rejects.toThrow(
      /story\.gated\.flag "no" is not defined/
    )
    stageMock.story = {
      ...STORY,
      gated: { flag: 'p1', group: 'g', share: 1.5 },
    }
    await expect(run(withStory())).rejects.toThrow(
      /story\.gated\.share must be within \[0, 1\], got 1\.5/
    )
  })

  it('without a gated group, refuses `gatedFound` and the `gatedAppeared` trigger', async () => {
    stageMock.story = { ...STORY, gated: null }
    await expect(run(withStory())).rejects.toThrow(
      /needs a gated group \(stage\/stage\.config\.ts story\.gated\)/
    )
  })

  it('refuses a gated group with fewer entries than gatedFound asks for, an ending camera that is a stage camera, a missing sketch and no ending closing', async () => {
    const few = withStory()
    few.flags = few.flags.replace('gatedFound: 1', 'gatedFound: 2')
    await expect(run(few)).rejects.toThrow(/gated\.group "g" has 1 entries/)
    stageMock.story = {
      ...STORY,
      final: {
        ...STORY.final,
        endingCamera: { ...STORY.final.endingCamera, id: 1 },
      },
    }
    await expect(run(withStory())).rejects.toThrow(
      /endingCamera\.id 1 is also a camera/
    )
    stageMock.story = STORY
    fsMock.missing = ['/note/p2.svg']
    await expect(run(withStory())).rejects.toThrow(
      /final\.sketch "\/note\/p2\.svg" is not a file/
    )
    fsMock.missing = []
    const noEnding = withStory()
    noEnding.closing = noEnding.closing.replace(
      / {2}- id: closing-ending-01\n[^]*$/,
      ''
    )
    await expect(run(noEnding)).rejects.toThrow(/result: ending/)
  })

  it('refuses a pacing or a fade that is not a usable number', async () => {
    stageMock.story = {
      ...STORY,
      final: {
        ...STORY.final,
        pacing: { anomalyIntervalMs: 0, maxConcurrentAnomalies: 2 },
      },
    }
    await expect(run(withStory())).rejects.toThrow(/story\.final\.pacing/)
    stageMock.story = {
      ...STORY,
      final: {
        ...STORY.final,
        endingFade: { outMs: -1, holdMs: 0, inMs: 0 },
      },
    }
    await expect(run(withStory())).rejects.toThrow(/story\.final\.endingFade/)
  })
})

describe('anomaly-ledger vite plugin: the ledger is checked against the stage (wiring of checkLedgerAgainstStage, #501)', () => {
  const withGroup = () => ({
    ...good(),
    anomalies:
      anomalies +
      "  - id: 'g1'\n    camera_id: 'CAM02'\n    category: 'object'\n    anomaly_type: 'add_object'\n    overlay: 'stage/overlays/cam02/g1.webp'\n    overlay_origin: '(1,2)'\n    dimensions: '3x4'\n    group: g\n",
  })
  const load = async () => {
    const p = await loadPlugin('anomaly-ledger')
    return p.load.call({ addWatchFile: vi.fn() }, '\0virtual:anomalies')
  }
  it('refuses a group on a stage with no gated group, and a group that is not the gated one', async () => {
    fsMock.files = withGroup()
    await expect(load()).rejects.toThrow(/stage has no gated group/)
    stageMock.story = { ...STORY, gated: { ...STORY.gated!, group: 'other' } }
    await expect(load()).rejects.toThrow(/group "g" is unknown/)
  })
  it('refuses a story_flag person that flags.yaml does not define, and one flag shared by two persons (checkStoryPersons)', async () => {
    const person = (id: string, cam: number, flag: string) =>
      `  - id: '${id}'\n    camera_id: 'CAM0${cam}'\n    category: 'person'\n    anomaly_type: 'add_person'\n    overlay: 'stage/overlays/cam0${cam}/${id}.webp'\n    overlay_origin: '(1,2)'\n    dimensions: '3x4'\n    story_flag: ${flag}\n`
    stageMock.story = STORY
    fsMock.files = {
      ...good(),
      anomalies: anomalies + person('who1', 2, 'nope'),
    }
    await expect(load()).rejects.toThrow(
      /story_flag "nope" is not defined in stage\/dialogue\/flags\.yaml/
    )
    fsMock.files = {
      ...good(),
      anomalies: anomalies + person('who1', 2, 'f1') + person('who2', 3, 'f1'),
    }
    await expect(load()).rejects.toThrow(/one person per flag/)
  })
  it('refuses an unlock flag that flags.yaml does not define', async () => {
    const files = good()
    files.anomalies += '    unlock:\n      flag: nope\n'
    fsMock.files = files
    await expect(load()).rejects.toThrow(/nope/)
  })
})

describe('dialogue-ledger vite plugin', () => {
  it('resolves only the virtual id', async () => {
    const p = await loadPlugin()
    expect(p.resolveId('virtual:dialogue')).toBe('\0virtual:dialogue')
    expect(p.resolveId('virtual:anomalies')).toBeUndefined()
  })

  it('ignores other module ids in load()', async () => {
    const p = await loadPlugin()
    expect(p.load.call({ addWatchFile: vi.fn() }, 'other')).toBeUndefined()
  })

  it('emits an ES module whose default export is the parsed ledger JSON', async () => {
    const { out } = await run(good())
    expect(out).toMatch(/^export default /)
    const json = JSON.parse((out as string).replace('export default ', ''))
    expect(json.flags).toEqual([{ name: 'f1', when: { loops: 1 } }])
    expect(json.entries.map((e: { id: string }) => e.id)).toEqual(
      expect.arrayContaining([
        'an-a1-1',
        'closing-dm-01',
        'opening-1',
        'quota-reached-01',
        'situation-hot-01',
        'spawn-hint-a1-1',
        'story-1',
      ])
    )
  })

  it('watches the anomaly ledger and every dialogue file', async () => {
    const { addWatchFile } = await run(good())
    const paths = addWatchFile.mock.calls.map(c => String(c[0]))
    expect(paths.some(p => p.endsWith('stage/anomalies.yaml'))).toBe(true)
    expect(paths.some(p => p.endsWith('stage/dialogue/flags.yaml'))).toBe(true)
    for (const f of [
      'opening',
      'closing',
      'midpoint',
      'chatter',
      'story',
      'false-report',
      'quota-reached',
      'situation',
      'anomaly-lines',
      'spawn-hints',
    ]) {
      expect(paths.some(p => p.endsWith(`stage/dialogue/${f}.yaml`))).toBe(true)
    }
  })

  it('fails the build on a broken entry, naming the file and the id', async () => {
    const files = good()
    files.opening = `dialogues:\n${entry('opening-1').replace('light', 'sad')}`
    await expect(run(files)).rejects.toThrow(
      /dialogue\/opening\.yaml entry "opening-1"/
    )
  })

  it('fails the build on subtitle punctuation, naming the file and the id', async () => {
    const files = good()
    files.chatter = `dialogues:\n${entry('chatter-1').replace("'あ'", "'あ。'")}`
    await expect(run(files)).rejects.toThrow(
      /dialogue\/chatter\.yaml entry "chatter-1".*punctuation/
    )
  })

  it('fails the build when a line points at an anomaly not in the ledger', async () => {
    const files = good()
    files['anomaly-lines'] =
      `dialogues:\n${entry('an-zzz-1', '    when: { anomaly: zzz }\n')}`
    await expect(run(files)).rejects.toThrow(
      /dialogue\/anomaly-lines\.yaml entry "an-zzz-1".*anomaly "zzz"/
    )
  })

  it('fails the build when a flag finds an anomaly not in the ledger', async () => {
    const files = good()
    files.flags = 'flags:\n  f1:\n    found: [ghost]\n'
    await expect(run(files)).rejects.toThrow(
      /dialogue\/flags\.yaml flag "f1".*ghost/
    )
  })

  it('fails the build on a story with an undefined flag', async () => {
    const files = good()
    files.story = `dialogues:\n${entry('story-1', '    when: { flag: nope }\n')}`
    await expect(run(files)).rejects.toThrow(/entry "story-1".*"nope"/)
  })

  it('fails the build when a quota / situation condition has too few conversations (#428)', async () => {
    const files = good()
    files.situation = `dialogues:\n${many('situation-hot-', 4, '    when: { situation: hot }\n')}`
    await expect(run(files)).rejects.toThrow(
      /too few conversations.*situation hot: 4.*situation cold: 0/
    )
  })

  it('fails the build when a dawn closing has no quota', async () => {
    const files = good()
    files.closing = `dialogues:\n${entry('closing-1', '    when: { result: dawn }\n')}`
    await expect(run(files)).rejects.toThrow(/entry "closing-1".*quota/)
  })

  it('fails the build when a dialogue file is empty YAML', async () => {
    const files = good()
    files.midpoint = ''
    await expect(run(files)).rejects.toThrow(
      /dialogue\/midpoint\.yaml: top-level "dialogues" list is missing/
    )
  })
})

describe('dialogue-ledger vite plugin: planned / non-image anomalies (#77)', () => {
  const withExtraAnomalies = `${anomalies}  - id: 'p1'
    status: 'planned'
    camera_id: 'CAM01'
    category: 'object'
    anomaly_type: 'add_object'
  - id: 'r1'
    kind: 'non_image'
    status: 'planned'
    anomaly_type: 'sound'
    category: 'environment'
    detail: 'd'
`

  it('accepts lines pointing at planned and non-image anomaly ids', async () => {
    const files = good()
    files.anomalies = withExtraAnomalies
    files['anomaly-lines'] =
      `dialogues:\n${entry('an-a1-1', '    when: { anomaly: a1 }\n')}${entry('an-p1-1', '    when: { anomaly: p1 }\n')}${entry('an-r1-1', '    when: { anomaly: r1 }\n')}`
    const { out } = await run(files)
    const json = JSON.parse((out as string).replace('export default ', ''))
    expect(json.entries.map((e: { id: string }) => e.id)).toEqual(
      expect.arrayContaining(['an-p1-1', 'an-r1-1'])
    )
  })

  it('accepts a flag that finds a planned / non-image id', async () => {
    const files = good()
    files.anomalies = withExtraAnomalies
    files.flags = 'flags:\n  f1:\n    found: [p1, r1]\n'
    await expect(run(files)).resolves.toBeDefined()
  })

  it('still rejects an id that is in no part of the ledger', async () => {
    const files = good()
    files.anomalies = withExtraAnomalies
    files['anomaly-lines'] =
      `dialogues:\n${entry('an-zzz-1', '    when: { anomaly: zzz }\n')}`
    await expect(run(files)).rejects.toThrow(/anomaly "zzz"/)
  })
})

describe('dialogue-ledger vite plugin: the gated group counts only what can be drawn (#501)', () => {
  /** withStory() with its only gated image entry planned: what is left in the group comes from `more`. */
  const gatedOnly = (more: string): Record<string, string> => {
    const files = withStory()
    files.anomalies = `${files.anomalies.replace("  - id: 'g1'\n", "  - id: 'g1'\n    status: 'planned'\n")}${more}`
    return files
  }
  const refused = /gated\.group "g" has 0 entries the game can draw/

  it('a planned image entry does not count', async () => {
    stageMock.story = STORY
    await expect(run(gatedOnly(''))).rejects.toThrow(refused)
  })

  it('an engine entry the stage brings no material for (a walking figure) does not count', async () => {
    stageMock.story = STORY
    await expect(
      run(gatedOnly('engine_overrides:\n  RT-FEED-09:\n    group: g\n'))
    ).rejects.toThrow(refused)
  })

  it('a produced non-image entry with an effect counts', async () => {
    stageMock.story = STORY
    await expect(
      run(gatedOnly('engine_overrides:\n  RT-FEED-01:\n    group: g\n'))
    ).resolves.toBeDefined()
  })

  it('a planned non-image entry with an effect does not count', async () => {
    stageMock.story = STORY
    await expect(
      run(
        gatedOnly(
          'engine_overrides:\n  RT-FEED-01:\n    group: g\n    status: planned\n'
        )
      )
    ).rejects.toThrow(refused)
  })
})
