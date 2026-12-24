import { describe, expect, it } from 'vitest'
import { createTestSession, screenText, type TestSession } from './testing'

const A = '\x1b]133;A\x07'
const C = '\x1b]133;C\x07'
const lines = (count: number): string => Array.from({ length: count }, (_, index) => `out${index}\r\n`).join('')

/** Clears as Cmd+K does and shows the screen, the scrollback and the cursor that are left. */
async function clear({ session, frame }: TestSession): Promise<{ screen: string[]; cursor: number[] }> {
  session.clear()
  await frame('')
  session.scrollLines(-100)
  session.sync()
  const screen = screenText(session).filter((row) => row !== '')
  return { screen, cursor: [session.cursor.col, session.cursor.row] }
}

describe('TerminalSession.clear', () => {
  it('APP-04 keeps the whole command that is being typed', async () => {
    const test = createTestSession(10, 5)
    await test.frame(`${lines(20)}% echo 12345678`)
    expect(await clear(test)).toEqual({ screen: ['% echo 123', '45678'], cursor: [5, 1] })
  })

  it('APP-04 keeps every line of a prompt', async () => {
    const test = createTestSession(20, 6)
    await test.frame(`${lines(20)}${A}~/projects main\r\n% ls`)
    expect(await clear(test)).toEqual({ screen: ['~/projects main', '% ls'], cursor: [4, 1] })
  })

  it('APP-04 leaves out a line that ended without a line feed above the prompt', async () => {
    const test = createTestSession(10, 5)
    // zsh fills up the row with blanks and starts its prompt on the next one.
    await test.frame(`${lines(9)}partial${A}${' '.repeat(10)}\r \r\x1b[J% ls`)
    expect(await clear(test)).toEqual({ screen: ['% ls'], cursor: [4, 0] })
  })

  it('APP-04 keeps the prompt that follows such a line directly, as in bash', async () => {
    const test = createTestSession(12, 5)
    await test.frame(`${lines(9)}part${A}$ ls`)
    expect(await clear(test)).toEqual({ screen: ['part$ ls'], cursor: [8, 0] })
  })

  it.each([
    ['a command has started', async ({ frame }: TestSession) => { await frame(`\r\n${C}`) }],
    ['Enter was pressed, in a shell that does not say when a command starts', async ({ session, frame }: TestSession) => {
      session.input('\r')
      await frame('\r\n')
    }],
  ])('APP-04 keeps only the last row once %s', async (_name, run) => {
    const test = createTestSession(20, 8)
    await test.frame(`${A}% make`)
    await run(test)
    await test.frame('one\r\ntwo\r\nthree')
    expect(await clear(test)).toEqual({ screen: ['three'], cursor: [5, 0] })
  })

  it('APP-04 a pasted line end does not leave the prompt', async () => {
    const test = createTestSession(20, 6)
    await test.frame(`${lines(20)}${A}~/projects\r\n% `)
    test.session.input('\x1b[200~a\rb\x1b[201~')
    await test.frame('a\r\nb')
    expect((await clear(test)).screen).toEqual(['~/projects', '% a', 'b'])
  })

  it('APP-04 keeps a prompt that Ctrl+L has moved to the top', async () => {
    const test = createTestSession(20, 6)
    await test.frame(`${lines(20)}${A}~/projects\r\n% `)
    await test.frame('\x1b[H\x1b[2J~/projects\r\n% ls')
    expect(await clear(test)).toEqual({ screen: ['~/projects', '% ls'], cursor: [4, 1] })
  })

  it('APP-04 keeps the visible part of a command longer than the screen', async () => {
    const test = createTestSession(5, 3)
    await test.frame(`${lines(9)}${A}% 3456789012345678901234567890`)
    expect((await clear(test)).screen).toEqual(['67890', '12345', '67890'])
  })

  it('waits for output that has arrived but is not parsed yet, and asks for a frame until then', async () => {
    const test = createTestSession(20, 5)
    await test.frame(lines(9))
    const parsed = test.feed(`${A}% ls`)
    test.session.clear()
    expect(test.session.pending).toBe(true)
    await parsed
    await test.frame('')
    expect(screenText(test.session)).toEqual(['% ls', '', '', '', ''])
  })
})
