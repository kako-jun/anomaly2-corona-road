// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FeedFigure, FlickerPatch } from './FeedSprites'
import type { NonImageEntry } from '../utils/anomalyLedger'
import { pickNonImageEntry, pickSpawn } from '../utils/anomalyData'
import { FEED_GLITCH_KINDS, FEED_GLITCH_LEDGER_ID } from '../utils/feedGlitch'
import {
  FIGURES,
  FLICKER_PATCHES,
  FRAME_ASPECT,
  figureGeometry,
  flickerPlacement,
  isFigureKind,
  photoWidth,
} from '../utils/feedSprites'
import { pickFeedGlitchKind } from '../utils/nonImageEffects'
import { readLedgerYaml } from '../utils/ledgerFiles'

const root = process.cwd()
const inventory = readFileSync(
  join(root, 'stage/production/camera-element-inventory.md'),
  'utf8'
)
const css = readFileSync(join(root, 'src/styles/feedGlitch.css'), 'utf8')
const stageCss = readFileSync(join(root, 'stage/effects.css'), 'utf8')
const ledger = readLedgerYaml(root) as {
  anomalies: {
    id: string
    camera_id?: string
    category: string | string[]
    detail: string
    memo: { ja: string; en: string }
  }[]
}

/** Width and height of a WebP file (VP8X, VP8L or VP8 header). */
const webpSize = (rel: string): { w: number; h: number } => {
  const b = readFileSync(join(root, 'stage/public', rel))
  const kind = b.subarray(12, 16).toString()
  if (kind === 'VP8X')
    return { w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1 }
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21)
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 }
  }
  return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff }
}
const figureKinds = FEED_GLITCH_KINDS.filter(isFigureKind)
const entryOf = (id: string) => ledger.anomalies.find(e => e.id === id)!
const glitch = (id: string, cameraId?: number): NonImageEntry => ({
  id,
  category: 'Camera',
  anomalyType: 'feed_glitch',
  ...(cameraId !== undefined ? { cameraId } : {}),
})

/** The body of `@keyframes <name> { ... }` as [percent, declarations] pairs (a comma list becomes several). */
const keyframes = (name: string): [number, string][] => {
  const start = css.indexOf(`@keyframes ${name} {`)
  expect(start).toBeGreaterThan(-1)
  const end = css.indexOf('\n}\n', start)
  const body = css.slice(start + `@keyframes ${name} {`.length, end)
  const out: [number, string][] = []
  for (const m of body.matchAll(/([\d.%,\s]+)\{([^}]*)\}/g))
    for (const p of m[1].split(','))
      if (p.trim()) out.push([parseFloat(p), m[2]])
  return out.sort((a, b) => a[0] - b[0])
}

