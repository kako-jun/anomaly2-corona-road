import { existsSync, readdirSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { STAGE_DIR } from './stageDir.ts'

/**
 * The stage's public files (`stage/public/`, docs/stage-pack/stage-config.md): pictures and sounds of the stage that are served
 * as they are. They are laid over the engine's `public/` at the same root, so `stage/public/images/cam1.webp` is
 * served at the URL path /images/cam1.webp (unquoted on purpose: the unused-file test reads quoted URLs as uses).
 * Build-time helpers only (Node): `vite.config.ts` serves them in dev and copies them at build.
 */
export const STAGE_PUBLIC_DIR = `${STAGE_DIR}/public`

/** Every file under `dir`, as paths relative to it with forward slashes, sorted. A missing folder has none. */
export const listFiles = (dir: string): string[] => {
  if (!existsSync(dir)) return []
  const walk = (rel: string): string[] =>
    readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => {
      const path = rel ? `${rel}/${e.name}` : e.name
      return e.isDirectory() ? walk(path) : [path]
    })
  return walk('').sort()
}

/** Files that exist in both folders under the same path: one of them would hide the other, so the build refuses them. */
export const publicCollisions = (
  engineDir: string,
  stageDir: string
): string[] => {
  const engine = new Set(listFiles(engineDir))
  return listFiles(stageDir).filter(f => engine.has(f))
}

/** Refuses a file that is in both folders (the build, the dev server and vitest call it once at their start). */
export const assertNoPublicCollisions = (
  engineDir: string,
  stageDir: string
): void => {
  const both = publicCollisions(engineDir, stageDir)
  if (both.length > 0)
    throw new Error(
      `the same public file is in public/ and ${STAGE_PUBLIC_DIR}/: ${both.join(', ')}`
    )
}

/**
 * The file of the stage's public folder that a request path names, or undefined when there is none (the query is
 * ignored; a path that leaves the folder, a folder and a missing file all give undefined).
 */
export const stagePublicFile = (
  stageDir: string,
  url: string
): string | undefined => {
  let path: string
  try {
    path = decodeURIComponent(url.split(/[?#]/)[0])
  } catch {
    return undefined
  }
  if (!path.startsWith('/') || path.includes('\0')) return undefined
  const root = resolve(stageDir)
  const file = normalize(join(root, path))
  if (!file.startsWith(root + sep)) return undefined
  return existsSync(file) && statSync(file).isFile() ? file : undefined
}

const CONTENT_TYPES: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
}

/** The Content-Type of a stage public file, by its extension. */
export const contentTypeOf = (file: string): string =>
  CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream'

/**
 * The byte range a `Range: bytes=a-b` header asks for in a file of `size` bytes (media elements ask for ranges).
 * undefined = no header or not a single well-formed range (the whole file is sent then); 'unsatisfiable' = a
 * well-formed range that lies wholly outside the file (the answer is 416).
 */
export const byteRange = (
  header: string | undefined,
  size: number
): { start: number; end: number } | 'unsatisfiable' | undefined => {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!m || (m[1] === '' && m[2] === '')) return undefined
  if (m[1] === '') {
    // the last N bytes: none of an empty file, and "the last 0 bytes" names nothing
    const last = Number(m[2])
    if (last === 0 || size === 0) return 'unsatisfiable'
    return { start: Math.max(0, size - last), end: size - 1 }
  }
  const start = Number(m[1])
  const end = m[2] === '' ? size - 1 : Number(m[2])
  if (m[2] !== '' && start > end) return undefined
  if (start >= size) return 'unsatisfiable'
  return { start, end: Math.min(end, size - 1) }
}

/**
 * True for Vite's build warning "<url> referenced in ... didn't resolve at build time" when <url> is a stage public
 * file: the build copies it there afterwards, so the warning says nothing. Any other warning (a missing file too)
 * is false.
 */
export const isServedByStagePublic = (
  warning: string,
  stageDir: string
): boolean => {
  const url = /^\s*(\/\S+) referenced in .* didn't resolve at build time/.exec(
    warning
  )?.[1]
  return url !== undefined && stagePublicFile(stageDir, url) !== undefined
}

/** A stage icon path: a URL path of a png or webp, with plain characters only (no `$`, quote, space or `..` tricks). */
export const ICON_PATH = /^\/[\w./-]+\.(png|webp)$/

/** The icon paths that are not of that form (`icons` of the stage settings: name -> path). */
export const badIconPaths = (icons: Record<string, string>): string[] =>
  Object.entries(icons)
    .filter(([, path]) => !ICON_PATH.test(path) || path.includes('..'))
    .map(([name, path]) => `${name}: ${JSON.stringify(path)}`)

/** Refuses a malformed icon path with a message that names the setting (the build and the dev server call it once). */
export const assertIconPaths = (icons: Record<string, string>): void => {
  const bad = badIconPaths(icons)
  if (bad.length > 0)
    throw new Error(
      `stage.config.ts icons: each path must look like "/icon-192.webp" (letters, digits, _ . / - only; png or webp): ${bad.join(', ')}`
    )
}
