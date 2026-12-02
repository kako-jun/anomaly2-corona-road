import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse as parseYaml } from 'yaml'
import type { StageEffects } from '../types/effects'
import type { StageNotes } from '../types/notes'
import type { StageConfig } from '../types/stage'
import { isGameRecord, parseLedgerRecords } from './anomalyLedger.ts'
import type { LedgerRecord } from './anomalyLedger.ts'
import {
  DIALOGUE_FILES,
  dialogueCountShortfalls,
  parseDialogueLedger,
} from './dialogueLedger.ts'
import type { DialogueLedger } from './dialogueLedger.ts'
import { ENGINE_EFFECTS } from '../engine/effects.ts'
import { checkEffectsAgainstLedger, mergeEffects } from './effectRegistry.ts'
import {
  ENGINE_LEDGER_PATH,
  engineIdsIn,
  readLedgerYaml,
} from './ledgerFiles.ts'
import { checkStageNotes } from './stageNotes.ts'
import { inPackFolder } from './stageDir.ts'
import { isPhotoAspect, webpSizeOf } from './webpSize.ts'
import { woff2CharTest } from './woff2Chars.ts'

// NOTE: read by scripts/check-stage-pack.mjs through Node's type stripping: erasable TypeScript only, and `.ts` on the
// imports of values. Node only (it reads the stage pack's files).

/**
 * What a stage pack still needs (#501 P9): the one list `npm run check` shows for a pack. `required` are the things the
 * game cannot be built or played without (each says what to add); `optional` are the things a stage may leave out, with
 * what the game does without them. The build and the tests check the content deeply and stop at the first error; this
 * gathers every missing part in one pass so a new stage sees what is left to write.
 */
export interface Finding {
  /** The part of the pack (a heading in the output). */
  area: string
  /** What is missing and what to add (required), or what is left out and what the game does instead (optional). */
  message: string
}

export interface PackReport {
  required: Finding[]
  optional: Finding[]
}

export interface PackInput {
  /** The repository root and the stage pack folder under it (`STAGE_DIR`). */
  root: string
  stageDir: string
  /** Each part is `undefined` with its load error in `loadErrors` when the file is missing or broken. */
  stage?: StageConfig
  notes?: StageNotes
  effects?: StageEffects
  loadErrors?: readonly Finding[]
}

const message = (e: unknown): string =>
  e instanceof Error ? e.message : String(e)

/** The Japanese note fonts of the pack (the characters of `fonts/note-chars.txt` must all be in both). */
const NOTE_FONTS = [
  'public/fonts/note-zen-kurenaido.woff2',
  'public/fonts/note-yomogi.woff2',
] as const

/** Every Japanese string of a value: the `ja` of each `{ ja, en }` pair anywhere inside it. */
const jaTextsIn = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(jaTextsIn)
    : value && typeof value === 'object'
      ? [
          ...(typeof (value as { ja?: unknown }).ja === 'string'
            ? [(value as { ja: string }).ja]
            : []),
          ...Object.values(value).flatMap(jaTextsIn),
        ]
      : []

/** The files every pack has: path under the pack folder -> what to add. */
const REQUIRED_FILES: readonly (readonly [string, string])[] = [
  [
    'stage.config.ts',
    'the stage settings: copy starter/stage.config.ts and fill it in (docs/stage-pack/stage-config.md)',
  ],
  [
    'anomalies.yaml',
    'the anomaly ledger: at least one image anomaly per camera (docs/engine/anomaly-ledger.md)',
  ],
  [
    'notes.ts',
    "the investigation note's wording: `export { DEFAULT_STAGE_NOTES as notes } from '../src/data/defaultStageNotes.ts'` is enough for a stage with no story",
  ],
  [
    'effects.ts',
    'the effect registrations: `export const effects: StageEffects = {}` is enough to start',
  ],
  ['effects.css', 'the stage CSS for its effects (may hold only a comment)'],
  [
    'fonts/note-chars.txt',
    'the list of characters of the note fonts: `STAGE_DIR=<dir> npm run build:note-chars`',
  ],
  [
    'public/fonts/note-zen-kurenaido.woff2',
    'the Japanese note font: `STAGE_DIR=<dir> uv run --script scripts/build-note-fonts.py build <source fonts>` (docs/stage-pack/stage-pack.md)',
  ],
  [
    'public/fonts/note-yomogi.woff2',
    'the Japanese note font: `STAGE_DIR=<dir> uv run --script scripts/build-note-fonts.py build <source fonts>` (docs/stage-pack/stage-pack.md)',
  ],
  [
    'dialogue/flags.yaml',
    'the flags (at least one: `flags: { veteran: { foundTotal: 1 } }` does for a stage with no story)',
  ],
  ...DIALOGUE_FILES.map(
    f =>
      [
        `dialogue/${f}.yaml`,
        `the "${f}" conversations (docs/engine/dialogue-ledger.md; \`dialogues: []\` where a stage has none)`,
      ] as const
  ),
]

