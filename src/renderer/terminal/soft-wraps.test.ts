import { describe, expect, it } from 'vitest'
import { SoftWraps } from './soft-wraps'
import { createTestSession } from './testing'

const EL = '\x1b[K'
const ERASED = '\x1b[9999X'
/** What zsh sends when the sixth letter of a typed line goes to the next row. */
const WRAPPED = `12345 \r${EL}6\r`

describe('SoftWraps', () => {
  it.each([
    ['a character that has just wrapped', `ab\r${EL}`, `ab\r${ERASED}`],
    ['the explicit form of the parameter', 'ab\r\x1b[0K', 'ab\r\x1b[09999X'],
    ['a coloured character', `\x1b[1;32mb\x1b[0m\r${EL}`, `\x1b[1;32mb\x1b[0m\r${ERASED}`],
    ['several of them', `a\r${EL}b\r${EL}`, `a\r${ERASED}b\r${ERASED}`],
  ])('replaces the erasure after %s', (_name, data, expected) => {
    expect(new SoftWraps().keep(data)).toBe(expected)
  })

  it.each([
    ['at the start of the output', `\r${EL}`],
    ['after a line end', `ab\r\n\r${EL}`],
    ['after going back over the edge', `b\b \b\r${EL}${EL}`],
    ['after a cursor movement', `b\x1b[1B\r${EL}`],
    ['with no return before it: the line may be full', `ab${EL}`],
    ['of the start of a line or of all of it', 'a\r\x1b[1Ka\r\x1b[2K'],
    ['after a window title', `\x1b]0;title\x07\r${EL}`],
  ])('leaves an erasure alone %s', (_name, data) => {
    expect(new SoftWraps().keep(data)).toBe(data)
  })

  it('gives the same result wherever the output is cut', () => {
    const data = `\x1b[1;32mlong\x1b[0m\r${EL}g\b\r${EL}x\r\x1b[0K`
    const whole = new SoftWraps().keep(data)
    for (let first = 0; first <= data.length; first += 1) {
      for (let second = first; second <= data.length; second += 1) {
        const wraps = new SoftWraps()
        const pieces = [data.slice(0, first), data.slice(first, second), data.slice(second)]
        expect(pieces.map((piece) => wraps.keep(piece)).join('')).toBe(whole)
      }
    }
  })
})

describe('TerminalSession: lines typed at a zsh prompt', () => {
  const lineAt = (session: ReturnType<typeof createTestSession>['session'], row: number): string => {
    session.selection.line({ row, col: 0 })
    return session.selection.text()
  }

  it('INPUT-05 a typed line that wraps is one line', async () => {
    const { session, frame } = createTestSession(5, 4)
    await frame(WRAPPED)
    expect(lineAt(session, 0)).toBe('123456')
    expect(lineAt(session, 1)).toBe('123456')
  })

  it('TERM-11 a typed line rewraps with the window once it has been run', async () => {
    const { session, frame } = createTestSession(5, 4)
    await frame(`${WRAPPED}\r\r\n`)
    session.resize(10, 4)
    expect(session.grid.chars.slice(0, 7).join('')).toBe('123456')
  })

  it('INPUT-05 output below a line that was shortened to one row stays separate', async () => {
    const { session, frame } = createTestSession(5, 4)
    // Two characters are deleted, then zsh runs the command and goes down without a line feed.
    await frame(`${WRAPPED}6\b \b\r${EL}${EL}\x1b[A\x1b[4C\b \x1b[1B\rout`)
    expect(lineAt(session, 1)).toBe('out')
  })
})
