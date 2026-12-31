import { describe, expect, it } from 'vitest'
import {
  FINAL_FOUND_PROGRESS as STAGE_FINAL_FOUND,
  OUTCOMES,
  QUOTA_MET_LINES,
  STAGES,
} from '../data/investigationNotes'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  NOTE_MAX_COUNT,
  NOTE_SCRIB_MAX_LINES,
  buildNote,
  fmtShiftEnd,
  noteDigitLevel,
  outcomeOf,
  quotaMetAtDawn,
  quotaMetLine,
  stageOf,
} from './investigationNote'
import { MEMO_INDEX } from './memoIndex'
import { msToGameTime } from './gameConfig'
import { toFullWidthDigits } from './fullWidth'
import { emptySave } from './saveData'
import type { LastShift, SaveData } from './saveData'

// This stage has a story, so its final person's progress line is given (stage/notes.ts).
const FINAL_FOUND_PROGRESS = STAGE_FINAL_FOUND!

const shift = (over: Partial<LastShift> = {}): LastShift => ({
  found: 9,
  fresh: 4,
  misreports: 1,
  durationMs: 480000,
  closing: 'dawn',
  raised: [],
  ...over,
})
const save = (over: Partial<SaveData> = {}): SaveData => ({
  ...emptySave(),
  ...over,
})
const texts = (v: ReturnType<typeof buildNote>) => v.lines.map(l => l.text)

describe('stageOf', () => {
  it('is the background on the very first night, then none until a flag rises', () => {
    expect(stageOf(save())).toBe('start')
    expect(stageOf(save({ loops: 1 }))).toBe('none')
    expect(stageOf(save({ foundTotal: 2 }))).toBe('none')
  })
  it.each([
    [{ elder1: true }, 'elder1'],
    [{ elder1: true, elder2: true }, 'elder2'],
    [{ elder1: true, elder2: true, elder3: true }, 'elder3'],
    [{ elder1: true, elder2: true, elder3: true, child: true }, 'child'],
  ])('takes the furthest flag (%j)', (flags, stage) => {
    expect(stageOf(save({ flags, loops: 3 }))).toBe(stage)
  })
})

describe('outcomeOf', () => {
  it('withdraw and ending win over the counts; fresh finds mean a new kind (new lead)', () => {
    expect(outcomeOf(shift({ closing: 'withdraw', fresh: 5 }))).toBe('withdraw')
    expect(outcomeOf(shift({ closing: 'ending' }))).toBe('ending')
    expect(outcomeOf(shift({ fresh: 1 }))).toBe('newKinds')
    expect(outcomeOf(shift({ fresh: 0, found: 7 }))).toBe('noNewKinds')
  })
})

const fw = toFullWidthDigits

describe('quota-met result line (#428)', () => {
  const after = (sh: Partial<LastShift>, loops: number) =>
    buildNote(
      { mode: 'after', save: save({ loops, foundTotal: 9 }), shift: shift(sh) },
      'ja'
    )
  it('only a dawn that found at least the quota gets the extra line', () => {
    expect(quotaMetAtDawn(shift({ found: 4 }))).toBe(true)
    expect(quotaMetAtDawn(shift({ found: 3 }))).toBe(false)
    expect(quotaMetAtDawn(shift({ found: 9, closing: 'withdraw' }))).toBe(false)
    expect(quotaMetAtDawn(shift({ found: 9, closing: 'ending' }))).toBe(false)
  })
  it('the line is added for a met dawn and absent otherwise, with nothing else changed', () => {
    const met = texts(after({ found: 4 }, 1))
    const unmet = texts(after({ found: 3 }, 1))
    expect(met).toContain(QUOTA_MET_LINES[0].ja)
    expect(met.filter(t => !QUOTA_MET_LINES.some(l => l.ja === t))).toEqual(
      unmet
    )
    for (const l of QUOTA_MET_LINES) expect(unmet).not.toContain(l.ja)
    expect(
      texts(after({ found: 9, closing: 'withdraw' }, 1)).some(t =>
        QUOTA_MET_LINES.some(l => l.ja === t)
      )
    ).toBe(false)
  })
  it('the variant follows the night number, so the nights differ and one night reads the same each time', () => {
    const seen = new Set(
      Array.from(
        { length: QUOTA_MET_LINES.length },
        (_, i) => quotaMetLine(i + 1).ja
      )
    )
    expect(seen.size).toBe(QUOTA_MET_LINES.length)
    expect(quotaMetLine(1)).toBe(quotaMetLine(1 + QUOTA_MET_LINES.length))
    expect(texts(after({ found: 5 }, 2))).toContain(QUOTA_MET_LINES[1].ja)
    expect(texts(after({ found: 5 }, 2))).toEqual(texts(after({ found: 5 }, 2)))
  })
})

