import { useCallback, useEffect, useRef, useState } from 'react'
import { Anomaly } from '../types/game'
import { gameAudio } from '../utils/audioEngine'
import { readAudioVolume, saveVolume } from '../utils/audioSettings'
import { playSynth } from '../utils/synthSounds'
import {
  VOICE_IDS,
  VOICE_RETRY_LIMIT,
  voiceWasLoaded,
  holdVoice,
  playVoice,
  probeVoices,
  releaseVoice,
  voiceRetryDelay,
} from '../utils/voiceSounds'
import { HUM_MODES, SOUND_EFFECTS } from '../utils/nonImageEffects'

interface CabinetAudioInput {
  /** No sound at all from now on (the shift's closing has begun). */
  hushed: boolean
  currentCameraIndex: number
  soundAnomalyHere?: Anomaly
  /** The voice anomaly whose decoded buffer should be kept (one at a time). */
  heldVoiceId?: string
  /** A voice anomaly whose file could not be loaded after every retry: the game takes it back (#407). */
  onVoiceUnavailable?: (id: string) => void
}

/** Everything the cabinet sounds by itself (hum, sound anomalies, voices, the switch noise) and the VOL knob. */
export const useCabinetAudio = ({
  hushed,
  currentCameraIndex,
  soundAnomalyHere,
  heldVoiceId,
  onVoiceUnavailable,
}: CabinetAudioInput) => {
  // VOL (#79): 0 is the mute. The engine follows the knob at once; the save is written once the knob rests.
  const [volume, setVolume] = useState(readAudioVolume)
  const volumeDirty = useRef(false)
  const [audioGeneration, setAudioGeneration] = useState(0)
  useEffect(() => {
    let cancelled = false
    let watched: AudioContext | null = null
    const onState = () => {
      if (watched?.state === 'running') setAudioGeneration(n => n + 1)
    }
    const alreadyRunning = gameAudio.ctx()?.state === 'running'
    void gameAudio.unlock().then(() => {
      if (cancelled) return
      watched = gameAudio.ctx()
      void probeVoices()
      watched?.addEventListener('statechange', onState)
      if (!alreadyRunning) onState()
    })
    return () => {
      cancelled = true
      watched?.removeEventListener('statechange', onState)
    }
  }, [])

  const humMode = HUM_MODES[soundAnomalyHere?.id ?? ''] ?? 'normal'
  useEffect(() => {
    if (hushed || humMode === 'off') return
    let cancelled = false
    let stop = () => {}
    void gameAudio.unlock().then(() => {
      if (!cancelled) {
        const sound = playSynth(
          gameAudio,
          humMode === 'loud'
            ? 'humGrow'
            : humMode === 'wobble'
              ? 'wobble'
              : 'hum'
        )
        stop = () => sound?.stop()
      }
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [hushed, humMode, audioGeneration])

  const anomalySoundId = soundAnomalyHere?.id
  const anomalySound = anomalySoundId
    ? SOUND_EFFECTS[anomalySoundId]
    : undefined
  const audible = volume > 0
  // Keep one decoded voice while its anomaly is unreported; free it on report, shift end, silence or unmount.
  // A failed load retries with exponential backoff and gives up after a few tries (a missing or short file is permanent).
  const [voiceLoads, setVoiceLoads] = useState(0)
  useEffect(() => {
    if (!heldVoiceId || hushed || !audible) return
    let cancelled = false
    let timer: number | undefined
    const load = (attempt: number) => {
      void gameAudio
        .unlock()
        .then(() => !cancelled && holdVoice(gameAudio, heldVoiceId))
        .then(ok => {
          if (cancelled) return
          if (ok) setVoiceLoads(n => n + 1)
          else if (attempt + 1 < VOICE_RETRY_LIMIT)
            timer = window.setTimeout(
              () => load(attempt + 1),
              voiceRetryDelay(attempt)
            )
          // A voice decoded once in this shift may have been heard: a failed re-read later does not take it back.
          else if (!voiceWasLoaded(heldVoiceId))
            onVoiceUnavailable?.(heldVoiceId)
        })
    }
    load(0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      releaseVoice(heldVoiceId)
    }
  }, [heldVoiceId, hushed, audible, onVoiceUnavailable])
  useEffect(() => {
    if (!anomalySoundId || !VOICE_IDS.has(anomalySoundId) || hushed || !audible)
      return
    const playing = playVoice(gameAudio, anomalySoundId)
    return () => playing?.stop()
  }, [
    anomalySoundId,
    currentCameraIndex,
    hushed,
    audioGeneration,
    audible,
    voiceLoads,
  ])
  useEffect(() => {
    const sound = anomalySound
    if (!sound || hushed || !audible) return
    let playing: ReturnType<typeof playSynth> = null
    let timer: number
    let cancelled = false
    const play = () => {
      if (cancelled) return
      playing = playSynth(gameAudio, sound)
      if (sound !== 'buzz') {
        // A fresh interval and a fresh sound variation each time: no fixed loop.
        timer = window.setTimeout(play, 9000 + Math.random() * 16000)
      }
    }
    // Deferral avoids consuming a sound during React StrictMode's setup/cleanup probe.
    timer = window.setTimeout(play, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      playing?.stop()
    }
  }, [
    anomalySound,
    anomalySoundId,
    currentCameraIndex,
    hushed,
    audioGeneration,
    audible,
  ])

  const previousCamera = useRef(currentCameraIndex)
  useEffect(() => {
    if (previousCamera.current !== currentCameraIndex && !hushed)
      playSynth(gameAudio, 'static')
    previousCamera.current = currentCameraIndex
  }, [currentCameraIndex, hushed])

  const changeVolume = useCallback((v: number) => {
    gameAudio.setVolume(v)
    volumeDirty.current = true
    setVolume(v)
  }, [])
  useEffect(() => {
    if (!volumeDirty.current) return
    const t = window.setTimeout(() => {
      volumeDirty.current = false
      saveVolume(volume)
    }, 300)
    return () => window.clearTimeout(t)
  }, [volume])
  // leaving the screen inside the 300 ms still saves the last position
  useEffect(
    () => () => {
      if (volumeDirty.current) saveVolume(gameAudio.getVolume())
    },
    []
  )

  return { volume, changeVolume }
}
