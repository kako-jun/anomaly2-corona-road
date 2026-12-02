import { brotliDecompressSync } from 'node:zlib'

// NOTE: read by scripts/check-stage-pack.mjs through Node's type stripping: erasable TypeScript only, and `.ts` on the
// imports of values. Node only.

/**
 * Whether a WOFF2 font has a glyph for each character, read from its `cmap` table (#501 P10). `npm run check:note-fonts`
 * (fontTools) does the same in Python; this one lets `npm run check:stage-pack` say it too, without Python.
 * Returns a test `has(codePoint)`. Throws on a file that is not a WOFF2 with a Unicode `cmap` of format 4 or 12.
 */
export const woff2CharTest = (file: Uint8Array): ((cp: number) => boolean) => {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  if (file.length < 48 || view.getUint32(0) !== 0x774f4632)
    throw new Error('not a WOFF2 file')
  const numTables = view.getUint16(12)
  const compressedSize = view.getUint32(20)
  let at = 48
  const base128 = (): number => {
    let n = 0
    for (let i = 0; i < 5; i++) {
      const byte = view.getUint8(at++)
      n = n * 128 + (byte & 0x7f)
      if (!(byte & 0x80)) return n
    }
    throw new Error('broken table directory')
  }
  // the tables sit one after another in the decompressed stream, in directory order; find where `cmap` (known tag 0) is
  let offset = 0
  let cmap: { start: number; length: number } | undefined
  for (let i = 0; i < numTables; i++) {
    const flags = view.getUint8(at++)
    const tagIndex = flags & 0x3f
    let tag = ''
    if (tagIndex === 63) {
      tag = String.fromCharCode(...file.subarray(at, at + 4))
      at += 4
    }
    const version = flags >> 6
    const origLength = base128()
    const isGlyfLoca = tagIndex === 10 || tagIndex === 11
    const transformed = isGlyfLoca ? version !== 3 : version !== 0
    const length = transformed ? base128() : origLength
    if (tagIndex === 0 || tag === 'cmap') cmap = { start: offset, length }
    offset += length
  }
  if (!cmap) throw new Error('no cmap table')
  const data = brotliDecompressSync(file.subarray(at, at + compressedSize))
  const t = new DataView(data.buffer, data.byteOffset + cmap.start, cmap.length)
  const tests: ((cp: number) => boolean)[] = []
  for (let i = 0; i < t.getUint16(2); i++) {
    const platform = t.getUint16(4 + i * 8)
    const encoding = t.getUint16(6 + i * 8)
    const sub = t.getUint32(8 + i * 8)
    if (
      !(
        platform === 0 ||
        (platform === 3 && (encoding === 1 || encoding === 10))
      )
    )
      continue
    const format = t.getUint16(sub)
    if (format === 4) {
      const segs = t.getUint16(sub + 6) / 2
      const ends = sub + 14
      const starts = ends + segs * 2 + 2
      const deltas = starts + segs * 2
      const ranges = deltas + segs * 2
      tests.push(cp => {
        if (cp > 0xffff) return false
        for (let s = 0; s < segs; s++) {
          if (t.getUint16(ends + s * 2) < cp) continue
          const start = t.getUint16(starts + s * 2)
          if (start > cp) return false
          const delta = t.getUint16(deltas + s * 2)
          const range = t.getUint16(ranges + s * 2)
          if (range === 0) return ((cp + delta) & 0xffff) !== 0
          const glyph = t.getUint16(ranges + s * 2 + range + (cp - start) * 2)
          return glyph !== 0 && ((glyph + delta) & 0xffff) !== 0
        }
        return false
      })
    } else if (format === 12) {
      const groups = t.getUint32(sub + 12)
      tests.push(cp => {
        for (let g = 0; g < groups; g++) {
          const from = sub + 16 + g * 12
          if (cp >= t.getUint32(from) && cp <= t.getUint32(from + 4))
            return true
        }
        return false
      })
    }
  }
  if (tests.length === 0) throw new Error('no Unicode cmap of format 4 or 12')
  return cp => tests.some(test => test(cp))
}
