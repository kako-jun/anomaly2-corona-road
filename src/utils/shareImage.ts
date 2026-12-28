import type { Language } from './language'
import { overlayPlacement } from './anomalyOverlay'
import { stage } from '@stage/stage.config'

/**
 * The picture a player shares from the result (#455): the monitor frame and what is inside it, composed on a canvas
 * from the pictures the game already has (no DOM capture). The camera photo and the anomaly's overlay go where the
 * game puts them; the CRT look (glow, scan lines, noise grain, glass veil) is drawn again here from the same numbers
 * as `retro.css`, because a still picture has no animated layers to copy. Nothing that gives the answer is drawn (no
 * red frame, no category), and nothing of the page (browser frame, keys, the note).
 *
 * This file holds the arithmetic (layout, rectangles, gradients, noise, wording, how to hand the file over) as pure
 * functions, and `composeShareImage`, which draws through an injected canvas factory so a test can watch the calls.
 */

/** The frame picture `public/ui/bezel_mon.webp` and its transparent opening, in picture pixels (retro.css `.glass`). */
export const BEZEL = {
  w: 1246,
  h: 1679,
  open: { l: 99, t: 99, r: 1146, b: 1580 },
  /** The glass box is the opening plus this on every side (the frame covers the rim). */
  pad: 2,
} as const

/** Width of the shared picture; the height follows the frame's aspect ratio. */
export const SHARE_WIDTH = 830

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface ShareLayout {
  width: number
  height: number
  /** Where the glass (the picture inside the frame) is, in the shared picture's pixels. */
  glass: Rect
}

export const shareLayout = (width: number = SHARE_WIDTH): ShareLayout => {
  const k = width / BEZEL.w
  const { l, t, r, b } = BEZEL.open
  return {
    width,
    height: Math.round(BEZEL.h * k),
    glass: {
      x: (l - BEZEL.pad) * k,
      y: (t - BEZEL.pad) * k,
      w: (r - l + 2 * BEZEL.pad) * k,
      h: (b - t + 2 * BEZEL.pad) * k,
    },
  }
}

/** The box a picture of `srcW x srcH` covers when it fills `box` and is centred (object-fit: cover; the overflow is cropped). */
export const coverRect = (srcW: number, srcH: number, box: Rect): Rect => {
  const k = Math.max(box.w / srcW, box.h / srcH)
  const w = srcW * k
  const h = srcH * k
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h }
}

/** Where the overlay lands inside the drawn photo (`photo` is the photo's rectangle on the canvas). */
export const overlayRect = (
  overlay: { origin: { x: number; y: number }; size: { w: number; h: number } },
  baseW: number,
  baseH: number,
  photo: Rect
): Rect | null => {
  const p = overlayPlacement(overlay, baseW, baseH)
  if (!p) return null
  return {
    x: photo.x + (p.left / 100) * photo.w,
    y: photo.y + (p.top / 100) * photo.h,
    w: (p.width / 100) * photo.w,
    h: (p.height / 100) * photo.h,
  }
}

/** The glass width the CSS numbers were written for (desktop picture, `retro.css` comments); the scan lines scale from it. */
const CSS_GLASS_W = 441

/** The dark horizontal lines (`.scan`: 1px dark every 3px at the desktop size), scaled to this glass. */
export const scanlines = (glass: Rect): { y: number; h: number }[] => {
  const period = (3 * glass.w) / CSS_GLASS_W
  const h = period / 3
  const out: { y: number; h: number }[] = []
  for (let y = glass.y; y < glass.y + glass.h; y += period)
    out.push({ y, h: Math.min(h, glass.y + glass.h - y) })
  return out
}

/** Start and end of a CSS `linear-gradient(<deg>, ...)` over a box (the gradient line of the CSS spec). */
export const cssGradientLine = (
  box: Rect,
  deg: number
): { x0: number; y0: number; x1: number; y1: number } => {
  const a = (deg * Math.PI) / 180
  const dx = Math.sin(a)
  const dy = -Math.cos(a)
  const len = Math.abs(box.w * dx) + Math.abs(box.h * dy)
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  return {
    x0: cx - (dx * len) / 2,
    y0: cy - (dy * len) / 2,
    x1: cx + (dx * len) / 2,
    y1: cy + (dy * len) / 2,
  }
}

