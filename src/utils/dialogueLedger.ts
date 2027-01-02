/**
 * Pure helpers for the dialogue ledger (`stage/dialogue/*.yaml`, the single source of truth; the format
 * is documented in `docs/engine/dialogue-ledger.md`). `vite.config.ts` uses them to turn the YAML files into
 * the `virtual:dialogue` module. Every violation throws an Error that names the file and the entry
 * id, so a broken entry fails the build.
 */

import type { StageDialogue, StageDialogueMinCounts } from '../types/stage'

/** A speaker: one of the stage's `dialogue.speakers` (stage/stage.config.ts). */
export type Who = string
export type Tone = 'light' | 'serious'
export type ClosingResult = 'dawn' | 'withdraw' | 'ending'
export type MidpointStage = 'few' | 'mid' | 'many'
/** Whether the quota (`minCorrectReports`) was met when the conversation is chosen (#428). */
export type Quota = 'met' | 'unmet'
/**
 * A state inside the shift that a conversation may react to (#428): `hot` (finds in quick succession, or four or more
 * with no false report), `cold` (nothing found for a long time), `brink` (two false reports: one more is a withdraw),
 * `tenth` (the tenth find of the shift).
 */
export type Situation = 'hot' | 'cold' | 'brink' | 'tenth'

/** One spoken line and who says it (`dialogue.speakers` of stage/stage.config.ts). */
export interface DialogueLine {
  who: Who
  text: string
  /** Optional English subtitle of the same line (#326); a line without it stays Japanese. */
  en?: string
}

interface Base {
  id: string
  tone: Tone
  lines: DialogueLine[]
  /** Optional post-flag release condition; independent of story.when.flag. */
  unlock?: string
}

export type DialogueEntry = Base &
  (
    | {
        kind: 'opening'
        when: Record<string, never>
        /** Said only once the story's final person has been found, from its own bag; the ordinary ones are not said then. */
        final?: true
      }
    | { kind: 'chatter'; when: Record<string, never> }
    | { kind: 'false-report'; when: { quota?: 'met' } }
    | { kind: 'quota-reached'; when: Record<string, never> }
    | { kind: 'situation'; when: { situation: Situation } }
    | {
        kind: 'closing'
        when: { result: ClosingResult; quota?: Quota }
        /** Said only once the story's final person has been found (#512), from its own bag; the ordinary ones are not said then. */
        final?: true
      }
    | {
        kind: 'midpoint'
        when: { stage: MidpointStage }
        /** Rejoices in finding / praises the pace: not said once the story's final person has been found (#510). */
        rejoice?: true
      }
    | { kind: 'story'; when: { flag: string } }
    | { kind: 'anomaly-line'; when: { anomaly: string } }
    | { kind: 'spawn-hint'; when: { anomaly: string } }
  )

export type DialogueKind = DialogueEntry['kind']

/**
 * Conditions of one flag; all that are present must hold (AND). Numbers are "at least".
 * `foundUnique`: number of distinct anomalies ever found (`foundIds.length`).
 * `foundTotal`: total correct reports, including repeats.
 * `gatedFound`: number of distinct anomalies of the stage's gated group ever found (`story.gated`).
 * `loops`: completed plays. `found`: ids that must all have been found.
 * `requires`: other flags that must already be raised.
 * `trigger`: the flag is not raised by progress at all; the game raises it when this event happens (one of
 * `FLAG_TRIGGERS`, #430). It must be the only key.
 */
export interface FlagCondition {
  foundUnique?: number
  foundTotal?: number
  gatedFound?: number
  loops?: number
  found?: string[]
  requires?: string[]
  trigger?: FlagTrigger
}

/**
 * Events the game raises a flag for (#430): `gatedAppeared` = an anomaly of the gated group appears for the first
 * time; `finalDue` = the story's final person is about to appear (the person waits for this flag's conversation).
 */
export const FLAG_TRIGGERS = ['gatedAppeared', 'finalDue'] as const

export type FlagTrigger = (typeof FLAG_TRIGGERS)[number]