describe('walking figures (#461): one ledger entry per camera', () => {
  it('there are 5 people and 3 cats, each on its own camera, never two on one camera', () => {
    expect(figureKinds).toHaveLength(8)
    const cams = figureKinds.map(k => FIGURES[k]!.camera)
    expect(new Set(cams).size).toBe(8)
    expect([...cams].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(figureKinds.filter(k => k.startsWith('fig'))).toHaveLength(5)
    expect(figureKinds.filter(k => k.startsWith('cat'))).toHaveLength(3)
  })

  it('each kind draws one ledger entry that carries that camera_id, no gaps in the numbering', () => {
    for (const k of figureKinds) {
      const e = entryOf(FEED_GLITCH_LEDGER_ID[k])
      expect(e, k).toBeDefined()
      expect(e.camera_id).toBe(`CAM0${FIGURES[k]!.camera}`)
      expect(e.detail).toContain(`CAM0${FIGURES[k]!.camera}`)
      const cats = [e.category].flat()
      expect(cats[0]).toBe('camera')
      expect(cats[1]).toBe(k.startsWith('cat') ? 'object' : 'person')
    }
    const ids = ledger.anomalies
      .filter(e => e.id.startsWith('RT-FEED-'))
      .map(e => Number(e.id.slice(8)))
    for (let n = 1; n <= Math.max(...ids); n++)
      expect(ids, `RT-FEED-${n}`).toContain(n)
  })

  it('the ledger lists RT-FEED-29 to 36 in numeric order', () => {
    const order = ledger.anomalies
      .map(e => e.id)
      .filter(id => /^RT-FEED-(29|3[0-6])$/.test(id))
    expect(order).toEqual([
      'RT-FEED-29',
      ...[30, 31, 32, 33, 34, 35, 36].map(n => `RT-FEED-${n}`),
    ])
  })

  it('the memos of the eight differ (ja and en), and the sheets exist', () => {
    const ja = figureKinds.map(k => entryOf(FEED_GLITCH_LEDGER_ID[k]).memo.ja)
    const en = figureKinds.map(k => entryOf(FEED_GLITCH_LEDGER_ID[k]).memo.en)
    expect(new Set(ja).size).toBe(8)
    expect(new Set(en).size).toBe(8)
    for (const k of figureKinds) {
      const file = readFileSync(join(root, 'stage/public', FIGURES[k]!.url))
      expect(file.subarray(0, 4).toString()).toBe('RIFF')
    }
  })

  it('feet stay above the two-line subtitles (they start near 73 % of the glass) and inside the frame', () => {
    for (const k of figureKinds) {
      const g = figureGeometry(k, FIGURES[k]!.camera)!
      expect(g.footY).toBeLessThanOrEqual(72)
      expect(g.top).toBeGreaterThanOrEqual(0)
      expect(g.top + g.height).toBeCloseTo(g.footY)
      expect(g.width).toBeCloseTo(g.height * g.ratio * FRAME_ASPECT)
    }
    // a kind is the figure of its own camera only
    expect(figureGeometry('fig01', 2)).toBeUndefined()
    expect(figureGeometry('cat03', 1)).toBeUndefined()
  })

  it('a cat is smaller than any person', () => {
    const person = Math.min(
      ...figureKinds
        .filter(k => k.startsWith('fig'))
        .map(k => FIGURES[k]!.height)
    )
    for (const k of figureKinds.filter(k => k.startsWith('cat')))
      expect(FIGURES[k]!.height).toBeLessThan(person / 2)
  })

  it('the spawner gives such an entry only its own camera, and only when that camera is free (#418)', () => {
    const e = glitch('RT-FEED-32', 4)
    expect(pickFeedGlitchKind(e)).toBe('fig04')
    expect(
      pickNonImageEntry([e], [3, 4, 5], new Set(), () => 0)?.cameraId
    ).toBe(4)
    // the watched camera is not in the free list, so it does not appear there
    expect(pickNonImageEntry([e], [3, 5], new Set())).toBeNull()
    expect(pickSpawn([], [e], [3, 5], new Set())).toBeNull()
    expect(pickSpawn([], [e], [4], new Set())).toMatchObject({ cameraId: 4 })
    // an entry without a camera is still drawn on any free camera
    expect(
      pickNonImageEntry([glitch('RT-FEED-22')], [3, 5], new Set(), () => 0)
        ?.cameraId
    ).toBe(3)
  })
})

describe('the sprite files match the tables (#461)', () => {
  it('each walk sheet is 4 frames of the stated width / height ratio', () => {
    for (const k of figureKinds) {
      const { w, h } = webpSize(FIGURES[k]!.url)
      expect(w / 4 / h, k).toBeCloseTo(FIGURES[k]!.ratio, 1)
      expect(w % 4, k).toBe(0)
    }
  })
  it('each flicker cut has the stated size', () => {
    for (let c = 1; c <= 8; c++) {
      const { w, h } = webpSize(FLICKER_PATCHES[c].url)
      expect([w, h], `CAM${c}`).toEqual([
        FLICKER_PATCHES[c].w,
        FLICKER_PATCHES[c].h,
      ])
    }
  })
})

describe('FeedFigure drawing', () => {
  it('draws the figure and three after-images with separated class names', () => {
    const { container } = render(<FeedFigure kind="fig01" cameraId={1} />)
    const divs = [...container.querySelectorAll('.fig')]
    expect(divs).toHaveLength(4)
    expect(divs[0].className).toBe('fig fig--fig01')
    for (const d of divs.slice(1)) {
      expect(d.className).toBe('fig fig--fig01 fig--trail')
      expect([...d.classList]).toEqual(['fig', 'fig--fig01', 'fig--trail'])
    }
    expect(
      divs.map(d => (d as HTMLElement).style.getPropertyValue('--n'))
    ).toEqual(['0', '1', '2', '3'])
    expect(container.querySelectorAll('.fig__s')).toHaveLength(4)
  })

  it('draws nothing on a camera that is not the figure’s own, or for another kind', () => {
    expect(
      render(<FeedFigure kind="fig01" cameraId={2} />).container.innerHTML
    ).toBe('')
    expect(
      render(<FeedFigure kind="flicker" cameraId={1} />).container.innerHTML
    ).toBe('')
    expect(
      render(<FeedFigure kind={undefined} cameraId={1} />).container.innerHTML
    ).toBe('')
  })

  it('draws the flicker patch only for the flicker kind', () => {
    const on = render(<FlickerPatch kind="flicker" cameraId={3} />)
    expect(
      on.getByTestId('flicker').querySelector('img')?.getAttribute('src')
    ).toBe(FLICKER_PATCHES[3].url)
    expect(
      render(<FlickerPatch kind="fig01" cameraId={3} />).container.innerHTML
    ).toBe('')
  })
})

describe('the stylesheet (#461)', () => {
  it('the base .fig rule has no specificity, so the after-image and cat rules below it win', () => {
    expect(css).toMatch(/:where\(\.pic, \.loupe__frame\) \.fig \{/)
    // no plain `.pic .fig {` rule (specificity 0,2,0) that would override --a / --bob of the later classes
    expect(css).not.toMatch(/\.pic \.fig \{/)
    expect(css).not.toMatch(/\.loupe__frame \.fig \{/)
    expect(css.indexOf('.fig--trail {')).toBeGreaterThan(
      css.indexOf(':where(.pic, .loupe__frame) .fig {')
    )
    expect(css).toMatch(/\.fig--trail \{[^}]*--a: calc\(0\.55 \/ var\(--n\)\)/)
    // the cats' own bob is the stage's (stage/effects.css, #501 P4), imported right after feedGlitch.css, so it wins
    // over the base rule of the same specificity by order
    expect(stageCss).toMatch(
      /\.fig--cat03,\s*\.fig--cat05,\s*\.fig--cat06 \{\s*--bob: 2px/
    )
    expect(css).not.toMatch(/\.fig--cat/)
    const view = readFileSync(
      join(root, 'src/components/CameraView.tsx'),
      'utf8'
    )
    expect(view.indexOf("import '@stage/effects.css'")).toBeGreaterThan(
      view.indexOf("import '../styles/feedGlitch.css'")
    )
  })

  it('reduced motion stops the walk and hides the after-images', () => {
    const rm = css.slice(
      css.lastIndexOf('@media (prefers-reduced-motion: reduce)')
    )
    expect(rm).toMatch(/\.fig--trail \{\s*display: none;/)
    expect(rm).toMatch(
      /:where\(\.pic, \.loupe__frame\) \.fig \{\s*animation: none;/
    )
    expect(rm).toMatch(/\.fig__s \{\s*animation: none;/)
  })

  it('the figure walks the frame edge to edge: in view 3.2 s of 4.4 s, never gone for more than 0.6 s', () => {
    const k = keyframes('fg-fig-pace')
    const at = (p: number) => k.find(([q]) => q === p)![1]
    expect(at(0)).toMatch(/left: calc\(var\(--w\) \* -1%\)/)
    expect(at(36.36)).toMatch(/left: 100%/)
    expect(at(86.36)).toMatch(/left: calc\(var\(--w\) \* -1%\)/)
    const cycle = 4.4
    const cross = ((36.36 - 0) / 100) * cycle
    const gap = ((50 - 36.36) / 100) * cycle
    expect(cross).toBeCloseTo(1.6, 1)
    expect(gap).toBeLessThanOrEqual(0.62)
    expect((2 * cross) / cycle).toBeGreaterThan(0.72)
  })
})

describe('flickering light (#461)', () => {
  it('has a patch for every camera on a light that exists in the inventory', () => {
    for (let c = 1; c <= 8; c++) {
      const p = FLICKER_PATCHES[c]
      expect(p, `CAM${c}`).toBeDefined()
      expect(p.element.startsWith(`CAM0${c}-E`)).toBe(true)
      const row = inventory
        .split('\n')
        .find(l => l.includes(`| ${p.element} |`))
      expect(row, p.element).toBeDefined()
      expect(row).toMatch(/灯|蛍光|パネル|光/)
      const f = flickerPlacement(c)!
      expect(f.left + f.width).toBeLessThanOrEqual(100.01)
      expect(f.top + f.height).toBeLessThanOrEqual(100.01)
      expect(photoWidth(c)).toBeGreaterThan(600)
      const file = readFileSync(join(root, 'stage/public', p.url))
      expect(file.subarray(0, 4).toString()).toBe('RIFF')
    }
  })

  it('RT-FEED-10 is drawn as flicker on any camera and accepts a near-miss category', () => {
    expect(pickFeedGlitchKind(glitch('RT-FEED-10'))).toBe('flicker')
    expect(entryOf('RT-FEED-10').category).toEqual(['camera', 'environment'])
  })

  it('stays inside the safety limit read from the keyframes: at most 3 dips in any second, never brighter than the photo, steady at the ends', () => {
    const cycle = Number(/fg-flicker ([\d.]+)s/.exec(css)![1])
    const frames = keyframes('fg-flicker').map(
      ([p, d]) => [p, Number(/brightness\(([\d.]+)\)/.exec(d)![1])] as const
    )
    expect(frames[0]).toEqual([0, 1])
    expect(frames[frames.length - 1][1]).toBe(1)
    expect(Math.max(...frames.map(f => f[1]))).toBeLessThanOrEqual(1)
    expect(Math.min(...frames.map(f => f[1]))).toBeGreaterThanOrEqual(0.3)
    // a dip starts where the brightness first falls below 1 after a steady (1) frame
    const starts: number[] = []
    for (let i = 1; i < frames.length; i++)
      if (frames[i - 1][1] === 1 && frames[i][1] < 1)
        starts.push((frames[i - 1][0] / 100) * cycle)
    expect(starts.length).toBeGreaterThan(0)
    for (const s of starts) {
      const inWindow = starts.filter(t => (t - s + cycle) % cycle < 1)
      expect(inWindow.length).toBeLessThanOrEqual(3)
    }
  })
})
