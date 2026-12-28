// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeAnomaly, makeCameras } from '../test/factories'
import { CameraView, REVEAL_MIN_MS, REVEAL_TIMEOUT_MS } from './CameraView'

vi.mock('./NoiseCanvas', () => ({ NoiseCanvas: () => null }))
vi.mock('./GlitchCanvas', () => ({
  GlitchCanvas: ({ kind }: { kind: string }) => (
    <canvas data-testid="glitch-canvas" data-kind={kind} />
  ),
}))

const cams = makeCameras(8)

/** Fake image decode state, keyed by src: the base photos' natural sizes once "loaded". */
let sizes: Record<string, { w: number; h: number }>
let loaded: Set<string>
const protoDescriptors: Record<string, PropertyDescriptor | undefined> = {}

const srcOf = (img: HTMLImageElement) => img.getAttribute('src') ?? ''

beforeEach(() => {
  sizes = {
    '/images/cam1.webp': { w: 100, h: 200 },
    '/images/cam2.webp': { w: 400, h: 300 },
  }
  loaded = new Set()
  for (const key of ['complete', 'naturalWidth', 'naturalHeight']) {
    protoDescriptors[key] = Object.getOwnPropertyDescriptor(
      HTMLImageElement.prototype,
      key
    )
  }
  Object.defineProperty(HTMLImageElement.prototype, 'complete', {
    configurable: true,
    get(this: HTMLImageElement) {
      return loaded.has(srcOf(this))
    },
  })
  Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', {
    configurable: true,
    get(this: HTMLImageElement) {
      return loaded.has(srcOf(this)) ? (sizes[srcOf(this)]?.w ?? 0) : 0
    },
  })
  Object.defineProperty(HTMLImageElement.prototype, 'naturalHeight', {
    configurable: true,
    get(this: HTMLImageElement) {
      return loaded.has(srcOf(this)) ? (sizes[srcOf(this)]?.h ?? 0) : 0
    },
  })
})
afterEach(() => {
  for (const [key, d] of Object.entries(protoDescriptors)) {
    if (d) Object.defineProperty(HTMLImageElement.prototype, key, d)
    else
      delete (HTMLImageElement.prototype as unknown as Record<string, unknown>)[
        key
      ]
  }
})

type Props = ComponentProps<typeof CameraView>
const props = (over: Partial<Props> = {}): Props => ({
  camera: cams[0],
  anomalyHere: undefined,
  result: null,
  resultVisible: false,
  subtitle: { text: '', visible: false },
  brightness: 1,
  contrast: 1,
  onEdgeTap: vi.fn(),
  ...over,
})

const anomaly1 = makeAnomaly({
  id: 'x1',
  cameraId: 1,
  overlay: {
    url: '/overlay-x1.webp',
    origin: { x: 10, y: 20 },
    size: { w: 30, h: 40 },
  },
})

const overlayOf = (c: HTMLElement) =>
  c.querySelector('img.overlay') as HTMLImageElement | null
const baseOf = (cam: (typeof cams)[number]) =>
  screen.getByAltText(`${cam.name} — ${cam.location}`) as HTMLImageElement
const finishLoad = (img: HTMLImageElement) => {
  loaded.add(srcOf(img))
  fireEvent.load(img)
}
const frameOf = (c: HTMLElement) =>
  c.querySelector('.pic__frame') as HTMLElement

describe('CameraView subtitle container', () => {
  it('renders .movie-sub inside .glass, the size container its cqw font-size resolves against (#295)', () => {
    const { container } = render(<CameraView {...props()} />)
    const sub = container.querySelector('.movie-sub') as HTMLElement
    expect(sub.closest('.glass')).not.toBeNull()
  })
})

