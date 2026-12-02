import { describe, expect, it } from 'vitest'
import { notes } from '@stage/notes'
import { ALL_NOTE_WORDING, NOTE_RUNTIME_CHARS } from '../test/noteWording'
import { STAGE_DIR } from '../utils/stageDir'

/**
 * The character list of the Japanese note fonts (`stage/fonts/note-chars.txt`, #501 P6) is generated from the
 * wording: every Japanese character the note writes, the digits and marks the engine adds at run time, and the
 * stage's `fontKeep`. One character each, in code point order, then a line break. The file is a vitest file
 * snapshot: `npm run build:note-chars` rewrites it, and this test fails while it is stale (then build the fonts:
 * scripts/build-note-fonts.py).
 */
const noteFontChars = (): string => {
  const chars = new Set<string>()
  for (const p of ALL_NOTE_WORDING) for (const c of p.ja) chars.add(c)
  for (const c of NOTE_RUNTIME_CHARS) chars.add(c)
  for (const c of notes.fontKeep) chars.add(c)
  return (
    [...chars].sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!).join('') +
    '\n'
  )
}

describe('note font characters', () => {
  it('fonts/note-chars.txt of the stage pack is exactly what the wording needs (regenerate: npm run build:note-chars)', async () => {
    await expect(noteFontChars()).toMatchFileSnapshot(
      `../../${STAGE_DIR}/fonts/note-chars.txt`
    )
  })
  it('fontKeep holds no character twice and no line break', () => {
    expect(notes.fontKeep).not.toMatch(/\s/)
    expect(new Set(notes.fontKeep).size).toBe([...notes.fontKeep].length)
  })
})
