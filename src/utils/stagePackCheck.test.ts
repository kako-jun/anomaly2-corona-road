import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { stage as starterStage } from '../../starter/stage.config'
import { stage as storyStage } from '../../starter-story/stage.config'
import { notes as starterNotes } from '../../starter/notes'
import { effects as starterEffects } from '../../starter/effects'
import type { StageConfig } from '../types/stage'
import {
  formatReport,
  inspectStagePack,
  requiredShortfallMessage,
} from './stagePackCheck'

/**
 * The pack check gathers what a stage pack lacks. Each test copies the starter pack into a scratch folder, takes one
 * thing away and expects exactly that to be named, with what to add.
 */
const REPO = process.cwd()
let root = ''
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pack-'))
  mkdirSync(join(root, 'src/engine'), { recursive: true })
  cpSync(
    join(REPO, 'src/engine/anomalies.yaml'),
    join(root, 'src/engine/anomalies.yaml')
  )
  cpSync(join(REPO, 'starter'), join(root, 'mine'), { recursive: true })
})
afterEach(() => {
  // the scratch folder is left to the temp directory's own cleanup (nothing here deletes recursively)
  root = ''
})

const inspect = (stage: StageConfig = starterStage as StageConfig) =>
  inspectStagePack({
    root,
    stageDir: 'mine',
    stage,
    notes: starterNotes,
    effects: starterEffects,
  })
const messages = (list: { message: string }[]) => list.map(f => f.message)
const drop = (path: string) => rmSync(join(root, 'mine', path))

