import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ENGINE_EFFECTS } from '../engine/effects'
import { listFiles } from './stagePublic'

// The build (the ledger and dialogue plugins of vite.config.ts) against the stage's effect material (#501 P4):
//  - the engine ships no voice, so a stage that defines none builds, and those anomalies are not in the game;
//  - a file the effect registry names and that is not there fails the build.
const world = vi.hoisted(() => ({
  /** The stage defines the voices that moved from the engine (ledger entries and registrations). */
  voiceEntries: true,
  voiceRegistrations: true,
  /** File paths ending with one of these do not exist. */
  hidden: [] as string[],
}))
const MOVED = ['RT-SND-06', 'RT-SND-07', 'RT-SND-12']
/** A test that loads the build (vite.config.ts) is slow, and slower still when the whole suite runs in parallel. */
const BUILD_TIMEOUT = 30_000

vi.mock('node:fs', async importOriginal => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    existsSync: ((p: never) =>
      world.hidden.some(end => String(p).includes(end))
        ? false
        : actual.existsSync(p)) as typeof actual.existsSync,
    readFileSync: ((p: never, ...rest: never[]) => {
      const text = (actual.readFileSync as (...a: unknown[]) => unknown)(
        p,
        ...rest
      )
      // the stage's ledger without its `engine_insertions` (the last key of the file)
      if (world.voiceEntries || !String(p).endsWith('stage/anomalies.yaml'))
        return text
      const at = String(text).indexOf('\nengine_insertions:')
      if (at < 0) throw new Error('fixture: no engine_insertions to take away')
      return String(text).slice(0, at + 1)
    }) as typeof actual.readFileSync,
  }
})

vi.mock('@stage/effects', async importOriginal => {
  const actual = await importOriginal<typeof import('@stage/effects')>()
  return {
    get effects() {
      if (world.voiceRegistrations) return actual.effects
      return {
        ...actual.effects,
        sound: Object.fromEntries(
          Object.entries(actual.effects.sound ?? {}).filter(
            ([id]) => !MOVED.includes(id)
          )
        ),
      }
    },
  }
})

type Hook = {
  load: (this: { addWatchFile: (p: string) => void }, id: string) => unknown
}
const load = async (plugin: string, id: string) => {
  const config = (await import('../../vite.config')).default as {
    plugins: unknown[]
  }
  const p = (config.plugins.flat(Infinity) as { name?: string }[]).find(
    x => x?.name === plugin
  ) as unknown as Hook
  const out = p.load.call({ addWatchFile: vi.fn() }, `\0${id}`) as string
  return JSON.parse(out.replace('export default ', '')) as unknown
}
const nonImageIds = async () =>
  (
    (await load('non-image-ledger', 'virtual:non-image-anomalies')) as {
      id: string
    }[]
  ).map(e => e.id)

const reset = () => {
  world.voiceEntries = true
  world.voiceRegistrations = true
  world.hidden = []
  vi.resetModules()
}
afterEach(reset)

describe('the voices are the stage material, none of them the engine (#501)', () => {
  it('the engine holds no voice effect, no voice file and no reference to one', () => {
    expect(
      Object.values(ENGINE_EFFECTS.sound).filter(s => 'voice' in s)
    ).toEqual([])
    const root = process.cwd()
    // every source file the engine ships (tests may name the stage's ids)
    const sources = listFiles(join(root, 'src')).filter(
      f => !/\.test\.tsx?$/.test(f) && !f.startsWith('test/')
    )
    expect(sources).toContain('engine/anomalies.yaml')
    expect(
      sources.filter(f =>
        /rt-snd-(06|07|12)/i.test(readFileSync(join(root, 'src', f), 'utf8'))
      )
    ).toEqual([])
    expect(
      listFiles(join(root, 'public')).filter(f => /rt-snd/i.test(f))
    ).toEqual([])
  })

  it(
    'a stage that defines no such voice (no entry, no registration, no file) builds, and the draw does not have them',
    async () => {
      const all = await nonImageIds()
      expect(all).toEqual(expect.arrayContaining(MOVED))
      reset()
      world.voiceEntries = false
      world.voiceRegistrations = false
      world.hidden = MOVED.map(id => `/audio/${id.toLowerCase()}.`)
      expect(await nonImageIds()).toEqual(all.filter(id => !MOVED.includes(id)))
      await expect(
        load('anomaly-ledger', 'virtual:anomalies')
      ).resolves.toBeDefined()
      await expect(
        load('dialogue-ledger', 'virtual:dialogue')
      ).resolves.toBeDefined()
      const { VOICE_IDS } = await import('./voiceSounds')
      expect([...VOICE_IDS]).toEqual(['CR-SH-04', 'CR-SH-06'])
      const { hasSoundEffect } = await import('./nonImageEffects')
      expect(MOVED.filter(hasSoundEffect)).toEqual([])
    },
    BUILD_TIMEOUT
  )

  it(
    'an entry left without its registration fails the build, although its id starts with RT-',
    async () => {
      world.voiceRegistrations = false
      await expect(nonImageIds()).rejects.toThrow(
        /"RT-SND-06": produced non-image anomaly with no effect/
      )
    },
    BUILD_TIMEOUT
  )

  it(
    'a registration left without its entry fails the build',
    async () => {
      world.voiceEntries = false
      await expect(nonImageIds()).rejects.toThrow(
        /effect "RT-SND-06" \(sound\): no non-image entry/
      )
    },
    BUILD_TIMEOUT
  )
})

describe('a file the effect registry names must exist, or the build fails (#501 P4)', () => {
  it.each([
    '/audio/rt-snd-06.ogg',
    '/audio/rt-snd-12.m4a',
    '/audio/cr-sh-04.ogg',
    '/images/feed-fig01.webp',
    '/images/feed-flicker/cam8.webp',
  ])(
    '%s',
    async file => {
      world.hidden = [file]
      await expect(nonImageIds()).rejects.toThrow(
        new RegExp(`file not found in stage/public/ or public/: ${file}$`)
      )
    },
    BUILD_TIMEOUT
  )
})
