import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { stage } from '@stage/stage.config'
import { fillStageHtml } from './stageHtml'

/**
 * Corona Road's own pack (src/test/stageBoundTests.ts): its people are every SVG of the engine's public/note, so every one
 * of them must be preloaded, and a sketch added there and forgotten in index.html or the story fails here. Another pack's
 * people are its own (src/utils/uiAssets.test.ts checks the preload against its story).
 */
describe('investigation note assets of Corona Road (#297)', () => {
  it('every SVG of public/note is preloaded by a data-note-image link', () => {
    const html = fillStageHtml(readFileSync('index.html', 'utf8'), stage)
    const preloaded = [
      ...html.matchAll(
        /<link\s[^>]*data-note-image[^>]*href="\/note\/([^"]+)"/gs
      ),
    ]
      .map(match => match[1])
      .sort()
    expect(preloaded).toEqual(readdirSync('public/note').sort())
  })
})
