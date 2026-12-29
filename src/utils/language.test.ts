// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  LANGUAGE_KEY,
  currentLanguage,
  forgetLanguage,
  languageFromBrowser,
  saveLanguage,
  useLanguage,
} from './language'
import { act, renderHook } from '@testing-library/react'

describe('languageFromBrowser', () => {
  it.each([
    ['ja', 'ja'],
    ['ja-JP', 'ja'],
    ['JA-jp', 'ja'],
    ['en-US', 'en'],
    ['de', 'en'],
    ['jaa', 'en'],
    ['zh-CN', 'en'],
    ['', 'en'],
    [undefined, 'en'],
  ])('%s -> %s', (nav, lang) => expect(languageFromBrowser(nav)).toBe(lang))
  it('uses the first of a list', () => {
    expect(languageFromBrowser(['ja-JP', 'en'])).toBe('ja')
    expect(languageFromBrowser(['en', 'ja'])).toBe('en')
  })
})

describe('currentLanguage (decided from the browser at every start, never saved)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })
  it('uses the first of navigator.languages, ahead of navigator.language', () => {
    vi.stubGlobal('navigator', {
      languages: ['ja-JP', 'en'],
      language: 'en-US',
    })
    expect(currentLanguage()).toBe('ja')
    vi.stubGlobal('navigator', { languages: ['en-GB', 'ja'], language: 'ja' })
    expect(currentLanguage()).toBe('en')
  })
  it('falls back to navigator.language when there is no list', () => {
    vi.stubGlobal('navigator', { language: 'ja' })
    expect(currentLanguage()).toBe('ja')
    vi.stubGlobal('navigator', { languages: [], language: 'fr' })
    expect(currentLanguage()).toBe('en')
  })
})

describe('the chosen language (#37)', () => {
  const browser = (language: string) =>
    vi.stubGlobal('navigator', { languages: [language], language })
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
    forgetLanguage()
  })

  it('wins over the browser, under its own key', () => {
    browser('ja-JP')
    saveLanguage('en')
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe('en')
    expect(LANGUAGE_KEY).not.toBe('corona-road:save')
    expect(currentLanguage()).toBe('en')
  })

  it('ignores a stored value that is not a language', () => {
    browser('ja-JP')
    localStorage.setItem(LANGUAGE_KEY, 'fr')
    expect(currentLanguage()).toBe('ja')
  })

  it('stays in one language when another tab chooses another', () => {
    browser('ja-JP')
    const { result } = renderHook(() => useLanguage())
    localStorage.setItem(LANGUAGE_KEY, 'en')
    expect(result.current[0]).toBe('ja')
    expect(currentLanguage()).toBe('ja')
    act(() => result.current[1]('en'))
    expect(currentLanguage()).toBe('en')
  })

  it('works with blocked storage', () => {
    browser('ja-JP')
    const blocked = () => {
      throw new Error('blocked')
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    expect(currentLanguage()).toBe('ja')
    saveLanguage('en')
    expect(currentLanguage()).toBe('en')
  })
})