export interface FlagDef {
  name: string
  when: FlagCondition
}

export interface DialogueLedger {
  flags: FlagDef[]
  entries: DialogueEntry[]
}

/** Source file (without `.yaml`) -> the kind(s) it holds. */
export const DIALOGUE_FILES = [
  'opening',
  'closing',
  'midpoint',
  'chatter',
  'story',
  'false-report',
  'quota-reached',
  'situation',
  'anomaly-lines',
  'spawn-hints',
] as const
export type DialogueFile = (typeof DIALOGUE_FILES)[number]

const KIND_OF_FILE: Record<DialogueFile, DialogueKind> = {
  opening: 'opening',
  closing: 'closing',
  midpoint: 'midpoint',
  chatter: 'chatter',
  story: 'story',
  'false-report': 'false-report',
  'quota-reached': 'quota-reached',
  situation: 'situation',
  'anomaly-lines': 'anomaly-line',
  'spawn-hints': 'spawn-hint',
}

/** Required id prefix per kind (anomaly lines add the anomaly id, see `idPrefix`). */
const ID_PREFIX: Record<DialogueKind, string> = {
  opening: 'opening-',
  closing: 'closing-',
  midpoint: 'midpoint-',
  chatter: 'chatter-',
  story: 'story-',
  'false-report': 'false-report-',
  'quota-reached': 'quota-reached-',
  situation: 'situation-',
  'anomaly-line': 'an-',
  'spawn-hint': 'spawn-hint-',
}

const TONES: readonly string[] = ['light', 'serious']
const RESULTS: readonly string[] = ['dawn', 'withdraw', 'ending']
const STAGES: readonly string[] = ['few', 'mid', 'many']
const QUOTAS: readonly string[] = ['met', 'unmet']
export const SITUATIONS: readonly Situation[] = [
  'hot',
  'cold',
  'brink',
  'tenth',
]

/** Japanese and full-width punctuation that film subtitles must not contain. */
const FORBIDDEN_PUNCTUATION = /[、。，．､｡,.]/
/**
 * Japanese subtitles write ！？ and numbers in full-width (#334, #352): a half-width ! ? or digit is a violation.
 * (English `en` keeps its ASCII marks and digits.)
 */
const FORBIDDEN_HALF_WIDTH = /[!?0-9]/
/** Separators must be the full-width space; an ASCII space, tab or line break is a violation. */
const FORBIDDEN_WHITESPACE = /[ \t\r\n]/

export const checkSubtitleText = (text: string): void => {
  if (text.trim() === '') throw new Error('line text is empty')
  const p = FORBIDDEN_PUNCTUATION.exec(text)
  if (p) {
    throw new Error(
      `line "${text}" contains punctuation "${p[0]}" (subtitles use no 、 or 。)`
    )
  }
  const h = FORBIDDEN_HALF_WIDTH.exec(text)
  if (h) {
    throw new Error(
      `line "${text}" contains a half-width "${h[0]}" (Japanese subtitles use full-width ！？ and ０-９)`
    )
  }
  if (FORBIDDEN_WHITESPACE.test(text)) {
    throw new Error(
      `line "${text}" contains a half-width space or line break (separate with a full-width space)`
    )
  }
}

/**
 * The English subtitle of a line (#326): a non-empty string with no full-width space (the Japanese phrase separator,
 * English wraps by words), line break or tab. Ordinary punctuation and half-width spaces are fine.
 */
export const checkSubtitleEn = (en: unknown): void => {
  if (typeof en !== 'string') throw new Error('line en is not a string')
  if (en.trim() === '') throw new Error('line en is empty')
  if (/[\u3000\r\n\t]/.test(en)) {
    throw new Error(
      `line en "${en}" contains a full-width space, line break or tab (English wraps by words)`
    )
  }
}

