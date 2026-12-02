/**
 * What went wrong with the opening movie (#537): written to the console and to a small list on the device, so a
 * one-off failure can be told apart afterwards. Never shown to the player and not part of the save data.
 */
export const MOVIE_LOG_KEY = 'opening-movie-errors'
const MOVIE_LOG_LIMIT = 8

export interface MovieErrorEntry {
  route: 'fetch' | 'media-error' | 'play-rejected' | 'timeout'
  /** `prepare` = under the fiction notice, `play` = the playback itself, `retry` = while reloading. */
  phase: 'download' | 'prepare' | 'play' | 'retry'
  /** The exception's name and message, or the MediaError's code and message. */
  name?: string
  code?: number
  message?: string
  currentTime?: number
  readyState?: number
}

/** `name` / `code` / `message` of an exception or a MediaError. */
export const errorDetail = (
  error: unknown
): Pick<MovieErrorEntry, 'name' | 'code' | 'message'> => {
  if (typeof error !== 'object' || error === null) return {}
  const { name, code, message } = error as Record<string, unknown>
  return {
    ...(typeof name === 'string' ? { name } : {}),
    ...(typeof code === 'number' ? { code } : {}),
    ...(typeof message === 'string' ? { message } : {}),
  }
}

/** The stored list; empty when the stored value cannot be read as one, so a broken value is written over. */
const storedList = (): unknown[] => {
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(MOVIE_LOG_KEY) ?? '[]'
    )
    return Array.isArray(stored) ? stored : []
  } catch {
    return []
  }
}

export const recordMovieError = (entry: MovieErrorEntry): void => {
  // The build and the browser tell reports apart. The record stays in the console and on this device.
  const record = {
    at: new Date().toISOString(),
    version: __BUILD_DATE__,
    userAgent: navigator.userAgent,
    ...entry,
  }
  console.warn('[opening movie]', record)
  try {
    localStorage.setItem(
      MOVIE_LOG_KEY,
      JSON.stringify([...storedList(), record].slice(-MOVIE_LOG_LIMIT))
    )
  } catch {
    // Storage is blocked or full: the console line is all there is.
  }
}
