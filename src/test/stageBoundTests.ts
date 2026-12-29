/**
 * The test files that read the default pack's own data (`stage/`): its ledger (316 overlays, the elders and the child), its
 * dialogue, its note wording, or the default folder name `stage/` in a mocked file system. They are the stage's tests,
 * not the engine's: a stage forked from this repository with other data deletes them or leaves them out with
 * `STAGE_TESTS=engine` (`npm run test:engine`), which runs everything else - the engine's tests (with their own made-up
 * data) and the pack tests of `src/stage/` - against the selected pack (`STAGE_DIR`, default `stage/`).
 *
 * `npm run check` with `STAGE_DIR=starter` runs exactly that, so a stage-bound test missing from this list fails there.
 * Plain data: vite.config.ts reads it to build the test `exclude`.
 */
export const STAGE_BOUND_TESTS: readonly string[] = [
  'src/App.openingMovie.test.tsx',
  'src/components/Cabinet.test.tsx',
  'src/components/Cabinet.trace.test.tsx',
  'src/components/FeedSprites.test.tsx',
  'src/components/GameOverScreen.test.tsx',
  'src/components/OpeningMovie.recovery.test.tsx',
  'src/components/StartScreen.test.tsx',
  'src/data/anomalyLedger.test.ts',
  'src/data/investigationNotes.test.ts',
  'src/hooks/useGameState.child.test.tsx',
  'src/hooks/useGameState.test.tsx',
  'src/hooks/useGameState.trace.test.tsx',
  'src/hooks/useSubtitle.test.tsx',
  'src/styles/retro.test.ts',
  'src/utils/anomalyLedger.test.ts',
  'src/utils/anomalyLedgerPlugin.test.ts',
  'src/utils/dialogueEngine.test.ts',
  'src/utils/dialogueEnglish.test.ts',
  'src/utils/dialogueLedger.test.ts',
  'src/utils/dialoguePhrases.corona.test.ts',
  'src/utils/dialogueLedgerPlugin.test.ts',
  'src/utils/effectBuild.test.ts',
  'src/utils/effectRegistry.test.ts',
  'src/utils/endingJudge.test.ts',
  'src/utils/eyesCategory.test.ts',
  'src/utils/feedGlitch.test.ts',
  'src/utils/investigationNote.test.ts',
  'src/utils/ledgerFiles.test.ts',
  'src/utils/memoSelect.test.ts',
  'src/utils/memoSketches.test.ts',
  'src/utils/modelPlate.test.ts',
  'src/utils/monitorEffects.test.ts',
  'src/utils/nonImageEffectTable.test.ts',
  'src/utils/nonImageSpawn.test.ts',
  'src/utils/reiwa.test.ts',
  'src/utils/shareFound.test.ts',
  'src/utils/shareImage.test.ts',
  'src/utils/shiftProgress.test.ts',
  'src/utils/shiftProgressMemo.test.ts',
  'src/utils/stageEffectFixture.test.ts',
  'src/utils/stageNotes.test.ts',
  'src/utils/uiAssets.corona.test.ts',
  'src/utils/stagePublic.test.ts',
  'src/utils/voicePromotion.test.ts',
  'src/utils/voiceSounds.test.ts',
  'src/utils/voiceToHold.test.ts',
]
