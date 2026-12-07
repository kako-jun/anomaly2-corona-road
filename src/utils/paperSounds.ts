import type { AudioEngine } from './audioEngine'
import { voiceUrl } from './voiceSounds'

/**
 * The sound of a sheet turning (#482), recorded material (generated with AudioGen) instead of a synthesised recipe:
 * a noise burst never sounded like paper. `a` plays when the note opens before a shift (App.tsx), when the share sheet
 * opens (ShareFound.tsx) and on every page turn of the title screen's notes (StartScreen.tsx); `b` plays when the
 * result opens (App.tsx).
 * Both are under 1 s, so they are decoded once and kept (unlike the long voices in voiceSounds.ts). Playing goes
 * through the master gain, so volume 0 is silent; before audio is unlocked nothing happens (a suspended context is resumed first).
 */
export type PaperSound = 'a' | 'b'

/** A sound requested this long ago (while waiting for a resume, the file or its decoding) is no longer wanted. */
const maxDelayMs = 500

const ids: Record<PaperSound, string> = { a: 'ui-paper-a', b: 'ui-paper-b' }
const bytes = new Map<PaperSound, Promise<ArrayBuffer | null>>()
const decoded = new Map<PaperSound, Promise<AudioBuffer | null>>()

/** Fetch the files ahead of time (no AudioContext needed), so the first turn of a page does not wait for the network. */
export const preloadPaperSounds = (): void => {
  if (typeof fetch === 'undefined') return
  ;(Object.keys(ids) as PaperSound[]).forEach(name => {
    if (bytes.has(name)) return
    bytes.set(
      name,
      fetch(voiceUrl(ids[name]))
        .then(r => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null)
        .then(data => {
          // A failed fetch is not remembered: the next call tries again.
          if (!data) bytes.delete(name)
          return data
        })
    )
  })
}

const decode = (
  engine: AudioEngine,
  name: PaperSound
): Promise<AudioBuffer | null> => {
  const ctx = engine.ctx()
  if (!ctx) return Promise.resolve(null)
  let buffer = decoded.get(name)
  if (!buffer) {
    preloadPaperSounds()
    buffer = (bytes.get(name) ?? Promise.resolve(null))
      .then(data => (data ? ctx.decodeAudioData(data.slice(0)) : null))
      .catch(() => null)
      .then(result => {
        if (!result) decoded.delete(name)
        return result
      })
    decoded.set(name, buffer)
  }
  return buffer
}

/**
 * Play one sheet sound once. Does nothing (and never throws) when audio was never unlocked or the file cannot be read.
 * A context that is still suspended (the first tap of a page: the resume started by the gesture has not finished) is
 * resumed here, in the same gesture, and the sound starts once it is running; a refused resume stays silent. A sound
 * that cannot start within 500 ms of the request (resume, fetch and decode together) is dropped, so requests made while
 * the file is still on its way do not play stacked and late.
 */
export const playPaper = (engine: AudioEngine, name: PaperSound): void => {
  const ctx = engine.ctx()
  const master = engine.master()
  if (!ctx || !master) return
  const requestedAt = performance.now()
  const start = () => {
    if (ctx.state !== 'running') return
    void decode(engine, name).then(buffer => {
      // A pending resume (e.g. after an interruption) or a slow fetch may end much later: drop the stale sound instead of playing it late.
      if (!buffer || performance.now() - requestedAt > maxDelayMs) return
      try {
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.connect(master)
        source.onended = () => source.disconnect()
        source.start()
      } catch {
        /* stay silent */
      }
    })
  }
  if (ctx.state === 'running') start()
  else void engine.unlock().then(start, () => {})
}
