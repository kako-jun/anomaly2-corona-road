import { ReactNode } from 'react'
import { GameStats } from '../types/game'
import { cx } from '../utils/cx'
import { DEFAULT_CONFIG } from '../utils/gameConfig'
import { ColonVariant, ghostDigit, hudLabel } from '../utils/hudText'
import { FX } from '../engine/effects'

interface GameHUDProps {
  gameTime: string
  /** The time drawn in the TIME window when RT-UI-05 makes it lie (the timer's accessible name stays the real time). */
  shownTime?: string
  stats: GameStats
  /** The monitor effects running now (RT-UI-02/06/07 headings, RT-UI-17/18 digits; src/utils/monitorEffects.ts). */
  fx?: ReadonlySet<string>
  /** RT-UI-23: how the TIME colon misbehaves (picked by Cabinet when the effect starts). */
  colonVariant?: ColonVariant
}

const NO_FX: ReadonlySet<string> = new Set()

/**
 * The digits of a window. Normally plain text; while RT-UI-17 (drop-out) or RT-UI-18 (ghost) runs, each digit is its
 * own span so the CSS can cut away / smear some of them. The value shown is never changed. `offset` is the index of
 * the first digit of `text` within the whole window, so every window has a cut digit (every second one).
 */
const digits = (
  text: string,
  offset: number,
  fx: ReadonlySet<string>
): ReactNode => {
  const drop = fx.has(FX.digitDrop)
  const ghost = fx.has(FX.digitGhost)
  if (!drop && !ghost) return text
  return [...text].map((ch, i) => (
    <span
      key={i}
      className={cx(
        'dg',
        drop && (offset + i) % 2 === 1 && 'dg--cut',
        ghost && 'dg--ghost'
      )}
    >
      {ch}
      {ghost && (
        <span className="dg__g" aria-hidden="true">
          {ghostDigit(ch)}
        </span>
      )}
    </span>
  ))
}

/** Display windows: TIME / REPORTS (VFD) and STRIKES (lamps). */
export const GameHUD = ({
  gameTime,
  shownTime = gameTime,
  stats,
  fx = NO_FX,
  colonVariant,
}: GameHUDProps) => {
  const max = DEFAULT_CONFIG.maxMisreports
  const [hh, mm] = shownTime.split(':')
  // RT-UI-04: one more strike lamp lit than the real count (the accessible name below keeps the real number)
  const litStrikes = fx.has(FX.extraStrike)
    ? Math.min(max, stats.misreports + 1)
    : stats.misreports
  const correct = String(stats.correctReports)
  const min = String(DEFAULT_CONFIG.minCorrectReports)
  return (
    <div className="row status">
      <div className="cell">
        <div className="label">{hudLabel('TIME', fx)}</div>
        <div className="vfd vfd--center" role="timer" aria-label={gameTime}>
          <span aria-hidden="true">
            {digits(hh, 0, fx)}
            <span
              className={cx(
                'clock-colon',
                fx.has(FX.colonFault) &&
                  colonVariant &&
                  `clock-colon--${colonVariant}`
              )}
            >
              :
            </span>
            {digits(mm, hh.length, fx)}
          </span>
        </div>
      </div>
      <div className="cell">
        <div className="label">{hudLabel('REPORTS', fx)}</div>
        <div className="vfd vfd--center vfd--reports">
          <span>{digits(correct, 0, fx)}</span>
          <span className="dim">/</span>
          <span className="dim">{digits(min, correct.length, fx)}</span>
        </div>
      </div>
      <div className="cell">
        <div className="label">{hudLabel('STRIKES', fx)}</div>
        <div
          className="lamps"
          role="img"
          aria-label={`Strikes ${stats.misreports} of ${max}`}
        >
          {Array.from({ length: max }, (_, i) => (
            <i key={i} className={cx('lamp amber', i < litStrikes && 'on')} />
          ))}
        </div>
      </div>
    </div>
  )
}
