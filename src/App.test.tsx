// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

// These tests cover the note and paper sounds after the opening; movie flow has its own suite.
vi.mock('@stage/stage.config', async importOriginal => {
  const actual = await importOriginal<typeof import('@stage/stage.config')>()
  return {
    ...actual,
    stage: {
      ...actual.stage,
      title: { ...actual.stage.title, openingMovie: undefined },
    },
  }
})
import { SAVE_KEY } from './utils/saveData'
import { LANGUAGE_KEY } from './utils/language'
import {
  initInstallPrompt,
  resetInstallPromptForTest,
} from './utils/installPrompt'

// The preloads are only watched: which language they were asked for.
const preload = vi.hoisted(() => ({ title: vi.fn(), report: vi.fn() }))
vi.mock('./utils/uiPreload', async importOriginal => ({
  ...(await importOriginal<typeof import('./utils/uiPreload')>()),
  preloadTitleNotes: (language: string) => {
    preload.title(language)
    return Promise.resolve()
  },
  preloadReportNotes: (language: string) => {
    preload.report(language)
    return Promise.resolve()
  },
}))

// A fresh save store per test (the real one keeps the last save in memory); the App itself is imported once.
vi.mock('./utils/saveData', async importOriginal => {
  const actual = await importOriginal<typeof import('./utils/saveData')>()
  const make = () => actual.createSaveStore({ getStorage: () => localStorage })
  const holder = { store: make() }
  return {
    ...actual,
    load: () => holder.store.load(),
    update: (fn: Parameters<typeof actual.update>[0]) =>
      holder.store.update(fn),
    canPersist: () => holder.store.canPersist(),
    probe: () => holder.store.probe(),
    resetStore: () => {
      holder.store = make()
    },
  }
})

// The game itself is not under test here: a stand-in whose phase the test sets (idle = title, win = result).
const game = vi.hoisted(() => ({ initial: 'idle' as 'idle' | 'win' }))
vi.mock('./hooks/useGameState', async () => {
  const { useState } = await import('react')
  const stats = {
    currentTime: 0,
    correctReports: 0,
    misreports: 0,
    totalAnomalies: 0,
    detectedAnomalies: 0,
  }
  return {
    useGameState: () => {
      const [gameState, set] = useState<string>(game.initial)
      return {
        gameState,
        stats,
        cameras: [],
        currentCameraIndex: 0,
        currentCamera: {},
        activeAnomalyHere: undefined,
        activeAnomalies: [],
        feedback: null,
        ending:
          gameState === 'win' ? { closing: 'ending', outcome: 'win' } : null,
        flagEvent: null,
        finishEnding: () => {},
        returnToTitle: () => set('idle'),
        startGame: () => set('playing'),
        switchCamera: () => {},
        reportAnomaly: () => {},
        gameTime: '22:00',
      }
    },
  }
})

const saveData = await import('./utils/saveData')
const resetStore = (saveData as unknown as { resetStore: () => void })
  .resetStore

const seed = (over: Record<string, unknown> = {}) =>
  localStorage.setItem(
    SAVE_KEY,
    JSON.stringify({
      v: 1,
      foundTotal: 0,
      foundIds: [],
      loops: 0,
      flags: {},
      usedLines: {},
      usedChatter: [],
      pendingStories: [],
      ...over,
    })
  )

