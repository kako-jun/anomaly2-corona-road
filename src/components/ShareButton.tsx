import { useEffect, useRef, useState } from 'react'
import type { Language } from '../utils/language'

const LABEL: Record<Language, string> = { ja: 'シェア', en: 'Share' }
const COPIED: Record<Language, string> = {
  ja: 'URLをコピーしました',
  en: 'Link copied',
}
const FAILED: Record<Language, string> = {
  ja: 'コピーできませんでした',
  en: 'Could not copy the link',
}
/** How long the words beside the button stay. */
export const SHARE_NOTICE_MS = 3000

/**
 * The share button under the language switch of the title screen: the system's share sheet with the game's name and
 * the site's top URL (no query, no hash). Where there is no share sheet, the URL is copied and a few words say so.
 */
export const ShareButton = ({
  language,
  name,
  url,
}: {
  language: Language
  name: string
  url: string
}) => {
  const [copied, setCopied] = useState<boolean | null>(null)
  const timer = useRef<number>()
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      window.clearTimeout(timer.current)
    }
  }, [])

  const copy = async () => {
    let ok = true
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      ok = false
    }
    if (!mounted.current) return
    window.clearTimeout(timer.current)
    setCopied(ok)
    timer.current = window.setTimeout(() => setCopied(null), SHARE_NOTICE_MS)
  }

  const share = async () => {
    if (typeof navigator.share !== 'function') return copy()
    try {
      await navigator.share({ title: name, text: name, url })
    } catch (e) {
      const reason = (e as { name?: string } | null)?.name
      // cancelled by the player, or a sheet that is already open: nothing to do
      if (reason === 'AbortError' || reason === 'InvalidStateError') return
      await copy()
    }
  }

  return (
    <div className="start-share">
      {/* always there, so that the words put into it are read out */}
      <span role="status" className="start-share-status" lang={language}>
        {copied === null ? '' : copied ? COPIED[language] : FAILED[language]}
      </span>
      <button
        type="button"
        className="start-share-key"
        aria-label={LABEL[language]}
        title={LABEL[language]}
        onClick={() => void share()}
      >
        <svg
          aria-hidden="true"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 15V3M8 7l4-4 4 4" />
          <path d="M7 11H5v10h14V11h-2" />
        </svg>
      </button>
    </div>
  )
}
