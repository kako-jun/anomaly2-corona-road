/**
 * The shape of the stage settings (`stage/stage.config.ts`): everything the engine needs to know about one
 * stage (one game made with this engine) that is not a ledger, a line of dialogue or a picture file.
 * The engine reads these values and never writes a stage's name, key or path itself (docs/stage-pack/stage-config.md).
 *
 * Type-only file: `stage.config.ts` is also loaded by Node (vite.config.ts and scripts/) with the types stripped,
 * so nothing here may be needed at run time.
 */

/** One of the eight cameras. The number of cameras (8) is the engine's premise, not a setting (#501). */
export interface StageCamera {
  /** 1..8, in order: the camera select keys, the ledger's `camera_id` and the "CAM n" label use it. */
  id: number
  name: string
  location: string
  /** The base photo, as a URL path under `public/`. */
  image: string
  /** The base photo's real size in pixels (overlay and sprite coordinates are in these pixels). */
  width: number
  height: number
}

/** The picture the true ending switches to: a virtual camera, not one of the eight (`story.final.endingCamera`). */
export interface StageEndingCamera {
  /** Only shown in the "CAM n" label; must not be one of 1..8. */
  id: number
  name: string
  /** The text after "CAM " on the monitor OSD. */
  osdNumber: string
  location: string
  image: string
}

export interface StageConfig {
  /** Lower-case ASCII name of the stage for file names and tool pages (`[a-z0-9-]+`). */
  slug: string
  title: {
    /** The page title and the PWA name. */
    full: string
    /** The PWA short name (home screen label). */
    short: string
    /** The title screen's heading for assistive technology (the visible title is the logo picture). */
    heading: string
    /** The title screen's picture, as a URL path under `public/`. */
    logo: string
    /** Optional first-play movie, served from the stage's public files. */
    openingMovie?: string
    /** Timed inner thoughts over the opening movie, in seconds. */
    openingSubtitles?: readonly {
      start: number
      end: number
      /** `ja` breaks only at its full-width spaces; `en` wraps by words. */
      text: { ja: string; en: string }
    }[]
  }
  site: {
    /** The public URL, put at the end of the shared text. */
    url: string
    /** The visit counter on the title; it only counts on `hostname`. */
    visitCounter: { id: string; hostname: string }
  }
  /** localStorage keys. Changing a value abandons every existing save of the stage. */
  save: { key: string; brokenKey: string; probeKey: string }
  share: {
    /** The sentence shared with the picture, per language. */
    text: { ja: string; en: string }
    /** The hashtag line shared between the sentence and the URL, per language. */
    hashtags: { ja: string; en: string }
    /** The shared picture's file name; it must not give an anomaly away. */
    fileName: string
  }
  /**
   * The icons of the work, as URL paths under `stage/public/`. The sizes and formats are the engine's (index.html and
   * the PWA manifest state them): two PNG favicons, a 180px PNG for iOS, and two WebP icons for the manifest.
   */
  icons: {
    /** 32x32 PNG (`<link rel="icon">`). */
    favicon32: string
    /** 16x16 PNG (`<link rel="icon">`). */
    favicon16: string
    /** 180x180 PNG (`<link rel="apple-touch-icon">`). */
    appleTouch: string
    /** 192x192 WebP (PWA manifest, purpose `any`). */
    pwa192: string
    /** 512x512 WebP (PWA manifest, purpose `any`). */
    pwa512: string
  }
  /** The plate at the cabinet's foot: the picture and the number printed on it. */
  modelPlate: {
    image: string
    /** The alt text before the number ("Video Monitor CR-" + "42"). */
    altPrefix: string
    /** The number as printed on the picture. */
    model: string
    /** RT-UI-14: the printed digits swapped. */
    swappedModel: string
  }
  cameras: readonly StageCamera[]
  /**
   * The story the shifts move forward (persons found one after another, then a final person and the true ending).
   * `null` = a stage with no story: every night ends at dawn (or a withdraw), there is no ending, no closing said
   * only after the final person, and the model plate has no milestone number (docs/stage-pack/stage-config.md).
   */
  story: StageStory | null
  /** What the dialogue ledger (`stage/dialogue/*.yaml`) must hold: who speaks, and how many conversations per condition. */
  dialogue: StageDialogue
}

/**
 * The dialogue rules of a stage (#501 P6). The engine knows the conditions (docs/engine/dialogue-ledger.md); the stage says
 * who may speak and how many conversations each condition needs at least, so the same lines do not come round too
 * often (#428). The build and `npm run check:dialogue-counts` fail below a minimum.
 */
export interface StageDialogue {
  /**
   * The speakers: the values a line's `who` may take (anything else fails the build). Subtitles do not show them;
   * they say who speaks for the writers and the voice work.
   */
  speakers: readonly string[]
  minCounts: StageDialogueMinCounts
  /** The least number of spawn hints (`stage/dialogue/spawn-hints.yaml`) per produced image anomaly (`npm run check:spawn-hints`). */
  minSpawnHints: number
}

/** The least number of conversations per condition (each a whole number, 0 = not asked for). */
export interface StageDialogueMinCounts {
  /** Closings at dawn, for each of quota met / unmet (not the ones said after the final person). */
  closingDawn: number
  /** Closings said after the final person (`final: true`), for each of dawn / withdraw x quota met / unmet. Only a stage with a story asks for them. */
  closingAfterFinal: number
  /** Openings said after the final person (`final: true`): the one bag every shift starts with then. Only a stage with a story asks for them. */
  openingAfterFinal: number
  /** Closings of a withdraw with the quota met (not after the final person). */
  closingWithdrawQuotaMet: number
  /** False-report lines after the quota is met. */
  falseReportQuotaMet: number
  /** Lines at the moment the quota is reached. */
  quotaReached: number
  /** Situation lines, for each of hot / cold / brink / tenth. */
  situation: number
  /** Midpoint lines that are not `rejoice` (said after the final person too), for each of few / mid / many. */
  midpointNotRejoicing: number
}

/** One person found on the way to the final one. */
export interface StageStoryStep {
  /** The person's flag (`stage/dialogue/flags.yaml`); the ledger entry with this `story_flag` is the person. */
  flag: string
  /** The drawing in the investigation note's frame once the person is found, as a URL path under `public/`. */
  sketch: string
}

/** Spawn cadence and concurrent cap (the fields of the same names in the engine's default configuration). */
export interface StagePacing {
  anomalyIntervalMs: number
  maxConcurrentAnomalies: number
}

export interface StageStory {
  /** The persons before the final one, in the order they are found. May be empty. */
  steps: readonly StageStoryStep[]
  /** The last person. Once this flag is saved the shifts change (see each item), and the true ending becomes reachable. */
  final: StageStoryStep & {
    /** Replaces the default cadence and cap for the rest of the shift and in every later shift. */
    pacing: StagePacing
    /** The picture the true ending switches to. */
    endingCamera: StageEndingCamera
    /**
     * The slow change into `endingCamera`: the screen goes black over `outMs`, stays black for `holdMs` (the picture
     * is swapped then) and comes up over `inMs`. No change at all under prefers-reduced-motion.
     */
    endingFade: { outMs: number; holdMs: number; inMs: number }
  }
  /**
   * A group of ledger entries (`group: <name>` in `stage/anomalies.yaml`) kept out of the draw until `flag` is saved.
   * Once it is, `share` (0..1) of all appearances goes to the group. `null` = no such group.
   */
  gated: { flag: string; group: string; share: number } | null
}
