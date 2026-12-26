import { describe, expect, it } from 'vitest'
import { CellFlag } from '../contracts/cell-grid'
import { TerminalSession } from './terminal-session'
import { createTestSession, rowText, screenText } from './testing'

const numbers = (from: number, to: number): string => Array.from({ length: to - from + 1 }, (_, index) => from + index).join('\r\n')

describe('TerminalSession: cursor', () => {
  it.each([
    [0, 'block', true], [1, 'block', true], [2, 'block', false], [3, 'underline', true],
    [4, 'underline', false], [5, 'bar', true], [6, 'bar', false],
  ])('TERM-06 DECSCUSR %i', async (parameter, style, blink) => {
    const { session, frame } = createTestSession()
    await frame('\x1b[4 q')
    await frame(`\x1b[${parameter} q`)
    expect(session.cursor).toMatchObject({ style, blink })
  })

  it('TERM-06 hides and shows the cursor, and a reset shows it again', async () => {
    const { session, frame } = createTestSession()
    await frame('\x1b[?25l')
    expect(session.cursor.visible).toBe(false)
    await frame('\x1b[?25h')
    expect(session.cursor.visible).toBe(true)
    for (const reset of ['\x1b[!p', '\x1bc']) {
      await frame(`\x1b[?25l\x1b[6 q${reset}`)
      expect(session.cursor).toMatchObject({ visible: true, style: 'block', blink: true })
    }
  })

  it('keeps blinking after an ncurses program has restored the "normal" cursor', async () => {
    const { session, frame } = createTestSession()
    await frame('\x1b[?12l\x1b[?25h')
    expect(session.cursor.blink).toBe(true)
  })

  it('stays inside the grid while a wrap is due', async () => {
    const { session, frame } = createTestSession(5, 2)
    await frame('12345')
    expect(session.cursor).toMatchObject({ col: 4, row: 0 })
  })

  it('leaves the screen when the user scrolls away from it', async () => {
    const { session, frame } = createTestSession(10, 3)
    await frame('a\r\nb\r\nc\r\nd\r\n\x1b[A')
    session.scrollLines(-1)
    session.sync()
    expect(session.cursor).toMatchObject({ row: 2, visible: true })
    session.scrollLines(-1)
    session.sync()
    expect(session.cursor.visible).toBe(false)
  })

  it('TERM-06 becomes hollow without focus', () => {
    const { session } = createTestSession()
    session.sync()
    const { revision } = session.grid
    session.setFocused(false)
    expect(session.sync()).toBe(true)
    expect(session.cursor.focused).toBe(false)
    expect(session.grid.revision).toBe(revision + 1)
    session.setFocused(false)
    expect(session.sync()).toBe(false)
  })
})

describe('TerminalSession: modes', () => {
  it('INPUT-09 follows mouse tracking and its encoding', async () => {
    const { session, feed } = createTestSession()
    expect(session.modes).toMatchObject({ mouse: 'none', sgrMouse: false })
    for (const [mode, mouse] of [[9, 'x10'], [1000, 'normal'], [1002, 'button'], [1003, 'any']] as const) {
      await feed(`\x1b[?${mode};1006h`)
      expect(session.modes).toMatchObject({ mouse, sgrMouse: true })
      await feed(`\x1b[?${mode};1006l`)
      expect(session.modes).toMatchObject({ mouse: 'none', sgrMouse: false })
    }
  })

  it('follows bracketed paste, application cursor keys, focus events and the alternate screen', async () => {
    const { session, feed } = createTestSession()
    await feed('\x1b[?1;1004;1049;2004h')
    expect(session.modes).toEqual({
      mouse: 'none', sgrMouse: false, bracketedPaste: true, applicationCursor: true, alternateScreen: true, focusEvents: true, keyboardFlags: 0,
    })
    await feed('\x1b[?1;1004;1049;2004l')
    expect(Object.values(session.modes)).toEqual(['none', false, false, false, false, false, 0])
  })

  it('forgets all of them on a reset', async () => {
    const { session, feed } = createTestSession()
    await feed('\x1b[?1;1003;1004;1006;1049;2004h\x1bc')
    expect(Object.values(session.modes)).toEqual(['none', false, false, false, false, false, 0])
  })
})

