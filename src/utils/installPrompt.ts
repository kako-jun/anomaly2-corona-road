/**
 * Install suggestion (#388, #467): when to offer "install it and play full screen", and the one place that holds the
 * browser's `beforeinstallprompt` event. Pure decision (`decideOffer`) + a tiny store. The suggestion cannot be
 * dismissed, so nothing about it is stored.
 */

/** What to show: the browser's own install prompt behind a button, or the manual iOS steps. */
export type Offer = 'native' | 'ios' | null

export interface OfferInput {
  /** Already running as an installed app. */
  standalone: boolean
  /** A `beforeinstallprompt` event is being held. */
  hasNativePrompt: boolean
  ios: boolean
}

export const decideOffer = (i: OfferInput): Offer => {
  if (i.standalone) return null
  if (i.hasNativePrompt) return 'native'
  return i.ios ? 'ios' : null
}

/** iPhone / iPod / iPad (iPadOS 13+ says "Macintosh" but has a touch screen). They never fire `beforeinstallprompt`. */
export const isIos = (
  ua: string,
  platform: string,
  maxTouchPoints: number
): boolean =>
  /iPhone|iPod|iPad/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)

export const isStandalone = (): boolean => {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  if (nav.standalone === true) return true
  if (typeof window.matchMedia !== 'function') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // The manifest asks for `fullscreen` (#467): an installed app that got it reports display-mode fullscreen, not
    // standalone. But Firefox reports it for a page's own element fullscreen too, so that case (`fullscreenElement`
    // set) is not "installed". The remaining limit: the browser's own F11 full screen also matches
    // `display-mode: fullscreen` and cannot be told apart from an installed fullscreen app by matchMedia.
    (!document.fullscreenElement &&
      window.matchMedia('(display-mode: fullscreen)').matches)
  )
}

// --- the held event ---------------------------------------------------------------------------------------------

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let held: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())

export const subscribeInstall = (l: () => void): (() => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
export const hasNativePrompt = (): boolean => held !== null

/** Hold the browser's prompt (so it does not pop up by itself) until the right moment. Call once at start-up. */
export const initInstallPrompt = (): (() => void) => {
  const onBefore = (e: Event) => {
    e.preventDefault()
    held = e as BeforeInstallPromptEvent
    emit()
  }
  const onInstalled = () => {
    held = null
    emit()
  }
  window.addEventListener('beforeinstallprompt', onBefore)
  window.addEventListener('appinstalled', onInstalled)
  return () => {
    window.removeEventListener('beforeinstallprompt', onBefore)
    window.removeEventListener('appinstalled', onInstalled)
  }
}

/** Show the browser's install dialog. The event works once: after it the suggestion is gone until the browser sends a new one. */
export const promptInstall = async (): Promise<void> => {
  const e = held
  if (!e) return
  held = null
  emit()
  try {
    await e.prompt()
    await e.userChoice
  } catch {
    // The dialog could not open; nothing to do.
  }
}

/** Test helper. */
export const resetInstallPromptForTest = (): void => {
  held = null
  listeners.clear()
}
