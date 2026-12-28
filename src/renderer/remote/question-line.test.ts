import { CHASSIS_SIZES, FONT_SIZES } from '@shared/settings'
import { describe, expect, it } from 'vitest'
import { CHASSIS_MODES, computeLayout, smallestWindow } from '../chassis/layout'
import { CellFlag, createCellGrid } from '../contracts/cell-grid'
import { computeGridMetrics } from '../gpu/text'
import { composeQuestion, drawQuestion, holderLines } from './question-line'

const rows = [106, 80, 74, 55, 40, 30, 20]

describe('REMOTE-10, REMOTE-12 the line of the question', () => {
  it('names the server and the answers with their keys', () => {
    const line = composeQuestion('ada@harbour.example', 80)
    expect(line.text).toBe(' ada@harbour.example ASKS FOR THE MONITOR     1 ONCE   3 NO ')
    expect(line.answers.map(({ verdict, from, to }) => [verdict, line.text.slice(from, to)])).toEqual([['once', ' 1 ONCE '], ['no', ' 3 NO ']])
    expect(composeQuestion(null, 80).text).toBe(' A PROGRAM IN THIS CHANNEL ASKS FOR THE MONITOR     1 ONCE   3 NO ')
  })

  it.each(rows)('fits into %i columns with both answers and the end of the name, which says whose it is', (cols) => {
    for (const server of ['ada@harbour.example', null, `${'a'.repeat(60)}@${'very.long.'.repeat(20)}bank.example:2222`]) {
      const { text, answers } = composeQuestion(server, cols)
      expect(text.length).toBeLessThanOrEqual(cols)
      expect(answers.map(({ from, to }) => text.slice(from, to).trim())).toEqual(['1 ONCE', '3 NO'])
      if (cols >= 40 && server !== null) expect(text).toContain(server.slice(-7))
      if (cols >= 55) expect(text).toContain('ASKS')
    }
  })
})

describe('REMOTE-10 the line with ALWAYS', () => {
  const answersOf = (server: string | null, cols: number): readonly string[] => {
    const { text, answers } = composeQuestion(server, cols, true)
    expect(answers.map(({ verdict }) => verdict)).toEqual(['once', 'always', 'no'])
    return answers.map(({ from, to }) => text.slice(from, to))
  }

  it('has it between the two others, on key 2', () => {
    expect(composeQuestion('ada@harbour.example', 80, true).text).toBe(' ada@harbour.example ASKS FOR THE MONITOR     1 ONCE   2 ALWAYS   3 NO ')
    expect(answersOf('ada@harbour.example', 80)).toEqual([' 1 ONCE ', ' 2 ALWAYS ', ' 3 NO '])
  })

  it('gives up blanks, and then the numbers, before the name of the server is no name any more', () => {
    expect(composeQuestion('ada@harbour.example', 58, true).text).toBe(' ada@harbour.example ASKS  1 ONCE   2 ALWAYS   3 NO ')
    expect(composeQuestion('ada@harbour.example', 40, true).text).toBe(' …a@harbour.example 1 ONCE 2 ALWAYS 3 NO')
    expect(composeQuestion('ada@harbour.example', 29, true).text).toBe(' …bour.example ONCE ALWAYS NO')
  })

  it('has room for all three and for the end of the name in the smallest window of every form, in every text size', () => {
    const windows = CHASSIS_MODES.flatMap((mode) => CHASSIS_SIZES.map((size) => computeLayout(smallestWindow({ mode, size }), { mode, size })))
    const widths = new Set(windows.flatMap(({ screen, scale }) => FONT_SIZES.flatMap((font) => [1, 2].map((dpr) => computeGridMetrics(screen, font, dpr, scale).cols))))
    expect(Math.min(...widths)).toBeLessThan(35)
    for (const cols of widths) {
      const line = composeQuestion('somebody@a-server-with-a-long-name.example:2222', cols, true)
      expect(line.text.length, String(cols)).toBeLessThanOrEqual(cols)
      expect(answersOf('somebody@a-server-with-a-long-name.example:2222', cols).map((words) => words.replace(/[ \d]/g, ''))).toEqual(['ONCE', 'ALWAYS', 'NO'])
      expect(line.text, String(cols)).toContain('ample:2222')
    }
  })
})

describe('REMOTE-24 whose light it is', () => {
  it('names the server in one line, or in two where it is narrow, and never cuts what it says', () => {
    expect(holderLines('ada@harbour.example', 60)).toEqual(['ada@harbour.example HAS THE MONITOR'])
    expect(holderLines('ada@harbour.example', 25)).toEqual(['ada@harbour.example', 'HAS THE MONITOR'])
    expect(holderLines('somebody@far.harbour.example:2222', 25)).toEqual(['…far.harbour.example:2222', 'HAS THE MONITOR'])
    for (const cols of [25, 40, 100]) for (const line of holderLines('x'.repeat(300), cols)) expect(line.length).toBeLessThanOrEqual(cols)
  })
})

describe('REMOTE-18 it hides one row and no more', () => {
  it('and leaves every other cell as it is', () => {
    const grid = createCellGrid(80, 5)
    grid.chars.fill('x')
    const line = composeQuestion('ada@harbour.example', 80)
    drawQuestion(grid, 3, line)
    const row = (index: number): string => grid.chars.slice(index * 80, (index + 1) * 80).map((char) => char || ' ').join('')
    expect([0, 1, 2, 4].map(row)).toEqual(Array.from({ length: 4 }, () => 'x'.repeat(80)))
    expect(row(3).trimEnd()).toBe(line.text.trimEnd())
    const [once] = line.answers
    const flags = grid.flags[3 * 80 + (once?.from ?? 0)] ?? 0
    expect(flags & CellFlag.Inverse).not.toBe(0)
    expect((grid.flags[3 * 80] ?? 0) & CellFlag.Inverse).toBe(0)
    // Not freshly written: the line must not light up as it comes.
    expect(grid.changedAt[3 * 80 + 1]).toBe(Number.NEGATIVE_INFINITY)
  })
})
