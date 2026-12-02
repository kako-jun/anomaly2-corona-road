import { RefObject } from 'react'
import { PLATE_ALT_PREFIX, PLATE_IMAGE, PLATE_MODEL } from '../utils/modelPlate'

interface CabinetFootProps {
  speakerRef: RefObject<HTMLDivElement>
  /** Digits drawn over the model plate (RT-UI-14 / 28); absent = the plate as printed. */
  plateDigits: string | undefined
}

/** Bottom strip (#304): speaker grille on the left, model plate fixed to the right, one row. */
export const CabinetFoot = ({ speakerRef, plateDigits }: CabinetFootProps) => (
  <div className="cabinet-foot">
    <div className="speaker" aria-hidden="true" ref={speakerRef} />
    <img
      className="model-plate"
      src={PLATE_IMAGE}
      alt={`${PLATE_ALT_PREFIX}${plateDigits ?? PLATE_MODEL}`}
      width={155}
      height={40}
      draggable={false}
    />
    {plateDigits && (
      <svg
        className="plate-num"
        viewBox="0 0 82 80"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <text
          x="79"
          y="77"
          textAnchor="end"
          textLength={plateDigits.length > 2 ? 74 : 70}
          lengthAdjust="spacingAndGlyphs"
        >
          {plateDigits}
        </text>
      </svg>
    )}
  </div>
)
