import {
  CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Feedback } from '../hooks/useGameState'
import { useCabinetAudio } from '../hooks/useCabinetAudio'
import { useCameraKeys } from '../hooks/useCameraKeys'
import { useCameraSwitch } from '../hooks/useCameraSwitch'
import { useEndingTransition } from '../hooks/useEndingTransition'
import { useReportKey } from '../hooks/useReportKey'
import { useScreenKnobs } from '../hooks/useScreenKnobs'
import { useShownClock } from '../hooks/useShownClock'
import { useSpeakerGrille } from '../hooks/useSpeakerGrille'
import { FlagEvent, useSubtitle } from '../hooks/useSubtitle'
import { Anomaly, AnomalyCategory, Camera, GameStats } from '../types/game'
import { CAMERAS } from '../utils/gameConfig'
import { ENDING_CAMERA } from '../utils/story'
import { brightnessFilter, contrastFilter } from '../utils/knob'
import { DEFAULT_VOLUME } from '../utils/audioEngine'
import { fxAttribute } from '../utils/monitorEffects'
import { colonVariant, reportLabel } from '../utils/hudText'
import { plateNumber } from '../utils/modelPlate'
import '../styles/monitorEffects.css'
import '../styles/screenFade.css'
import { FeedGlitchKind, forcedFeedGlitch } from '../utils/feedGlitch'
import { parseWear } from '../utils/wear'
import { CabinetFoot } from './CabinetFoot'
import { CameraStrip } from './CameraStrip'
import { CameraView } from './CameraView'
import { EndingVeil } from './EndingVeil'
import { GameHUD } from './GameHUD'
import { Knob } from './Knob'
import { shouldAlert } from '../utils/reportAlert'
import { ReportButton, ReportDialog } from './ReportPanel'
import { FX } from '../engine/effects'

const NO_EFFECTS: ReadonlySet<string> = new Set()
/** No subtitle: during the slow change into the ending nothing is said (#495). */
const NO_SUBTITLE = { text: '', visible: false }

// Fixed at module load: changing `?wear=` needs a page reload.
const WEAR = parseWear(window.location.search)

// Dev only (`?glitch=<kind>`, ignored by a production build): forces one camera feed glitch on every camera, to look at
// an effect on demand (#78). In play the glitch comes from the running feed_glitch anomaly on the watched camera (#77).
const FORCED_GLITCH = forcedFeedGlitch(
  window.location.search,
  import.meta.env.DEV
)

interface CabinetProps {
  stats: GameStats
  cameras: Camera[]
  currentCameraIndex: number
  currentCamera: Camera
  anomalyHere?: Anomaly
  soundAnomalyHere?: Anomaly
  /** The voice anomaly whose decoded buffer should be kept (one at a time). */
  heldVoiceId?: string
  /** The feed glitch of the running feed_glitch anomaly on the watched camera, if any (#77). */
  feedGlitchHere?: FeedGlitchKind
  /** RT-FEED-08: the camera whose picture the watched camera shows instead of its own (absent = its own). */
  dupFeedFrom?: Camera
  /** The monitor-scope effects running now (ui_corruption / rule_break, src/utils/monitorEffects.ts); absent = none. */
  monitorEffects?: ReadonlySet<string>
  /** Ids of the anomalies not reported yet (the spawn hint subtitle waits on them). */
  openAnomalyIds?: string[]
  /** Anomalies out there that nobody has reported yet (drives the REPORT lamp, #344). */
  unreportedCount: number
  feedback: Feedback | null
  gameTime: string
  /** Flags that just rose (their story conversation cuts into the subtitles). */
  flagEvent: FlagEvent | null
  /** Set once the shift is over: the closing conversation plays, then `onEndingDone`. */
  ending: 'dawn' | 'withdraw' | 'ending' | null
  onEndingDone: () => void
  /** A story conversation has ended (its flag): a story person's picture is taken away (#430). */
  onStoryDone?: (flag: string) => void
  onSwitch: (to: 'prev' | 'next' | number, source?: 'auto') => void
  onReport: (category: AnomalyCategory) => void
  /** A voice anomaly whose file could not be loaded after every retry: the game takes it back (#407). */
  onVoiceUnavailable?: (id: string) => void
}

