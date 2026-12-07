import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAudioEngine } from './audioEngine'
import { makeMockContext } from './audioMock'

// paperSounds keeps its caches at module level, so every test loads a fresh copy.
const load = async () => {
  vi.resetModules()
  return import('./paperSounds')
}

// Lets every pending promise chain settle (a macrotask drains all microtasks).
const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0))

type Fetch = (url: string) => Promise<unknown>
const okResponse = () => ({
  ok: true,
  arrayBuffer: async () => new ArrayBuffer(8),
})

const stubFetch = (impl: Fetch = async () => okResponse()) => {
  const fn = vi.fn(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}

const setup = async (
  opts: { state?: AudioContextState; decode?: () => Promise<unknown> } = {}
) => {
  const mock = makeMockContext(opts.state ?? 'running')
  const ctx = mock.ctx as AudioContext
  const decodeAudioData = vi.fn(
    opts.decode ?? (async () => ({ duration: 0.5 }) as AudioBuffer)
  )
  ;(ctx as unknown as { decodeAudioData: unknown }).decodeAudioData =
    decodeAudioData
  const engine = createAudioEngine({ createContext: () => ctx })
  await engine.unlock()
  return { mock, engine, decodeAudioData }
}

const sources = (mock: ReturnType<typeof makeMockContext>) =>
  mock.nodes.filter(n => n.kind === 'buffersource')

beforeEach(() => {
  vi.stubGlobal('Audio', undefined)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('preloadPaperSounds', () => {
  it('fetches both files without needing an AudioContext', async () => {
    const fetchFn = stubFetch()
    const { preloadPaperSounds } = await load()
    preloadPaperSounds()
    const urls = fetchFn.mock.calls.map(c => c[0])
    expect(urls).toHaveLength(2)
    expect(urls.some(u => /ui-paper-a\.(m4a|ogg)$/.test(String(u)))).toBe(true)
    expect(urls.some(u => /ui-paper-b\.(m4a|ogg)$/.test(String(u)))).toBe(true)
  })

  it('does not fetch again on a repeated call', async () => {
    const fetchFn = stubFetch()
    const { preloadPaperSounds } = await load()
    preloadPaperSounds()
    preloadPaperSounds()
    await flush()
    preloadPaperSounds()
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('does nothing where fetch does not exist', async () => {
    vi.stubGlobal('fetch', undefined)
    const { preloadPaperSounds } = await load()
    expect(() => preloadPaperSounds()).not.toThrow()
  })

  it('forgets a response that is not ok, so the next call tries again', async () => {
    const fetchFn = stubFetch(async () => ({
      ok: false,
      arrayBuffer: async () => new ArrayBuffer(0),
    }))
    const { preloadPaperSounds } = await load()
    preloadPaperSounds()
    await flush()
    expect(fetchFn).toHaveBeenCalledTimes(2)
    preloadPaperSounds()
    expect(fetchFn).toHaveBeenCalledTimes(4)
  })

  it('forgets a rejected fetch, so the next call tries again (and nothing is thrown)', async () => {
    const fetchFn = stubFetch(async () => {
      throw new Error('offline')
    })
    const { preloadPaperSounds } = await load()
    preloadPaperSounds()
    await flush()
    preloadPaperSounds()
    expect(fetchFn).toHaveBeenCalledTimes(4)
  })
})

describe('playPaper', () => {
  it('plays through the master gain: a source connected to master, started once', async () => {
    stubFetch()
    const { playPaper } = await load()
    const { mock, engine } = await setup()
    playPaper(engine, 'a')
    await flush()
    const srcs = sources(mock)
    expect(srcs).toHaveLength(1)
    expect(srcs[0].connections).toEqual([engine.master()])
    expect(srcs[0].starts).toHaveLength(1)
    expect(srcs[0].buffer).toEqual({ duration: 0.5 })
  })

  it('has no gain of its own: volume stays the master gain job (nothing bypasses it)', async () => {
    stubFetch()
    const { playPaper } = await load()
    const { mock, engine } = await setup()
    const gainsBefore = mock.nodes.filter(n => n.kind === 'gain').length
    playPaper(engine, 'b')
    await flush()
    expect(mock.nodes.filter(n => n.kind === 'gain')).toHaveLength(gainsBefore)
    const src = sources(mock)[0]
    expect(src.connections).not.toContain(mock.raw.destination)
  })

  it('disconnects the source when it ends', async () => {
    stubFetch()
    const { playPaper } = await load()
    const { mock, engine } = await setup()
    playPaper(engine, 'a')
    await flush()
    const src = sources(mock)[0]
    expect(src.disconnects).toBeUndefined()
    ;(src.onended as () => void)()
    expect(src.disconnects).toBe(1)
  })

  it('fetches a different file for a and for b', async () => {
    const fetchFn = stubFetch()
    const { playPaper } = await load()
    const { mock, engine } = await setup()
    playPaper(engine, 'a')
    await flush()
    playPaper(engine, 'b')
    await flush()
    const urls = fetchFn.mock.calls.map(c => String(c[0]))
    expect(urls.filter(u => u.includes('ui-paper-a'))).toHaveLength(1)
    expect(urls.filter(u => u.includes('ui-paper-b'))).toHaveLength(1)
    expect(sources(mock)).toHaveLength(2)
  })

  it('decodes each sound once however many times it plays', async () => {
    const fetchFn = stubFetch()
    const { playPaper } = await load()
    const { mock, engine, decodeAudioData } = await setup()
    playPaper(engine, 'a')
    await flush()
    playPaper(engine, 'a')
    playPaper(engine, 'a')
    await flush()
    expect(decodeAudioData).toHaveBeenCalledTimes(1)
    expect(fetchFn).toHaveBeenCalledTimes(2) // a and b, from the first call's preload
    expect(sources(mock)).toHaveLength(3)
  })

  it('stays silent and does not throw when decodeAudioData rejects, then decodes again next time', async () => {
    stubFetch()
    const { playPaper } = await load()
    let fail = true
    const { mock, engine, decodeAudioData } = await setup({
      decode: async () => {
        if (fail) throw new Error('bad data')
        return { duration: 0.5 } as AudioBuffer
      },
    })
    expect(() => playPaper(engine, 'a')).not.toThrow()
    await flush()
    expect(sources(mock)).toHaveLength(0)
    fail = false
    playPaper(engine, 'a')
    await flush()
    expect(decodeAudioData).toHaveBeenCalledTimes(2)
    expect(sources(mock)).toHaveLength(1)
  })

  it('stays silent when the file cannot be fetched', async () => {
    stubFetch(async () => {
      throw new Error('offline')
    })
    const { playPaper } = await load()
    const { mock, engine, decodeAudioData } = await setup()
    expect(() => playPaper(engine, 'a')).not.toThrow()
    await flush()
    expect(decodeAudioData).not.toHaveBeenCalled()
    expect(sources(mock)).toHaveLength(0)
  })

  it('stays silent when starting the source throws', async () => {
    stubFetch()
    const { playPaper } = await load()
    const { mock, engine } = await setup()
    mock.raw.createBufferSource = () => {
      throw new Error('boom')
    }
    expect(() => playPaper(engine, 'a')).not.toThrow()
    await flush()
  })

  it('does nothing before audio is unlocked (no context, no master)', async () => {
    const fetchFn = stubFetch()
    const { playPaper } = await load()
    const engine = createAudioEngine({
      createContext: () => makeMockContext().ctx,
    })
    expect(engine.ctx()).toBeNull()
    expect(() => playPaper(engine, 'a')).not.toThrow()
    await flush()
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('resumes a suspended context first, then plays (the first tap of a page)', async () => {
    stubFetch()
    const { playPaper } = await load()
    const { mock, engine, decodeAudioData } = await setup()
    mock.raw.state = 'suspended'
    const resumesBefore = mock.raw.resumeCalls
    playPaper(engine, 'a')
    expect(decodeAudioData).not.toHaveBeenCalled()
    await flush()
    expect(mock.raw.resumeCalls).toBe(resumesBefore + 1)
    expect(sources(mock)).toHaveLength(1)
    expect(sources(mock)[0].starts).toHaveLength(1)
  })

  describe('a resume that resolves late', () => {
    const lateResume = async (delayMs: number | null) => {
      stubFetch()
      const { playPaper } = await load()
      const { mock, engine } = await setup()
      let nowMs = 1000
      vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
      mock.raw.state = 'suspended'
      let finish = () => {}
      mock.raw.resume = () =>
        new Promise<void>(resolve => {
          finish = () => {
            if (delayMs !== null) nowMs += delayMs
            mock.raw.state = 'running'
            resolve()
          }
        })
      playPaper(engine, 'a')
      finish()
      await flush()
      return sources(mock)
    }
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('does not play when the resume resolves more than 500 ms after the request', async () => {
      expect(await lateResume(501)).toHaveLength(0)
    })

    it('plays when the resume resolves within 500 ms', async () => {
      expect(await lateResume(500)).toHaveLength(1)
    })
  })

  it('drops requests that went stale while the file was on its way, and plays the next one', async () => {
    const arrive: (() => void)[] = []
    stubFetch(
      () => new Promise(resolve => arrive.push(() => resolve(okResponse())))
    )
    const { playPaper } = await load()
    const { mock, engine } = await setup()
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    playPaper(engine, 'a')
    playPaper(engine, 'a')
    now += 501
    // asked just before the file arrives: still wanted
    playPaper(engine, 'a')
    arrive.forEach(f => f())
    await flush()
    expect(sources(mock)).toHaveLength(1)
    playPaper(engine, 'a')
    await flush()
    expect(sources(mock)).toHaveLength(2)
    vi.restoreAllMocks()
  })

  it('drops a request whose decoding takes more than 500 ms', async () => {
    stubFetch()
    const { playPaper } = await load()
    let now = 1000
    const { mock, engine } = await setup({
      decode: async () => {
        now += 501
        return { duration: 0.5 }
      },
    })
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    playPaper(engine, 'a')
    await flush()
    expect(sources(mock)).toHaveLength(0)
    vi.restoreAllMocks()
  })

  it('stays silent without throwing when the resume is refused', async () => {
    const fetchFn = stubFetch()
    const { playPaper } = await load()
    const { mock, engine, decodeAudioData } = await setup()
    mock.raw.state = 'suspended'
    mock.raw.resume = async () => {
      throw new Error('refused')
    }
    expect(() => playPaper(engine, 'a')).not.toThrow()
    await flush()
    expect(sources(mock)).toHaveLength(0)
    expect(decodeAudioData).not.toHaveBeenCalled()
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('stays silent when the resume finishes without the context running', async () => {
    stubFetch()
    const { playPaper } = await load()
    const { mock, engine } = await setup()
    mock.raw.state = 'suspended'
    mock.raw.resume = async () => {}
    playPaper(engine, 'a')
    await flush()
    expect(sources(mock)).toHaveLength(0)
  })

  it('does nothing when the engine has a context but no master', async () => {
    stubFetch()
    const { playPaper } = await load()
    const { mock } = await setup()
    const engine = {
      ctx: () => mock.ctx,
      master: () => null,
    } as unknown as Parameters<typeof playPaper>[0]
    playPaper(engine, 'a')
    await flush()
    expect(sources(mock)).toHaveLength(0)
  })
})
