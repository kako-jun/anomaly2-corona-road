import { CSSProperties } from 'react'
import { FeedGlitchKind } from '../utils/feedGlitch'
import {
  FIGURE_FRAMES,
  figureGeometry,
  flickerPlacement,
} from '../utils/feedSprites'

/** The delay between the figure and each of its three after-images (ms). */
const TRAIL_MS = 35
const TRAILS = [1, 2, 3]

interface FeedSpritesProps {
  kind: FeedGlitchKind | undefined
  cameraId: number
}

/**
 * The walking figure of RT-FEED-09 / 30-36 (#461): the figure and its three after-images, drawn on top of the camera's
 * picture inside its frame (so the monitor and the loupe place it the same way). It walks to and fro until it is
 * reported: see feedGlitch.css. Each camera has its own figure; on any other camera nothing is drawn.
 */
export const FeedFigure = ({ kind, cameraId }: FeedSpritesProps) => {
  const g = kind ? figureGeometry(kind, cameraId) : undefined
  if (!kind || !g) return null
  return (
    <>
      {[0, ...TRAILS].map(n => (
        <div
          key={n}
          className={['fig', `fig--${kind}`, n > 0 && 'fig--trail']
            .filter(Boolean)
            .join(' ')}
          data-testid={n === 0 ? 'fig' : 'fig-trail'}
          aria-hidden="true"
          style={
            {
              '--top': g.top,
              '--h': g.height,
              '--w': g.width,
              '--ratio': g.ratio,
              '--n': n,
              '--trail-ms': `${TRAIL_MS}ms`,
              '--sheet': `url(${g.url})`,
              '--frames': FIGURE_FRAMES,
            } as CSSProperties
          }
        >
          <i className="fig__s" />
        </div>
      ))}
    </>
  )
}

/**
 * RT-FEED-10 (#461): a cut of the camera's own ceiling light. It sits right above the base photo and BELOW the glow,
 * like the photo's own pixels, so at normal brightness the picture is exactly the photo (the glow still blooms over it).
 */
export const FlickerPatch = ({ kind, cameraId }: FeedSpritesProps) => {
  const p = kind === 'flicker' ? flickerPlacement(cameraId) : undefined
  if (!p) return null
  return (
    <div
      className="flicker"
      aria-hidden="true"
      data-testid="flicker"
      style={{
        left: `${p.left}%`,
        top: `${p.top}%`,
        width: `${p.width}%`,
        height: `${p.height}%`,
      }}
    >
      <img src={p.url} alt="" draggable={false} />
    </div>
  )
}