/** The in-game screen: CRT monitor + control panel. Mounted only while playing, so its local state resets every shift. */
export const Cabinet = ({
  stats,
  cameras,
  currentCameraIndex,
  currentCamera,
  anomalyHere,
  soundAnomalyHere,
  heldVoiceId,
  feedGlitchHere,
  dupFeedFrom,
  monitorEffects = NO_EFFECTS,
  openAnomalyIds,
  unreportedCount,
  feedback,
  gameTime,
  flagEvent,
  ending,
  onEndingDone,
  onStoryDone,
  onSwitch,
  onReport,
  onVoiceUnavailable,
}: CabinetProps) => {
  const [reportOpen, setReportOpen] = useState(false)
  // Keep the last result so the OSD can fade out after the hook clears `feedback`.
  const [shownResult, setShownResult] = useState<Feedback | null>(null)
  const cabinetRef = useRef<HTMLElement>(null)
  const reportBtnRef = useRef<HTMLButtonElement>(null)
  const wasOpenRef = useRef(false)
  const speakerRef = useRef<HTMLDivElement>(null)
  // where the magnifier loupe is drawn (#341); null until mounted
  const [loupeHost, setLoupeHost] = useState<HTMLDivElement | null>(null)

  // #495: the sounds go on until the screen has gone black on the way to the ending (`endingQuiet`); the other closings hush at once.
  const [endingQuiet, setEndingQuiet] = useState(false)
  const hushed = ending !== null && (ending !== 'ending' || endingQuiet)

  // The sounds and the VOL knob (their effects run first, in this order: keep this call above the ones below).
  const { volume, changeVolume } = useCabinetAudio({
    hushed,
    currentCameraIndex,
    soundAnomalyHere,
    heldVoiceId,
    onVoiceUnavailable,
  })

  useEffect(() => {
    if (feedback) setShownResult(feedback)
  }, [feedback])

  // The background is inert while the dialog is open. Safari < 15.5 ignores `inert`, so there the
  // background stays operable and only ReportDialog's focus trap applies.
  // On close, focus returns to the REPORT key (after the cabinet stops being inert, so focus() works).
  useEffect(() => {
    if (cabinetRef.current) cabinetRef.current.inert = reportOpen
    if (wasOpenRef.current && !reportOpen) reportBtnRef.current?.focus()
    wasOpenRef.current = reportOpen
  }, [reportOpen])

  // Boolean dependency: any other anomaly changing makes a new set (see src/utils/monitorEffects.ts).
  const speakerChecker =
    monitorEffects.has(FX.speakerChecker) && ending !== 'ending'
  useSpeakerGrille(speakerRef, speakerChecker)

  // The ending's virtual camera (CAM 09) takes no camera operation at all: keys and edge taps are ignored (#273).
  // A stage with no story has no such camera and never ends this way.
  const inEnding = ending === 'ending' && ENDING_CAMERA !== null
  // #495: the slow change into CAM 09 (src/hooks/useEndingTransition.ts)
  const { endingShown, veilDark, endingTalk } = useEndingTransition(
    inEnding,
    setEndingQuiet
  )
  // the feed glitch drawn now (the dev-forced one wins); none on the ending CAM 09. Switching rules read it too.
  const glitchNow = endingShown ? undefined : (FORCED_GLITCH ?? feedGlitchHere)
  // the effects drawn now: none on the ending CAM 09
  const fx = endingShown ? NO_EFFECTS : monitorEffects
  // RT-UI-26: one misspelling per run of the effect (a boolean dependency, not the set)
  const misspelled = fx.has(FX.reportMisspelled)
  const colonActive = fx.has(FX.colonFault)
  // RT-UI-21: only the press that would show the loupe is taken away; taps, the knock and reporting are untouched
  const loupeBroken = fx.has(FX.loupeBroken)
  const colonKind = useMemo(() => colonVariant(colonActive), [colonActive])
  const reportKeyLabel = useMemo(() => reportLabel(misspelled), [misspelled])
  // RT-UI-05 / RT-FEED-07: the TIME window may lie (src/hooks/useShownClock.ts)
  const shownTime = useShownClock(gameTime, fx.has(FX.clockFault), glitchNow)
  // RT-UI-20: one camera key loses its face per run of the effect
  const keyGone = fx.has(FX.keyGone)
  const goneKey = useMemo(
    () => (keyGone ? Math.floor(Math.random() * cameras.length) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the camera count is fixed for a shift
    [keyGone]
  )
  // dev-only `?glitch=dupfeed` has no anomaly behind it: it borrows the next camera's picture
  const borrowed =
    dupFeedFrom ??
    (FORCED_GLITCH === 'dupfeed'
      ? cameras[(currentCameraIndex + 1) % cameras.length]
      : undefined)
  // RT-FEED-08: the watched camera shows another camera's picture (its own id, name and CAM number stay)
  const viewCamera = useMemo(
    () =>
      endingShown && ENDING_CAMERA
        ? ENDING_CAMERA
        : borrowed
          ? { ...currentCamera, image: borrowed.image }
          : currentCamera,
    [endingShown, currentCamera, borrowed]
  )
  // RT-UI-14 / 28: digits drawn over the model plate
  const plateDigits = plateNumber(fx)

  // The BRIGHTNESS / CONTRAST knobs and RT-UI-13 / RT-RULE-04, which act on them (src/hooks/useScreenKnobs.ts)
  const knobReversed = fx.has(FX.knobReversed)
  const { brightness, contrast, changeBrightness, changeContrast } =
    useScreenKnobs(fx.has(FX.knobDrift), knobReversed)
  // Every camera switch (screen edge, arrows / A / D, number keys, CAMERA SELECT keys) enters here and nowhere else,
  // so the rule-break anomalies can act on all of them (src/utils/cameraSwitch.ts, #442).
  const { request: requestSwitch, lampIndex } = useCameraSwitch({
    enabled: !inEnding,
    // a waiting (lagged) switch is held while the REPORT picker is open and runs once it closes: the camera under the
    // player's feet must not change between opening the picker and choosing a category
    hold: reportOpen,
    fx,
    glitchHere: glitchNow,
    currentIndex: currentCameraIndex,
    count: CAMERAS.length,
    onSwitch,
  })
  const handleKeySwitch = useCallback(
    (to: 'prev' | 'next' | number) =>
      requestSwitch({ source: typeof to === 'number' ? 'digit' : 'arrow', to }),
    [requestSwitch]
  )
  useCameraKeys(!reportOpen && !inEnding, CAMERAS.length, handleKeySwitch)
  const handleEdgeTap = useCallback(
    (d: 'next' | 'prev') => requestSwitch({ source: 'edge', to: d }),
    [requestSwitch]
  )
  const handleStripSelect = useCallback(
    (i: number) => requestSwitch({ source: 'strip', to: i }),
    [requestSwitch]
  )

  // RT-RULE-02: while it runs, the first press of REPORT only lights the lamp for a moment; the second opens the picker.
  const { reportFlash, toggleReport } = useReportKey(
    fx.has(FX.reportDouble),
    reportOpen,
    setReportOpen
  )

  const subtitle = useSubtitle({
    wrongFeedbackId: feedback?.kind === 'wrong' ? feedback.id : null,
    wrongAnomalyId:
      feedback?.kind === 'wrong' ? (feedback.anomalyId ?? null) : null,
    elapsedMs: stats.currentTime,
    foundThisPlay: stats.correctReports,
    misreports: stats.misreports,
    openAnomalyIds,
    flagEvent,
    ending,
    // the closing conversation of the ending waits until the screen has come up; the machine is closing from the start
    closingHold: inEnding && !endingTalk,
    onClosingDone: onEndingDone,
    onStoryDone,
  })

  const closeReport = useCallback(() => setReportOpen(false), [])

  const handleSelect = (category: AnomalyCategory) => {
    closeReport()
    onReport(category)
  }

  return (
    <div
      className="retro"
      data-fx={fxAttribute(fx)}
      style={WEAR === null ? undefined : ({ '--wear': WEAR } as CSSProperties)}
    >
      <main className="cabinet" ref={cabinetRef}>
        <CameraView
          camera={viewCamera}
          anomalyHere={endingShown ? undefined : anomalyHere}
          result={shownResult}
          resultVisible={feedback !== null}
          subtitle={inEnding && !endingTalk ? NO_SUBTITLE : subtitle}
          brightness={brightnessFilter(
            knobReversed ? 100 - brightness : brightness
          )}
          contrast={contrastFilter(knobReversed ? 100 - contrast : contrast)}
          feedGlitch={glitchNow}
          feedGlitchForced={FORCED_GLITCH !== undefined}
          onEdgeTap={handleEdgeTap}
          loupeHost={loupeHost}
          loupeBroken={loupeBroken}
          noiseInverted={fx.has(FX.noiseInverted)}
        />
        <section className="panel" aria-label="Control panel">
          <div className="loupe-host" ref={setLoupeHost} />
          <GameHUD
            gameTime={gameTime}
            shownTime={shownTime}
            stats={stats}
            fx={fx}
            colonVariant={colonKind}
          />
          <div className="row knobs">
            <Knob
              label="Brightness"
              value={brightness}
              onChange={changeBrightness}
            />
            <Knob label="Contrast" value={contrast} onChange={changeContrast} />
            <Knob
              label="Volume"
              text="VOL"
              value={volume}
              resetTo={DEFAULT_VOLUME}
              onChange={changeVolume}
            />
          </div>
          <CameraStrip
            cameras={cameras}
            currentIndex={lampIndex}
            onSelect={handleStripSelect}
            disabled={inEnding}
            goneIndex={goneKey}
          />
          <ReportButton
            open={reportOpen}
            alert={shouldAlert(unreportedCount)}
            lampsOff={endingShown}
            label={reportKeyLabel}
            flash={reportFlash}
            buttonRef={reportBtnRef}
            onToggle={toggleReport}
          />
        </section>
        <CabinetFoot speakerRef={speakerRef} plateDigits={plateDigits} />
      </main>
      <EndingVeil dark={veilDark} />
      {reportOpen && (
        <ReportDialog onSelect={handleSelect} onClose={closeReport} />
      )}
    </div>
  )
}
