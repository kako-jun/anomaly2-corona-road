import { useCallback, useEffect, useRef, useState } from 'react'
import { CAMERAS } from '../utils/gameConfig'
import {
  cameraIndexAfter,
  recentAutoAfter,
  type SwitchTo,
} from '../utils/cameraSelect'
import type { RecentAutoSwitch } from '../utils/reportTarget'

/** The watched camera, and the last switch the game made by itself (RT-FEED-15). */
export const useCameraSelection = () => {
  const [currentCameraIndex, setCurrentCameraIndex] = useState(0)
  const currentIndexRef = useRef(currentCameraIndex)
  useEffect(() => {
    currentIndexRef.current = currentCameraIndex
  }, [currentCameraIndex])

  // a Camera report from where a self-switch led still counts for a moment (src/utils/reportTarget.ts)
  const recentAutoRef = useRef<RecentAutoSwitch | null>(null)
  const switchCamera = useCallback((direction: SwitchTo, source?: 'auto') => {
    recentAutoRef.current = recentAutoAfter(
      recentAutoRef.current,
      CAMERAS,
      currentIndexRef.current,
      direction,
      source,
      performance.now()
    )
    setCurrentCameraIndex(prev =>
      cameraIndexAfter(prev, direction, CAMERAS.length)
    )
  }, [])

  return {
    currentCameraIndex,
    setCurrentCameraIndex,
    currentIndexRef,
    recentAutoRef,
    switchCamera,
  }
}
