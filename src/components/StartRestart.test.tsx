// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { StartScreen } from './StartScreen'

// the noise burst comes after a while and needs a canvas, which jsdom does not have
vi.mock('./TitleNoise', () => ({ TitleNoise: () => null }))
import { stage } from '@stage/stage.config'

const button = (name: string) => screen.getByRole('button', { name })
const gone = (name: string) =>
  expect(screen.queryByRole('button', { name })).toBeNull()

describe('the title: START OVER before the ending (anomaly3 #117)', () => {
  it('is not there without progress', () => {
    render(<StartScreen onStart={() => {}} language="en" />)
    gone('START OVER')
  })

  it('asks first, with CANCEL focused, and CANCEL / Escape give the focus back', async () => {
    const onStart = vi.fn()
    const onStartOver = vi.fn()
    render(
      <StartScreen
        onStart={onStart}
        onStartOver={onStartOver}
        hasProgress
        language="en"
      />
    )
    expect(button('START SHIFT')).toBeInTheDocument()
    button('START OVER').focus()
    await userEvent.keyboard('{Enter}')
    expect(button('CANCEL')).toHaveFocus()
    gone('START SHIFT')
    expect(screen.getByRole('alert')).toHaveTextContent('Erases everything')
    expect(screen.getByText('You can start over from the beginning.'))
    expect(screen.queryByText(/investigation is closed/)).toBeNull()
    await userEvent.keyboard('{Enter}')
    expect(button('START OVER')).toHaveFocus()
    await userEvent.click(button('START OVER'))
    await userEvent.keyboard('{Escape}')
    expect(button('START OVER')).toHaveFocus()
    expect(onStartOver).not.toHaveBeenCalled()
    expect(onStart).not.toHaveBeenCalled()
  })

  it('erases on ERASE ALL and moves the focus to START SHIFT', async () => {
    const onStartOver = vi.fn()
    const { rerender } = render(
      <StartScreen
        onStart={() => {}}
        onStartOver={onStartOver}
        hasProgress
        language="ja"
      />
    )
    await userEvent.click(button('START OVER'))
    expect(screen.getByRole('alert')).toHaveTextContent('すべて消えます')
    await userEvent.click(button('ERASE ALL'))
    expect(onStartOver).toHaveBeenCalledOnce()
    rerender(<StartScreen onStart={() => {}} language="ja" />)
    gone('START OVER')
    expect(button('START SHIFT')).toHaveFocus()
  })

  it('is a link before the ending and a key after it, with the same confirmation', async () => {
    const confirmation = async (endingReached: boolean) => {
      const { container, unmount } = render(
        <StartScreen
          onStart={() => {}}
          hasProgress
          endingReached={endingReached}
          language="en"
        />
      )
      expect(button('START OVER').classList.contains('key')).toBe(endingReached)
      await userEvent.click(button('START OVER'))
      expect(button('CANCEL')).toHaveFocus()
      const keys = container.querySelector('.start-confirm-keys')!.innerHTML
      // START SHIFT's room is held only where that key comes back
      expect(container.querySelector('.start-hold') === null).toBe(
        endingReached
      )
      unmount()
      return keys
    }
    expect(await confirmation(false)).toBe(await confirmation(true))
  })

  it('a held Enter does not run on into the next key', async () => {
    const { rerender } = render(
      <StartScreen onStart={() => {}} hasProgress language="en" />
    )
    await userEvent.click(button('START OVER'))
    await userEvent.click(button('ERASE ALL'))
    rerender(<StartScreen onStart={() => {}} language="en" />)
    expect(button('START SHIFT')).toHaveFocus()
    // `false`: the default (the click a button makes of Enter) was prevented
    expect(
      fireEvent.keyDown(button('START SHIFT'), { key: 'Enter', repeat: true })
    ).toBe(false)
    expect(fireEvent.keyDown(button('START SHIFT'), { key: 'Enter' })).toBe(
      true
    )
  })

  it('hands the share button the title and the top URL of the stage', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: share,
    })
    render(<StartScreen onStart={() => {}} language="en" />)
    await userEvent.click(button('Share'))
    expect(share).toHaveBeenCalledWith({
      title: stage.title.full,
      text: stage.title.full,
      url: stage.site.url,
    })
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: undefined,
    })
  })

  it('drops the confirmation when the progress goes away elsewhere', async () => {
    const { rerender } = render(
      <StartScreen onStart={() => {}} hasProgress language="en" />
    )
    await userEvent.click(button('START OVER'))
    rerender(<StartScreen onStart={() => {}} language="en" />)
    gone('ERASE ALL')
    rerender(<StartScreen onStart={() => {}} hasProgress language="en" />)
    gone('ERASE ALL')
  })
})
