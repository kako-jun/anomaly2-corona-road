import { errorDetail, recordMovieError } from './openingMovieLog'

/** Waits before the automatic retries of a failed download (#537); after the last one the download has failed. */
export const MOVIE_FETCH_RETRY_DELAYS_MS = [1000, 2000]

type Progress = (percent: number | null) => void

const downloadOnce = async (
  url: string,
  signal: AbortSignal,
  onProgress: Progress
): Promise<Blob> => {
  const response = await fetch(url, { signal })
  if (!response.ok || response.status !== 200)
    throw new Error(`Movie fetch failed: ${response.status}`)
  const length = Number(response.headers.get('content-length'))
  if (!response.body) throw new Error('Movie response has no body')
  const reader = response.body.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let received = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    // Kept as read, not copied first (#540): the Blob below makes the one copy. A fetch body hands over a new
    // buffer with every read.
    chunks.push(value as Uint8Array<ArrayBuffer>)
    received += value.byteLength
    if (length > 0 && !signal.aborted)
      onProgress(Math.min(100, Math.round((received * 100) / length)))
  }
  const blob = new Blob(chunks, { type: 'video/mp4' })
  if (!blob.size || (length > 0 && blob.size !== length))
    throw new Error(`Incomplete movie: ${blob.size} of ${length}`)
  return blob
}

const wait = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise(resolve => {
    const done = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done)
  })

/** The whole movie, retried a few times. `null` = aborted, or every attempt failed. */
export const downloadMovie = async (
  url: string,
  signal: AbortSignal,
  onProgress: Progress
): Promise<Blob | null> => {
  for (let attempt = 0; !signal.aborted; attempt++) {
    try {
      const blob = await downloadOnce(url, signal, onProgress)
      return signal.aborted ? null : blob
    } catch (error) {
      if (signal.aborted) break
      recordMovieError({
        route: 'fetch',
        phase: 'download',
        ...errorDetail(error),
      })
      const delay = MOVIE_FETCH_RETRY_DELAYS_MS[attempt]
      if (delay === undefined) break
      onProgress(null)
      await wait(delay, signal)
    }
  }
  return null
}
