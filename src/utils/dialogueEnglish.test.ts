import { describe, expect, it } from 'vitest'
import virtualLedger from 'virtual:dialogue'
import type { DialogueLedger } from './dialogueLedger'
import { pickSubtitle } from './subtitle'
import { SUBTITLE_EN_ENABLED } from './gameConfig'

// An English game shows no Japanese subtitle (#37): every line of the stage's ledger has its `en`.
const ledger: DialogueLedger = virtualLedger

describe('the English of the dialogue ledger', () => {
  it('has an en for every line', () => {
    const missing = ledger.entries.flatMap(entry =>
      entry.lines.flatMap((line, i) =>
        pickSubtitle(line, 'en', SUBTITLE_EN_ENABLED).english
          ? []
          : [`${entry.id}#${i + 1}`]
      )
    )
    expect(ledger.entries.length).toBeGreaterThan(0)
    expect(missing).toEqual([])
  })
})