describe('CameraView subtitle phrases (#323)', () => {
  const subOf = (text: string) => {
    const { container } = render(
      <CameraView {...props({ subtitle: { text, visible: true } })} />
    )
    const el = container.querySelector('.movie-sub') as HTMLElement
    const phrases = [...el.querySelectorAll('.seg')].map(s => s.textContent)
    return { el, phrases }
  }

  it('puts each phrase between the full-width spaces in its own .seg', () => {
    const { phrases } = subOf('えっ\u3000私が?\u3000そんなに飲み歩かない')
    expect(phrases).toEqual(['えっ', '私が?', 'そんなに飲み歩かない'])
  })

  it('keeps the text content exactly the original string, spaces included', () => {
    const { el } = subOf('えっ\u3000私が?\u3000そんなに飲み歩かない')
    expect(el.textContent).toBe('えっ\u3000私が?\u3000そんなに飲み歩かない')
  })

  it('keeps consecutive, leading and trailing full-width spaces as text, with no empty .seg', () => {
    for (const text of [
      'あ\u3000\u3000い',
      '\u3000あい',
      'あい\u3000',
      '\u3000\u3000',
    ]) {
      cleanup()
      const { el } = subOf(text)
      expect(el.textContent, JSON.stringify(text)).toBe(text)
      expect(
        [...el.querySelectorAll('.seg')].every(s => s.textContent !== '')
      ).toBe(true)
    }
    cleanup()
    expect(subOf('あ\u3000\u3000い').phrases).toEqual(['あ', 'い'])
  })

  it('makes a text without a full-width space a single .seg', () => {
    const { el, phrases } = subOf('そうですね')
    expect(phrases).toEqual(['そうですね'])
    expect(el.textContent).toBe('そうですね')
  })

  it('renders nothing for an empty subtitle', () => {
    const { el } = subOf('')
    expect(el.querySelector('div')).toBeNull()
    expect(el.textContent).toBe('')
  })
})

describe('CameraView result text (#316)', () => {
  const resultOf = (message: string) => {
    const { container } = render(
      <CameraView
        {...props({
          result: { id: 1, kind: 'wrong', message },
          resultVisible: true,
        })}
      />
    )
    const el = container.querySelector('.osd-result') as HTMLElement
    const words = [...el.querySelectorAll('.w')].map(w => w.textContent)
    return { el, words }
  }

  it('splits a wrong report into word spans, the dash stays with the word before it', () => {
    const { el, words } = resultOf('FALSE REPORT — NO ANOMALY HERE')
    expect(words).toEqual(['FALSE', 'REPORT —', 'NO', 'ANOMALY', 'HERE'])
    expect(el.textContent).toBe('FALSE REPORT — NO ANOMALY HERE')
  })

  it('splits a confirmed report the same way', () => {
    const { el, words } = resultOf('CONFIRMED — Environment')
    expect(words).toEqual(['CONFIRMED —', 'Environment'])
    expect(el.textContent).toBe('CONFIRMED — Environment')
  })

  it('never makes the dash a span of its own', () => {
    const { words } = resultOf('A — B — C')
    expect(words).toEqual(['A —', 'B —', 'C'])
    expect(words).not.toContain('—')
  })

  it('keeps the text unchanged and does not throw on odd input', () => {
    for (const message of [
      '',
      ' ',
      '   ',
      ' lead',
      'trail ',
      '  both  ',
      'one',
      'a  b',
      '— leading dash',
    ]) {
      const { el } = resultOf(message)
      expect(el.textContent, JSON.stringify(message)).toBe(message)
      cleanup()
    }
  })
})

