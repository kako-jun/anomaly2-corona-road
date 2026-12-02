#!/usr/bin/env node
// Type check of the game against the stage pack it reads (`STAGE_DIR`, default `stage/`; #501 P9).
//
// tsconfig.json points `@stage/*` at `stage/`, which cannot follow an environment variable. For the default pack this is
// plain `tsc`. For another pack (`STAGE_DIR=starter`) a throwaway config next to tsconfig.json extends it with `@stage/*`
// aimed at that pack and without the tests that read the default pack's own data (src/test/stageBoundTests.ts), runs
// `tsc -p` on it and removes it: the pack's own files and everything the game takes from `@stage/` are checked against
// the engine's types. (`lib` is ES2022 there because the excluded tests are what pull that lib in for the default check.)
//
//   npm run typecheck
//   STAGE_DIR=starter npm run typecheck
//   STAGE_TESTS=engine npm run typecheck   the pack in stage/ is a fork's: leave out the tests of Corona Road's data too
import { spawn, spawnSync } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { STAGE_BOUND_TESTS } from '../src/test/stageBoundTests.ts'
import { DEFAULT_STAGE_DIR, STAGE_DIR } from '../src/utils/stageDir.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const tsc = join(root, 'node_modules/.bin/tsc')
const run = args =>
  spawnSync(tsc, args, { cwd: root, stdio: 'inherit' }).status ?? 1

// STAGE_TESTS=engine: the pack in stage/ is another stage's (a fork), so the tests written against Corona Road's data are
// left out of the type check as they are from the test run (docs/stage-pack/stage-pack.md step 2)
const engineTests = process.env.STAGE_TESTS === 'engine'
if (STAGE_DIR === DEFAULT_STAGE_DIR && !engineTests) process.exit(run([]))

const config = join(root, 'tsconfig.stage-check.json')
writeFileSync(
  config,
  JSON.stringify({
    extends: './tsconfig.json',
    compilerOptions: {
      lib: ['ES2022', 'DOM', 'DOM.Iterable'],
      paths: { '@stage/*': [`${STAGE_DIR}/*`] },
    },
    include: ['src', 'stage', 'starter', 'starter-story'],
    // the tests that read the default pack's own data (src/test/stageBoundTests.ts) are written against it, not this pack
    exclude: STAGE_BOUND_TESTS,
  })
)
const cleanup = () => rmSync(config, { force: true })
// spawnSync would block the event loop and starve the handlers, so the staged run is async. An interrupt must not leave
// the throwaway config behind: stop tsc, remove it and leave with the conventional 128+signal code.
const child = spawn(tsc, ['-p', config], { cwd: root, stdio: 'inherit' })
for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
]) {
  process.once(signal, () => {
    child.kill(signal)
    cleanup()
    process.exit(code)
  })
}
child.on('error', () => {
  cleanup()
  process.exit(1)
})
child.on('close', status => {
  cleanup()
  process.exit(status ?? 1)
})
