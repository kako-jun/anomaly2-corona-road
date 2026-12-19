import { describe, expect, it, vi } from 'vitest'
import {
  BEZEL,
  GRAIN,
  SHARE_URL,
  SHARE_WIDTH,
  composeShareImage,
  coverRect,
  cssGradientLine,
  hashSeed,
  makeRng,
  noiseGrain,
  overlayRect,
  scanlines,
  SHARE_FILE_NAME,
  shareHashtags,
  shareMessage,
  shareLayout,
  shareMethod,
  shareText,
} from './shareImage'

describe('shareLayout', () => {
  it('keeps the frame picture aspect and puts the glass where the opening is', () => {
    const l = shareLayout(BEZEL.w)
    expect(l.height).toBe(BEZEL.h)
    expect(l.glass).toEqual({
      x: BEZEL.open.l - BEZEL.pad,
      y: BEZEL.open.t - BEZEL.pad,
      w: BEZEL.open.r - BEZEL.open.l + 2 * BEZEL.pad,
      h: BEZEL.open.b - BEZEL.open.t + 2 * BEZEL.pad,
    })
    const half = shareLayout(BEZEL.w / 2)
    expect(half.glass.x).toBeCloseTo(l.glass.x / 2)
    expect(half.glass.h).toBeCloseTo(l.glass.h / 2)
  })
  it('the default width is a phone-friendly size, glass inside the picture', () => {
    const l = shareLayout()
    expect(l.width).toBe(SHARE_WIDTH)
    expect(l.glass.x + l.glass.w).toBeLessThan(l.width)
    expect(l.glass.y + l.glass.h).toBeLessThan(l.height)
  })
})

describe('coverRect', () => {
  const box = { x: 10, y: 20, w: 100, h: 200 }
  it('fills the box and crops the long side, centred', () => {
    // a 3:4 photo into a narrower box: height decides, the sides are cut
    const r = coverRect(300, 400, box)
    expect(r.h).toBeCloseTo(200)
    expect(r.w).toBeCloseTo(150)
    expect(r.x).toBeCloseTo(10 - 25)
    expect(r.y).toBeCloseTo(20)
  })
  it('a wider box is decided by the width', () => {
    const r = coverRect(300, 400, { x: 0, y: 0, w: 300, h: 300 })
    expect(r.w).toBeCloseTo(300)
    expect(r.h).toBeCloseTo(400)
    expect(r.y).toBeCloseTo(-50)
  })
  it('the glass of the frame is narrower than a 3:4 photo (the sides are cropped, as in the game)', () => {
    const g = shareLayout().glass
    const r = coverRect(675, 900, g)
    expect(r.h).toBeCloseTo(g.h)
    expect(r.w).toBeGreaterThan(g.w)
  })
})

describe('overlayRect', () => {
  it('places the overlay in base-photo pixels, scaled to the drawn photo', () => {
    const photo = { x: 100, y: 50, w: 300, h: 400 }
    const r = overlayRect(
      { origin: { x: 150, y: 450 }, size: { w: 75, h: 90 } },
      675,
      900,
      photo
    )
    expect(r).toEqual({
      x: 100 + (150 / 675) * 300,
      y: 50 + 200,
      w: 33.33333333333333,
      h: 40,
    })
  })
  it('is null until the photo size is known', () => {
    expect(
      overlayRect({ origin: { x: 0, y: 0 }, size: { w: 1, h: 1 } }, 0, 900, {
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      })
    ).toBeNull()
  })
})

describe('scanlines', () => {
  const glass = { x: 5, y: 10, w: 441, h: 30 }
  it('are one 1/3 period dark line per period, scaled from the desktop glass', () => {
    const lines = scanlines(glass)
    expect(lines).toHaveLength(10)
    expect(lines[0]).toEqual({ y: 10, h: 1 })
    expect(lines[1].y).toBeCloseTo(13)
    expect(scanlines({ ...glass, w: 882 })[0].h).toBeCloseTo(2)
  })
  it('never leave the glass', () => {
    for (const l of scanlines(glass)) {
      expect(l.y).toBeGreaterThanOrEqual(glass.y)
      expect(l.y + l.h).toBeLessThanOrEqual(glass.y + glass.h + 1e-9)
    }
  })
})

