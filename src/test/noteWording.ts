import { parseLedgerRecords } from '../utils/anomalyLedger'
import {
  FINAL_FOUND_PROGRESS,
  LABELS,
  LAST_NIGHT,
  MEMO_FLAG_TEXT,
  OUTCOMES,
  QUOTA_MET_LINES,
  STAGES,
} from '../data/investigationNotes'
import type { Pair } from '../data/investigationNotes'
import { readLedgerYaml } from '../utils/ledgerFiles'

/** Every `{ ja, en }` inside a value (a label that is a function is called with 0..11). */
export const pairsIn = (v: unknown): Pair[] => {
  if (typeof v === 'function') {
    return Array.from({ length: 12 }, (_, n) =>
      (v as (n: number) => unknown)(n)
    ).flatMap(pairsIn)
  }
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    if (typeof o.ja === 'string' && typeof o.en === 'string')
      return [o as unknown as Pair]
    return Object.values(o).flatMap(pairsIn)
  }
  return []
}

/**
 * The one-liners of EVERY ledger entry (#325), planned and non-image ones too (not only the entries the game draws
 * today): they are handwritten lines on the same paper, and an entry that is promoted later must already fit.
 */
export const LEDGER_MEMOS: Pair[] = parseLedgerRecords(
  readLedgerYaml(process.cwd())
).flatMap(r => (r.memo ? [r.memo] : []))

/**
 * Everything the note writes in its handwriting fonts: the stage's wording (stage/notes.ts, through the engine's
 * exports), the engine's stock lines and labels, and the ledger's one-liners.
 */
export const ALL_NOTE_WORDING: Pair[] = [
  STAGES,
  OUTCOMES,
  QUOTA_MET_LINES,
  LAST_NIGHT,
  LABELS,
  MEMO_FLAG_TEXT,
  FINAL_FOUND_PROGRESS,
  LEDGER_MEMOS,
].flatMap(pairsIn)

/** What the engine writes at run time on the Japanese paper besides the wording: digits (counts, clock) and marks. */
export const NOTE_RUNTIME_CHARS = '0123456789０１２３４５６７８９！？:'
