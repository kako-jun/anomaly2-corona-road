/**
 * The shape of the stage's investigation-note wording (`stage/notes.ts`, #501 P6): the synopsis of every story
 * stage, the hypothesis memo flags and their lines, the lines said only by a story's final person and true ending,
 * and the characters the note fonts keep beyond the wording. The engine (`src/data/investigationNotes.ts`) owns the
 * paper, the layout, the line caps, the stock lines of a night and the labels; the stage owns only what is written.
 * What a new stage fills in: docs/stage-pack/stage-config.md (メモ文面).
 *
 * Type-only file: `stage/notes.ts` is read by the build (vite.config.ts) as plain data, like `stage.config.ts`.
 */

/** One handwritten line, Japanese and English (one entry = one line on the paper, never wrapped). */
export interface NotePair {
  ja: string
  en: string
}

/**
 * A line with the earliest story stage that may show it: `start` (the very first night), `none` (any night before
 * the first person is found) or one of the story's person flags (`story` in `stage/stage.config.ts`). A line is never
 * shown before its stage; a `knownFrom` that is not a stage of the story fails the build (`checkStageNotes`).
 */
export interface NoteKnownPair extends NotePair {
  knownFrom: string
}

/** The wording of one story stage. */
export interface NoteStageText {
  /** The synopsis, one entry per handwritten line (at most 7 with the last-night line; the first night at most 6). */
  lines: NoteKnownPair[]
  /** How many of the last lines are kept (muted) under the stock lines of an end-of-night memo: 1 or 2. */
  tail: number
  /** The detective's scribbles (blue), at most 3. May be empty. */
  scrib: NoteKnownPair[]
}

/** The true ending's own lines (only on a stage with a story). */
export interface NoteEndingText {
  /** Replaces the stock lines of the night that reached the true ending. */
  lines: NoteKnownPair[]
  /** Replaces the stage's scribbles on that result. Absent = the stage's own. */
  scrib?: NoteKnownPair[]
}

export interface StageNotes {
  /**
   * One entry per story stage, exactly: `start`, `none`, then every person flag of the story (steps, then the final
   * person). A stage with no story (`story: null`) has only `start` and `none`. A missing or an extra key fails the build.
   */
  stages: Record<string, NoteStageText>
  /**
   * The hypothesis memo flags (#325): name -> the one line it adds to the end-of-night memo. The names are what the
   * anomaly ledger's `memo_flag` may say (an unknown name fails the build), and an entry of a group (`group: <name>`)
   * also raises the memo flag of the same name when there is one. May be empty.
   */
  memoFlags: Record<string, NoteKnownPair>
  /**
   * The progress line of the shift that found the story's final person (not the true ending's). `null` exactly when
   * the stage has no story.
   */
  finalFound: NoteKnownPair | null
  /** The true ending's lines. `null` exactly when the stage has no story. */
  ending: NoteEndingText | null
  /**
   * Characters the Japanese note fonts keep beyond what the wording uses (the generated character list is the
   * wording's characters plus these; docs/stage-pack/stage-config.md, フォント). Empty for a new stage.
   */
  fontKeep: string
}
