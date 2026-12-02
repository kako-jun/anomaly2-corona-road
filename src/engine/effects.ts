import type { EffectTable } from '../types/effects'

/**
 * THE ENGINE'S EFFECT REGISTRY (#501 P4): how each non-image anomaly shipped with the engine (the RT-* of
 * src/engine/anomalies.yaml) is drawn. The ledger says the anomaly exists; this table says the game can show it. A
 * stage adds its own effects through stage/effects.ts (same shapes, src/types/effects.ts); src/utils/effectRegistry.ts
 * merges the two, refuses a collision, and the game reads only the merged registry. effectRegistry.test.ts ties this
 * table to the engine ledger both ways.
 *
 * The engine ships no recorded voice: voices are a stage's material and a stage's entries (stage/effects.ts, #501).
 *
 * Material-bound effects: the walking figures (`FIGURE_SLOTS`, one per camera) and the flickering ceiling light
 * (`FLICKER_ID`) draw pictures of the stage's cameras, so they are registered only when the stage brings that material
 * (`figures` / `flicker` of stage/effects.ts); without it they are left out of the draw.
 */

/** The engine's feed-glitch kinds (`data-glitch` values, src/styles/feedGlitch.css). A stage's own kinds come on top. */
export const ENGINE_FEED_KINDS = [
  'zoom',
  'tilt',
  'blur',
  'bright',
  'dark',
  'blocks',
  'scanburn',
  'lost',
  'shake',
  'hardshake',
  'wave',
  'chroma',
  'static',
  'blink',
  'deadpixels',
  'ghost',
  'fade',
  'letterbox',
  'green',
  'flip',
  'heavyvignette',
  'mono',
  'nonoise',
  'norec',
  'timestop',
  'timefast',
  'dupfeed',
  'labelshuffle',
  'camlock',
  'autoswitch',
  'flicker',
] as const
export type EngineFeedGlitchKind = (typeof ENGINE_FEED_KINDS)[number]

/** The walking-figure slots, one per camera (the entry's `camera_id`): drawn only with the stage's figure for that id. */
export const FIGURE_SLOTS: readonly string[] = [
  'RT-FEED-09',
  'RT-FEED-30',
  'RT-FEED-31',
  'RT-FEED-32',
  'RT-FEED-33',
  'RT-FEED-34',
  'RT-FEED-35',
  'RT-FEED-36',
]

/** The flickering ceiling light (kind `flicker`): drawn only when the stage has a light cut for all eight cameras. */
export const FLICKER_ID = 'RT-FEED-10'

/**
 * The monitor effects that code reacts to (not only CSS), by name: the only place their ids are written in code. The
 * parts read `fx.has(FX.<name>)`; a CSS-only effect needs no name here.
 */
export const FX = {
  hudSwapped: 'RT-UI-02',
  extraStrike: 'RT-UI-04',
  clockFault: 'RT-UI-05',
  hudCorrupted: 'RT-UI-06',
  hudMixed: 'RT-UI-07',
  knobDrift: 'RT-UI-13',
  plateSwapped: 'RT-UI-14',
  digitDrop: 'RT-UI-17',
  digitGhost: 'RT-UI-18',
  keyGone: 'RT-UI-20',
  loupeBroken: 'RT-UI-21',
  colonFault: 'RT-UI-23',
  reportMisspelled: 'RT-UI-26',
  speakerChecker: 'RT-UI-27',
  plateMilestone: 'RT-UI-28',
  switchReversed: 'RT-RULE-01',
  reportDouble: 'RT-RULE-02',
  noiseInverted: 'RT-RULE-03',
  knobReversed: 'RT-RULE-04',
  switchNoWrap: 'RT-RULE-05',
  switchLag: 'RT-RULE-06',
} as const