const readYaml = (path: string): unknown =>
  parseYaml(readFileSync(path, 'utf8'))

export const inspectStagePack = (input: PackInput): PackReport => {
  const { root, stageDir, stage, notes, effects } = input
  const required: Finding[] = [...(input.loadErrors ?? [])]
  const optional: Finding[] = []
  const inPack = (path: string) => join(root, stageDir, path)
  const have = (path: string) => existsSync(inPack(path))
  const needFile = (area: string, path: string, what: string) => {
    if (!have(path))
      required.push({
        area,
        message: `${stageDir}/${path} is missing: add ${what}`,
      })
  }

  // 1. the files every pack has
  for (const [path, what] of REQUIRED_FILES) needFile('files', path, what)

  // 2. the pictures the settings name
  if (stage) {
    const pictures: [string, string][] = [
      ...stage.cameras.map((c): [string, string] => [
        c.image,
        `the base photo of camera ${c.id} (${c.width}x${c.height} px, WebP) or correct cameras[${c.id - 1}].image`,
      ]),
      [stage.title.logo, 'the title screen photo (title.logo)'],
      [
        stage.modelPlate.image,
        'the plate at the cabinet foot (modelPlate.image)',
      ],
      ...Object.entries(stage.icons).map(([k, p]): [string, string] => [
        p,
        `the icon \`icons.${k}\``,
      ]),
    ]
    if (stage.story) {
      pictures.push([
        stage.story.final.endingCamera.image,
        "the true ending's picture (story.final.endingCamera.image)",
      ])
      for (const s of [...stage.story.steps, stage.story.final])
        pictures.push([
          s.sketch,
          `the sketch of the person "${s.flag}" (story sketch)`,
        ])
    }
    for (const [url, what] of pictures) {
      const rel = `public${url}`
      if (!have(rel) && !existsSync(join(root, `public${url}`)))
        required.push({
          area: 'pictures',
          message: `${stageDir}/${rel} is missing: add ${what}`,
        })
    }
    // the photos: the real size must be the one the settings give, and 3:4 (the monitor's glass; stage-config.md)
    // (the ending picture has no size in the settings: only its real shape is checked)
    const photos: [string, number | null, number | null, string][] =
      stage.cameras.map(c => [
        c.image,
        c.width,
        c.height,
        `cameras[${c.id - 1}]`,
      ])
    if (stage.story)
      photos.push([
        stage.story.final.endingCamera.image,
        null,
        null,
        'story.final.endingCamera',
      ])
    for (const [url, width, height, where] of photos) {
      const file = have(`public${url}`)
        ? inPack(`public${url}`)
        : join(root, `public${url}`)
      if (!existsSync(file)) continue // reported above
      if (width !== null && height !== null && !isPhotoAspect(width, height))
        required.push({
          area: 'photos',
          message: `${where} says ${width}x${height}, which is not 3:4 (width / height must be 0.75, within 0.002): the monitor's glass is 3:4, so use 3:4 photos (e.g. 675x900 or 676x900) and write their real size`,
        })
      try {
        const real = webpSizeOf(readFileSync(file), `${stageDir}/public${url}`)
        if (
          width !== null &&
          height !== null &&
          (real.width !== width || real.height !== height)
        )
          required.push({
            area: 'photos',
            message: `${stageDir}/public${url} is ${real.width}x${real.height} px but ${where} says ${width}x${height}: write the photo's real size in ${stageDir}/stage.config.ts (width / height), or replace the photo`,
          })
        else if (!isPhotoAspect(real.width, real.height))
          required.push({
            area: 'photos',
            message: `${stageDir}/public${url} (${where}) is ${real.width}x${real.height} px, which is not 3:4: replace it with a 3:4 photo (e.g. 675x900 or 676x900)`,
          })
      } catch (e) {
        required.push({ area: 'photos', message: message(e) })
      }
    }
    if (stage.title.openingMovie && !have(`public${stage.title.openingMovie}`))
      required.push({
        area: 'pictures',
        message: `${stageDir}/public${stage.title.openingMovie} is missing: add the opening movie, or remove title.openingMovie`,
      })
    if (!stage.title.openingMovie)
      optional.push({
        area: 'opening movie',
        message:
          'none (title.openingMovie): the title goes straight to the game without a first-play movie',
      })
  }

  // 3. the ledger
  let records: LedgerRecord[] = []
  if (have('anomalies.yaml')) {
    try {
      records = parseLedgerRecords(
        readLedgerYaml(root, undefined, `${stageDir}/anomalies.yaml`)
      )
    } catch (e) {
      required.push({
        area: 'anomaly ledger',
        message: `cannot be read: ${message(e)}`,
      })
    }
  }
  const produced = records.filter(isGameRecord)
  if (stage && records.length > 0) {
    for (const c of stage.cameras)
      if (!produced.some(r => r.cameraId === c.id))
        required.push({
          area: 'anomaly ledger',
          message: `camera ${c.id} has no produced image anomaly: add an entry with camera_id: 'CAM0${c.id}' (and its overlay) to ${stageDir}/anomalies.yaml`,
        })
  }
  for (const r of produced) {
    if (
      r.overlay &&
      !existsSync(join(root, stageDir, r.overlay.replace(/^stage\//, '')))
    )
      required.push({
        area: 'anomaly ledger',
        message: `${r.id}: the overlay ${r.overlay} is missing: put the image in ${stageDir}/overlays/ or fix the entry`,
      })
  }
  // an overlay is a patch laid on its camera's photo: its position and size must stay inside the photo, and the
  // ledger's dimensions must be the overlay file's real size
  if (stage)
    for (const r of produced) {
      const camera = stage.cameras.find(c => c.id === r.cameraId)
      if (!camera || !r.origin || !r.size) continue
      const { x, y } = r.origin
      const { w, h } = r.size
      if (x < 0 || y < 0 || x + w > camera.width || y + h > camera.height)
        required.push({
          area: 'overlays',
          message: `${r.id}: overlay_origin (${x},${y}) with dimensions ${w}x${h} reaches outside the photo of camera ${camera.id} (${camera.width}x${camera.height}): it must satisfy x >= 0, y >= 0, x + width <= ${camera.width} and y + height <= ${camera.height} in ${stageDir}/anomalies.yaml`,
        })
      if (r.overlay) {
        const file = join(root, stageDir, r.overlay.replace(/^stage\//, ''))
        if (existsSync(file))
          try {
            const real = webpSizeOf(readFileSync(file), r.overlay)
            if (real.width !== w || real.height !== h)
              required.push({
                area: 'overlays',
                message: `${r.id}: the overlay ${r.overlay} is ${real.width}x${real.height} px but dimensions says ${w}x${h} in ${stageDir}/anomalies.yaml: write the overlay's real size, or replace the image`,
              })
          } catch (e) {
            required.push({ area: 'overlays', message: message(e) })
          }
      }
    }
  for (const r of records)
    if (r.memoImage && !have(`public/note-sketches/${r.memoImage}`))
      required.push({
        area: 'anomaly ledger',
        message: `${r.id}: memo_image ${r.memoImage} is missing from ${stageDir}/public/note-sketches/`,
      })

  // 4. the dialogue
  let dialogue: DialogueLedger | undefined
  const dialogueFiles = ['flags', ...DIALOGUE_FILES]
  if (
    stage &&
    records.length > 0 &&
    dialogueFiles.every(f => have(`dialogue/${f}.yaml`))
  ) {
    try {
      const parsed = {
        flags: readYaml(inPack('dialogue/flags.yaml')),
      } as Parameters<typeof parseDialogueLedger>[0]
      for (const f of DIALOGUE_FILES)
        parsed[f] = readYaml(inPack(`dialogue/${f}.yaml`)) as never
      dialogue = parseDialogueLedger(
        parsed,
        new Set(records.map(r => r.id)),
        stage.dialogue.speakers
      )
    } catch (e) {
      const why = inPackFolder(message(e), stageDir)
      required.push({
        area: 'dialogue',
        message: `cannot be read: ${why}${
          /is not in .*anomalies\.yaml/.test(why)
            ? ` (the conversations name anomaly ids: when you replace the starter's anomalies, rewrite ${stageDir}/dialogue/spawn-hints.yaml and anomaly-lines.yaml for your own ids too)`
            : ''
        }`,
      })
    }
  }
  if (stage && dialogue) {
    for (const s of dialogueCountShortfalls(
      dialogue.entries,
      stage.dialogue.minCounts,
      stage.story !== null
    ))
      required.push({
        area: 'dialogue',
        message: `too few conversations - ${s}: add conversations to ${stageDir}/dialogue/ or lower dialogue.minCounts`,
      })
    const hints = new Map<string, number>()
    for (const e of dialogue.entries)
      if (e.kind === 'spawn-hint')
        hints.set(e.when.anomaly, (hints.get(e.when.anomaly) ?? 0) + 1)
    for (const r of produced)
      if ((hints.get(r.id) ?? 0) < stage.dialogue.minSpawnHints)
        required.push({
          area: 'dialogue',
          message: `${r.id} has ${hints.get(r.id) ?? 0} spawn hint(s), ${stage.dialogue.minSpawnHints} needed: add \`spawn-hint-${r.id}-NN\` conversations to ${stageDir}/dialogue/spawn-hints.yaml (the place only, never what it is)`,
        })
    const noEn = dialogue.entries.flatMap(e =>
      e.lines.filter(l => l.en === undefined)
    ).length
    if (noEn > 0)
      optional.push({
        area: 'English subtitles',
        message: `${noEn} dialogue line(s) have no \`en\`: they stay Japanese in an English environment (npm run check:subtitle-en lists them)`,
      })
    const lined = new Set(
      dialogue.entries.flatMap(e =>
        e.kind === 'anomaly-line' ? [e.when.anomaly] : []
      )
    )
    const without = produced.filter(r => !lined.has(r.id)).length
    if (without > 0)
      optional.push({
        area: 'dialogue',
        message: `${without} image anomaly(ies) have no conversation of their own in anomaly-lines.yaml: a wrong report about them gets the common false-report lines`,
      })
  }

  // 5. the note wording
  if (stage && notes) {
    try {
      checkStageNotes(notes, stage.story)
    } catch (e) {
      required.push({
        area: 'notes',
        message: inPackFolder(message(e), stageDir),
      })
    }
    if (
      stage.story === null &&
      Object.keys(notes.stages).length === 2 &&
      Object.values(notes.stages).every(s => s.lines.length <= 1)
    )
      optional.push({
        area: 'notes',
        message:
          "the note wording is the engine's template (one line per stage): the investigation note has little to say until you write your own in notes.ts",
      })
  }
  if (stage && stage.story === null)
    optional.push({
      area: 'story',
      message:
        'none (story: null): every night ends at dawn or a withdraw; no people to find, no ending (docs/stage-pack/stage-pack.md "物語を足す")',
    })

  // 6. the effects: what the registry leaves out
  if (stage && effects && have('anomalies.yaml') && records.length > 0) {
    try {
      const registry = mergeEffects(ENGINE_EFFECTS, effects)
      const engineIds = engineIdsIn(readYaml(join(root, ENGINE_LEDGER_PATH)))
      checkEffectsAgainstLedger(registry, records, id => engineIds.has(id))
      for (const [id, why] of Object.entries(registry.withoutMaterial))
        optional.push({
          area: 'engine effects left out',
          message: `${id}: ${inPackFolder(why, stageDir)}`,
        })
      if (registry.voices.length === 0)
        optional.push({
          area: 'voices',
          message:
            'no voice registered: the engine\'s voice anomalies (whispers, announcements) are not drawn (docs/stage-pack/stage-config.md "声素材")',
        })
      const missing = [
        ...Object.values(registry.figures).map(f => f.url),
        ...Object.values(registry.flicker).map(p => p.url),
      ].filter(
        u => !have(`public${u}`) && !existsSync(join(root, `public${u}`))
      )
      for (const u of missing)
        required.push({
          area: 'effects',
          message: `${stageDir}/public${u} is missing: a file named in ${stageDir}/effects.ts`,
        })
    } catch (e) {
      required.push({
        area: 'effects',
        message: inPackFolder(message(e), stageDir),
      })
    }
  }
  // 7. the note fonts: the character list must cover the wording, and the fonts must cover the list. Both go stale when
  // the wording or a ledger `memo` changes and `build:note-chars` / the font build are not run again, in that order.
  if (have('fonts/note-chars.txt')) {
    const listed = new Set(
      [...readFileSync(inPack('fonts/note-chars.txt'), 'utf8')].filter(
        c => c !== '\n'
      )
    )
    if (notes && records.length > 0) {
      const wanted = new Set<string>()
      for (const text of [
        ...jaTextsIn(notes),
        ...records.flatMap(r => (r.memo ? [r.memo.ja] : [])),
        notes.fontKeep ?? '',
      ])
        for (const c of text) wanted.add(c)
      const missing = [...wanted].filter(c => !listed.has(c))
      if (missing.length > 0)
        required.push({
          area: 'note fonts',
          message: `${stageDir}/fonts/note-chars.txt is out of date: it lacks ${missing.join('')} (from the note wording or a ledger memo). Run \`STAGE_DIR=${stageDir} npm run build:note-chars\` FIRST, then build the fonts again (docs/stage-pack/stage-pack.md step 7)`,
        })
    }
    for (const font of NOTE_FONTS) {
      if (!have(font)) continue // reported above
      try {
        const hasGlyph = woff2CharTest(readFileSync(inPack(font)))
        const lacking = [...listed].filter(c => !hasGlyph(c.codePointAt(0)!))
        if (lacking.length > 0)
          required.push({
            area: 'note fonts',
            message: `${stageDir}/${font} has no glyph for ${lacking.join('')} (the list ${stageDir}/fonts/note-chars.txt has them): it is out of date, so build the fonts again with the original TTFs, after \`STAGE_DIR=${stageDir} npm run build:note-chars\` (docs/stage-pack/stage-pack.md step 7)`,
          })
      } catch (e) {
        required.push({
          area: 'note fonts',
          message: `${stageDir}/${font} cannot be read as a WOFF2 font: ${message(e)}`,
        })
      }
    }
  }
  if (!have('production/camera-element-inventory.md'))
    optional.push({
      area: 'production',
      message:
        'no camera element inventory (production/camera-element-inventory.md): only the production scripts and the sprite tests of a stage with walking figures read it',
    })
  return { required, optional }
}

const groupLines = (items: Finding[]): string[] => {
  const areas = [...new Set(items.map(i => i.area))]
  return areas.flatMap(a => [
    `  [${a}]`,
    ...items.filter(i => i.area === a).map(i => `    - ${i.message}`),
  ])
}

/** The report as lines for a terminal: required first (they fail), then the optional list. */
export const formatReport = (report: PackReport, stageDir: string): string => {
  const out = [`Stage pack "${stageDir}/"`]
  out.push(
    report.required.length === 0
      ? '  required: nothing missing'
      : `  REQUIRED (${report.required.length} to add; this check fails until they are there):`
  )
  if (report.required.length > 0) out.push(...groupLines(report.required))
  out.push(
    report.optional.length === 0
      ? '  optional: all present'
      : `  optional (${report.optional.length} left out; the game works without them):`
  )
  if (report.optional.length > 0) out.push(...groupLines(report.optional))
  return out.join('\n')
}

/**
 * The message the build stops with when a required part is missing (`vite build` calls it, #501 P9): every missing part
 * in one list, so a new stage does not have to find them one failed build at a time. `undefined` = nothing is missing.
 */
export const requiredShortfallMessage = (
  report: PackReport,
  stageDir: string
): string | undefined =>
  report.required.length === 0
    ? undefined
    : [
        `The stage pack "${stageDir}/" is missing ${report.required.length} required part(s):`,
        ...groupLines(report.required),
        '(npm run check:stage-pack shows this list and the parts that may be left out)',
      ].join('\n')
