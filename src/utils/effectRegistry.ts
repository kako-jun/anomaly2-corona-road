import type {
  EffectTable,
  FeedEffect,
  FigureDef,
  FlickerPatch,
  HumMode,
  MonitorEffect,
  StageEffects,
} from '../types/effects'
import type { SynthName } from './synthSounds'
import {
  ENGINE_FEED_KINDS,
  FIGURE_SLOTS,
  FLICKER_ID,
} from '../engine/effects.ts'

/**
 * The merged effect registry (#501 P4): the engine's effects (src/engine/effects.ts) plus the stage's
 * (stage/effects.ts). The game asks only this: feedGlitch.ts (kinds), feedSprites.ts (figures, light cuts),
 * monitorEffects.ts (monitor effects), nonImageEffects.ts (sounds, the hum) and voiceSounds.ts (voices). Pure data and
 * pure checks: vite.config.ts runs the checks against the ledger and the files at build time.
 */
export interface EffectRegistry {
  /** id -> feed effect (playable ones only: a figure or light slot without its material is not here). */
  feed: Readonly<Record<string, FeedEffect>>
  /** Every feed kind, the engine's first, then the figures', then the stage's own. */
  feedKinds: readonly string[]
  /** kind -> the ledger id it draws. */
  feedKindId: Readonly<Record<string, string>>
  monitor: Readonly<Record<string, MonitorEffect>>
  synth: Readonly<Record<string, SynthName>>
  hum: Readonly<Record<string, HumMode>>
  /** The voice ids in the order registered (the order the files are asked for). */
  voices: readonly string[]
  /** kind -> walking figure. */
  figures: Readonly<Record<string, FigureDef>>
  /** camera number -> ceiling-light cut (all eight or none). */
  flicker: Readonly<Record<number, FlickerPatch>>
  /** Engine ids left out because the stage brings no material for them, with the reason. */
  withoutMaterial: Readonly<Record<string, string>>
}

/** The cameras are eight, numbered 1 to 8 (an engine premise, #501). */
const CAMERA_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8]

/** Every id the engine registers (for the collision check), including the material slots. */
const engineIdsOf = (engine: EffectTable): Set<string> =>
  new Set([
    ...Object.keys(engine.feed),
    ...Object.keys(engine.monitor),
    ...Object.keys(engine.sound),
    ...FIGURE_SLOTS,
  ])

/**
 * Merge the engine's registry and the stage's. Throws when the stage registers an id the engine already draws (or an
 * id twice across its tables), a figure for an engine id that is not a figure slot, a kind the engine already has, a
 * kind twice, or light cuts for some cameras only.
 */
export const mergeEffects = (
  engine: EffectTable,
  stage: StageEffects,
  engineKinds: readonly string[] = ENGINE_FEED_KINDS
): EffectRegistry => {
  const engineIds = engineIdsOf(engine)
  const seen = new Map<string, string>()
  const claim = (id: string, table: string) => {
    const where = `stage/effects.ts ${table} "${id}"`
    if (
      engineIds.has(id) &&
      !(table === 'figures' && FIGURE_SLOTS.includes(id))
    )
      throw new Error(
        `${where}: the engine already registers this id (src/engine/effects.ts); a stage adds its own ids only`
      )
    const before = seen.get(id)
    if (before !== undefined)
      throw new Error(`${where}: already registered in ${before}`)
    seen.set(id, table)
  }
  for (const table of ['feed', 'monitor', 'sound'] as const)
    for (const id of Object.keys(stage[table] ?? {})) claim(id, table)
  for (const id of Object.keys(stage.figures ?? {})) {
    if (engineIds.has(id) && !FIGURE_SLOTS.includes(id))
      throw new Error(
        `stage/effects.ts figures "${id}": this engine id is not a walking-figure slot (${FIGURE_SLOTS.join(', ')})`
      )
    claim(id, 'figures')
  }

  const flickerCams = Object.keys(stage.flicker ?? {}).map(Number)
  const strange = flickerCams.filter(n => !CAMERA_NUMBERS.includes(n))
  if (strange.length > 0)
    throw new Error(
      `stage/effects.ts flicker: camera ${strange[0]} does not exist (the cameras are 1 to 8)`
    )
  if (flickerCams.length > 0 && flickerCams.length < CAMERA_NUMBERS.length)
    throw new Error(
      `stage/effects.ts flicker: light cuts for cameras ${flickerCams.join(', ')} only; give all eight cameras one or none (without them ${FLICKER_ID} is left out of the draw)`
    )

  const withoutMaterial: Record<string, string> = {}
  const feed: Record<string, FeedEffect> = {}
  for (const [id, effect] of Object.entries(engine.feed)) {
    if (id === FLICKER_ID && flickerCams.length === 0) {
      withoutMaterial[id] = 'no light cuts (flicker of stage/effects.ts)'
      continue
    }
    feed[id] = effect
  }
  const figures: Record<string, FigureDef> = {}
  const kindOwner = new Map<string, string>()
  const addKind = (kind: string, id: string, where: string) => {
    if (!/^[a-z][a-z0-9-]*$/.test(kind))
      throw new Error(
        `${where}: kind "${kind}" must be lowercase letters, digits and hyphens`
      )
    if (engineKinds.includes(kind))
      throw new Error(
        `${where}: kind "${kind}" is one of the engine's feed kinds; pick another name`
      )
    const other = kindOwner.get(kind)
    if (other !== undefined)
      throw new Error(`${where}: kind "${kind}" is already used by "${other}"`)
    kindOwner.set(kind, id)
  }
  for (const [id, f] of Object.entries(stage.figures ?? {})) {
    const where = `stage/effects.ts figures "${id}"`
    addKind(f.kind, id, where)
    if (!CAMERA_NUMBERS.includes(f.camera))
      throw new Error(
        `${where}: camera ${f.camera} does not exist (the cameras are 1 to 8)`
      )
    figures[f.kind] = f
    feed[id] = { kinds: [f.kind] }
  }
  for (const id of FIGURE_SLOTS)
    if (!(id in feed))
      withoutMaterial[id] = 'no walking figure (figures of stage/effects.ts)'
  for (const [id, effect] of Object.entries(stage.feed ?? {})) {
    if (effect.kinds.length === 0)
      throw new Error(`stage/effects.ts feed "${id}": no kinds`)
    for (const k of effect.kinds)
      addKind(k, id, `stage/effects.ts feed "${id}"`)
    feed[id] = effect
  }

  const feedKindId: Record<string, string> = {}
  for (const [id, effect] of Object.entries(feed))
    for (const k of effect.kinds) feedKindId[k] = id
  const feedKinds = [
    ...engineKinds.filter(k => k in feedKindId),
    ...Object.keys(figures),
    ...Object.values(stage.feed ?? {}).flatMap(e => e.kinds),
  ]

  const synth: Record<string, SynthName> = {}
  const hum: Record<string, HumMode> = {}
  const voices: string[] = []
  for (const [id, s] of [
    ...Object.entries(engine.sound),
    ...Object.entries(stage.sound ?? {}),
  ]) {
    if ('synth' in s) synth[id] = s.synth
    else if ('hum' in s) hum[id] = s.hum
    else voices.push(id)
  }

  return {
    feed,
    feedKinds,
    feedKindId,
    monitor: { ...engine.monitor, ...stage.monitor },
    synth,
    hum,
    voices,
    figures,
    flicker: { ...stage.flicker },
    withoutMaterial,
  }
}

