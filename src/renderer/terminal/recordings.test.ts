import { describe, expect, it } from 'vitest'
import { ANSI_PALETTE } from '../contracts/ansi-palette'
import { CellFlag } from '../contracts/cell-grid'
import { paletteColor } from './palette'
import vimSession from './recordings/vim-session.json'
import { createTestSession, rowText, screenText, type TestSession } from './testing'

/** /usr/bin/vim 9 editing a 40-line file in 60 x 12, recorded through node-pty; one step per command. */
const outputOf = (label: string): string => vimSession.steps.find((step) => step.label === label)?.output ?? ''

const openVim = async (): Promise<TestSession> => {
  const test = createTestSession(vimSession.cols, vimSession.rows)
  await test.frame('% ls\r\nsample.txt\r\n% vim sample.txt\r\n')
  await test.frame(outputOf('open'))
  return test
}

const freshCells = ({ session, clock }: TestSession): number => session.grid.changedAt.filter((time) => time === clock.time).length

describe('a recorded vim session', () => {
  it('draws the file, the status line and the cursor', async () => {
    const { session } = await openVim()
    expect(screenText(session).slice(0, 3)).toEqual(['  1 line 1 of the sample', '  2 Zażółć gęślą jaźń', '  3 line 3 of the sample'])
    expect(rowText(session, 10)).toBe('sample.txt')
    expect(session.grid.flags[10 * 60]! & (CellFlag.Bold | CellFlag.Inverse)).toBe(CellFlag.Bold | CellFlag.Inverse)
    expect(session.grid.fg[2]).toBe(paletteColor(130))
    expect(session.cursor).toMatchObject({ col: 4, row: 0, visible: true })
  })

  it('asks for the mouse, application cursor keys, bracketed paste and focus reports', async () => {
    const { session, sent } = await openVim()
    expect(session.modes).toEqual({
      mouse: 'button', sgrMouse: true, bracketedPaste: true, applicationCursor: true, alternateScreen: true, focusEvents: true, keyboardFlags: 0,
    })
    expect(sent).toEqual(['\x1b[2;2R', '\x1b[3;1R', '\x1b[>0;276;0c'])
  })

  it('scrolls by three lines without marking the others as freshly written', async () => {
    const test = await openVim()
    await test.frame(outputOf('scroll'))
    expect(rowText(test.session, 0)).toBe('  4 line 4 of the sample')
    expect(rowText(test.session, 9)).toBe(' 13 line 13 of the sample')
    const { changedAt, cols } = test.session.grid
    expect([...changedAt.slice(0, 7 * cols)]).not.toContain(test.clock.time)
    expect([...changedAt.slice(7 * cols, 7 * cols + 8)]).toContain(test.clock.time)
  })

  it('edits and searches', async () => {
    const test = await openVim()
    for (const step of ['scroll', 'page', 'top', 'insert', 'search']) await test.frame(outputOf(step))
    expect(screenText(test.session).slice(0, 3)).toEqual(['  1 New line łąka', '  2 line 1 of the sample', '  3 Zażółć gęślą jaźń'])
    expect(test.session.grid.bg[1 * 60 + 18]).toBe(ANSI_PALETTE[11])
    expect(freshCells(test)).toBeGreaterThan(0)
  })

  it('TERM-05 gives back the shell screen, its modes and its cursor', async () => {
    const test = await openVim()
    await test.frame(outputOf('quit'))
    expect(screenText(test.session).slice(0, 4)).toEqual(['% ls', 'sample.txt', '% vim sample.txt', ''])
    expect(test.session.cursor).toMatchObject({ col: 0, row: 3, visible: true, blink: true })
    expect(test.session.modes).toMatchObject({ mouse: 'none', sgrMouse: false, bracketedPaste: false, applicationCursor: false, alternateScreen: false })
    expect(freshCells(test)).toBe(0)
  })
})

describe('an htop-like screen', () => {
  // The way ncurses draws htop's meters, header and selected row under TERM=xterm-256color.
  const METER = '\x1b[?1049h\x1b[22;0;0t\x1b[1;24r\x1b(B\x1b[m\x1b[4l\x1b[?7h\x1b[?1h\x1b=\x1b[?25l\x1b[H\x1b[2J'
    + '\x1b[1;3H\x1b[36m1\x1b[39m\x1b(B\x1b[0;1m[\x1b[32m||||\x1b[31m||\x1b[30m      12.5%\x1b[39m]\x1b(B\x1b[m'
    + '\x1b[3;1H\x1b[30m\x1b[42m  PID USER\x1b[K\x1b[4;1H\x1b[30m\x1b[46m  501 demo\x1b[K\x1b(B\x1b[m'
    + '\x1b[5;1H\x1b[90m  777 \x1b(B\x1b[mroot\x1b[5;12H\x1b(0qqx\x1b(B'

  it('keeps colours, attributes and erased bars apart', async () => {
    const { session, frame } = createTestSession(30, 6)
    await frame(METER)
    expect(screenText(session)).toEqual(['  1[||||||      12.5%]', '', '  PID USER', '  501 demo', '  777 root ──│', ''])
    const { fg, bg, flags } = session.grid
    expect(fg[2]).toBe(ANSI_PALETTE[6])
    expect([fg[4], flags[4]]).toEqual([ANSI_PALETTE[2], CellFlag.Bold | CellFlag.DefaultBg])
    expect(fg[8]).toBe(ANSI_PALETTE[1])
    expect([fg[2 * 30 + 29], bg[2 * 30 + 29], flags[2 * 30 + 29]]).toEqual([0, ANSI_PALETTE[2], CellFlag.DefaultFg])
    expect(bg[3 * 30]).toBe(ANSI_PALETTE[6])
    expect(fg[4 * 30 + 2]).toBe(ANSI_PALETTE[8])
    expect(session.cursor.visible).toBe(false)
  })
})
