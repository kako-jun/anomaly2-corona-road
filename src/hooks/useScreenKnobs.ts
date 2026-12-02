import { useCallback, useEffect, useRef, useState } from 'react'
import { KNOB_DEFAULT, driftStep } from '../utils/knob'
import { prefersReducedMotion } from '../utils/screenTransition'

/**
 * The BRIGHTNESS and CONTRAST knobs, and the two anomalies that act on them: RT-UI-13 (`knobDrift`) and RT-RULE-04
 * (`knobReversed`). Both flags are booleans so that another anomaly changing does not restart anything.
 */
export const useScreenKnobs = (knobDrift: boolean, knobReversed: boolean) => {
  const [brightness, setBrightness] = useState(KNOB_DEFAULT)
  const [contrast, setContrast] = useState(KNOB_DEFAULT)

  // RT-UI-13 (knob drift): brightness and contrast turn by themselves; a touch (held, or a change within the last
  // 1.5 s) pauses the drift. Reduced motion: a step every 3 s instead of a smooth turn.
  const knobValues = useRef({ b: brightness, c: contrast })
  knobValues.current = { b: brightness, c: contrast }
  const knobTouch = useRef({ held: false, last: 0 })
  // what the player last set (the value before the drift began, until they touch a knob): restored when the effect clears
  const userKnobs = useRef({ b: brightness, c: contrast })
  useEffect(() => {
    if (!knobDrift) return
    const user = userKnobs.current // one object for the whole run (only its fields change)
    const reduced = prefersReducedMotion()
    const tick = reduced ? 3000 : 100
    let dirB: 1 | -1 = Math.random() < 0.5 ? 1 : -1
    let dirC: 1 | -1 = dirB === 1 ? -1 : 1
    const timer = window.setInterval(() => {
      const t = knobTouch.current
      if (t.held || performance.now() - t.last < 1500) return
      const b = driftStep(knobValues.current.b, dirB, reduced ? 12 : 0.7)
      const c = driftStep(knobValues.current.c, dirC, reduced ? 9 : 0.5)
      knobValues.current = { b: b.value, c: c.value }
      dirB = b.dir
      dirC = c.dir
      setBrightness(b.value)
      setContrast(c.value)
    }, tick)
    const down = (e: Event) => {
      if ((e.target as Element | null)?.closest?.('.knob'))
        knobTouch.current.held = true
    }
    const up = () => {
      if (knobTouch.current.held) knobTouch.current.last = performance.now()
      knobTouch.current.held = false
    }
    document.addEventListener('pointerdown', down)
    document.addEventListener('pointerup', up)
    document.addEventListener('pointercancel', up)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('pointerup', up)
      document.removeEventListener('pointercancel', up)
      knobTouch.current = { held: false, last: 0 }
      setBrightness(user.b)
      setContrast(user.c)
    }
  }, [knobDrift])
  // RT-RULE-04 (knobs reversed): the knob turns as always but the picture goes the other way (turn right = darker /
  // weaker). The stored values are flipped when the effect starts and ends, so the picture itself never jumps.
  const [wasReversed, setWasReversed] = useState(false)
  if (wasReversed !== knobReversed) {
    setWasReversed(knobReversed)
    setBrightness(v => 100 - v)
    setContrast(v => 100 - v)
  }
  // what the player last set (userKnobs, RT-UI-13 restores it) is in the same space as the stored values: flip it too, so
  // RT-RULE-04 ending and then RT-UI-13 ending never restores a value from before the flip
  const knobsFlipped = useRef(false)
  useEffect(() => {
    if (knobsFlipped.current === knobReversed) return
    knobsFlipped.current = knobReversed
    userKnobs.current.b = 100 - userKnobs.current.b
    userKnobs.current.c = 100 - userKnobs.current.c
  }, [knobReversed])
  const changeBrightness = useCallback((v: number) => {
    knobTouch.current.last = performance.now()
    userKnobs.current.b = v
    setBrightness(v)
  }, [])
  const changeContrast = useCallback((v: number) => {
    knobTouch.current.last = performance.now()
    userKnobs.current.c = v
    setContrast(v)
  }, [])

  return { brightness, contrast, changeBrightness, changeContrast }
}
