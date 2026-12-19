import type { StageNotes } from '../src/types/notes.ts'

/**
 * The note wording of the starter stage with a story (docs/stage-pack/stage-config.md, メモ文面): one stage per person
 * (`start`, `none`, then each person's flag in the order of `story`), the final person's line (`finalFound`) and the lines
 * of the true ending (`ending`). Write your own here; the type is StageNotes in src/types/notes.ts. After changing a line
 * rebuild the note fonts (docs/stage-pack/stage-pack.md step 7).
 */
export const notes: StageNotes = {
  stages: {
    start: {
      tail: 1,
      lines: [
        { knownFrom: 'start', ja: '夜に張り込む。', en: 'A stakeout tonight.' },
      ],
      scrib: [],
    },
    none: {
      tail: 1,
      lines: [
        {
          knownFrom: 'start',
          ja: '異変が、手がかりでは。',
          en: 'The anomalies may be a lead.',
        },
      ],
      scrib: [],
    },
    first: {
      tail: 1,
      lines: [
        {
          knownFrom: 'first',
          ja: '１人目を見つけた。',
          en: 'Found the first one.',
        },
      ],
      scrib: [],
    },
    second: {
      tail: 1,
      lines: [
        {
          knownFrom: 'second',
          ja: '２人目も見つけた。',
          en: 'Found the second one.',
        },
      ],
      scrib: [],
    },
    last: {
      tail: 1,
      lines: [
        {
          knownFrom: 'last',
          ja: '最後の１人を見つけた。',
          en: 'Found the last one.',
        },
      ],
      scrib: [],
    },
  },
  memoFlags: {},
  finalFound: {
    knownFrom: 'last',
    ja: 'これで全員そろった。',
    en: 'That is everyone.',
  },
  ending: {
    lines: [
      { knownFrom: 'last', ja: '夜が明けた。', en: 'The night is over.' },
    ],
  },
  fontKeep: '',
}
