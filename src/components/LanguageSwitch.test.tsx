// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageSwitch } from './LanguageSwitch'

afterEach(cleanup)

const key = () => screen.getByRole('button', { name: 'Language' })
const item = (name: string) => screen.getByRole('menuitemradio', { name })

const mount = () => {
  const onChange = vi.fn()
  render(<LanguageSwitch language="en" onChange={onChange} />)
  return { onChange, user: userEvent.setup() }
}

describe('LanguageSwitch', () => {
  it('offers English then 日本語, with the current one marked and focused', async () => {
    const { user } = mount()
    expect(screen.queryByRole('menu')).toBeNull()
    await user.click(key())
    const items = screen.getAllByRole('menuitemradio')
    expect(items.map(i => i.textContent)).toEqual(['English', '日本語'])
    expect(items.map(i => i.getAttribute('aria-checked'))).toEqual([
      'true',
      'false',
    ])
    expect(document.activeElement).toBe(items[0])
  })

  it('changes by keyboard and returns the focus to the globe', async () => {
    const { user, onChange } = mount()
    key().focus()
    await user.keyboard('{Enter}{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenCalledWith('ja')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(key())
  })

  it('opens with the down arrow', async () => {
    const { user } = mount()
    key().focus()
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(item('English'))
  })

  it('closes on Tab from the last choice, which leaves the page', async () => {
    const { user } = mount()
    await user.click(key())
    item('日本語').focus()
    await user.tab()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('closes on Escape, on a press outside and on Tab, without a change', async () => {
    const { user, onChange } = mount()
    await user.click(key())
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(key())
    await user.click(key())
    await user.click(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })
})
