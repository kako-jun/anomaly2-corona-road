import { useEffect, useRef } from 'react'
import { waveBaseFrequency } from '../utils/waveFrequency'

/**
 * SVG filters for the two feed glitches CSS filters cannot draw (#78): `wave` (the picture is pulled sideways in
 * slices) and `chroma` (red and blue slide apart). Zero-size, mounted only while one of them is shown. A filter on the
 * picture box is referenced as `url(#fg-wave)` / `url(#fg-chroma)` from src/styles/feedGlitch.css.
 */
export const FeedGlitchFilters = ({ wave = false }: { wave?: boolean }) => {
  // reduced motion: the wave stays one still state (nothing moves it), like the CSS glitches
  const still =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const turbulence = useRef<SVGFETurbulenceElement>(null)
  // The wave moves from a frame callback, not an SVG <animate> (#7): Chrome keeps the first period of a SMIL animation
  // on a late-inserted SVG still, so the distortion stood for 3.5 s before it began to move.
  useEffect(() => {
    const el = turbulence.current
    if (!wave || still || !el) return
    let start: number | null = null
    let frame = requestAnimationFrame(function tick(now) {
      start ??= now
      el.setAttribute('baseFrequency', waveBaseFrequency(now - start))
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [wave, still])
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
      style={{ position: 'absolute' }}
    >
      <filter
        id="fg-wave"
        x="0"
        y="0"
        width="100%"
        height="100%"
        colorInterpolationFilters="sRGB"
      >
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.002 0.03"
          numOctaves="1"
          seed="3"
          result="n"
          ref={turbulence}
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="n"
          scale="46"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
      {/* the after-images of a walking figure (#461): smeared sideways only, along the way it walks */}
      <filter id="fg-motion" x="-20%" y="0" width="140%" height="100%">
        <feGaussianBlur stdDeviation="5 0" />
      </filter>
      <filter
        id="fg-chroma"
        x="0"
        y="0"
        width="100%"
        height="100%"
        colorInterpolationFilters="sRGB"
      >
        <feColorMatrix
          in="SourceGraphic"
          type="matrix"
          values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
          result="r"
        />
        <feColorMatrix
          in="SourceGraphic"
          type="matrix"
          values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
          result="g"
        />
        <feColorMatrix
          in="SourceGraphic"
          type="matrix"
          values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
          result="b"
        />
        <feOffset in="r" dx="-9" dy="0" result="r2" />
        <feOffset in="b" dx="9" dy="0" result="b2" />
        <feBlend in="r2" in2="g" mode="screen" result="rg" />
        <feBlend in="rg" in2="b2" mode="screen" />
      </filter>
    </svg>
  )
}
