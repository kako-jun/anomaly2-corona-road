import { useCallback, useRef, useState } from 'react'
import { PERSON_FLAGS } from '../utils/story'
import type { FlagEvent } from './useSubtitle'

/** Remember the persons' flags (the story's steps and its final person) among `names` (investigation note, #297). */
const noteStageFlags = (into: string[], names: string[]) => {
  for (const n of names) {
    if (PERSON_FLAGS.includes(n) && !into.includes(n)) into.push(n)
  }
}

/** The flags that rise during a shift: handed to the subtitles as events, and kept for the investigation note. */
export const useFlagEvents = () => {
  const [flagEvent, setFlagEvent] = useState<FlagEvent | null>(null)
  const flagSeqRef = useRef(0)
  // The story-stage flags raised in this shift (investigation note, #297).
  const raisedRef = useRef<string[]>([])

  /** A new shift: `raised` are the flags that rose at its start (none = the last shift's event is cleared). */
  const beginShiftFlags = useCallback((raised: string[]) => {
    raisedRef.current = []
    noteStageFlags(raisedRef.current, raised)
    flagSeqRef.current += 1
    setFlagEvent(
      raised.length > 0 ? { seq: flagSeqRef.current, flags: raised } : null
    )
  }, [])

  /** Flags that just rose during the shift (none = nothing happens). */
  const raiseFlags = useCallback((raised: string[]) => {
    noteStageFlags(raisedRef.current, raised)
    if (raised.length > 0) {
      flagSeqRef.current += 1
      setFlagEvent({ seq: flagSeqRef.current, flags: raised })
    }
  }, [])

  /** A flag raised by the game itself (a trigger, #430): hand it to the subtitles like a flag that rose by a report. */
  const announce = useCallback(
    (flag: string | null) => {
      if (flag !== null) raiseFlags([flag])
    },
    [raiseFlags]
  )

  return { flagEvent, raisedRef, beginShiftFlags, raiseFlags, announce }
}
