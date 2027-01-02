import type { StageConfig } from '../src/types/stage.ts'

/**
 * The starter stage WITH A STORY: the smallest stage pack that builds and plays and has people to find, a final person and a
 * true ending (docs/stage-pack/stage-pack.md "物語を足す"). Copy this folder to `stage/` (or build it as it is with
 * `STAGE_DIR=starter-story`), then replace the names, the photos, the people and the anomalies with your own. A stage
 * with no story starts from `starter/` instead.
 * What every item is for: docs/stage-pack/stage-config.md.
 *
 * Keep this file plain data with type-only imports: the build (vite.config.ts) reads it through Node's type stripping.
 */
export const stage: StageConfig = {
  slug: 'starter-story',
  title: {
    full: 'Starter Story',
    short: 'Starter Story',
    heading: 'STARTER STORY',
    logo: '/images/logo.webp',
  },
  site: {
    url: 'https://example.com/',
    // The visit counter only counts on `hostname`: change both once the stage has a real address.
    visitCounter: { id: 'starter-story-placeholder', hostname: 'example.com' },
  },
  save: {
    key: 'starter-story:save',
    brokenKey: 'starter-story:save:broken',
    probeKey: 'starter-story:save:probe',
  },
  share: {
    text: {
      ja: '夜勤のモニターに、おかしなものが映っていた。Starter Story',
      en: 'Something was wrong on the night-shift monitors. Starter Story',
    },
    hashtags: {
      ja: '#スターターストーリー',
      en: '#StarterStory',
    },
    fileName: 'starter-story.jpg',
  },
  icons: {
    pwa192: '/icon-192.webp',
    pwa512: '/icon-512.webp',
    appleTouch: '/apple-touch-icon.png',
    favicon16: '/favicon-16.png',
    favicon32: '/favicon-32.png',
  },
  modelPlate: {
    image: '/ui/model-plate.webp',
    altPrefix: 'Video Monitor ST-',
    model: '01',
    swappedModel: '10',
  },
  // The cameras are eight, numbered 1 to 8 (the engine's premise). The width and height are the photo's real pixels.
  cameras: [
    {
      id: 1,
      name: 'CAM 01',
      location: 'Location 1',
      image: '/images/cam1.webp',
      width: 676,
      height: 900,
    },
    {
      id: 2,
      name: 'CAM 02',
      location: 'Location 2',
      image: '/images/cam2.webp',
      width: 676,
      height: 900,
    },
    {
      id: 3,
      name: 'CAM 03',
      location: 'Location 3',
      image: '/images/cam3.webp',
      width: 676,
      height: 900,
    },
    {
      id: 4,
      name: 'CAM 04',
      location: 'Location 4',
      image: '/images/cam4.webp',
      width: 676,
      height: 900,
    },
    {
      id: 5,
      name: 'CAM 05',
      location: 'Location 5',
      image: '/images/cam5.webp',
      width: 676,
      height: 900,
    },
    {
      id: 6,
      name: 'CAM 06',
      location: 'Location 6',
      image: '/images/cam6.webp',
      width: 676,
      height: 900,
    },
    {
      id: 7,
      name: 'CAM 07',
      location: 'Location 7',
      image: '/images/cam7.webp',
      width: 676,
      height: 900,
    },
    {
      id: 8,
      name: 'CAM 08',
      location: 'Location 8',
      image: '/images/cam8.webp',
      width: 676,
      height: 900,
    },
  ],
  // The story (docs/stage-pack/stage-config.md "物語（story）"): the people found one after another, the final person who
  // changes the shifts, the true ending, and a group of entries kept out of the draw until the second person is found.
  story: {
    // The people before the final one, in the order they are found. A flag is defined in dialogue/flags.yaml; the ledger
    // entry with `story_flag: <flag>` is the person; `sketch` is the drawing in the investigation note's frame (a file in
    // this pack's public/, or the engine's public/note/).
    steps: [
      { flag: 'first', sketch: '/note/person-first.svg' },
      { flag: 'second', sketch: '/note/person-second.svg' },
    ],
    final: {
      flag: 'last',
      sketch: '/note/person-last.svg',
      // After the final person: a quicker, busier night for the rest of the shift and every later one.
      pacing: { anomalyIntervalMs: 15_000, maxConcurrentAnomalies: 8 },
      // The picture the true ending switches to: a virtual camera, not one of the eight (a photo of the same size).
      endingCamera: {
        id: 9,
        name: 'CAM 09',
        osdNumber: '09',
        location: 'Somewhere else',
        image: '/images/ending.webp',
      },
      endingFade: { outMs: 3000, holdMs: 1200, inMs: 3000 },
    },
    // Entries with `group: late` in the ledger appear only once `second` is found, taking 6% of all appearances.
    gated: { flag: 'second', group: 'late', share: 0.06 },
  },
  dialogue: {
    speakers: ['A', 'B'],
    // The least number of conversations per condition (this pack's dialogue holds at least these; `closingAfterFinal` counts each of dawn / withdraw x quota met / unmet after the final person). Raise them as you write more.
    minCounts: {
      closingDawn: 2,
      closingAfterFinal: 1,
      openingAfterFinal: 1,
      closingWithdrawQuotaMet: 2,
      falseReportQuotaMet: 2,
      quotaReached: 2,
      situation: 2,
      midpointNotRejoicing: 2,
    },
    // Spawn hints per produced image anomaly.
    minSpawnHints: 2,
  },
}
