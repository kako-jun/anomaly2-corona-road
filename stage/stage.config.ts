import type { StageConfig } from '../src/types/stage.ts'

/**
 * The stage settings of this game (Anomaly²: Corona Road): the single place for the stage's name, keys, cameras and
 * the paths of its fixed pictures. The engine (src/), vite.config.ts and scripts/ read it; none of them writes these
 * values itself. What each item is for and what a new stage fills in: docs/stage-pack/stage-config.md.
 *
 * Keep this file plain data with type-only imports: the build (vite.config.ts) reads it through esbuild; only scripts/ need Node (>= 22.18) to strip the types.
 */
export const stage = {
  slug: 'corona-road',
  title: {
    full: 'Anomaly²: Corona Road',
    short: 'Anomaly²',
    heading: 'Anomaly²: Corona Road',
    logo: '/images/logo.webp',
    openingMovie: '/video/opening.mp4',
    openingSubtitles: [
      {
        start: 1,
        end: 5.5,
        text: {
          ja: '金沢に来るのは　初めてだった',
          en: 'It was my first time in Kanazawa.',
        },
      },
      {
        start: 6.5,
        end: 10.5,
        text: {
          ja: '刑事として　この街に赴任した',
          en: 'I had been posted to this city as a detective.',
        },
      },
      {
        start: 11.5,
        end: 16.5,
        text: {
          ja: 'このビルの地下に　コロナロードがあるそうだ',
          en: 'They say Corona Road lies beneath this building.',
        },
      },
      {
        start: 17,
        end: 22,
        text: {
          ja: '続けて　４人が行方不明に',
          en: 'Then four people went missing, one after another.',
        },
      },
      {
        start: 24,
        end: 29.5,
        text: {
          ja: 'あの異変が　手がかりになるかもしれない',
          en: 'Those anomalies might be a lead.',
        },
      },
    ],
  },
  site: {
    url: 'https://anomaly2.llll-ll.com/',
    visitCounter: { id: 'anomaly2-e2c2e376', hostname: 'anomaly2.llll-ll.com' },
  },
  save: {
    key: 'corona-road:save',
    brokenKey: 'corona-road:save:broken',
    probeKey: 'corona-road:save:probe',
  },
  share: {
    text: {
      ja: '夜勤のモニターに、おかしなものが映っていた。Anomaly²: Corona Road',
      en: 'Something was wrong on the night-shift monitors. Anomaly²: Corona Road',
    },
    hashtags: {
      ja: '#コロナロード #異変',
      en: '#CoronaRoad #horrorgame',
    },
    fileName: 'corona-road.jpg',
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
    altPrefix: 'Video Monitor CR-',
    model: '42',
    swappedModel: '24',
  },
  cameras: [
    {
      id: 1,
      name: 'CAM 01',
      location: 'North Entrance',
      image: '/images/cam1.webp',
      width: 675,
      height: 900,
    },
    {
      id: 2,
      name: 'CAM 02',
      location: 'Main Corridor',
      image: '/images/cam2.webp',
      width: 676,
      height: 900,
    },
    {
      id: 3,
      name: 'CAM 03',
      location: 'South Exit',
      image: '/images/cam3.webp',
      width: 676,
      height: 900,
    },
    {
      id: 4,
      name: 'CAM 04',
      location: 'Underground Junction',
      image: '/images/cam4.webp',
      width: 676,
      height: 900,
    },
    {
      id: 5,
      name: 'CAM 05',
      location: 'Emergency Stairwell',
      image: '/images/cam5.webp',
      width: 676,
      height: 900,
    },
    {
      id: 6,
      name: 'CAM 06',
      location: 'Shop Front Row',
      image: '/images/cam6.webp',
      width: 675,
      height: 900,
    },
    {
      id: 7,
      name: 'CAM 07',
      location: 'Maintenance Corridor',
      image: '/images/cam7.webp',
      width: 675,
      height: 900,
    },
    {
      id: 8,
      name: 'CAM 08',
      location: 'Security Office',
      image: '/images/cam8.webp',
      width: 675,
      height: 900,
    },
  ],
  // The story: three elders, then the child. Which flag means what is in docs/corona-road/story.md; the items are explained in
  // docs/stage-pack/stage-config.md.
  story: {
    steps: [
      { flag: 'elder1', sketch: '/note/elder1.svg' },
      { flag: 'elder2', sketch: '/note/elder2.svg' },
      { flag: 'elder3', sketch: '/note/elder3.svg' },
    ],
    final: {
      flag: 'child',
      sketch: '/note/child.svg',
      // More anomalies once the child is found (#86): 15 s (#273), up to 8 at once (#344).
      pacing: { anomalyIntervalMs: 15_000, maxConcurrentAnomalies: 8 },
      // The bar one month later (675x900). The "CAM 09" label is intentional (#273).
      endingCamera: {
        id: 9,
        name: 'CAM 09',
        osdNumber: '09',
        location: 'Bar',
        image: '/images/ending-bar.webp',
      },
      // Deliberately long: it tells the player that time has passed (#495).
      endingFade: { outMs: 3000, holdMs: 1200, inMs: 3000 },
    },
    // The Reiwa anomalies (ledger `group: reiwa`) appear after the third elder; 6% of appearances is PROVISIONAL
    // (#286; tune 5-8% by playing: without a share the few Reiwa entries would be about 1.3% of draws).
    gated: { flag: 'elder3', group: 'reiwa', share: 0.06 },
  },
  dialogue: {
    // A = the veteran detective, M = the young security guard (docs/corona-road/story.md).
    speakers: ['A', 'M'],
    // The minimums (#428; the final-person bags #512, the midpoints without rejoice #510). More is welcome.
    minCounts: {
      closingDawn: 10,
      closingAfterFinal: 6,
      openingAfterFinal: 4,
      closingWithdrawQuotaMet: 5,
      falseReportQuotaMet: 8,
      quotaReached: 5,
      situation: 5,
      midpointNotRejoicing: 3,
    },
    // Spawn hints per produced image anomaly (#343).
    minSpawnHints: 3,
  },
} satisfies StageConfig
