import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import { STAGE_DIR } from './stageDir.ts'

// NOTE: scripts/*.mjs import this file via Node's type stripping (like anomalyLedger.ts). Use only erasable
// TypeScript here. It reads files, so only the build (vite.config.ts), the scripts and the tests import it; the game
// itself sees the merged ledger through `virtual:anomalies` / `virtual:non-image-anomalies`.

/**
 * The anomaly ledger is two files (#501 P4), merged at build time into the one list every reader sees:
 *  - the engine's (`src/engine/anomalies.yaml`): the non-image anomalies shipped with the engine (RT-*: the cabinet,
 *    the feed, sounds, the rules), written without anything of a stage;
 *  - the stage's (`stage/anomalies.yaml`): the image anomalies and the stage's own non-image ones, plus
 *    `engine_overrides`, the stage's wording / categories / gates for engine entries, and `engine_insertions`, the
 *    stage's own non-image entries that stand between the engine's.
 * The merged list is the stage's `anomalies` first, then the engine's (each with the stage's override applied, each
 * followed by what the stage inserts after it), so the order (and with it every draw that walks the list) is the one
 * the single ledger had.
 */
export const ENGINE_LEDGER_PATH = 'src/engine/anomalies.yaml'
export const STAGE_LEDGER_PATH = `${STAGE_DIR}/anomalies.yaml`

/**
 * Ids of the engine's entries. A stage's `anomalies` list may not take this prefix; an entry of `engine_insertions`
 * may (an id that moved from the engine to the stage is kept, so saved ids stay valid), but never an id the engine has.
 * Whether an entry is the engine's is therefore decided by the engine ledger (`engineIdsIn`), not by the prefix.
 */
export const ENGINE_ID = /^RT-/

/**
 * What a stage may override on an engine entry (`engine_overrides.<id>.<key>`; `null` removes the key). The rest
 * (`id`, `kind`, `anomaly_type`, `camera_id`, `exclusive`) is the engine's: the effect is drawn from it.
 */
export const OVERRIDE_KEYS = [
  'status',
  'category',
  'memo',
  'memo_flag',
  'memo_image',
  'unlock',
  'group',
  'detail',
  'note',
] as const

/** Keys that name something of a stage (a flag, a group, a scribble file): never on an engine entry itself. */
export const STAGE_ONLY_KEYS = [
  'unlock',
  'group',
  'story_flag',
  'memo_flag',
  'memo_image',
] as const

type Raw = Record<string, unknown>

const isMapping = (v: unknown): v is Raw =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const listOf = (doc: unknown, file: string, allowed: string[]): unknown[] => {
  if (!isMapping(doc) || !Array.isArray(doc.anomalies))
    throw new Error(`${file}: top-level "anomalies" list is missing`)
  const extra = Object.keys(doc).filter(k => !allowed.includes(k))
  if (extra.length > 0)
    throw new Error(
      `${file}: unknown top-level key "${extra[0]}" (allowed: ${allowed.join(', ')})`
    )
  return doc.anomalies
}

const idOf = (raw: unknown): string | undefined =>
  isMapping(raw) && typeof raw.id === 'string' ? raw.id.trim() : undefined

/**
 * The stage's `engine_insertions` (`[{ after: <engine id>, anomalies: [entry, ...] }]`) as anchor id -> entries.
 * Each anchor is an engine entry and is named once; each entry is a non-image entry whose id the engine does not have
 * and the stage's `anomalies` list does not hold.
 */
const insertionsOf = (
  doc: unknown,
  engineIds: ReadonlySet<string>,
  stageIds: ReadonlySet<string>
): Map<string, unknown[]> => {
  const at = `${STAGE_LEDGER_PATH} engine_insertions`
  const blocks = doc ?? []
  if (!Array.isArray(blocks))
    throw new Error(`${at}: must be a list of { after, anomalies }`)
  const out = new Map<string, unknown[]>()
  const seen = new Set<string>()
  blocks.forEach((block, i) => {
    if (
      !isMapping(block) ||
      typeof block.after !== 'string' ||
      !Array.isArray(block.anomalies) ||
      block.anomalies.length === 0 ||
      Object.keys(block).some(k => k !== 'after' && k !== 'anomalies')
    )
      throw new Error(
        `${at}[${i}]: must be { after: <engine id>, anomalies: [at least one entry] } and nothing else`
      )
    const { after } = block
    if (!engineIds.has(after))
      throw new Error(
        `${at}[${i}] after "${after}": no such engine entry in ${ENGINE_LEDGER_PATH}`
      )
    if (out.has(after))
      throw new Error(
        `${at}[${i}] after "${after}": listed twice (put the entries in one list, in the order wanted)`
      )
    for (const raw of block.anomalies as unknown[]) {
      const id = idOf(raw)
      if (id === undefined)
        throw new Error(`${at} after "${after}": an entry has no id`)
      const where = `${at} entry "${id}"`
      if (engineIds.has(id))
        throw new Error(
          `${where}: the id is also in ${ENGINE_LEDGER_PATH} (an id may be in one ledger only)`
        )
      if (stageIds.has(id) || seen.has(id))
        throw new Error(`${where}: the id is in the stage's ledger twice`)
      if ((raw as Raw).kind !== 'non_image')
        throw new Error(
          `${where}: only non-image anomalies (kind: non_image) are inserted among the engine's; others go in "anomalies"`
        )
      seen.add(id)
    }
    out.set(after, block.anomalies as unknown[])
  })
  return out
}

