/**
 * The investigation note (Issue #297) as the engine sees it: the story stages, the stock lines for how a night went,
 * the quota-met and last-night lines, and the labels. The stage's own wording (the synopsis of every stage, the
 * hypothesis memo flags, the final person's line and the true ending) is in `stage/notes.ts` (#501 P6) and is read
 * from here. Japanese is the main language, English the second (a pair per entry). `src/utils/investigationNote.ts`
 * chooses among these.
 */

import { notes } from '@stage/notes'
import type { NoteKnownPair, NotePair, NoteStageText } from '../types/notes'
import { toFullWidthDigits } from '../utils/fullWidth'
import { PERSON_FLAGS } from '../utils/story'

/**
 * Story flags (stage/dialogue/flags.yaml) that fill the missing-person frames, in order: the story's steps and its
 * final person (`story` in `stage/stage.config.ts`). Empty on a stage with no story (no frame is drawn).
 */
export const STAGE_FLAGS: readonly string[] = PERSON_FLAGS

/**
 * How far the case has come: `start` is the very first night (the background of the case), `none` any night before
 * the first person is found, then one stage per person's flag (`STAGE_FLAGS`).
 */
export type Stage = string

/**
 * The stages in the order knowledge grows. A stage only ever shows what the detective (and so the player) can
 * know by then; `knownFrom` on every sentence names the earliest stage that may show it (see below).
 */
export const STAGE_ORDER: readonly Stage[] = ['start', 'none', ...STAGE_FLAGS]

export type NoteLang = 'ja' | 'en'
export type Pair = NotePair

/**
 * A sentence with the earliest stage that may show it (`src/types/notes.ts`). Pinned by vitest: no stage shows a
 * sentence whose `knownFrom` is later than itself; the build refuses a `knownFrom` that is not a stage
 * (`checkStageNotes`), and the memo choice fails closed on one all the same (`memoSelect.ts`).
 */
export type KnownPair = NoteKnownPair

const k = (knownFrom: Stage, ja: string, en: string): KnownPair => ({
  ja,
  en,
  knownFrom,
})

/**
 * The wording of one stage: the synopsis (one entry per handwritten line, never wrapped by the browser; a long
 * sentence is split at a phrase boundary, in both languages alike, Issue #297 wrap rules), the kept tail and the
 * scribbles.
 */
export type StageText = NoteStageText

/**
 * The wording per stage: the stage's own (`stages` of `stage/notes.ts`), one entry per stage of `STAGE_ORDER` exactly
 * (the build checks it: `checkStageNotes`).
 */
export const STAGES: Readonly<Record<Stage, StageText>> = notes.stages

/**
 * Hypothesis memos (#325): the stage's memo flags (`memoFlags` of `stage/notes.ts`) and the one line each adds to the
 * end-of-night memo. A flag rises when a ledger anomaly marked with it (`memo_flag`, or `group: <name>` of the same
 * name) is reported. `knownFrom` gates it exactly like every other sentence: below that stage the flag stays waiting
 * (not lost) and is shown at the first result at or after it. Like the synopsis lines, each is one handwritten line
 * (JA_MAX / EN_MAX, `npm run check:note-wrap`).
 */
export const MEMO_FLAG_TEXT: Readonly<Record<string, KnownPair>> =
  notes.memoFlags

/** The memo flag names of the stage: what the ledger's `memo_flag` may say (vite.config.ts checks the ledger). */
export const MEMO_FLAG_NAMES: readonly string[] = Object.keys(MEMO_FLAG_TEXT)

/** The stage from which an anomaly's own one-line memo (the ledger's `memo`) may be shown: it says only what was seen. */
export const MEMO_LINE_KNOWN_FROM: Stage = 'none'

/** How a night went (end-of-night memo). Placeholder wording where the issue says so: #297 未決・仮置き. */
export type Outcome = 'newKinds' | 'noNewKinds' | 'withdraw' | 'ending'

export interface OutcomeText {
  lines: KnownPair[]
  /** Replaces `lines` on the very first night (no earlier night to say "also" about). */
  firstNight?: KnownPair[]
  /** Added after `lines` only when the night found at least one anomaly (nothing found: the line would be false). */
  ifFound?: KnownPair[]
  /** Scribbles that replace the stage's own (absent: the stage's are used). */
  scrib?: KnownPair[]
}

export const OUTCOMES: Record<Outcome, OutcomeText> = {
  newKinds: {
    lines: [
      k('start', '今夜も異変を報告。', 'More anomalies reported tonight.'),
      k('start', '捜査は一歩前へ。', 'One step forward.'),
    ],
    firstNight: [
      k('start', '今夜は異変を報告。', 'Anomalies reported tonight.'),
      k('start', '捜査は一歩前へ。', 'One step forward.'),
    ],
  },
  noNewKinds: {
    lines: [k('start', '新しい手がかりはなかった。', 'No new leads tonight.')],
  },
  withdraw: {
    lines: [
      k(
        'start',
        'お手つきが重なり、席を立つ。',
        'Too many false reports. Left the post.'
      ),
    ],
    ifFound: [
      k(
        'start',
        '見つけた分は、捜査に加わった。',
        'What was found still counts.'
      ),
    ],
    // 仮置き（Issue #297）: the withdraw one-liner.
    scrib: [k('start', '今夜はここまで。', 'That’s it for tonight.')],
  },
  // Only reachable after the story's final person is found (the true ending): the stage's own lines (`ending` of
  // `stage/notes.ts`). A stage with no story has no ending, so nothing is written for it.
  ending: notes.ending ?? { lines: [] },
}