describe('cssGradientLine', () => {
  const box = { x: 0, y: 0, w: 200, h: 100 }
  it('180deg runs top to bottom, 90deg left to right', () => {
    const d = cssGradientLine(box, 180)
    expect(d.x0).toBeCloseTo(100)
    expect(d.y0).toBeCloseTo(0)
    expect(d.x1).toBeCloseTo(100)
    expect(d.y1).toBeCloseTo(100)
    const r = cssGradientLine(box, 90)
    expect(r.x0).toBeCloseTo(0)
    expect(r.x1).toBeCloseTo(200)
    expect(r.y0).toBeCloseTo(50)
  })
  it('a diagonal line is symmetric about the centre', () => {
    const d = cssGradientLine(box, 112)
    expect((d.x0 + d.x1) / 2).toBeCloseTo(100)
    expect((d.y0 + d.y1) / 2).toBeCloseTo(50)
  })
})

describe('noise', () => {
  it('the same seed gives the same grain, another seed another', () => {
    const a = noiseGrain(4, 4, makeRng(hashSeed('RT-A')))
    const b = noiseGrain(4, 4, makeRng(hashSeed('RT-A')))
    const c = noiseGrain(4, 4, makeRng(hashSeed('RT-B')))
    expect([...a]).toEqual([...b])
    expect([...a]).not.toEqual([...c])
  })
  it('is opaque grey', () => {
    const d = noiseGrain(GRAIN.w, 2, makeRng(1))
    for (let i = 0; i < d.length; i += 4) {
      expect(d[i]).toBe(d[i + 1])
      expect(d[i]).toBe(d[i + 2])
      expect(d[i + 3]).toBe(255)
    }
  })
  it('the generator stays in [0, 1)', () => {
    const r = makeRng(42)
    for (let i = 0; i < 1000; i++) {
      const v = r()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})

describe('wording and file', () => {
  it('is one short sentence in the chosen language, with no hashtag or device info in the sentence itself', () => {
    for (const lang of ['ja', 'en'] as const) {
      const t = shareText(lang)
      expect(t.length).toBeGreaterThan(10)
      expect(t.length).toBeLessThan(80)
      expect(t).not.toMatch(/#|http|Android|iPhone|Windows/)
    }
    expect(shareText('en')).toMatch(/^[\x20-\x7e²]+$/)
    expect(shareText('ja')).not.toBe(shareText('en'))
    expect(SHARE_URL).toMatch(/^https:\/\//)
  })
  it('has a hashtag line in the chosen language, on its own line', () => {
    expect(shareHashtags('ja')).toBe('#コロナロード #異変')
    expect(shareHashtags('en')).toBe('#CoronaRoad #horrorgame')
    for (const lang of ['ja', 'en'] as const) {
      expect(shareHashtags(lang)).not.toMatch(/\n|http/)
    }
  })
  it('names the file without the anomaly id (the id ends in what the anomaly is)', () => {
    expect(SHARE_FILE_NAME).toBe('corona-road.jpg')
    expect(SHARE_FILE_NAME).not.toMatch(/AR-|RT-|\d{2}/i)
  })
  it('puts the hashtag line between the sentence and the URL, the URL once, at the end', () => {
    for (const lang of ['ja', 'en'] as const) {
      const m = shareMessage(lang)
      expect(m).toBe(`${shareText(lang)}\n${shareHashtags(lang)}\n${SHARE_URL}`)
      expect(m.startsWith(shareText(lang))).toBe(true)
      expect(m.endsWith(SHARE_URL)).toBe(true)
      expect(m.split(SHARE_URL)).toHaveLength(2)
    }
    expect(shareMessage('ja')).toBe(
      '夜勤のモニターに、おかしなものが映っていた。Anomaly²: Corona Road\n#コロナロード #異変\nhttps://anomaly2.llll-ll.com/'
    )
    expect(shareMessage('en')).toBe(
      'Something was wrong on the night-shift monitors. Anomaly²: Corona Road\n#CoronaRoad #horrorgame\nhttps://anomaly2.llll-ll.com/'
    )
  })
})

describe('shareMethod', () => {
  const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' })
  it('shares when the browser can share this file', () => {
    expect(
      shareMethod({ share: vi.fn(), canShare: (): boolean => true }, file)
    ).toBe('share')
  })
  it.each([
    ['no navigator', undefined],
    ['no share', { canShare: (): boolean => true }],
    ['no canShare', { share: vi.fn() }],
    ['canShare says no', { share: vi.fn(), canShare: (): boolean => false }],
  ])('downloads (%s)', (_n, nav) => {
    expect(shareMethod(nav, file)).toBe('download')
  })
})

/** A canvas that records what is drawn, in order. */
const recorder = () => {
  const calls: string[] = []
  const texts: string[] = []
  const handler =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push(
        name === 'drawImage'
          ? `drawImage:${(args[0] as { tag?: string }).tag ?? 'canvas'}`
          : name
      )
      if (name === 'fillText') texts.push(String(args[0]))
      return undefined
    }
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => {
      if (k === 'createImageData')
        return (w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
        })
      if (k === 'measureText') return () => ({ width: 30 })
      if (k === 'createRadialGradient' || k === 'createLinearGradient')
        return () => ({ addColorStop: handler('addColorStop') })
      if (k in t) return t[k]
      return handler(k)
    },
    set: (t, k: string, v) => {
      t[k] = v
      return true
    },
  })
  const create = (w: number, h: number) =>
    ({
      width: w,
      height: h,
      getContext: () => ctx,
    }) as unknown as HTMLCanvasElement
  return { calls, texts, create }
}

describe('composeShareImage', () => {
  const src = (overlay = true) => ({
    bezel: { tag: 'bezel' } as unknown as CanvasImageSource,
    photo: { tag: 'photo' } as unknown as CanvasImageSource,
    photoW: 675,
    photoH: 900,
    ...(overlay
      ? {
          overlay: {
            image: { tag: 'overlay' } as unknown as CanvasImageSource,
            origin: { x: 10, y: 10 },
            size: { w: 50, h: 50 },
          },
        }
      : {}),
    cameraLabel: '03',
    seed: 7,
  })
  it('draws the photo, then the overlay, then the frame last', () => {
    const r = recorder()
    const c = composeShareImage(src(), r.create)
    expect(c).not.toBeNull()
    const images = r.calls.filter(x => x.startsWith('drawImage:'))
    const photo = images.indexOf('drawImage:photo')
    const overlay = images.indexOf('drawImage:overlay')
    expect(photo).toBeGreaterThanOrEqual(0)
    expect(overlay).toBeGreaterThan(photo)
    expect(images[images.length - 1]).toBe('drawImage:bezel')
    expect(r.calls[r.calls.length - 1]).toBe('drawImage:bezel')
  })
  it('has the size of the frame at the share width', () => {
    const r = recorder()
    const c = composeShareImage(src(), r.create)
    const l = shareLayout()
    expect([c?.width, c?.height]).toEqual([l.width, l.height])
  })
  it('writes only the on-screen display: no category, no answer', () => {
    const r = recorder()
    composeShareImage(src(), r.create)
    expect(r.texts).toEqual(['CAM 03', 'REC'])
  })
  it('does not draw a stroke around the changed part (no red frame)', () => {
    const r = recorder()
    composeShareImage(src(), r.create)
    expect(r.calls).not.toContain('strokeRect')
    expect(r.calls).not.toContain('stroke')
  })
  it('works without an overlay and with a canvas that has no 2d context', () => {
    const r = recorder()
    expect(composeShareImage(src(false), r.create)).not.toBeNull()
    const none = () =>
      ({
        width: 1,
        height: 1,
        getContext: () => null,
      }) as unknown as HTMLCanvasElement
    expect(composeShareImage(src(), none)).toBeNull()
  })
})
