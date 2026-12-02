/**
 * #500: the loupe draws its own copy of the picture (figures, flicker, ghost...). A CSS animation starts when its
 * element is mounted, so the copy would begin at 0 (the walking figure enters from the left again) while the monitor's
 * picture is already part-way. This gives each animation in `target` the start time of the animation with the same
 * name (and the same order among those of that name) in `source`, so both are at the same moment of the same cycle.
 * The pairing is by tree order among same-named animations: if one side ever gets an element the other lacks (same
 * animation name), the indices shift and the wrong pair is synced. Animations with no counterpart are left alone.
 */
export const syncAnimations = (source: Element, target: Element): void => {
  if (typeof source.getAnimations !== 'function') return
  const nameOf = (a: Animation) =>
    (a as CSSAnimation).animationName ?? undefined
  const bySource = new Map<string, Animation[]>()
  for (const a of source.getAnimations({ subtree: true })) {
    const name = nameOf(a)
    if (!name) continue
    const list = bySource.get(name) ?? []
    list.push(a)
    bySource.set(name, list)
  }
  const used = new Map<string, number>()
  for (const a of target.getAnimations({ subtree: true })) {
    const name = nameOf(a)
    if (!name) continue
    const i = used.get(name) ?? 0
    used.set(name, i + 1)
    const from = bySource.get(name)?.[i]
    if (from && from.startTime !== null) a.startTime = from.startTime
  }
}
