import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { stage } from '../../starter-story/stage.config'
import { notes } from '../../starter-story/notes'
import { effects } from '../../starter-story/effects'
import { stage as starterStage } from '../../starter/stage.config'
import { parseLedgerRecords } from '../utils/anomalyLedger'
import {
  DIALOGUE_FILES,
  dialogueCountShortfalls,
  parseDialogueLedger,
} from '../utils/dialogueLedger'
import { readLedgerYaml } from '../utils/ledgerFiles'
import { checkStageNotes } from '../utils/stageNotes'
import { inspectStagePack } from '../utils/stagePackCheck'
import { checkLedgerAgainstStage, checkStory } from '../utils/storyConfig'

/**
 * `starter-story/` (docs/stage-pack/stage-pack.md "物語を足す") is the sample a stage with a story starts from: copy it and
 * it builds. This test reads that folder itself, whichever pack is selected (`STAGE_DIR`), and runs on it the checks the
 * build runs for a story, so the sample cannot rot. `STAGE_DIR=starter-story npm run check` builds and plays it too
 * (src/stage/stageLap.test.tsx).
 */
const ROOT = process.cwd()
const PACK = 'starter-story'
const read = (file: string) =>
  parseYaml(readFileSync(resolve(ROOT, PACK, file), 'utf8'))
const records = parseLedgerRecords(
  readLedgerYaml(ROOT, undefined, `${PACK}/anomalies.yaml`)
)
const docs = () => {
  const parsed = { flags: read('dialogue/flags.yaml') } as Parameters<
    typeof parseDialogueLedger
  >[0]
  for (const f of DIALOGUE_FILES)
    (parsed as Record<string, unknown>)[f] = read(`dialogue/${f}.yaml`)
  return parsed
}
const dialogue = parseDialogueLedger(
  docs(),
  new Set(records.map(r => r.id)),
  stage.dialogue.speakers
)
const story = stage.story!
const fileExists = (urlPath: string) =>
  [`${PACK}/public`, 'public'].some(dir =>
    existsSync(resolve(ROOT, dir, `.${urlPath}`))
  )

describe('starter-story: the sample pack with a story', () => {
  it('has a story: people, a final person, the ending and a gated group', () => {
    expect(story.steps.length).toBeGreaterThanOrEqual(2)
    expect(story.gated).not.toBeNull()
    expect(starterStage.story).toBeNull() // the plain starter has none
  })

  it('has every required part of a stage pack (the list of npm run check:stage-pack)', () => {
    const report = inspectStagePack({
      root: ROOT,
      stageDir: PACK,
      stage,
      notes,
      effects,
    })
    expect(report.required).toEqual([])
  })

  it('passes the story checks the build runs', () => {
    expect(() =>
      checkStory(story, dialogue, records, {
        cameraIds: stage.cameras.map(c => c.id),
        fileExists,
      })
    ).not.toThrow()
    expect(() =>
      checkLedgerAgainstStage(
        records,
        new Set(dialogue.flags.map(f => f.name)),
        story
      )
    ).not.toThrow()
    expect(() => checkStageNotes(notes, story)).not.toThrow()
  })

  it('meets its own minimum conversation counts, including the closings after the final person', () => {
    expect(
      dialogueCountShortfalls(dialogue.entries, stage.dialogue.minCounts, true)
    ).toEqual([])
    expect(stage.dialogue.minCounts.closingAfterFinal).toBeGreaterThan(0)
  })

  it('is refused without its story, for what only a story has (a closing after the final person)', () => {
    expect(() => checkStory(null, dialogue, records, {})).toThrow(
      /final: true" needs a story/
    )
  })

  it('asks for the closings after the final person: without them four counts are short', () => {
    const without = dialogue.entries.filter(
      e => !(e.kind === 'closing' && e.final)
    )
    expect(
      dialogueCountShortfalls(without, stage.dialogue.minCounts, true)
    ).toHaveLength(4)
  })
})
