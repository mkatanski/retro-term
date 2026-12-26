import { describe, expect, it } from 'vitest'
import { linkNumber } from './osc-links'
import { createTestSession, screenText, type TestSession } from './testing'

const count = (from: number, to: number): string => Array.from({ length: to - from + 1 }, (_, index) => `${from + index}\r\n`).join('')

/** All rows there are, without the empty ones at the end. */
function allText({ session }: TestSession): string[] {
  const { active } = session.engine.buffer
  const rows = Array.from({ length: active.length }, (_, line) => active.getLine(line)?.translateToString(true) ?? 'no line')
  while (rows.at(-1) === '') rows.pop()
  return rows
}

const numbers = (from: number, to: number): string[] => count(from, to).trimEnd().split('\r\n')

describe('TERM-16 the length of the history', () => {
  it('more keeps what is there and goes on collecting', async () => {
    const test = createTestSession(20, 5, 10)
    await test.frame(count(1, 100))
    test.session.setHistory(1_000)
    test.session.sync()
    expect(allText(test)).toEqual(numbers(87, 100))
    expect(screenText(test.session)).toEqual(['97', '98', '99', '100', ''])
    await test.frame(count(101, 400))
    expect(allText(test)).toEqual(numbers(87, 400))
  })

  it('less drops the oldest rows and nothing else', async () => {
    const test = createTestSession(20, 5, 100)
    await test.frame(count(1, 200))
    test.session.setHistory(10)
    test.session.sync()
    expect(allText(test)).toEqual(numbers(187, 200))
    expect(screenText(test.session)).toEqual(['197', '198', '199', '200', ''])
    await test.frame(count(201, 300))
    expect(allText(test)).toEqual(numbers(287, 300))
  })

  it('a view that is scrolled up stays at its text, and comes to the oldest where that is gone', async () => {
    const test = createTestSession(20, 5, 100)
    await test.frame(count(1, 200))
    test.session.scrollLines(-20)
    test.session.sync()
    expect(screenText(test.session)[0]).toBe('177')
    test.session.setHistory(50)
    expect(test.session.sync()).toBe(false)
    expect(screenText(test.session)[0]).toBe('177')
    test.session.setHistory(10)
    expect(test.session.sync()).toBe(true)
    expect(screenText(test.session)[0]).toBe('187')
    // It is still held there while there is output.
    await test.frame(count(201, 203))
    expect(screenText(test.session)[0]).toBe('190')
    test.session.setHistory(100)
    await test.frame(count(204, 220))
    expect(screenText(test.session)[0]).toBe('190')
  })

  it('a program that is drawing notices nothing', async () => {
    // Scroll region, tab stops of its own, a saved cursor, and a cursor that waits behind a full row.
    const start = `${count(1, 60)}\x1b[2J\x1b[3g\x1b[1;4H\x1bH\x1b[1;11H\x1bH\x1b[2;4r\x1b[1;1Htop\x1b[5;1Hbottom\x1b[3;7H\x1b7\x1b[4;1H${'x'.repeat(20)}`
    const end = `y\r\nz\r\n\x1b8!\r\ta\tb`
    for (const [begin, finish] of [['', ''], ['\x1b[?1049h', '\x1b[?1049l']] as const) {
      const [plain, changed] = [createTestSession(20, 5, 50), createTestSession(20, 5, 50)]
      for (const test of [plain, changed]) await test.frame(begin + start)
      for (const lines of [10, 200, 1]) changed.session.setHistory(lines)
      for (const test of [plain, changed]) await test.frame(end)
      expect(screenText(changed.session)).toEqual(screenText(plain.session))
      expect(changed.session.cursor).toEqual(plain.session.cursor)
      for (const test of [plain, changed]) await test.frame(finish + 'w')
      expect(screenText(changed.session)).toEqual(screenText(plain.session))
    }
  })

  it('SHELL-09 finds the prompts that are left', async () => {
    const test = createTestSession(20, 5, 100)
    for (let command = 1; command <= 10; command += 1) await test.frame(`\x1b]133;A\x07$ ${command}\x1b]133;C\x07\r\n${count(1, 9)}`)
    // The first row that is left is that of the eighth prompt.
    test.session.setHistory(26)
    const visited: string[] = []
    for (let jump = 0; jump < 5; jump += 1) {
      test.session.jumpToPrompt(-1)
      test.session.sync()
      visited.push(screenText(test.session)[0] ?? '')
    }
    expect(visited).toEqual(['$ 10', '$ 9', '$ 8', '$ 8', '$ 8'])
  })

  it('INPUT-05 the selection stays with its text and ends with it', async () => {
    const test = createTestSession(20, 5, 100)
    await test.frame(count(1, 200))
    test.session.scrollLines(-20)
    test.session.sync()
    test.session.selection.line({ row: 1, col: 0 })
    test.session.setHistory(1_000)
    test.session.setHistory(30)
    test.session.sync()
    expect(test.session.selection.text()).toBe('178')
    test.session.setHistory(5)
    test.session.sync()
    expect(test.session.selection.isEmpty).toBe(true)
  })

  it('LINK-01 a link goes on leading where it did', async () => {
    const test = createTestSession(20, 5, 100)
    await test.frame(`${count(1, 50)}\x1b]8;;https://example.com/\x07here\x1b]8;;\x07`)
    const linkAt = (): string | undefined => {
      const { active } = test.session.engine.buffer
      const cell = active.getLine(active.baseY + 4)?.getCell(0)
      return cell === undefined ? undefined : test.session.links.get(linkNumber(cell))?.target
    }
    expect(linkAt()).toBe('https://example.com/')
    test.session.setHistory(10)
    test.session.sync()
    expect(linkAt()).toBe('https://example.com/')
  })
})
