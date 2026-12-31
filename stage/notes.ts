import type { NoteKnownPair, StageNotes } from '../src/types/notes.ts'

/**
 * The wording of this stage's investigation note (Anomaly²: Corona Road, Issue #297; moved from the engine in #501
 * P6): the synopsis of every story stage, the hypothesis memo flags, the final person's progress line and the true
 * ending's lines. Japanese is the main language, English the second (a pair per entry). Every statement comes from
 * docs/corona-road/story.md; nothing here may say what the story has not established. The engine (`src/data/investigationNotes.ts`)
 * owns the paper, the stock lines of a night and the labels; what each item is for: docs/stage-pack/stage-config.md (メモ文面).
 *
 * `knownFrom` names the earliest stage that may show a sentence (`start`, `none`, then the story's person flags of
 * `stage/stage.config.ts`). It is the writer's claim, grounded in docs/corona-road/story.md: what story.md states as known at the
 * start of the case is `start`; what is learned by finding a missing person is that person's stage. Where story.md
 * says nothing, the sentence is not written. Pinned by vitest (src/data/investigationNotes.test.ts).
 *
 * Keep this file plain data with type-only imports, like stage.config.ts (the build reads it through esbuild).
 */

const k = (knownFrom: string, ja: string, en: string): NoteKnownPair => ({
  ja,
  en,
  knownFrom,
})