describe('quota-met line on a night with no new kinds (#445)', () => {
  const after = (sh: Partial<LastShift>, loops: number) =>
    buildNote(
      { mode: 'after', save: save({ loops, foundTotal: 9 }), shift: shift(sh) },
      'ja'
    )
  const claims = QUOTA_MET_LINES.filter(l => l.claimsFind).map(l => l.ja)
  it('some lines claim a good catch, and some do not (the pool for a night with no new leads is not empty)', () => {
    expect(claims.length).toBeGreaterThan(0)
    expect(QUOTA_MET_LINES.length - claims.length).toBeGreaterThanOrEqual(3)
  })
  it('never puts a "found things well" line right after "no new leads", on any night number', () => {
    for (let night = 1; night <= 24; night++) {
      const t = texts(after({ found: 4, fresh: 0 }, night))
      expect(t, `night ${night}`).toContain(OUTCOMES.noNewKinds.lines[0].ja)
      expect(
        t.filter(x => claims.includes(x)),
        `night ${night}`
      ).toEqual([])
      expect(t.some(x => QUOTA_MET_LINES.some(l => l.ja === x))).toBe(true)
    }
  })
  it('a night with new kinds may still use them, and the choice stays fixed per night', () => {
    const seen = new Set<string>()
    for (let night = 1; night <= QUOTA_MET_LINES.length; night++)
      for (const x of texts(after({ found: 4, fresh: 2 }, night)))
        if (claims.includes(x)) seen.add(x)
    expect(seen.size).toBe(claims.length)
    expect(quotaMetLine(3, 'noNewKinds')).toBe(quotaMetLine(3, 'noNewKinds'))
  })
})

describe('fmtShiftEnd (in-game clock, not real time)', () => {
  it.each([
    ['dawn', 480000, 'ja', '０６:００まで'],
    ['dawn', 479990, 'ja', '０６:００まで'],
    ['ending', 480000, 'ja', '０６:００まで'],
    ['dawn', 480000, 'en', 'Until 06:00'],
    ['ending', 480000, 'en', 'Until 06:00'],
  ] as const)('%s %i ms (%s) -> %s', (closing, ms, lang, out) =>
    expect(fmtShiftEnd(ms, closing, lang)).toBe(out)
  )
  it.each([
    [19000, '22:19'],
    [60000, '23:00'],
    [120000, '00:00'],
    [200000, '01:20'],
    [479000, '05:59'],
  ])('a withdraw after %i real ms is at %s (msToGameTime)', (ms, clock) => {
    expect(fmtShiftEnd(ms, 'withdraw', 'ja')).toBe(`${fw(clock)}で撤収`)
    expect(fmtShiftEnd(ms, 'withdraw', 'en')).toBe(`Left at ${clock}`)
    expect(msToGameTime(ms)).toBe(clock)
  })
  it('does not touch the saved real milliseconds', () => {
    const s = shift({ closing: 'withdraw', durationMs: 200000 })
    buildNote(
      { mode: 'after', save: save({ loops: 1, lastShift: s }), shift: s },
      'ja'
    )
    expect(s.durationMs).toBe(200000)
  })
})

