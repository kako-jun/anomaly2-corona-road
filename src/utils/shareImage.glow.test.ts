import { describe, expect, it } from 'vitest'
import { composeShareImage, ShareSource } from './shareImage'

/** Canvases that record every drawImage as "<target> <- <source>", with the size the target had. */
const recorder = () => {
  const draws: { to: string; from: unknown; args: number[] }[] = []
  const canvases: HTMLCanvasElement[] = []
  const create = (w: number, h: number) => {
    const name = `c${canvases.length}`
    const gradient = { addColorStop: () => {} }
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => {
        if (k in t) return t[k]
        if (k === 'drawImage')
          return (from: unknown, ...args: number[]) =>
            draws.push({ to: name, from, args })
        if (k === 'createImageData')
          return () => ({ data: new Uint8ClampedArray(w * h * 4) })
        if (k === 'measureText') return () => ({ width: 10 })
        if (k.startsWith('create')) return () => gradient
        return () => {}
      },
    })
    const c = { width: w, height: h, getContext: () => ctx }
    canvases.push(c as unknown as HTMLCanvasElement)
    return canvases[canvases.length - 1]
  }
  return { draws, canvases, create }
}

const image = (name: string) => ({ name }) as unknown as CanvasImageSource
const source: ShareSource = {
  bezel: image('bezel'),
  photo: image('photo'),
  photoW: 400,
  photoH: 600,
  cameraLabel: '1',
  seed: 1,
}
const overlay = {
  image: image('overlay'),
  origin: { x: 40, y: 60 },
  size: { w: 80, h: 90 },
}

describe('composeShareImage glow (#34)', () => {
  it('without an overlay shrinks the photo itself', () => {
    const r = recorder()
    composeShareImage(source, r.create)
    // c0 the shared picture, c1 the small glow copy
    expect(r.draws.filter(d => d.to === 'c1').map(d => d.from)).toEqual([
      source.photo,
    ])
  })

  it('makes the glow from photo and overlay, and screens it after the overlay', () => {
    const r = recorder()
    composeShareImage({ ...source, overlay }, r.create)
    // c1 the small glow copy (400x600 photo shrunk to its size)
    const small = r.canvases[1]
    const glow = r.draws.filter(d => d.to === 'c1')
    expect(glow.map(d => d.from)).toEqual([source.photo, overlay.image])
    const [x, y, w, h] = glow[1].args
    expect(x).toBeCloseTo(0.1 * small.width)
    expect(y).toBeCloseTo(0.1 * small.height)
    expect(w).toBeCloseTo(0.2 * small.width)
    expect(h).toBeCloseTo(0.15 * small.height)
    const main = r.draws.filter(d => d.to === 'c0').map(d => d.from)
    expect(main.indexOf(overlay.image)).toBeLessThan(main.indexOf(small))
  })
})
