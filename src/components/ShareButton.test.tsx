// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SHARE_NOTICE_MS, ShareButton } from './ShareButton'

const URL_TOP = 'https://example.com/'

const give = (key: 'share' | 'clipboard', value: unknown) =>
  Object.defineProperty(navigator, key, { configurable: true, value })

afterEach(() => {
  give('share', undefined)
  give('clipboard', undefined)
  vi.useRealTimers()
})

const press = async () => {
  render(<ShareButton language="en" name="Game" url={URL_TOP} />)
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Share' }))
  })
}

describe('ShareButton (anomaly3 #117)', () => {
  it('hands the name and the top URL to the system share sheet', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const writeText = vi.fn()
    give('share', share)
    give('clipboard', { writeText })
    await press()
    expect(share).toHaveBeenCalledWith({
      title: 'Game',
      text: 'Game',
      url: URL_TOP,
    })
    expect(writeText).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('does nothing when the player cancels', async () => {
    const writeText = vi.fn()
    give(
      'share',
      vi.fn().mockRejectedValue(new DOMException('no', 'AbortError'))
    )
    give('clipboard', { writeText })
    await press()
    expect(writeText).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('copies the URL without a share sheet, and says so for a short while', async () => {
    vi.useFakeTimers()
    const writeText = vi.fn().mockResolvedValue(undefined)
    give('clipboard', { writeText })
    await press()
    expect(writeText).toHaveBeenCalledWith(URL_TOP)
    expect(screen.getByRole('status')).toHaveTextContent('Link copied')
    act(() => vi.advanceTimersByTime(SHARE_NOTICE_MS))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('copies too when the share sheet refuses, and says when copying fails', async () => {
    give(
      'share',
      vi.fn().mockRejectedValue(new DOMException('no', 'NotAllowedError'))
    )
    give('clipboard', { writeText: vi.fn().mockRejectedValue(new Error('no')) })
    await press()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Could not copy the link'
    )
  })
})