/** A small seeded random generator (mulberry32): the same anomaly always gets the same grain. */
export const makeRng = (seed: number): (() => number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A stable non-negative integer from a string (FNV-1a). */
export const hashSeed = (s: string): number => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Grey RGBA noise grain (`NoiseCanvas`: uniform grey, opaque), `w x h` pixels. */
export const noiseGrain = (
  w: number,
  h: number,
  rng: () => number
): Uint8ClampedArray => {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < d.length; i += 4) {
    const v = (rng() * 256) | 0
    d[i] = d[i + 1] = d[i + 2] = v
    d[i + 3] = 255
  }
  return d
}

/** The grain resolution (the game's is 120x160 on a 3:4 glass; the glass here is a little narrower). */
export const GRAIN = { w: 140, h: 198 } as const

/** The wording of the share (a short sentence; nothing about the device): `share` in `stage/stage.config.ts`. */
export const SHARE_URL = stage.site.url
export const shareText = (lang: Language): string =>
  lang === 'en' ? stage.share.text.en : stage.share.text.ja

/** The hashtag line of the share, between the sentence and the URL: `share` in `stage/stage.config.ts`. */
export const shareHashtags = (lang: Language): string =>
  lang === 'en' ? stage.share.hashtags.en : stage.share.hashtags.ja

/**
 * What goes in the share's `text`: the sentence, the hashtag line and the URL together, with no separate `url` (some share targets on iOS
 * drop the picture when a URL is passed beside the files; the URL in the text reaches every target).
 */
export const shareMessage = (lang: Language): string =>
  `${shareText(lang)}\n${shareHashtags(lang)}\n${SHARE_URL}`

export const SHARE_MIME = 'image/jpeg'
export const SHARE_QUALITY = 0.9
/**
 * The file's name never carries the anomaly's id: the ledger's ids end in what the anomaly is (`AR-02-cat`), which
 * would give the answer away in the share sheet or the saved file.
 */
export const SHARE_FILE_NAME = stage.share.fileName

/** What can the browser do with a file: open the OS share sheet with it, or only save it (the fallback). */
export interface ShareCapable {
  canShare?: (data: { files: File[] }) => boolean
  share?: (data: ShareData) => Promise<void>
}
export const shareMethod = (
  nav: ShareCapable | undefined,
  file: File
): 'share' | 'download' =>
  nav &&
  typeof nav.share === 'function' &&
  typeof nav.canShare === 'function' &&
  nav.canShare({ files: [file] })
    ? 'share'
    : 'download'

/** What `composeShareImage` needs, already loaded. */
export interface ShareSource {
  bezel: CanvasImageSource
  photo: CanvasImageSource
  photoW: number
  photoH: number
  overlay?: {
    image: CanvasImageSource
    origin: { x: number; y: number }
    size: { w: number; h: number }
  }
  /** The number in "CAM n" of the on-screen display. */
  cameraLabel: string
  seed: number
}

export interface CanvasFactory {
  (w: number, h: number): HTMLCanvasElement
}

const glassClip = (ctx: CanvasRenderingContext2D, g: Rect) => {
  ctx.beginPath()
  ctx.rect(g.x, g.y, g.w, g.h)
  ctx.clip()
}

/**
 * The soft glow of the bright parts (`.glow`: the photo with its overlay, blurred, 35% screen); a small copy scaled
 * up is the blur. The overlay goes into the small copy too, so its spot glows like its surroundings (#34). The photo
 * is shrunk from the same image either way: shrinking a composed canvas instead samples differently in Chromium.
 */
