import { describe, expect, it } from 'vitest'
import entries from 'virtual:non-image-anomalies'
import { FX } from '../engine/effects'
import { effectSignature, lightCutLines } from '../test/effectSignature'

// Every non-image anomaly of Corona Road and what the game does with its id (#501 P4). The values were generated from
// the implementation before the effect registry (the tables written inside the game parts) with the same
// effectSignature, not from the registry: a row changes only when the game's behaviour is meant to change. The order is
// the order of the merged ledger, which the draw walks.
const EXPECTED: readonly (readonly [string, string])[] = [
  ['CR-SH-04', 'sound ; camera ; drawn ; voice'],
  ['CR-SH-05', 'sound ; camera ; drawn ; synth:radio'],
  ['CR-SH-06', 'sound ; camera ; drawn ; voice'],
  ['CR-RZ-07', 'sound ; camera ; drawn ; synth:chime'],
  ['CR-RZ-08', 'sound ; camera ; drawn ; synth:beat'],
  ['CR-RZ-09', 'sound ; camera ; drawn ; synth:shutter'],
  ['RT-FEED-01', 'feed_glitch ; camera ; drawn ; feed:zoom'],
  ['RT-FEED-02', 'feed_glitch ; camera ; drawn ; feed:tilt'],
  ['RT-FEED-03', 'feed_glitch ; camera ; drawn ; feed:blur'],
  ['RT-FEED-04', 'feed_glitch ; camera ; drawn ; feed:bright+dark'],
  ['RT-FEED-05', 'feed_glitch ; camera ; drawn ; feed:blocks'],
  ['RT-FEED-06', 'feed_glitch ; camera ; drawn ; feed:scanburn'],
  ['RT-FEED-07', 'feed_glitch ; camera ; drawn ; feed:timestop+timefast'],
  [
    'RT-FEED-08',
    'feed_glitch ; camera ; drawn ; feed:dupfeed ; needs-second-free-camera',
  ],
  [
    'RT-FEED-09',
    'feed_glitch ; camera ; drawn ; feed:fig01(cam1 /images/feed-fig01.webp ratio=0.59 footY=70 height=27)',
  ],
  ['RT-FEED-10', 'feed_glitch ; camera ; drawn ; feed:flicker'],
  ['RT-FEED-11', 'feed_glitch ; camera ; drawn ; feed:lost'],
  ['RT-FEED-13', 'feed_glitch ; camera ; drawn ; feed:labelshuffle'],
  ['RT-FEED-14', 'feed_glitch ; camera ; drawn ; feed:camlock'],
  ['RT-FEED-15', 'feed_glitch ; camera ; drawn ; feed:autoswitch'],
  ['RT-FEED-18', 'feed_glitch ; camera ; drawn ; feed:heavyvignette'],
  ['RT-FEED-19', 'feed_glitch ; camera ; drawn ; feed:shake+hardshake'],
  ['RT-FEED-20', 'feed_glitch ; camera ; drawn ; feed:wave'],
  ['RT-FEED-21', 'feed_glitch ; camera ; drawn ; feed:chroma'],
  ['RT-FEED-22', 'feed_glitch ; camera ; drawn ; feed:static'],
  ['RT-FEED-23', 'feed_glitch ; camera ; drawn ; feed:blink'],
  ['RT-FEED-24', 'feed_glitch ; camera ; drawn ; feed:deadpixels'],
  ['RT-FEED-25', 'feed_glitch ; camera ; drawn ; feed:ghost'],
  ['RT-FEED-26', 'feed_glitch ; camera ; drawn ; feed:fade'],
  ['RT-SND-01', 'sound ; camera ; drawn ; hum:off'],
  ['RT-SND-02', 'sound ; camera ; drawn ; hum:loud'],
  ['RT-SND-03', 'sound ; camera ; drawn ; synth:buzz'],
  ['RT-SND-04', 'sound ; camera ; drawn ; synth:footsteps'],
  ['RT-SND-05', 'sound ; camera ; drawn ; synth:knock'],
  ['RT-SND-06', 'sound ; camera ; drawn ; voice'],
  ['RT-SND-07', 'sound ; camera ; drawn ; voice'],
  ['RT-SND-08', 'sound ; camera ; drawn ; synth:announceChime'],
  ['RT-SND-09', 'sound ; camera ; drawn ; synth:stinger'],
  ['RT-SND-10', 'sound ; camera ; drawn ; hum:wobble'],
  ['RT-SND-11', 'sound ; camera ; drawn ; synth:dishes'],
  ['RT-SND-12', 'sound ; camera ; drawn ; voice'],
  ['RT-UI-01', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  [
    'RT-UI-02',
    'ui_corruption ; monitor ; drawn ; monitor playable=1111 ; headings:REPORTS|TIME|STRIKES',
  ],
  ['RT-UI-03', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-04', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-05', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  [
    'RT-UI-06',
    'ui_corruption ; monitor ; drawn ; monitor playable=1111 ; headings:T▒ME|RE▓ORT█|ST░IKE▒',
  ],
  [
    'RT-UI-07',
    'ui_corruption ; monitor ; drawn ; monitor playable=1111 ; headings:T時ME|REP報TS|STR誤KES∴',
  ],
  ['RT-UI-08', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-09', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-10', 'ui_corruption ; monitor ; drawn ; monitor playable=1010'],
  ['RT-UI-11', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-12', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-13', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  [
    'RT-UI-14',
    'ui_corruption ; monitor ; drawn ; monitor playable=1111 ; plate:24',
  ],
  ['RT-UI-15', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-16', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-17', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-18', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-20', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-21', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-22', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-24', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-25', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-26', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-27', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  [
    'RT-UI-28',
    'ui_corruption ; monitor ; drawn ; monitor playable=1111 ; plate:100',
  ],
  ['RT-UI-29', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-FEED-27', 'feed_glitch ; camera ; drawn ; feed:mono'],
  ['RT-FEED-28', 'feed_glitch ; camera ; drawn ; feed:nonoise'],
  ['RT-FEED-29', 'feed_glitch ; camera ; drawn ; feed:norec'],
  [
    'RT-FEED-30',
    'feed_glitch ; camera ; drawn ; feed:cat03(cam3 /images/feed-cat03.webp ratio=1.62 footY=70 height=10)',
  ],
  [
    'RT-FEED-31',
    'feed_glitch ; camera ; drawn ; feed:fig02(cam2 /images/feed-fig02.webp ratio=0.647 footY=70 height=37)',
  ],
  [
    'RT-FEED-32',
    'feed_glitch ; camera ; drawn ; feed:fig04(cam4 /images/feed-fig04.webp ratio=0.583 footY=70 height=40)',
  ],
  [
    'RT-FEED-33',
    'feed_glitch ; camera ; drawn ; feed:fig07(cam7 /images/feed-fig07.webp ratio=0.56 footY=70 height=38)',
  ],
  [
    'RT-FEED-34',
    'feed_glitch ; camera ; drawn ; feed:fig08(cam8 /images/feed-fig08.webp ratio=0.563 footY=70 height=40)',
  ],
  [
    'RT-FEED-35',
    'feed_glitch ; camera ; drawn ; feed:cat05(cam5 /images/feed-cat05.webp ratio=1.813 footY=70 height=12)',
  ],
  [
    'RT-FEED-36',
    'feed_glitch ; camera ; drawn ; feed:cat06(cam6 /images/feed-cat06.webp ratio=1.74 footY=70 height=8.5)',
  ],
  ['RT-UI-30', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-FEED-12', 'feed_glitch ; camera ; drawn ; feed:letterbox'],
  ['RT-FEED-16', 'feed_glitch ; camera ; drawn ; feed:green'],
  ['RT-FEED-17', 'feed_glitch ; camera ; drawn ; feed:flip'],
  ['RT-UI-19', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  ['RT-UI-23', 'ui_corruption ; monitor ; drawn ; monitor playable=1111'],
  [
    'RT-RULE-01',
    'rule_break ; monitor ; drawn ; monitor playable=1111 ; switch:prev/open/0,next/open/0,3/open/0,3/open/0',
  ],
  ['RT-RULE-02', 'rule_break ; monitor ; drawn ; monitor playable=1111'],
  ['RT-RULE-03', 'rule_break ; monitor ; drawn ; monitor playable=1100'],
  ['RT-RULE-04', 'rule_break ; monitor ; drawn ; monitor playable=1111'],
  [
    'RT-RULE-05',
    'rule_break ; monitor ; drawn ; monitor playable=1111 ; switch:next/blocked/0,prev/open/0,3/open/0,3/open/0',
  ],
  [
    'RT-RULE-06',
    'rule_break ; monitor ; drawn ; monitor playable=1111 ; switch:next/open/1000,prev/open/1000,3/open/1000,3/open/0',
  ],
]

const LIGHT_CUTS: readonly string[] = [
  'cam1 CAM01-E07 /images/feed-flicker/cam1.webp x=416 y=225 w=142 h=129',
  'cam2 CAM02-E02 /images/feed-flicker/cam2.webp x=41 y=0 w=178 h=147',
  'cam3 CAM03-E09 /images/feed-flicker/cam3.webp x=455 y=135 w=75 h=39',
  'cam4 CAM04-E02 /images/feed-flicker/cam4.webp x=110 y=0 w=160 h=165',
  'cam5 CAM05-E05 /images/feed-flicker/cam5.webp x=377 y=65 w=219 h=76',
  'cam6 CAM06-E03 /images/feed-flicker/cam6.webp x=419 y=0 w=67 h=208',
  'cam7 CAM07-E02 /images/feed-flicker/cam7.webp x=135 y=0 w=98 h=65',
  'cam8 CAM08-E15 /images/feed-flicker/cam8.webp x=569 y=244 w=63 h=120',
]

/** Effects that a part's code reacts to (the id was written in that part before): swapping two ids changes the game. */
const CODE_REACTIONS = {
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
}

describe('the non-image anomalies behave as before the effect registry (#501 P4)', () => {
  it('the game is handed these ids in this order', () => {
    expect(entries.map(e => e.id)).toEqual(EXPECTED.map(([id]) => id))
  })
  it.each(EXPECTED)('%s', (id, line) => {
    expect(effectSignature(entries.find(e => e.id === id)!)).toBe(line)
  })
  it('the ceiling-light cuts', () => {
    expect(lightCutLines()).toEqual(LIGHT_CUTS)
  })
  it('the ids the code of a part reacts to', () => {
    expect(FX).toEqual(CODE_REACTIONS)
  })
})