/** Lines with and without an `en`, over the whole ledger or per source file (for `npm run check:subtitle-en`). */
export const countEnglish = (
  entries: readonly { lines: readonly { en?: string }[] }[]
): { total: number; translated: number; untranslated: number } => {
  let total = 0
  let translated = 0
  for (const e of entries) {
    for (const l of e.lines) {
      total++
      if (l.en !== undefined) translated++
    }
  }
  return { total, translated, untranslated: total - translated }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const str = (raw: Record<string, unknown>, key: string): string => {
  const v = raw[key]
  if (typeof v !== 'string' || v.trim() === '') {
    throw new Error(`"${key}" is missing or not a string`)
  }
  return v.trim()
}

const oneOf = <T extends string>(
  value: string,
  allowed: readonly string[],
  what: string
): T => {
  if (!allowed.includes(value)) {
    throw new Error(`${what} "${value}" must be one of ${allowed.join('|')}`)
  }
  return value as T
}

const onlyKeys = (
  rec: Record<string, unknown>,
  keys: string[],
  what: string
) => {
  for (const k of Object.keys(rec)) {
    if (!keys.includes(k)) throw new Error(`${what}: unknown key "${k}"`)
  }
}

const parseLines = (
  raw: unknown,
  speakers: readonly string[]
): DialogueLine[] => {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('"lines" must be a non-empty list')
  }
  return raw.map((l, i) => {
    if (!isRecord(l)) throw new Error(`lines[${i}] is not a mapping`)
    onlyKeys(l, ['who', 'text', 'en'], `lines[${i}]`)
    const who = oneOf<Who>(str(l, 'who'), speakers, `lines[${i}].who`)
    // Not trimmed: a leading or trailing full-width space is kept as written.
    const text = l.text
    if (typeof text !== 'string')
      throw new Error(`lines[${i}].text is not a string`)
    checkSubtitleText(text)
    if (l.en === undefined) return { who, text }
    try {
      checkSubtitleEn(l.en)
    } catch (e) {
      throw new Error(`lines[${i}]: ${(e as Error).message}`)
    }
    return { who, text, en: l.en as string }
  })
}

const noWhen = (when: unknown, kind: string): Record<string, never> => {
  if (when === undefined || when === null) return {}
  if (isRecord(when) && Object.keys(when).length === 0) return {}
  throw new Error(`kind "${kind}" takes no "when"`)
}

const whenKey = (when: unknown, key: string, kind: string): string => {
  if (!isRecord(when))
    throw new Error(`kind "${kind}" needs "when: { ${key} }"`)
  onlyKeys(when, [key], `kind "${kind}" when`)
  return str(when, key)
}

export interface ParseContext {
  /** Flag names defined in flags.yaml. */
  flagNames: ReadonlySet<string>
  /** Anomaly ids in stage/anomalies.yaml. */
  anomalyIds: ReadonlySet<string>
  /** The values a line's `who` may take (`dialogue.speakers` of stage/stage.config.ts). */
  speakers: readonly string[]
}

