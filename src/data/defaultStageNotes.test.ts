import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { pairsIn } from '../test/noteWording'
import { DEFAULT_STAGE_NOTES } from './defaultStageNotes'

/**
 * The template says a stage may use it as is without rebuilding the fonts (#501 P6): every character it writes must
 * be in the character lists of this repository's note fonts (`npm run check:note-fonts` ties them to the woff2).
 */
const missing = (listPath: string, text: string) => {
  const list = new Set(readFileSync(listPath, 'utf8').replace(/\n/g, ''))
  return [...new Set(text)].filter(c => !list.has(c))
}

describe('default stage notes template', () => {
  const pairs = pairsIn(DEFAULT_STAGE_NOTES)

  it('has wording to check', () => {
    expect(pairs.length).toBeGreaterThan(0)
  })
  it('every Japanese character is in stage/fonts/note-chars.txt', () => {
    const ja = pairs.map(p => p.ja).join('') + DEFAULT_STAGE_NOTES.fontKeep
    expect(missing('stage/fonts/note-chars.txt', ja)).toEqual([])
  })
  it('every English character is in public/fonts/note-chars-en.txt', () => {
    // a space needs no entry in the list (as in investigationNotes.test.ts)
    const en = pairs.map(p => p.en.replaceAll(' ', '')).join('')
    expect(missing('public/fonts/note-chars-en.txt', en)).toEqual([])
  })
})
