// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadMovie, MOVIE_FETCH_RETRY_DELAYS_MS } from './downloadMovie'
import { MOVIE_LOG_KEY } from './openingMovieLog'

const ok = (headers: Record<string, string> = { 'content-length': '3' }) =>
  new Response(new Uint8Array([1, 2, 3]), { headers })

const log = () =>
  JSON.parse(localStorage.getItem(MOVIE_LOG_KEY) ?? '[]') as Record<
    string,
    unknown
  >[]

let warn: ReturnType<typeof vi.spyOn>
const fetchMock =
  vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
const progress = vi.fn()
let controller: AbortController

const start = () => downloadMovie('/m.mp4', controller.signal, progress)
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  fetchMock.mockReset()
  progress.mockReset()
  controller = new AbortController()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  warn.mockClear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('downloadMovie', () => {
  it('retries twice by default, after 1 s and 2 s', () => {
    expect(MOVIE_FETCH_RETRY_DELAYS_MS).toEqual([1000, 2000])
  })

  it('returns the whole movie from the first read without retrying or logging', async () => {
    fetchMock.mockResolvedValue(ok())
    const blob = await start()
    expect(blob?.size).toBe(3)
    expect(blob?.type).toBe('video/mp4')
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock.mock.calls[0][1]?.signal).toBe(controller.signal)
    expect(progress.mock.calls.at(-1)).toEqual([100])
    expect(log()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('hands the chunks to the Blob as they were read, without a copy of each', async () => {
    const read = [new Uint8Array([1, 2]), new Uint8Array([3])]
    const queue = [...read]
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-length': '3' }),
      body: {
        getReader: () => ({
          read: async () => {
            const value = queue.shift()
            return value ? { done: false, value } : { done: true }
          },
        }),
      },
    } as unknown as Response)
    const RealBlob = Blob
    let parts: unknown[] = []
    vi.stubGlobal(
      'Blob',
      class extends RealBlob {
        constructor(blobParts: BlobPart[], options?: BlobPropertyBag) {
          super(blobParts, options)
          parts = [...blobParts]
        }
      }
    )
    expect((await start())?.size).toBe(3)
    expect(parts).toHaveLength(2)
    parts.forEach((part, i) => expect(part).toBe(read[i]))
  })

  it('accepts a response without content-length, with no percentage', async () => {
    fetchMock.mockResolvedValue(ok({}))
    expect((await start())?.size).toBe(3)
    expect(progress).not.toHaveBeenCalled()
  })

  it('waits exactly 1 s before the second read and 2 s before the third, then succeeds', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('a'))
      .mockRejectedValueOnce(new TypeError('b'))
      .mockResolvedValueOnce(ok())
    const result = start()
    await advance(999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await advance(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await advance(1999)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await advance(1)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect((await result)?.size).toBe(3)
    expect(log().map(e => e.message)).toEqual(['a', 'b'])
  })

  it('stops after the second read when that one succeeds', async () => {
    fetchMock.mockRejectedValueOnce(new Error('a')).mockResolvedValueOnce(ok())
    const result = start()
    await advance(10000)
    expect((await result)?.size).toBe(3)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gives up after exactly three reads, logging each, with no timer left', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'))
    const result = start()
    await advance(60000)
    expect(await result).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(log()).toHaveLength(3)
    expect(log()[0]).toMatchObject({
      route: 'fetch',
      phase: 'download',
      name: 'TypeError',
      message: 'offline',
    })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('drops the percentage while it waits to read again', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1]), {
          headers: { 'content-length': '4' },
        })
      )
      .mockResolvedValueOnce(ok())
    const result = start()
    await advance(0)
    expect(progress.mock.calls).toEqual([[25], [null]])
    await advance(1000)
    expect((await result)?.size).toBe(3)
  })

  it.each([
    [
      '404',
      () => new Response('no', { status: 404 }),
      'Movie fetch failed: 404',
    ],
    [
      '500',
      () => new Response('no', { status: 500 }),
      'Movie fetch failed: 500',
    ],
    [
      'a partial 206',
      () => new Response('x', { status: 206 }),
      'Movie fetch failed: 206',
    ],
    ['no body', () => new Response(null), 'Movie response has no body'],
    [
      'an empty body',
      () => new Response(new Uint8Array(0)),
      'Incomplete movie: 0 of 0',
    ],
    [
      'one byte short',
      () => ok({ 'content-length': '4' }),
      'Incomplete movie: 3 of 4',
    ],
    [
      'one byte over',
      () => ok({ 'content-length': '2' }),
      'Incomplete movie: 3 of 2',
    ],
  ])('retries a response with %s and records why', async (_, bad, message) => {
    fetchMock.mockImplementation(async () => bad())
    const result = start()
    await advance(3000)
    expect(await result).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(log()[0].message).toBe(message)
  })

  it('retries when the body breaks half way', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          new ReadableStream({
            start(c) {
              c.error(new TypeError('connection lost'))
            },
          })
        )
      )
      .mockResolvedValueOnce(ok())
    const result = start()
    await advance(1000)
    expect((await result)?.size).toBe(3)
    expect(log().map(e => e.message)).toEqual(['connection lost'])
  })

  it('does not read at all when already aborted', async () => {
    controller.abort()
    expect(await start()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    [0, 1],
    [1000, 2],
  ])(
    'aborting during the wait that starts at %i ms ends at once after %i reads',
    async (elapsed, reads) => {
      fetchMock.mockRejectedValue(new Error('offline'))
      const result = start()
      await advance(elapsed)
      controller.abort()
      expect(await result).toBeNull()
      // jsdom queues a 0 ms timer of its own for every storage write.
      // (a timer queued during a tick is due 1 ms later)
      await advance(1)
      expect(vi.getTimerCount()).toBe(0)
      await advance(60000)
      expect(fetchMock).toHaveBeenCalledTimes(reads)
    }
  )

  it('does not record or retry a read cut short by abort', async () => {
    fetchMock.mockImplementation(
      (_, init) =>
        new Promise((_, reject) =>
          init!.signal!.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError'))
          )
        )
    )
    const result = start()
    controller.abort()
    expect(await result).toBeNull()
    expect(log()).toEqual([])
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('returns null when aborted although the movie arrived', async () => {
    let finish!: (r: Response) => void
    fetchMock.mockReturnValue(new Promise(r => (finish = r)))
    const result = start()
    controller.abort()
    finish(ok())
    expect(await result).toBeNull()
    expect(progress).not.toHaveBeenCalled()
  })
})
