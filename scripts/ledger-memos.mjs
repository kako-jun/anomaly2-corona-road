// Print the one-liners (`memo`) of the merged anomaly ledger (stage/anomalies.yaml + src/engine/anomalies.yaml, #501 P4)
// as JSON [{ id, ja, en }], in ledger order, for the Python scripts (scripts/ledger_files.py). Every kind and status,
// with the stage's engine_overrides applied: the same parser as the build (Node >=22.18, built-in type stripping).
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { parseLedgerRecords } = await import('../src/utils/anomalyLedger.ts')
const { readLedgerYaml } = await import('../src/utils/ledgerFiles.ts')

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const memos = parseLedgerRecords(readLedgerYaml(root)).flatMap(r =>
  r.memo ? [{ id: r.id, ja: r.memo.ja, en: r.memo.en }] : []
)
process.stdout.write(JSON.stringify(memos))