describe('CameraView anomaly overlay', () => {
  it('shows no overlay before the base photo has loaded', () => {
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    expect(overlayOf(container)).toBeNull()
  })

  it('does not set the frame ratio before the base photo has loaded', () => {
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    expect(frameOf(container).style.getPropertyValue('--ratio')).toBe('')
  })

  it('places the overlay at the ledger percentages once the base photo loads', () => {
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    finishLoad(baseOf(cams[0]))
    const o = overlayOf(container)!
    expect(o).not.toBeNull()
    expect(o.style.left).toBe('10%') // 10 / 100
    expect(o.style.top).toBe('10%') // 20 / 200
    expect(o.style.width).toBe('30%') // 30 / 100
    expect(o.style.height).toBe('20%') // 40 / 200
    expect(o.getAttribute('src')).toBe('/overlay-x1.webp')
  })

  it('gives the frame the base photo ratio after loading', () => {
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    finishLoad(baseOf(cams[0]))
    expect(frameOf(container).style.getPropertyValue('--ratio')).toBe(
      '100 / 200'
    )
  })

  it('shows the overlay immediately when the image is already complete (cached)', () => {
    loaded.add('/images/cam1.webp')
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    expect(overlayOf(container)).not.toBeNull()
  })

  it('does not treat a complete image with naturalWidth 0 (broken) as loaded', () => {
    sizes['/images/cam1.webp'] = { w: 0, h: 0 }
    loaded.add('/images/cam1.webp')
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    fireEvent.load(baseOf(cams[0]))
    expect(overlayOf(container)).toBeNull()
  })

  it('is a decorative, non-draggable image in the DOM order base < overlay < glow', () => {
    loaded.add('/images/cam1.webp')
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    const o = overlayOf(container)!
    expect(o).toHaveAttribute('alt', '')
    expect(o).toHaveAttribute('aria-hidden', 'true')
    expect(o).toHaveAttribute('draggable', 'false')
    expect(o).toHaveClass('overlay')
    // base < overlay < glow, and the glow is made of photo AND overlay (#34): otherwise the overlay's spot is darker
    expect(o.previousElementSibling).toBe(baseOf(cams[0]))
    const glow = o.nextElementSibling as HTMLElement
    expect(glow).toHaveClass('glow')
    const [photo, copy, ...rest] = Array.from(glow.querySelectorAll('img'))
    expect(rest).toHaveLength(0)
    expect(photo).toHaveAttribute('src', '/images/cam1.webp')
    expect(copy).toHaveAttribute('src', o.getAttribute('src'))
    expect(copy.getAttribute('style')).toBe(o.getAttribute('style'))
    expect(glow.nextElementSibling).toBeNull()
  })

  it('removes the overlay when the anomaly is resolved', () => {
    loaded.add('/images/cam1.webp')
    const { container, rerender } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    expect(overlayOf(container)).not.toBeNull()
    rerender(<CameraView {...props({ anomalyHere: undefined })} />)
    expect(overlayOf(container)).toBeNull()
  })

  it('shows no overlay when there is no anomaly', () => {
    loaded.add('/images/cam1.webp')
    const { container } = render(<CameraView {...props()} />)
    expect(overlayOf(container)).toBeNull()
  })

  it('does not carry the previous camera size over to the next camera', () => {
    const anomaly2 = makeAnomaly({
      id: 'x2',
      cameraId: 2,
      overlay: {
        url: '/overlay-x2.webp',
        origin: { x: 40, y: 30 },
        size: { w: 80, h: 60 },
      },
    })
    loaded.add('/images/cam1.webp')
    const { container, rerender } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    expect(overlayOf(container)).not.toBeNull()

    // Switch to camera 2 whose photo has not loaded yet: cam 1's size must not be reused.
    rerender(
      <CameraView {...props({ camera: cams[1], anomalyHere: anomaly2 })} />
    )
    expect(overlayOf(container)).toBeNull()
    expect(frameOf(container).style.getPropertyValue('--ratio')).toBe('')

    finishLoad(baseOf(cams[1]))
    const o = overlayOf(container)!
    expect(o.style.left).toBe('10%') // 40 / 400
    expect(o.style.top).toBe('10%') // 30 / 300
    expect(o.style.width).toBe('20%') // 80 / 400
    expect(o.style.height).toBe('20%') // 60 / 300
    expect(frameOf(container).style.getPropertyValue('--ratio')).toBe(
      '400 / 300'
    )
  })

  it('shows the overlay immediately when switching to a cached camera, and back again', () => {
    const anomaly2 = makeAnomaly({ id: 'x2', cameraId: 2 })
    loaded.add('/images/cam1.webp')
    loaded.add('/images/cam2.webp')
    const { container, rerender } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    rerender(
      <CameraView {...props({ camera: cams[1], anomalyHere: anomaly2 })} />
    )
    expect(overlayOf(container)?.getAttribute('src')).toBe(
      anomaly2.overlay?.url
    )
    rerender(
      <CameraView {...props({ camera: cams[0], anomalyHere: anomaly1 })} />
    )
    expect(overlayOf(container)?.getAttribute('src')).toBe('/overlay-x1.webp')
    expect(overlayOf(container)?.style.width).toBe('30%')
  })
})

