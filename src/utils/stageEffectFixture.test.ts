import { describe, expect, it, vi } from 'vitest'

// The registration point end to end (#501 P4): a stage adds ONE non-image anomaly of its own (a CSS-only screen effect,
// CR-UI-99) to its ledger and registers it in stage/effects.ts. The build hands it to the game, the draw may pick it,
// it runs as a monitor effect (written on `.retro` as data-fx, so a rule in stage/effects.css draws it) and a report
// clears it. Without the registration the build refuses the entry.
const FIXTURE_ENTRY = `
  - id: 'CR-UI-99'
    status: 'produced'
    kind: 'non_image'
    category: 'surreal'
    anomaly_type: 'ui_corruption'
    detail: 'fixture: the cabinet face turns oldphoto'
    memo:
      ja: 'テスト'
      en: 'test'
`
const fixture = vi.hoisted(() => ({ register: true }))

vi.mock('node:fs', async importOriginal => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    readFileSync: ((p: never, ...rest: never[]) => {
      const text = (actual.readFileSync as (...a: unknown[]) => unknown)(
        p,
        ...rest
      )
      // the stage's ledger with the fixture entry added at the end of its `anomalies` list
      return String(p).endsWith('stage/anomalies.yaml')
        ? String(text).replace(
            /\nengine_overrides:/,
            `${FIXTURE_ENTRY}\nengine_overrides:`
          )
        : text
    }) as typeof actual.readFileSync,
  }
})

vi.mock('@stage/effects', async importOriginal => {
  const actual = await importOriginal<typeof import('@stage/effects')>()
  return {
    get effects() {
      return fixture.register
        ? {
            ...actual.effects,
            monitor: {
              'CR-UI-99': { what: 'the cabinet face turns oldphoto (fixture)' },
            },
          }
        : actual.effects
    },
  }
})

type Hook = {
  load: (this: { addWatchFile: (p: string) => void }, id: string) => unknown
}
const loadNonImage = async () => {
  const config = (await import('../../vite.config')).default as {
    plugins: unknown[]
  }
  const p = (config.plugins.flat(Infinity) as { name?: string }[]).find(
    x => x?.name === 'non-image-ledger'
  ) as unknown as Hook
  const out = p.load.call(
    { addWatchFile: vi.fn() },
    '\0virtual:non-image-anomalies'
  ) as string
  return JSON.parse(out.replace('export default ', '')) as {
    id: string
    anomalyType: string
  }[]
}

describe("a stage's own non-image anomaly through the registration point (fixture)", () => {
  it('is built, drawn, runs as a monitor effect and is cleared by a report', async () => {
    fixture.register = true
    vi.resetModules()
    const entries = await loadNonImage()
    const entry = entries.find(e => e.id === 'CR-UI-99')
    expect(entry?.anomalyType).toBe('ui_corruption')
    // the stage's own entries come before the engine's, as in the single ledger
    expect(entries.findIndex(e => e.id === 'CR-UI-99')).toBeLessThan(
      entries.findIndex(e => e.id.startsWith('RT-'))
    )
    const { hasNonImageEffect } = await import('./nonImageEffects')
    const { pickNonImageEntry, createNonImageAnomaly } = await import(
      './anomalyData'
    )
    const { runningMonitorEffects, fxAttribute } = await import(
      './monitorEffects'
    )
    const ni = entries as unknown as Parameters<typeof pickNonImageEntry>[0]
    const own = ni.find(e => e.id === 'CR-UI-99')!
    expect(hasNonImageEffect(own)).toBe(true)
    const picked = pickNonImageEntry([own], [3], new Set(), () => 0.5)
    expect(picked?.entry.id).toBe('CR-UI-99')
    const anomaly = createNonImageAnomaly(own, picked!.cameraId)
    expect(anomaly.scope).toBe('monitor')
    expect(fxAttribute(runningMonitorEffects([anomaly]))).toBe('CR-UI-99')
    expect(runningMonitorEffects([{ ...anomaly, detectedAt: 1 }]).size).toBe(0)
  })

  it('without the registration the build refuses the produced entry', async () => {
    fixture.register = false
    vi.resetModules()
    await expect(loadNonImage()).rejects.toThrow(
      /"CR-UI-99": produced non-image anomaly with no effect; register it in stage\/effects\.ts/
    )
  })
})