describe('TerminalSession: TERM-08 replies', () => {
  it.each([
    ['cursor position', 'ab\x1b[6n', '\x1b[1;3R'],
    ['device attributes', '\x1b[c', '\x1b[?1;2c'],
    ['status', '\x1b[5n', '\x1b[0n'],
    ['a mode', '\x1b[?2026$p', '\x1b[?2026;2$y'],
    ['pixel mouse, which we do not have', '\x1b[?1016$p', '\x1b[?1016;0$y'],
    ['TEXT-09 clusters, which are always on', '\x1b[?2027$p', '\x1b[?2027;3$y'],
    ['TEXT-09 clusters after a program turned them off', '\x1b[?2027l\x1b[?2027$p', '\x1b[?2027;3$y'],
  ])('answers a query for %s', async (_name, query, answer) => {
    const { sent, feed } = createTestSession()
    await feed(query)
    expect(sent).toEqual([answer])
  })

  it('NFR-09 keeps nothing of a link, which nobody could open: a flood of them would fill the memory', async () => {
    const { session, frame } = createTestSession(20, 3)
    const firstMarker = session.engine.registerMarker(0)?.id ?? 0
    await frame('\x1b]8;;https://example.org\x07link\x1b]8;;\x07 text\r\n'.repeat(100))
    expect(session.engine.registerMarker(0)?.id).toBe(firstMarker + 1)
    expect(screenText(session)).toEqual(['link text', 'link text', ''])
  })

  it('answers OSC 10 and 11 with the colours of the preset, ending like the question', async () => {
    const { session, sent, feed } = createTestSession()
    await feed('\x1b]10;?\x07\x1b]11;?\x1b\\')
    expect(sent).toEqual(['\x1b]10;rgb:f5f5/c2c2/6666\x07', '\x1b]11;rgb:5f5f/2f2f/0a0a\x1b\\'])
    session.setPhosphor('ice')
    await feed('\x1b]11;?\x07')
    expect(sent[2]).toBe('\x1b]11;rgb:1212/3030/3f3f\x07')
  })

  it('answers a stacked colour query and ignores attempts to set colours', async () => {
    const { session, sent, feed } = createTestSession()
    session.setPhosphor('green')
    await feed('\x1b]10;?;?\x07')
    expect(sent).toEqual(['\x1b]10;rgb:8d8d/f7f7/a0a0\x07\x1b]11;rgb:0b0b/3a3a/1717\x07'])
    await feed('\x1b]10;#ffffff\x07\x1b]11;red\x07')
    expect(sent).toHaveLength(1)
  })

  it('NFR-09 answers nothing to clipboard, title and window queries', async () => {
    const { sent, feed } = createTestSession()
    await feed('\x1b]2;rm -rf x\x07\x1b[21t\x1b[20t\x1b[18t\x1b[14t\x1b]52;c;?\x07\x1b]52;c;cm0=\x07\x1b]5;1;?\x07\x1b]12;?\x07')
    expect(sent).toEqual([])
  })
})