export const notes = {
  stages: {
    // The very first night: only what docs/corona-road/story.md says is known when the stakeout begins (the case, why she is
    // here, who watches). Nothing that is learned by seeing an anomaly or meeting a missing person.
    // This is a note of the investigation: the impressions told in the opening movie do not go into it.
    start: {
      tail: 2,
      lines: [
        k(
          'start',
          '行方不明が４人。殺人とは断定できない。',
          '4 missing. Can’t call it murder yet.'
        ),
        k(
          'start',
          '１人目は警察も本気でなかった。',
          'Police didn’t take #1 seriously.'
        ),
        k(
          'start',
          '４人目は子供。警察は急に本気になった。',
          '#4 is a child. Now police are serious.'
        ),
        k(
          'start',
          'コロナロードの異変が、手がかりでは。',
          'Corona Road’s anomalies may be a lead.'
        ),
        k(
          'start',
          '警備員室に頼んで、夜に張り込む。',
          'Asked security to stake out the place.'
        ),
        k(
          'start',
          '樫原くんは、ここの警備員で監視員。',
          'Kashihara: security and monitoring here.'
        ),
      ],
      scrib: [],
    },
    none: {
      tail: 2,
      lines: [
        k('start', '行方不明は４人。', '4 people missing.'),
        k(
          'start',
          'まだ、行方不明の誰も見つかっていない。',
          'No missing person found yet.'
        ),
        k(
          'start',
          'コロナロードの異変が、手がかりでは。',
          'Corona Road’s anomalies may be a lead.'
        ),
      ],
      scrib: [],
    },
    elder1: {
      tail: 2,
      lines: [
        k('elder1', '老人１人目を見つけた。', 'Found the 1st elder.'),
        k('elder1', '帰りたくないという。', 'Doesn’t want to go home.'),
        k(
          'elder1',
          '老人１人目は実務的で、少し頑固。',
          'First elder: practical, a bit stubborn.'
        ),
        k(
          'elder1',
          '異変でも、現実よりマシだと。',
          'Even an anomaly beats reality, they say.'
        ),
      ],
      scrib: [],
    },
    elder2: {
      tail: 2,
      lines: [
        k('elder2', '老人２人目を見つけたが、', 'Found the 2nd elder, but'),
        k('elder2', '帰りたくないという。', 'they don’t want to go home.'),
        k(
          'elder2',
          '２人目も、老人１人目と同じことを言う。',
          'Elder 2 says the same as elder 1.'
        ),
        k(
          'elder2',
          '人当たりがよく、こちらを気遣う。',
          'Warm, and worries about us.'
        ),
      ],
      scrib: [],
    },
    elder3: {
      tail: 2,
      lines: [
        k('elder3', '老人３人目を見つけた。', 'Found the 3rd elder.'),
        k(
          'elder3',
          'やはり帰りたくないという。',
          'Doesn’t want to go home either.'
        ),
        k('elder3', '乾いた冗談を言う。', 'Dry jokes.'),
        k(
          'elder3',
          '３人とも現実よりマシな優しい異変だと。',
          'All three call it kinder than reality.'
        ),
        k('elder3', '残るは４人目。子供。', 'One left. The child.'),
      ],
      scrib: [
        k(
          'elder3',
          '子供も見つかったら同じことを…？',
          'The child will say the same, too…?'
        ),
      ],
    },
    child: {
      tail: 2,
      lines: [
        k('child', '４人目、子供を見つけた。', 'Found the 4th. A child.'),
        k(
          'child',
          '子供の家の捜査は、すでに動いている。',
          'The family inquiry is already under way.'
        ),
      ],
      scrib: [
        k(
          'child',
          '帰りたくないのは、なぜ？',
          'Why don’t they want to go home?'
        ),
      ],
    },
  },

  /**
   * Hypothesis memos (#325): a flag that rises when a ledger anomaly marked with it (`memo_flag`, or `group: reiwa`
   * for `reiwa`) is reported, and the one line it adds to the end-of-night memo. The wording is confirmed (#325/#344).
   * `knownFrom` gates it like every other sentence: below that stage the flag
   * stays waiting (not lost) and is shown at the first result at or after it. The stage is the earliest the existing
   * net (`LEARNED` in investigationNotes.test.ts) lets these words appear: story.md calls the shutter line a working
   * hypothesis and names Showa as the era of the anomalies without saying at which point the detective knows either,
   * so both wait for `child`; the food line rests on what the elders' state shows (`elder1`).
   */
  memoFlags: {
    shutter: k(
      'child',
      'シャッターの向こうへ行ったまま、か。',
      'Went beyond the shutter, never back?'
    ),
    food: k(
      'elder1',
      '異変の食べ物は、口にして大丈夫らしい。',
      'Anomaly food seems safe to eat.'
    ),
    reiwa: k(
      'child',
      '昭和の通路に、令和の物が混じっている。',
      'Reiwa things in the Showa passage.'
    ),
  },

  /** The shift that found the child (#491): the one result memo that says the story moved. */
  finalFound: k(
    'child',
    '子供を発見。家の捜査が動き出した。',
    'Child found. The family inquiry begins.'
  ),

  // Only reachable after the child is found (the true ending, docs/corona-road/story.md).
  ending: {
    lines: [
      k('child', '異変を、すべて見送った。', 'Let every anomaly pass.'),
      // The dedicated progress line of the true ending (#491): the child reached a support service.
      k(
        'child',
        '子供は、相談窓口につながった。',
        'The child reached a support service.'
      ),
    ],
    // After the decision (#273, #490): things are moving toward a fix; what the family did stays unsaid.
    scrib: [
      k(
        'child',
        '状況は、解決へ向かっている。',
        'Things are moving toward a resolution.'
      ),
    ],
  },

  /**
   * Kept in the note fonts although no wording uses them today: the Latin letters and marks that the hand-made
   * character list of #297 carried (the Japanese fonts draw them where a Latin fallback falls through to them), and
   * kanji of earlier wording. Carried over in #501 P6 so the fonts stay byte-identical; emptying it shrinks the fonts.
   */
  fontKeep:
    // Latin letters and marks (a literal of its own: the full-width check of scripts/fullwidth-ja.mjs reads only
    // literals with Japanese in them, and these are half-width on purpose), then kanji of earlier wording.
    '#,.?ABDGHIKLMNPSTUWabcdefghijklmnoprstuvwy’' +
    '事二判十基塊婆容摘族杯正秒繰調超載返進限隠',
} satisfies StageNotes
