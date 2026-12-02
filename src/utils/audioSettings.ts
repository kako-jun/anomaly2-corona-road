/**
 * Sound settings (#79): the master volume (0..100) lives in the save's `settings.volume` (docs/engine/save-data.md), so it
 * survives START OVER. Volume 0 is the mute (the VOL knob; there is no separate switch).
 * `initGameAudio` is called once at start-up: it applies the saved volume to the shared engine and arms the first-gesture unlock.
 */
import {
  AudioEngine,
  DEFAULT_VOLUME,
  gameAudio,
  installAudioUnlock,
} from './audioEngine'
import { load, update } from './saveData'

export const readAudioVolume = (): number =>
  load().settings?.volume ?? DEFAULT_VOLUME

/**
 * Can the player hear a sound now (#79)? Volume 0 (or below) is silence. The draw leaves `sound` anomalies out while
 * this is false (nobody could find them); one already running stays and can be reported.
 */
export const isAudible = (): boolean => readAudioVolume() > 0

export const initGameAudio = (
  engine: AudioEngine = gameAudio
): (() => void) => {
  engine.setVolume(readAudioVolume())
  return installAudioUnlock(engine)
}

/** Apply a new volume to the engine and save it. Returns the clamped value. */
export const saveVolume = (
  volume: number,
  engine: AudioEngine = gameAudio
): number => {
  engine.setVolume(volume)
  const v = engine.getVolume()
  update(cur => ({ ...cur, settings: { ...cur.settings, volume: v } }))
  return v
}
