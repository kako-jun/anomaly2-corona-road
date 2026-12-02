// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorDetail, MOVIE_LOG_KEY, recordMovieError } from './openingMovieLog'

const entry = (message: string) =>
  ({ route: 'fetch', phase: 'download', message }) as const
const stored = () =>
  JSON.parse(localStorage.getItem(MOVIE_LOG_KEY) ?? 'null') as {
    at: string
    message: string
  }[]
const seed = (count: number) =>
  localStorage.setItem(
    MOVIE_LOG_KEY,
    JSON.stringify(
      Array.from({ length: count }, (_, i) => ({ message: `${i}` }))
    )
  )

let warn: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  localStorage.clear()
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  // The shared setup fails a test on console.warn: the expected lines are taken out here.
  warn.mockClear()
  vi.restoreAllMocks()
})

describe('recordMovieError', () => {
  it('writes one record with a time to the console and to the device', () => {
    recordMovieError(entry('first'))
    expect(warn).toHaveBeenCalledOnce()
    expect(warn.mock.calls[0]).toEqual(['[opening movie]', stored()[0]])
    expect(stored()).toHaveLength(1)
    expect(stored()[0]).toMatchObject(entry('first'))
    expect(new Date(stored()[0].at).toISOString()).toBe(stored()[0].at)
  })

  it('records the build and the browser, on the device and in the console only', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('TestBrowser/1')
    const send = vi.fn()
    vi.stubGlobal('fetch', send)
    recordMovieError(entry('first'))
    expect(stored()[0]).toMatchObject({
      version: __BUILD_DATE__,
      userAgent: 'TestBrowser/1',
    })
    expect(__BUILD_DATE__).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(warn.mock.calls[0][1]).toEqual(stored()[0])
    expect(send).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  // The limit is 8: before it, on it and over it.
  it.each([
    [6, 7, '0'],
    [7, 8, '0'],
    [8, 8, '1'],
    [20, 8, '13'],
  ])(
    'with %i stored keeps %i, the oldest being %s',
    (before, after, oldest) => {
      seed(before)
      recordMovieError(entry('new'))
      expect(stored()).toHaveLength(after)
      expect(stored()[0].message).toBe(oldest)
      expect(stored().at(-1)!.message).toBe('new')
    }
  )

  it.each(['{"a":1}', '"text"', 'null', '3'])(
    'starts a new list over a stored value that is not a list: %s',
    value => {
      localStorage.setItem(MOVIE_LOG_KEY, value)
      recordMovieError(entry('new'))
      expect(stored().map(e => e.message)).toEqual(['new'])
    }
  )

  it('starts a new list over a stored value that is not JSON', () => {
    localStorage.setItem(MOVIE_LOG_KEY, '[{"broken')
    recordMovieError(entry('new'))
    expect(stored().map(e => e.message)).toEqual(['new'])
  })

  it.each(['getItem', 'setItem'] as const)(
    'does not throw when storage %s fails, and still writes to the console',
    method => {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException('blocked', 'SecurityError')
      })
      expect(() => recordMovieError(entry('new'))).not.toThrow()
      expect(warn).toHaveBeenCalledOnce()
    }
  )
})

describe('errorDetail', () => {
  it('takes the name and message of an Error', () => {
    expect(errorDetail(new TypeError('x'))).toEqual({
      name: 'TypeError',
      message: 'x',
    })
  })

  it('takes the name, code and message of a DOMException', () => {
    expect(errorDetail(new DOMException('cut', 'AbortError'))).toEqual({
      name: 'AbortError',
      code: 20,
      message: 'cut',
    })
  })

  it('takes the code and message of a MediaError-like object, including an empty message', () => {
    expect(errorDetail({ code: 3, message: '' })).toEqual({
      code: 3,
      message: '',
    })
  })

  it.each([null, undefined, 'text', 4])('is empty for %s', value => {
    expect(errorDetail(value)).toEqual({})
  })

  it('drops fields of the wrong type', () => {
    expect(errorDetail({ name: 1, code: '3', message: {} })).toEqual({})
  })
})
