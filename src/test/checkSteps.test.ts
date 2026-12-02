import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import { CHECK_STEPS, stepsFor } from '../utils/checkSteps'
import { STAGE_BOUND_TESTS } from './stageBoundTests'
import { existsSync } from 'node:fs'

/**
 * CI runs `npm run check` (#501 P9): this pins that nothing CI used to run was dropped on the way. The commands below
 * are the whole of ci.yml's inspections before the one-command form (the lint, the checks, the test, the selftest, the
 * two monitor frame checks, the note fonts and the build).
 */
const CI_BEFORE_P9 = [
  'npm run lint',
  'npm run check:fullwidth',
  'npm run check:spawn-hints',
  'npm run check:dialogue-counts',
  'npm test',
  'uv run --script scripts/composite-polygon.py --selftest',
  'uv run --script scripts/bezel-frame.py check',
  'uv run --script scripts/bezel-frame.py overlays',
  'npm run check:note-fonts',
  'npm run build',
]
const packageScripts = JSON.parse(readFileSync('package.json', 'utf8'))
  .scripts as Record<string, string>

/** What a step runs, with an npm script resolved to its command (one level). */
const commandOf = (cmd: readonly string[]): string => {
  const text = cmd.join(' ')
  const m = /^npm run (\S+)$/.exec(text)
  return m ? (packageScripts[m[1]] ?? text) : text
}
const runs = CHECK_STEPS.flatMap(s => [s.cmd.join(' '), commandOf(s.cmd)])

describe('npm run check is every inspection', () => {
  it('CI calls npm run check and no inspection of its own', () => {
    const ci = parseYaml(readFileSync('.github/workflows/ci.yml', 'utf8')) as {
      jobs: Record<string, { steps: { run?: string }[] }>
    }
    const commands = Object.values(ci.jobs).flatMap(j =>
      j.steps.flatMap(s => (s.run ? [s.run] : []))
    )
    // `npm ci` and the uv install are set-up; the one inspection is `npm run check`
    expect(commands).toEqual(['npm ci', 'npm run check'])
  })

  it.each(CI_BEFORE_P9)('still runs: %s', command => {
    const resolved = (c: string) => {
      const m = /^npm run (\S+)$/.exec(c)
      return m ? (packageScripts[m[1]] ?? c) : c
    }
    expect(
      runs.some(r => r === command || r === resolved(command)),
      `${command} is not in CHECK_STEPS`
    ).toBe(true)
  })

  it('every step is an npm script that exists', () => {
    for (const s of CHECK_STEPS) {
      if (s.cmd[0] === 'npm' && s.cmd[1] === 'run')
        expect(packageScripts[s.cmd[2]], s.id).toBeDefined()
    }
    expect(new Set(CHECK_STEPS.map(s => s.id)).size).toBe(CHECK_STEPS.length)
  })

  it("runs every test on Corona Road's own pack and only the stage-independent ones on another", () => {
    const ids = (dir: string, engine = false) =>
      stepsFor(dir, engine).map(s => s.id)
    expect(ids('stage')).toContain('test')
    expect(ids('stage')).toContain('test-starter')
    expect(ids('stage')).toContain('test-starter-story')
    expect(ids('stage')).not.toContain('test-engine')
    for (const other of [ids('starter'), ids('stage', true)]) {
      expect(other).toContain('test-engine')
      expect(other).not.toContain('test')
    }
    // the stage pack's own list comes first for every pack
    expect(ids('starter')[0]).toBe('stage-pack')
  })

  it('lists only test files that exist (the stage-bound tests)', () => {
    expect(STAGE_BOUND_TESTS.filter(f => !existsSync(f))).toEqual([])
    expect(new Set(STAGE_BOUND_TESTS).size).toBe(STAGE_BOUND_TESTS.length)
  })
})
