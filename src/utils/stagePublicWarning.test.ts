import { resolve } from 'node:path'
import { resolveConfig, type InlineConfig } from 'vite'
import { describe, expect, it, vi } from 'vitest'

// The wiring in vite.config.ts: the logger Vite resolves (the one its CSS plugin warns through) drops the warning
// for a url() of a stage public file, and still follows logLevel.
const load = (inline: InlineConfig = {}) =>
  resolveConfig(
    { configFile: resolve(__dirname, '../../vite.config.ts'), ...inline },
    'build'
  )

const unresolved = (url: string) =>
  `\n${url} referenced in ${url} didn't resolve at build time, it will remain unchanged to be resolved at runtime`

describe('vite.config.ts: the logger of the build', () => {
  it('drops only the unresolved-url warning of a stage public file', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { logger } = await load()

    logger.warnOnce(unresolved('/fonts/note-yomogi.woff2'))
    expect(warn).not.toHaveBeenCalled()

    logger.warnOnce(unresolved('/fonts/missing.woff2'))
    logger.warnOnce('another warning')
    expect(warn).toHaveBeenCalledTimes(2)
    expect(warn.mock.calls[0][0]).toContain('/fonts/missing.woff2')
    expect(warn.mock.calls[1][0]).toContain('another warning')
  }, 30_000)

  it('keeps logLevel: nothing is warned at "error"', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { logger } = await load({ logLevel: 'error' })

    logger.warnOnce('another warning')
    logger.warn('a plain warning')
    expect(warn).not.toHaveBeenCalled()
  }, 30_000)
})