const drawGlow = (
  ctx: CanvasRenderingContext2D,
  create: CanvasFactory,
  src: ShareSource,
  photo: Rect
) => {
  const small = create(
    Math.max(1, Math.round(photo.w / 14)),
    Math.max(1, Math.round(photo.h / 14))
  )
  const sctx = small.getContext('2d')
  if (!sctx) return
  sctx.drawImage(src.photo, 0, 0, small.width, small.height)
  if (src.overlay) {
    const r = overlayRect(src.overlay, src.photoW, src.photoH, {
      x: 0,
      y: 0,
      w: small.width,
      h: small.height,
    })
    if (r) sctx.drawImage(src.overlay.image, r.x, r.y, r.w, r.h)
  }
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.globalAlpha = 0.35
  ctx.globalCompositeOperation = 'screen'
  ctx.drawImage(small, photo.x, photo.y, photo.w, photo.h)
  ctx.restore()
}

const drawNoise = (
  ctx: CanvasRenderingContext2D,
  create: CanvasFactory,
  g: Rect,
  rng: () => number
) => {
  const grain = create(GRAIN.w, GRAIN.h)
  const gctx = grain.getContext('2d')
  if (!gctx) return
  const img = gctx.createImageData(GRAIN.w, GRAIN.h)
  img.data.set(noiseGrain(GRAIN.w, GRAIN.h, rng))
  gctx.putImageData(img, 0, 0)
  // A faint tear band, as the game's noise has now and then.
  if (rng() < 0.7) {
    gctx.fillStyle = 'rgba(255,255,255,.35)'
    gctx.fillRect(
      0,
      Math.floor(rng() * GRAIN.h),
      GRAIN.w,
      1 + Math.floor(rng() * 3)
    )
  }
  ctx.save()
  ctx.imageSmoothingEnabled = false
  // The game's grain is 11% overlay; a still picture has no flicker to carry it, so it is a little stronger.
  ctx.globalAlpha = 0.17
  ctx.globalCompositeOperation = 'overlay'
  ctx.drawImage(grain, g.x, g.y, g.w, g.h)
  ctx.restore()
}

const drawScan = (ctx: CanvasRenderingContext2D, g: Rect) => {
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,.28)'
  for (const l of scanlines(g)) ctx.fillRect(g.x, l.y, g.w, l.h)
  ctx.restore()
}

/** The veil over the glass: the vignette (`.vignette`) and the faint glare and dark rim (`.glass::before`). */
const drawVeil = (ctx: CanvasRenderingContext2D, g: Rect) => {
  ctx.save()
  // vignette: transparent to 45% of the way to the far corner, then to 55% black; a stretched circle = the CSS ellipse
  ctx.save()
  ctx.translate(g.x + g.w / 2, g.y + g.h / 2)
  ctx.scale(g.w, g.h)
  const v = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.SQRT1_2)
  v.addColorStop(0.45, 'rgba(0,0,0,0)')
  v.addColorStop(1, 'rgba(0,0,0,.55)')
  ctx.fillStyle = v
  ctx.fillRect(-0.5, -0.5, 1, 1)
  // the glass's own dark rim: ellipse 72% x 68%, transparent to 52%, .3 at 82%, .6 at the edge
  ctx.scale(0.72 * 2, 0.68 * 2)
  const r = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.5)
  r.addColorStop(0.52, 'rgba(0,0,0,0)')
  r.addColorStop(0.82, 'rgba(0,0,0,.3)')
  r.addColorStop(1, 'rgba(0,0,0,.6)')
  ctx.fillStyle = r
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
  // glare bands (112deg) and the top-left sheen (160deg)
  const band = (deg: number, stops: [number, string][]): void => {
    const l = cssGradientLine(g, deg)
    const gr = ctx.createLinearGradient(l.x0, l.y0, l.x1, l.y1)
    for (const [o, c] of stops) gr.addColorStop(o, c)
    ctx.fillStyle = gr
    ctx.fillRect(g.x, g.y, g.w, g.h)
  }
  band(112, [
    [0.17, 'rgba(255,255,255,0)'],
    [0.21, 'rgba(255,255,255,.075)'],
    [0.31, 'rgba(255,255,255,.03)'],
    [0.36, 'rgba(255,255,255,0)'],
  ])
  band(112, [
    [0.4, 'rgba(255,255,255,0)'],
    [0.43, 'rgba(255,255,255,.04)'],
    [0.47, 'rgba(255,255,255,0)'],
  ])
  band(160, [
    [0, 'rgba(255,255,255,.07)'],
    [0.3, 'rgba(255,255,255,0)'],
  ])
  ctx.restore()
}

