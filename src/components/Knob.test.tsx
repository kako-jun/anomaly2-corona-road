// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PX_FULL_RANGE, knobAngle } from '../utils/knob'
import { LANGUAGE_KEY } from '../utils/language'
import { Knob } from './Knob'

beforeEach(() => {
  // jsdom does not implement pointer capture.
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
})

const setup = (value = 50) => {
  const onChange = vi.fn()
  render(<Knob label="Brightness" value={value} onChange={onChange} />)
  return { onChange, knob: screen.getByRole('slider', { name: 'Brightness' }) }
}

const ptr = (
  fn: typeof fireEvent.pointerDown,
  el: Element,
  init: PointerEventInit = {}
) => fn(el, { pointerId: 1, button: 0, ...init })

describe('Knob a11y', () => {
  it('exposes slider semantics with rounded value', () => {
    const { knob } = setup(33.6)
    expect(knob).toHaveAttribute('aria-valuenow', '34')
    expect(knob).toHaveAttribute('aria-valuetext', '34%')
    expect(knob).toHaveAttribute('aria-valuemin', '0')
    expect(knob).toHaveAttribute('aria-valuemax', '100')
  })
  it('sets the angle CSS variable from the value', () => {
    const { knob } = setup(100)
    expect(knob.style.getPropertyValue('--a')).toBe(`${knobAngle(100)}deg`)
  })
  it('describes the keyboard reset operation', () => {
    const { knob } = setup()
    expect(knob).toHaveAccessibleDescription(
      'Use arrow keys to adjust. Press Enter or Space to reset to centre.'
    )
  })
  it('does not show drag or reset instructions beside the knob', () => {
    setup()
    expect(screen.queryByText(/DRAG LEFT\/RIGHT|CLICK TO RESET/i)).toBeNull()
  })
})

describe('Knob with its own rest position and printed text (VOL, #79)', () => {
  it('prints the short text but keeps the full accessible name', () => {
    render(
      <Knob
        label="Volume"
        text="VOL"
        value={100}
        resetTo={100}
        onChange={vi.fn()}
      />
    )
    expect(screen.getByRole('slider', { name: 'Volume' })).toBeInTheDocument()
    expect(screen.getByText('VOL')).toBeInTheDocument()
  })
  it('describes the reset as the default value, not the centre, for VOL', () => {
    render(<Knob label="Volume" value={10} resetTo={100} onChange={vi.fn()} />)
    expect(
      screen.getByRole('slider', { name: 'Volume' })
    ).toHaveAccessibleDescription(
      'Use arrow keys to adjust. Press Enter or Space to reset to default (100).'
    )
  })
  it('a click, Enter and Space go back to resetTo, not the centre', () => {
    const onChange = vi.fn()
    render(<Knob label="Volume" value={10} resetTo={100} onChange={onChange} />)
    const knob = screen.getByRole('slider', { name: 'Volume' })
    ptr(fireEvent.pointerDown, knob, { clientX: 100, clientY: 100 })
    ptr(fireEvent.pointerUp, knob, { clientX: 100, clientY: 100 })
    expect(onChange).toHaveBeenLastCalledWith(100)
    fireEvent.keyDown(knob, { key: 'Enter' })
    expect(onChange).toHaveBeenLastCalledWith(100)
    fireEvent.keyDown(knob, { key: ' ' })
    expect(onChange).toHaveBeenLastCalledWith(100)
  })
})