/** Parse and validate one entry of a given kind. Throws naming the file and the entry. */
export const parseEntry = (
  file: DialogueFile,
  raw: unknown,
  index: number,
  ctx: ParseContext
): DialogueEntry => {
  const rec = isRecord(raw) ? raw : {}
  const label =
    typeof rec.id === 'string' ? `"${rec.id}"` : `at index ${index} (no id)`
  const kind = KIND_OF_FILE[file]
  try {
    if (!isRecord(raw)) throw new Error('not a mapping')
    onlyKeys(
      raw,
      ['id', 'when', 'tone', 'lines', 'unlock', 'rejoice', 'final'],
      'entry'
    )
    if (
      raw.final !== undefined &&
      ((kind !== 'closing' && kind !== 'opening') || raw.final !== true)
    )
      throw new Error('"final" is only `true` on a closing or an opening')
    if (
      raw.rejoice !== undefined &&
      (kind !== 'midpoint' || raw.rejoice !== true)
    )
      throw new Error('"rejoice" is only `true` on a midpoint')
    const id = str(raw, 'id')
    const tone = oneOf<Tone>(str(raw, 'tone'), TONES, 'tone')
    if (kind === 'chatter' && tone !== 'light') {
      throw new Error('chatter takes only tone "light"')
    }
    const lines = parseLines(raw.lines, ctx.speakers)
    const unlock = raw.unlock === undefined ? undefined : str(raw, 'unlock')
    if (unlock !== undefined && !ctx.flagNames.has(unlock)) {
      throw new Error(`unlock "${unlock}" is not defined in flags.yaml`)
    }
    const base = {
      id,
      tone,
      lines,
      ...(unlock === undefined ? {} : { unlock }),
    }
    let entry: DialogueEntry
    switch (kind) {
      case 'opening':
        entry = {
          ...base,
          kind,
          ...(raw.final === true ? { final: true as const } : {}),
          when: noWhen(raw.when, kind),
        }
        break
      case 'closing': {
        // dawn / withdraw are split by whether the quota was met (#428); the ending has no quota.
        if (!isRecord(raw.when))
          throw new Error('kind "closing" needs "when: { result }"')
        const w = raw.when
        onlyKeys(w, ['result', 'quota'], 'kind "closing" when')
        const result = oneOf<ClosingResult>(
          whenKey({ result: w.result }, 'result', kind),
          RESULTS,
          'when.result'
        )
        if (result === 'ending') {
          if (w.quota !== undefined)
            throw new Error('the ending takes no "when.quota"')
          if (raw.final !== undefined)
            throw new Error('the ending takes no "final"')
          entry = { ...base, kind, when: { result } }
        } else {
          if (w.quota === undefined)
            throw new Error(
              `a ${result} closing needs "when: { quota }" (met | unmet)`
            )
          const quota = oneOf<Quota>(
            whenKey({ quota: w.quota }, 'quota', kind),
            QUOTAS,
            'when.quota'
          )
          entry = {
            ...base,
            kind,
            ...(raw.final === true ? { final: true as const } : {}),
            when: { result, quota },
          }
        }
        break
      }
      case 'false-report': {
        // No `when` = before the quota is met; `quota: met` = a false report after it (#428).
        if (raw.when === undefined || raw.when === null) {
          entry = { ...base, kind, when: {} }
          break
        }
        if (!isRecord(raw.when)) throw new Error('"when" is not a mapping')
        if (Object.keys(raw.when).length === 0) {
          entry = { ...base, kind, when: {} }
          break
        }
        onlyKeys(raw.when, ['quota'], 'kind "false-report" when')
        entry = {
          ...base,
          kind,
          when: {
            quota: oneOf<'met'>(str(raw.when, 'quota'), ['met'], 'when.quota'),
          },
        }
        break
      }
      case 'situation':
        entry = {
          ...base,
          kind,
          when: {
            situation: oneOf<Situation>(
              whenKey(raw.when, 'situation', kind),
              SITUATIONS,
              'when.situation'
            ),
          },
        }
        break
      case 'midpoint':
        entry = {
          ...base,
          kind,
          ...(raw.rejoice === true ? { rejoice: true as const } : {}),
          when: {
            stage: oneOf<MidpointStage>(
              whenKey(raw.when, 'stage', kind),
              STAGES,
              'when.stage'
            ),
          },
        }
        break
      case 'story': {
        const flag = whenKey(raw.when, 'flag', kind)
        if (!ctx.flagNames.has(flag)) {
          throw new Error(`when.flag "${flag}" is not defined in flags.yaml`)
        }
        entry = { ...base, kind, when: { flag } }
        break
      }
      case 'anomaly-line':
      case 'spawn-hint': {
        const anomaly = whenKey(raw.when, 'anomaly', kind)
        if (!ctx.anomalyIds.has(anomaly)) {
          throw new Error(
            `when.anomaly "${anomaly}" is not in stage/anomalies.yaml`
          )
        }
        entry = { ...base, kind, when: { anomaly } }
        break
      }
      default:
        entry = { ...base, kind, when: noWhen(raw.when, kind) }
    }
    const prefix =
      entry.kind === 'anomaly-line' || entry.kind === 'spawn-hint'
        ? `${ID_PREFIX[kind]}${entry.when.anomaly}-`
        : ID_PREFIX[kind]
    if (!id.startsWith(prefix)) {
      throw new Error(`id must start with "${prefix}" for kind "${kind}"`)
    }
    return entry
  } catch (e) {
    throw new Error(
      `stage/dialogue/${file}.yaml entry ${label}: ${(e as Error).message}`
    )
  }
}

