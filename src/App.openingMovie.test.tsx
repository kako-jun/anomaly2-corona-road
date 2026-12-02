// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { WAIT_SKIP_MS } from './utils/downloadMovie'
import { MOVIE_LOG_KEY } from './utils/openingMovieLog'

// A fresh save store per test (the real one keeps the last save in memory); the App itself is imported once.
vi.mock('./utils/saveData', async importOriginal => {
  const actual = await importOriginal<typeof import('./utils/saveData')>()
  const make = () => actual.createSaveStore({ getStorage: () => localStorage })
  const holder = { store: make() }
  return {
    ...actual,
    load: () => holder.store.load(),
    update: (fn: Parameters<typeof actual.update>[0]) =>
      holder.store.update(fn),
    canPersist: () => holder.store.canPersist(),
    probe: () => holder.store.probe(),
    resetStore: () => {
      holder.store = make()
    },
  }
})

const setUpdateSafe = vi.hoisted(() => vi.fn<(safe: boolean) => void>())
vi.mock('./utils/swUpdate', () => ({ setUpdateSafe }))

// The game itself is not under test here: a stand-in whose phase the test sets (idle = title, win = result).
const game = vi.hoisted(() => ({
  initial: 'idle' as 'idle' | 'win',
  // Where a started shift goes, and the way for a test to change the phase afterwards.
  startsAs: 'playing' as 'playing' | 'win',
  set: (_state: string) => {},
}))
vi.mock('./hooks/useGameState', async () => {
  const { useState } = await import('react')
  const stats = {
    currentTime: 0,
    correctReports: 0,
    misreports: 0,
    totalAnomalies: 0,
    detectedAnomalies: 0,
  }
  return {
    useGameState: () => {
      const [gameState, set] = useState<string>(game.initial)
      game.set = set
      return {
        gameState,
        stats,
        cameras: [],
        currentCameraIndex: 0,
        currentCamera: {},
        activeAnomalyHere: undefined,
        activeAnomalies: [],
        feedback: null,
        ending:
          gameState === 'win' ? { closing: 'ending', outcome: 'win' } : null,
        flagEvent: null,
        finishEnding: () => {},
        returnToTitle: () => set('idle'),
        startGame: () => set(game.startsAs),
        switchCamera: () => {},
        reportAnomaly: () => {},
        gameTime: '22:00',
      }
    },
  }
})

const saveData = await import('./utils/saveData')
const resetStore = (saveData as unknown as { resetStore: () => void })
  .resetStore

/** The notice (9 s) and the dip after it, with room to spare. */
const NOTICE_AND_DIP_MS = 9500

const NOTICE_EN = 'The people, groups, and events here are fictional.'

// By its words: the fiction notice is an alert too.
const errorScreen = () => screen.queryByText('The movie could not be played.')

const movieResponse = () =>
  new Response(new Uint8Array([1, 2, 3]), {
    headers: { 'content-length': '3' },
  })

/** Movie reads stay open until `finishDownload()`, which ends every one of them, old and new. */
const stubPendingMovieFetch = () => {
  const open: ((value: Response) => void)[] = []
  const fetchMovie = vi.fn((url: string) =>
    url.includes('/video/opening.mp4')
      ? new Promise<Response>(resolve => {
          open.push(resolve)
        })
      : Promise.reject(new Error('unavailable'))
  )
  vi.stubGlobal('fetch', fetchMovie)
  return {
    fetchMovie,
    finishDownload: () => open.forEach(resolve => resolve(movieResponse())),
  }
}

const renderWithPreloadedMovie = async () => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url.includes('/video/opening.mp4')
        ? Promise.resolve(movieResponse())
        : Promise.reject(new Error('unavailable'))
    )
  )
  const view = render(<App />)
  await act(async () => {})
  expect(URL.createObjectURL).toHaveBeenCalled()
  return view
}

const startOpeningMovie = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  await act(async () => {})
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10000)
  })
  const video = document.querySelector('video')
  expect(video).toBeInTheDocument()
  return video!
}

