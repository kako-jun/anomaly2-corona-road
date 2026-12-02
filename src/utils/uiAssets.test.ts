import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { stage } from '@stage/stage.config'
import { STAGE_DIR } from './stageDir'
import { fillStageHtml } from './stageHtml'

// the pack's own files are in the selected pack (`STAGE_DIR`, default stage/), not always in stage/
const PACK_PUBLIC = `${STAGE_DIR}/public`

// index.html as the browser gets it: the stage's picture paths filled in
const pageHtml = () => fillStageHtml(readFileSync('index.html', 'utf8'), stage)

describe('cabinet image preloads', () => {
  it('covers every UI image and does not refer to missing files', () => {
    const html = pageHtml()
    const preloaded = [
      ...html.matchAll(
        /<link\s[^>]*data-cabinet-image[^>]*href="\/ui\/([^"]+)"/gs
      ),
    ]
      .map(match => match[1])
      .sort()
    // the cabinet parts are the engine's (public/ui); the stage adds its own (stage/public/ui: the model plate)
    const files = [
      ...readdirSync('public/ui'),
      ...readdirSync(`${PACK_PUBLIC}/ui`),
    ]
      .filter(name => name.endsWith('.webp'))
      .sort()
    expect(preloaded).toEqual(files)
  })
})

describe('title photo (#296)', () => {
  it('is preloaded by index.html', () => {
    expect(pageHtml()).toMatch(
      /<link\s[^>]*rel="preload"[^>]*href="\/images\/logo\.webp"/s
    )
  })
})

describe('investigation note assets (#297)', () => {
  // The sketches are the engine's `unknown*.svg` plus the story's persons (`story.steps[].sketch` and `final.sketch`): each
  // is a file in the engine's public/ or the pack's own public/ (a stage with its own people puts them there). A stage
  // with no story preloads only the two of the engine (#501 P10: the check no longer assumes every SVG of public/note is a person).
  const sketchLinks = () =>
    [
      ...pageHtml().matchAll(
        /<link\s[^>]*data-note-image[^>]*href="([^"]+)"/gs
      ),
    ].map(match => match[1])
  const served = (url: string) =>
    [PACK_PUBLIC, 'public'].some(dir => existsSync(`${dir}${url}`))

  it("preloads exactly the sketches the stage uses (the engine's two and the story's people), and each is a file that is served", () => {
    const people = stage.story
      ? [...stage.story.steps, stage.story.final].map(p => p.sketch)
      : []
    const preloaded = sketchLinks()
    expect([...preloaded].sort()).toEqual(
      ['/note/unknown-last.svg', '/note/unknown.svg', ...people].sort()
    )
    expect(preloaded.filter(url => !served(url))).toEqual([])
  })

  it('preloads both note fonts', () => {
    const html = readFileSync('index.html', 'utf8')
    for (const f of ['note-zen-kurenaido', 'note-yomogi'])
      expect(html).toContain(`href="/fonts/${f}.woff2"`)
  })
  it('keeps the UI image budget (800KB, docs/engine/cabinet-design.md) including the note fonts, the title photo and the title notes (both languages)', () => {
    const size = (dir: string): number =>
      readdirSync(dir, { withFileTypes: true }).reduce(
        (n, e) =>
          n +
          (e.isDirectory()
            ? size(`${dir}/${e.name}`)
            : statSync(`${dir}/${e.name}`).size),
        0
      )
    // the Japanese note fonts are the stage's subsets (<pack>/public/fonts/, served at /fonts/, #501 P6)
    const noteFonts = readdirSync(`${PACK_PUBLIC}/fonts`).filter(
      n => n.startsWith('note-') && n.endsWith('.woff2')
    )
    expect(noteFonts.sort()).toEqual([
      'note-yomogi.woff2',
      'note-zen-kurenaido.woff2',
    ])
    const fonts = noteFonts.reduce(
      (n, f) => n + statSync(`${PACK_PUBLIC}/fonts/${f}`).size,
      0
    )
    expect(
      size('public/ui') +
        size(`${PACK_PUBLIC}/ui`) +
        size('public/note') +
        size('public/title-notes') +
        statSync(`${PACK_PUBLIC}${stage.title.logo}`).size +
        fonts
    ).toBeLessThanOrEqual(800 * 1024)
  })
})

describe('PWA (#388)', () => {
  const config = readFileSync('vite.config.ts', 'utf8')
  it('the page declares the theme colour of the icon rim, equal to the manifest colours', () => {
    expect(readFileSync('index.html', 'utf8')).toContain(
      '<meta name="theme-color" content="#030a04" />'
    )
    expect(config.match(/(theme|background)_color: '#030a04'/g)).toHaveLength(2)
  })
  it("the manifest icons are the stage's and exist in stage/public (any purpose only: no maskable, no SVG)", () => {
    for (const path of [stage.icons.pwa192, stage.icons.pwa512])
      expect(statSync(`${PACK_PUBLIC}${path}`).size).toBeGreaterThan(0)
    expect(config).toContain('src: stage.icons.pwa192')
    expect(config).toContain('src: stage.icons.pwa512')
    expect(config.match(/purpose: 'any'/g)).toHaveLength(2)
    expect(config).not.toMatch(/maskable|src: '[^']*\.svg'/)
  })
  it('the camera pictures are not precached (runtime cache only); the shell is', () => {
    expect(config).toContain("handler: 'StaleWhileRevalidate'")
    expect(config).not.toMatch(/globPatterns[\s\S]*'images\/\*/)
    expect(config).toContain("navigateFallback: '/index.html'")
  })
})
