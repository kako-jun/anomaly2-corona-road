import type { NoteKnownPair, StageNotes } from '../types/notes'
import type { StageStory } from '../types/stage'
import { personFlagsOf } from './storyConfig.ts'

// NOTE: imported by the build (vite.config.ts) and, through Node's type stripping, by scripts/check-stage-pack.mjs: the
// imports of values carry the `.ts` extension. Keep it free of anything the browser bundle does not need.

/**
 * The checks the build runs on the stage's note wording (`stage/notes.ts`, #501 P6) against its story
 * (`story` of `stage/stage.config.ts`). A mismatch fails the build with a message that says what to fix.
 */

/** The story stages of the note, in the order knowledge grows: `start`, `none`, then the story's person flags. */
export const noteStagesOf = (story: StageStory | null): string[] => [
  'start',
  'none',
  ...personFlagsOf(story),
]

const isPair = (p: unknown): p is NoteKnownPair => {
  if (!p || typeof p !== 'object') return false
  const o = p as Record<string, unknown>
  return (
    typeof o.ja === 'string' &&
    o.ja !== '' &&
    typeof o.en === 'string' &&
    typeof o.knownFrom === 'string'
  )
}

/**
 * - `stages` has exactly one entry per stage of `noteStagesOf(story)` (a missing one and an extra one are named);
 * - every stage has at least one synopsis line, a `tail` of 1..min(2, lines), at most 3 scribbles;
 * - every line has Japanese text, an English string and a `knownFrom` that is a stage; a stage's own lines are not
 *   known only from a later stage;
 * - `finalFound` and `ending` are given exactly when the stage has a story (`ending` with at least one line);
 * - every memo flag has a name and a line; `fontKeep` is a string.
 */
export const checkStageNotes = (
  notes: StageNotes,
  story: StageStory | null
): void => {
  const where = 'stage/notes.ts'
  const order = noteStagesOf(story)
  const at = (s: string) => order.indexOf(s)
  const line = (p: unknown, what: string, maxStage?: string): void => {
    if (!isPair(p))
      throw new Error(
        `${where}: ${what} must be { ja, en, knownFrom } with Japanese text`
      )
    if (at(p.knownFrom) === -1)
      throw new Error(
        `${where}: ${what} "${p.ja}": knownFrom "${p.knownFrom}" is not a stage (one of ${order.join(', ')})`
      )
    if (maxStage !== undefined && at(p.knownFrom) > at(maxStage))
      throw new Error(
        `${where}: ${what} "${p.ja}" is known only from "${p.knownFrom}", later than its own stage "${maxStage}"`
      )
  }
  const lines = (list: unknown, what: string, maxStage?: string): void => {
    if (!Array.isArray(list))
      throw new Error(`${where}: ${what} must be a list`)
    list.forEach((p, i) => line(p, `${what}[${i}]`, maxStage))
  }

  const keys = Object.keys(notes.stages ?? {})
  const missing = order.filter(s => !keys.includes(s))
  const extra = keys.filter(s => !order.includes(s))
  if (missing.length > 0)
    throw new Error(
      `${where}: no wording for the stage(s) ${missing.join(', ')} (stages: ${order.join(', ')}; the persons come from \`story\` in stage/stage.config.ts)`
    )
  if (extra.length > 0)
    throw new Error(
      `${where}: wording for ${extra.join(', ')}, which is not a stage of the story (stages: ${order.join(', ')})`
    )
  for (const s of order) {
    const t = notes.stages[s]
    lines(t.lines, `stages.${s}.lines`, s)
    lines(t.scrib, `stages.${s}.scrib`, s)
    if (t.lines.length === 0)
      throw new Error(`${where}: stages.${s} has no synopsis line`)
    if (
      !Number.isInteger(t.tail) ||
      t.tail < 1 ||
      t.tail > Math.min(2, t.lines.length)
    )
      throw new Error(
        `${where}: stages.${s}.tail must be 1 or 2 and no more than its lines (got ${String(t.tail)})`
      )
    if (t.scrib.length > 3)
      throw new Error(`${where}: stages.${s} has more than 3 scribbles`)
  }

  for (const [name, p] of Object.entries(notes.memoFlags ?? {})) {
    if (name === '') throw new Error(`${where}: a memo flag has no name`)
    line(p, `memoFlags.${name}`)
  }

  if (story === null) {
    if (notes.finalFound !== null)
      throw new Error(
        `${where}: finalFound must be null on a stage with no story (story: null)`
      )
    if (notes.ending !== null)
      throw new Error(
        `${where}: ending must be null on a stage with no story (story: null)`
      )
  } else {
    if (notes.finalFound === null)
      throw new Error(
        `${where}: finalFound (the line of the shift that found "${story.final.flag}") is missing`
      )
    line(notes.finalFound, 'finalFound')
    if (notes.ending === null)
      throw new Error(`${where}: ending (the true ending's lines) is missing`)
    lines(notes.ending.lines, 'ending.lines')
    if (notes.ending.lines.length === 0)
      throw new Error(`${where}: ending has no line`)
    if (notes.ending.scrib !== undefined)
      lines(notes.ending.scrib, 'ending.scrib')
  }

  if (typeof notes.fontKeep !== 'string')
    throw new Error(`${where}: fontKeep must be a string`)
}