describe('App: title -> investigation note (#297) and the language from the browser (#292)', () => {
  beforeEach(() => {
    localStorage.clear()
    resetStore()
    game.initial = 'idle'
    // The screen fade (#336) is tested in ScreenTransition.test.tsx; here the screens change at once.
    window.history.pushState({}, '', '/?transition=none')
    vi.stubGlobal('navigator', { language: 'en-US', languages: ['en-US'] })
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('START SHIFT opens the note for the first night; its handwritten action is what starts the shift', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    expect(screen.getByText('BACKGROUND')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Start the shift' })
    ).toBeInTheDocument()
  })

  it('follows the browser language: English here, and the note is English', async () => {
    render(<App />)
    expect(
      screen.getByRole('region', { name: 'How to play' })
    ).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
  })

  it('a Japanese browser gets the Japanese title and note (navigator.languages first)', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      languages: ['ja-JP', 'en-US'],
      language: 'en-US',
    })
    render(<App />)
    expect(screen.getByRole('region', { name: '遊び方' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('ja')
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(screen.getByText('捜査メモ')).toBeInTheDocument()
  })

  it('the title language menu switches the page, the note and the preloaded notes (#37)', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'Language' }))
    preload.title.mockClear()
    preload.report.mockClear()
    await userEvent.click(screen.getByRole('menuitemradio', { name: '日本語' }))
    expect(document.documentElement.lang).toBe('ja')
    expect(screen.getByRole('region', { name: '遊び方' })).toBeInTheDocument()
    expect(preload.title).toHaveBeenLastCalledWith('ja')
    await waitFor(() => expect(preload.report).toHaveBeenCalledWith('ja'))
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(screen.getByText('捜査メモ')).toBeInTheDocument()
  })

  it('START OVER keeps the chosen language (#37)', async () => {
    seed({ loops: 9, endingReached: true, flags: { elder1: true } })
    localStorage.setItem(LANGUAGE_KEY, 'ja')
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'START OVER' }))
    await userEvent.click(screen.getByRole('button', { name: 'ERASE ALL' }))
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe('ja')
    expect(document.documentElement.lang).toBe('ja')
    expect(screen.getByRole('region', { name: '遊び方' })).toBeInTheDocument()
  })

  it('has no JA / EN keys, and the save carries nothing about the language', async () => {
    render(<App />)
    expect(screen.queryByRole('button', { name: 'JA' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'EN' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(
      localStorage.getItem(SAVE_KEY)?.includes('"language"') ?? false
    ).toBe(false)
  })

  it('before the ending START OVER appears only with saved progress, and erases it (anomaly3 #117)', async () => {
    localStorage.setItem(LANGUAGE_KEY, 'en')
    seed({ settings: { volume: 40 } })
    const first = render(<App />)
    expect(screen.queryByRole('button', { name: 'START OVER' })).toBeNull()
    first.unmount()
    seed({ loops: 2, foundTotal: 3, settings: { volume: 40 } })
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'START OVER' }))
    await userEvent.click(screen.getByRole('button', { name: 'ERASE ALL' }))
    expect(screen.queryByRole('button', { name: 'START OVER' })).toBeNull()
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe('en')
    expect(JSON.parse(localStorage.getItem(SAVE_KEY)!)).toMatchObject({
      loops: 0,
      foundTotal: 0,
      settings: { volume: 40 },
    })
  })

  it('after the true ending the title offers only START OVER (no note), and no language key', () => {
    seed({ loops: 9, endingReached: true, flags: { elder1: true } })
    render(<App />)
    expect(screen.queryByRole('button', { name: 'START SHIFT' })).toBeNull()
    expect(
      screen.getByRole('button', { name: 'START OVER' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'EN' })).toBeNull()
  })

  it('true ending: BACK TO TITLE -> START OVER -> ERASE ALL wipes the progress and offers START SHIFT again', async () => {
    seed({
      loops: 9,
      foundTotal: 40,
      endingReached: true,
      flags: { elder1: true },
      lastShift: {
        found: 6,
        fresh: 0,
        misreports: 0,
        durationMs: 480000,
        closing: 'ending',
        raised: [],
      },
    })
    game.initial = 'win'
    render(<App />)
    // The result is the note, and its action goes back to the title (no restart after the ending).
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Once more' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Back to title' }))
    expect(screen.queryByText('CASE MEMO')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'START OVER' }))
    await userEvent.click(screen.getByRole('button', { name: 'ERASE ALL' }))
    expect(
      screen.getByRole('button', { name: 'START SHIFT' })
    ).toBeInTheDocument()
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY)!)
    expect(saved).toMatchObject({
      loops: 0,
      foundTotal: 0,
      endingReached: false,
      flags: {},
    })
    // ...and a new start shows the first-night note again, not the old story.
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(screen.getByText('BACKGROUND')).toBeInTheDocument()
  })

  it('the note does not reopen by itself after START OVER when the ending was reached in another tab', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    // Another tab reaches the ending: the save changes and a storage event arrives.
    seed({ loops: 3, endingReached: true })
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: SAVE_KEY }))
    })
    expect(screen.queryByText('CASE MEMO')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'START OVER' }))
    await userEvent.click(screen.getByRole('button', { name: 'ERASE ALL' }))
    expect(screen.queryByText('CASE MEMO')).toBeNull()
    expect(
      screen.getByRole('button', { name: 'START SHIFT' })
    ).toBeInTheDocument()
  })

  it('with the fade on, the title stays (inert) until the veil is black; the note is not mounted early', async () => {
    window.history.pushState({}, '', '/?transition=fade')
    const { container } = render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(screen.queryByText('CASE MEMO')).toBeNull()
    expect(container.querySelector('[inert]')).not.toBeNull()
    fireEvent.transitionEnd(container.querySelector('.screen-fade-veil')!)
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    expect(container.querySelector('[inert]')).toBeNull()
  })

  it('a production build ignores ?transition= (fade stays on)', async () => {
    vi.stubEnv('DEV', false)
    window.history.pushState({}, '', '/?transition=none')
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(screen.queryByText('CASE MEMO')).toBeNull()
  })
})

