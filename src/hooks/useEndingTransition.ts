import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../utils/screenTransition'
import { ENDING_CAMERA, ENDING_FADE } from '../utils/story'

/**
 * #495: the change to CAM 09 is slow (fade out, swap while black, fade in). Operations stop at once (`inEnding`, the
 * caller's); everything that makes the ending's picture (the picture, no glitch / effects, the lamps) waits for
 * `endingShown`, which turns true while the screen is black, and the conversation for `endingTalk` (the screen has
 * come up). `setEndingQuiet` is told when the screen has gone black (the sounds go on until then).
 */
export const useEndingTransition = (
  inEnding: boolean,
  setEndingQuiet: (quiet: boolean) => void
) => {
  const [endingShown, setEndingShown] = useState(false)
  const [veilDark, setVeilDark] = useState(false)
  // the closing conversation starts once the screen has come up again
  const [endingTalk, setEndingTalk] = useState(false)
  const preloadRef = useRef<HTMLImageElement | null>(null)
  useEffect(() => {
    if (!inEnding) {
      setEndingShown(false)
      setVeilDark(false)
      setEndingTalk(false)
      setEndingQuiet(false)
      return
    }
    if (prefersReducedMotion()) {
      setEndingShown(true)
      setEndingTalk(true)
      setEndingQuiet(true)
      return
    }
    // keep the reference: an unreferenced Image may be dropped before it has loaded
    preloadRef.current = new Image()
    if (ENDING_CAMERA) preloadRef.current.src = ENDING_CAMERA.image
    setVeilDark(true)
    const quiet = window.setTimeout(
      () => setEndingQuiet(true),
      ENDING_FADE.outMs
    )
    const swap = window.setTimeout(() => {
      setEndingShown(true)
      setVeilDark(false)
    }, ENDING_FADE.outMs + ENDING_FADE.holdMs)
    const talk = window.setTimeout(
      () => setEndingTalk(true),
      ENDING_FADE.outMs + ENDING_FADE.holdMs + ENDING_FADE.inMs
    )
    return () => {
      window.clearTimeout(quiet)
      window.clearTimeout(swap)
      window.clearTimeout(talk)
    }
  }, [inEnding, setEndingQuiet])

  return { endingShown, veilDark, endingTalk }
}
