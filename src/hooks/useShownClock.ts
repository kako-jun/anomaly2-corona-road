import { useState } from 'react'
import {
  ClockFault,
  TimeWatch,
  faultedClock,
  pickClockFault,
  watchedClock,
} from '../utils/clockFault'
import { FeedGlitchKind } from '../utils/feedGlitch'

/**
 * The digits drawn in the TIME window: the real `gameTime`, unless RT-UI-05 (`clockOn`) or the watched camera's
 * RT-FEED-07 (`glitchNow`) makes them lie. The state is set while rendering, so the first lying frame is already right.
 */
export const useShownClock = (
  gameTime: string,
  clockOn: boolean,
  glitchNow: FeedGlitchKind | undefined
): string => {
  // RT-UI-05: one kind per run of the effect, and the real time it began at; the digits on screen are the faulted ones
  const [clockFault, setClockFault] = useState<ClockFault | null>(null)
  if (clockOn && !clockFault) setClockFault(pickClockFault(gameTime))
  else if (!clockOn && clockFault) setClockFault(null)
  // RT-FEED-07: on the camera that holds it the TIME stops (or races) from the moment that camera is shown
  const timeKind =
    glitchNow === 'timestop'
      ? 'timestop'
      : glitchNow === 'timefast'
        ? 'timefast'
        : null
  const [timeWatch, setTimeWatch] = useState<TimeWatch | null>(null)
  if (timeKind && timeWatch?.kind !== timeKind)
    setTimeWatch({ kind: timeKind, start: gameTime })
  else if (!timeKind && timeWatch) setTimeWatch(null)
  const shownTime =
    clockOn && clockFault
      ? faultedClock(gameTime, clockFault)
      : timeWatch
        ? watchedClock(gameTime, timeWatch)
        : gameTime
  return shownTime
}