beforeEach(() => {
  setUpdateSafe.mockClear()
  localStorage.clear()
  resetStore()
  game.initial = 'idle'
  game.startsAs = 'playing'
  window.history.pushState({}, '', '/?transition=none')
  vi.stubGlobal('navigator', { language: 'en-US', languages: ['en-US'] })
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:opening'),
      revokeObjectURL: vi.fn(),
    })
  )
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('shows the warning at once on START, keeps downloading under it, waits on plain noise, then skips once and remembers it', async () => {
  vi.useFakeTimers()
  const { fetchMovie, finishDownload } = stubPendingMovieFetch()
  const { unmount } = render(<App />)
  expect(
    fetchMovie.mock.calls.filter(([url]) => url.includes('/video/opening.mp4'))
  ).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  await act(async () => {})
  // No progress and no button, however long the download takes.
  expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
  expect(document.body.textContent).not.toMatch(/%|Loading|Skip/)
  expect(screen.queryByRole('button')).toBeNull()
  expect(document.querySelector('video')).toBeNull()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10000)
  })
  // The notice is over and the movie is not here: plain noise, nothing to read or press.
  expect(screen.queryByText(NOTICE_EN)).toBeNull()
  expect(document.querySelector('.opening-movie-noise')).not.toBeNull()
  expect(document.querySelector('video')).toBeNull()
  expect(document.body.textContent).toBe('')
  expect(screen.queryByRole('button')).toBeNull()
  expect(
    fetchMovie.mock.calls.filter(([url]) => url.includes('/video/opening.mp4'))
  ).toHaveLength(1)
  await act(async () => {
    finishDownload()
  })
  expect(document.querySelector('video')).not.toBeNull()
  expect(document.querySelector('.opening-movie-noise')).toBeNull()
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
  expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
  expect(saveData.load().flags.opening_movie_seen).toBe(true)
  unmount()
  fetchMovie.mockClear()
  render(<App />)
  expect(
    fetchMovie.mock.calls.filter(([url]) => url.includes('/video/opening.mp4'))
  ).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
})

it('asks for the movie with high priority and holds the other preloads until it has arrived', async () => {
  vi.useFakeTimers()
  const { fetchMovie, finishDownload } = stubPendingMovieFetch()
  render(<App />)
  await act(async () => {})
  const movieCall = fetchMovie.mock.calls.find(([url]) =>
    url.includes('/video/opening.mp4')
  )
  expect(movieCall).toBeDefined()
  expect((movieCall as unknown as [string, RequestInit])[1].priority).toBe(
    'high'
  )
  // While the movie is coming, nothing else is fetched through `fetch` (the paper sounds are one of the held ones).
  expect(
    fetchMovie.mock.calls.filter(([url]) => !url.includes('/video/opening.mp4'))
  ).toHaveLength(0)
  await act(async () => {
    finishDownload()
  })
  expect(
    fetchMovie.mock.calls.filter(([url]) => !url.includes('/video/opening.mp4'))
      .length
  ).toBeGreaterThan(0)
})

it('lets the other preloads begin once the game goes on, even if the movie has not arrived', async () => {
  vi.useFakeTimers()
  const { fetchMovie } = stubPendingMovieFetch()
  game.startsAs = 'playing'
  render(<App />)
  await act(async () => {})
  expect(
    fetchMovie.mock.calls.filter(([url]) => !url.includes('/video/opening.mp4'))
  ).toHaveLength(0)
  act(() => game.set('playing'))
  await act(async () => {})
  expect(
    fetchMovie.mock.calls.filter(([url]) => !url.includes('/video/opening.mp4'))
      .length
  ).toBeGreaterThan(0)
})

it('goes from START to the warning without showing a wait panel once the movie is preloaded', async () => {
  const { container } = await renderWithPreloadedMovie()
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  expect(container.querySelector('.opening-movie-wait')).toBeNull()
  await act(async () => {})
  expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
  expect(container.querySelector('.opening-movie-wait')).toBeNull()
})

it('shows the warning at once while a pending download goes on', async () => {
  vi.useFakeTimers()
  const { finishDownload } = stubPendingMovieFetch()
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  await act(async () => {})
  expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(300))
  expect(document.body.textContent).not.toMatch(/%|Loading|Skip/)
  await act(async () => {
    finishDownload()
  })
  expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
  expect(document.querySelector('video')).not.toBeNull()
  expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull()
})

