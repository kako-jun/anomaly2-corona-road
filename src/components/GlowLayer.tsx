import { OverlayPlacement } from '../utils/anomalyOverlay'

/** The inline position of an overlay inside the picture frame. */
export const overlayStyle = (p: OverlayPlacement) => ({
  left: `${p.left}%`,
  top: `${p.top}%`,
  width: `${p.width}%`,
  height: `${p.height}%`,
})

interface GlowLayerProps {
  image: string
  overlay?: OverlayPlacement & { url: string }
}

/**
 * The soft glow (`.glow`): a blurred copy of the picture AS SHOWN (photo and overlay), screened over it (#34). The
 * blur and blend are on this box, not on each image, so the two are composed first; a copy of the photo alone would
 * ghost the object an overlay replaces, and leaving the overlay out of the glow would leave its spot darker.
 * The images are the same resources as the ones below, so they cost no download or second decode.
 */
export const GlowLayer = ({ image, overlay }: GlowLayerProps) => (
  <div className="glow" aria-hidden="true">
    <img src={image} alt="" draggable={false} />
    {overlay && (
      <img
        className="overlay"
        src={overlay.url}
        alt=""
        draggable={false}
        style={overlayStyle(overlay)}
      />
    )}
  </div>
)
