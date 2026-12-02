// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { syncAnimations } from './syncAnimations'

const anim = (animationName: string, startTime: number | null) =>
  ({ animationName, startTime }) as unknown as Animation
const el = (list: Animation[]) =>
  ({ getAnimations: () => list }) as unknown as Element

describe('syncAnimations (#500)', () => {
  it('copies start times by name, in order among the same name', () => {
    const t = [anim('a', 1), anim('a', 2), anim('b', 3)]
    const s = [anim('a', 100), anim('a', 200), anim('b', 300)]
    syncAnimations(el(s), el(t))
    expect(t.map(x => x.startTime)).toEqual([100, 200, 300])
  })
  it('leaves animations with no counterpart alone', () => {
    const t = [anim('x', 5), anim('a', 6)]
    syncAnimations(el([anim('a', 9)]), el(t))
    expect(t.map(x => x.startTime)).toEqual([5, 9])
  })
  it('reads the animations of the whole subtree on both sides', () => {
    const calls: unknown[] = []
    const spy = (list: Animation[]) =>
      ({
        getAnimations: (o: unknown) => {
          calls.push(o)
          return list
        },
      }) as unknown as Element
    syncAnimations(spy([]), spy([]))
    expect(calls).toEqual([{ subtree: true }, { subtree: true }])
  })
  it('does nothing without the Web Animations API', () => {
    expect(() => syncAnimations({} as Element, {} as Element)).not.toThrow()
  })
})
