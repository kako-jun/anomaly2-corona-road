#!/usr/bin/env node
// What the stage pack (`STAGE_DIR`, default `stage/`) still needs, in one list (#501 P9): the required parts that are
// missing fail (exit 1) and say what to add; the optional ones are listed with what the game does without them.
// The build and the tests check content deeply and stop at the first error; this gathers every missing part at once.
//
//   npm run check:stage-pack
//   STAGE_DIR=starter npm run check:stage-pack
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { STAGE_DIR } from '../src/utils/stageDir.ts'
import { formatReport, inspectStagePack } from '../src/utils/stagePackCheck.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const loadErrors = []
const load = async (file, pick) => {
  try {
    return (await import(pathToFileURL(join(root, STAGE_DIR, file)).href))[pick]
  } catch (e) {
    if (e?.code !== 'ERR_MODULE_NOT_FOUND' || !String(e.message).includes(file))
      loadErrors.push({ area: 'files', message: `${STAGE_DIR}/${file} cannot be read: ${e.message}` })
    return undefined
  }
}
const stage = await load('stage.config.ts', 'stage')
const notes = await load('notes.ts', 'notes')
const effects = await load('effects.ts', 'effects')
const report = inspectStagePack({ root, stageDir: STAGE_DIR, stage, notes, effects, loadErrors })
console.log(formatReport(report, STAGE_DIR))
process.exit(report.required.length > 0 ? 1 : 0)
