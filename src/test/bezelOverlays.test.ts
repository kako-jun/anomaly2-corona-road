// @vitest-environment node
// The frame rule of `scripts/bezel-frame.py overlays` (#457): touching the frame is fine, more than 50% hidden is not.
// The script runs on a throwaway pack: its own copy, the real retro.css, a blank photo and made-up overlays.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const root = process.cwd()
const hasUv = spawnSync('uv', ['--version']).status === 0
const W = 675
const H = 900
const dirs: string[] = []

/** Uncompressed 32-bit TGA, top-left origin: the pixels `solid` picks are opaque. */
const overlay = (
  width: number,
  height: number,
  solid: (x: number, y: number) => boolean
) => {
  const head = Buffer.alloc(18)
  head[2] = 2
  head.writeUInt16LE(width, 12)
  head.writeUInt16LE(height, 14)
  head[16] = 32
  head[17] = 0x28
  const body = Buffer.alloc(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (solid(x, y)) body[(y * width + x) * 4 + 3] = 255
  return Buffer.concat([head, body])
}

/**
 * One anomaly at (0, top): columns 0..hidden-1 lie under the left band of the frame, `visible` columns from x = 300 show.
 * `extra` adds one more hidden pixel.
 */
const run = (o: {
  hidden: number
  visible: number
  rows: number
  extra?: boolean
  note?: string
}) => {
  const dir = mkdtempSync(join(tmpdir(), 'bezel-overlays-'))
  dirs.push(dir)
  for (const file of [
    'scripts/bezel-frame.py',
    'scripts/stage_dir.py',
    'src/styles/retro.css',
  ]) {
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    cpSync(join(root, file), join(dir, file))
  }
  mkdirSync(join(dir, 'stage'))
  writeFileSync(
    join(dir, 'stage/photo.ppm'),
    Buffer.concat([
      Buffer.from(`P6\n${W} ${H}\n255\n`),
      Buffer.alloc(W * H * 3),
    ])
  )
  writeFileSync(
    join(dir, 'stage/overlay.tga'),
    overlay(
      300 + o.visible,
      o.rows,
      (x, y) =>
        x < o.hidden || x >= 300 || (!!o.extra && x === o.hidden && y === 0)
    )
  )
  writeFileSync(
    join(dir, 'stage/anomalies.yaml'),
    JSON.stringify({
      anomalies: [
        {
          id: 'XX-01',
          base_photo: 'stage/photo.ppm',
          overlay: 'stage/overlay.tga',
          overlay_origin: '0, 300',
          note: o.note ?? '',
        },
      ],
    })
  )
  const r = spawnSync(
    'uv',
    ['run', '--script', join(dir, 'scripts/bezel-frame.py'), 'overlays'],
    { encoding: 'utf8', env: { ...process.env, STAGE_DIR: 'stage' } }
  )
  return { status: r.status, out: r.stdout + r.stderr }
}

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe.skipIf(!hasUv)('bezel-frame.py overlays: hidden share', () => {
  it('accepts an overlay that is exactly 50% under the frame', () => {
    const r = run({ hidden: 10, visible: 10, rows: 100 })
    expect(r.out).toContain('most hidden: XX-01 50.0%')
    expect(r.status, r.out).toBe(0)
  }, 120_000)

  it('rejects an overlay one pixel over 50%', () => {
    const r = run({ hidden: 10, visible: 10, rows: 100, extra: true })
    expect(r.out).toContain('XX-01: 50.02% hidden')
    expect(r.status, r.out).toBe(1)
  }, 120_000)

  // bbox 310 x 500 px is over 1/8 of the photo
  it('rejects a large-area overlay over 50%, whatever its note says', () => {
    const r = run({ hidden: 11, visible: 9, rows: 500, note: '大面積' })
    expect(r.out).toContain('XX-01: 55.00% hidden')
    expect(r.status, r.out).toBe(1)
  }, 120_000)

  it('asks nothing extra of a large-area overlay at 50%', () => {
    const r = run({ hidden: 10, visible: 10, rows: 500 })
    expect(r.status, r.out).toBe(0)
  }, 120_000)
})