describe('buildNote before a shift', () => {
  it('the first night (stage start) never shows a last-night line, even if a stale lastShift exists', () => {
    const v = buildNote(
      { mode: 'before', save: save({ lastShift: shift({ fresh: 0 }) }) },
      'ja'
    )
    expect(texts(v)).toEqual(STAGES.start.lines.map(l => l.ja))
  })
  it('first play: the background, empty frames, blank last-night column, night 1', () => {
    const v = buildNote({ mode: 'before', save: save() }, 'ja')
    expect(v.night).toBe('１夜目')
    expect(v.stamps).toEqual([{ text: '捜査の経緯', big: false }])
    expect(texts(v)).toEqual(STAGES.start.lines.map(l => l.ja))
    expect(v.slots.every(s => !s.found)).toBe(true)
    expect(v.scrib).toEqual([]) // nothing to jot before an anomaly has been seen
    expect(v.slots.every(s => !s.found && s.alt === '未発見')).toBe(true) // no sketch on the first night
    expect(v.left.head).toBe('前回の夜')
    expect(v.left.rows.every(r => r.value === null)).toBe(true)
    expect(v.right.rows.map(r => r.value)).toEqual(['０', '０'])
  })
  it('later: the synopsis of the stage the save has reached, last-night numbers, night = loops + 1', () => {
    const v = buildNote(
      {
        mode: 'before',
        save: save({
          loops: 7,
          foundTotal: 143,
          foundIds: Array.from({ length: 63 }, (_, i) => `a${i}`),
          flags: { elder1: true, elder2: true },
          lastShift: shift(),
        }),
      },
      'ja'
    )
    expect(v.night).toBe('８夜目')
    expect(v.stamps[0].text).toBe('前回まで')
    expect(texts(v)).toEqual(STAGES.elder2.lines.map(l => l.ja))
    expect(v.slots.map(s => s.found)).toEqual([true, true, false, false])
    expect(v.left.rows.map(r => r.value)).toEqual(['９', '４', '１'])
    expect(v.shiftRow).toMatchObject({ label: '勤務', value: '０６:００まで' })
    expect(v.right.rows.map(r => r.value)).toEqual(['１４３', '６３'])
  })
  it('shows a count with 3 digits at most, and reports the widest count for the numbers box (#429)', () => {
    const big = (n: number, lang: 'ja' | 'en') =>
      buildNote(
        {
          mode: 'before',
          save: save({
            loops: 3,
            foundTotal: n,
            lastShift: shift({ found: n }),
          }),
        },
        lang
      )
    expect(NOTE_MAX_COUNT).toBe(999)
    expect(big(123456, 'ja').right.rows[0].value).toBe('９９９')
    expect(big(123456, 'en').right.rows[0].value).toBe('999')
    expect(big(123456, 'en').left.rows[0].value).toBe('999')
    expect(noteDigitLevel(big(7, 'ja'))).toBe(1)
    expect(noteDigitLevel(big(1234, 'ja'))).toBe(3)
    expect(noteDigitLevel(big(123456, 'en'))).toBe(3)
  })
  it('two story persons found in one night (#430): the result shows the later person only, both slots are new, and the numbers stay in the box (#429)', () => {
    const flags = { elder1: true, elder2: true }
    const v = buildNote(
      {
        mode: 'after',
        save: save({
          loops: 2,
          flags,
          foundTotal: 123456,
          foundIds: Array.from({ length: 1234 }, (_, i) => `id${i}`),
        }),
        shift: shift({
          found: 123456,
          fresh: 1234,
          raised: ['elder1', 'elder2'],
        }),
      },
      'ja'
    )
    const stage = STAGES.elder2.lines.slice(-STAGES.elder2.tail).map(l => l.ja)
    expect(texts(v).slice(-stage.length)).toEqual(stage)
    expect(texts(v).join('')).not.toContain(STAGES.elder1.lines.slice(-1)[0].ja)
    expect(v.slots.map(s => s.found)).toEqual([true, true, false, false])
    expect(v.slots.map(s => s.isNew)).toEqual([true, true, false, false])
    expect(noteDigitLevel(v)).toBe(3)
    expect(v.right.rows.map(r => r.value)).toEqual(['９９９', '９９９'])
  })
  it('adds the last-night line after a night without new kinds or a withdraw', () => {
    const base = { loops: 5, flags: { elder1: true } }
    const none = buildNote(
      {
        mode: 'before',
        save: save({ ...base, lastShift: shift({ fresh: 0 }) }),
      },
      'ja'
    )
    expect(texts(none).at(-1)).toBe('前回は、新しい手がかりがなかった。')
    const wd = buildNote(
      {
        mode: 'before',
        save: save({ ...base, lastShift: shift({ closing: 'withdraw' }) }),
      },
      'ja'
    )
    expect(texts(wd).at(-1)).toBe('前回は、お手つきが重なり席を立った。')
    const ok = buildNote(
      { mode: 'before', save: save({ ...base, lastShift: shift() }) },
      'ja'
    )
    expect(texts(ok)).toEqual(STAGES.elder1.lines.map(l => l.ja))
  })
  it('marks a frame filled in the last shift as new', () => {
    const v = buildNote(
      {
        mode: 'before',
        save: save({
          loops: 12,
          flags: { elder1: true, elder2: true, elder3: true },
          lastShift: shift({ raised: ['elder3'] }),
        }),
      },
      'ja'
    )
    expect(v.slots.map(s => s.isNew)).toEqual([false, false, true, false])
  })
  it('does not write a stage the save has not reached (no child line before the child flag)', () => {
    const v = buildNote(
      { mode: 'before', save: save({ loops: 9, flags: { elder3: true } }) },
      'ja'
    )
    expect(texts(v).join('')).not.toContain('４人目、子供を見つけた')
  })
})

