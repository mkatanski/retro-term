import { describe, expect, it } from 'vitest'
import { CellFlag } from '../contracts/cell-grid'
import { characterSpan, wordSpan } from './buffer-text'
import { LONGEST_CLUSTER } from './cluster-limit'
import { createTestSession, screenText, type TestSession } from './testing'

const FAMILY = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}'
const FLAG = '\u{1f1f5}\u{1f1f1}'
const THUMB = '\u{1f44d}\u{1f3fd}'
const HEART = '\u2764\ufe0f'
const SIGNS = [FAMILY, FLAG, THUMB, HEART]
const HALVES = CellFlag.Wide | CellFlag.WideTail

const chars = ({ session: { grid } }: TestSession, row = 0): string[] => grid.chars.slice(row * grid.cols, (row + 1) * grid.cols)
/** W and t for the halves of wide signs, a dot for everything else. */
const halves = ({ session: { grid } }: TestSession, row = 0): string =>
  Array.from(grid.flags.slice(row * grid.cols, (row + 1) * grid.cols), (flags) => ((flags & HALVES) === 0 ? '.' : (flags & CellFlag.Wide) === 0 ? 't' : 'W')).join('')

describe('TEXT-08 clusters on the screen', () => {
  it.each(SIGNS)('%s takes one place of two columns, and the cursor stands behind it', async (sign) => {
    const test = createTestSession(8, 2)
    await test.frame(`a${sign}b`)
    expect(chars(test)).toEqual(['a', sign, '', 'b', '', '', '', ''])
    expect(halves(test)).toBe('.Wt.....')
    expect(test.session.cursor).toMatchObject({ col: 4, row: 0 })
  })

  it('stays whole wherever the output is cut in pieces', async () => {
    for (const sign of SIGNS) {
      const units = Array.from({ length: sign.length }, (_, index) => sign[index] ?? '')
      const test = createTestSession(8, 2)
      for (const unit of units) await test.frame(unit)
      await test.frame('b')
      expect(chars(test)).toEqual([sign, '', 'b', '', '', '', '', ''])
    }
  })

  it('a sign that grows takes the place of what is beside it, and leaves no half of that', async () => {
    const test = createTestSession(6, 2)
    await test.frame(`a漢b\r\u2764`)
    expect(chars(test).slice(0, 4)).toEqual(['\u2764', '漢', '', 'b'])
    await test.frame('\ufe0f')
    expect(chars(test).slice(0, 4)).toEqual([HEART, '', '', 'b'])
    expect(halves(test)).toBe('Wt....')
  })
})

describe('TEXT-10 the edge of the screen', () => {
  it.each(SIGNS)('%s that does not fit goes to the next row as a whole', async (sign) => {
    const test = createTestSession(5, 3)
    await test.frame(`abcd${sign}e`)
    expect(screenText(test.session)).toEqual(['abcd', `${sign} e`, ''])
    expect(halves(test, 1)).toBe('Wt...')
    test.session.selectAll()
    expect(test.session.selection.text()).toBe(`abcd${sign}e`)
  })

  it('a sign that grows in the last column moves on, at the bottom of the screen, too', async () => {
    const test = createTestSession(5, 2)
    await test.frame('one\r\nabcd\u2764')
    expect(screenText(test.session)).toEqual(['one', 'abcd\u2764'])
    await test.frame('\ufe0fx')
    expect(screenText(test.session)).toEqual(['abcd', `${HEART} x`])
    test.session.selectAll()
    expect(test.session.selection.text()).toBe(`one\nabcd${HEART}x`)
  })

  it('without line wrap nothing is left half', async () => {
    const test = createTestSession(5, 2)
    await test.frame(`\x1b[?7labcd${FAMILY}`)
    expect(chars(test)).toEqual(['a', 'b', 'c', 'd', ''])
    await test.frame(`${THUMB}${FAMILY}\u2764`)
    expect(chars(test)).toEqual(['a', 'b', 'c', 'd', '\u2764'])
    // There is no room to grow.
    await test.frame('\ufe0f\u200d\u{1f525}')
    expect(chars(test)).toEqual(['a', 'b', 'c', 'd', '\u2764'])
    await test.frame('xe\u0301')
    expect(chars(test)).toEqual(['a', 'b', 'c', 'd', 'e\u0301'])
    expect(halves(test)).toBe('.....')
    expect(screenText(test.session)[1]).toBe('')
  })

  it('in insert mode a sign that grows moves the rest of the row on, as any other does', async () => {
    const test = createTestSession(8, 2)
    await test.frame(`ab\r\x1b[4h${HEART}${FLAG}`)
    expect(chars(test)).toEqual([HEART, '', FLAG, '', 'a', 'b', '', ''])
  })
})

