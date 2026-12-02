// One line per non-image anomaly saying what the game does with its id, built only from the public helpers the game
// parts use, so the same code gives comparable lines whatever the tables behind those helpers look like.
import type { NonImageEntry } from '../utils/anomalyLedger'
import { planSwitch } from '../utils/cameraSwitch'
import { feedGlitchKindsOf } from '../utils/feedGlitch'
import { FIGURES, FLICKER_PATCHES } from '../utils/feedSprites'
import { hudLabel } from '../utils/hudText'
import { plateNumber } from '../utils/modelPlate'
import {
  hasMonitorEffect,
  monitorEffectPlayable,
} from '../utils/monitorEffects'
import {
  HUM_MODES,
  SOUND_EFFECTS,
  hasNonImageEffect,
  needsSecondFreeCamera,
  reportScopeOf,
} from '../utils/nonImageEffects'
import { VOICE_IDS } from '../utils/voiceSounds'

const figureText = (kind: string): string => {
  const f = FIGURES[kind as keyof typeof FIGURES]
  return f
    ? `(cam${f.camera} ${f.url} ratio=${f.ratio} footY=${f.footY} height=${f.height})`
    : ''
}

const switches = (fx: ReadonlySet<string>): string =>
  (
    [
      ['edge', 'next', 7],
      ['arrow', 'prev', 0],
      ['digit', 3, 7],
      ['auto', 3, 0],
    ] as const
  )
    .map(([source, to, index]) => {
      const p = planSwitch({ source, to }, { fx, index, count: 8, now: 0 })
      return `${p.to}/${p.blocked ? 'blocked' : 'open'}/${p.delayMs}`
    })
    .join(',')

const headings = (fx: ReadonlySet<string>): string =>
  (['TIME', 'REPORTS', 'STRIKES'] as const).map(l => hudLabel(l, fx)).join('|')

export const effectSignature = (entry: NonImageEntry): string => {
  const { id } = entry
  const fx: ReadonlySet<string> = new Set([id])
  const none: ReadonlySet<string> = new Set()
  const out: string[] = [
    entry.anomalyType,
    reportScopeOf(entry.anomalyType),
    hasNonImageEffect(entry) ? 'drawn' : 'not-drawn',
  ]
  if (Object.hasOwn(SOUND_EFFECTS, id)) out.push(`synth:${SOUND_EFFECTS[id]}`)
  if (Object.hasOwn(HUM_MODES, id)) out.push(`hum:${HUM_MODES[id]}`)
  if (VOICE_IDS.has(id)) out.push('voice')
  const kinds = feedGlitchKindsOf(id)
  if (kinds.length > 0)
    out.push(`feed:${kinds.map(k => k + figureText(k)).join('+')}`)
  if (needsSecondFreeCamera(id)) out.push('needs-second-free-camera')
  if (hasMonitorEffect(id)) {
    // [fine pointer, reduced motion]
    const playable = (
      [
        [true, false],
        [false, false],
        [true, true],
        [false, true],
      ] as const
    ).map(([fine, reduced]) =>
      monitorEffectPlayable(id, fine, reduced) ? '1' : '0'
    )
    out.push(`monitor playable=${playable.join('')}`)
  }
  if (headings(fx) !== headings(none)) out.push(`headings:${headings(fx)}`)
  const plate = plateNumber(fx)
  if (plate !== undefined) out.push(`plate:${plate}`)
  if (switches(fx) !== switches(none)) out.push(`switch:${switches(fx)}`)
  return out.join(' ; ')
}

export const lightCutLines = (): string[] =>
  Object.entries(FLICKER_PATCHES).map(
    ([camera, p]) =>
      `cam${camera} ${p.element} ${p.url} x=${p.x} y=${p.y} w=${p.w} h=${p.h}`
  )
