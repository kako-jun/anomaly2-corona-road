import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stage } from '@stage/stage.config'
import { STAGE_DIR } from '../utils/stageDir'
import { effects } from '@stage/effects'
import {
  MEMO_IMAGE_DIR,
  OVERLAY_PATH,
  isGameRecord,
  parseLedgerRecords,
} from '../utils/anomalyLedger'
import { DIALOGUE_FILES } from '../utils/dialogueLedger'
import {
  ICON_PATH,
  STAGE_PUBLIC_DIR,
  listFiles,
  publicCollisions,
} from '../utils/stagePublic'
import { VOICE_IDS } from '../utils/voiceSounds'
import { readLedgerYaml } from '../utils/ledgerFiles'
import type { StageConfig } from '../types/stage'

/**
 * The stage pack (`stage/`, layout in docs/stage-pack/stage-config.md "舞台パックのディレクトリ構成"): what a stage must hold
 * for the game to be complete. The content of each part has its own tests (the settings: stage.config.test.ts, the
 * ledgers: anomalyLedger / dialogueLedger tests); this file only says which parts must be there, and that nothing
 * else lies in the pack unnoticed.
 */
const ROOT = process.cwd()
const inStage = (path: string) => resolve(ROOT, STAGE_DIR, path)
const stagePublic = (path: string) => resolve(ROOT, STAGE_PUBLIC_DIR, path)

/** Every string of the settings that is a URL path ("/images/cam1.webp"). */
const settingPaths = (value: unknown): string[] =>
  typeof value === 'string'
    ? value.startsWith('/')
      ? [value]
      : []
    : value && typeof value === 'object'
      ? Object.values(value).flatMap(settingPaths)
      : []

/** The code names the URL as a whole string literal ('url', "url" or `url`), not as the tail of a longer path. */
const isQuoted = (code: string, url: string) =>
  ["'", '"', '`'].some(q => code.includes(`${q}${url}${q}`))

const records = parseLedgerRecords(readLedgerYaml(ROOT))

