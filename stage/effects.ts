import type { StageEffects } from '../src/types/effects'

/**
 * The stage's effect registrations (#501 P4; how to add one: docs/stage-pack/stage-config.md "非画像異変の足し方"):
 *  - `sound` / `monitor` / `feed`: the stage's own non-image anomalies (ids of stage/anomalies.yaml, including its
 *    `engine_insertions`; never an id of the engine's ledger). Every produced non-image entry of the stage's ledger must
 *    have one here, or the build fails. CSS of a stage effect goes in stage/effects.css. The voices (`{ voice: true }`,
 *    files in stage/public/audio/) are asked for in the order written here.
 *  - `figures` / `flicker`: the pictures the engine's material-bound effects need (the walking figure of each camera,
 *    RT-FEED-09 / 30-36; the ceiling-light cuts of RT-FEED-10). An engine effect without its material here is left out
 *    of the draw. Every number is in the camera photo's own frame (percent of its height for a figure, pixels of the
 *    photo for a light cut).
 */
export const effects: StageEffects = {
  sound: {
    // a whisper, a reversed announcement and an old announcement (voices; they keep the RT-* ids they had as part of
    // the engine, so saved ids stay valid)
    'RT-SND-06': { voice: true },
    'RT-SND-07': { voice: true },
    'RT-SND-12': { voice: true },
    // the Showa-themed sounds: a party far off (voice), an old radio tune, a stiff newsreel narrator (voice)
    'CR-SH-04': { voice: true },
    'CR-SH-05': { synth: 'radio' },
    'CR-SH-06': { voice: true },
    // the Reiwa sounds (the gated group): a phone alert, an earbud beat, a selfie shutter
    'CR-RZ-07': { synth: 'chime' },
    'CR-RZ-08': { synth: 'beat' },
    'CR-RZ-09': { synth: 'shutter' },
  },
  /**
   * Feet lines are at 70 % (cats too): the subtitles (two lines) take the glass from about 73 % to 86 %, so nothing
   * stands in them. The horizons were read off each photo's corridor. The cats' own tweaks (a smaller bob, a dark
   * outline, a muted tabby) are in stage/effects.css.
   */
  figures: {
    'RT-FEED-09': {
      kind: 'fig01',
      camera: 1,
      url: '/images/feed-fig01.webp',
      ratio: 0.59,
      footY: 70,
      height: 27,
    },
    'RT-FEED-31': {
      kind: 'fig02',
      camera: 2,
      url: '/images/feed-fig02.webp',
      ratio: 0.647,
      footY: 70,
      height: 37,
    },
    'RT-FEED-32': {
      kind: 'fig04',
      camera: 4,
      url: '/images/feed-fig04.webp',
      ratio: 0.583,
      footY: 70,
      height: 40,
    },
    'RT-FEED-33': {
      kind: 'fig07',
      camera: 7,
      url: '/images/feed-fig07.webp',
      ratio: 0.56,
      footY: 70,
      height: 38,
    },
    'RT-FEED-34': {
      kind: 'fig08',
      camera: 8,
      url: '/images/feed-fig08.webp',
      ratio: 0.563,
      footY: 70,
      height: 40,
    },
    'RT-FEED-30': {
      kind: 'cat03',
      camera: 3,
      url: '/images/feed-cat03.webp',
      ratio: 1.62,
      footY: 70,
      height: 10,
    },
    'RT-FEED-35': {
      kind: 'cat05',
      camera: 5,
      url: '/images/feed-cat05.webp',
      ratio: 1.813,
      footY: 70,
      height: 12,
    },
    'RT-FEED-36': {
      kind: 'cat06',
      camera: 6,
      url: '/images/feed-cat06.webp',
      ratio: 1.74,
      footY: 70,
      height: 8.5,
    },
  },
  flicker: {
    1: {
      element: 'CAM01-E07',
      url: '/images/feed-flicker/cam1.webp',
      x: 416,
      y: 225,
      w: 142,
      h: 129,
    },
    2: {
      element: 'CAM02-E02',
      url: '/images/feed-flicker/cam2.webp',
      x: 41,
      y: 0,
      w: 178,
      h: 147,
    },
    3: {
      element: 'CAM03-E09',
      url: '/images/feed-flicker/cam3.webp',
      x: 455,
      y: 135,
      w: 75,
      h: 39,
    },
    4: {
      element: 'CAM04-E02',
      url: '/images/feed-flicker/cam4.webp',
      x: 110,
      y: 0,
      w: 160,
      h: 165,
    },
    5: {
      element: 'CAM05-E05',
      url: '/images/feed-flicker/cam5.webp',
      x: 377,
      y: 65,
      w: 219,
      h: 76,
    },
    6: {
      element: 'CAM06-E03',
      url: '/images/feed-flicker/cam6.webp',
      x: 419,
      y: 0,
      w: 67,
      h: 208,
    },
    7: {
      element: 'CAM07-E02',
      url: '/images/feed-flicker/cam7.webp',
      x: 135,
      y: 0,
      w: 98,
      h: 65,
    },
    8: {
      element: 'CAM08-E15',
      url: '/images/feed-flicker/cam8.webp',
      x: 569,
      y: 244,
      w: 63,
      h: 120,
    },
  },
}
