/**
 * The directory of the stage pack the engine reads (#501 P9): `stage/` unless the environment variable `STAGE_DIR`
 * names another one (`STAGE_DIR=starter npm run build`). It is a folder directly under the repository root, because the
 * pack's own files import the engine's types as `../src/types/...`.
 *
 * Node only (the build, the scripts and the tests read it). The game in the browser never does: it reaches the pack
 * through the `@stage/` alias that vite.config.ts points at this folder (tsconfig.json points it at `stage/`, the
 * default, for the type check).
 *
 * The paths a pack writes about itself keep the logical name `stage/` whatever the folder is called (an overlay is
 * `stage/overlays/cam01/x.webp` in the ledger, a message says `stage/anomalies.yaml`): it is the name of the role, as
 * `public/` is, not of the folder. Only where a file is actually read does this folder come in.
 *
 * NOTE: scripts/*.mjs import this file via Node's type stripping. Use only erasable TypeScript here.
 */
export const DEFAULT_STAGE_DIR = 'stage'

export const parseStageDir = (value: string | undefined): string => {
  const dir = (value ?? '').trim().replace(/\/+$/, '') || DEFAULT_STAGE_DIR
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(dir))
    throw new Error(
      `STAGE_DIR "${dir}": must be one folder name directly under the repository root (letters, digits, "." "_" "-"; e.g. starter)`
    )
  return dir
}

/** The stage pack folder (relative to the repository root). */
export const STAGE_DIR = parseStageDir(process.env.STAGE_DIR)

/**
 * Says where a file is by the pack's real folder in a message that names it by the logical `stage/` (#501 P10): an error
 * about `stage/dialogue/spawn-hints.yaml` in a pack called `my-game` reads `my-game/dialogue/spawn-hints.yaml`. Only the
 * names of the pack's own files change; a path written in the ledger (`stage/overlays/...`, `stage/public/...`) stays
 * as the ledger has it, because that is the text the author has to match.
 */
export const inPackFolder = (message: string, stageDir: string): string =>
  stageDir === DEFAULT_STAGE_DIR
    ? message
    : message.replaceAll(
        /\bstage\/(dialogue\/|anomalies\.yaml|effects\.ts|notes\.ts|stage\.config\.ts)/g,
        (_, file: string) => `${stageDir}/${file}`
      )
