/**
 * The moving distortion of RT-FEED-20 (`fg-wave`, src/components/FeedGlitchFilters.tsx): the turbulence's `baseFrequency`
 * goes `0.002 0.03` -> `0.003 0.055` -> `0.002 0.03` over one period, linearly both ways.
 *
 * It is driven from `requestAnimationFrame`, not by an SVG `<animate>`: Chrome leaves the first period (3.5 s) of a
 * SMIL animation on an SVG that was inserted after the page loaded at its base value (#7), so the distortion stood
 * still for 3.5 s and only then began to move. A frame callback moves it from the first frame.
 */
export const WAVE_PERIOD_MS = 3500

const FROM = { x: 0.002, y: 0.03 }
const TO = { x: 0.003, y: 0.055 }

/** The `baseFrequency` value (`"x y"`) `elapsedMs` after the distortion appeared (0 gives the still, base state). */
export const waveBaseFrequency = (elapsedMs: number): string => {
  const phase =
    (((elapsedMs % WAVE_PERIOD_MS) + WAVE_PERIOD_MS) % WAVE_PERIOD_MS) /
    WAVE_PERIOD_MS
  const t = phase < 0.5 ? phase * 2 : 2 - phase * 2
  const x = FROM.x + (TO.x - FROM.x) * t
  const y = FROM.y + (TO.y - FROM.y) * t
  return `${x.toFixed(5)} ${y.toFixed(5)}`
}
