// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ledgerEntries from 'virtual:anomalies'
import { GameOverScreen } from './GameOverScreen'
import { emptySave } from '../utils/saveData'
import type { SaveData } from '../utils/saveData'

let current: SaveData
vi.mock('../utils/saveData', async importOriginal => ({
  ...(await importOriginal<typeof import('../utils/saveData')>()),
  load: () => current,
}))

const stats = {
  currentTime: 125000,
  correctReports: 3,
  misreports: 2,
  totalAnomalies: 4,
  detectedAnomalies: 3,
}
const shift = (over = {}) => ({
  found: 3,
  fresh: 1,
  misreports: 2,
  durationMs: 125000,
  closing: 'dawn' as const,
  raised: [] as string[],
  ...over,
})
const saved = (over: Partial<SaveData> = {}) => {
  current = {
    ...emptySave(),
    loops: 4,
    foundTotal: 17,
    foundIds: ['a', 'b'],
    flags: { elder1: true },
    lastShift: shift(),
    ...over,
  }
}

beforeEach(() => saved())

describe('result = investigation note (#297)', () => {
  it('shows the night, the tonight column and the totals from the save', () => {
    render(
      <GameOverScreen
        closing="dawn"
        outcome="win"
        stats={stats}
        onRestart={vi.fn()}
      />
    )
    expect(screen.getByRole('article')).toHaveAccessibleName(
      '捜査メモ ４夜目 今夜の捜査 夜明け'
    )
    expect(screen.getByText('今夜も異変を報告。')).toBeInTheDocument()
    expect(screen.getByText('今夜')).toBeInTheDocument()
    expect(screen.getByText('０６:００まで')).toBeInTheDocument()
    expect(screen.getByText('１７')).toBeInTheDocument()
  })

  it.each([
    ['withdraw', 'lose', '撤収', 'お手つきが重なり、席を立つ。'],
    ['ending', 'win', '夜明け', '異変を、すべて見送った。'],
  ] as const)(
    '%s uses its stamp and stock line',
    (closing, outcome, stamp, line) => {
      saved({
        lastShift: shift({ closing }),
        flags: { elder1: true, child: true },
      })
      render(
        <GameOverScreen
          closing={closing}
          outcome={outcome}
          stats={stats}
          onRestart={vi.fn()}
        />
      )
      expect(screen.getByText(stamp)).toBeInTheDocument()
      expect(screen.getByText(line)).toBeInTheDocument()
    }
  )

  it('says there were no new leads when no new kind was found', () => {
    saved({ lastShift: shift({ fresh: 0 }) })
    render(
      <GameOverScreen
        closing="dawn"
        outcome="lose"
        stats={stats}
        onRestart={vi.fn()}
      />
    )
    expect(screen.getByText('新しい手がかりはなかった。')).toBeInTheDocument()
    expect(screen.queryByText('今夜も異変を報告。')).toBeNull()
  })

  it('shows the English note when the page language is English', () => {
    render(
      <GameOverScreen
        closing="dawn"
        outcome="win"
        stats={stats}
        language="en"
        onRestart={vi.fn()}
      />
    )
    expect(screen.getByText('CASE MEMO')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Once more' })
    ).toBeInTheDocument()
  })

  it('falls back to the shift stats when the save has no lastShift', () => {
    saved({ lastShift: undefined })
    render(
      <GameOverScreen
        closing="withdraw"
        outcome="lose"
        stats={stats}
        onRestart={vi.fn()}
      />
    )
    expect(screen.getByText('撤収')).toBeInTheDocument()
  })

  it.each([
    ['dawn', 'win'],
    ['withdraw', 'lose'],
  ] as const)(
    'keeps the restart key after %s when the ending was not reached (#294)',
    (closing, outcome) => {
      const restart = vi.fn()
      render(
        <GameOverScreen
          closing={closing}
          outcome={outcome}
          stats={stats}
          onRestart={restart}
          endingReached={false}
          onTitle={vi.fn()}
        />
      )
      expect(screen.queryByRole('button', { name: 'タイトルへ' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'もう一度' }))
      expect(restart).toHaveBeenCalledOnce()
    }
  )

  it('after the true ending the key returns to the title instead of restarting (#294)', () => {
    const restart = vi.fn()
    const title = vi.fn()
    render(
      <GameOverScreen
        closing="ending"
        outcome="win"
        stats={stats}
        onRestart={restart}
        endingReached
        onTitle={title}
      />
    )
    expect(screen.queryByRole('button', { name: 'もう一度' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'タイトルへ' }))
    expect(title).toHaveBeenCalledOnce()
    expect(restart).not.toHaveBeenCalled()
  })
})