describe('TerminalSession: events', () => {
  it('FX-04 reports each bell', async () => {
    const { session, feed } = createTestSession()
    let bells = 0
    const unsubscribe = session.onBell(() => { bells += 1 })
    await feed('\x07a\x07')
    expect(bells).toBe(2)
    unsubscribe()
    await feed('\x07')
    expect(bells).toBe(2)
  })

  it('TERM-09 reports titles as plain text of at most 256 characters', async () => {
    const { session, feed } = createTestSession()
    const titles: string[] = []
    session.onTitle((title) => titles.push(title))
    await feed('\x1b]0;vim łąka\x07\x1b]2;a\x01b\tcd\x07')
    await feed(`\x1b]2;${'🚀'.repeat(300)}\x07\x1b]2;\x07`)
    expect(titles).toEqual(['vim łąka', 'abcd', '🚀'.repeat(256), ''])
  })

  it('SHELL-05 reports commands and their exit codes', async () => {
    const { session, feed } = createTestSession()
    const log: string[] = []
    session.onCommandStart(() => log.push('start'))
    session.onCommandFinished((exitCode) => log.push(`exit ${exitCode}`))
    const run = (exit: string): string => `\x1b]133;A\x07% \x1b]133;B\x07cmd\r\n\x1b]133;C\x07out\r\n\x1b]133;D${exit}\x07`
    await feed(run(';0') + run(';1') + run(';130;aid=7') + run(''))
    expect(log).toEqual(['start', 'exit 0', 'start', 'exit 1', 'start', 'exit 130', 'start', 'exit 0'])
  })

  it('SCRIPT-03 knows whether the shell carries out a command', async () => {
    const { session, feed } = createTestSession()
    const told: boolean[] = []
    for (const mark of ['', 'A', 'B', 'C', 'D;0', 'A', 'D', 'C', 'A']) {
      await feed(`\x1b]133;${mark}\x07`)
      told.push(session.isCommandRunning)
    }
    expect(told).toEqual([false, false, false, true, false, false, false, true, false])
  })

  it('SHELL-05 reports nothing for a prompt at which no command ran', async () => {
    const { session, feed } = createTestSession()
    const codes: number[] = []
    session.onCommandFinished((exitCode) => codes.push(exitCode))
    await feed('\x1b]133;D;1\x07\x1b]133;A\x07\x1b]133;B\x07\r\n\x1b]133;D;130\x07\x1b]133;A\x07')
    expect(codes).toEqual([])
  })
})

describe('TerminalSession: scrollback', () => {
  it('TERM-04 keeps 10,000 lines by default', async () => {
    const session = new TerminalSession({ cols: 20, rows: 5, now: () => 0, mayFlash: () => true })
    await new Promise<void>((resolve) => { session.write(numbers(1, 12_000), resolve) })
    session.scrollLines(-20_000)
    session.sync()
    expect(rowText(session, 0)).toBe('1996')
  })

  it('TERM-04 holds a scrolled view still while output arrives, until the user types', async () => {
    const { session, sent, frame } = createTestSession(20, 5)
    await frame(numbers(1, 50))
    session.scrollLines(-10)
    await frame('')
    expect(rowText(session, 0)).toBe('36')
    await frame(`\r\n${numbers(51, 80)}`)
    expect(rowText(session, 0)).toBe('36')
    session.input('x')
    session.sync()
    expect(rowText(session, 4)).toBe('80')
    expect(sent).toEqual(['x'])
  })

  it('returns to the bottom on request, and does not for replies the user did not type', async () => {
    const { session, sent, frame } = createTestSession(20, 5)
    await frame(numbers(1, 50))
    session.scrollLines(-10)
    await frame('\x1b[6n')
    expect(sent).toHaveLength(1)
    expect(rowText(session, 0)).toBe('36')
    session.scrollToBottom()
    session.sync()
    expect(rowText(session, 0)).toBe('46')
  })

  it('clear keeps only the prompt line', async () => {
    const { session, frame } = createTestSession(20, 5)
    await frame(`${numbers(1, 50)}\r\n% ls`)
    session.clear()
    expect(await frame('')).toBe(true)
    expect(screenText(session)).toEqual(['% ls', '', '', '', ''])
    expect(session.cursor).toMatchObject({ col: 4, row: 0 })
    session.scrollLines(-10)
    session.sync()
    expect(rowText(session, 0)).toBe('% ls')
  })

  it('clear leaves a full-screen program alone', async () => {
    const { session, frame } = createTestSession(20, 3)
    await frame('\x1b[?1049h\x1b[Hvim\r\n~\r\n:q')
    session.clear()
    await frame('')
    expect(screenText(session)).toEqual(['vim', '~', ':q'])
  })
})

