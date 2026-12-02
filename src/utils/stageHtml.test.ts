import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { StageConfig } from '../types/stage'
import { stage as starter } from '../../starter/stage.config'
import { fillStageHtml } from './stageHtml'

const html = readFileSync('index.html', 'utf8')
const withStory = {
  ...starter,
  story: {
    steps: [
      { flag: 'a', sketch: '/note/a.svg' },
      { flag: 'b', sketch: '/note/b.svg' },
    ],
    final: { flag: 'z', sketch: '/note/z.svg' },
  },
} as unknown as StageConfig

const sketches = (page: string) =>
  [...page.matchAll(/data-note-image\s+href="([^"]+)"/g)].map(m => m[1])

describe('the story persons sketches in index.html (%STAGE_STORY_SKETCHES%)', () => {
  it('are preloaded for each person of the story, in order, one link per line', () => {
    const page = fillStageHtml(html, withStory)
    expect(sketches(page).slice(0, 3)).toEqual([
      '/note/a.svg',
      '/note/b.svg',
      '/note/z.svg',
    ])
    expect(page).not.toContain('%STAGE_STORY_SKETCHES%')
    expect(page).toContain(
      '    <link rel="preload" as="image" data-note-image href="/note/a.svg" />\n    <link rel="preload" as="image" data-note-image href="/note/b.svg" />\n'
    )
  })

  it('are left out (no stray line) for a stage with no story', () => {
    const page = fillStageHtml(html, starter)
    expect(sketches(page)).toEqual([
      '/note/unknown.svg',
      '/note/unknown-last.svg',
    ])
    expect(page).not.toContain('%STAGE_STORY_SKETCHES%')
    expect(page).not.toMatch(/\n[ \t]*\n[ \t]*\n/)
  })
})
