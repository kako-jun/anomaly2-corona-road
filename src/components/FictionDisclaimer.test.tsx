// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FictionDisclaimer } from './FictionDisclaimer'

type Layout = {
  width: number
  height: number
  lineRatio: number
}

const rect = (width: number, height: number): DOMRect =>
  ({
    x: 0,
    y: 0,
    width,
    height,
    top: 0,
    right: width,
    bottom: height,
    left: 0,
    toJSON: () => ({}),
  }) as DOMRect

const renderWithLayout = (initial: Layout) => {
  const layout = { ...initial }
  let notifyResize = () => {}
  const disconnect = vi.fn()

  class MockResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      notifyResize = () => callback([], this as unknown as ResizeObserver)
    }
    observe = vi.fn()
    unobserve = vi.fn()
    disconnect = disconnect
  }

  vi.stubGlobal('ResizeObserver', MockResizeObserver)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      if (this.classList.contains('fiction-disclaimer-picture'))
        return rect(layout.width, layout.height)

      if (this.classList.contains('notice-line')) {
        const picture = this.parentElement?.parentElement
        const assignedFontSize = Number.parseFloat(
          picture?.style.getPropertyValue('--notice-font-size') ?? ''
        )
        const fontSize = Number.isNaN(assignedFontSize)
          ? layout.width * 0.049
          : assignedFontSize
        const maxFontSize = layout.width * 0.049
        return rect(
          layout.width * layout.lineRatio * (fontSize / maxFontSize),
          fontSize * 1.8
        )
      }

      return rect(0, 0)
    }
  )

  const view = render(<FictionDisclaimer language="ja" onFinish={vi.fn()} />)
  const picture = view.container.querySelector(
    '.fiction-disclaimer-picture'
  ) as HTMLElement
  const fontSize = () =>
    Number.parseFloat(picture.style.getPropertyValue('--notice-font-size'))

  return {
    ...view,
    layout,
    picture,
    fontSize,
    notifyResize: () => act(notifyResize),
    disconnect,
  }
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('keeps the black backdrop opaque as the notice fades in and out', () => {
  vi.useFakeTimers()
  const { container } = render(
    <>
      <style>{readFileSync('src/styles/fictionDisclaimer.css', 'utf8')}</style>
      <FictionDisclaimer language="ja" onFinish={vi.fn()} />
    </>
  )
  const backdrop = container.querySelector('.fiction-disclaimer')!
  const picture = container.querySelector('.fiction-disclaimer-picture')!
  const expectOpaqueBackdrop = () => {
    const style = getComputedStyle(backdrop)
    expect(style.backgroundColor).toBe('rgb(0, 0, 0)')
    expect(style.opacity || '1').toBe('1')
  }

  expectOpaqueBackdrop()
  expect(getComputedStyle(picture).opacity).toBe('0')

  act(() => vi.advanceTimersByTime(100))
  expectOpaqueBackdrop()
  expect(getComputedStyle(picture).opacity).toBe('1')

  act(() => vi.advanceTimersByTime(5900))
  expectOpaqueBackdrop()
  expect(getComputedStyle(picture).opacity).toBe('0')
})