it('marks the movie as seen when it ends in the foreground', async () => {
  await renderWithPreloadedMovie()
  const video = await startOpeningMovie()
  expect(saveData.load().flags.opening_movie_seen).not.toBe(true)
  vi.spyOn(video, 'ended', 'get').mockReturnValue(true)
  fireEvent.ended(video)
  expect(saveData.load().flags.opening_movie_seen).toBe(true)
  expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
})

it('ignores the end of the movie after pagehide, even if the document still reports visible', async () => {
  await renderWithPreloadedMovie()
  const video = await startOpeningMovie()
  expect(document.visibilityState).toBe('visible')
  fireEvent(window, new Event('pagehide'))
  vi.spyOn(video, 'ended', 'get').mockReturnValue(true)
  fireEvent.ended(video)
  expect(saveData.load().flags.opening_movie_seen).not.toBe(true)
  expect(screen.queryByText('CASE MEMO')).not.toBeInTheDocument()
})

it('replays the opening after closing the app before the movie ends', async () => {
  const { unmount } = await renderWithPreloadedMovie()
  const video = await startOpeningMovie()
  video.currentTime = 10
  unmount()
  resetStore()

  expect(saveData.load().flags.opening_movie_seen).not.toBe(true)
  await renderWithPreloadedMovie()
  const replay = await startOpeningMovie()
  expect(replay.currentTime).toBe(0)
  expect(screen.queryByText('CASE MEMO')).not.toBeInTheDocument()
})

it("gives the waiting noise a skip button only after WAIT_SKIP_MS, and it goes on like the movie's skip", async () => {
  vi.useFakeTimers()
  const { finishDownload } = stubPendingMovieFetch()
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(NOTICE_AND_DIP_MS)
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(WAIT_SKIP_MS - 500)
  })
  expect(document.querySelector('.opening-movie-noise')).not.toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000)
  })
  const skip = screen.getByRole('button', { name: 'Skip' })
  expect(skip).toHaveClass('opening-movie-skip')
  expect(saveData.load().flags.opening_movie_seen).not.toBe(true)
  fireEvent.click(skip)
  expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
  expect(saveData.load().flags.opening_movie_seen).toBe(true)
  // What arrives later is dropped, and START goes straight to the note again.
  await act(async () => {
    finishDownload()
  })
  expect(document.querySelector('video')).toBeNull()
})

it('keeps the noise over the picture until the late movie plays', async () => {
  vi.useFakeTimers()
  const { finishDownload } = stubPendingMovieFetch()
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10000)
  })
  await act(async () => {
    finishDownload()
  })
  expect(document.querySelector('video')).not.toBeNull()
  // play() has been accepted by the stub: the noise has gone with the first playing frame.
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce()
  expect(document.querySelector('.opening-movie-noise')).toBeNull()
})

it('goes to the note after the warning when another tab saw the movie meanwhile', async () => {
  vi.useFakeTimers()
  stubPendingMovieFetch()
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  await act(async () => {})
  saveData.update(cur => ({
    ...cur,
    flags: { ...cur.flags, opening_movie_seen: true },
  }))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10000)
  })
  expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
  expect(document.querySelector('video')).toBeNull()
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
})

it('goes to the note after the warning when another tab saw the movie meanwhile, with the movie preloaded', async () => {
  await renderWithPreloadedMovie()
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  await act(async () => {})
  expect(document.querySelector('video')).not.toBeNull()
  saveData.update(cur => ({
    ...cur,
    flags: { ...cur.flags, opening_movie_seen: true },
  }))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10000)
  })
  expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
  expect(document.querySelector('video')).toBeNull()
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
})

it('offers continuation after a failed download without marking the movie seen', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  // The download is retried by itself first, under the warning, which is not cut short by the failure.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000)
  })
  expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
  expect(errorScreen()).toBeNull()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000)
  })
  expect(errorScreen()).not.toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
  expect(saveData.load().flags.opening_movie_seen).not.toBe(true)
})