describe('buildNote after a shift', () => {
  const after = (s: LastShift, sv: Partial<SaveData> = {}) =>
    buildNote(
      {
        mode: 'after',
        save: save({
          loops: 8,
          flags: { elder1: true, elder2: true },
          ...sv,
          lastShift: s,
        }),
        shift: s,
      },
      'ja'
    )
  it('new kinds: stock lines, then the kept tail of the stage, two lines at most (all one colour); night = loops', () => {
    const v = after(shift({ found: 3 })) // short of the quota: no extra line (#428)
    expect(v.night).toBe('８夜目')
    expect(v.stamps).toEqual([
      { text: '今夜の捜査', big: false },
      { text: '夜明け', big: true },
    ])
    expect(v.lines).toEqual([
      { text: '今夜も異変を報告。' },
      { text: '捜査は一歩前へ。' },
      { text: '２人目も、老人１人目と同じことを言う。' },
      { text: '人当たりがよく、こちらを気遣う。' },
    ])
    expect(v.scrib).toEqual(STAGES.elder2.scrib.map(s => s.ja))
    expect(v.left.head).toBe('今夜')
  })
  it('no progress and withdraw swap the stock lines and the scribble', () => {
    const np = after(shift({ fresh: 0 }))
    expect(texts(np)[0]).toBe('新しい手がかりはなかった。')
    expect(texts(np)).not.toContain('新しい異変は見つからず。')
    expect(np.scrib).toEqual([]) // no jotting without a basis in story.md (no leads: nothing to add)
    const wd = after(shift({ closing: 'withdraw', durationMs: 221000 }))
    expect(wd.stamps[1].text).toBe('撤収')
    expect(wd.scrib).toEqual(['今夜はここまで。'])
    expect(wd.shiftRow.value).toBe('０１:４１で撤収')
  })
  it('the first night says "tonight", not "also"; a withdraw that found nothing does not say the finds count', () => {
    const first = after(shift(), { loops: 1, flags: {} })
    expect(texts(first)[0]).toBe('今夜は異変を報告。')
    expect(texts(after(shift(), { loops: 2 }))[0]).toBe('今夜も異変を報告。')
    const none = after(shift({ closing: 'withdraw', found: 0, fresh: 0 }))
    expect(texts(none).join('')).not.toContain('見つけた分')
    const some = after(shift({ closing: 'withdraw', found: 2 }))
    expect(texts(some)).toContain('見つけた分は、捜査に加わった。')
  })
  it('the true ending has its own stock lines', () => {
    const v = after(shift({ closing: 'ending' }), {
      flags: { elder1: true, elder2: true, elder3: true, child: true },
    })
    expect(texts(v).slice(0, 2)).toEqual([
      '異変を、すべて見送った。',
      '子供は、相談窓口につながった。',
    ])
    expect(v.scrib).toEqual(['状況は、解決へ向かっている。'])
    const en = buildNote(
      {
        mode: 'after',
        save: save({ flags: { child: true } }),
        shift: shift({ closing: 'ending' }),
      },
      'en'
    )
    expect(en.scrib).toEqual(['Things are moving toward a resolution.'])
  })
  it('English mirrors the structure', () => {
    const ja = after(shift())
    const en = buildNote(
      {
        mode: 'after',
        save: save({ loops: 8, flags: { elder1: true, elder2: true } }),
        shift: shift(),
      },
      'en'
    )
    expect(en.lines).toHaveLength(ja.lines.length)
    expect(en.night).toBe('Night 8')
    expect(en.stamps[1].text).toBe('DAWN')
  })
})

