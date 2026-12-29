import { useCallback, useEffect, useState } from 'react'
import { stage } from '@stage/stage.config'

export type Language = 'ja' | 'en'
export const LANGUAGES: readonly Language[] = ['ja', 'en']

/** The player's choice on the title screen (#37). Its own key, outside the save: START OVER keeps it. */
export const LANGUAGE_KEY = `${stage.save.key}:language`
/** The browser's language as ja or en: Japanese when it says so (ja, ja-JP...), English for everything else. */
export const languageFromBrowser = (
  browser: string | readonly string[] | undefined
): Language => {
  const first = Array.isArray(browser) ? browser[0] : browser
  return typeof first === 'string' && /^ja(\b|-|_|$)/i.test(first.trim())
    ? 'ja'
    : 'en'
}

// The language this page is in: set when the app starts and by the title's choice only, so another tab's choice
// (or a browser setting changed meanwhile) never mixes two languages on one screen. null before the app starts.
let pageLanguage: Language | null = null

const savedLanguage = (): Language | null => {
  try {
    const value = localStorage.getItem(LANGUAGE_KEY)
    return LANGUAGES.find(language => language === value) ?? null
  } catch {
    return null
  }
}

/** Chooses the page's language and remembers it. With blocked storage it lasts until the page is closed. */
export const saveLanguage = (language: Language): void => {
  pageLanguage = language
  try {
    localStorage.setItem(LANGUAGE_KEY, language)
  } catch {
    // not remembered
  }
}

/** Takes the language for this page anew (app start, and tests). */
export const forgetLanguage = (): void => {
  pageLanguage = null
}

/**
 * The language in use: the one chosen on the title screen (#37), else the browser's (#292): the first of
 * `navigator.languages` (else `navigator.language`) says ja -> ja, anything else -> en.
 */
export const currentLanguage = (): Language => {
  const chosen = pageLanguage ?? savedLanguage()
  if (chosen) return chosen
  if (typeof navigator === 'undefined') return 'en'
  const list = navigator.languages
  return languageFromBrowser(
    list && list.length > 0 ? list : navigator.language
  )
}

/** The app's language and the way to change it. The page's `lang` follows so assistive technology reads the notes in the right language. */
export const useLanguage = (): [Language, (language: Language) => void] => {
  const [language, setLanguage] = useState<Language>(() => {
    forgetLanguage()
    pageLanguage = currentLanguage()
    return pageLanguage
  })
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])
  const choose = useCallback((next: Language) => {
    saveLanguage(next)
    setLanguage(next)
  }, [])
  return [language, choose]
}
