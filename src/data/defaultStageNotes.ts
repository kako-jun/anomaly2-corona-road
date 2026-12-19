import type { StageNotes } from '../types/notes'

/**
 * The smallest investigation-note wording a stage with no story (`story: null`) can start from (#501 P6). The starter
 * stage (`starter/notes.ts`) uses it as it is. A new stage may do the same: `export { DEFAULT_STAGE_NOTES as notes }
 * from '../src/data/defaultStageNotes.ts'` in its `notes.ts`, then write its own lines when it has them. A stage with a
 * story cannot use it (its person stages, the final person's line and the ending are its own; the build says which is
 * missing; the sample is the pack starter-story/). The characters are all in the note fonts of this repository, so
 * the template needs no font rebuild for them (a stage's own fonts are made from its own wording: docs/stage-pack/stage-pack.md).
 */
export const DEFAULT_STAGE_NOTES: StageNotes = {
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
  },
  memoFlags: {},
  finalFound: null,
  ending: null,
  fontKeep: '',
}
