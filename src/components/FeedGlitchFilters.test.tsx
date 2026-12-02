// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedGlitchFilters } from './FeedGlitchFilters'

const turbulence = (c: HTMLElement) =>
  c.querySelector('feTurbulence') as SVGFETurbulenceElement

describe('FeedGlitchFilters wave', () => {
  let frames: Array<(t: number) => void> = []
  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
      frames.push(cb)
      return frames.length
    })
    vi.stubGlobal('cancelAnimationFrame', () => {
      frames = []
    })
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  const flush = (t: number) => {
    const run = frames
    frames = []
    act(() => run.forEach(cb => cb(t)))
  }

  it('has no SMIL <animate>: the wave is moved by frame callbacks', () => {
    const { container } = render(<FeedGlitchFilters wave />)
    expect(container.querySelector('animate')).toBeNull()
  })

  it('moves the distortion from the first frame, then keeps moving it', () => {
    const { container } = render(<FeedGlitchFilters wave />)
    const base = turbulence(container).getAttribute('baseFrequency')
    flush(1000)
    expect(turbulence(container).getAttribute('baseFrequency')).toBe(
      '0.00200 0.03000'
    )
    flush(1000 + 500)
    const later = turbulence(container).getAttribute('baseFrequency')
    expect(later).not.toBe('0.00200 0.03000')
    expect(base).toBe('0.002 0.03')
  })

  it('stops the frame loop when it unmounts', () => {
    const { unmount } = render(<FeedGlitchFilters wave />)
    flush(0)
    unmount()
    expect(frames).toHaveLength(0)
  })

  it('does not move anything for another glitch (chroma, figures)', () => {
    const { container } = render(<FeedGlitchFilters />)
    expect(frames).toHaveLength(0)
    expect(turbulence(container).getAttribute('baseFrequency')).toBe(
      '0.002 0.03'
    )
  })

  it('stays one still state under reduced motion', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('reduce'),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    const { container } = render(<FeedGlitchFilters wave />)
    expect(frames).toHaveLength(0)
    expect(turbulence(container).getAttribute('baseFrequency')).toBe(
      '0.002 0.03'
    )
  })
})