describe('stage pack: the required parts are there', () => {
  it('has the settings, the anomaly ledger and every dialogue file', () => {
    const required = [
      'stage.config.ts',
      'anomalies.yaml',
      'dialogue/flags.yaml',
      ...DIALOGUE_FILES.map(f => `dialogue/${f}.yaml`),
    ]
    expect(required.filter(f => !existsSync(inStage(f)))).toEqual([])
  })

  it('has the note wording, the generated font character list and the two Japanese note fonts (#501 P6)', () => {
    const required = [
      'notes.ts',
      'fonts/note-chars.txt',
      'public/fonts/note-zen-kurenaido.woff2',
      'public/fonts/note-yomogi.woff2',
    ]
    expect(required.filter(f => !existsSync(inStage(f)))).toEqual([])
  })

  it('has the eight camera photos, the ending picture, the title photo, the model plate and the five icons in stage/public/', () => {
    const urls = [
      ...stage.cameras.map(c => c.image),
      // the true ending's picture, only on a stage with a story
      ...((stage as StageConfig).story
        ? [(stage as StageConfig).story!.final.endingCamera.image]
        : []),
      stage.title.logo,
      stage.modelPlate.image,
      ...Object.values(stage.icons),
    ]
    expect(Object.values(stage.icons)).toHaveLength(5)
    expect(Object.values(stage.icons).filter(u => !ICON_PATH.test(u))).toEqual(
      []
    )
    expect(stage.cameras).toHaveLength(8)
    expect(
      urls.filter(u => !existsSync(stagePublic(u.replace(/^\//, ''))))
    ).toEqual([])
  })

  it('has the opening movie in stage/public/ when the settings name one (optional)', () => {
    const movie = (stage as StageConfig).title.openingMovie
    if (movie)
      expect(existsSync(stagePublic(movie.replace(/^\//, ''))), movie).toBe(
        true
      )
  })

  it('has at least one produced image anomaly on every camera', () => {
    const cameras = new Set(records.filter(isGameRecord).map(r => r.cameraId))
    expect(
      stage.cameras.filter(c => !cameras.has(c.id)).map(c => c.id)
    ).toEqual([])
  })

  // A stage may have no voice (#501). What it does have must agree: the registrations, the ledger and the files.
  it('every voice the stage registers is a voice of the game and a produced sound of the ledger (voices are optional, #501)', () => {
    const registered = Object.entries(effects.sound ?? {})
      .filter(([, s]) => 'voice' in s)
      .map(([id]) => id)
    expect([...VOICE_IDS]).toEqual(registered)
    const sounds = new Set(
      records
        .filter(
          r =>
            r.kind === 'non_image' &&
            r.status === 'produced' &&
            r.anomalyType === 'sound'
        )
        .map(r => r.id)
    )
    expect(registered.filter(id => !sounds.has(id))).toEqual([])
  })

  it('stage/public/audio/ holds exactly the files of the voices, so no voice drops out unnoticed (#501)', () => {
    expect(listFiles(stagePublic('audio'))).toEqual(
      [...VOICE_IDS]
        .flatMap(id => ['m4a', 'ogg'].map(ext => `${id.toLowerCase()}.${ext}`))
        .sort()
    )
  })
})

describe('stage pack: nothing unknown lies in it', () => {
  it('stage/dialogue/ holds only the ledger files', () => {
    expect(listFiles(inStage('dialogue'))).toEqual(
      ['flags', ...DIALOGUE_FILES].map(f => `${f}.yaml`).sort()
    )
  })

  it('every picture under stage/overlays/ is the overlay of a ledger entry', () => {
    const named = new Set(records.flatMap(r => (r.overlay ? [r.overlay] : [])))
    const files = listFiles(inStage('overlays'))
      .filter(f => f !== 'README.md')
      .map(f => `stage/overlays/${f}`)
    expect(files.filter(f => !OVERLAY_PATH.test(f))).toEqual([])
    expect(files.filter(f => !named.has(f))).toEqual([])
  })

  it('the top of the pack is the documented layout (production/ is optional: material for making the stage, never read by the game)', () => {
    const top = new Set(listFiles(inStage('')).map(f => f.split('/')[0]))
    top.delete('production')
    expect([...top].sort()).toEqual([
      'anomalies.yaml',
      'dialogue',
      'effects.css',
      'effects.ts',
      'fonts',
      'notes.ts',
      'overlays',
      'public',
      'stage.config.ts',
    ])
  })

  // With a real duplicate this test is never reached: vitest loads vite.config.ts, whose stage-public plugin refuses the
  // duplicate at start-up (`assertNoPublicCollisions`, tested on made-up folders in stagePublic.test.ts), so the run
  // fails before any test. It stays as the statement of the rule and for a runner that does not load the plugin.
  it('no file of stage/public/ is also in public/ (they are served from the same root)', () => {
    expect(
      publicCollisions(resolve(ROOT, 'public'), resolve(ROOT, STAGE_PUBLIC_DIR))
    ).toEqual([])
  })

  it('every file of stage/public/ is used: named by the settings, the ledger, a voice id, or a path written in the code', () => {
    // What counts as a use (docs/stage-pack/stage-config.md): a path of the stage settings; a `memo_image` of the ledger; the two
    // files of a voice id; a picture of the stage's effect registrations (stage/effects.ts); a URL written as it is in
    // index.html or a non-test source file under src/. A file reached only through a URL built at run time would be
    // reported here: add its rule above rather than leave the file unchecked.
    const used = new Set<string>([
      ...settingPaths(stage),
      // the pictures the stage registers for its effects (walking figures, light cuts; stage/effects.ts, #501 P4)
      ...settingPaths(effects),
    ])
    for (const r of records)
      if (r.memoImage) used.add(`/${MEMO_IMAGE_DIR}/${r.memoImage}`)
    for (const id of VOICE_IDS)
      for (const ext of ['ogg', 'm4a'])
        used.add(`/audio/${id.toLowerCase()}.${ext}`)
    const code = [
      'index.html',
      ...listFiles(resolve(ROOT, 'src'))
        .filter(f => /\.(ts|tsx|css)$/.test(f) && !/\.test\.tsx?$/.test(f))
        .map(f => `src/${f}`),
    ]
      .map(f => readFileSync(resolve(ROOT, f), 'utf8'))
      .join('\n')
    const unused = listFiles(resolve(ROOT, STAGE_PUBLIC_DIR))
      .map(f => `/${f}`)
      .filter(url => !used.has(url) && !isQuoted(code, url))
    expect(unused).toEqual([])
  })
})
