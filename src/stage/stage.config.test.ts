import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stage } from '@stage/stage.config'
import { fillStageHtml } from '../utils/stageHtml'
import { STAGE_DIR } from '../utils/stageDir'
import type { StageConfig } from '../types/stage'

const ROOT = process.cwd()
/** The pictures the settings name are the stage's own: they live in stage/public/ (served at the same URL). */
const publicFile = (urlPath: string) =>
  resolve(ROOT, STAGE_DIR, 'public', `.${urlPath}`)

/** Width and height of a WebP file, read from its header (lossy VP8, lossless VP8L or extended VP8X). */
const webpSize = (path: string): { width: number; height: number } => {
  const b = readFileSync(path)
  if (
    b.toString('ascii', 0, 4) !== 'RIFF' ||
    b.toString('ascii', 8, 12) !== 'WEBP'
  )
    throw new Error(`${path}: not a WebP file`)
  const chunk = b.toString('ascii', 12, 16)
  if (chunk === 'VP8 ')
    return {
      width: b.readUInt16LE(26) & 0x3fff,
      height: b.readUInt16LE(28) & 0x3fff,
    }
  if (chunk === 'VP8L') {
    const n = b.readUInt32LE(21)
    return { width: (n & 0x3fff) + 1, height: ((n >>> 14) & 0x3fff) + 1 }
  }
  if (chunk === 'VP8X')
    return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 }
  throw new Error(`${path}: unknown WebP chunk "${chunk}"`)
}

/** Every string in the settings, with its path ("title.full"), so an empty one is named in the failure. */
const strings = (value: unknown, path = ''): [string, string][] =>
  typeof value === 'string'
    ? [[path, value]]
    : value && typeof value === 'object'
      ? Object.entries(value).flatMap(([k, v]) =>
          strings(v, path ? `${path}.${k}` : k)
        )
      : []