describe('CameraView reveals photo and overlay together (#1)', () => {
  const held = (c: HTMLElement) =>
    frameOf(c).classList.contains('pic__frame--held')
  const anomaly2 = makeAnomaly({ id: 'x2', cameraId: 2 })
  const advance = async (ms: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  }
  const releases: (() => void)[] = []
  const stubDecode = (impl: () => Promise<void>) =>
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: impl,
    })

  beforeEach(() => {
    vi.useFakeTimers()
    releases.length = 0
  })
  afterEach(() => {
    vi.useRealTimers()
    delete (HTMLImageElement.prototype as unknown as Record<string, unknown>)
      .decode
  })

  it('hides the picture for the same minimum time with or without an image anomaly', async () => {
    loaded.add('/images/cam1.webp')
    const withAnomaly = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    await advance(REVEAL_MIN_MS - 10)
    expect(held(withAnomaly.container)).toBe(true)
    await advance(10)
    expect(held(withAnomaly.container)).toBe(false)
    cleanup()
    const without = render(<CameraView {...props()} />)
    await advance(REVEAL_MIN_MS - 10)
    expect(held(without.container)).toBe(true)
    await advance(10)
    expect(held(without.container)).toBe(false)
  })

  it('shows photo and overlay in one change once both are loaded', async () => {
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    await advance(REVEAL_MIN_MS + 50)
    // photo not loaded: the overlay is not placed yet, so nothing may show
    expect(overlayOf(container)).toBeNull()
    expect(held(container)).toBe(true)
    await act(async () => {
      finishLoad(baseOf(cams[0]))
    })
    await advance(0)
    expect(overlayOf(container)).not.toBeNull()
    expect(held(container)).toBe(false)
  })

  it('waits for the decode of both images on an anomaly camera, past the minimum', async () => {
    stubDecode(() => new Promise<void>(r => releases.push(r)))
    loaded.add('/images/cam1.webp')
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    await advance(REVEAL_MIN_MS + 50)
    expect(overlayOf(container)).not.toBeNull()
    expect(held(container)).toBe(true)
    await act(async () => releases.forEach(r => r()))
    expect(held(container)).toBe(false)
  })

  it('does not hold the camera for a decode that fails', async () => {
    stubDecode(() => Promise.reject(new Error('broken')))
    loaded.add('/images/cam1.webp')
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    await advance(REVEAL_MIN_MS)
    expect(held(container)).toBe(false)
  })

  it('gives up after the timeout when the photo never loads', async () => {
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    await advance(REVEAL_TIMEOUT_MS - 10)
    expect(held(container)).toBe(true)
    await advance(20)
    expect(held(container)).toBe(false)
  })

  it('holds again on every switch, also back to the camera just left', async () => {
    loaded.add('/images/cam1.webp')
    loaded.add('/images/cam2.webp')
    const { container, rerender } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    await advance(REVEAL_MIN_MS + 10)
    expect(held(container)).toBe(false)
    rerender(
      <CameraView {...props({ camera: cams[1], anomalyHere: anomaly2 })} />
    )
    expect(held(container)).toBe(true)
    await advance(30)
    // quickly back to camera 1 while camera 2 is still held
    rerender(
      <CameraView {...props({ camera: cams[0], anomalyHere: anomaly1 })} />
    )
    expect(held(container)).toBe(true)
    await advance(REVEAL_MIN_MS - 10)
    expect(held(container)).toBe(true)
    await advance(20)
    expect(held(container)).toBe(false)
  })
})

