// @vitest-environment jsdom
import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OpeningMovie } from './OpeningMovie'
import { stage } from '@stage/stage.config'
import { MOVIE_LOG_KEY } from '../utils/openingMovieLog'

// Recovery of a failed playback and the preparation under the fiction notice (#537).

let play: ReturnType<typeof vi.spyOn>
let pause: ReturnType<typeof vi.spyOn>
let load: ReturnType<typeof vi.spyOn>
let warn: ReturnType<typeof vi.spyOn>
let visibility: DocumentVisibilityState

const never = () => new Promise<void>(() => {})
/** A play() the test settles itself. */
const deferred = () => {
  let resolve!: () => void
  let reject!: (error: unknown) => void
  const promise = new Promise<void>((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}

const log = () =>
  (
    JSON.parse(localStorage.getItem(MOVIE_LOG_KEY) ?? '[]') as Record<
      string,
      unknown
    >[]
  ).map(({ at: _at, ...rest }) => rest)

const covered = () => document.querySelector('.opening-movie-noise') !== null
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
const flush = () => advance(0)
const setVisibility = (value: DocumentVisibilityState) => {
  visibility = value
  fireEvent(document, new Event('visibilitychange'))
}
const mediaError = async (video: HTMLVideoElement) => {
  await act(async () => {
    fireEvent.error(video)
  })
}
/** jsdom has no `error` property: the element gets the one a browser would have. */
const setError = (video: HTMLVideoElement, error: object | null) =>
  Object.defineProperty(video, 'error', { configurable: true, value: error })

const mount = (
  preparing = false,
  strict = false,
  language: 'ja' | 'en' = 'en'
) => {
  const onFinish = vi.fn()
  const onError = vi.fn()
  const node = (p: boolean) => {
    const movie = (
      <OpeningMovie
        src="blob:movie"
        language={language}
        preparing={p}
        onFinish={onFinish}
        onError={onError}
      />
    )
    return strict ? <StrictMode>{movie}</StrictMode> : movie
  }
  const view = render(node(preparing))
  const video = view.container.querySelector('video')!
  return {
    ...view,
    video,
    onFinish,
    onError,
    begin: async () => {
      view.rerender(node(false))
      await flush()
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(
    () => visibility
  )
  play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  pause = vi
    .spyOn(HTMLMediaElement.prototype, 'pause')
    .mockImplementation(() => {})
  load = vi
    .spyOn(HTMLMediaElement.prototype, 'load')
    .mockImplementation(() => {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  warn.mockClear()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('preparing under the fiction notice', () => {
  it('has the video loading, hidden from assistive technology, without playing or a skip button', async () => {
    const m = mount(true)
    await advance(60000)
    expect(m.video.getAttribute('preload')).toBe('auto')
    expect(play).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { hidden: true })).toBeNull()
    expect(m.container.querySelector('main')).toHaveAttribute(
      'aria-hidden',
      'true'
    )
  })

  it('plays the very same element afterwards, without reading it again', async () => {
    const m = mount(true)
    await m.begin()
    expect(m.container.querySelector('video')).toBe(m.video)
    expect(play).toHaveBeenCalledOnce()
    expect(play.mock.contexts[0]).toBe(m.video)
    expect(load).not.toHaveBeenCalled()
    expect(covered()).toBe(false)
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument()
    expect(m.container.querySelector('main')).not.toHaveAttribute('aria-hidden')
  })

  it('does not finish on an ended event while preparing', () => {
    const m = mount(true)
    vi.spyOn(m.video, 'ended', 'get').mockReturnValue(true)
    fireEvent.ended(m.video)
    expect(m.onFinish).not.toHaveBeenCalled()
  })

  it('reads again once, silently, however often it fails', async () => {
    const m = mount(true)
    setError(m.video, { code: 3, message: 'decode' })
    await mediaError(m.video)
    expect(load).toHaveBeenCalledOnce()
    await mediaError(m.video)
    await mediaError(m.video)
    expect(load).toHaveBeenCalledOnce()
    expect(covered()).toBe(false)
    expect(m.onError).not.toHaveBeenCalled()
    expect(play).not.toHaveBeenCalled()
    expect(log()).toHaveLength(3)
    expect(log()[0]).toEqual({
      version: __BUILD_DATE__,
      userAgent: navigator.userAgent,
      route: 'media-error',
      phase: 'prepare',
      code: 3,
      message: 'decode',
      currentTime: 0,
      readyState: 0,
    })
  })

  it('starts normally when the silent read brought it back', async () => {
    const m = mount(true)
    setError(m.video, { code: 2 })
    await mediaError(m.video)
    setError(m.video, null)
    await m.begin()
    expect(load).toHaveBeenCalledOnce()
    expect(play).toHaveBeenCalledOnce()
    expect(covered()).toBe(false)
  })

  it('recovers under noise when it is still broken as playback starts, keeping both counted reads', async () => {
    const m = mount(true)
    setError(m.video, { code: 4 })
    await mediaError(m.video)
    await mediaError(m.video)
    play.mockImplementation(never)
    await m.begin()
    expect(covered()).toBe(true)
    expect(load).toHaveBeenCalledTimes(2)
    await advance(5000)
    expect(load).toHaveBeenCalledTimes(3)
    expect(m.onError).not.toHaveBeenCalled()
    await advance(5000)
    expect(m.onError).toHaveBeenCalledOnce()
  })

  it('waits until the return when it is broken and the notice ends in the background', async () => {
    const m = mount(true)
    setError(m.video, { code: 4 })
    await mediaError(m.video)
    await mediaError(m.video)
    visibility = 'hidden'
    await m.begin()
    await advance(60000)
    expect(load).toHaveBeenCalledOnce()
    expect(play).not.toHaveBeenCalled()
    play.mockImplementation(never)
    setVisibility('visible')
    expect(load).toHaveBeenCalledTimes(2)
    expect(covered()).toBe(true)
    // That read was not counted: two more follow before giving up.
    await advance(10000)
    expect(load).toHaveBeenCalledTimes(4)
    expect(m.onError).not.toHaveBeenCalled()
    await advance(5000)
    expect(m.onError).toHaveBeenCalledOnce()
  })
})

describe('recovery during playback', () => {
  it('covers the picture, reads the same blob and goes on from the position', async () => {
    const m = mount()
    await flush()
    m.video.currentTime = 12.5
    const retry = deferred()
    play.mockReturnValueOnce(retry.promise)
    await mediaError(m.video)
    expect(covered()).toBe(true)
    expect(load).toHaveBeenCalledOnce()
    expect(play).toHaveBeenCalledTimes(2)
    expect(m.video.getAttribute('src')).toBe('blob:movie')
    // load() starts the element over; the position comes back with the metadata.
    m.video.currentTime = 0
    fireEvent.loadedMetadata(m.video)
    expect(m.video.currentTime).toBe(12.5)
    await act(async () => retry.resolve())
    expect(covered()).toBe(false)
    await advance(60000)
    expect(load).toHaveBeenCalledOnce()
    expect(m.onError).not.toHaveBeenCalled()
  })

  it('does not move the position on a metadata event outside a recovery', async () => {
    const m = mount()
    await flush()
    m.video.currentTime = 3
    fireEvent.loadedMetadata(m.video)
    expect(m.video.currentTime).toBe(3)
  })

  it('keeps the position when the read itself fails at 0', async () => {
    const m = mount()
    await flush()
    m.video.currentTime = 7
    play.mockImplementation(never)
    await mediaError(m.video)
    m.video.currentTime = 0
    await mediaError(m.video)
    m.video.currentTime = 0
    fireEvent.loadedMetadata(m.video)
    expect(m.video.currentTime).toBe(7)
    expect(log().map(e => [e.phase, e.currentTime])).toEqual([
      ['play', 7],
      ['retry', 7],
    ])
  })

  it('recovers a rejected first play() without asking the player', async () => {
    play.mockRejectedValueOnce(new DOMException('no', 'NotSupportedError'))
    const m = mount()
    await flush()
    expect(load).toHaveBeenCalledOnce()
    expect(play).toHaveBeenCalledTimes(2)
    expect(covered()).toBe(false)
    expect(m.onError).not.toHaveBeenCalled()
    expect(log()).toEqual([
      {
        version: __BUILD_DATE__,
        userAgent: navigator.userAgent,
        route: 'play-rejected',
        phase: 'play',
        name: 'NotSupportedError',
        code: 9,
        message: 'no',
        currentTime: 0,
        readyState: 0,
      },
    ])
  })

  it('gives up on the third rejected play(), after exactly two reads', async () => {
    play.mockRejectedValue(new Error('blocked'))
    const m = mount()
    await flush()
    expect(play).toHaveBeenCalledTimes(3)
    expect(load).toHaveBeenCalledTimes(2)
    expect(m.onError).toHaveBeenCalledOnce()
    expect(m.onFinish).not.toHaveBeenCalled()
    expect(log().map(e => e.phase)).toEqual(['play', 'retry', 'retry'])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('counts the two reads over the whole playback, not per failure', async () => {
    const m = mount()
    await flush()
    for (const position of [5, 15]) {
      m.video.currentTime = position
      await mediaError(m.video)
      expect(covered()).toBe(false)
    }
    expect(load).toHaveBeenCalledTimes(2)
    expect(m.onError).not.toHaveBeenCalled()
    await mediaError(m.video)
    expect(load).toHaveBeenCalledTimes(2)
    expect(m.onError).toHaveBeenCalledOnce()
  })

  it('goes on from the newer position at a second, later failure', async () => {
    const m = mount()
    await flush()
    m.video.currentTime = 5
    await mediaError(m.video)
    m.video.currentTime = 15
    play.mockImplementation(never)
    await mediaError(m.video)
    m.video.currentTime = 0
    fireEvent.loadedMetadata(m.video)
    expect(m.video.currentTime).toBe(15)
  })

  it('waits 5 s for each read: not at 4999 ms, at 5000 ms', async () => {
    const m = mount()
    await flush()
    play.mockImplementation(never)
    await mediaError(m.video)
    await advance(4999)
    expect(load).toHaveBeenCalledTimes(1)
    await advance(1)
    expect(load).toHaveBeenCalledTimes(2)
    await advance(4999)
    expect(m.onError).not.toHaveBeenCalled()
    await advance(1)
    expect(m.onError).toHaveBeenCalledOnce()
    expect(log().map(e => e.route)).toEqual([
      'media-error',
      'timeout',
      'timeout',
    ])
  })

  it('stays over after giving up: later errors, rejections, ends and returns do nothing', async () => {
    const m = mount()
    await flush()
    const attempts = [deferred(), deferred()]
    play
      .mockReturnValueOnce(attempts[0].promise)
      .mockReturnValueOnce(attempts[1].promise)
    await mediaError(m.video)
    await mediaError(m.video)
    await mediaError(m.video)
    expect(m.onError).toHaveBeenCalledOnce()
    const calls = [play.mock.calls.length, load.mock.calls.length, log().length]
    await act(async () => attempts[1].reject(new Error('late')))
    await mediaError(m.video)
    vi.spyOn(m.video, 'ended', 'get').mockReturnValue(true)
    fireEvent.ended(m.video)
    setVisibility('hidden')
    setVisibility('visible')
    await advance(60000)
    expect([
      play.mock.calls.length,
      load.mock.calls.length,
      log().length,
    ]).toEqual(calls)
    expect(m.onError).toHaveBeenCalledOnce()
    expect(m.onFinish).not.toHaveBeenCalled()
  })

  it("ignores the older read's late rejection and late success", async () => {
    const m = mount()
    await flush()
    const first = deferred()
    const second = deferred()
    const third = deferred()
    play.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    await mediaError(m.video)
    await mediaError(m.video)
    await act(async () => first.reject(new DOMException('cut', 'AbortError')))
    expect(m.onError).not.toHaveBeenCalled()
    expect(load).toHaveBeenCalledTimes(2)
    expect(log()).toHaveLength(2)
    await act(async () => second.resolve())
    expect(covered()).toBe(false)
    void third
  })

  it("does not uncover on the older read's late success while the newer is pending", async () => {
    const m = mount()
    await flush()
    const first = deferred()
    play.mockReturnValueOnce(first.promise).mockImplementation(never)
    await mediaError(m.video)
    await mediaError(m.video)
    await act(async () => first.resolve())
    expect(covered()).toBe(true)
    await advance(5000)
    expect(m.onError).toHaveBeenCalledOnce()
  })

  it('finishes normally after a recovery', async () => {
    const m = mount()
    await flush()
    await mediaError(m.video)
    vi.spyOn(m.video, 'ended', 'get').mockReturnValue(true)
    fireEvent.ended(m.video)
    expect(m.onFinish).toHaveBeenCalledOnce()
    expect(m.onError).not.toHaveBeenCalled()
  })

  it('can be skipped under the noise, and nothing happens afterwards while the screen fades', async () => {
    const m = mount()
    await flush()
    const retry = deferred()
    play.mockReturnValueOnce(retry.promise)
    await mediaError(m.video)
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(m.onFinish).toHaveBeenCalledOnce()
    await flush()
    expect(vi.getTimerCount()).toBe(0)
    await act(async () => retry.reject(new Error('late')))
    await mediaError(m.video)
    setVisibility('hidden')
    setVisibility('visible')
    await advance(60000)
    expect(load).toHaveBeenCalledOnce()
    expect(m.onError).not.toHaveBeenCalled()
    expect(m.onFinish).toHaveBeenCalledOnce()
  })

  it('leaves no timer and reports nothing after unmount during a read', async () => {
    const m = mount()
    await flush()
    const retry = deferred()
    play.mockReturnValueOnce(retry.promise)
    await mediaError(m.video)
    m.unmount()
    await flush()
    expect(vi.getTimerCount()).toBe(0)
    await act(async () => retry.reject(new Error('late')))
    expect(load).toHaveBeenCalledOnce()
    expect(m.onError).not.toHaveBeenCalled()
  })

  it('hides the subtitle under the noise and shows it again afterwards', async () => {
    const line = stage.title.openingSubtitles![0]
    const m = mount(false, false, 'ja')
    await flush()
    m.video.currentTime = line.start
    fireEvent.timeUpdate(m.video)
    expect(m.container.querySelector('.movie-sub .seg')).not.toBeNull()
    const retry = deferred()
    play.mockReturnValueOnce(retry.promise)
    await mediaError(m.video)
    expect(m.container.querySelector('.movie-sub .seg')).toBeNull()
    expect(m.container.querySelector('.movie-sub')).not.toHaveClass('show')
    await act(async () => retry.resolve())
    expect(m.container.querySelector('.movie-sub .seg')).not.toBeNull()
  })

  it('never writes the error onto the screen', async () => {
    const m = mount()
    await flush()
    setError(m.video, { code: 3, message: 'SECRET-DETAIL' })
    play.mockImplementation(never)
    await mediaError(m.video)
    expect(m.container.textContent).not.toContain('SECRET-DETAIL')
    expect(log()[0]).toMatchObject({ code: 3, message: 'SECRET-DETAIL' })
  })

  it('works the same under StrictMode', async () => {
    const m = mount(false, true)
    await flush()
    const base = load.mock.calls.length
    play.mockImplementation(never)
    await mediaError(m.video)
    expect(load.mock.calls.length - base).toBe(1)
    await advance(10000)
    expect(load.mock.calls.length - base).toBe(2)
    expect(m.onError).toHaveBeenCalledOnce()
  })
})

describe('leaving the app during playback', () => {
  const leave = {
    'hidden tab': [
      () => setVisibility('hidden'),
      () => setVisibility('visible'),
    ],
    pagehide: [
      () => fireEvent(window, new Event('pagehide')),
      () => fireEvent(window, new Event('pageshow')),
    ],
  } as const

  it.each(Object.keys(leave) as (keyof typeof leave)[])(
    '%s stops the clock of a read, and reading on return is not counted',
    async way => {
      const [away, back] = leave[way]
      const m = mount()
      await flush()
      m.video.currentTime = 9
      play.mockImplementation(never)
      await mediaError(m.video)
      await advance(4999)
      away()
      expect(pause).toHaveBeenCalled()
      await advance(60000)
      expect(load).toHaveBeenCalledTimes(1)
      m.video.currentTime = 0
      back()
      expect(load).toHaveBeenCalledTimes(2)
      fireEvent.loadedMetadata(m.video)
      expect(m.video.currentTime).toBe(9)
      // The full 5 s again, and one counted read is still left.
      await advance(4999)
      expect(load).toHaveBeenCalledTimes(2)
      await advance(1)
      expect(load).toHaveBeenCalledTimes(3)
      expect(m.onError).not.toHaveBeenCalled()
      await advance(5000)
      expect(m.onError).toHaveBeenCalledOnce()
    }
  )

  it('many interrupted reads never give up by themselves', async () => {
    const m = mount()
    await flush()
    play.mockImplementation(never)
    await mediaError(m.video)
    for (let i = 0; i < 5; i++) {
      setVisibility('hidden')
      setVisibility('visible')
    }
    expect(m.onError).not.toHaveBeenCalled()
    expect(covered()).toBe(true)
    expect(log()).toHaveLength(1)
  })

  it('ignores a read rejected because the player left', async () => {
    const m = mount()
    await flush()
    const retry = deferred()
    play.mockReturnValueOnce(retry.promise)
    await mediaError(m.video)
    setVisibility('hidden')
    await act(async () => retry.reject(new DOMException('cut', 'AbortError')))
    expect(log()).toHaveLength(1)
    expect(m.onError).not.toHaveBeenCalled()
  })

  it('does not count a media error while away; on return it reads from the position', async () => {
    const m = mount()
    await flush()
    m.video.currentTime = 20
    setVisibility('hidden')
    await mediaError(m.video)
    expect(load).not.toHaveBeenCalled()
    expect(covered()).toBe(false)
    expect(log()).toMatchObject([
      { route: 'media-error', phase: 'play', currentTime: 20 },
    ])
    m.video.currentTime = 0
    play.mockImplementation(never)
    setVisibility('visible')
    expect(load).toHaveBeenCalledOnce()
    expect(covered()).toBe(true)
    fireEvent.loadedMetadata(m.video)
    expect(m.video.currentTime).toBe(20)
    // Two counted reads remain.
    await advance(10000)
    expect(load).toHaveBeenCalledTimes(3)
    expect(m.onError).not.toHaveBeenCalled()
    await advance(5000)
    expect(m.onError).toHaveBeenCalledOnce()
  })

  it('reads again for a background error only once', async () => {
    const m = mount()
    await flush()
    setVisibility('hidden')
    await mediaError(m.video)
    setVisibility('visible')
    await flush()
    setVisibility('hidden')
    setVisibility('visible')
    expect(load).toHaveBeenCalledOnce()
  })
})

describe('subtitles', () => {
  const lines = stage.title.openingSubtitles!
  const shown = (m: ReturnType<typeof mount>, time: number) => {
    m.video.currentTime = time
    fireEvent.timeUpdate(m.video)
    const sub = m.container.querySelector('.movie-sub')!
    expect(sub.classList.contains('show')).toBe(sub.textContent !== '')
    return sub.textContent
  }

  it.each(['ja', 'en'] as const)(
    'shows each %s line from its start up to, not including, its end, and nothing between',
    language => {
      const m = mount(false, false, language)
      expect(lines).toHaveLength(5)
      for (const line of lines) {
        expect(shown(m, line.start - 0.01)).toBe('')
        expect(shown(m, line.start)).toBe(line.text[language])
        expect(shown(m, line.end - 0.01)).toBe(line.text[language])
        expect(shown(m, line.end)).toBe('')
      }
    }
  )

  it('shows English words, wrapped by words, in an English game (#37)', () => {
    const m = mount()
    shown(m, lines[0].start)
    const text = m.container.querySelector('.movie-sub div')!
    expect(text).toHaveAttribute('lang', 'en')
    expect(text).toHaveClass('en')
    expect(text.querySelector('.seg')).toBeNull()
    for (const l of lines)
      expect(l.text.en).toMatch(/^[\x20-\x7e]*[A-Za-z][\x20-\x7e]*$/)
  })

  it('breaks a Japanese line only between phrases, and is read out', () => {
    const m = mount(false, false, 'ja')
    shown(m, lines[0].start)
    const sub = m.container.querySelector('.movie-sub')!
    expect(sub).toHaveAttribute('aria-live', 'polite')
    expect(sub).toHaveAttribute('aria-atomic', 'true')
    expect(sub.querySelector('div')).toHaveAttribute('lang', 'ja')
    expect([...sub.querySelectorAll('.seg')].map(e => e.textContent)).toEqual(
      lines[0].text.ja.split('　')
    )
    expect(m.video).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('refused until the player taps (#540)', () => {
  const refusal = () => new DOMException('not allowed', 'NotAllowedError')
  const playButton = () => screen.queryByRole('button', { name: 'Play' })
  const blockedMount = async () => {
    play.mockRejectedValueOnce(refusal())
    const m = mount()
    await flush()
    return m
  }

  it('offers Play with a word of guidance, without reading again, timing or giving up, and records it', async () => {
    const m = await blockedMount()
    expect(screen.getByRole('alert')).toHaveTextContent('Press Play')
    expect(playButton()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument()
    await advance(60000)
    expect(play).toHaveBeenCalledOnce()
    expect(load).not.toHaveBeenCalled()
    expect(covered()).toBe(false)
    expect(m.onError).not.toHaveBeenCalled()
    expect(m.onFinish).not.toHaveBeenCalled()
    expect(log()).toMatchObject([
      { route: 'play-rejected', phase: 'play', name: 'NotAllowedError' },
    ])
  })

  it('says it in Japanese', async () => {
    play.mockRejectedValueOnce(refusal())
    render(
      <OpeningMovie
        src="blob:movie"
        language="ja"
        onFinish={vi.fn()}
        onError={vi.fn()}
      />
    )
    await flush()
    expect(screen.getByRole('alert')).toHaveTextContent('「再生」')
    expect(screen.getByRole('button', { name: '再生' })).toBeInTheDocument()
  })

  it('calls play() inside the tap itself and takes the panel away', async () => {
    const m = await blockedMount()
    // A native click, outside act(): nothing deferred has run when the handler returns.
    const button = playButton()!
    let callsInHandler = 0
    play.mockImplementation(() => {
      callsInHandler++
      return never()
    })
    fireEvent.click(button)
    expect(callsInHandler).toBe(1)
    expect(play.mock.contexts.at(-1)).toBe(m.video)
    expect(playButton()).toBeNull()
    expect(load).not.toHaveBeenCalled()
  })

  it('offers Play again when the tap is refused too, however often', async () => {
    play.mockRejectedValue(refusal())
    const m = mount()
    await flush()
    for (let i = 0; i < 4; i++) {
      await act(async () => {
        fireEvent.click(playButton()!)
      })
      expect(playButton()).toBeInTheDocument()
    }
    expect(load).not.toHaveBeenCalled()
    expect(m.onError).not.toHaveBeenCalled()
  })

  it('does not try by itself on the way back', async () => {
    await blockedMount()
    setVisibility('hidden')
    setVisibility('visible')
    fireEvent(window, new Event('pagehide'))
    fireEvent(window, new Event('pageshow'))
    expect(play).toHaveBeenCalledOnce()
    expect(playButton()).toBeInTheDocument()
  })

  it('can be skipped while refused', async () => {
    const m = await blockedMount()
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(m.onFinish).toHaveBeenCalledOnce()
  })

  it('stops the clock of a read that is refused, keeps the position and does not count it', async () => {
    const m = mount()
    await flush()
    m.video.currentTime = 8
    play.mockRejectedValueOnce(refusal())
    await mediaError(m.video)
    expect(playButton()).toBeInTheDocument()
    expect(covered()).toBe(false)
    m.video.currentTime = 0
    fireEvent.loadedMetadata(m.video)
    expect(m.video.currentTime).toBe(8)
    await advance(60000)
    expect(load).toHaveBeenCalledOnce()
    expect(m.onError).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(playButton()!)
    })
    expect(playButton()).toBeNull()
    // One counted read is still left.
    await mediaError(m.video)
    expect(load).toHaveBeenCalledTimes(2)
    expect(m.onError).not.toHaveBeenCalled()
  })

  it('recovers as usual when the tap fails for another reason', async () => {
    const m = await blockedMount()
    play.mockRejectedValueOnce(new DOMException('no', 'NotSupportedError'))
    await act(async () => {
      fireEvent.click(playButton()!)
    })
    expect(load).toHaveBeenCalledOnce()
    expect(playButton()).toBeNull()
    expect(m.onError).not.toHaveBeenCalled()
  })

  it('reads again on return when it broke while refused and away', async () => {
    const m = await blockedMount()
    setVisibility('hidden')
    await mediaError(m.video)
    play.mockImplementation(never)
    setVisibility('visible')
    expect(load).toHaveBeenCalledOnce()
    expect(covered()).toBe(true)
    expect(playButton()).toBeNull()
  })
})

describe('ran out while away (#540)', () => {
  const comeBack = async (ended: boolean) => {
    const m = mount()
    await flush()
    Object.defineProperty(m.video, 'duration', { value: 31.5 })
    setVisibility('hidden')
    m.video.currentTime = ended ? 31.5 : 12
    vi.spyOn(m.video, 'ended', 'get').mockReturnValue(ended)
    let playedFrom: number | undefined
    play.mockImplementation(() => {
      playedFrom = m.video.currentTime
      return Promise.resolve()
    })
    setVisibility('visible')
    return { m, playedFrom }
  }

  it('plays only the last 2 s again, and does not count the end it had away', async () => {
    const { m, playedFrom } = await comeBack(true)
    expect(playedFrom).toBe(29.5)
    expect(m.onFinish).not.toHaveBeenCalled()
  })

  it('goes on from where it was when it had not ended', async () => {
    const { playedFrom } = await comeBack(false)
    expect(playedFrom).toBe(12)
  })
})
