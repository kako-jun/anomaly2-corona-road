import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { inPackFolder } from './stageDir'
import { isPhotoAspect, webpSizeOf } from './webpSize'
import { woff2CharTest } from './woff2Chars'

describe('webpSizeOf / isPhotoAspect (the photo checks of check:stage-pack, #501 P10)', () => {
  it('reads the size of a WebP file', () => {
    expect(webpSizeOf(readFileSync('starter/public/images/cam1.webp'))).toEqual(
      {
        width: 676,
        height: 900,
      }
    )
  })
  it('refuses a file that is not a WebP', () => {
    expect(() => webpSizeOf(readFileSync('package.json'), 'x')).toThrow(
      /not a WebP/
    )
  })
  it('accepts 3:4 within 0.002 and nothing else', () => {
    expect(isPhotoAspect(675, 900)).toBe(true)
    expect(isPhotoAspect(676, 900)).toBe(true)
    expect(isPhotoAspect(900, 676)).toBe(false)
    expect(isPhotoAspect(640, 480)).toBe(false)
    expect(isPhotoAspect(680, 900)).toBe(false)
  })
})

describe('woff2CharTest (the font check of check:stage-pack, #501 P10)', () => {
  const has = woff2CharTest(
    readFileSync('starter/public/fonts/note-yomogi.woff2')
  )
  it('says which characters the font has: all of the list, and not one that is missing', () => {
    const list = readFileSync('starter/fonts/note-chars.txt', 'utf8').replace(
      /\n/g,
      ''
    )
    expect([...list].filter(c => !has(c.codePointAt(0)!))).toEqual([])
    expect(has('龍'.codePointAt(0)!)).toBe(false)
    expect(has(0x1f600)).toBe(false)
  })
  it('refuses a file that is not a WOFF2', () => {
    expect(() => woff2CharTest(readFileSync('package.json'))).toThrow(
      /not a WOFF2/
    )
  })
})

describe('inPackFolder (messages name the pack by its real folder, #501 P10)', () => {
  it("rewrites the pack's own file names and leaves the ledger's logical paths", () => {
    const text =
      'stage/dialogue/spawn-hints.yaml entry x: "A" is not in stage/anomalies.yaml; overlay stage/overlays/cam01/a.webp; stage/notes.ts'
    expect(inPackFolder(text, 'mine')).toBe(
      'mine/dialogue/spawn-hints.yaml entry x: "A" is not in mine/anomalies.yaml; overlay stage/overlays/cam01/a.webp; mine/notes.ts'
    )
    expect(inPackFolder(text, 'stage')).toBe(text)
  })
})
