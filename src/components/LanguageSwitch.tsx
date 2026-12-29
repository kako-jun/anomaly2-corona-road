import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { Language } from '../utils/language'

/** Each language by its own name, in the order shown. */
const OPTIONS: readonly { value: Language; name: string }[] = [
  { value: 'en', name: 'English' },
  { value: 'ja', name: '日本語' },
]

const LABEL: Record<Language, string> = { ja: '言語', en: 'Language' }

interface Props {
  language: Language
  onChange?: (language: Language) => void
}

/** The globe at the top right of the title screen (#37): a menu of the two languages, the one in use marked. */
export const LanguageSwitch = ({ language, onChange }: Props) => {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])

  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    items.current[OPTIONS.findIndex(o => o.value === language)]?.focus()
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    // capture, and stopped here: one Escape closes the menu only, not the START OVER confirmation under it
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey, true)
    }
    // only on opening: choosing closes the menu before the language changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const onMenuKey = (e: ReactKeyboardEvent) => {
    const at = items.current.indexOf(e.target as HTMLButtonElement)
    const last = OPTIONS.length - 1
    let next: number
    if (e.key === 'ArrowDown') next = at >= last ? 0 : at + 1
    else if (e.key === 'ArrowUp') next = at <= 0 ? last : at - 1
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = last
    else return
    e.preventDefault()
    items.current[next]?.focus()
  }

  return (
    <div
      ref={rootRef}
      className="start-lang"
      // Tab leaves the menu (also out of the page): close it, with the focus on the globe so Tab goes on from there
      onKeyDown={e => {
        if (e.key === 'Tab' && open) close()
      }}
      // Tab out of the menu closes it
      onBlur={e => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          setOpen(false)
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="start-lang-key"
        aria-label={LABEL[language]}
        title={LABEL[language]}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => {
          if (e.key !== 'ArrowDown' || open) return
          e.preventDefault()
          setOpen(true)
        }}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 16 16">
          <circle cx="8" cy="8" r="6.5" />
          <ellipse cx="8" cy="8" rx="3" ry="6.5" />
          <path d="M1.5 8h13" />
        </svg>
      </button>
      {open && (
        <div
          className="start-lang-menu"
          role="menu"
          aria-label={LABEL[language]}
          onKeyDown={onMenuKey}
        >
          {OPTIONS.map((o, i) => (
            <button
              key={o.value}
              ref={el => {
                items.current[i] = el
              }}
              type="button"
              role="menuitemradio"
              aria-checked={o.value === language}
              lang={o.value}
              onClick={() => {
                close()
                if (o.value !== language) onChange?.(o.value)
              }}
            >
              {o.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