describe('App: the install suggestion (#388, #467)', { timeout: 20000 }, () => {
  const fireInstall = () =>
    act(() => {
      window.dispatchEvent(
        Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
          prompt: async () => {},
          userChoice: Promise.resolve({ outcome: 'accepted' }),
        })
      )
    })
  let stop: () => void
  beforeEach(async () => {
    localStorage.clear()
    resetStore()
    resetInstallPromptForTest()
    stop = initInstallPrompt()
    // The title's noise burst (a few seconds in) draws on a canvas, which jsdom does not have.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    game.initial = 'idle'
    window.history.pushState({}, '', '/?transition=none')
    vi.stubGlobal('navigator', { language: 'en-US', languages: ['en-US'] })
  })
  afterEach(() => {
    stop()
    vi.unstubAllGlobals()
  })

  it('shows on the title at once for a returning player with a held prompt', async () => {
    seed({ loops: 5 })
    render(<App />)
    fireInstall()
    expect(screen.getByRole('button', { name: 'INSTALL' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'LATER' })).toBeNull()
  })

  it('shows from the very first visit (no night played yet), and cannot be dismissed', async () => {
    seed({ loops: 0 })
    render(<App />)
    fireInstall()
    expect(screen.getByRole('button', { name: 'INSTALL' })).toBeInTheDocument()
    expect(screen.getByText(/full screen/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'LATER' })).toBeNull()
  })

  it('is not shown on the investigation note before a shift', async () => {
    seed({ loops: 5 })
    render(<App />)
    fireInstall()
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'INSTALL' })).toBeNull()
  })

  it('is not shown on the result screen, and is back on the title', async () => {
    seed({ loops: 9, endingReached: true })
    game.initial = 'win'
    render(<App />)
    fireInstall()
    expect(screen.queryByRole('button', { name: 'INSTALL' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Back to title' }))
    expect(screen.getByRole('button', { name: 'INSTALL' })).toBeInTheDocument()
  })

  it('nothing is shown where no prompt is held (desktop Firefox, Safari)', async () => {
    seed({ loops: 3 })
    render(<App />)
    expect(screen.queryByRole('region', { name: 'Install' })).toBeNull()
  })

  it('iOS gets the manual steps (Japanese in a Japanese browser), from the first visit', async () => {
    seed({ loops: 0 })
    vi.stubGlobal('navigator', {
      language: 'ja-JP',
      languages: ['ja-JP'],
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      platform: 'iPhone',
      maxTouchPoints: 5,
    })
    render(<App />)
    expect(screen.getByText(/ホーム画面に追加/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'インストール' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'あとで' })).toBeNull()
  })
})
