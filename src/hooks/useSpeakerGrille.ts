import { RefObject, useEffect } from 'react'

/**
 * RT-UI-27 (speaker holes checkered): the CSS mask must line up with the hole tile, so the number of holes in a row is
 * written on the grille (the tile is 9/7 of the row pitch --hole-p wide; the browser fits a whole number of them).
 */
export const useSpeakerGrille = (
  speakerRef: RefObject<HTMLDivElement>,
  speakerChecker: boolean
) => {
  useEffect(() => {
    const el = speakerRef.current
    if (!speakerChecker || !el) return
    const fit = () => {
      const pitch = parseFloat(
        getComputedStyle(el).getPropertyValue('--hole-p')
      )
      const cols = Math.max(1, Math.round(el.clientWidth / ((pitch * 9) / 7)))
      if (Number.isFinite(cols) && el.clientWidth > 0)
        el.style.setProperty('--speaker-cols', String(cols))
    }
    fit()
    const ro =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    ro?.observe(el)
    return () => {
      ro?.disconnect()
      el.style.removeProperty('--speaker-cols')
    }
  }, [speakerChecker, speakerRef])
}