it.each([
  ['shifts played', { loops: 2 }],
  ['anomalies found', { foundTotal: 1 }],
  [
    'a last shift',
    {
      lastShift: {
        found: 0,
        fresh: 0,
        misreports: 0,
        durationMs: 1,
        closing: 'dawn' as const,
        raised: [],
      },
    },
  ],
])(
  'never shows the opening to an older save with %s, and records it at START',
  (_, progress) => {
    saveData.update(cur => ({
      ...cur,
      ...progress,
      flags: { existing_story: true },
    }))
    const fetchMovie = vi.fn().mockRejectedValue(new Error('unexpected fetch'))
    vi.stubGlobal('fetch', fetchMovie)
    render(<App />)
    expect(saveData.load().flags).toEqual({ existing_story: true })
    fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    expect(saveData.load().flags).toEqual({
      existing_story: true,
      opening_movie_introduced: true,
      opening_movie_seen: true,
    })
    expect(
      fetchMovie.mock.calls.filter(([url]) =>
        String(url).includes('/video/opening.mp4')
      )
    ).toHaveLength(0)
  }
)

it('saves nothing and asks for no persistent storage just by starting the app', async () => {
  const persist = vi.fn().mockResolvedValue(true)
  vi.stubGlobal('navigator', {
    language: 'en-US',
    languages: ['en-US'],
    storage: { persist },
  })
  const setItem = vi.spyOn(Storage.prototype, 'setItem')
  const { finishDownload } = stubPendingMovieFetch()
  render(<App />)
  await act(async () => finishDownload())
  expect(localStorage.getItem(saveData.SAVE_KEY)).toBeNull()
  expect(setItem.mock.calls.map(([key]) => key)).not.toContain(
    saveData.SAVE_KEY
  )
  expect(persist).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  await act(async () => {})
  expect(saveData.load().flags).toEqual({ opening_movie_introduced: true })
})

it('retries on the next visit after a download error and later game progress', async () => {
  vi.useFakeTimers()
  const fetchMovie = vi.fn().mockRejectedValue(new Error('offline'))
  vi.stubGlobal('fetch', fetchMovie)
  const { unmount } = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10000)
  })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
  saveData.update(cur => ({ ...cur, loops: 1 }))
  unmount()
  fetchMovie.mockClear()
  render(<App />)
  expect(saveData.load().flags.opening_movie_seen).not.toBe(true)
  expect(
    fetchMovie.mock.calls.filter(([url]) =>
      String(url).includes('/video/opening.mp4')
    )
  ).toHaveLength(1)
})