describe('FictionDisclaimer text fitting', () => {
  it('sets no size while the picture has no width, and fits once it has one', () => {
    const view = renderWithLayout({ width: 0, height: 0, lineRatio: 1.25 })
    expect(view.picture.style.getPropertyValue('--notice-font-size')).toBe('')

    view.layout.width = 300
    view.notifyResize()
    const fitted = view.fontSize()
    expect(fitted).toBeCloseTo(300 * 0.049 * 0.8, 2)

    view.layout.width = 0
    view.notifyResize()
    expect(view.fontSize()).toBe(fitted)
  })

  it('does not measure again while the width stays the same', () => {
    const view = renderWithLayout({ width: 300, height: 540, lineRatio: 1.25 })
    const fitted = view.fontSize()
    // A second measurement would now give another size.
    view.layout.lineRatio = 2
    view.layout.height = 560
    view.notifyResize()
    expect(view.fontSize()).toBe(fitted)
  })

  it('keeps the fitted size when the picture height triggers repeated same-width observations', () => {
    const view = renderWithLayout({ width: 300, height: 540, lineRatio: 1.25 })
    const fittedSize = view.fontSize()

    expect(fittedSize).toBeCloseTo(300 * 0.049 * 0.8, 2)

    for (const height of [542, 544, 546]) {
      view.layout.height = height
      view.notifyResize()
      expect(view.fontSize()).toBe(fittedSize)
    }
  })

  it('recalculates after the picture width changes from wide to narrow and back', () => {
    const view = renderWithLayout({ width: 400, height: 700, lineRatio: 1.25 })
    const wideSize = view.fontSize()

    view.layout.width = 200
    view.notifyResize()
    const narrowSize = view.fontSize()
    expect(narrowSize).toBeCloseTo(200 * 0.049 * 0.8, 2)
    expect(narrowSize).toBeLessThan(wideSize)

    view.layout.width = 400
    view.notifyResize()
    expect(view.fontSize()).toBe(wideSize)
  })

  it.each([
    ['longest text width is 1px below available width', 299, false],
    ['longest text width equals available width', 300, false],
    ['longest text width is 1px above available width', 301, true],
  ])(
    'handles %s without crossing the shrink threshold',
    (_label, width, shrinks) => {
      const view = renderWithLayout({
        width: 300,
        height: 540,
        lineRatio: width / 300,
      })
      const maxSize = 300 * 0.049

      if (shrinks) {
        expect(view.fontSize()).toBeLessThan(maxSize)
        expect(view.fontSize()).toBeCloseTo(maxSize * (300 / width), 2)
      } else {
        expect(view.fontSize()).toBe(maxSize)
      }
    }
  )
})

describe('FictionDisclaimer clock (#540)', () => {
  let visibility: DocumentVisibilityState
  const start = (hidden = false) => {
    vi.useFakeTimers()
    visibility = hidden ? 'hidden' : 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(
      () => visibility
    )
    const finish = vi.fn()
    const view = render(<FictionDisclaimer language="en" onFinish={finish} />)
    const main = view.container.querySelector('main')!
    return { ...view, finish, main }
  }
  const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
  const ways = {
    'hidden tab': [
      () => {
        visibility = 'hidden'
        fireEvent(document, new Event('visibilitychange'))
      },
      () => {
        visibility = 'visible'
        fireEvent(document, new Event('visibilitychange'))
      },
    ],
    pagehide: [
      () => fireEvent(window, new Event('pagehide')),
      () => fireEvent(window, new Event('pageshow')),
    ],
  } as const

  it.each(Object.keys(ways) as (keyof typeof ways)[])(
    'stands still over a %s and goes on with the rest',
    way => {
      const [away, back] = ways[way]
      const view = start()
      advance(4000)
      away()
      advance(60000)
      expect(view.finish).not.toHaveBeenCalled()
      expect(view.main).not.toHaveClass('is-fading-out')
      back()
      // 6000 ms to the fade out, 9000 ms to the end, 4000 ms of them gone.
      advance(1999)
      expect(view.main).not.toHaveClass('is-fading-out')
      advance(1)
      expect(view.main).toHaveClass('is-fading-out')
      advance(2000)
      away()
      advance(60000)
      back()
      expect(view.main).not.toHaveClass('is-visible')
      advance(999)
      expect(view.finish).not.toHaveBeenCalled()
      advance(1)
      expect(view.finish).toHaveBeenCalledOnce()
    }
  )

  it('does not start while mounted out of sight', () => {
    const view = start(true)
    advance(60000)
    expect(view.main).not.toHaveClass('is-visible')
    expect(view.finish).not.toHaveBeenCalled()
    ways['hidden tab'][1]()
    advance(8999)
    expect(view.finish).not.toHaveBeenCalled()
    advance(1)
    expect(view.finish).toHaveBeenCalledOnce()
  })

  it('is announced as it appears, with each fade 3000 ms', () => {
    const view = start()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The people, groups, and events here are fictional.'
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unrelated to real people, groups, or events.'
    )
    expect(view.main.style.getPropertyValue('--disclaimer-fade-in-ms')).toBe(
      '3000ms'
    )
    expect(view.main.style.getPropertyValue('--disclaimer-fade-out-ms')).toBe(
      '3000ms'
    )
  })
})
