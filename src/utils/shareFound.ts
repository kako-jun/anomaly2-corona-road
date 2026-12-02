import { ANOMALY_LEDGER, overlayUrlFor } from '../data/anomalyLedger'
import type { LedgerEntry } from './anomalyLedger'
import { CAMERAS } from './gameConfig'
import type { Language } from './language'
import {
  SHARE_MIME,
  SHARE_QUALITY,
  composeShareImage,
  hashSeed,
  SHARE_FILE_NAME,
  shareMethod,
  shareMessage,
} from './shareImage'
import type { ShareCapable } from './shareImage'

/** What the result's share sheet shows for one anomaly found this shift: the camera photo and the overlay on it. */
export interface ShareItem {
  id: string
  cameraId: number
  cameraLabel: string
  /** Text for assistive technology: the camera as the game's OSD writes it (the answer is never given). */
  alt: string
  photoUrl: string
  overlayUrl: string
  overlay: Pick<LedgerEntry, 'origin' | 'size'>
}

/**
 * The shift's finds that can be shared (#455): only picture anomalies (the ledger's image entries; a non-image id or an
 * id the ledger no longer has is skipped), once each, in the order they were found. `ledger` and `urlOf` are injected
 * so a test needs no bundled pictures.
 */
export const shareItems = (
  ids: readonly string[] | undefined,
  ledger: readonly LedgerEntry[] = ANOMALY_LEDGER,
  urlOf: (e: LedgerEntry) => string = overlayUrlFor
): ShareItem[] => {
  const out: ShareItem[] = []
  const seen = new Set<string>()
  for (const id of ids ?? []) {
    if (seen.has(id)) continue
    seen.add(id)
    const e = ledger.find(x => x.id === id)
    const cam = e && CAMERAS.find(c => c.id === e.cameraId)
    if (!e || !cam) continue
    let overlayUrl: string
    try {
      overlayUrl = urlOf(e)
    } catch {
      continue
    }
    out.push({
      id,
      cameraId: cam.id,
      // as the game's OSD: `CAM {osdNumber ?? id}`
      cameraLabel: String(cam.osdNumber ?? cam.id),
      alt: `CAM ${cam.osdNumber ?? cam.id}`,
      photoUrl: cam.image,
      overlayUrl,
      overlay: { origin: e.origin, size: e.size },
    })
  }
  return out
}

const BEZEL_URL = '/ui/bezel_mon.webp'

/** An image that neither loads nor fails (a stalled request) must not hold the whole pre-generation loop (#498). */
export const IMAGE_TIMEOUT_MS = 12_000

const loadImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image()
    const timer = setTimeout(
      () => reject(new Error(`image load timed out: ${url}`)),
      IMAGE_TIMEOUT_MS
    )
    img.onload = () => {
      // Decode off the main thread before the canvas draws it, so the drawing does not stall the result's controls.
      const decoded =
        typeof img.decode === 'function'
          ? img.decode().catch(() => undefined)
          : Promise.resolve()
      void decoded.then(() => {
        clearTimeout(timer)
        resolve(img)
      })
    }
    img.onerror = () => {
      clearTimeout(timer)
      reject(new Error(`image not loaded: ${url}`))
    }
    img.src = url
  })

const toBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      b => (b ? resolve(b) : reject(new Error('canvas.toBlob gave nothing'))),
      SHARE_MIME,
      SHARE_QUALITY
    )
  })

/** Composes the picture to share for one item (see `composeShareImage`) and encodes it as a JPEG. */
export const renderShareBlob = async (item: ShareItem): Promise<Blob> => {
  const [bezel, photo, overlay] = await Promise.all([
    loadImage(BEZEL_URL),
    loadImage(item.photoUrl),
    loadImage(item.overlayUrl),
  ])
  const canvas = composeShareImage(
    {
      bezel,
      photo,
      photoW: photo.naturalWidth,
      photoH: photo.naturalHeight,
      overlay: { image: overlay, ...item.overlay },
      cameraLabel: item.cameraLabel,
      seed: hashSeed(item.id),
    },
    (w, h) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      return c
    }
  )
  if (!canvas) throw new Error('2d canvas is not available')
  return toBlob(canvas)
}

/** Saves the file through a temporary link (the fallback where the share sheet cannot take a file). */
const download = (file: File) => {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled'

/**
 * Hands the picture over: the OS share sheet with the picture, a short sentence and the URL where the browser can share
 * files, otherwise a download. Must run inside the player's tap (the picture is made beforehand for that). The player
 * closing the sheet is not an error (`cancelled`).
 */
export const shareOrDownload = async (
  blob: Blob,
  lang: Language,
  nav: ShareCapable | undefined = typeof navigator === 'undefined'
    ? undefined
    : (navigator as ShareCapable)
): Promise<ShareOutcome> => {
  const file = new File([blob], SHARE_FILE_NAME, { type: blob.type })
  if (shareMethod(nav, file) === 'share') {
    try {
      await nav!.share!({ files: [file], text: shareMessage(lang) })
      return 'shared'
    } catch (e) {
      if ((e as { name?: string } | null)?.name === 'AbortError')
        return 'cancelled'
      // The share sheet refused (a browser that lists the file type but cannot send it): save the picture instead.
    }
  }
  download(file)
  return 'downloaded'
}