// Retries, the way back to the title, the shared video element and recovery as the player meets them (#537).
describe('download and playback failures (#537)', () => {
  /** A fetch whose movie requests follow `online`. */
  const stubConnection = () => {
    const net = { online: false, movieCalls: 0 }
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (!url.includes('/video/opening.mp4'))
          return Promise.reject(new Error('unavailable'))
        net.movieCalls++
        return net.online
          ? Promise.resolve(movieResponse())
          : Promise.reject(new TypeError('offline'))
      })
    )
    return net
  }
  const advance = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  const click = async (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }))
    await advance(0)
  }
  const goTo = async (state: string) => {
    await act(async () => game.set(state))
    await advance(0)
  }
  const seen = () => Boolean(saveData.load().flags.opening_movie_seen)
  const movieLog = () =>
    JSON.parse(localStorage.getItem(MOVIE_LOG_KEY) ?? '[]') as {
      route: string
      phase: string
    }[]

  beforeEach(() => {
    vi.useFakeTimers()
  })

  it('retries by itself and goes on to the warning without ever asking', async () => {
    const net = stubConnection()
    render(<App />)
    await click('START SHIFT')
    await advance(999)
    expect(net.movieCalls).toBe(1)
    await advance(1)
    expect(net.movieCalls).toBe(2)
    expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
    net.online = true
    await advance(2000)
    expect(net.movieCalls).toBe(3)
    expect(errorScreen()).toBeNull()
    expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
  })

  it('has nothing to skip with while the download is retried', async () => {
    const net = stubConnection()
    render(<App />)
    await click('START SHIFT')
    await advance(500)
    expect(screen.queryByRole('button')).toBeNull()
    await advance(2500)
    expect(net.movieCalls).toBe(3)
  })

  const failThenContinue = async () => {
    game.startsAs = 'win'
    const net = stubConnection()
    render(<App />)
    await click('START SHIFT')
    await advance(10000)
    expect(errorScreen()).not.toBeNull()
    expect(net.movieCalls).toBe(3)
    await click('Continue')
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    await advance(60000)
    expect(net.movieCalls).toBe(3)
    return net
  }

  it('after Continue, fetches again only once the player is back on the title', async () => {
    const net = await failThenContinue()
    net.online = true
    // The note's key starts the shift (at most 5 s of waiting for the cabinet), which here ends at once.
    fireEvent.click(document.querySelector('button.note-btn')!)
    await advance(6000)
    // On the result now (its note has the same heading as the one before the shift), not on the title.
    expect(screen.queryByRole('button', { name: 'START SHIFT' })).toBeNull()
    expect(net.movieCalls).toBe(3)
    await goTo('idle')
    expect(net.movieCalls).toBe(4)
  })

  const resultThenTitle = async (online: boolean) => {
    game.initial = 'win'
    const net = stubConnection()
    net.online = online
    render(<App />)
    await advance(5000)
    return net
  }

  it('fetches again on the way to the title when every read failed elsewhere', async () => {
    const net = await resultThenTitle(false)
    expect(net.movieCalls).toBe(3)
    net.online = true
    await goTo('idle')
    expect(net.movieCalls).toBe(4)
    await click('START SHIFT')
    expect(errorScreen()).toBeNull()
    expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
  })

  it('fetches again at every return while still offline, three reads each', async () => {
    const net = await resultThenTitle(false)
    for (const total of [6, 9]) {
      await goTo('idle')
      await advance(5000)
      expect(net.movieCalls).toBe(total)
      await goTo('win')
    }
  })

  it('does not fetch a second time when the movie is already there', async () => {
    const net = await resultThenTitle(true)
    await goTo('idle')
    await advance(5000)
    expect(net.movieCalls).toBe(1)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
  })

  it.each([0, 500, 1500])(
    'leaves a download still going alone when back on the title at %i ms',
    async at => {
      game.initial = 'win'
      const net = stubConnection()
      render(<App />)
      await advance(at)
      const before = net.movieCalls
      await goTo('idle')
      expect(net.movieCalls).toBe(before)
      await advance(5000)
      expect(net.movieCalls).toBe(3)
    }
  )

  it('does not fetch on the way to the title once the movie has been seen', async () => {
    saveData.update(cur => ({
      ...cur,
      flags: { opening_movie_introduced: true, opening_movie_seen: true },
    }))
    const net = await resultThenTitle(false)
    await goTo('idle')
    await advance(5000)
    expect(net.movieCalls).toBe(0)
  })

  it('does not fetch on the way to the title when another tab saw the movie after the reads failed', async () => {
    const net = await resultThenTitle(false)
    expect(net.movieCalls).toBe(3)
    await act(async () => {
      saveData.update(cur => ({
        ...cur,
        flags: { ...cur.flags, opening_movie_seen: true },
      }))
      window.dispatchEvent(new StorageEvent('storage', { key: null }))
    })
    await goTo('idle')
    await advance(5000)
    expect(net.movieCalls).toBe(3)
  })

  /** All three reads fail while the player only looks at the title. */
  const failOnTitle = async () => {
    const net = stubConnection()
    const view = render(<App />)
    await advance(5000)
    expect(net.movieCalls).toBe(3)
    expect(errorScreen()).toBeNull()
    return { net, view }
  }

  it('reads again at START after a failure on the title, under the warning', async () => {
    const { net } = await failOnTitle()
    let finish!: (response: Response) => void
    const fetchMovie = vi.fn(
      () => new Promise<Response>(resolve => (finish = resolve))
    )
    vi.stubGlobal('fetch', fetchMovie)
    await click('START SHIFT')
    await advance(300)
    expect(net.movieCalls).toBe(3)
    expect(fetchMovie).toHaveBeenCalledOnce()
    expect(errorScreen()).toBeNull()
    expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
    await act(async () => finish(movieResponse()))
    await advance(0)
    expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
    expect(fetchMovie).toHaveBeenCalledOnce()
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    expect(seen()).toBe(false)
  })

  it('asks only after the reads started by START have failed too', async () => {
    const { net } = await failOnTitle()
    await click('START SHIFT')
    await advance(3000)
    expect(net.movieCalls).toBe(6)
    // The warning is shown to the end first.
    expect(errorScreen()).toBeNull()
    await advance(7000)
    expect(errorScreen()).not.toBeNull()
    await advance(60000)
    expect(net.movieCalls).toBe(6)
  })

  it('aborts the read started by START when the app is closed', async () => {
    const { view } = await failOnTitle()
    const signals: AbortSignal[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_: string, init: RequestInit) => {
        signals.push(init.signal!)
        return new Promise<Response>(() => {})
      })
    )
    await click('START SHIFT')
    view.unmount()
    expect(signals.map(s => s.aborted)).toEqual([true])
  })

  it('Retry on the two-choice screen reads once, not twice', async () => {
    const net = stubConnection()
    render(<App />)
    await click('START SHIFT')
    await advance(10000)
    net.online = true
    await click('Retry')
    await advance(5000)
    expect(net.movieCalls).toBe(4)
    expect(seen()).toBe(false)
  })

  it('under StrictMode has one live download at the start and one more per Retry', async () => {
    const signals: AbortSignal[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/video/opening.mp4')) signals.push(init!.signal!)
        return Promise.reject(new TypeError('offline'))
      })
    )
    render(
      <StrictMode>
        <App />
      </StrictMode>
    )
    await advance(0)
    expect(signals.filter(s => !s.aborted)).toHaveLength(1)
    await click('START SHIFT')
    await advance(10000)
    const before = signals.length
    await click('Retry')
    expect(signals.length - before).toBe(1)
  })

  const startNotice = async () => {
    const net = stubConnection()
    net.online = true
    render(<App />)
    await advance(0)
    await click('START SHIFT')
    return net
  }

  it.each(['none', 'fade'])(
    'puts the video under the warning and plays that same element (transition=%s)',
    async mode => {
      window.history.pushState({}, '', `/?transition=${mode}`)
      await startNotice()
      await advance(500)
      expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
      const video = document.querySelector('video')!
      expect(video).not.toBeNull()
      expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
      expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull()
      // 9 s of notice, plus the dip to the movie.
      await advance(9000)
      await advance(500)
      expect(screen.queryByText(NOTICE_EN)).toBeNull()
      expect(document.querySelectorAll('video')).toHaveLength(1)
      expect(document.querySelector('video')).toBe(video)
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce()
      expect(HTMLMediaElement.prototype.load).not.toHaveBeenCalled()
      expect(URL.createObjectURL).toHaveBeenCalledOnce()
      expect(URL.revokeObjectURL).not.toHaveBeenCalled()
      expect(seen()).toBe(false)
    }
  )

  it('keeps a failure under the warning to itself', async () => {
    await startNotice()
    await act(async () => {
      fireEvent.error(document.querySelector('video')!)
    })
    expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
    expect(errorScreen()).toBeNull()
    expect(document.querySelector('.opening-movie-noise')).toBeNull()
    expect(movieLog()).toMatchObject([
      { route: 'media-error', phase: 'prepare' },
    ])
    expect(seen()).toBe(false)
  })

  const startPlayback = async () => {
    const net = await startNotice()
    await advance(10000)
    return { net, video: document.querySelector('video')! }
  }
  const breakForGood = async (video: HTMLVideoElement) => {
    for (let i = 0; i < 3; i++)
      await act(async () => {
        fireEvent.error(video)
      })
  }

  it('asks only after two silent reads, saving nothing about having seen it', async () => {
    const { net, video } = await startPlayback()
    for (let i = 0; i < 2; i++) {
      await act(async () => {
        fireEvent.error(video)
      })
      expect(errorScreen()).toBeNull()
      expect(seen()).toBe(false)
    }
    await act(async () => {
      fireEvent.error(video)
    })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(seen()).toBe(false)
    expect(net.movieCalls).toBe(1)
    await click('Continue')
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    expect(seen()).toBe(false)
    // The log is beside the save, not in it.
    expect(movieLog()).toHaveLength(3)
    expect(JSON.stringify(saveData.load())).not.toContain('media-error')
  })

  it('can start over from the title flow with Retry after a playback failure', async () => {
    const { net, video } = await startPlayback()
    await breakForGood(video)
    await click('Retry')
    expect(net.movieCalls).toBe(2)
    expect(seen()).toBe(false)
    await click('START SHIFT')
    expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
    expect(document.querySelector('video')).not.toBe(video)
  })

  it('saves the movie as seen when skipped under the noise', async () => {
    const { video } = await startPlayback()
    vi.mocked(HTMLMediaElement.prototype.play).mockReturnValue(
      new Promise<void>(() => {})
    )
    await act(async () => {
      fireEvent.error(video)
    })
    expect(document.querySelector('.opening-movie-noise')).not.toBeNull()
    await click('Skip')
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    expect(seen()).toBe(true)
    await advance(60000)
    expect(errorScreen()).toBeNull()
  })

  it('saves the movie as seen when it ends after a recovery', async () => {
    const { video } = await startPlayback()
    await act(async () => {
      fireEvent.error(video)
    })
    expect(seen()).toBe(false)
    vi.spyOn(video, 'ended', 'get').mockReturnValue(true)
    await act(async () => {
      fireEvent.ended(video)
    })
    expect(seen()).toBe(true)
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
  })
})

