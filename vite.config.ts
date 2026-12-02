import {
  cpSync,
  createReadStream,
  existsSync,
  readFileSync,
  statSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Plugin } from 'vite'
import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { parse as parseYaml } from 'yaml'
import {
  checkMemoFlags,
  isGameRecord,
  isNonImageGameRecord,
  MEMO_IMAGE_DIR,
  parseLedgerRecords,
  toLedgerEntry,
  toNonImageEntry,
} from './src/utils/anomalyLedger'
import {
  DIALOGUE_FILES,
  checkDialogueRules,
  checkFlagStories,
  dialogueCountShortfalls,
  parseDialogueLedger,
} from './src/utils/dialogueLedger'
import {
  STAGE_PUBLIC_DIR,
  byteRange,
  contentTypeOf,
  assertIconPaths,
  assertNoPublicCollisions,
  stagePublicFile,
  isServedByStagePublic,
} from './src/utils/stagePublic'
import { STAGE_DIR, inPackFolder } from './src/utils/stageDir'
import { fillStageHtml } from './src/utils/stageHtml'
import type { StageConfig } from './src/types/stage'
import type { StageNotes } from './src/types/notes'
import type { StageEffects } from './src/types/effects'
import { checkLedgerAgainstStage, checkStory } from './src/utils/storyConfig'
import { checkStageNotes } from './src/utils/stageNotes'
import {
  inspectStagePack,
  requiredShortfallMessage,
} from './src/utils/stagePackCheck'
import {
  ENGINE_LEDGER_PATH,
  STAGE_LEDGER_PATH,
  engineIdsIn,
  readLedgerYaml,
} from './src/utils/ledgerFiles'
import {
  checkEffectsAgainstLedger,
  mergeEffects,
  missingEffectFiles,
  tableOf,
} from './src/utils/effectRegistry'
import { ENGINE_EFFECTS } from './src/engine/effects'
import { STAGE_BOUND_TESTS } from './src/test/stageBoundTests'

// The stage pack the build reads (`STAGE_DIR`, default `stage/`; src/utils/stageDir.ts). Its settings, note wording and
// effects are plain data files, loaded here by Node itself (type stripping) because the game reaches the same files
// through the `@stage/` alias below, which this config cannot use.
const STAGE_ROOT = resolve(__dirname, STAGE_DIR)
const loadStageModule = async <T>(file: string): Promise<T> => {
  const path = resolve(STAGE_ROOT, file)
  // an absolute path on POSIX (vitest resolves it through its module graph, so the tests' vi.mock of the stage files applies), a file URL on Windows
  return (await import(
    /* @vite-ignore */ process.platform === 'win32'
      ? pathToFileURL(path).href
      : path
  )) as T
}
const stage = (await loadStageModule<{ stage: StageConfig }>('stage.config.ts'))
  .stage
const notesModule = await loadStageModule<{ notes: StageNotes }>('notes.ts')
/** Read at each use, not once: a stage's notes may be a getter (the tests swap them). */
const notes = (): StageNotes => notesModule.notes
const { effects: stageEffects } = await loadStageModule<{
  effects: StageEffects
}>('effects.ts')
/** The merged effect registry the build checks against the ledger (the game's own copy is src/utils/effectTable.ts). */
const EFFECTS = mergeEffects(ENGINE_EFFECTS, stageEffects)

/**
 * An error of a build check names the pack's files by the real folder (`my-game/dialogue/...`, not the logical `stage/`).
 * The message is rewritten in place so the error keeps its type and stack.
 */
const inPackError = (e: unknown): never => {
  if (e instanceof Error) e.message = inPackFolder(e.message, STAGE_DIR)
  throw e
}

/** The stage's story as the checks read it (`null` = a stage with no story). */
const storyOf = () => stage.story

// The ledger is two files merged into one list (#501 P4, src/utils/ledgerFiles.ts): the engine's RT-* and the stage's.
const LEDGER_PATHS = [ENGINE_LEDGER_PATH, STAGE_LEDGER_PATH].map(p =>
  resolve(__dirname, p)
)
const watchLedger = (addWatchFile: (path: string) => void) =>
  LEDGER_PATHS.forEach(p => addWatchFile(p))
