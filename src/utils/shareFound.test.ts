// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LedgerEntry } from './anomalyLedger'
import { shareItems, shareOrDownload } from './shareFound'
import { SHARE_URL, shareMessage } from './shareImage'

const entry = (id: string, cameraId: number): LedgerEntry =>
  ({
    id,
    cameraId,
    category: 'Object',
    anomalyType: 'add_object',
    overlay: `assets/x/${id}.webp`,
    origin: { x: 1, y: 2 },
    size: { w: 3, h: 4 },
  }) as LedgerEntry

const ledger = [entry('A', 1), entry('B', 3), entry('C', 99)]
const urlOf = (e: LedgerEntry) => {
  if (e.id === 'B') throw new Error('not bundled')
  return `/o/${e.id}.webp`
}

describe('shareItems', () => {
  it('keeps picture anomalies once each, in the order found', () => {
    const items = shareItems(['A', 'A'], ledger, urlOf)
    expect(items.map(i => i.id)).toEqual(['A'])
    expect(items[0]).toMatchObject({
      cameraId: 1,
      cameraLabel: '1',
      photoUrl: '/images/cam1.webp',
      overlayUrl: '/o/A.webp',
      overlay: { origin: { x: 1, y: 2 }, size: { w: 3, h: 4 } },
    })
  })
  it('skips a non-image id, an id the ledger lacks, an unknown camera and an overlay that is not bundled', () => {
    expect(shareItems(['RT-FEED-01', 'ZZ', 'C', 'B'], ledger, urlOf)).toEqual(
      []
    )
  })
  it('gives nothing for none (the share key is not shown)', () => {
    expect(shareItems(undefined, ledger, urlOf)).toEqual([])
    expect(shareItems([], ledger, urlOf)).toEqual([])
  })
  it('does not put the category or the camera place name anywhere an alt could leak the answer', () => {
    const [i] = shareItems(['A'], ledger, urlOf)
    expect(JSON.stringify(i)).not.toContain('Object')
  })
})

describe('shareOrDownload', () => {
  const blob = new Blob(['x'], { type: 'image/jpeg' })
  afterEach(() => vi.restoreAllMocks())

  it('opens the share sheet with the file, the sentence and the URL', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const out = await shareOrDownload(blob, 'en', {
      share,
      canShare: (): boolean => true,
    })
    expect(out).toBe('shared')
    const data = share.mock.calls[0][0]
    expect(data.files).toHaveLength(1)
    expect(data.files[0].name).toBe('corona-road.jpg')
    expect(data.files[0].type).toBe('image/jpeg')
    // the URL rides in the text; a separate `url` can make some iOS share targets drop the picture
    expect(data.text).toBe(shareMessage('en'))
    expect(data.text).toContain(SHARE_URL)
    expect(data.url).toBeUndefined()
  })
  it('a rejection without a name is a refusal, not a crash (saves the picture)', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    const share = vi.fn().mockRejectedValue(undefined)
    expect(
      await shareOrDownload(blob, 'ja', {
        share,
        canShare: (): boolean => true,
      })
    ).toBe('downloaded')
    expect(click).toHaveBeenCalledTimes(1)
  })
  it('closing the sheet is not an error and saves nothing', async () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    const share = vi.fn().mockRejectedValue(new DOMException('x', 'AbortError'))
    expect(
      await shareOrDownload(blob, 'ja', {
        share,
        canShare: (): boolean => true,
      })
    ).toBe('cancelled')
    expect(click).not.toHaveBeenCalled()
  })
  it('falls back to a download where files cannot be shared', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe('corona-road.jpg')
      })
    expect(await shareOrDownload(blob, 'ja', {})).toBe('downloaded')
    expect(click).toHaveBeenCalledTimes(1)
  })
  it('falls back to a download when the sheet refuses', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException('x', 'NotAllowedError'))
    expect(
      await shareOrDownload(blob, 'ja', {
        share,
        canShare: (): boolean => true,
      })
    ).toBe('downloaded')
    expect(click).toHaveBeenCalledTimes(1)
  })
})

describe('renderShareBlob image timeout (#498)', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('rejects when an image neither loads nor fails, so the pre-generation loop is not held', async () => {
    vi.useFakeTimers()
    // an image whose request never settles
    vi.stubGlobal(
      'Image',
      class {
        onload: (() => void) | null = null
        onerror: (() => void) | null = null
        set src(_: string) {}
      }
    )
    const { renderShareBlob, IMAGE_TIMEOUT_MS } = await import('./shareFound')
    const p = renderShareBlob({
      id: 'a',
      cameraId: 1,
      cameraLabel: '1',
      alt: 'CAM 1',
      photoUrl: 'p.webp',
      overlayUrl: 'o.webp',
      overlay: { origin: { x: 0, y: 0 }, size: { w: 1, h: 1 } },
    })
    const caught = p.then(
      () => 'resolved',
      (e: Error) => e.message
    )
    await vi.advanceTimersByTimeAsync(IMAGE_TIMEOUT_MS + 1)
    expect(await caught).toMatch(/timed out/)
  })
})
