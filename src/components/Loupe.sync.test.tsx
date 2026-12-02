// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Loupe } from './Loupe'

const sync = vi.hoisted(() => vi.fn())
vi.mock('../utils/syncAnimations', () => ({ syncAnimations: sync }))
vi.mock('./NoiseCanvas', () => ({ NoiseCanvas: () => null }))
vi.mock('./GlitchCanvas', () => ({ GlitchCanvas: () => null }))

const view = {
  u: 0.5,
  v: 0.5,
  x: 100,
  y: 100,
  frameW: 400,
  frameH: 300,
  glassW: 400,
  glassH: 300,
}

const setup = (feedGlitch?: 'blink' | 'cat06', image = 'a.webp') => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const glass = document.createElement('div')
  const ref = { current: glass }
  const props = { host, view, sourceRef: ref, brightness: 1, contrast: 1 }
  const r = render(<Loupe {...props} image={image} feedGlitch={feedGlitch} />)
  return { r, props, glass }
}

afterEach(() => {
  cleanup()
  sync.mockClear()
})

describe('Loupe animation sync (#500)', () => {
  it('syncs from the monitor glass into the loupe root', () => {
    const { glass } = setup('cat06')
    expect(sync).toHaveBeenCalledTimes(1)
    expect(sync.mock.calls[0][0]).toBe(glass)
    expect((sync.mock.calls[0][1] as HTMLElement).className).toContain('loupe')
  })
  it('covers the black frame of blink, which sits outside .pic', () => {
    const { glass } = setup('blink')
    // the source is the glass itself, not a .pic inside it
    expect(sync.mock.calls[0][0]).toBe(glass)
  })
  it('syncs again when the glitch or the picture changes, not on other renders', () => {
    const { r, props } = setup('cat06')
    r.rerender(<Loupe {...props} image="a.webp" feedGlitch="cat06" />)
    expect(sync).toHaveBeenCalledTimes(1)
    r.rerender(<Loupe {...props} image="a.webp" feedGlitch="blink" />)
    expect(sync).toHaveBeenCalledTimes(2)
    r.rerender(<Loupe {...props} image="b.webp" feedGlitch="blink" />)
    expect(sync).toHaveBeenCalledTimes(3)
  })
})
