// Print how many anomalies the ledger (stage/anomalies.yaml merged with src/engine/anomalies.yaml) holds, by kind / status / category /
// anomaly_type and cross tabs. The ledger is the single source of truth for progress; do not copy
// these numbers into docs. Uses the same parser/validation as the build (src/utils/anomalyLedger.ts,
// loaded through Node's built-in TypeScript type stripping), so a broken entry fails here too.
//
//   npm run ledger:summary [path/to/ledger.yaml]   (default: the merged stage + engine ledger)
//
// Requires Node >=22.18 (package.json "engines"): the TypeScript parser is imported as-is.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 18)) {
  console.error(
    `ledger:summary needs Node >=22.18 (found ${process.versions.node}): it imports src/utils/anomalyLedger.ts directly and relies on Node's built-in TypeScript type stripping, which is only on by default from 22.18.`
  )
  process.exit(1)
}

const { parse: parseYaml } = await import('yaml')
const { parseLedgerRecords } = await import('../src/utils/anomalyLedger.ts')
const { readLedgerYaml } = await import('../src/utils/ledgerFiles.ts')

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
// No argument: the merged ledger the game reads (stage/anomalies.yaml + src/engine/anomalies.yaml, #501 P4).
// A path: that one file alone, as a whole ledger.
const records = parseLedgerRecords(
  process.argv[2]
    ? parseYaml(readFileSync(resolve(process.argv[2]), 'utf8'))
    : readLedgerYaml(root)
)

const NONE = '(none)'
const counts = keyFn => {
  const map = new Map()
  for (const r of records) {
    const k = keyFn(r)
    map.set(k, (map.get(k) ?? 0) + 1)
  }
  return [...map.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0])
  )
}

const printCounts = (title, keyFn) => {
  console.log(`\n${title}`)
  for (const [k, n] of counts(keyFn)) console.log(`  ${k.padEnd(18)} ${n}`)
}

const printCross = (title, rowFn, colFn) => {
  const rows = [...new Set(records.map(rowFn))].sort()
  const cols = [...new Set(records.map(colFn))].sort()
  const cell = (r, c) =>
    records.filter(x => rowFn(x) === r && colFn(x) === c).length
  const w = Math.max(18, ...cols.map(c => c.length + 2))
  console.log(`\n${title}`)
  console.log('  ' + ''.padEnd(18) + cols.map(c => c.padStart(w)).join(''))
  for (const r of rows) {
    console.log(
      '  ' +
        r.padEnd(18) +
        cols.map(c => String(cell(r, c) || '-').padStart(w)).join('')
    )
  }
}

console.log(`anomalies.yaml: ${records.length} entries`)
printCounts('group (the gated group)', r => r.group ?? 'other')
printCounts('kind', r => r.kind)
printCounts('status', r => r.status)
printCounts('category', r => r.category ?? NONE)
printCounts('anomaly_type', r => r.anomalyType)
printCross(
  'kind x status',
  r => r.kind,
  r => r.status
)
printCross(
  'category x status',
  r => r.category ?? NONE,
  r => r.status
)
printCross(
  'anomaly_type x status',
  r => r.anomalyType,
  r => r.status
)
printCross(
  'category x kind/status',
  r => r.category ?? NONE,
  r => `${r.kind}/${r.status}`
)

// category as an array (#347): entries with more than one correct report, and the chance that pressing one of
// the four non-camera category keys at random on a produced image entry is correct (the average of
// non-camera correct answers / 4; a listed camera adds a fifth key, so it is counted apart).
const images = records.filter(
  r => r.kind === 'image' && r.status === 'produced'
)
const all = r => r.categories ?? (r.category ? [r.category] : [])
const nonCamera = r => all(r).filter(c => c !== 'Camera').length
const withArray = images.filter(r => r.categories?.length)
const withCamera = images.filter(r => all(r).includes('Camera'))
const hit = images.reduce((s, r) => s + nonCamera(r) / 4, 0) / images.length
console.log(
  `\ncategory as an array (produced image entries: ${images.length})\n  category is an array  ${withArray.length}\n  Camera listed         ${withCamera.length}`
)
printCounts('  correct categories per entry', r =>
  r.kind === 'image' && r.status === 'produced'
    ? String(all(r).length)
    : '(not produced image)'
)
console.log(
  `  random-key hit rate   ${(hit * 100).toFixed(1)}% (one of 4 non-camera keys at random)`
)
