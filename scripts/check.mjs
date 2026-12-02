#!/usr/bin/env node
// Every inspection in one command (#501 P9): `npm run check`. CI runs this and nothing else.
//
// The list is `CHECK_STEPS` in src/utils/checkSteps.ts. Every step runs even when an earlier one fails, so one run
// shows everything that is wrong; the stage pack's list of what is still missing (required / optional) comes first.
// The exit code is 1 when any step failed.
//
//   npm run check                      Corona Road's own pack (stage/): every test
//   STAGE_DIR=starter npm run check    another pack: the stage-independent tests only
//   STAGE_TESTS=engine npm run check   the pack in stage/ is another stage's (a fork): leave out Corona Road's tests
import { spawnSync } from 'node:child_process'
import { STAGE_DIR } from '../src/utils/stageDir.ts'
import { stepsFor } from '../src/utils/checkSteps.ts'

const steps = stepsFor(STAGE_DIR, process.env.STAGE_TESTS === 'engine')
console.log(`npm run check: ${steps.length} inspections on the stage pack "${STAGE_DIR}/"\n`)
const results = []
for (const [i, step] of steps.entries()) {
  console.log(`\n=== [${i + 1}/${steps.length}] ${step.label}\n    $ ${step.cmd.join(' ')}`)
  const started = Date.now()
  const done = spawnSync(step.cmd[0], step.cmd.slice(1), { stdio: 'inherit', env: process.env })
  results.push({ step, ok: done.status === 0, seconds: Math.round((Date.now() - started) / 1000) })
}
console.log('\n=== Summary')
for (const r of results) console.log(`  ${r.ok ? 'ok  ' : 'FAIL'}  ${r.step.label} (${r.seconds}s)`)
const failed = results.filter(r => !r.ok)
console.log(failed.length === 0 ? '\nAll inspections passed.' : `\n${failed.length} inspection(s) failed: ${failed.map(r => r.step.id).join(', ')}`)
process.exit(failed.length === 0 ? 0 : 1)