describe('TerminalSession: TERM-11 resize', () => {
  it('replaces the grid, rewraps long lines and shows them at once without a flash', async () => {
    const { session, frame } = createTestSession(10, 4)
    await frame('abcdefghijKLMNO\r\n% ')
    const before = session.grid
    session.resize(20, 4)
    expect(session.grid).not.toBe(before)
    expect(session.grid.revision).toBeGreaterThan(before.revision)
    expect(session.grid.cols * session.grid.rows).toBe(80)
    expect(screenText(session)).toEqual(['abcdefghijKLMNO', '%', '', ''])
    expect(Math.max(...session.grid.changedAt)).toBe(Number.NEGATIVE_INFINITY)
    expect(session.sync()).toBe(true)
    expect(session.sync()).toBe(false)
  })

  it('does not rewrap the alternate screen', async () => {
    const { session, frame } = createTestSession(10, 3)
    await frame('\x1b[?1049h\x1b[Habcdefghij')
    session.resize(5, 3)
    expect(screenText(session)).toEqual(['abcde', '', ''])
  })

  it('keeps the same grid when the size is the same, and accepts any size', () => {
    const { session } = createTestSession(10, 4)
    const { grid } = session
    session.resize(10, 4)
    expect(session.grid).toBe(grid)
    session.resize(0, 0)
    expect([session.grid.cols, session.grid.rows]).toEqual([2, 1])
    session.resize(7.9, 3.2)
    expect([session.grid.cols, session.grid.rows]).toEqual([7, 3])
  })

  it('loses no line when the size changes during output', async () => {
    const { session, feed } = createTestSession(80, 24, 10_000)
    const parsed: Promise<void>[] = []
    for (let step = 0; step < 20; step += 1) {
      parsed.push(feed(`${numbers(step * 100 + 1, step * 100 + 100)}\r\n`))
      session.resize(30 + ((step * 13) % 50), 5 + ((step * 7) % 30))
      await parsed[step - 1]
      session.sync()
    }
    await Promise.all(parsed)
    session.selectAll()
    expect(session.selection.text()).toBe(numbers(1, 2000).replaceAll('\r', ''))
  })
})

describe('TerminalSession: INPUT-11 focus reports', () => {
  it('sends them only while the application asks', async () => {
    const { session, sent, feed } = createTestSession()
    session.setFocused(false)
    session.setFocused(true)
    expect(sent).toEqual([])
    await feed('\x1b[?1004h')
    session.setFocused(false)
    session.setFocused(false)
    session.setFocused(true)
    expect(sent).toEqual(['\x1b[O', '\x1b[I'])
    await feed('\x1b[?1004l')
    session.setFocused(false)
    expect(sent).toHaveLength(2)
  })
})

describe('TerminalSession: INPUT-03 text in composition', () => {
  const UNDERLINED = CellFlag.Underline | CellFlag.DefaultFg | CellFlag.DefaultBg

  it('is drawn underlined at the cursor, which moves behind it, and never enters the buffer', async () => {
    const { session, sent, frame } = createTestSession(12, 3)
    await frame('% x\x1b[D')
    session.setPreedit('日本g')
    expect(session.sync()).toBe(true)
    expect(rowText(session, 0)).toBe('% 日 本 g')
    expect(session.grid.chars.slice(2, 7)).toEqual(['日', '', '本', '', 'g'])
    expect([...session.grid.flags.slice(2, 7)]).toEqual([
      UNDERLINED | CellFlag.Wide, UNDERLINED | CellFlag.WideTail, UNDERLINED | CellFlag.Wide, UNDERLINED | CellFlag.WideTail, UNDERLINED,
    ])
    expect(session.cursor).toMatchObject({ col: 7, row: 0 })
    session.setPreedit('')
    expect(session.sync()).toBe(true)
    expect(rowText(session, 0)).toBe('% x')
    expect(session.cursor.col).toBe(2)
    expect(sent).toEqual([])
  })

  it('continues on the next row and stops at the end of the screen', async () => {
    const { session, frame } = createTestSession(5, 2)
    await frame('\r\nabc')
    session.setPreedit('´é日xyz')
    session.sync()
    expect(screenText(session)).toEqual(['', 'abc´é'])
    await frame('\x1b[H1234')
    session.sync()
    expect(session.grid.chars).toEqual(['1', '2', '3', '4', '´', 'é', '日', '', 'x', 'y'])
  })

  it('brings a scrolled view back to the cursor', async () => {
    const { session, frame } = createTestSession(5, 2)
    await frame('a\r\nb\r\nc\r\nd')
    session.scrollLines(-2)
    session.setPreedit('´')
    session.sync()
    expect(screenText(session)).toEqual(['c', 'd´'])
  })
})
