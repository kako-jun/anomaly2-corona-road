import { useSyncExternalStore } from 'react'
import {
  decideOffer,
  hasNativePrompt,
  isIos,
  isStandalone,
  promptInstall,
  subscribeInstall,
} from '../utils/installPrompt'
import type { Language } from '../utils/language'

const TEXT = {
  ja: {
    native: 'インストールすると全画面で遊べます',
    ios: '共有 → 「ホーム画面に追加」で、画面いっぱいで遊べます',
    add: 'インストール',
    label: 'インストールの案内',
  },
  en: {
    native: 'Install it to play full screen',
    ios: 'Tap Share, then "Add to Home Screen", to play edge to edge',
    add: 'INSTALL',
    label: 'Install',
  },
} as const

interface Props {
  language: Language
}

/**
 * The install suggestion (#388, #467): a thin overlay on top of the title picture (it never shrinks the picture),
 * with no way to dismiss it. Installing is what gives the full screen (no browser frame), so this replaces the old
 * fullscreen key. It lives on the title only (not mounted during a shift, a result or an ending), from the first
 * visit, never when already installed, and only where it can act: a held `beforeinstallprompt` (the INSTALL key) or
 * iOS (the manual steps). Elsewhere (desktop Firefox / Safari) nothing is shown.
 */
export const InstallBanner = ({ language }: Props) => {
  const native = useSyncExternalStore(subscribeInstall, hasNativePrompt)
  const offer = decideOffer({
    standalone: isStandalone(),
    hasNativePrompt: native,
    ios: isIos(
      navigator.userAgent,
      navigator.platform,
      navigator.maxTouchPoints
    ),
  })
  if (!offer) return null
  const t = TEXT[language]
  return (
    <div className="install-banner" role="region" aria-label={t.label}>
      <p className="install-banner-text">
        {offer === 'native' ? t.native : t.ios}
      </p>
      {offer === 'native' && (
        <button
          type="button"
          className="install-banner-key"
          onClick={() => void promptInstall()}
        >
          {t.add}
        </button>
      )}
    </div>
  )
}