describe('the stage pack check', () => {
  it('finds nothing missing in the starter pack, and lists what it leaves out', () => {
    const report = inspect()
    expect(report.required).toEqual([])
    const areas = new Set(report.optional.map(o => o.area))
    for (const a of [
      'opening movie',
      'story',
      'voices',
      'engine effects left out',
      'notes',
    ])
      expect(areas.has(a), a).toBe(true)
  })

  it('names a missing base photo and says what to add', () => {
    drop('public/images/cam3.webp')
    expect(messages(inspect().required)).toEqual([
      expect.stringMatching(
        /^mine\/public\/images\/cam3\.webp is missing: add the base photo of camera 3 \(676x900 px, WebP\)/
      ),
    ])
  })

  it('the build stops on a missing required part with the whole list (vite build, #501 P9)', () => {
    expect(requiredShortfallMessage(inspect(), 'mine')).toBeUndefined()
    drop('public/images/cam3.webp')
    drop('public/images/cam5.webp')
    const message = requiredShortfallMessage(inspect(), 'mine') ?? ''
    expect(message).toContain('missing 2 required part(s)')
    expect(message).toContain('mine/public/images/cam3.webp')
    expect(message).toContain('mine/public/images/cam5.webp')
    expect(message).not.toContain('optional')
    const config = readFileSync(join(REPO, 'vite.config.ts'), 'utf8')
    expect(config).toContain('requiredShortfallMessage')
    expect(config).toMatch(/stagePackPlugin\(\),/)
  })

  it('the report does not say the build is what fails', () => {
    drop('public/images/cam3.webp')
    expect(formatReport(inspect(), 'mine')).not.toMatch(/build fails/)
  })

  it('names every missing required file at once, not only the first', () => {
    drop('notes.ts')
    drop('effects.css')
    drop('dialogue/chatter.yaml')
    const found = messages(inspect().required).join('\n')
    expect(found).toContain('mine/notes.ts is missing')
    expect(found).toContain('mine/effects.css is missing')
    expect(found).toContain('mine/dialogue/chatter.yaml is missing')
  })

  it('names a camera with no image anomaly', () => {
    const path = join(root, 'mine/anomalies.yaml')
    const text = readFileSync(path, 'utf8')
    const at = text.indexOf("  - id: 'ST-08-")
    writeFileSync(path, text.slice(0, at))
    const found = messages(inspect().required)
    expect(
      found.some(m =>
        /camera 8 has no produced image anomaly: add an entry with camera_id: 'CAM08'/.test(
          m
        )
      )
    ).toBe(true)
  })

  it('names a missing overlay file', () => {
    drop('overlays/cam01/sample-box.webp')
    expect(messages(inspect().required).join('\n')).toMatch(
      /ST-01-sample-box: the overlay stage\/overlays\/cam01\/sample-box\.webp is missing/
    )
  })

  it('names an anomaly short of spawn hints', () => {
    const path = join(root, 'mine/dialogue/spawn-hints.yaml')
    const text = readFileSync(path, 'utf8')
    writeFileSync(
      path,
      text.replace(
        / {2}- id: spawn-hint-ST-02-sample-figure-02[\s\S]*?(?=\n {2}- id: )/,
        ''
      )
    )
    expect(messages(inspect().required).join('\n')).toMatch(
      /ST-02-sample-figure has 1 spawn hint\(s\), 2 needed/
    )
  })

  it('reports a broken ledger as required, naming the entry', () => {
    const path = join(root, 'mine/anomalies.yaml')
    writeFileSync(
      path,
      readFileSync(path, 'utf8')
        .replace("anomaly_type: 'add_box'", '')
        .replace("anomaly_type: 'add_object'", "anomaly_type: 'nonsense'")
    )
    expect(messages(inspect().required).join('\n')).toMatch(
      /anomaly ledger|cannot be read/
    )
  })

  const edit = (file: string, change: (text: string) => string) => {
    const path = join(root, 'mine', file)
    writeFileSync(path, change(readFileSync(path, 'utf8')))
  }
  const withCamera = (width: number, height: number): StageConfig => ({
    ...(starterStage as StageConfig),
    cameras: (starterStage as StageConfig).cameras.map((c, i) =>
      i === 0 ? { ...c, width, height } : c
    ),
  })

  it('names a photo whose real size is not the one the settings give (#501 P10)', () => {
    expect(messages(inspect(withCamera(675, 900)).required)).toEqual([
      expect.stringMatching(
        /^mine\/public\/images\/cam1\.webp is 676x900 px but cameras\[0\] says 675x900: write the photo's real size in mine\/stage\.config\.ts/
      ),
    ])
  })

  it('names a photo that is not 3:4 (#501 P10)', () => {
    expect(messages(inspect(withCamera(900, 676)).required).join('\n')).toMatch(
      /cameras\[0\] says 900x676, which is not 3:4/
    )
  })

  it('names an overlay that reaches outside its photo (#501 P10)', () => {
    edit('anomalies.yaml', t =>
      t.replace("overlay_origin: '(300,420)'", "overlay_origin: '(900,420)'")
    )
    expect(messages(inspect().required)).toEqual([
      expect.stringMatching(
        /^ST-01-sample-box: overlay_origin \(900,420\) with dimensions 64x64 reaches outside the photo of camera 1 \(676x900\)/
      ),
    ])
    edit('anomalies.yaml', t =>
      t.replace("overlay_origin: '(900,420)'", "overlay_origin: '(300,860)'")
    )
    expect(messages(inspect().required).join('\n')).toMatch(/\(300,860\)/)
  })

  it('names an overlay whose real size is not the ledger dimensions (#501 P10)', () => {
    edit('anomalies.yaml', t =>
      t.replace("dimensions: '64x64'", "dimensions: '32x64'")
    )
    expect(messages(inspect().required)).toEqual([
      expect.stringMatching(
        /^ST-01-sample-box: the overlay stage\/overlays\/cam01\/sample-box\.webp is 64x64 px but dimensions says 32x64/
      ),
    ])
  })

  it('names an ending picture that is not 3:4, and passes the real one (#501 P10)', () => {
    cpSync(join(REPO, 'starter-story'), join(root, 'story'), {
      recursive: true,
    })
    const story = () =>
      inspectStagePack({
        root,
        stageDir: 'story',
        stage: storyStage as StageConfig,
        notes: starterNotes,
        effects: starterEffects,
      })
    expect(messages(story().required).filter(m => /ending/.test(m))).toEqual([])
    cpSync(
      join(REPO, 'starter/overlays/cam01/sample-box.webp'),
      join(root, 'story/public/images/ending.webp')
    )
    expect(messages(story().required).filter(m => /ending/.test(m))).toEqual([
      expect.stringMatching(
        /^story\/public\/images\/ending\.webp \(story\.final\.endingCamera\) is 64x64 px, which is not 3:4/
      ),
    ])
  })

  it('names a character list that is older than the wording, and says what to run first (#501 P10)', () => {
    edit('fonts/note-chars.txt', t => t.replace('箱', ''))
    expect(messages(inspect().required)).toEqual([
      expect.stringMatching(
        /^mine\/fonts\/note-chars\.txt is out of date: it lacks 箱 .*npm run build:note-chars` FIRST/
      ),
    ])
  })

  it('names a font that is older than the character list (#501 P10)', () => {
    edit('fonts/note-chars.txt', t => `${t}龍\n`)
    const found = messages(inspect().required)
    expect(found).toHaveLength(2)
    expect(found[0]).toMatch(
      /^mine\/public\/fonts\/note-zen-kurenaido\.woff2 has no glyph for 龍/
    )
  })

  it('names a dialogue file by the real folder and says the starter ids must be rewritten (#501 P10)', () => {
    edit('dialogue/spawn-hints.yaml', t =>
      t.replace(/anomaly: ST-01-sample-box/g, 'anomaly: MY-01')
    )
    const text = messages(inspect().required).join('\n')
    expect(text).toMatch(/mine\/dialogue\/spawn-hints\.yaml/)
    expect(text).toMatch(/mine\/anomalies\.yaml/)
    expect(text).not.toMatch(/\bstage\/(dialogue|anomalies)/)
    expect(text).toMatch(
      /rewrite mine\/dialogue\/spawn-hints\.yaml and anomaly-lines\.yaml/
    )
  })

  it('formats the report with the required part first', () => {
    drop('public/images/cam3.webp')
    const text = formatReport(inspect(), 'mine')
    expect(text.indexOf('REQUIRED')).toBeLessThan(text.indexOf('optional'))
    expect(text).toContain('[pictures]')
    expect(existsSync(join(root, 'mine'))).toBe(true)
  })
})