const renderShareBlob = vi.fn()
vi.mock('../utils/shareFound', async importOriginal => ({
  ...(await importOriginal<typeof import('../utils/shareFound')>()),
  renderShareBlob: (...a: unknown[]) => renderShareBlob(...a),
}))

describe('share (#455)', () => {
  const ids = ledgerEntries.slice(0, 3).map(e => e.id)
  const renderResult = (language: 'ja' | 'en' = 'ja') =>
    render(
      <GameOverScreen
        closing="dawn"
        outcome="win"
        stats={stats}
        language={language}
        onRestart={vi.fn()}
      />
    )
  beforeEach(() => {
    renderShareBlob.mockReset()
    renderShareBlob.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
  })
  it('shows no key when no picture anomaly was found tonight', () => {
    saved({ lastShift: shift({ foundIds: ['RT-FEED-01', 'gone'] }) })
    renderResult()
    expect(screen.queryByRole('button', { name: '異変をシェア' })).toBeNull()
    saved({ lastShift: shift() })
    renderResult()
    expect(screen.queryByRole('button', { name: '異変をシェア' })).toBeNull()
  })
  it('opens a sheet with one numbered thumbnail per picture anomaly, one chosen', () => {
    saved({ lastShift: shift({ foundIds: ids }) })
    renderResult()
    fireEvent.click(screen.getByRole('button', { name: '異変をシェア' }))
    const dlg = screen.getByRole('dialog', { name: '今夜見つけた異変' })
    const thumbs = dlg.querySelectorAll('.share-thumb')
    expect(thumbs).toHaveLength(3)
    expect(thumbs[0].getAttribute('aria-label')).toMatch(/^1\/3 /)
    expect(thumbs[2].getAttribute('aria-label')).toMatch(/^3\/3 /)
    expect(dlg.querySelectorAll('[aria-checked="true"]')).toHaveLength(1)
    fireEvent.click(thumbs[2])
    expect(thumbs[2]).toHaveAttribute('aria-checked', 'true')
    expect(thumbs[0]).toHaveAttribute('aria-checked', 'false')
  })
  it('Escape and the back button close the sheet and the key gets the focus back', () => {
    saved({ lastShift: shift({ foundIds: ids }) })
    renderResult()
    const key = screen.getByRole('button', { name: '異変をシェア' })
    fireEvent.click(key)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(key).toHaveFocus()
    fireEvent.click(key)
    fireEvent.click(screen.getByRole('button', { name: 'もどる' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('the key says whether the sheet is open', () => {
    saved({ lastShift: shift({ foundIds: ids }) })
    renderResult()
    const key = screen.getByRole('button', { name: '異変をシェア' })
    expect(key).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(key)
    expect(key).toHaveAttribute('aria-expanded', 'true')
  })
  it('thumbnails are a radio group named as the monitor OSD names the camera', () => {
    saved({ lastShift: shift({ foundIds: ids }) })
    renderResult()
    fireEvent.click(screen.getByRole('button', { name: '異変をシェア' }))
    expect(screen.getByRole('radiogroup', { name: '写真' })).toBeInTheDocument()
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(3)
    for (const r of radios)
      expect(r.getAttribute('aria-label')).toMatch(/^\d\/3 CAM \d+$/)
    fireEvent.keyDown(document, { key: 'ArrowRight' })
  })
  it('Escape works after a click on the heading, and the page behind is inert while the sheet is open', () => {
    saved({ lastShift: shift({ foundIds: ids }) })
    renderResult()
    const key = screen.getByRole('button', { name: '異変をシェア' })
    fireEvent.click(key)
    const dlg = screen.getByRole('dialog')
    expect(dlg).toHaveFocus()
    expect(document.querySelector('.note-fit')).toHaveProperty('inert', true)
    expect(key).toHaveProperty('inert', true)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelector('.note-fit')).toHaveProperty('inert', false)
    expect(key).toHaveProperty('inert', false)
  })
  it('Tab and Shift+Tab stay inside the sheet from every stop, also from the sheet itself', () => {
    saved({ lastShift: shift({ foundIds: ids }) })
    renderResult()
    fireEvent.click(screen.getByRole('button', { name: '異変をシェア' }))
    const dlg = screen.getByRole('dialog')
    const stops = [
      ...dlg.querySelectorAll<HTMLElement>(
        'button:not(:disabled):not([tabindex="-1"])'
      ),
    ]
    const last = stops[stops.length - 1]
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true }) // focus is on the sheet itself
    expect(last).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(stops[0]).toHaveFocus()
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(last).toHaveFocus()
    for (let i = 0; i < 6; i++) {
      fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
      expect(dlg.contains(document.activeElement)).toBe(true)
    }
  })
  it('says so when the picture could not be made, and the button tries again', async () => {
    saved({ lastShift: shift({ foundIds: ids }) })
    renderResult()
    renderShareBlob.mockReset()
    renderShareBlob.mockRejectedValueOnce(new Error('no image'))
    renderShareBlob.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
    fireEvent.click(screen.getByRole('button', { name: '異変をシェア' }))
    expect(await screen.findByText('うまくいかなかった')).toBeInTheDocument()
    // the retry is its own wording, not the paper's "もう一度" (the circled action)
    expect(
      within(screen.getByRole('dialog')).queryByRole('button', {
        name: 'もう一度',
      })
    ).toBeNull()
    const send = within(screen.getByRole('dialog')).getByRole('button', {
      name: 'やりなおす',
    })
    expect(send).toBeEnabled()
    fireEvent.click(send)
    await waitFor(() =>
      expect(screen.queryByText('うまくいかなかった')).toBeNull()
    )
    // pre-generation (#498) composes all 3 pictures (the first failed), the retry composes only the failed one again
    expect(renderShareBlob).toHaveBeenCalledTimes(4)
  })
  it('the share button keeps its word (シェア), stays enabled and has no preparing text while a picture is being made and on every thumbnail tap, and a large preview shows (#498)', async () => {
    saved({ lastShift: shift({ foundIds: ids }) })
    renderResult()
    let release: (b: Blob) => void = () => {}
    renderShareBlob.mockReset()
    renderShareBlob.mockImplementation(
      () => new Promise<Blob>(r => (release = r))
    )
    fireEvent.click(screen.getByRole('button', { name: '異変をシェア' }))
    const dlg = screen.getByRole('dialog')
    const btn = within(dlg).getByRole('button', { name: 'シェア' })
    expect(btn).toBeEnabled()
    expect(within(dlg).getByRole('status')).toHaveTextContent('')
    const words: string[] = []
    const watch = new MutationObserver(() => words.push(btn.textContent ?? ''))
    watch.observe(btn, { childList: true, characterData: true, subtree: true })
    fireEvent.click(dlg.querySelectorAll('.share-thumb')[2])
    expect(btn).toHaveTextContent('シェア')
    expect(dlg.querySelector('.share-preview')).not.toBeNull()
    await Promise.resolve()
    watch.disconnect()
    expect(words.filter(w => !w.startsWith('シェア'))).toEqual([])
    const before = renderShareBlob.mock.calls.length
    await act(async () => release(new Blob(['x'])))
    // the commit has happened: the loop moved on to the next picture, and the button is still as it was
    await waitFor(() =>
      expect(renderShareBlob.mock.calls.length).toBeGreaterThan(before)
    )
    expect(btn).toBeEnabled()
    expect(btn).toHaveTextContent('シェア')
    expect(within(dlg).getByRole('status')).toHaveTextContent('')
  })
  it('is in English with the English wording', () => {
    saved({ lastShift: shift({ foundIds: ids }) })
    renderResult('en')
    fireEvent.click(screen.getByRole('button', { name: 'SHARE' }))
    expect(screen.getByText('Found tonight')).toBeInTheDocument()
  })
})
