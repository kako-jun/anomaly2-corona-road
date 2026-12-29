// NOTE: read by scripts/check.mjs through Node's type stripping: erasable TypeScript only, no imports.

/**
 * Every inspection `npm run check` runs, in order (#501 P9). CI runs `npm run check` and nothing else, so this list is
 * the single place that says what is inspected; `src/test/checkSteps.test.ts` pins that the inspections CI ran before
 * the one-command form are all still here.
 *
 * `when`: `always` runs for every stage pack; `default-stage` only for the default pack's own data (`stage/`, all tests);
 * `other-stage` only for another pack or `STAGE_TESTS=engine` (the tests that do not read the default pack's data).
 */
export interface CheckStep {
  id: string
  label: string
  /** The command and its arguments (no shell). */
  cmd: readonly string[]
  when: 'always' | 'default-stage' | 'other-stage'
}

export const CHECK_STEPS: readonly CheckStep[] = [
  {
    id: 'stage-pack',
    label: 'The stage pack has every required part (optional ones are listed)',
    cmd: ['npm', 'run', 'check:stage-pack'],
    when: 'always',
  },
  { id: 'lint', label: 'Lint', cmd: ['npm', 'run', 'lint'], when: 'always' },
  {
    id: 'fullwidth',
    label: 'Fullwidth digits in Japanese dialogue',
    cmd: ['npm', 'run', 'check:fullwidth'],
    when: 'always',
  },
  {
    id: 'spawn-hints',
    label: 'Spawn hints (the stage settings say how many per anomaly)',
    cmd: ['npm', 'run', 'check:spawn-hints'],
    when: 'always',
  },
  {
    id: 'dialogue-counts',
    label: 'Dialogue counts per condition (quota / situation)',
    cmd: ['npm', 'run', 'check:dialogue-counts'],
    when: 'always',
  },
  {
    id: 'test',
    label: 'Tests (all of them)',
    cmd: ['npm', 'test'],
    when: 'default-stage',
  },
  {
    id: 'test-starter',
    label: 'Tests of the starter pack (the starter builds and plays one lap)',
    cmd: ['npm', 'run', 'test:starter'],
    when: 'default-stage',
  },
  {
    id: 'test-starter-story',
    label:
      'Tests of the starter pack with a story (it builds and plays one lap)',
    cmd: ['npm', 'run', 'test:starter-story'],
    when: 'default-stage',
  },
  {
    id: 'test-engine',
    label:
      "Tests that do not read the default pack (stage/) (the engine's and the pack's own)",
    cmd: ['npm', 'run', 'test:engine'],
    when: 'other-stage',
  },
  {
    id: 'composite-selftest',
    label: 'Selftest of composite-polygon.py',
    cmd: ['npm', 'run', 'check:composite-selftest'],
    when: 'always',
  },
  {
    id: 'bezel',
    label: 'Monitor frame picture vs CSS opening and clip-path',
    cmd: ['npm', 'run', 'check:bezel'],
    when: 'always',
  },
  {
    id: 'bezel-overlays',
    label: 'No image anomaly more than 50% hidden by the monitor frame (#457)',
    cmd: ['npm', 'run', 'check:bezel-overlays'],
    when: 'always',
  },
  {
    id: 'note-fonts',
    label: 'Note fonts have every listed character',
    cmd: ['npm', 'run', 'check:note-fonts'],
    when: 'always',
  },
  {
    id: 'build',
    label: 'Type check & build',
    cmd: ['npm', 'run', 'build'],
    when: 'always',
  },
]

/** The steps that run for this pack (`stageDir`; `engineTests` = STAGE_TESTS=engine). */
export const stepsFor = (
  stageDir: string,
  engineTests: boolean
): CheckStep[] => {
  const other = stageDir !== 'stage' || engineTests
  return CHECK_STEPS.filter(s =>
    s.when === 'always' ? true : s.when === 'other-stage' ? other : !other
  )
}
