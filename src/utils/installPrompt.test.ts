// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  decideOffer,
  hasNativePrompt,
  initInstallPrompt,
  isIos,
  isStandalone,
  promptInstall,
  resetInstallPromptForTest,
} from './installPrompt'
import type { OfferInput } from './installPrompt'

const base: OfferInput = {
  standalone: false,
  hasNativePrompt: true,
  ios: false,
}

describe('decideOffer (#388)', () => {
  it('offers the native prompt on the title, from the first visit', () => {
    expect(decideOffer(base)).toBe('native')
  })
  it('never when already installed (standalone)', () => {
    expect(decideOffer({ ...base, standalone: true })).toBeNull()
    expect(
      decideOffer({
        ...base,
        standalone: true,
        hasNativePrompt: false,
        ios: true,
      })
    ).toBeNull()
  })
  it('iOS (no beforeinstallprompt) gets the manual steps', () => {
    const ios = { ...base, hasNativePrompt: false, ios: true }
    expect(decideOffer(ios)).toBe('ios')
  })
  it('nothing to offer on a browser with neither (desktop Safari, Firefox)', () => {
    expect(decideOffer({ ...base, hasNativePrompt: false })).toBeNull()
  })
})

describe('isIos', () => {
  it('knows iPhone, iPad and iPadOS posing as a Mac, not a Mac or Android', () => {
    expect(
      isIos(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
        'iPhone',
        5
      )
    ).toBe(true)
    expect(
      isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5)
    ).toBe(true)
    expect(
      isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0)
    ).toBe(false)
    expect(isIos('Mozilla/5.0 (Linux; Android 14)', 'Linux armv8l', 5)).toBe(
      false
    )
  })
})

describe('isStandalone', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('reads display-mode: standalone / fullscreen and navigator.standalone', () => {
    const mm = (matches: boolean) =>
      vi.stubGlobal('matchMedia', (q: string) => ({
        matches:
          matches &&
          (q === '(display-mode: standalone)' ||
            q === '(display-mode: fullscreen)'),
      }))
    mm(false)
    expect(isStandalone()).toBe(false)
    mm(true)
    expect(isStandalone()).toBe(true)
    mm(false)
    Object.defineProperty(navigator, 'standalone', {
      value: true,
      configurable: true,
    })
    expect(isStandalone()).toBe(true)
    Reflect.deleteProperty(navigator, 'standalone')
  })
})

describe('the held beforeinstallprompt event', () => {
  let stop: () => void
  beforeEach(() => {
    localStorage.clear()
    resetInstallPromptForTest()
    stop = initInstallPrompt()
  })
  afterEach(() => stop())

  const fire = (outcome: 'accepted' | 'dismissed') => {
    const e = Object.assign(
      new Event('beforeinstallprompt', { cancelable: true }),
      {
        prompt: vi.fn(async () => {}),
        userChoice: Promise.resolve({ outcome }),
      }
    )
    window.dispatchEvent(e)
    return e
  }

  it('holds it and stops the browser from showing its own', () => {
    expect(hasNativePrompt()).toBe(false)
    const e = fire('accepted')
    expect(e.defaultPrevented).toBe(true)
    expect(hasNativePrompt()).toBe(true)
    expect(e.prompt).not.toHaveBeenCalled()
  })
  it('INSTALL shows the dialog once and drops the held event', async () => {
    const e = fire('accepted')
    await promptInstall()
    expect(e.prompt).toHaveBeenCalledTimes(1)
    expect(hasNativePrompt()).toBe(false)
  })
  it('appinstalled drops it', () => {
    fire('accepted')
    window.dispatchEvent(new Event('appinstalled'))
    expect(hasNativePrompt()).toBe(false)
  })
})

describe('isStandalone fullscreen mode (#467)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(document, 'fullscreenElement')
  })
  const fsMedia = () =>
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === '(display-mode: fullscreen)',
    }))
  it('an installed app running in display-mode fullscreen counts as installed', () => {
    fsMedia()
    expect(isStandalone()).toBe(true)
  })
  it('a page that made one of its elements fullscreen (Firefox says display-mode fullscreen) is not installed', () => {
    fsMedia()
    Object.defineProperty(document, 'fullscreenElement', {
      value: document.documentElement,
      configurable: true,
    })
    expect(isStandalone()).toBe(false)
  })
  it('known limit: the browser F11 full screen is indistinguishable from an installed fullscreen app', () => {
    fsMedia()
    expect(isStandalone()).toBe(true)
  })
})
