// NOTE: read by scripts/check-stage-pack.mjs through Node's type stripping: erasable TypeScript only, no imports.

/** Width and height of a WebP file's bytes, read from its header (lossy VP8, lossless VP8L or extended VP8X). */
export const webpSizeOf = (
  b: Uint8Array,
  name = 'file'
): { width: number; height: number } => {
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...b.subarray(from, to))
  if (b.length < 30 || ascii(0, 4) !== 'RIFF' || ascii(8, 12) !== 'WEBP')
    throw new Error(`${name}: not a WebP file`)
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const chunk = ascii(12, 16)
  if (chunk === 'VP8 ')
    return {
      width: view.getUint16(26, true) & 0x3fff,
      height: view.getUint16(28, true) & 0x3fff,
    }
  if (chunk === 'VP8L') {
    const n = view.getUint32(21, true)
    return { width: (n & 0x3fff) + 1, height: ((n >>> 14) & 0x3fff) + 1 }
  }
  if (chunk === 'VP8X') {
    const u24 = (at: number) =>
      view.getUint8(at) |
      (view.getUint8(at + 1) << 8) |
      (view.getUint8(at + 2) << 16)
    return { width: u24(24) + 1, height: u24(27) + 1 }
  }
  throw new Error(`${name}: unknown WebP chunk "${chunk}"`)
}

/**
 * The camera photos are 3:4 (docs/stage-pack/stage-config.md "エンジン側の前提"): the monitor's glass is 3:4, so a photo of
 * another shape would be cut or letterboxed. `width / height` may differ from 0.75 by this much (676x900 = 0.7511 is
 * fine; 640x480 or 900x676 is not).
 */
export const PHOTO_ASPECT_TOLERANCE = 0.002

export const isPhotoAspect = (width: number, height: number): boolean =>
  Math.abs(width / height - 3 / 4) < PHOTO_ASPECT_TOLERANCE
