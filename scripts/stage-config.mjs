#!/usr/bin/env node
// The stage settings (`stage.config.ts` of the stage pack folder, `STAGE_DIR`, default `stage/`) for the scripts: Node
// scripts import `stage` and `STAGE_DIR` from here, Python scripts read the JSON this prints (scripts/stage_config.py).
// Node >= 22.18 loads the .ts file directly.
import { realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { STAGE_DIR } from '../src/utils/stageDir.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const { stage } = await import(
  pathToFileURL(join(root, STAGE_DIR, 'stage.config.ts')).href
)

export { stage, STAGE_DIR }

// realpath on both sides: a symlinked path to this file still counts as running it directly
if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
)
  process.stdout.write(JSON.stringify(stage))