const positiveInt = (v: unknown, key: string): number => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v <= 0) {
    throw new Error(`"${key}" must be a positive integer`)
  }
  return v
}

const stringList = (v: unknown, key: string): string[] => {
  if (
    !Array.isArray(v) ||
    v.length === 0 ||
    v.some(s => typeof s !== 'string' || s.trim() === '')
  ) {
    throw new Error(`"${key}" must be a non-empty list of strings`)
  }
  return v as string[]
}

/** Parse flags.yaml (`flags:` mapping name -> condition). */
export const parseFlags = (
  parsedYaml: unknown,
  anomalyIds: ReadonlySet<string>
): FlagDef[] => {
  const map = (parsedYaml as { flags?: unknown } | null)?.flags
  if (!isRecord(map) || Object.keys(map).length === 0) {
    throw new Error(
      'stage/dialogue/flags.yaml: top-level "flags" mapping is missing'
    )
  }
  const names = new Set(Object.keys(map))
  const defs: FlagDef[] = Object.entries(map).map(([name, raw]) => {
    try {
      if (!isRecord(raw) || Object.keys(raw).length === 0) {
        throw new Error('condition must be a non-empty mapping')
      }
      onlyKeys(
        raw,
        [
          'foundUnique',
          'foundTotal',
          'gatedFound',
          'loops',
          'found',
          'requires',
          'trigger',
        ],
        'condition'
      )
      const when: FlagCondition = {}
      if ('trigger' in raw) {
        const ev = FLAG_TRIGGERS.find(e => e === raw.trigger)
        if (!ev)
          throw new Error(
            `"trigger" must be one of ${FLAG_TRIGGERS.join(', ')}`
          )
        if (Object.keys(raw).length !== 1)
          throw new Error('"trigger" cannot be combined with other keys')
        return { name, when: { trigger: ev } }
      }
      if ('foundUnique' in raw)
        when.foundUnique = positiveInt(raw.foundUnique, 'foundUnique')
      if ('foundTotal' in raw)
        when.foundTotal = positiveInt(raw.foundTotal, 'foundTotal')
      if ('gatedFound' in raw)
        when.gatedFound = positiveInt(raw.gatedFound, 'gatedFound')
      if ('loops' in raw) when.loops = positiveInt(raw.loops, 'loops')
      if ('found' in raw) {
        when.found = stringList(raw.found, 'found')
        for (const a of when.found) {
          if (!anomalyIds.has(a)) {
            throw new Error(
              `found: anomaly "${a}" is not in stage/anomalies.yaml`
            )
          }
        }
      }
      if ('requires' in raw) {
        when.requires = stringList(raw.requires, 'requires')
        for (const r of when.requires) {
          if (!names.has(r))
            throw new Error(`requires: flag "${r}" is not defined`)
          if (r === name) throw new Error('requires itself')
        }
      }
      return { name, when }
    } catch (e) {
      throw new Error(
        `stage/dialogue/flags.yaml flag "${name}": ${(e as Error).message}`
      )
    }
  })
  // requires must not form a cycle (a flag could never be raised).
  const byName = new Map(defs.map(d => [d.name, d]))
  const visit = (name: string, path: string[]) => {
    if (path.includes(name)) {
      throw new Error(
        `stage/dialogue/flags.yaml flag "${name}": requires forms a cycle (${[...path, name].join(' -> ')})`
      )
    }
    for (const r of byName.get(name)?.when.requires ?? [])
      visit(r, [...path, name])
  }
  for (const d of defs) visit(d.name, [])
  return defs
}

/** Parse one kind file (`dialogues:` list). */
export const parseDialogueFile = (
  file: DialogueFile,
  parsedYaml: unknown,
  ctx: ParseContext
): DialogueEntry[] => {
  const list = (parsedYaml as { dialogues?: unknown } | null)?.dialogues
  if (!Array.isArray(list)) {
    throw new Error(
      `stage/dialogue/${file}.yaml: top-level "dialogues" list is missing`
    )
  }
  return list.map((raw, i) => parseEntry(file, raw, i, ctx))
}