/** The on-screen display: "CAM n" bottom left and the REC mark top right (sizes are ratios of the glass width, `.osd`). */
const drawOsd = (ctx: CanvasRenderingContext2D, g: Rect, label: string) => {
  const cqw = g.w / 100
  const mono = 'ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace'
  ctx.save()
  ctx.textBaseline = 'alphabetic'
  const spaced = ctx as CanvasRenderingContext2D & { letterSpacing?: string }
  if ('letterSpacing' in spaced) spaced.letterSpacing = `${0.12 * 3.6 * cqw}px`
  ctx.font = `${3.6 * cqw}px ${mono}`
  ctx.fillStyle = '#e9efe6'
  ctx.shadowColor = '#99ffcc'
  ctx.shadowBlur = 6 * cqw * 0.3
  ctx.fillText(`CAM ${label}`, g.x + 8 * cqw, g.y + g.h - 9 * cqw)
  ctx.font = `${2.9 * cqw}px ${mono}`
  if ('letterSpacing' in spaced) spaced.letterSpacing = `${0.12 * 2.9 * cqw}px`
  ctx.textAlign = 'right'
  ctx.fillStyle = '#ff8d84'
  ctx.shadowColor = '#ff4444'
  const textY = g.y + 7.7 * cqw + 2.9 * cqw
  ctx.fillText('REC', g.x + g.w - 7 * cqw, textY)
  const dot = 1.8 * cqw
  const tw = ctx.measureText('REC').width
  ctx.fillStyle = '#ff3b30'
  ctx.beginPath()
  ctx.arc(
    g.x + g.w - 7 * cqw - tw - 1.4 * cqw - dot / 2,
    textY - (2.9 * cqw) / 2,
    dot / 2,
    0,
    Math.PI * 2
  )
  ctx.fill()
  ctx.restore()
}

/**
 * Draws the shared picture and returns its canvas. Order: dark ground, then inside the glass the photo, the overlay, the
 * glow of both, the OSD, the grain, the scan lines and the veil, and last the frame over everything (its transparent
 * opening shows the glass; its solid part hides the glass's rim).
 */
export const composeShareImage = (
  src: ShareSource,
  create: CanvasFactory,
  width: number = SHARE_WIDTH
): HTMLCanvasElement | null => {
  const layout = shareLayout(width)
  const canvas = create(layout.width, layout.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const g = layout.glass
  ctx.fillStyle = '#0a0a0a'
  ctx.fillRect(0, 0, layout.width, layout.height)

  ctx.save()
  glassClip(ctx, g)
  ctx.fillStyle = '#050505'
  ctx.fillRect(g.x, g.y, g.w, g.h)
  const photo = coverRect(src.photoW, src.photoH, g)
  ctx.save()
  // Same as the game's picture filter (`saturate(.9)`); a browser whose canvas has no filter just skips it.
  ctx.filter = 'saturate(0.9)'
  ctx.drawImage(src.photo, photo.x, photo.y, photo.w, photo.h)
  ctx.restore()
  if (src.overlay) {
    const r = overlayRect(src.overlay, src.photoW, src.photoH, photo)
    if (r) {
      ctx.save()
      ctx.filter = 'saturate(0.9)'
      ctx.drawImage(src.overlay.image, r.x, r.y, r.w, r.h)
      ctx.restore()
    }
  }
  drawGlow(ctx, create, src, photo)
  drawNoise(ctx, create, g, makeRng(src.seed))
  drawScan(ctx, g)
  drawVeil(ctx, g)
  drawOsd(ctx, g, src.cameraLabel)
  ctx.restore()

  ctx.drawImage(src.bezel, 0, 0, layout.width, layout.height)
  return canvas
}
