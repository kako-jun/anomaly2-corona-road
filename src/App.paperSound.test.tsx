// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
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

// The sheet-turning sound (#482) is chosen by screen change in App; the sound itself is tested in paperSounds.test.ts.
const paper = vi.hoisted(() => ({
  playPaper: vi.fn(),
  preloadPaperSounds: vi.fn(),
}))
vi.mock('./utils/paperSounds', () => paper)
const synth = vi.hoisted(() => ({ playSynth: vi.fn() }))
vi.mock('./utils/synthSounds', async importOriginal => ({
  ...(await importOriginal<typeof import('./utils/synthSounds')>()),
  playSynth: synth.playSynth,
}))

// The game stand-in: the test moves its phase (idle = title, playing = shift, win = result).
const game = vi.hoisted(() => ({
  phase: 'idle' as string,
  setPhase: (_p: string) => {},
}))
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
      const [gameState, set] = useState<string>(game.phase)
      game.setPhase = set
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

const seedSave = (over: Record<string, unknown> = {}) =>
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

describe('App: which sheet sound each screen change makes (#482)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })
  beforeEach(() => {
    paper.playPaper.mockClear()
    paper.preloadPaperSounds.mockClear()
    localStorage.clear()
    seedSave()
    game.phase = 'idle'
    window.history.pushState({}, '', '/?transition=none')
    vi.stubGlobal('navigator', { language: 'en-US', languages: ['en-US'] })
  })

  it('preloads the files once at start and plays nothing on the title', async () => {
    render(<App />)
    await act(async () => {})
    expect(paper.preloadPaperSounds).toHaveBeenCalledTimes(1)
    expect(paper.playPaper).not.toHaveBeenCalled()
  })

  it('turns a title note with the paper sound only, not the button click', async () => {
    render(<App />)
    synth.playSynth.mockClear()
    await userEvent.click(document.querySelector('.start-page')!)
    expect(paper.playPaper).toHaveBeenCalledTimes(1)
    expect(synth.playSynth).not.toHaveBeenCalled()
    // an ordinary button still clicks
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(synth.playSynth).toHaveBeenCalledTimes(1)
  })

  it('plays a when the note opens before a shift, and does not play again on re-renders of that screen', async () => {
    const { rerender } = render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    expect(paper.playPaper).toHaveBeenCalledTimes(1)
    expect(paper.playPaper.mock.calls[0][1]).toBe('a')
    rerender(<App />)
    expect(paper.playPaper).toHaveBeenCalledTimes(1)
  })

  it('plays nothing when the shift starts from the note (other screens stay silent)', async () => {
    render(<App />)
    await userEvent.click(screen.getByRole('button', { name: 'START SHIFT' }))
    paper.playPaper.mockClear()
    // The shift screen draws on a canvas, which jsdom does not have.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    await userEvent.click(
      screen.getByRole('button', { name: 'Start the shift' })
    )
    await act(async () => {})
    expect(paper.playPaper).not.toHaveBeenCalled()
  })

  it('plays b when the result opens, and nothing when it goes back to the title', async () => {
    seedSave({ loops: 9, endingReached: true, flags: { elder1: true } })
    render(<App />)
    await act(async () => {
      game.setPhase('win')
    })
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    expect(paper.playPaper).toHaveBeenCalledTimes(1)
    expect(paper.playPaper.mock.calls[0][1]).toBe('b')
    paper.playPaper.mockClear()
    await userEvent.click(screen.getByRole('button', { name: 'Back to title' }))
    expect(screen.queryByText('CASE MEMO')).toBeNull()
    expect(paper.playPaper).not.toHaveBeenCalled()
  })

  it('does not play when the app starts directly on the result (no screen change)', () => {
    game.phase = 'win'
    render(<App />)
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    expect(paper.playPaper).not.toHaveBeenCalled()
  })
})
