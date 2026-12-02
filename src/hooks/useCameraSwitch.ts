import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AUTO_SWITCH_MS,
  autoTarget,
  planSwitch,
  targetIndex,
  type SwitchRequest,
  type SwitchSource,
} from '../utils/cameraSwitch'
import type { FeedGlitchKind } from '../utils/feedGlitch'

/**
 * The hook side of the one camera-switching entrance (src/utils/cameraSwitch.ts).
 *
 * `request` is what the screen-edge tap, the keys and the CAMERA SELECT keys all call. It plans the move
 * (`planSwitch`), then either drops it (blocked), does it now, or does it after the plan's delay. While a delayed move
 * is waiting, `lampIndex` is where it is going (the selection lamp moves at once) and `currentIndex` is still the
 * picture; a later request is counted from the lamp and replaces the waiting one. `enabled` false (the ending's
 * virtual camera) drops everything and forgets what was waiting.
 *
 * The feed glitch of the camera the player stands on (`glitchHere`) matters to two anomalies (#458): `camlock`
 * (RT-FEED-14) makes the plan carry `lock` (when they arrived), and `autoswitch` (RT-FEED-15) starts a timer that, once
 * `AUTO_SWITCH_MS` have passed since arriving, requests a switch with source 'auto'. The timer waits (starts again)
 * while the REPORT picker is open or a switch of the player's is waiting; it is cleared by leaving the camera, by the
 * report (the glitch goes) and by `enabled` false.
 */
export const useCameraSwitch = (opts: {
  enabled: boolean
  /** True while something must not see the camera change under it (the REPORT picker): a due delayed switch waits. */
  hold?: boolean
  fx: ReadonlySet<string>
  /** The feed glitch kind of the camera the player is on, if any (the forced dev glitch included). */
  glitchHere?: FeedGlitchKind
  currentIndex: number
  count: number
  /** `source` is given only for the game's own switch ('auto'), so the game state can tell it from the player's. */
  onSwitch: (to: number, source?: 'auto') => void
}) => {
  const {
    enabled,
    hold = false,
    fx,
    glitchHere,
    currentIndex,
    count,
    onSwitch,
  } = opts
  const [pending, setPending] = useState<number | null>(null)
  const timer = useRef(0)
  const latest = useRef({
    fx,
    glitchHere,
    currentIndex,
    count,
    onSwitch,
    pending,
    hold,
  })
  latest.current = {
    fx,
    glitchHere,
    currentIndex,
    count,
    onSwitch,
    pending,
    hold,
  }
  // when the player arrived at the camera they are on now (the picture, not the lamp)
  const arrival = useRef({ index: currentIndex, at: performance.now() })
  if (arrival.current.index !== currentIndex)
    arrival.current = { index: currentIndex, at: performance.now() }
  // the target of a delayed switch whose time came while `hold` was on
  const due = useRef<number | null>(null)

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = 0
    due.current = null
    setPending(null)
  }, [])
  const run = useCallback((to: number, source?: SwitchSource) => {
    setPending(null)
    if (source === 'auto') latest.current.onSwitch(to, 'auto')
    else latest.current.onSwitch(to)
  }, [])
  useEffect(() => {
    if (!hold && due.current !== null) {
      const to = due.current
      due.current = null
      run(to)
    }
  }, [hold, run])
  useEffect(() => cancel, [cancel])
  useEffect(() => {
    if (!enabled) cancel()
  }, [enabled, cancel])

  const request = useCallback(
    (req: SwitchRequest) => {
      if (!enabled) return
      const l = latest.current
      const from = l.pending ?? l.currentIndex
      const plan = planSwitch(req, {
        fx: l.fx,
        index: from,
        count: l.count,
        ...(l.glitchHere === 'camlock'
          ? { lock: { arrivedAt: arrival.current.at } }
          : {}),
      })
      if (plan.blocked) return
      const to = targetIndex(plan.to, from, l.count)
      window.clearTimeout(timer.current)
      timer.current = 0
      due.current = null
      if (plan.delayMs <= 0) {
        run(to, req.source)
        return
      }
      setPending(to)
      latest.current.pending = to
      timer.current = window.setTimeout(() => {
        timer.current = 0
        // never lose the switch ("it always switches"), only hold it back while the picker is open
        if (latest.current.hold) due.current = to
        else run(to)
      }, plan.delayMs)
    },
    [enabled, run]
  )

  // RT-FEED-15: the game switches away by itself some time after the player arrives at the camera that holds it.
  const autoOn = glitchHere === 'autoswitch'
  useEffect(() => {
    if (!enabled || !autoOn) return
    let t = 0
    const arm = () => {
      t = window.setTimeout(fire, AUTO_SWITCH_MS)
    }
    const fire = () => {
      const l = latest.current
      // the player's own choice (a waiting switch) and an open REPORT picker come first: try again a full period later
      if (l.hold || l.pending !== null) {
        arm()
        return
      }
      request({ source: 'auto', to: autoTarget(l.currentIndex, l.count) })
    }
    arm()
    return () => window.clearTimeout(t)
  }, [enabled, autoOn, currentIndex, request])

  return { request, lampIndex: pending ?? currentIndex }
}