/** The merged ledger, parsed and validated (an entry of either file that is broken fails the build and is named). */
const parseLedger = () => parseLedgerRecords(readLedgerYaml(__dirname))
const FLAGS_PATH = resolve(STAGE_ROOT, 'dialogue/flags.yaml')
const VIRTUAL_ID = 'virtual:anomalies'
const RESOLVED_ID = '\0' + VIRTUAL_ID

/**
 * Parse the ledger and check it against stage/dialogue/flags.yaml (`unlock.flag` #77, story persons), the stage's
 * gated group and the stage's memo flags (`memoFlags` of stage/notes.ts).
 */
const readLedgerRecords = (addWatchFile: (path: string) => void) => {
  watchLedger(addWatchFile)
  addWatchFile(FLAGS_PATH)
  const records = parseLedger()
  const flags = (
    parseYaml(readFileSync(FLAGS_PATH, 'utf8')) as {
      flags?: Record<string, unknown>
    } | null
  )?.flags
  // Also: every `group` must be the stage's gated group (`story.gated` in stage/stage.config.ts).
  checkLedgerAgainstStage(records, new Set(Object.keys(flags ?? {})), storyOf())
  checkMemoFlags(records, Object.keys(notes().memoFlags))
  return records
}

/**
 * Exposes the anomaly ledger (the merged stage/anomalies.yaml + src/engine/anomalies.yaml) to the game as
 * `virtual:anomalies`, trimmed to the fields the game needs and limited to kind=image, status=produced
 * entries (planned / non_image ones are validated but not handed to the game). A broken entry anywhere
 * in the ledger fails the build and the message names the entry.
 */
