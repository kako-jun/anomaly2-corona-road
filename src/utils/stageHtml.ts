import type { StageConfig } from '../types/stage'

const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

/**
 * index.html carries no stage name and no path of the stage's pictures: `%STAGE_TITLE%` becomes the title of the stage
 * settings, `%STAGE_SHORT_TITLE%` the home-screen name (`title.short`), `%STAGE_ICON_*%` the icons (`icons`), `%STAGE_LOGO%` the title picture (`title.logo`) and
 * `%STAGE_MODEL_PLATE%` the plate at the cabinet's foot (`modelPlate.image`), `%STAGE_STORY_SKETCHES%` the preload links
 * of the story persons' sketches (`story`; a stage with `story: null` has none, the line is dropped). The build and the dev server do it
 * (vite.config.ts), and so do the tests that read the page as the browser gets it.
 */
export const fillStageHtml = (html: string, stage: StageConfig): string =>
  html
    // one link per person of the story, on the line of the placeholder (its indent kept), in the order of the story
    .replaceAll(/^([ \t]*)%STAGE_STORY_SKETCHES%\n/gm, (_, indent: string) =>
      [
        ...(stage.story?.steps ?? []),
        ...(stage.story ? [stage.story.final] : []),
      ]
        .map(
          s =>
            `${indent}<link rel="preload" as="image" data-note-image href="${escapeHtml(s.sketch)}" />\n`
        )
        .join('')
    )
    // the replacement is a function so that a `$` in a value is never read as a replacement pattern
    .replaceAll('%STAGE_TITLE%', () => escapeHtml(stage.title.full))
    .replaceAll('%STAGE_SHORT_TITLE%', () => escapeHtml(stage.title.short))
    .replaceAll('%STAGE_ICON_32%', () => escapeHtml(stage.icons.favicon32))
    .replaceAll('%STAGE_ICON_16%', () => escapeHtml(stage.icons.favicon16))
    .replaceAll('%STAGE_ICON_APPLE%', () => escapeHtml(stage.icons.appleTouch))
    .replaceAll('%STAGE_LOGO%', () => escapeHtml(stage.title.logo))
    .replaceAll('%STAGE_MODEL_PLATE%', () => escapeHtml(stage.modelPlate.image))
