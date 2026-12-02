import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'

// #333: a phone's 100vh is the large viewport, taller than the visible screen, so a full-screen height must go through
// --vh (100vh fallback, 100dvh under @supports).
const index = postcss.parse(readFileSync('src/index.css', 'utf8'))
const retro = readFileSync('src/styles/retro.css', 'utf8')

const decls = (
  css: postcss.Root,
  sel: string,
  prop: string,
  inSupports: boolean
) => {
  const out: string[] = []
  css.walkRules(sel, r => {
    const sup =
      r.parent?.type === 'atrule' &&
      (r.parent as postcss.AtRule).name === 'supports'
    if (sup !== inSupports) return
    r.walkDecls(prop, d => void out.push(d.value))
  })
  return out
}

describe('--vh (#333)', () => {
  it('is 100vh with 100dvh under @supports', () => {
    expect(decls(index, ':root', '--vh', false)).toEqual(['100vh'])
    expect(decls(index, ':root', '--vh', true)).toEqual(['100dvh'])
  })
  it('sizes body and #root', () => {
    expect(decls(index, 'body', 'min-height', false)).toEqual(['var(--vh)'])
    expect(decls(index, '#root', 'min-height', false)).toEqual(['var(--vh)'])
  })
  it('sizes .retro, .cabinet and --tube-h, with no bare 100vh left in retro.css', () => {
    expect(retro).toMatch(/\.retro\s*\{[^}]*min-height:\s*var\(--vh\)/)
    expect(retro).toMatch(
      /--tube-h:\s*min\(var\(--vh\) - var\(--safe-v\) - 16px/
    )
    expect(retro).toMatch(
      /\.cabinet\s*\{[^}]*min-height:\s*calc\(var\(--vh\) - var\(--safe-v\)\)/
    )
    expect(retro).not.toMatch(/\d+vh/)
  })
  // #467: .retro pads itself by the safe area, so every height budget inside it gives that padding back (--safe-v).
  it('--safe-v is the top + bottom safe-area inset, 0 without insets', () => {
    expect(
      decls(index, ':root', '--safe-v', false).join('').replace(/\s+/g, ' ')
    ).toBe(
      'calc( env(safe-area-inset-top, 0px) + env(safe-area-inset-bottom, 0px) )'
    )
  })
  it('.retro pads by the four insets, and the cabinet budgets subtract --safe-v (portrait min-height and both .tube widths)', () => {
    expect(retro).toMatch(
      /\.retro\s*\{[^}]*padding:\s*env\(safe-area-inset-top, 0px\) env\(safe-area-inset-right, 0px\)\s*env\(safe-area-inset-bottom, 0px\) env\(safe-area-inset-left, 0px\)/
    )
    expect(retro).toMatch(/min-height:\s*calc\(100dvh - var\(--safe-v\)\)/)
    expect(retro.match(/- var\(--plate-h\) - var\(--safe-v\)\)/g)).toHaveLength(
      2
    )
  })
  // #467: the install suggestion floats over the title: it must never resize the start screen again.
  it('the install overlay is position: fixed and nothing shrinks .start-screen for it', () => {
    expect(retro).toMatch(/\.install-banner\s*\{[^}]*position:\s*fixed/)
    expect(retro).not.toMatch(/:has\(\s*\.install-banner/)
    expect(retro).not.toMatch(/--install-bar-h/)
  })
})