const anomalyLedgerPlugin = (): Plugin => ({
  name: 'anomaly-ledger',
  resolveId(id) {
    return id === VIRTUAL_ID ? RESOLVED_ID : undefined
  },
  load(id) {
    if (id !== RESOLVED_ID) return undefined
    try {
      const records = readLedgerRecords(p => this.addWatchFile(p))
      // A memo scribble (#325) must exist for every entry that names one, planned or not: it is added by a file + a ledger line.
      for (const r of records) {
        if (
          r.memoImage &&
          !existsSync(
            resolve(__dirname, STAGE_PUBLIC_DIR, MEMO_IMAGE_DIR, r.memoImage)
          )
        ) {
          throw new Error(
            `anomalies.yaml entry "${r.id}": memo_image file not found: ${STAGE_PUBLIC_DIR}/${MEMO_IMAGE_DIR}/${r.memoImage}`
          )
        }
      }
      const entries = records.filter(isGameRecord).map(toLedgerEntry)
      for (const e of entries) {
        // the ledger writes an overlay as `stage/overlays/...` whatever the pack's folder is called
        if (
          !existsSync(resolve(STAGE_ROOT, e.overlay.replace(/^stage\//, '')))
        ) {
          throw new Error(
            `anomalies.yaml entry "${e.id}": overlay file not found: ${e.overlay}`
          )
        }
      }
      return `export default ${JSON.stringify(entries)}`
    } catch (e) {
      return inPackError(e)
    }
  },
})

const NON_IMAGE_VIRTUAL_ID = 'virtual:non-image-anomalies'
const NON_IMAGE_RESOLVED_ID = '\0' + NON_IMAGE_VIRTUAL_ID

/**
 * The non-image side of the ledger for the game (#77): kind=non_image, status=produced entries only (planned ones are
 * validated but not handed over). The effect registry (src/engine/effects.ts + stage/effects.ts, #501 P4) is checked
 * against it here: every registered id is an entry of the right type, a walking figure stands on its entry's camera,
 * every produced non-image entry of the stage has an effect, and every file the registry names exists. An engine entry
 * without an effect (a material slot the stage did not fill) is handed over as is and simply never drawn.
 */
const nonImageLedgerPlugin = (): Plugin => ({
  name: 'non-image-ledger',
  resolveId(id) {
    return id === NON_IMAGE_VIRTUAL_ID ? NON_IMAGE_RESOLVED_ID : undefined
  },
  load(id) {
    if (id !== NON_IMAGE_RESOLVED_ID) return undefined
    try {
      const records = readLedgerRecords(p => this.addWatchFile(p))
      const engineIds = engineIdsIn(
        parseYaml(readFileSync(resolve(__dirname, ENGINE_LEDGER_PATH), 'utf8'))
      )
      checkEffectsAgainstLedger(EFFECTS, records, id => engineIds.has(id))
      const missing = missingEffectFiles(EFFECTS, publicFileExists)
      if (missing.length > 0)
        throw new Error(
          `${STAGE_DIR}/effects.ts / src/engine/effects.ts: file not found in ${STAGE_DIR}/public/ or public/: ${missing.join(', ')}`
        )
      return `export default ${JSON.stringify(records.filter(isNonImageGameRecord).map(toNonImageEntry))}`
    } catch (e) {
      return inPackError(e)
    }
  },
})

const DIALOGUE_DIR = resolve(STAGE_ROOT, 'dialogue')
const DIALOGUE_VIRTUAL_ID = 'virtual:dialogue'
const DIALOGUE_RESOLVED_ID = '\0' + DIALOGUE_VIRTUAL_ID

/**
 * Exposes the dialogue ledger (stage/dialogue/*.yaml, the single source of truth) to the game as
 * `virtual:dialogue`. A broken entry fails the build and the message names the file and the id.
 * Anomaly ids come from the anomaly ledger, so a line cannot point at a missing anomaly.
 */
const dialogueLedgerPlugin = (): Plugin => ({
  name: 'dialogue-ledger',
  resolveId(id) {
    return id === DIALOGUE_VIRTUAL_ID ? DIALOGUE_RESOLVED_ID : undefined
  },
  load(id) {
    if (id !== DIALOGUE_RESOLVED_ID) return undefined
    try {
      watchLedger(p => this.addWatchFile(p))
      const read = (name: string) => {
        const path = resolve(DIALOGUE_DIR, `${name}.yaml`)
        this.addWatchFile(path)
        return parseYaml(readFileSync(path, 'utf8'))
      }
      const records = parseLedger()
      const anomalyIds = new Set(records.map(e => e.id))
      // The stage's rules (`dialogue` of stage/stage.config.ts): who may speak and the least count per condition.
      checkDialogueRules(stage.dialogue)
      const parsed = { flags: read('flags') } as Parameters<
        typeof parseDialogueLedger
      >[0]
      for (const file of DIALOGUE_FILES) parsed[file] = read(file)
      const dialogue = parseDialogueLedger(
        parsed,
        anomalyIds,
        stage.dialogue.speakers
      )
      // A story person's picture stays until its conversation ends (#430): that conversation must exist and be playable.
      checkFlagStories(
        records.flatMap(r => (r.storyFlag ? [r.storyFlag] : [])),
        dialogue,
        'a story person flag'
      )
      // The stage's story (stage/stage.config.ts) must agree with the flags, the persons and the conversations.
      const story = storyOf()
      checkStory(story, dialogue, records, {
        cameraIds: stage.cameras.map(c => c.id),
        fileExists: publicFileExists,
        // what the game may draw: a produced image entry, or a produced non-image one the registry has an effect for
        isDrawable: r =>
          isGameRecord(r) ||
          (isNonImageGameRecord(r) && tableOf(EFFECTS, r.id) !== undefined),
      })
      // Too few conversations for a condition (#428): the same lines would come round too often.
      const short = dialogueCountShortfalls(
        dialogue.entries,
        stage.dialogue.minCounts,
        story !== null
      )
      if (short.length > 0)
        throw new Error(
          `${STAGE_DIR}/dialogue/: too few conversations: ${short.join('; ')}`
        )
      return `export default ${JSON.stringify(dialogue)}`
    } catch (e) {
      return inPackError(e)
    }
  },
})

// A malformed icon path fails here, before it is put into index.html, the manifest and the precache list.
assertIconPaths(stage.icons)

/**
 * The stage's note wording (stage/notes.ts, #501 P6) must agree with its story: one wording per story stage, no
 * stage it does not have, every `knownFrom` a stage, the final person's line and the ending exactly when there is a
 * story. Once per start (build, dev server, vitest), like the stage-public check.
 */
const stageNotesPlugin = (): Plugin => ({
  name: 'stage-notes',
  buildStart() {
    try {
      checkStageNotes(notes(), storyOf())
    } catch (e) {
      inPackError(e)
    }
  },
})

/**
 * index.html carries no stage name and no icon path: `%STAGE_TITLE%` becomes the title of the stage settings and
 * `%STAGE_ICON_*%` the icons (`icons` of the settings), `%STAGE_LOGO%` the title picture (`title.logo`) and
 * `%STAGE_MODEL_PLATE%` the plate at the cabinet's foot (`modelPlate.image`), in dev and build.
 */
const stageHtmlPlugin = (): Plugin => ({
  name: 'stage-html',
  transformIndexHtml: {
    order: 'pre',
    handler: html => fillStageHtml(html, stage),
  },
})

/**
 * A build fails, with every required part of the pack named at once, when one is missing (the photos, the settings'
 * pictures, the files every pack has: the same list as `npm run check:stage-pack`, #501 P9). Without this a missing
 * photo would build and show a broken picture in the game.
 */
const stagePackPlugin = (): Plugin => ({
  name: 'stage-pack',
  apply: 'build',
  buildStart() {
    const message = requiredShortfallMessage(
      inspectStagePack({
        root: __dirname,
        stageDir: STAGE_DIR,
        stage,
        notes: notes(),
        effects: stageEffects,
      }),
      STAGE_DIR
    )
    if (message) this.error(message)
  },
})

const ENGINE_PUBLIC = resolve(__dirname, 'public')
const STAGE_PUBLIC = resolve(__dirname, STAGE_PUBLIC_DIR)
/** A URL path ("/images/cam1.webp") is served: the file is in stage/public/ or public/. */
function publicFileExists(urlPath: string): boolean {
  return [STAGE_PUBLIC, ENGINE_PUBLIC].some(dir =>
    existsSync(resolve(dir, `.${urlPath}`))
  )
}

/**
 * The stage's public files (stage/public/, docs/stage-pack/stage-config.md) are laid over the engine's public/ at the same
 * root, so their URLs are the ones they would have in public/: the dev server serves them, and the build copies them
 * into the output before the service worker lists its files. A path that exists in both folders fails the build.
 */
const stagePublicPlugin = (): Plugin => {
  let outDir = ''
  return {
    name: 'stage-public',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
      // The note fonts are in stage/public/, which this plugin lays over public/: Vite does not know that folder, so
      // it would warn that their url() in the CSS did not resolve. The URL is meant to stay as written.
      // Only warnOnce of Vite's own logger is wrapped, so logLevel and clearScreen (config and CLI) keep working.
      const { logger } = config
      const warnOnce = logger.warnOnce
      logger.warnOnce = (msg, options) => {
        if (!isServedByStagePublic(msg, STAGE_PUBLIC)) warnOnce(msg, options)
      }
    },
    // Once per start (build, dev server, vitest): a file added to both folders while the dev server runs is not noticed until the next start.
    buildStart() {
      assertNoPublicCollisions(ENGINE_PUBLIC, STAGE_PUBLIC)
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file =
          req.method === 'GET' || req.method === 'HEAD'
            ? stagePublicFile(STAGE_PUBLIC, req.url ?? '')
            : undefined
        if (!file) return next()
        const { size } = statSync(file)
        const range = byteRange(req.headers.range, size)
        res.setHeader('Accept-Ranges', 'bytes')
        if (range === 'unsatisfiable') {
          res.statusCode = 416
          res.setHeader('Content-Range', `bytes */${size}`)
          return res.end()
        }
        res.setHeader('Content-Type', contentTypeOf(file))
        res.setHeader('Cache-Control', 'no-cache')
        if (range) {
          res.statusCode = 206
          res.setHeader(
            'Content-Range',
            `bytes ${range.start}-${range.end}/${size}`
          )
        }
        res.setHeader(
          'Content-Length',
          range ? range.end - range.start + 1 : size
        )
        if (req.method === 'HEAD') return res.end()
        // a file that goes away or cannot be read while it is sent: end the response instead of crashing the server
        createReadStream(file, range)
          .on('error', () => res.destroy())
          .pipe(res)
      })
    },
    // writeBundle runs after Vite has copied public/ and before the PWA plugin lists the output (closeBundle).
    writeBundle() {
      if (existsSync(STAGE_PUBLIC))
        cpSync(STAGE_PUBLIC, outDir, { recursive: true })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  resolve: {
    // `@stage/...` in the game's source is the stage pack folder (`STAGE_DIR`); tsconfig.json's `paths` says `stage/` for the type check.
    alias: { '@stage': STAGE_ROOT },
  },
  // Match the other apps: version is the build date in Japan, independent of the builder's timezone.
  define: {
    __BUILD_DATE__: JSON.stringify(
      new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10)
    ),
  },
  plugins: [
    react(),
    stagePackPlugin(),
    stageHtmlPlugin(),
    stagePublicPlugin(),
    stageNotesPlugin(),
    anomalyLedgerPlugin(),
    nonImageLedgerPlugin(),
    dialogueLedgerPlugin(),
    VitePWA({
      // The new version waits; src/utils/swUpdate.ts applies it at the title (#388).
      registerType: 'prompt',
      injectRegister: false,
      // The plugin injects the manifest link into index.html at build; the icons are in stage/public/ and are precached by the `stage.icons` entries of globPatterns below.
      includeManifestIcons: false,
      manifest: {
        // The names are the stage's (stage/stage.config.ts).
        name: stage.title.full,
        short_name: stage.title.short,
        id: '/',
        start_url: '/',
        scope: '/',
        // Real full screen where the platform allows (Android Chrome); every other platform falls back to standalone.
        display: 'fullscreen',
        // Redundant with `display: 'fullscreen'` for the fallback order, kept to state the intent: fullscreen first, then standalone.
        display_override: ['fullscreen', 'standalone'],
        theme_color: '#030a04',
        background_color: '#030a04',
        icons: [
          {
            src: stage.icons.pwa192,
            sizes: '192x192',
            type: 'image/webp',
            purpose: 'any',
          },
          {
            src: stage.icons.pwa512,
            sizes: '512x512',
            type: 'image/webp',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        // Offline = the app shell only: HTML, JS, CSS, fonts and the UI parts (cabinet, notes, title). The camera
        // and overlay pictures (stage/public/images and the bundled overlays, several MB) are not precached; they are
        // cached as they are played (below).
        globPatterns: [
          '**/*.{html,js,css}',
          'fonts/*.woff2',
          'ui/*.webp',
          'note/*.svg',
          'title-notes/*',
          // the title photo (`title.logo` of the stage settings)
          stage.title.logo.replace(/^\//, ''),
          // the icons of the work (`icons` of the stage settings)
          ...Object.values(stage.icons).map(path => path.replace(/^\//, '')),
        ],
        globIgnores: ['**/*.map'],
        maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
        // The host rewrites every path to /index.html (public/_redirects); the worker does the same offline.
        navigateFallback: '/index.html',
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) =>
              request.destination === 'image' &&
              url.origin === self.location.origin,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'game-images',
              cacheableResponse: { statuses: [200] },
              // A picture replaced under the same name is refreshed in the background; ~13MB of pictures fit well inside 700 entries / 30 days.
              expiration: { maxEntries: 700, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
        ],
      },
    }),
  ],
  base: '/',
  server: {
    port: 3000,
    open: true,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    // STAGE_TESTS=engine leaves out the tests that read the default pack's own data (src/test/stageBoundTests.ts)
    exclude: [
      ...configDefaults.exclude,
      ...(process.env.STAGE_TESTS === 'engine' ? STAGE_BOUND_TESTS : []),
    ],
    setupFiles: ['src/test/setup.ts'],
    restoreMocks: true,
    css: false,
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
})
