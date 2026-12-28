// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Loupe } from './Loupe'

// jsdom has no canvas
vi.mock('./NoiseCanvas', () => ({ NoiseCanvas: () => null }))

describe('Loupe glow (#34)', () => {
  it('puts the overlay under the glow and inside it', () => {
    const host = document.body.appendChild(document.createElement('div'))
    render(
      <Loupe
        host={host}
        view={{
          u: 0.5,
          v: 0.5,
          x: 1,
          y: 1,
          frameW: 100,
          frameH: 133,
          glassW: 100,
          glassH: 133,
        }}
        image="/images/cam1.webp"
        overlay={{ url: '/o.webp', left: 1, top: 2, width: 3, height: 4 }}
        brightness={1}
        contrast={1}
      />
    )
    const frame = host.querySelector('.loupe__frame')!
    const glow = frame.querySelector('.glow')!
    const main = frame.querySelector(':scope > img.overlay')!
    expect(
      main.compareDocumentPosition(glow) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      Array.from(glow.querySelectorAll('img'), i => i.getAttribute('src'))
    ).toEqual(['/images/cam1.webp', '/o.webp'])
    host.remove()
  })
})