describe('stage settings (stage/stage.config.ts, docs/stage-pack/stage-config.md)', () => {
  it('has every required item, none of them empty', () => {
    expect(Object.keys(stage).sort()).toEqual([
      'cameras',
      'dialogue',
      'icons',
      'modelPlate',
      'save',
      'share',
      'site',
      'slug',
      'story',
      'title',
    ])
    const empty = strings(stage)
      .filter(([, v]) => v.trim() === '')
      .map(([k]) => k)
    expect(empty).toEqual([])
    expect(stage.slug).toMatch(/^[a-z0-9-]+$/)
    expect(stage.site.url).toMatch(/^https:\/\/.+\/$/)
    expect(new URL(stage.site.url).hostname).toBe(
      stage.site.visitCounter.hostname
    )
  })

  it('has exactly eight cameras, numbered 1 to 8 in order, with distinct names and photos', () => {
    expect(stage.cameras.map(c => c.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(new Set(stage.cameras.map(c => c.name)).size).toBe(8)
    expect(new Set(stage.cameras.map(c => c.image)).size).toBe(8)
  })

  it.each(stage.cameras)(
    'camera $id: the photo exists under stage/public/ and has the size the settings give (3:4)',
    camera => {
      const file = publicFile(camera.image)
      expect(
        existsSync(file),
        `${camera.image} not found in stage/public/`
      ).toBe(true)
      expect(webpSize(file)).toEqual({
        width: camera.width,
        height: camera.height,
      })
      // the monitor's glass is 3:4: a photo of another shape would be cut or letterboxed
      expect(Math.abs(camera.width / camera.height - 3 / 4)).toBeLessThan(0.002)
    }
  )

  it('the ending camera is not one of the eight and its picture exists, as large as a camera photo (a stage with a story)', () => {
    const story = (stage as StageConfig).story
    if (story === null) return
    const { endingCamera } = story.final
    expect(stage.cameras.map(c => c.id)).not.toContain(endingCamera.id)
    expect(stage.cameras.map(c => c.name)).not.toContain(endingCamera.name)
    const file = publicFile(endingCamera.image)
    expect(existsSync(file), `${endingCamera.image} not found`).toBe(true)
    const size = webpSize(file)
    expect(stage.cameras.map(c => `${c.width}x${c.height}`)).toContain(
      `${size.width}x${size.height}`
    )
  })

  it('the title photo and the model plate exist under stage/public/', () => {
    for (const path of [stage.title.logo, stage.modelPlate.image])
      expect(existsSync(publicFile(path)), `${path} not found`).toBe(true)
  })

  it('the five icons exist under stage/public/ in the size and format index.html and the manifest state', () => {
    const pngSize = (path: string) => {
      const b = readFileSync(path)
      expect(b.subarray(1, 4).toString('ascii'), path).toBe('PNG')
      return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
    }
    const { icons } = stage
    expect(Object.keys(icons).sort()).toEqual([
      'appleTouch',
      'favicon16',
      'favicon32',
      'pwa192',
      'pwa512',
    ])
    expect(new Set(Object.values(icons)).size).toBe(5)
    for (const [path, size] of [
      [icons.favicon32, 32],
      [icons.favicon16, 16],
      [icons.appleTouch, 180],
    ] as const) {
      expect(path).toMatch(/^\/[\w./-]+\.png$/)
      expect(existsSync(publicFile(path)), `${path} not found`).toBe(true)
      expect(pngSize(publicFile(path)), path).toEqual({
        width: size,
        height: size,
      })
    }
    for (const [path, size] of [
      [icons.pwa192, 192],
      [icons.pwa512, 512],
    ] as const) {
      expect(path).toMatch(/^\/[\w./-]+\.webp$/)
      expect(existsSync(publicFile(path)), `${path} not found`).toBe(true)
      expect(webpSize(publicFile(path)), path).toEqual({
        width: size,
        height: size,
      })
    }
  })

  it('the save keys are three different keys', () => {
    const keys = Object.values(stage.save)
    expect(new Set(keys).size).toBe(3)
  })

  it('the model plate numbers are digits and the swapped one differs from the printed one', () => {
    expect(stage.modelPlate.model).toMatch(/^\d+$/)
    expect(stage.modelPlate.swappedModel).toMatch(/^\d+$/)
    expect(stage.modelPlate.swappedModel).not.toBe(stage.modelPlate.model)
  })

  it('the shared file is a JPEG name that gives no anomaly away, and the sentences differ by language', () => {
    expect(stage.share.fileName).toMatch(/^[a-z0-9-]+\.jpg$/)
    expect(stage.share.text.ja).not.toBe(stage.share.text.en)
  })

  it('the hashtag lines are space-separated hashtags and differ by language', () => {
    for (const tags of [stage.share.hashtags.ja, stage.share.hashtags.en])
      expect(tags).toMatch(/^#\S+( #\S+)*$/)
    expect(stage.share.hashtags.ja).not.toBe(stage.share.hashtags.en)
  })
})

describe('the stage name is written only in the stage settings', () => {
  it('index.html takes its title from the settings (%STAGE_TITLE%) and preloads the title photo', () => {
    const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8')
    expect(html).toContain('<title>%STAGE_TITLE%</title>')
    // the title photo and the model plate come from the settings too (%STAGE_LOGO%, %STAGE_MODEL_PLATE%)
    const page = fillStageHtml(html, stage as StageConfig)
    expect(page).toContain(`href="${stage.title.logo}"`)
    // iOS takes the home-screen name from this meta: the short name, as in the manifest
    expect(page).toContain(
      `<meta name="apple-mobile-web-app-title" content="${stage.title.short}" />`
    )
    expect(page).toContain(`href="${stage.modelPlate.image}"`)
    expect(html).not.toContain(stage.title.logo)
    expect(html).not.toContain(stage.modelPlate.image)
  })

  it('index.html takes the icons from the settings (%STAGE_ICON_*%) and writes no icon path itself', () => {
    const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8')
    expect(html).toContain(
      '<link rel="icon" type="image/png" sizes="32x32" href="%STAGE_ICON_32%" />'
    )
    expect(html).toContain(
      '<link rel="icon" type="image/png" sizes="16x16" href="%STAGE_ICON_16%" />'
    )
    expect(html).toContain(
      '<link rel="apple-touch-icon" href="%STAGE_ICON_APPLE%" />'
    )
    for (const path of Object.values(stage.icons))
      expect(html).not.toContain(path)
    // every placeholder of the page is one the build fills in
    const config = readFileSync(resolve(ROOT, 'vite.config.ts'), 'utf8')
    const placeholders = [...new Set(html.match(/%STAGE_[A-Z0-9_]+%/g))]
    expect(placeholders.sort()).toEqual([
      '%STAGE_ICON_16%',
      '%STAGE_ICON_32%',
      '%STAGE_ICON_APPLE%',
      '%STAGE_LOGO%',
      '%STAGE_MODEL_PLATE%',
      '%STAGE_SHORT_TITLE%',
      '%STAGE_STORY_SKETCHES%',
      '%STAGE_TITLE%',
    ])
    // every placeholder is filled in by fillStageHtml (src/utils/stageHtml.ts), which vite.config.ts calls
    const filler = readFileSync(resolve(ROOT, 'src/utils/stageHtml.ts'), 'utf8')
    for (const p of placeholders) expect(filler).toContain(p)
    expect(config).toContain('fillStageHtml(html, stage)')
  })

  it('vite.config.ts reads the PWA names and the precached title photo from the settings', () => {
    const config = readFileSync(resolve(ROOT, 'vite.config.ts'), 'utf8')
    expect(config).toContain('name: stage.title.full')
    expect(config).toContain('short_name: stage.title.short')
    const filler = readFileSync(resolve(ROOT, 'src/utils/stageHtml.ts'), 'utf8')
    expect(filler).toContain(".replaceAll('%STAGE_TITLE%', () =>")
    expect(filler).toContain('escapeHtml(stage.title.full)')
    expect(config).toContain('src: stage.icons.pwa192')
    expect(config).toContain('src: stage.icons.pwa512')
    for (const path of Object.values(stage.icons))
      expect(config).not.toContain(path)
    expect(config).not.toContain(stage.title.short)
  })

  it('the engine and the scripts do not write the save key or the title themselves', () => {
    // Every file under src/ is scanned, except the tests of the stage pack (src/stage/) and tests (they may state the
    // expected values). The note wording is the stage's (stage/notes.ts, #501 P6), so investigationNotes.ts is scanned too.
    const skip = (f: string) =>
      f.startsWith('src/stage/') || /\.test\.tsx?$/.test(f)
    const walk = (dir: string): string[] =>
      readdirSync(resolve(ROOT, dir), { withFileTypes: true }).flatMap(e => {
        const path = `${dir}/${e.name}`
        return e.isDirectory()
          ? walk(path)
          : /\.(ts|tsx|css)$/.test(e.name)
            ? [path]
            : []
      })
    const files = [
      ...walk('src').filter(f => !skip(f)),
      'scripts/check-note-wrap.py',
      'scripts/check-scroll.py',
      'scripts/check-title.py',
      'scripts/build-prompt-queue.mjs',
    ]
    const found = files.filter(f => {
      const text = readFileSync(resolve(ROOT, f), 'utf8')
      return [
        stage.save.key,
        stage.title.full,
        stage.title.short,
        stage.share.fileName,
        stage.site.visitCounter.id,
      ].some(v => text.includes(v))
    })
    expect(found).toEqual([])
  })
})