// What can change while the player waits, reads or watches (#540).
describe('the opening and the rest of the app', () => {
  const advance = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  const click = async (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }))
    await advance(0)
  }
  /** A save written by another tab, and the event this tab gets for it. */
  const otherTab = async (
    change: Parameters<typeof saveData.update>[0],
    key: string | null = saveData.SAVE_KEY
  ) => {
    await act(async () => {
      saveData
        .createSaveStore({ getStorage: () => localStorage })
        .update(change)
      window.dispatchEvent(new StorageEvent('storage', { key }))
    })
    await advance(0)
  }
  const markSeen: Parameters<typeof saveData.update>[0] = cur => ({
    ...cur,
    flags: { ...cur.flags, opening_movie_seen: true },
  })
  const startOverElsewhere: Parameters<typeof saveData.update>[0] = cur => ({
    ...saveData.emptySave(),
    epoch: cur.epoch + 1,
  })
  const reachEnding: Parameters<typeof saveData.update>[0] = cur => ({
    ...cur,
    endingReached: true,
  })
  const onTitle = () => document.querySelector('.start-screen') !== null
  const onMemo = () => screen.queryByText('CASE MEMO') !== null
  const video = () => document.querySelector('video')
  const seen = () => Boolean(saveData.load().flags.opening_movie_seen)

  beforeEach(() => {
    vi.useFakeTimers()
  })

  /** START pressed while the download is still going. */
  const waiting = async () => {
    const pending = stubPendingMovieFetch()
    const view = render(<App />)
    await click('START SHIFT')
    await advance(300)
    return { ...pending, view }
  }
  const finishLate = async (finishDownload: () => void) => {
    await act(async () => finishDownload())
    await advance(0)
  }

  it('gives no way to skip under the warning or on the waiting noise', async () => {
    const { finishDownload } = await waiting()
    expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
    const press = () => {
      fireEvent.click(document.body)
      fireEvent.pointerDown(document.body)
      for (const key of ['Escape', 'Enter', ' '])
        fireEvent.keyDown(document, { key })
    }
    press()
    await advance(0)
    expect(seen()).toBe(false)
    await advance(10000)
    expect(document.querySelector('.opening-movie-noise')).not.toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
    press()
    await advance(0)
    expect(seen()).toBe(false)
    expect(onMemo()).toBe(false)
    await finishLate(finishDownload)
    expect(video()).not.toBeNull()
    expect(seen()).toBe(false)
  })

  it('leaves the title reachable when nothing has been started', () => {
    stubPendingMovieFetch()
    render(<App />)
    expect(document.querySelector('[inert]')).toBeNull()
  })

  it.each([
    ['another tab starts over', startOverElsewhere],
    ['another tab reaches the ending', reachEnding],
  ])('stays on the title when %s during the wait', async (_, change) => {
    const { finishDownload } = await waiting()
    await otherTab(change)
    await finishLate(finishDownload)
    await advance(10000)
    expect(onTitle()).toBe(true)
    expect(video()).toBeNull()
    expect(errorScreen()).toBeNull()
    expect(screen.queryByText(NOTICE_EN)).toBeNull()
  })

  it('goes to the note when another tab saw the movie while the noise waits', async () => {
    const { finishDownload } = await waiting()
    await advance(10000)
    await otherTab(markSeen)
    await finishLate(finishDownload)
    expect(onMemo()).toBe(true)
    expect(errorScreen()).toBeNull()
  })

  const reading = async () => {
    await renderWithPreloadedMovie()
    await click('START SHIFT')
    expect(screen.getByText(NOTICE_EN)).toBeInTheDocument()
  }

  it.each([
    ['another tab starts over', startOverElsewhere],
    ['another tab reaches the ending', reachEnding],
  ])(
    'goes back to the title, never playing, after the notice when %s',
    async (_, change) => {
      await reading()
      await otherTab(change)
      await advance(10000)
      expect(onTitle()).toBe(true)
      expect(onMemo()).toBe(false)
      expect(video()).toBeNull()
      expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
    }
  )

  const watching = async () => {
    await renderWithPreloadedMovie()
    await startOpeningMovie()
  }

  it('skips only with the button at the bottom right of the playing movie', async () => {
    await watching()
    const picture = document.querySelector('.opening-movie-picture')!
    fireEvent.click(picture)
    fireEvent.click(video()!)
    fireEvent.pointerDown(picture)
    for (const key of ['Escape', 'Enter', ' ', 'ArrowRight'])
      fireEvent.keyDown(document, { key })
    await advance(0)
    expect(video()).not.toBeNull()
    expect(seen()).toBe(false)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    await click('Skip')
    expect(seen()).toBe(true)
    expect(onMemo()).toBe(true)
  })

  it('leaves for the note when another tab has seen the movie', async () => {
    await watching()
    await otherTab(markSeen)
    expect(video()).toBeNull()
    expect(onMemo()).toBe(true)
  })

  it('leaves for the title when another tab starts over', async () => {
    await watching()
    await otherTab(startOverElsewhere)
    expect(video()).toBeNull()
    expect(onTitle()).toBe(true)
    expect(onMemo()).toBe(false)
  })

  it('pays no heed to a storage event of another key', async () => {
    await watching()
    await otherTab(markSeen, 'something-else')
    expect(video()).not.toBeNull()
  })

  it('does not save a movie skipped just as another tab started over', async () => {
    await watching()
    // No storage event yet.
    saveData
      .createSaveStore({ getStorage: () => localStorage })
      .update(startOverElsewhere)
    await click('Skip')
    expect(seen()).toBe(false)
  })

  it('closes the note when another tab reaches the ending, and START OVER does not reopen it', async () => {
    await watching()
    await click('Skip')
    expect(onMemo()).toBe(true)
    await otherTab(reachEnding)
    expect(onTitle()).toBe(true)
    await otherTab(startOverElsewhere)
    expect(onTitle()).toBe(true)
    expect(onMemo()).toBe(false)
  })

  const mayReload = () => setUpdateSafe.mock.calls.at(-1)?.[0]

  it('allows the update reload on the title only: not while waiting', async () => {
    stubPendingMovieFetch()
    render(<App />)
    expect(mayReload()).toBe(true)
    await click('START SHIFT')
    expect(mayReload()).toBe(false)
  })

  it('does not allow the update reload under the notice or during the movie', async () => {
    await renderWithPreloadedMovie()
    expect(mayReload()).toBe(true)
    await click('START SHIFT')
    expect(mayReload()).toBe(false)
    setUpdateSafe.mockClear()
    await advance(10000)
    expect(video()).not.toBeNull()
    expect(setUpdateSafe).not.toHaveBeenCalledWith(true)
  })

  it('does not allow the update reload on the error screen, and does again after Retry', async () => {
    const fetchMovie = vi.fn().mockRejectedValue(new TypeError('offline'))
    vi.stubGlobal('fetch', fetchMovie)
    render(<App />)
    await click('START SHIFT')
    await advance(10000)
    expect(mayReload()).toBe(false)
    // The words are the alert; the keys are not part of it.
    expect(screen.getByRole('alert').textContent).toBe(
      'The movie could not be played.'
    )
    for (const name of ['Retry', 'Continue'])
      expect(screen.getByRole('button', { name })).toHaveClass(
        'opening-movie-button'
      )
    await click('Retry')
    expect(mayReload()).toBe(true)
  })
})