describe('CameraView gives no answer away', () => {
  it('has no anomaly OSD, alert lamp or highlight class while an anomaly is active', () => {
    loaded.add('/images/cam1.webp')
    const { container } = render(
      <CameraView {...props({ anomalyHere: anomaly1 })} />
    )
    expect(container.querySelector('.osd-anomaly')).toBeNull()
    expect(container.querySelector('.pic--anomaly')).toBeNull()
    expect(container.querySelector('.lamp.alert')).toBeNull()
    expect(screen.queryByText(/ANOMALY/)).toBeNull()
    expect(screen.queryByText(anomaly1.category.toUpperCase())).toBeNull()
  })

  it('renders the same text with and without an anomaly', () => {
    loaded.add('/images/cam1.webp')
    const a = render(<CameraView {...props()} />)
    const without = a.container.textContent
    a.unmount()
    const b = render(<CameraView {...props({ anomalyHere: anomaly1 })} />)
    expect(b.container.textContent).toBe(without)
  })
})

describe('CameraView English subtitle (#326)', () => {
  const render_ = (text: string, english?: boolean) => {
    const { container } = render(
      <CameraView {...props({ subtitle: { text, visible: true, english } })} />
    )
    return container.querySelector('.movie-sub') as HTMLElement
  }

  it('shows an English line as plain text with no phrase spans', () => {
    const el = render_("Evening. Wasn't expecting you", true)
    expect(el.querySelectorAll('.seg')).toHaveLength(0)
    expect(el.querySelector('div.en')).not.toBeNull()
    expect(el.querySelector('div')?.getAttribute('lang')).toBe('en')
    expect(el.textContent).toBe("Evening. Wasn't expecting you")
  })

  it('keeps the Japanese path unchanged (phrase spans, no .en)', () => {
    const el = render_('えっ　私が?')
    expect(el.querySelector('div.en')).toBeNull()
    expect(el.querySelector('div')?.getAttribute('lang')).toBe('ja')
    expect(el.querySelectorAll('.seg')).toHaveLength(2)
    expect(el.textContent).toBe('えっ　私が?')
  })
})

describe('CameraView feed glitch (#78)', () => {
  const glassOf = (c: HTMLElement) => c.querySelector('.glass') as HTMLElement

  it('has no glitch markup by default', () => {
    const { container } = render(<CameraView {...props()} />)
    expect(glassOf(container).hasAttribute('data-glitch')).toBe(false)
    expect(container.querySelector('.osd-nosignal')).toBeNull()
    expect(container.querySelector('.osd-dev')).toBeNull()
    expect(container.querySelector('svg')).toBeNull()
  })

  it('puts the kind on the glass', () => {
    const { container } = render(
      <CameraView {...props({ feedGlitch: 'blur' })} />
    )
    expect(glassOf(container).getAttribute('data-glitch')).toBe('blur')
  })

  it('camera lost: black layer plus a NO SIGNAL text, and the CAM label stays', () => {
    const { container } = render(
      <CameraView {...props({ feedGlitch: 'lost' })} />
    )
    expect(container.querySelector('.lost')).not.toBeNull()
    expect(screen.getByText('NO SIGNAL')).toBeInTheDocument()
    expect(container.querySelector('.osd-cam')).not.toBeNull()
  })

  it('RT-FEED-29: REC (dot and letters) is not drawn on the glitched camera and comes back when it clears (#450)', () => {
    const { container, rerender } = render(
      <CameraView {...props({ feedGlitch: 'norec' })} />
    )
    expect(container.querySelector('.osd-rec')).toBeNull()
    expect(container.querySelector('.rec-dot')).toBeNull()
    expect(screen.queryByText('REC')).toBeNull()
    expect(container.querySelector('.osd-cam')).not.toBeNull()
    rerender(<CameraView {...props({})} />)
    expect(container.querySelector('.osd-rec .rec-dot')).not.toBeNull()
    expect(screen.getByText('REC')).toBeInTheDocument()
  })

  it.each([
    ['wave', 'svg'],
    ['chroma', 'svg'],
    ['scanburn', '.scanburn'],
    ['blink', '.blackframe'],
    ['ghost', 'img.ghost'],
    ['letterbox', '.letterbox'],
    ['heavyvignette', '.heavyvignette'],
  ] as const)('%s renders %s', (kind, selector) => {
    const { container } = render(
      <CameraView {...props({ feedGlitch: kind })} />
    )
    expect(container.querySelector(selector)).not.toBeNull()
  })

  it('draws the two canvas glitches', () => {
    const a = render(<CameraView {...props({ feedGlitch: 'blocks' })} />)
    expect(screen.getByTestId('glitch-canvas').dataset.kind).toBe('blocks')
    a.unmount()
    render(<CameraView {...props({ feedGlitch: 'deadpixels' })} />)
    expect(screen.getByTestId('glitch-canvas').dataset.kind).toBe('deadpixels')
  })

  it('names a forced glitch on the screen (dev only)', () => {
    render(
      <CameraView {...props({ feedGlitch: 'zoom', feedGlitchForced: true })} />
    )
    expect(screen.getByText('DEV GLITCH: zoom')).toBeInTheDocument()
  })

  it('does not print the dev label when there is no glitch (ending)', () => {
    render(<CameraView {...props({ feedGlitchForced: true })} />)
    expect(screen.queryByText(/DEV GLITCH/)).toBeNull()
  })

  it('a glitch keeps the base photo', () => {
    render(<CameraView {...props({ feedGlitch: 'static' })} />)
    expect(baseOf(cams[0])).toBeInTheDocument()
  })
})