/**
 * The dedicated progress line of the shift that found the story's final person (`finalFound` of `stage/notes.ts`;
 * #491): the one result memo that says the story moved. The true ending carries its own among
 * its lines. `null` on a stage with no story.
 */
export const FINAL_FOUND_PROGRESS: KnownPair | null = notes.finalFound

/**
 * One more line on the result of a dawn that met the quota (#428; a little happy, no numbers or stamps).
 * Which one is picked by the night number (`quotaMetLine`), so the same night always reads the same and the nights differ.
 */
export interface QuotaMetLine extends KnownPair {
  /**
   * The line says the night found things well (a hit, a good catch). A night with no new kinds already reads "no new
   * leads", so these are not drawn for it (they would contradict the line just above).
   */
  claimsFind?: true
}

const kq = (ja: string, en: string, claimsFind?: true): QuotaMetLine => ({
  ...k('start', ja, en),
  ...(claimsFind ? { claimsFind } : {}),
})

export const QUOTA_MET_LINES: QuotaMetLine[] = [
  kq('今夜は、手応えがあった。', 'Felt we were onto something tonight.', true),
  kq('見ていてよかった夜だった。', 'A night that made the watching worth it.'),
  kq('朝まで、いい夜だった。', 'A good night, all the way to morning.'),
  kq(
    '少しうれしい、気分のいい夜だった。',
    'A nice night. I was a little happy.'
  ),
  kq('目がよく見えた夜だった。', 'My eyes were sharp tonight.', true),
  kq(
    'うまく見つけられて、少しうれしかった。',
    'Spotting them made me a little happy.',
    true
  ),
]

/** Added to the synopsis of a start-of-night memo when the last night gave nothing, or ended in a withdraw. */
export const LAST_NIGHT: Record<'noNewKinds' | 'withdraw', KnownPair> = {
  noNewKinds: k(
    'start',
    '前回は、新しい手がかりがなかった。',
    'Last time: no new leads.'
  ),
  withdraw: k(
    'start',
    '前回は、お手つきが重なり席を立った。',
    'Last time: left after false reports.'
  ),
}

export const LABELS = {
  title: { ja: '捜査メモ', en: 'CASE MEMO' },
  night: (n: number): Pair => ({
    ja: `${toFullWidthDigits(n)}夜目`,
    en: `Night ${n}`,
  }),
  stampStart: { ja: '捜査の経緯', en: 'BACKGROUND' },
  stampBefore: { ja: '前回まで', en: 'SO FAR' },
  stampAfter: { ja: '今夜の捜査', en: 'TONIGHT' },
  stampDawn: { ja: '夜明け', en: 'DAWN' },
  stampWithdraw: { ja: '撤収', en: 'CALLED OFF' },
  slot: (n: number): Pair => ({
    ja: `${toFullWidthDigits(n)}人目`,
    en: `#${n}`,
  }),
  slotNew: { ja: '見つけた', en: 'found' },
  sketchFound: { ja: '似顔', en: 'sketch' },
  sketchUnknown: { ja: '未発見', en: 'not found yet' },
  headLast: { ja: '前回の夜', en: 'Last night' },
  headTonight: { ja: '今夜', en: 'Tonight' },
  headTotal: { ja: '累計', en: 'All nights' },
  rowFound: { ja: '見つけた', en: 'Reported' },
  rowFresh: { ja: 'うち新しい', en: 'new kinds' },
  rowFalse: { ja: 'お手つき', en: 'False reports' },
  rowShift: { ja: '勤務', en: 'Shift' },
  /** The Shift row shows in-game clock time: the shift ran until dawn, or the detective withdrew at that time. */
  shiftUntil: (clock: string): Pair => ({
    ja: `${toFullWidthDigits(clock)}まで`,
    en: `Until ${clock}`,
  }),
  shiftWithdrew: (clock: string): Pair => ({
    ja: `${toFullWidthDigits(clock)}で撤収`,
    en: `Left at ${clock}`,
  }),
  rowTotal: { ja: '延べ', en: 'Total' },
  rowKinds: { ja: '見つけた種類', en: 'Kinds' },
  unitCount: { ja: '件', en: '' },
  unitKinds: { ja: '種', en: '' },
  unitTimes: { ja: '回', en: '' },
  /**
   * The handwritten action at the bottom of the note (the arrow after it is drawn, not typed). These are the
   * detective's own words on paper, so they follow the note's language (not machine keys like the title's).
   */
  btnStart: { ja: '勤務を始める', en: 'Start the shift' },
  btnAgain: { ja: 'もう一度', en: 'Once more' },
  /** After the true ending the action returns to the title (#294). */
  btnTitle: { ja: 'タイトルへ', en: 'Back to title' },
  btnLoading: { ja: '準備中…', en: 'One moment…' },
  /**
   * The share key and sheet of the result (#455). Japanese uses only characters the note fonts already hold
   * (`stage/fonts/note-chars.txt`, generated from the wording); the shared sentence itself is not on the paper (`shareText`).
   */
  shareHead: { ja: '今夜見つけた異変', en: 'Found tonight' },
  shareSend: { ja: '異変をシェア', en: 'SHARE' },
  shareDo: { ja: 'シェア', en: 'Share' },
  /** The retry button when the picture could not be made: not the paper's "もう一度" (`btnAgain`, the circled action). */
  shareRetry: { ja: 'やりなおす', en: 'Try again' },
  shareClose: { ja: 'もどる', en: 'Back' },
  shareList: { ja: '写真', en: 'Photos' },
  shareFailed: { ja: 'うまくいかなかった', en: 'It did not work' },
  shareSaved: { ja: '画像を残した', en: 'Image saved' },
} as const
