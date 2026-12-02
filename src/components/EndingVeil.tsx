import { CSSProperties } from 'react'
import { ENDING_FADE } from '../utils/story'

/** #495: the black the screen goes through on the way to the ending's CAM 09. */
export const EndingVeil = ({ dark }: { dark: boolean }) => (
  <div
    className="ending-veil"
    data-dark={dark ? 'true' : 'false'}
    aria-hidden="true"
    style={
      {
        '--ending-veil-ms': `${dark ? ENDING_FADE.outMs : ENDING_FADE.inMs}ms`,
      } as CSSProperties
    }
  />
)
