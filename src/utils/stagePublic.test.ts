import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  assertIconPaths,
  assertNoPublicCollisions,
  badIconPaths,
  byteRange,
  contentTypeOf,
  isServedByStagePublic,
  listFiles,
  publicCollisions,
  stagePublicFile,
} from './stagePublic'

const dir = mkdtempSync(join(tmpdir(), 'stage-public-'))
const engine = join(dir, 'public')
const stage = join(dir, 'stage/public')
const put = (root: string, path: string) => {
  mkdirSync(join(root, path, '..'), { recursive: true })
  writeFileSync(join(root, path), path)
}
put(engine, 'ui/knob.webp')
put(engine, 'audio/ui-paper-a.ogg')
put(stage, 'images/cam1.webp')
put(stage, 'images/feed-flicker/cam1.webp')
put(stage, 'audio/cr-sh-04.ogg')
put(dir, 'secret.txt')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('listFiles', () => {
  it('lists every file below the folder with forward slashes, sorted; a missing folder has none', () => {
    expect(listFiles(stage)).toEqual([
      'audio/cr-sh-04.ogg',
      'images/cam1.webp',
      'images/feed-flicker/cam1.webp',
    ])
    expect(listFiles(join(dir, 'nope'))).toEqual([])
  })
})

describe('publicCollisions', () => {
  it('is empty while the two folders share only folder names', () => {
    expect(publicCollisions(engine, stage)).toEqual([])
  })
  it('names a file that is in both folders, and the start-up check refuses it by name', () => {
    expect(() => assertNoPublicCollisions(engine, stage)).not.toThrow()
    put(stage, 'ui/knob.webp')
    expect(publicCollisions(engine, stage)).toEqual(['ui/knob.webp'])
    expect(() => assertNoPublicCollisions(engine, stage)).toThrow(
      /the same public file is in public\/ and stage\/public\/: ui\/knob\.webp/
    )
    rmSync(join(stage, 'ui'), { recursive: true })
  })
})

describe('stagePublicFile', () => {
  it('finds a file by its URL path, ignoring the query', () => {
    expect(stagePublicFile(stage, '/images/cam1.webp')).toBe(
      join(stage, 'images/cam1.webp')
    )
    expect(stagePublicFile(stage, '/images/feed-flicker/cam1.webp?v=1')).toBe(
      join(stage, 'images/feed-flicker/cam1.webp')
    )
  })
  it.each([
    ['the root', '/'],
    ['a folder', '/images'],
    ['a missing file', '/images/cam9.webp'],
    ['a file of the engine', '/ui/knob.webp'],
    ['a path that leaves the folder', '/../../secret.txt'],
    ['an encoded path that leaves the folder', '/%2e%2e/%2e%2e/secret.txt'],
    ['a broken escape', '/images/%E0%A4%A.webp'],
    ['a path without a leading slash', 'images/cam1.webp'],
  ])('gives nothing for %s', (_, url) => {
    expect(stagePublicFile(stage, url)).toBeUndefined()
  })
})

describe('contentTypeOf', () => {
  it('knows the kinds a stage serves and falls back for the rest', () => {
    expect(contentTypeOf('a/cam1.webp')).toBe('image/webp')
    expect(contentTypeOf('a/voice.OGG')).toBe('audio/ogg')
    expect(contentTypeOf('a/voice.m4a')).toBe('audio/mp4')
    expect(contentTypeOf('a/unknown.bin')).toBe('application/octet-stream')
  })
})

describe('byteRange', () => {
  it.each([
    ['bytes=0-99', { start: 0, end: 99 }],
    ['bytes=100-', { start: 100, end: 999 }],
    ['bytes=-100', { start: 900, end: 999 }],
    ['bytes=990-2000', { start: 990, end: 999 }],
  ])('%s of 1000 bytes', (header, range) => {
    expect(byteRange(header, 1000)).toEqual(range)
  })
  it.each([
    undefined,
    '',
    'bytes=-',
    'bytes=5-2',
    'items=0-1',
    'bytes=0-1,5-9',
  ])(
    'sends the whole file for %s (no header, or not one well-formed range)',
    header => {
      expect(byteRange(header, 1000)).toBeUndefined()
    }
  )
  it.each(['bytes=1000-', 'bytes=1000-1005', 'bytes=5000-', 'bytes=-0'])(
    '%s of 1000 bytes cannot be satisfied (416)',
    header => {
      expect(byteRange(header, 1000)).toBe('unsatisfiable')
    }
  )
  it('no range of an empty file can be satisfied', () => {
    expect(byteRange('bytes=0-', 0)).toBe('unsatisfiable')
    expect(byteRange('bytes=-5', 0)).toBe('unsatisfiable')
  })
})

describe('icon paths', () => {
  const ok = {
    a: '/icon-192.webp',
    b: '/apple-touch-icon.png',
    c: '/x/y_z.png',
  }
  it('accepts plain png / webp URL paths', () => {
    expect(badIconPaths(ok)).toEqual([])
    expect(() => assertIconPaths(ok)).not.toThrow()
  })
  it.each([
    'icon.webp',
    '/icon.svg',
    '/a$&b.png',
    '/a$1.png',
    '/a b.png',
    '/a"b.png',
    '/../x.png',
    '/a/../b.png',
    '/icon.png?x',
    '',
  ])('refuses %j with a message naming the setting', path => {
    expect(badIconPaths({ k: path })).toHaveLength(1)
    expect(() => assertIconPaths({ k: path })).toThrow(/icons.*k:/)
  })
})

describe('isServedByStagePublic (the build warning that is silenced)', () => {
  const warning = (url: string) =>
    `\n${url} referenced in ${url} didn't resolve at build time, it will remain unchanged to be resolved at runtime`

  it('is true only for a url() of a file the stage public folder has', () => {
    const font = '/fonts/note-yomogi.woff2'
    expect(isServedByStagePublic(warning(font), 'stage/public')).toBe(true)
    expect(
      isServedByStagePublic(warning('/fonts/missing.woff2'), 'stage/public')
    ).toBe(false)
    expect(
      isServedByStagePublic(`another warning about ${font}`, 'stage/public')
    ).toBe(false)
  })
})
