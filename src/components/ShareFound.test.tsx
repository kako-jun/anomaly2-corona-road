// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ShareFound } from './ShareFound'
import type { ShareItem } from '../utils/shareFound'

// The sheet-turning sound on opening the share sheet (#482); the sound itself is tested in paperSounds.test.ts.
const paper = vi.hoisted(() => ({
  playPaper: vi.fn(),
  preloadPaperSounds: vi.fn(),
}))
vi.mock('../utils/paperSounds', () => paper)
vi.mock('../utils/shareFound', async importOriginal => ({
  ...(await importOriginal<typeof import('../utils/shareFound')>()),
  renderShareBlob: () => new Promise<Blob>(() => {}),
}))

const item: ShareItem = {
  id: 'a1',
  cameraId: 1,
  cameraLabel: 'CAM 1',
  alt: '1/1 CAM 1',
  photoUrl: 'p.webp',
  overlayUrl: 'o.webp',
  overlay: { origin: { x: 0, y: 0 }, size: { w: 1, h: 1 } },
} as unknown as ShareItem

const key = () => screen.getByRole('button', { name: /異変をシェア/ })

describe('ShareFound opening sound (#482)', () => {
  beforeEach(() => paper.playPaper.mockClear())

  it('plays paper A once when the key opens the sheet', () => {
    render(<ShareFound items={[item]} lang="ja" />)
    expect(paper.playPaper).not.toHaveBeenCalled()
    fireEvent.click(key())
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(paper.playPaper).toHaveBeenCalledTimes(1)
    expect(paper.playPaper.mock.calls[0][1]).toBe('a')
  })

  it('does not play when the sheet closes, or on a re-render while open', () => {
    const { rerender } = render(<ShareFound items={[item]} lang="ja" />)
    fireEvent.click(key())
    rerender(<ShareFound items={[item]} lang="ja" />)
    expect(paper.playPaper).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(paper.playPaper).toHaveBeenCalledTimes(1)
  })

  it('plays once more on opening again', () => {
    render(<ShareFound items={[item]} lang="ja" />)
    fireEvent.click(key())
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(key())
    expect(paper.playPaper).toHaveBeenCalledTimes(2)
  })

  it('does not play twice on a quick double click', () => {
    render(<ShareFound items={[item]} lang="ja" />)
    fireEvent.click(key())
    fireEvent.click(key())
    expect(paper.playPaper).toHaveBeenCalledTimes(1)
  })
})