describe('the longest result sheet (#520)', () => {
  const memo = [...MEMO_INDEX].find(([, m]) => m.memo)?.[0]
  const flagsOf = (
    stage: 'elder1' | 'elder2' | 'elder3' | 'child'
  ): Record<string, boolean> =>
    ({
      elder1: { elder1: true },
      elder2: { elder1: true, elder2: true },
      elder3: { elder1: true, elder2: true, elder3: true },
      child: { elder1: true, elder2: true, elder3: true, child: true },
    })[stage]
  const night = (stage: Parameters<typeof flagsOf>[0], over = {}) =>
    buildNote(
      {
        mode: 'after',
        save: save({ loops: 8, flags: flagsOf(stage) }),
        shift: shift({ fresh: 3, found: 12, memoFlag: 'food', memo, ...over }),
      },
      'ja'
    )

  it('reaches 7 lines in play (new kinds + quota met + tail + hypothesis + one-liner) only where there is no scribble', () => {
    expect(memo).toBeDefined()
    for (const stage of ['elder1', 'elder2'] as const) {
      const v = night(stage)
      expect(v.lines).toHaveLength(7)
      expect(v.scrib).toHaveLength(0)
    }
  })
  it.each(['elder3', 'child'] as const)(
    'a night with a scribble (%s) keeps the synopsis to 6 lines: the tail gives way to its last line',
    stage => {
      const v = night(stage)
      expect(v.scrib.length).toBeGreaterThan(0)
      expect(v.lines).toHaveLength(NOTE_SCRIB_MAX_LINES)
      const last = STAGES[stage].lines[STAGES[stage].lines.length - 1]
      expect(texts(v).filter(x => x === last.ja)).toHaveLength(1)
      expect(texts(v)).not.toContain(
        STAGES[stage].lines[STAGES[stage].lines.length - 2].ja
      )
    }
  )
  it.each(['elder3', 'child'] as const)(
    '%s is 6 lines in English too',
    stage => {
      const v = buildNote(
        {
          mode: 'after',
          save: save({ loops: 8, flags: flagsOf(stage) }),
          shift: shift({ fresh: 3, found: 12, memoFlag: 'food', memo }),
        },
        'en'
      )
      expect(v.lines).toHaveLength(NOTE_SCRIB_MAX_LINES)
    }
  )
  it('a withdraw and the ending are not touched: the whole tail stays', () => {
    for (const [closing, over] of [
      ['withdraw', { found: 2, fresh: 1 }],
      ['ending', { found: 5, fresh: 1 }],
    ] as const) {
      const v = night('child', { closing, ...over })
      const tail = STAGES.child.lines.slice(-2).map(l => l.ja)
      expect(texts(v)).toEqual(expect.arrayContaining(tail))
      expect(v.lines.length).toBeLessThanOrEqual(NOTE_SCRIB_MAX_LINES)
    }
  })
  it('a night that already fits keeps its whole tail, scribble or not', () => {
    // no new kinds: 1 outcome line + quota-met line + the 2-line tail + hypothesis + one-liner = 6
    const v = night('elder3', { fresh: 0 })
    expect(v.lines).toHaveLength(6)
    const tail = STAGES.elder3.lines.slice(-2).map(l => l.ja)
    expect(texts(v)).toEqual(expect.arrayContaining(tail))
  })
})