export const ENGINE_EFFECTS: EffectTable = {
  feed: {
    'RT-FEED-01': { kinds: ['zoom'] },
    'RT-FEED-02': { kinds: ['tilt'] },
    'RT-FEED-03': { kinds: ['blur'] },
    // exposure is bright or dark, shake small or hard, the clock stops or races: one picked at random (order matters)
    'RT-FEED-04': { kinds: ['bright', 'dark'] },
    'RT-FEED-05': { kinds: ['blocks'] },
    'RT-FEED-06': { kinds: ['scanburn'] },
    'RT-FEED-07': { kinds: ['timestop', 'timefast'] },
    'RT-FEED-08': { kinds: ['dupfeed'], needsSecondFreeCamera: true },
    [FLICKER_ID]: { kinds: ['flicker'] },
    'RT-FEED-11': { kinds: ['lost'] },
    'RT-FEED-12': { kinds: ['letterbox'] },
    'RT-FEED-13': { kinds: ['labelshuffle'] },
    'RT-FEED-14': { kinds: ['camlock'] },
    'RT-FEED-15': { kinds: ['autoswitch'] },
    'RT-FEED-16': { kinds: ['green'] },
    'RT-FEED-17': { kinds: ['flip'] },
    'RT-FEED-18': { kinds: ['heavyvignette'] },
    'RT-FEED-19': { kinds: ['shake', 'hardshake'] },
    'RT-FEED-20': { kinds: ['wave'] },
    'RT-FEED-21': { kinds: ['chroma'] },
    'RT-FEED-22': { kinds: ['static'] },
    'RT-FEED-23': { kinds: ['blink'] },
    'RT-FEED-24': { kinds: ['deadpixels'] },
    'RT-FEED-25': { kinds: ['ghost'] },
    'RT-FEED-26': { kinds: ['fade'] },
    'RT-FEED-27': { kinds: ['mono'] },
    'RT-FEED-28': { kinds: ['nonoise'] },
    'RT-FEED-29': { kinds: ['norec'] },
  },
  monitor: {
    'RT-UI-01': { what: 'REPORT button drifts out of place' },
    [FX.hudSwapped]: { what: 'TIME / REPORTS headings swapped' },
    'RT-UI-03': { what: 'camera keys 2, 5, 8 stuck down' },
    [FX.extraStrike]: { what: 'one more STRIKES lamp lit than the real count' },
    [FX.clockFault]: { what: 'TIME runs backwards / jumps / freezes' },
    [FX.hudCorrupted]: { what: 'HUD heading text corrupted' },
    [FX.hudMixed]: { what: 'Japanese / symbols mixed into the HUD headings' },
    'RT-UI-08': { what: 'digit windows glow orange-red' },
    'RT-UI-09': { what: 'REPORT lamp blinks irregularly' },
    'RT-UI-10': {
      what: 'mouse cursor shape glitches (desktop only)',
      needsFinePointer: true,
    },
    'RT-UI-11': { what: 'cabinet tilted' },
    'RT-UI-12': { what: 'REC dot blinks irregularly' },
    [FX.knobDrift]: { what: 'brightness / contrast knobs turn by themselves' },
    [FX.plateSwapped]: { what: 'model plate digits swapped' },
    'RT-UI-15': { what: 'speaker grille pulses in silence' },
    'RT-UI-16': { what: 'cabinet mirrored left-right' },
    [FX.digitDrop]: { what: 'digit glow drops out (cut-away digits)' },
    [FX.digitGhost]: { what: 'faint other digit smeared over the digits' },
    'RT-UI-19': { what: 'all camera lamps lit' },
    [FX.keyGone]: { what: 'one camera key loses its face' },
    [FX.loupeBroken]: { what: 'loupe does not come up when pressed' },
    'RT-UI-22': { what: 'noise and scanlines gone for good' },
    [FX.colonFault]: { what: 'TIME colon blinks fast or stays lit' },
    'RT-UI-24': { what: 'selected camera lamp blue' },
    'RT-UI-25': { what: 'selected camera lamp white' },
    [FX.reportMisspelled]: { what: 'REPORT label misspelled' },
    [FX.speakerChecker]: { what: 'speaker holes checkered' },
    [FX.plateMilestone]: {
      what: "model number becomes the story's milestone (the final person's foundUnique)",
    },
    'RT-UI-29': { what: 'cabinet body tinted blue-green' },
    'RT-UI-30': { what: 'whole browser screen flashes a few times' },
    [FX.switchReversed]: {
      what: 'edge taps / arrow keys switch cameras the other way',
    },
    [FX.reportDouble]: { what: 'REPORT needs two presses to open the picker' },
    [FX.noiseInverted]: {
      what: 'knock / shake raises the noise instead of clearing it',
      needsMotion: true,
    },
    [FX.knobReversed]: { what: 'brightness / contrast knobs act reversed' },
    [FX.switchNoWrap]: { what: 'stepping forward stops at the last camera' },
    [FX.switchLag]: { what: 'camera switching answers about a second late' },
  },
  sound: {
    'RT-SND-01': { hum: 'off' },
    'RT-SND-02': { hum: 'loud' },
    'RT-SND-03': { synth: 'buzz' },
    'RT-SND-04': { synth: 'footsteps' },
    'RT-SND-05': { synth: 'knock' },
    'RT-SND-08': { synth: 'announceChime' },
    'RT-SND-09': { synth: 'stinger' },
    'RT-SND-10': { hum: 'wobble' },
    'RT-SND-11': { synth: 'dishes' },
  },
}
