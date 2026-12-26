import { describe, expect, it } from 'vitest'
import { createTestSession, type TestSession } from './testing'

const LEFT = '\x1b[D'
const RIGHT = '\x1b[C'
const move = (steps: number): string => `\x1b[1337;${steps < 0 ? 0 : 1};${Math.abs(steps)}~`

/** A shell that has printed its prompt and a command; `options` are those of the mark before or behind the prompt. */
async function shell(command: string, { before = '', behind = '', prompt = '% ', cols = 20, first = '' } = {}): Promise<TestSession> {
  const test = createTestSession(cols, 8)
  await test.feed(`${first}\x1b]133;A${before}\x07${prompt}\x1b]133;B${behind}\x07${command}`)
  return test
}
const click = (test: TestSession, col: number, row: number): string => {
  const before = test.sent.length
  test.session.clickCommand({ col, row })
  return test.sent.slice(before).join('')
}
const ZSH = { behind: ';retro_term_move=1' }
const BASH = { before: ';cl=line' }

describe('INPUT-16 a click into the command that is being typed', () => {
  it('moves the cursor by as many characters as there are between', async () => {
    const test = await shell('git commit\x1b[3D', ZSH)
    expect([click(test, 2, 0), click(test, 9, 0), click(test, 11, 0)]).toEqual([move(-7), '', move(2)])
    const bash = await shell('git commit\x1b[3D', BASH)
    expect([click(bash, 2, 0), click(bash, 9, 0), click(bash, 11, 0)]).toEqual([LEFT.repeat(7), '', RIGHT.repeat(2)])
  })

  it('counts Polish letters, wide ones and emoji as the shell does', async () => {
    // Columns: zażółć 2 to 7, 日本 9 to 12, the emoji 14 and 15, x 17.
    const command = 'zażółć 日本 👍 x'
    const test = await shell(command, ZSH)
    expect(click(test, 4, 0)).toBe(move(-11))
    expect([click(test, 11, 0), click(test, 12, 0)], 'both halves are one character').toEqual([move(-5), move(-5)])
    // A mark, a joiner and a tone are characters of their own for zsh; an arrow key goes over a mark and a joiner in one go.
    const clusters = 'e\u0301 👍🏽 x'
    expect(click(await shell(clusters, ZSH), 2, 0)).toBe(move(-7))
    expect(click(await shell(clusters, BASH), 2, 0)).toBe(LEFT.repeat(6))
  })

  it('goes across the rows of a wrapped command', async () => {
    // Two rows of 10 columns: "% abcdefgh" and "ij klm".
    for (const [options, expected] of [[ZSH, move(-11)], [BASH, LEFT.repeat(11)]] as const) {
      const test = await shell('abcdefghij klm', { ...options, cols: 10 })
      expect(click(test, 5, 0)).toBe(expected)
      expect(click(test, 9, 1), 'behind its end').toBe('')
    }
    // A wide letter that did not fit has left a cell at the end of the row.
    const wide = await shell('abcdefg日x', { ...ZSH, cols: 10 })
    expect(click(wide, 8, 0)).toBe(move(-3))
    expect(click(wide, 9, 0)).toBe(move(-2))
  })

  it('goes from line to line where the shell can, with one character for each end of a line', async () => {
    const lines = 'for a b\r\ndo c\r\ndone'
    const zsh = await shell(lines, ZSH)
    expect(click(zsh, 2, 1)).toBe(move(-7))
    expect(click(zsh, 15, 1), 'the end of that line').toBe(move(-5))
    expect(click(zsh, 6, 0)).toBe(move(-13))
    expect(click(await shell(lines, { before: ';cl=m' }), 2, 1)).toBe(LEFT.repeat(7))
    for (const cl of ['line', 'v', 'w']) expect(click(await shell(lines, { before: `;cl=${cl}` }), 2, 1), cl).toBe('')
  })

  it('leaves the shell alone on output, on the rows of the prompt above, and below the command', async () => {
    const test = await shell('ls', { ...ZSH, first: 'output\r\n', prompt: '~/work\r\n% ' })
    expect([click(test, 1, 0), click(test, 1, 1), click(test, 1, 3)]).toEqual(['', '', ''])
    expect(click(test, 0, 2), 'on the prompt itself it goes to the beginning').toBe(move(-2))
  })

  it('needs a word from the shell, and a prompt that nobody has answered', async () => {
    expect(click(await shell('ls -l'), 2, 0)).toBe('')
    const test = await shell('ls -l', ZSH)
    test.session.input('\r')
    expect(click(test, 2, 0)).toBe('')
    const other = await shell('ls -l', BASH)
    await other.feed('\r\n\x1b]133;C\x07')
    expect(click(other, 2, 0)).toBe('')
    const full = await shell('ls -l', ZSH)
    await full.feed('\x1b[?1049h')
    expect(click(full, 2, 0)).toBe('')
  })

  it('sends the arrows as the shell has asked for them', async () => {
    const test = await shell('ls -l\x1b[?1h', BASH)
    expect(click(test, 5, 0)).toBe('\x1bOD'.repeat(2))
  })

  it('finds a prompt that was drawn again at the top, and a line that a list has pushed down', async () => {
    const top = await shell('ls -l', { ...ZSH, first: 'a\r\nb\r\n' })
    await top.feed('\x1b[H\x1b[2J% ls -l')
    expect(click(top, 2, 0)).toBe(move(-5))
    const test = createTestSession(20, 8)
    await test.feed('\x1b]133;A;cl=line\x07% ')
    test.session.input('l')
    await test.feed('ls m\r\nmake  mail\r\n% ls m')
    expect(click(test, 0, 2), 'no further than its beginning').toBe(LEFT.repeat(4))
    expect(click(test, 3, 1), 'the list is no command').toBe('')
  })
})

describe('INPUT-17 a click never changes the command', () => {
  it('goes no further than its end where arrows do it', async () => {
    const test = await shell('git commit\x1b[4D', BASH)
    expect(click(test, 18, 0)).toBe(RIGHT.repeat(4))
    const blank = await shell('git \x1b[2D', BASH)
    expect(click(blank, 18, 0), 'a blank at the end counts').toBe(RIGHT.repeat(2))
  })
})

describe('NFR-09 a click far above the cursor', () => {
  it('sends no flood of arrow keys: further than a screen of characters it does nothing', async () => {
    const test = createTestSession(20, 5, 2000)
    await test.feed(`\x1b]133;A;cl=m\x07${'x'.repeat(20 * 1000)}`)
    test.session.scrollLines(-1000)
    expect(click(test, 0, 0)).toBe('')
    test.session.scrollToBottom()
    expect(click(test, 0, 3)).toBe(LEFT.repeat(40))
  })
})

describe('INPUT-18 a shell that wants the clicks gets them', () => {
  it.each([['1', 'rows of the screen', '\x1b[<0;5;4M'], ['2', 'rows from its prompt', '\x1b[<0;5;2M']])('click_events=%s: %s', async (events, _, expected) => {
    const test = await shell('ls', { before: `;click_events=${events}`, first: 'a\r\nb\r\n', prompt: '~/work\r\n% ' })
    expect(click(test, 4, 3)).toBe(expected)
    expect(click(test, 4, 1), 'not one on output').toBe('')
    expect(click(test, 4, 6), 'but one on a list below').not.toBe('')
  })

  it('takes no other number for an answer', async () => {
    for (const events of ['0', '3', '']) expect(click(await shell('ls', { before: `;click_events=${events}` }), 2, 0)).toBe('')
  })
})