describe('the progress line of the child shift and the ending (#490 #491)', () => {
  const memo = [...MEMO_INDEX].find(([, m]) => m.memo)?.[0]
  const childFlags = { elder1: true, elder2: true, elder3: true, child: true }
  const night = (over: Partial<LastShift> = {}, lang: 'ja' | 'en' = 'ja') =>
    buildNote(
      {
        mode: 'after',
        save: save({ loops: 8, flags: childFlags }),
        shift: shift({ fresh: 3, found: 12, raised: ['child'], ...over }),
      },
      lang
    )

  it('the shift that raised the child carries the progress line; one that did not, does not', () => {
    expect(texts(night())).toContain(FINAL_FOUND_PROGRESS.ja)
    expect(texts(night({}, 'en'))).toContain(FINAL_FOUND_PROGRESS.en)
    expect(texts(night({ raised: [] }))).not.toContain(FINAL_FOUND_PROGRESS.ja)
    expect(texts(night({ raised: ['elder3'] }))).not.toContain(
      FINAL_FOUND_PROGRESS.ja
    )
  })
  it('the ending does not add it (its own progress line is the 2nd line)', () => {
    const v = night({ closing: 'ending', raised: ['child'] })
    expect(texts(v)).not.toContain(FINAL_FOUND_PROGRESS.ja)
    expect(texts(v)[1]).toBe('子供は、相談窓口につながった。')
    expect(texts(v)).toHaveLength(
      new Set(texts(v)).size // no duplicated line
    )
  })
  it('the ending sheet stays within 6 lines with the progress line second', () => {
    expect(memo).toBeDefined()
    for (const lang of ['ja', 'en'] as const) {
      const v = night(
        { closing: 'ending', found: 5, memoFlag: 'food', memo },
        lang
      )
      expect(v.scrib.length).toBeGreaterThan(0)
      expect(v.lines.length).toBeLessThanOrEqual(NOTE_SCRIB_MAX_LINES)
      expect(v.lines[1].text).toBe(OUTCOMES.ending.lines[1][lang])
    }
  })
  it('the shift that found the child leaves out the child tail, so nothing repeats the progress line', () => {
    expect(memo).toBeDefined()
    for (const lang of ['ja', 'en'] as const) {
      for (const over of [
        { memoFlag: 'food' as const, memo },
        { fresh: 0, memoFlag: 'food' as const, memo },
        { found: 2 },
      ]) {
        const v = night(over, lang)
        const t = texts(v)
        expect(t).toContain(FINAL_FOUND_PROGRESS[lang])
        for (const l of STAGES.child.lines) expect(t).not.toContain(l[lang])
        expect(v.lines.length).toBeLessThanOrEqual(NOTE_SCRIB_MAX_LINES)
      }
    }
  })
  it('a child night without the progress line (a later night) still shows the tail', () => {
    const v = night({ raised: [] })
    for (const l of STAGES.child.lines) expect(texts(v)).toContain(l.ja)
  })
  it('the child stage synopsis: 2nd line says the inquiry is already under way', () => {
    expect(STAGES.child.lines[1].ja).toBe(
      '子供の家の捜査は、すでに動いている。'
    )
    expect(STAGES.child.lines[1].en).toBe(
      'The family inquiry is already under way.'
    )
    const before = buildNote(
      { mode: 'before', save: save({ loops: 8, flags: childFlags }) },
      'ja'
    )
    expect(texts(before)[1]).toBe('子供の家の捜査は、すでに動いている。')
  })
  it('the old wording is gone from the dialogue and the note data', () => {
    const old = ['家族に話を聞こう', '家族を調べる', '家族に、何をされたのか']
    for (const f of [
      '../../stage/dialogue/closing.yaml',
      '../data/investigationNotes.ts',
    ]) {
      const body = readFileSync(resolve(__dirname, f), 'utf8')
      for (const w of old) expect(body, `${f}: ${w}`).not.toContain(w)
    }
  })
})