describe('ShareFound preview (#498)', () => {
  const second = { ...item, id: 'a2', alt: '2/2 CAM 2' } as ShareItem
  let seq = 0
  const created: string[] = []
  const revoked: string[] = []
  const origCreate = URL.createObjectURL
  const origRevoke = URL.revokeObjectURL

  beforeEach(() => {
    seq = 0
    created.length = 0
    revoked.length = 0
    URL.createObjectURL = () => {
      const u = `blob:test/${++seq}`
      created.push(u)
      return u
    }
    URL.revokeObjectURL = (u: string) => {
      revoked.push(u)
    }
  })
  afterEach(() => {
    cleanup()
    URL.createObjectURL = origCreate
    URL.revokeObjectURL = origRevoke
    vi.resetModules()
  })

  const tick = () =>
    act(async () => {
      await new Promise(r => setTimeout(r, 150))
    })

  const loadWith = async (
    render1: (it: ShareItem) => Promise<Blob>,
    shareFn: (b: Blob) => Promise<string> = () => Promise.resolve('shared')
  ): Promise<typeof import('./ShareFound').ShareFound> => {
    vi.resetModules()
    vi.doMock('../utils/paperSounds', () => paper)
    vi.doMock('../utils/shareFound', async () => ({
      ...(await vi.importActual<typeof import('../utils/shareFound')>(
        '../utils/shareFound'
      )),
      renderShareBlob: render1,
      shareOrDownload: shareFn,
    }))
    return (await import('./ShareFound')).ShareFound
  }

  it('shows a dark empty box while the picture is made, then the blob as an img with its alt', async () => {
    let done!: (b: Blob) => void
    const Share = await loadWith(() => new Promise<Blob>(res => (done = res)))
    const { container } = render(<Share items={[item]} lang="ja" />)
    fireEvent.click(key())
    await tick()
    const box = container.ownerDocument.querySelector('.share-preview')
    expect(box).toBeTruthy()
    expect(box?.querySelector('img')).toBeNull()
    await act(async () => done(new Blob(['x'], { type: 'image/jpeg' })))
    const img = box?.querySelector('img')
    expect(img?.getAttribute('src')).toBe('blob:test/1')
    expect(img?.getAttribute('alt')).toBe(item.alt)
  })

  it('revokes the blob URL on a thumbnail change and on closing; an unmade thumbnail is an empty box', async () => {
    const Share = await loadWith(it =>
      it.id === 'a1'
        ? Promise.resolve(new Blob(['a']))
        : new Promise<Blob>(() => {})
    )
    const { container } = render(<Share items={[item, second]} lang="ja" />)
    fireEvent.click(key())
    await tick()
    const box = () => container.ownerDocument.querySelector('.share-preview')
    expect(box()?.querySelector('img')).toBeTruthy()
    expect(revoked).toEqual([])
    fireEvent.click(screen.getAllByRole('radio')[1])
    expect(box()?.querySelector('img')).toBeNull()
    expect(revoked).toEqual(['blob:test/1'])
    fireEvent.click(screen.getAllByRole('radio')[0])
    await tick()
    expect(box()?.querySelector('img')?.getAttribute('src')).toBe('blob:test/2')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(revoked).toEqual(['blob:test/1', 'blob:test/2'])
  })

  const shareBtn = () => screen.getByRole('button', { name: 'シェア' })

  it('never disables the button or shows a preparing word, and shares a press made early once the picture is ready', async () => {
    let done!: (b: Blob) => void
    const shared: Blob[] = []
    const Share = await loadWith(
      () => new Promise<Blob>(res => (done = res)),
      async b => {
        shared.push(b)
        return 'shared'
      }
    )
    render(<Share items={[item]} lang="ja" />)
    fireEvent.click(key())
    await tick()
    expect((shareBtn() as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByRole('status').textContent).toBe('')
    fireEvent.click(shareBtn())
    fireEvent.click(shareBtn())
    expect(shared).toHaveLength(0)
    expect((shareBtn() as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByRole('status').textContent).toBe('')
    const b = new Blob(['x'])
    await act(async () => done(b))
    expect(shared).toEqual([b])
    expect((shareBtn() as HTMLButtonElement).disabled).toBe(false)
  })

  it('cancels a waiting share when another thumbnail is chosen or the sheet closes', async () => {
    const resolvers: Record<string, (b: Blob) => void> = {}
    const shared: Blob[] = []
    const Share = await loadWith(
      it => new Promise<Blob>(res => (resolvers[it.id] = res)),
      async b => {
        shared.push(b)
        return 'shared'
      }
    )
    render(<Share items={[item, second]} lang="ja" />)
    fireEvent.click(key())
    await tick()
    fireEvent.click(shareBtn())
    fireEvent.click(screen.getAllByRole('radio')[1])
    await act(async () => resolvers.a1(new Blob(['a'])))
    await tick()
    await act(async () => resolvers.a2?.(new Blob(['b'])))
    expect(shared).toHaveLength(0)
    // pressed again on the now-ready second picture: shared once
    fireEvent.click(shareBtn())
    await act(async () => {})
    expect(shared).toHaveLength(1)
    // close with a wait pending
    fireEvent.click(screen.getAllByRole('radio')[0])
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(shared).toHaveLength(1)
  })

  it('a share pressed early on a picture that fails shows the failure and shares nothing', async () => {
    let fail!: () => void
    const shared: Blob[] = []
    const Share = await loadWith(
      () => new Promise<Blob>((_, rej) => (fail = () => rej(new Error('x')))),
      async b => {
        shared.push(b)
        return 'shared'
      }
    )
    render(<Share items={[item]} lang="ja" />)
    fireEvent.click(key())
    await tick()
    fireEvent.click(shareBtn())
    await act(async () => fail())
    expect(shared).toHaveLength(0)
    expect(screen.getByRole('status').textContent).not.toBe('')
  })

  it('starts composing before the sheet is opened, in order, and reuses finished pictures on every reopening', async () => {
    const calls: string[] = []
    const Share = await loadWith(it => {
      calls.push(it.id)
      return Promise.resolve(new Blob([it.id]))
    })
    render(<Share items={[item, second]} lang="ja" />)
    expect(screen.queryByRole('dialog')).toBeNull()
    await tick()
    await tick()
    expect(calls).toEqual(['a1', 'a2'])
    fireEvent.click(key())
    expect(
      document.querySelector('.share-preview img')?.getAttribute('src')
    ).toBeTruthy()
    fireEvent.click(screen.getAllByRole('radio')[1])
    expect(
      document.querySelector('.share-preview img')?.getAttribute('src')
    ).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(key())
    await tick()
    expect(calls).toEqual(['a1', 'a2'])
  })

  it('composes one at a time and stops when the result goes away (no URL is left)', async () => {
    const resolvers: Array<(b: Blob) => void> = []
    const calls: string[] = []
    const Share = await loadWith(it => {
      calls.push(it.id)
      return new Promise<Blob>(res => resolvers.push(res))
    })
    const { unmount } = render(<Share items={[item, second]} lang="ja" />)
    await tick()
    expect(calls).toEqual(['a1'])
    unmount()
    await act(async () => resolvers[0](new Blob(['a'])))
    await tick()
    expect(calls).toEqual(['a1'])
    expect(created).toEqual([])
  })

  it('Try again on a failed picture goes on to share it once it is made (#498)', async () => {
    let attempt = 0
    const shared: Blob[] = []
    const Share = await loadWith(
      () =>
        ++attempt === 1
          ? Promise.reject(new Error('x'))
          : Promise.resolve(new Blob(['ok'])),
      async b => {
        shared.push(b)
        return 'shared'
      }
    )
    render(<Share items={[item]} lang="ja" />)
    fireEvent.click(key())
    await tick()
    expect(screen.getByRole('status').textContent).not.toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'やりなおす' }))
    await tick()
    expect(shared).toHaveLength(1)
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('ignores a second press while the hand-over is in progress', async () => {
    let finish!: () => void
    let calls = 0
    const Share = await loadWith(
      () => Promise.resolve(new Blob(['a'])),
      () => {
        calls++
        return new Promise<string>(res => (finish = () => res('shared')))
      }
    )
    render(<Share items={[item]} lang="ja" />)
    fireEvent.click(key())
    await tick()
    fireEvent.click(shareBtn())
    fireEvent.click(shareBtn())
    expect(calls).toBe(1)
    await act(async () => finish())
    fireEvent.click(shareBtn())
    expect(calls).toBe(2)
  })

  it('a thumbnail queued behind another picture is shared once its own picture is made', async () => {
    const resolvers: Record<string, (b: Blob) => void> = {}
    const shared: Blob[] = []
    const Share = await loadWith(
      it => new Promise<Blob>(res => (resolvers[it.id] = res)),
      async b => {
        shared.push(b)
        return 'shared'
      }
    )
    render(<Share items={[item, second]} lang="ja" />)
    fireEvent.click(key())
    await tick()
    // a1 is still being made; a2 is queued behind it
    fireEvent.click(screen.getAllByRole('radio')[1])
    fireEvent.click(shareBtn())
    expect(shared).toHaveLength(0)
    const b1 = new Blob(['1'])
    await act(async () => resolvers.a1(b1))
    await tick()
    expect(shared).toHaveLength(0)
    const b2 = new Blob(['2'])
    await act(async () => resolvers.a2(b2))
    expect(shared).toEqual([b2])
  })
})