describe('TEXT-10 writing over and erasing half a sign', () => {
  it.each([
    ['a letter over the first half', '\x1b[1;2Hx', ['a', 'x', '', 'b', '']],
    ['a letter over the second half', '\x1b[1;3Hx', ['a', '', 'x', 'b', '']],
    ['a wide one over the second half', '\x1b[1;3H漢', ['a', '', '漢', '', '']],
    ['ECH on the first half', '\x1b[1;2H\x1b[X', ['a', '', '', 'b', '']],
    ['ECH on the second half', '\x1b[1;3H\x1b[X', ['a', '', '', 'b', '']],
    ['EL from the second half on', '\x1b[1;3H\x1b[K', ['a', '', '', '', '']],
    ['EL up to the first half', '\x1b[1;2H\x1b[1K', ['', '', '', 'b', '']],
    ['DCH of the first half', '\x1b[1;2H\x1b[P', ['a', '', 'b', '', '']],
    ['ICH between the halves', '\x1b[1;3H\x1b[@', ['a', '', '', '', 'b']],
  ])('%s', async (_, output, expected) => {
    for (const sign of SIGNS) {
      const test = createTestSession(5, 2)
      await test.frame(`a${sign}b${output}`)
      expect(chars(test)).toEqual(expected)
      expect(halves(test)).toBe(expected.map((char, col) => (char === '漢' ? 'W' : expected[col - 1] === '漢' ? 't' : '.')).join(''))
    }
  })

  it('REP writes a sign again as a whole', async () => {
    const test = createTestSession(10, 2)
    for (const sign of SIGNS) {
      await test.frame(`\x1b[2J\x1b[H${sign}\x1b[2b`)
      expect(chars(test).slice(0, 6)).toEqual([sign, '', sign, '', sign, ''])
    }
  })
})

describe('TEXT-10 one sign is one character', () => {
  it('for selecting: either half stands for it, and it is copied whole', async () => {
    const test = createTestSession(12, 2)
    await test.frame(`a ${FAMILY}${FLAG} b`)
    const { selection, engine } = test.session
    expect([2, 3, 4, 5].map((col) => { const { startCol, endCol } = characterSpan(engine.buffer.active, { line: 0, col }); return [startCol, endCol] }))
      .toEqual([[2, 4], [2, 4], [4, 6], [4, 6]])
    selection.start({ col: 3, row: 0 })
    selection.extend({ col: 3, row: 0 })
    expect(selection.text()).toBe(FAMILY)
    selection.start({ col: 5, row: 0 })
    selection.extend({ col: 3, row: 0 })
    expect(selection.text()).toBe(`${FAMILY}${FLAG}`)
    expect(wordSpan(engine.buffer.active, { line: 0, col: 5 })).toEqual({ startLine: 0, startCol: 2, endLine: 0, endCol: 6 })
  })

  it.each([[100, 'with room'], [12, 'in a full scrollback']])('for rewrapping: lines full of signs come back as they were, %i rows, %s', async (scrollback) => {
    const test = createTestSession(23, 6, scrollback)
    const signs = [...SIGNS, 'e\u0301', 'x', '漢', 'ł']
    const lines = Array.from({ length: 24 }, (_, line) => `${line}:${Array.from({ length: (line * 7) % 40 }, (__, index) => signs[(line * 5 + index * 3 + index * index) % signs.length] ?? '').join('')}`)
    await test.frame(lines.join('\r\n'))
    for (const cols of [9, 31, 6, 17, 40, 7, 23, 120]) {
      test.session.resize(cols, 6)
      test.session.selectAll()
      // The oldest line may have lost its beginning.
      const kept = test.session.selection.text().split('\n').slice(1)
      expect(kept.length, `${cols} columns`).toBeGreaterThan(0)
      expect(kept, `${cols} columns`).toEqual(lines.slice(-kept.length))
    }
  })

  it('a resize in the middle of a sign joins nothing to a stranger', async () => {
    const test = createTestSession(10, 2)
    await test.frame(`abcdefg\u{1f468}`)
    test.session.resize(4, 2)
    await test.frame('\u200d\u{1f469}')
    expect(test.session.grid.chars.filter((char) => /[a-g]./u.test(char))).toEqual([])
  })
})

describe('NFR-09 signs without an end', () => {
  it.each([
    ['marks', 'e', '\u0301'],
    ['joined emoji', '\u{1f469}', '\u200d\u{1f469}'],
    ['joiners', '\u{1f469}', '\u200d'],
    ['skin tones', '\u{1f44d}', '\u{1f3fd}'],
    ['selectors', '\u2764', '\ufe0f'],
    ['tags', '\u{1f3f4}', '\u{e0067}'],
    ['linked consonants', '\u0915', '\u094d\u0915'],
  ])('%s stay in their cell, which keeps no more than a real character has', async (_, first, more) => {
    const test = createTestSession(20, 2)
    const started = performance.now()
    await test.frame(`${first}${more.repeat(100_000)}x`)
    expect(performance.now() - started).toBeLessThan(1500)
    const cell = test.session.engine.buffer.active.getLine(0)?.getCell(0)?.getChars() ?? ''
    expect(cell.startsWith(first)).toBe(true)
    expect(cell.length).toBeLessThanOrEqual(LONGEST_CLUSTER)
    expect(cell.length).toBeGreaterThan(LONGEST_CLUSTER - 3)
    expect(cell.isWellFormed()).toBe(true)
    expect(screenText(test.session)[0]?.replaceAll(' ', '').slice(cell.length)).toBe('x')
  })

  it('the longest real ones are whole', async () => {
    const test = createTestSession(20, 2)
    const KISS = '\u{1f469}\u{1f3fb}\u200d\u2764\ufe0f\u200d\u{1f48b}\u200d\u{1f468}\u{1f3fb}'
    await test.frame(`${KISS}e${'\u0301'.repeat(40)}`)
    expect(chars(test).slice(0, 3)).toEqual([KISS, '', `e${'\u0301'.repeat(40)}`])
  })
})
