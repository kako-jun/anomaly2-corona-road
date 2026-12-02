/**
 * Recorder for the characterization ("trace") tests of #501 P7: the split of useGameState / Cabinet / useSubtitle must
 * not change behaviour, so these tests write down, in order, every `Math.random` call, timer, save read / write and
 * whatever the test adds itself, and compare the list with the one made by the code before the split.
 *
 * The committed snapshot holds a hash and the head of each list. `TRACE_OUT=<dir>` also writes the whole list to a
 * file, to find the first differing line when a hash changes.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { vi } from 'vitest'

/** mulberry32: a small seeded generator, so a run is the same every time. */
export const seeded = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const hashOf = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 16)

export const createTrace = () => {
  const lines: string[] = []
  const log = (line: string) => void lines.push(line)
  return {
    lines,
    log,
    /**
     * Record from now on. Call after `vi.useFakeTimers()` (the fake timers are wrapped) and undo with the returned
     * function before `vi.useRealTimers()`.
     */
    install(seed: number): () => void {
      const rng = seeded(seed)
      const random = vi.spyOn(Math, 'random').mockImplementation(() => {
        const v = rng()
        log(`random ${v.toFixed(6)}`)
        return v
      })
      const get = Storage.prototype.getItem
      const set = Storage.prototype.setItem
      const remove = Storage.prototype.removeItem
      Storage.prototype.getItem = function (key: string) {
        log(`read ${key}`)
        return get.call(this, key)
      }
      Storage.prototype.setItem = function (key: string, value: string) {
        log(`write ${key} ${value}`)
        set.call(this, key, value)
      }
      Storage.prototype.removeItem = function (key: string) {
        log(`remove ${key}`)
        remove.call(this, key)
      }
      const real = {
        setTimeout: window.setTimeout,
        clearTimeout: window.clearTimeout,
        setInterval: window.setInterval,
        clearInterval: window.clearInterval,
      }
      // Timer ids differ between runs of the whole file, so a timer is named by its order and delay.
      const names = new Map<unknown, string>()
      let seq = 0
      const make =
        (kind: 'timeout' | 'interval') =>
        (fn: () => void, ms?: number): number => {
          seq += 1
          const name = `${kind}#${seq} ${ms ?? 0}ms`
          log(`set ${name}`)
          const start = kind === 'timeout' ? real.setTimeout : real.setInterval
          const id = start(() => {
            log(`fire ${name}`)
            fn()
          }, ms)
          names.set(id, name)
          return id as unknown as number
        }
      const drop =
        (clear: (id: number | undefined) => void) => (id?: number) => {
          const name = names.get(id)
          if (name !== undefined) log(`clear ${name}`)
          clear(id)
        }
      window.setTimeout = make('timeout') as unknown as typeof setTimeout
      window.setInterval = make('interval') as unknown as typeof setInterval
      window.clearTimeout = drop(
        real.clearTimeout
      ) as unknown as typeof clearTimeout
      window.clearInterval = drop(
        real.clearInterval
      ) as unknown as typeof clearInterval
      return () => {
        random.mockRestore()
        Storage.prototype.getItem = get
        Storage.prototype.setItem = set
        Storage.prototype.removeItem = remove
        Object.assign(window, real)
      }
    },
    /** What the snapshot keeps; with `TRACE_OUT` the whole list is written as `<name>.trace`. */
    summary(name: string, head = 30) {
      const text = lines.join('\n')
      const dir = process.env.TRACE_OUT
      if (dir) {
        mkdirSync(dir, { recursive: true })
        writeFileSync(join(dir, `${name}.trace`), `${text}\n`)
      }
      return {
        lines: lines.length,
        sha256: hashOf(text),
        head: lines.slice(0, head).map(l => l.slice(0, 160)),
      }
    },
  }
}
