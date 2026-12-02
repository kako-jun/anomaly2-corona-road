/**
 * Sound foundation (#79): one shared AudioContext behind a thin wrapper. Master gain -> destination, so a volume or
 * change reaches every sound at once. There is no separate mute: volume 0 is silence
 * (the VOL knob, #79). The browser keeps a context suspended until a user gesture, so
 * `unlock()` (called from the first pointer/key event) creates and resumes it. Anything that fails (no
 * AudioContext, resume refused, a node throwing) is swallowed: the game goes on in silence.
 */

/**
 * Volume the master starts at when the save has none (0..100): 100, the right end of the VOL knob (#499). The knob only
 * scales the game's own sound by volume/100 and cannot amplify past the OS volume, so 100 is the OS volume as it is, i.e.
 * the loudest the game can be; the browser cannot read the OS volume. A volume the player has saved is never changed by
 * this. It is the VOL knob's reset target (Cabinet passes it as resetTo), so it is deliberately not KNOB_DEFAULT (50).
 */
export const DEFAULT_VOLUME = 100
/** Ramp time (s) for volume changes, so they do not click. */
const RAMP_S = 0.03

export interface AudioEngine {
  /** Create (first call) and resume the shared context. Call from a user gesture. Never throws. */
  unlock: () => Promise<void>
  /** The shared context and master node once unlocked; null before, or when audio is unavailable. */
  ctx: () => AudioContext | null
  master: () => GainNode | null
  setVolume: (v: number) => void
  getVolume: () => number
  /** Linear gain the master is meant to have now (volume / 100; 0 at volume 0). */
  effectiveGain: () => number
}

export interface AudioEngineOptions {
  /** Factory for the context; defaults to `new AudioContext()`. Tests inject a mock. */
  createContext?: () => AudioContext
  volume?: number
}

const clampVolume = (v: number): number =>
  Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : DEFAULT_VOLUME

export const createAudioEngine = (
  opts: AudioEngineOptions = {}
): AudioEngine => {
  let volume = clampVolume(opts.volume ?? DEFAULT_VOLUME)
  let context: AudioContext | null = null
  let masterNode: GainNode | null = null
  let failed = false

  const effectiveGain = () => volume / 100

  const applyGain = () => {
    if (!context || !masterNode) return
    try {
      const t = context.currentTime
      masterNode.gain.cancelScheduledValues(t)
      masterNode.gain.setValueAtTime(masterNode.gain.value, t)
      masterNode.gain.linearRampToValueAtTime(effectiveGain(), t + RAMP_S)
    } catch {
      /* silent */
    }
  }

  const build = () => {
    if (context || failed) return
    try {
      const make =
        opts.createContext ??
        (() => {
          const Ctor =
            window.AudioContext ??
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext
          if (!Ctor) throw new Error('no AudioContext')
          return new Ctor()
        })
      context = make()
      masterNode = context.createGain()
      masterNode.gain.value = effectiveGain()
      masterNode.connect(context.destination)
    } catch {
      failed = true
      context = null
      masterNode = null
    }
  }

  return {
    unlock: async () => {
      build()
      if (!context) return
      try {
        if (context.state !== 'running') await context.resume()
      } catch {
        /* a refused resume stays silent; the next gesture tries again */
      }
    },
    ctx: () => context,
    master: () => masterNode,
    setVolume: v => {
      volume = clampVolume(v)
      applyGain()
    },
    getVolume: () => volume,
    effectiveGain,
  }
}

/**
 * Keep the engine running: every user gesture (pointerdown / keydown / touchend) and every return of the page to
 * visible calls `unlock()` when the context is not running, and a context that leaves `running` (iOS interrupts it
 * when the app goes to the background) is resumed on its `statechange`. A resume outside a gesture may be refused;
 * the next gesture then does it. The listeners are installed once and stay until the returned remover is called
 * (they do nothing while running), so there is nothing to leak or re-arm.
 */
export const installAudioUnlock = (
  engine: AudioEngine,
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
  doc: Pick<
    Document,
    'addEventListener' | 'removeEventListener' | 'visibilityState'
  > = document
): (() => void) => {
  const gestures = ['pointerdown', 'keydown', 'touchend'] as const
  let watched: AudioContext | null = null
  const onState = () => {
    if (watched && watched.state !== 'running') void engine.unlock()
  }
  const kick = () => {
    if (engine.ctx()?.state === 'running') return
    void engine.unlock().then(() => {
      const c = engine.ctx()
      if (c && c !== watched) {
        watched = c
        c.addEventListener?.('statechange', onState)
      }
    })
  }
  const onVisible = () => {
    if (doc.visibilityState === 'visible') kick()
  }
  gestures.forEach(e => target.addEventListener(e, kick))
  doc.addEventListener('visibilitychange', onVisible)
  return () => {
    gestures.forEach(e => target.removeEventListener(e, kick))
    doc.removeEventListener('visibilitychange', onVisible)
    watched?.removeEventListener?.('statechange', onState)
    watched = null
  }
}

/** The one engine the game uses. */
export const gameAudio: AudioEngine = createAudioEngine()