describe('Knob keyboard', () => {
  it.each(['Enter', ' '])('resets with %s', key => {
    const { knob, onChange } = setup(80)
    fireEvent.keyDown(knob, { key })
    expect(onChange).toHaveBeenCalledWith(50)
  })
  it('ArrowRight increases by 4 and prevents default', () => {
    const { knob, onChange } = setup(50)
    const notPrevented = fireEvent.keyDown(knob, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenCalledWith(54)
    expect(notPrevented).toBe(false)
  })
  it('Shift+ArrowLeft decreases by 10', () => {
    const { knob, onChange } = setup(50)
    fireEvent.keyDown(knob, { key: 'ArrowLeft', shiftKey: true })
    expect(onChange).toHaveBeenCalledWith(40)
  })
  it('does not let a handled key bubble to outer listeners', () => {
    const { knob } = setup()
    const outer = vi.fn()
    document.addEventListener('keydown', outer)
    fireEvent.keyDown(knob, { key: 'ArrowRight' })
    document.removeEventListener('keydown', outer)
    expect(outer).not.toHaveBeenCalled()
  })
  it('ignores unrelated keys: no onChange, no preventDefault', () => {
    const { knob, onChange } = setup()
    const notPrevented = fireEvent.keyDown(knob, { key: 'a' })
    expect(onChange).not.toHaveBeenCalled()
    expect(notPrevented).toBe(true)
  })
})

describe('Knob pointer drag', () => {
  it('resets on a click', () => {
    const { knob, onChange } = setup(80)
    ptr(fireEvent.pointerDown, knob, { clientX: 100, clientY: 100 })
    ptr(fireEvent.pointerUp, knob, { clientX: 100, clientY: 100 })
    expect(onChange).toHaveBeenCalledWith(50)
  })

  it('drags: down -> move changes value by dx, up ends the drag', () => {
    const { knob, onChange } = setup(50)
    ptr(fireEvent.pointerDown, knob, { clientX: 100 })
    expect(Element.prototype.setPointerCapture).toHaveBeenCalled()
    ptr(fireEvent.pointerMove, knob, { clientX: 100 + PX_FULL_RANGE / 2 })
    expect(onChange).toHaveBeenLastCalledWith(100)
    ptr(fireEvent.pointerUp, knob, { clientX: 100 + PX_FULL_RANGE / 2 })
    expect(onChange).toHaveBeenLastCalledWith(100)
    onChange.mockClear()
    ptr(fireEvent.pointerMove, knob, { clientX: 10 })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('does nothing on move without a prior down', () => {
    const { knob, onChange } = setup()
    ptr(fireEvent.pointerMove, knob, { clientX: 10 })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('uses the release position even if no move event was delivered', () => {
    const { knob, onChange } = setup(50)
    ptr(fireEvent.pointerDown, knob, { clientX: 100, clientY: 100 })
    ptr(fireEvent.pointerUp, knob, { clientX: 145, clientY: 100 })
    expect(onChange).toHaveBeenCalledWith(75)
  })

  it('does not start a drag with the right button', () => {
    const { knob, onChange } = setup()
    ptr(fireEvent.pointerDown, knob, { clientX: 100, button: 2 })
    ptr(fireEvent.pointerMove, knob, { clientX: 150 })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('ends the drag on pointercancel', () => {
    const { knob, onChange } = setup()
    ptr(fireEvent.pointerDown, knob, { clientX: 100 })
    ptr(fireEvent.pointerCancel, knob)
    ptr(fireEvent.pointerMove, knob, { clientX: 150 })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('ends the drag on lostpointercapture', () => {
    const { knob, onChange } = setup()
    ptr(fireEvent.pointerDown, knob, { clientX: 100 })
    ptr(fireEvent.lostPointerCapture, knob)
    ptr(fireEvent.pointerMove, knob, { clientX: 150 })
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('Knob drag when the cabinet is mirrored (RT-UI-16)', () => {
  const fakeMatrix = class {
    a: number
    b = 0
    c = 0
    d = 1
    constructor(t: string) {
      this.a = t === 'scaleX(-1)' ? -1 : 1
    }
  }
  const drag = (wrapperStyle?: { transform: string }) => {
    const onChange = vi.fn()
    render(
      <div style={wrapperStyle}>
        <Knob label="Brightness" value={50} onChange={onChange} />
      </div>
    )
    const knob = screen.getByRole('slider', { name: 'Brightness' })
    ptr(fireEvent.pointerDown, knob, { clientX: 100, clientY: 100 })
    ptr(fireEvent.pointerMove, knob, {
      clientX: 100 + PX_FULL_RANGE / 4,
      clientY: 100,
    })
    return onChange
  }
  it('without a mirror a drag to the right raises the value', () => {
    expect(drag().mock.lastCall?.[0]).toBeGreaterThan(50)
  })
  it('the drag is read in the knob own axes: on a mirrored cabinet a drag to the right lowers it', () => {
    vi.stubGlobal('DOMMatrix', fakeMatrix)
    try {
      expect(drag({ transform: 'scaleX(-1)' }).mock.lastCall?.[0]).toBeLessThan(
        50
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

it('explains itself in the chosen language (#37)', () => {
  localStorage.setItem(LANGUAGE_KEY, 'ja')
  render(<Knob label="Brightness" value={50} onChange={() => {}} />)
  expect(document.body.textContent).toContain(
    'Enter か Space で中央に戻します。'
  )
  localStorage.clear()
})
