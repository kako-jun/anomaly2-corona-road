// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OpeningMovie } from './OpeningMovie'

const playback = () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  const pause = vi
    .spyOn(HTMLMediaElement.prototype, 'pause')
    .mockImplementation(() => {})
  return { play, pause }
}

const visibility = () => {
  const state = vi.spyOn(document, 'visibilityState', 'get')
  return (value: DocumentVisibilityState) => {
    state.mockReturnValue(value)
    fireEvent(document, new Event('visibilitychange'))
  }
}

const renderMovie = () => {
  const finish = vi.fn()
  const error = vi.fn()
  const view = render(
    <OpeningMovie
      src="blob:movie"
      language="en"
      onFinish={finish}
      onError={error}
    />
  )
  return {
    ...view,
    finish,
    error,
    video: view.container.querySelector('video')!,
  }
}

// A failure is read again under noise and recorded (#537): jsdom has neither load() nor a canvas.
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('OpeningMovie', () => {
  it('plays the supplied video silently inline and continues when it ends', () => {
    const play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue()
    const pause = vi
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => {})
    const finish = vi.fn()
    const error = vi.fn()
    const { container, unmount } = render(
      <OpeningMovie
        src="blob:movie"
        language="ja"
        onFinish={finish}
        onError={error}
      />
    )
    const video = container.querySelector('video')!
    expect(video.getAttribute('src')).toBe('blob:movie')
    expect(video.muted).toBe(true)
    expect(video.playsInline).toBe(true)
    expect(play).toHaveBeenCalledOnce()
    vi.spyOn(video, 'ended', 'get').mockReturnValue(true)
    fireEvent.ended(video)
    expect(finish).toHaveBeenCalledOnce()
    expect(error).not.toHaveBeenCalled()
    unmount()
    expect(pause).toHaveBeenCalledOnce()
  })

  it('lets the player skip via the visible button', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    const finish = vi.fn()
    render(
      <OpeningMovie
        src="blob:movie"
        language="ja"
        onFinish={finish}
        onError={vi.fn()}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'スキップ' }))
    expect(finish).toHaveBeenCalledOnce()
  })

  it('pauses when hidden and resumes from the same position when visible', () => {
    const { play, pause } = playback()
    const setVisibility = visibility()
    const { video } = renderMovie()
    expect(play).toHaveBeenCalledOnce()
    video.currentTime = 12

    setVisibility('hidden')
    expect(pause).toHaveBeenCalledOnce()
    setVisibility('visible')

    expect(play).toHaveBeenCalledTimes(2)
    expect(play.mock.contexts).toEqual([video, video])
    expect(video.currentTime).toBe(12)
  })

  it('does not finish when the video ends while the document is hidden', () => {
    playback()
    const setVisibility = visibility()
    const { finish, video } = renderMovie()
    setVisibility('hidden')
    vi.spyOn(video, 'ended', 'get').mockReturnValue(true)

    fireEvent.ended(video)

    expect(finish).not.toHaveBeenCalled()
  })

  it('stays paused after pagehide when visibility changes before pageshow', () => {
    const { play, pause } = playback()
    const setVisibility = visibility()
    renderMovie()

    fireEvent(window, new Event('pagehide'))
    expect(pause).toHaveBeenCalledOnce()
    setVisibility('visible')
    expect(play).toHaveBeenCalledOnce()

    fireEvent(window, new Event('pageshow'))
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('ignores a queued ended event after returning if the video is now playing', () => {
    const { play } = playback()
    const { finish, video } = renderMovie()
    const ended = vi.spyOn(video, 'ended', 'get')
    fireEvent(window, new Event('pagehide'))
    ended.mockReturnValue(true)
    play.mockImplementationOnce(async () => {
      ended.mockReturnValue(false)
    })
    fireEvent(window, new Event('pageshow'))
    expect(play).toHaveBeenCalledTimes(2)
    expect(video.ended).toBe(false)

    fireEvent.ended(video)

    expect(finish).not.toHaveBeenCalled()
  })

  it('stays paused after pageshow while the document is hidden', () => {
    const { play } = playback()
    const setVisibility = visibility()
    renderMovie()

    fireEvent(window, new Event('pagehide'))
    setVisibility('hidden')
    fireEvent(window, new Event('pageshow'))
    expect(play).toHaveBeenCalledOnce()

    setVisibility('visible')
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('ignores the rejected play attempt interrupted by hiding after playback resumes', async () => {
    const { play } = playback()
    let rejectPlay!: (reason: Error) => void
    play.mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectPlay = reject
      })
    )
    const setVisibility = visibility()
    const { error } = renderMovie()
    setVisibility('hidden')
    setVisibility('visible')
    expect(play).toHaveBeenCalledTimes(2)

    await act(async () => {
      rejectPlay(new DOMException('Playback was interrupted', 'AbortError'))
    })

    expect(error).not.toHaveBeenCalled()
  })

  it('reports rejected playback without marking the movie finished', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(
      new Error('blocked')
    )
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    const finish = vi.fn()
    const error = vi.fn()
    render(
      <OpeningMovie
        src="blob:movie"
        language="en"
        onFinish={finish}
        onError={error}
      />
    )
    await waitFor(() => expect(error).toHaveBeenCalledOnce())
    expect(finish).not.toHaveBeenCalled()
  })

  it('does not report a late play rejection after unmount', async () => {
    let reject!: (reason: Error) => void
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockReturnValue(
      new Promise((_, r) => {
        reject = r
      })
    )
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    const error = vi.fn()
    const { unmount } = render(
      <OpeningMovie
        src="blob:movie"
        language="en"
        onFinish={vi.fn()}
        onError={error}
      />
    )
    unmount()
    reject(new Error('blocked'))
    await Promise.resolve()
    expect(error).not.toHaveBeenCalled()
  })
})