/**
 * Parse every file and check ids are unique across the whole ledger. `speakers` = the values a line's `who` may take
 * (`dialogue.speakers` of stage/stage.config.ts).
 */
export const parseDialogueLedger = (
  parsed: { flags: unknown } & Record<DialogueFile, unknown>,
  anomalyIds: ReadonlySet<string>,
  speakers: readonly string[]
): DialogueLedger => {
  const flags = parseFlags(parsed.flags, anomalyIds)
  const ctx: ParseContext = {
    flagNames: new Set(flags.map(f => f.name)),
    anomalyIds,
    speakers,
  }
  const entries: DialogueEntry[] = []
  const seen = new Set<string>()
  for (const file of DIALOGUE_FILES) {
    for (const e of parseDialogueFile(file, parsed[file], ctx)) {
      if (seen.has(e.id)) {
        throw new Error(`stage/dialogue/${file}.yaml: duplicate id "${e.id}"`)
      }
      seen.add(e.id)
      entries.push(e)
    }
  }
  const ledger = { flags, entries }
  checkFlagStories(
    flags.filter(f => f.when.trigger !== undefined).map(f => f.name),
    ledger,
    'a trigger flag'
  )
  return ledger
}

/**
 * Every flag in `names` must have at least one `story` conversation that is not behind an `unlock` (#430): a story
 * person's picture, and the final person's arrival, wait for that conversation to end, so a flag whose conversation can never
 * play would hold them for ever.
 */
export const checkFlagStories = (
  names: Iterable<string>,
  ledger: DialogueLedger,
  what: string
): void => {
  for (const name of names) {
    const ok = ledger.entries.some(
      e => e.kind === 'story' && e.when.flag === name && e.unlock === undefined
    )
    if (!ok) {
      throw new Error(
        `dialogue: ${what} "${name}" has no story conversation without an unlock (stage/dialogue/story.yaml)`
      )
    }
  }
}

// ---- minimum counts per condition (#428) ----------------------------------------------------

/**
 * A condition whose conversations must not run short: with fewer than `min`, the same few lines would come round
 * again and again. `check:dialogue-counts` and the build fail below it (like `check:spawn-hints` for the hints).
 * The conditions are the engine's; the minimums are the stage's (`dialogue.minCounts` of stage/stage.config.ts).
 */
export interface CountRule {
  label: string
  min: number
  match: (e: DialogueEntry) => boolean
}

/** The least number of conversations per condition (`dialogue.minCounts` of stage/stage.config.ts). */
export type DialogueMinCounts = StageDialogueMinCounts

/**
 * The rules of a stage, from its minimums. `hasFinal` = the stage has a story (`story` in `stage/stage.config.ts` is
 * not null): only then are the closings said after the final person (`final: true`) required. A stage with no story
 * needs none of them.
 */
