import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import { DIALOGUE_FILES } from './dialogueLedger'
import { STAGE_DIR } from './stageDir'

/** The corona road's own dialogue ledger is full (over 1000 lines): a read that misses most of it must fail. Stage-bound (src/test/stageBoundTests.ts): a stage forked from this repository does not have this many lines. The generic "not empty" check is in dialoguePhrases.test.ts. */

const count = DIALOGUE_FILES.reduce((n, file) => {
  const doc = parse(
    readFileSync(
      join(process.cwd(), STAGE_DIR, 'dialogue', `${file}.yaml`),
      'utf8'
    )
  ) as { dialogues?: { lines: unknown[] }[] }
  return n + (doc.dialogues ?? []).reduce((m, d) => m + d.lines.length, 0)
}, 0)

describe('dialogue ledger size (corona road)', () => {
  it('reads every line of the full ledger', () => {
    expect(count).toBeGreaterThan(1000)
  })
})