describe('CameraView RT-FEED-13 camera label shuffle (#458)', () => {
  const label = (c: HTMLElement) => c.querySelector('.osd-cam')?.textContent

  it('shows another camera number, changes it every few seconds, and the real one comes back when it clears', () => {
    vi.useFakeTimers()
    try {
      const { container, rerender } = render(
        <CameraView {...props({ feedGlitch: 'labelshuffle' })} />
      )
      const first = label(container)
      expect(first).toMatch(/^CAM \d$/)
      expect(first).not.toBe('CAM 1')
      const seen = new Set([first])
      for (let i = 0; i < 6; i++) {
        act(() => {
          vi.advanceTimersByTime(2500)
        })
        seen.add(label(container))
      }
      expect(seen.size).toBeGreaterThan(1)
      expect(seen.has('CAM 1')).toBe(false)
      // the picture's alt text follows the wrong label
      expect(
        container.querySelector('.pic__frame img')?.getAttribute('alt')
      ).not.toMatch(/^CAM 01/)
      rerender(<CameraView {...props()} />)
      expect(label(container)).toBe('CAM 1')
    } finally {
      vi.useRealTimers()
    }
  })

  it('never shows the real number while it runs, on any camera', () => {
    for (const cam of cams) {
      const { container, unmount } = render(
        <CameraView {...props({ camera: cam, feedGlitch: 'labelshuffle' })} />
      )
      expect(label(container)).not.toBe(`CAM ${cam.id}`)
      unmount()
    }
  })

  it('prefers-reduced-motion: one wrong number stays (it does not change), and it is wrong from the first paint', () => {
    vi.useFakeTimers()
    const mm = vi.spyOn(window, 'matchMedia').mockImplementation(
      q =>
        ({
          matches: q.includes('prefers-reduced-motion'),
          media: q,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
        }) as unknown as MediaQueryList
    )
    try {
      const { container } = render(
        <CameraView {...props({ feedGlitch: 'labelshuffle' })} />
      )
      const first = label(container)
      expect(first).not.toBe('CAM 1')
      for (let i = 0; i < 5; i++) {
        act(() => {
          vi.advanceTimersByTime(2500)
        })
        expect(label(container)).toBe(first)
      }
    } finally {
      mm.mockRestore()
      vi.useRealTimers()
    }
  })
})