export const dialogueCountRules = (
  min: DialogueMinCounts,
  hasFinal: boolean
): readonly CountRule[] => [
  ...(['met', 'unmet'] as const).map(q => ({
    label: `closing dawn / quota ${q}`,
    min: min.closingDawn,
    match: (e: DialogueEntry) =>
      e.kind === 'closing' &&
      e.final !== true &&
      e.when.result === 'dawn' &&
      e.when.quota === q,
  })),
  // After the final person is found only the `final` closings are said (#512): each of the four keeps its own bag.
  ...(hasFinal
    ? (['dawn', 'withdraw'] as const).flatMap(r =>
        (['met', 'unmet'] as const).map(q => ({
          label: `closing ${r} / quota ${q} / after the final person`,
          min: min.closingAfterFinal,
          match: (e: DialogueEntry) =>
            e.kind === 'closing' &&
            e.final === true &&
            e.when.result === r &&
            e.when.quota === q,
        }))
      )
    : []),
  // After the final person is found only the `final` openings are said (#49): the one bag every shift starts with then.
  ...(hasFinal
    ? [
        {
          label: 'opening / after the final person',
          min: min.openingAfterFinal,
          match: (e: DialogueEntry) =>
            e.kind === 'opening' && e.final === true,
        },
      ]
    : []),
  {
    label: 'closing withdraw / quota met',
    min: min.closingWithdrawQuotaMet,
    match: e =>
      e.kind === 'closing' &&
      e.final !== true &&
      e.when.result === 'withdraw' &&
      e.when.quota === 'met',
  },
  {
    label: 'false-report / quota met',
    min: min.falseReportQuotaMet,
    match: e => e.kind === 'false-report' && e.when.quota === 'met',
  },
  {
    label: 'quota-reached',
    min: min.quotaReached,
    match: e => e.kind === 'quota-reached',
  },
  ...SITUATIONS.map(s => ({
    label: `situation ${s}`,
    min: min.situation,
    match: (e: DialogueEntry) =>
      e.kind === 'situation' && e.when.situation === s,
  })),
  // After the final person is found the `rejoice` midpoints are not said (#510): each stage keeps enough others.
  ...STAGES.map(s => ({
    label: `midpoint ${s} / not rejoicing`,
    min: min.midpointNotRejoicing,
    match: (e: DialogueEntry) =>
      e.kind === 'midpoint' && e.when.stage === s && e.rejoice !== true,
  })),
]

/** Each rule with how many conversations match it, in order. */
export const countByCondition = (
  entries: readonly DialogueEntry[],
  min: DialogueMinCounts,
  hasFinal: boolean
): { label: string; min: number; count: number }[] =>
  dialogueCountRules(min, hasFinal).map(r => ({
    label: r.label,
    min: r.min,
    count: entries.filter(r.match).length,
  }))

/** Messages for the conditions below their minimum (empty = fine). */
export const dialogueCountShortfalls = (
  entries: readonly DialogueEntry[],
  min: DialogueMinCounts,
  hasFinal: boolean
): string[] =>
  countByCondition(entries, min, hasFinal)
    .filter(c => c.count < c.min)
    .map(c => `${c.label}: ${c.count} (needs ${c.min} or more)`)

/**
 * The stage's dialogue rules must be usable (`dialogue` of stage/stage.config.ts): at least one speaker, no speaker
 * twice or empty, every minimum (and `minSpawnHints`) a whole number of 0 or more. The build calls this before reading the ledger.
 */
export const checkDialogueRules = (rules: StageDialogue): void => {
  const where = 'stage/stage.config.ts dialogue'
  if (!Array.isArray(rules.speakers) || rules.speakers.length === 0)
    throw new Error(`${where}.speakers: at least one speaker is needed`)
  for (const [i, s] of rules.speakers.entries()) {
    if (typeof s !== 'string' || s.trim() === '')
      throw new Error(`${where}.speakers[${i}] is not a name`)
    if (rules.speakers.indexOf(s) !== i)
      throw new Error(`${where}.speakers: "${s}" is listed twice`)
  }
  const keys: (keyof DialogueMinCounts)[] = [
    'closingDawn',
    'closingAfterFinal',
    'openingAfterFinal',
    'closingWithdrawQuotaMet',
    'falseReportQuotaMet',
    'quotaReached',
    'situation',
    'midpointNotRejoicing',
  ]
  for (const k of keys) {
    const n = rules.minCounts?.[k]
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0)
      throw new Error(
        `${where}.minCounts.${k} must be a whole number of 0 or more (got ${String(n)})`
      )
  }
  for (const k of Object.keys(rules.minCounts))
    if (!(keys as string[]).includes(k))
      throw new Error(`${where}.minCounts: unknown key "${k}"`)
  if (
    typeof rules.minSpawnHints !== 'number' ||
    !Number.isInteger(rules.minSpawnHints) ||
    rules.minSpawnHints < 0
  )
    throw new Error(
      `${where}.minSpawnHints must be a whole number of 0 or more (got ${String(rules.minSpawnHints)})`
    )
}
