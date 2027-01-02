import type { StageConfig } from '../src/types/stage.ts'

/**
 * The starter stage: the smallest stage pack that builds and plays (docs/stage-pack/stage-pack.md). Copy this folder to `stage/`
 * (or build it as it is with `STAGE_DIR=starter`), then replace the names, the photos and the anomalies with your own.
 * What every item is for: docs/stage-pack/stage-config.md.
 *
 * Keep this file plain data with type-only imports: the build (vite.config.ts) reads it through Node's type stripping.
 */
export const stage: StageConfig = {
  slug: 'starter',
  title: {
    full: 'Starter Stage',
    short: 'Starter',
    heading: 'STARTER STAGE',
    logo: '/images/logo.webp',
  },
  site: {
    url: 'https://example.com/',
    // The visit counter only counts on `hostname`: change both once the stage has a real address.
    visitCounter: { id: 'starter-placeholder', hostname: 'example.com' },
  },
  save: {
    key: 'starter:save',
    brokenKey: 'starter:save:broken',
    probeKey: 'starter:save:probe',
  },
  share: {
    text: {
      ja: '夜勤のモニターに、おかしなものが映っていた。Starter Stage',
      en: 'Something was wrong on the night-shift monitors. Starter Stage',
    },
    hashtags: {
      ja: '#スターター',
      en: '#StarterStage',
    },
    fileName: 'starter.jpg',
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
  // No story: every night ends at dawn or at a withdraw. A story (people found one after another, a final person and an
  // ending) is described in docs/stage-pack/stage-pack.md.
  story: null,
  dialogue: {
    speakers: ['A', 'B'],
    // The least number of conversations per condition (the starter's dialogue holds exactly these). Raise them as you write more.
    minCounts: {
      closingDawn: 2,
      closingAfterFinal: 0,
      openingAfterFinal: 0,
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