/** The ids of the engine's ledger (parsed YAML): what is the engine's own, whatever the prefix of a stage's entry. */
export const engineIdsIn = (engineDoc: unknown): ReadonlySet<string> =>
  new Set(
    listOf(engineDoc, ENGINE_LEDGER_PATH, ['anomalies']).flatMap(
      raw => idOf(raw) ?? []
    )
  )

/**
 * Merge the engine's ledger and the stage's into the `{ anomalies }` document the parser reads
 * (`parseLedgerRecords`). Throws a message naming the file and the id when: an engine entry is not a non-image entry,
 * has no RT-* id or carries a stage key; an entry of the stage's `anomalies` takes an RT-* id; an id is in both; an
 * override or an insertion names an id the engine does not have, an override a key a stage may not override, or an
 * insertion is not as `insertionsOf` asks. The rest of each entry is checked by the parser as before.
 */
export const mergeLedgers = (
  engineDoc: unknown,
  stageDoc: unknown
): { anomalies: unknown[] } => {
  const engine = listOf(engineDoc, ENGINE_LEDGER_PATH, ['anomalies'])
  const stageList = listOf(stageDoc, STAGE_LEDGER_PATH, [
    'anomalies',
    'engine_overrides',
    'engine_insertions',
  ])
  const engineIds = new Set<string>()
  engine.forEach((raw, i) => {
    const id = idOf(raw)
    const where = `${ENGINE_LEDGER_PATH} entry ${id ? `"${id}"` : `at index ${i} (no id)`}`
    if (!id || !ENGINE_ID.test(id))
      throw new Error(`${where}: an engine entry's id starts with RT-`)
    const rec = raw as Raw
    if (rec.kind !== 'non_image')
      throw new Error(
        `${where}: the engine ships only non-image anomalies (kind: non_image); image anomalies belong to the stage`
      )
    const stageKey = STAGE_ONLY_KEYS.find(k => rec[k] !== undefined)
    if (stageKey)
      throw new Error(
        `${where}: "${stageKey}" names something of a stage; set it from the stage with engine_overrides`
      )
    engineIds.add(id)
  })
  stageList.forEach((raw, i) => {
    const id = idOf(raw)
    if (id === undefined) return // the parser names the entry with no id
    if (engineIds.has(id))
      throw new Error(
        `${STAGE_LEDGER_PATH} entry "${id}" (index ${i}): the id is also in ${ENGINE_LEDGER_PATH} (an id may be in one ledger only)`
      )
    if (ENGINE_ID.test(id))
      throw new Error(
        `${STAGE_LEDGER_PATH} entry "${id}" (index ${i}): RT-* ids are the engine's (${ENGINE_LEDGER_PATH}); give the stage's own anomaly another prefix`
      )
  })
  const overrides = (stageDoc as Raw).engine_overrides ?? {}
  if (!isMapping(overrides))
    throw new Error(
      `${STAGE_LEDGER_PATH}: "engine_overrides" must be a mapping of engine ids`
    )
  for (const [id, patch] of Object.entries(overrides)) {
    const where = `${STAGE_LEDGER_PATH} engine_overrides "${id}"`
    if (!engineIds.has(id))
      throw new Error(`${where}: no such engine entry in ${ENGINE_LEDGER_PATH}`)
    if (!isMapping(patch))
      throw new Error(`${where}: must be a mapping of keys to override`)
    const bad = Object.keys(patch).find(
      k => !(OVERRIDE_KEYS as readonly string[]).includes(k)
    )
    if (bad)
      throw new Error(
        `${where}: "${bad}" cannot be overridden (one of ${OVERRIDE_KEYS.join(', ')})`
      )
  }
  const insertions = insertionsOf(
    (stageDoc as Raw).engine_insertions,
    engineIds,
    new Set(stageList.flatMap(raw => idOf(raw) ?? []))
  )
  const overridden = (raw: unknown): unknown => {
    const patch = (overrides as Raw)[idOf(raw)!]
    if (!isMapping(patch)) return raw
    const out: Raw = { ...(raw as Raw) }
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) delete out[k]
      else out[k] = v
    }
    return out
  }
  const merged = engine.flatMap(raw => [
    overridden(raw),
    ...(insertions.get(idOf(raw)!) ?? []),
  ])
  return { anomalies: [...stageList, ...merged] }
}

/**
 * Read and merge the two ledger files under `root` (the repository). The stage's is the selected stage pack's
 * (`STAGE_DIR`) unless `stageLedgerPath` names another.
 */
export const readLedgerYaml = (
  root: string,
  read: (path: string) => string = path => readFileSync(path, 'utf8'),
  stageLedgerPath: string = STAGE_LEDGER_PATH
): { anomalies: unknown[] } =>
  mergeLedgers(
    parseYaml(read(resolve(root, ENGINE_LEDGER_PATH))),
    parseYaml(read(resolve(root, stageLedgerPath)))
  )