/** The type of ledger entry each table draws. */
const TYPES_OF = {
  feed: ['feed_glitch'],
  monitor: ['ui_corruption', 'rule_break'],
  sound: ['sound'],
} as const

/** Which table of the registry an id is in (undefined = no effect). */
export const tableOf = (
  registry: EffectRegistry,
  id: string
): keyof typeof TYPES_OF | undefined =>
  id in registry.feed
    ? 'feed'
    : id in registry.monitor
      ? 'monitor'
      : id in registry.synth ||
          id in registry.hum ||
          registry.voices.includes(id)
        ? 'sound'
        : undefined

/**
 * The registry against the merged ledger (the build runs it): every registered id is a non-image entry of the right
 * type (a feed effect draws a `feed_glitch`, a monitor effect a `ui_corruption` / `rule_break`, a sound a `sound`); a
 * walking figure stands on its entry's camera; and every produced non-image entry of the STAGE has an effect (an
 * engine entry without one is a material slot the stage did not fill: it is simply not drawn).
 */
export const checkEffectsAgainstLedger = (
  registry: EffectRegistry,
  records: readonly {
    id: string
    kind: string
    status: string
    anomalyType: string
    cameraId?: number
  }[],
  isEngineId: (id: string) => boolean
): void => {
  const byId = new Map(records.map(r => [r.id, r]))
  const registered = [
    ...Object.keys(registry.feed),
    ...Object.keys(registry.monitor),
    ...Object.keys(registry.synth),
    ...Object.keys(registry.hum),
    ...registry.voices,
  ]
  for (const id of registered) {
    const table = tableOf(registry, id)!
    const r = byId.get(id)
    if (!r || r.kind !== 'non_image')
      throw new Error(
        `effect "${id}" (${table}): no non-image entry with this id in the ledger (stage/anomalies.yaml or src/engine/anomalies.yaml)`
      )
    if (!(TYPES_OF[table] as readonly string[]).includes(r.anomalyType))
      throw new Error(
        `effect "${id}" is a ${table} effect but the ledger entry is anomaly_type ${r.anomalyType} (a ${table} effect draws ${TYPES_OF[table].join(' / ')})`
      )
  }
  for (const f of Object.values(registry.figures)) {
    const id = registry.feedKindId[f.kind]
    const camera = byId.get(id)?.cameraId
    if (camera !== f.camera)
      throw new Error(
        `stage/effects.ts figures "${id}": camera ${f.camera} but the ledger entry has ${camera === undefined ? 'no camera_id' : `camera_id CAM${String(camera).padStart(2, '0')}`} (a walking figure belongs to its entry's camera)`
      )
  }
  for (const r of records)
    if (
      r.kind === 'non_image' &&
      r.status === 'produced' &&
      !isEngineId(r.id) &&
      tableOf(registry, r.id) === undefined
    )
      throw new Error(
        `stage/anomalies.yaml entry "${r.id}": produced non-image anomaly with no effect; register it in stage/effects.ts (docs/stage-pack/stage-config.md "非画像異変の足し方") or keep it planned`
      )
}

/**
 * The files the registry names must exist (the build runs it with a lookup in stage/public/ and public/): every
 * figure sheet, every light cut, both files (ogg, m4a) of every voice.
 */
export const missingEffectFiles = (
  registry: EffectRegistry,
  fileExists: (urlPath: string) => boolean
): string[] => {
  const urls = [
    ...Object.values(registry.figures).map(f => f.url),
    ...Object.values(registry.flicker).map(p => p.url),
    ...registry.voices.flatMap(id =>
      ['ogg', 'm4a'].map(ext => `/audio/${id.toLowerCase()}.${ext}`)
    ),
  ]
  return urls.filter(u => !fileExists(u))
}
