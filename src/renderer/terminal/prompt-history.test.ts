import { describe, expect, it } from 'vitest'
import { MAX_PROMPTS } from './prompt-history'
import { createTestSession, rowText, type TestSession } from './testing'

const PROMPT = '\x1b]133;A\x07% '
/** What a shell with marks writes from one prompt to the next. */
const command = (name: string, output: readonly string[]): string =>
  `${name}\r\n\x1b]133;C\x07${output.map((line) => `${line}\r\n`).join('')}\x1b]133;D;0\x07${PROMPT}`
const lines = (name: string, count: number): string[] => Array.from({ length: count }, (_, index) => `${name}${index}`)

const topRow = ({ session }: TestSession): string => {
  session.sync()
  return rowText(session, 0)
}
const isAtBottom = ({ session: { engine: { buffer: { active } } } }: TestSession): boolean => active.viewportY === active.baseY

describe('prompt jumps', () => {
  it('SHELL-09 go from prompt to prompt, each on the top row, and behind the last one to the bottom', async () => {
    const test = createTestSession(20, 5)
    await test.feed(PROMPT + command('one', lines('a', 7)) + command('two', lines('b', 7)) + command('three', lines('c', 7)))
    const jump = (direction: 1 | -1): string => {
      test.session.jumpToPrompt(direction)
      return topRow(test)
    }
    expect([jump(-1), jump(-1), jump(-1), jump(-1)]).toEqual(['% three', '% two', '% one', '% one'])
    expect([jump(1), jump(1)]).toEqual(['% two', '% three'])
    expect(isAtBottom(test)).toBe(false)
    jump(1)
    expect(isAtBottom(test)).toBe(true)
    jump(1)
    expect(isAtBottom(test)).toBe(true)
  })

  it('SHELL-09 count from where the user has scrolled to', async () => {
    const test = createTestSession(20, 5)
    await test.feed(PROMPT + command('one', lines('a', 9)) + command('two', lines('b', 9)))
    test.session.scrollLines(-12)
    test.session.jumpToPrompt(1)
    expect(topRow(test)).toBe('% two')
    test.session.scrollLines(3)
    test.session.jumpToPrompt(-1)
    expect(topRow(test)).toBe('% two')
  })

  it('SHELL-09 find the prompts after the text was wrapped anew', async () => {
    const test = createTestSession(20, 5)
    await test.feed(PROMPT + command('one', ['x'.repeat(50), ...lines('a', 7)]) + command('two', lines('b', 7)))
    test.session.resize(12, 5)
    test.session.jumpToPrompt(-1)
    expect(topRow(test)).toBe('% two')
    test.session.jumpToPrompt(-1)
    expect(topRow(test)).toBe('% one')
  })

  it('SHELL-09 find the prompt below output that has no line end', async () => {
    const test = createTestSession(20, 5)
    // As zsh does it: a mark right behind the output, then the prompt on the next row.
    await test.feed(`${PROMPT}one\r\n\x1b]133;C\x07no end\x1b]133;D;0\x07\x1b]133;A\x07\r\n% `)
    test.session.input('\r')
    await test.feed(`two\r\n\x1b]133;C\x07${lines('b', 9).join('\r\n')}`)
    test.session.jumpToPrompt(-1)
    expect(topRow(test)).toBe('% two')
  })

  it('SHELL-09 find a prompt that was drawn again at the top of the screen', async () => {
    const test = createTestSession(20, 5)
    await test.feed(`${PROMPT}\x1b[H\x1b[2J% two`)
    test.session.input('\r')
    await test.feed(`\r\n\x1b]133;C\x07${lines('b', 9).join('\r\n')}`)
    test.session.jumpToPrompt(-1)
    expect(topRow(test)).toBe('% two')
  })

  it('SHELL-09 do nothing without marks, nor in the alternate screen', async () => {
    const test = createTestSession(20, 5)
    await test.feed(lines('a', 20).join('\r\n'))
    test.session.jumpToPrompt(-1)
    expect(isAtBottom(test)).toBe(true)
    const marked = createTestSession(20, 5)
    await marked.feed(`${PROMPT}${command('one', lines('a', 9))}\x1b[?1049h\x1b[H full`)
    marked.session.jumpToPrompt(-1)
    expect(topRow(marked)).toContain('full')
  })

  it('a full reset forgets the prompts', async () => {
    const test = createTestSession(20, 5)
    await test.feed(`${PROMPT}${command('one', lines('a', 9))}\x1bc${lines('b', 20).join('\r\n')}`)
    test.session.jumpToPrompt(-1)
    expect(isAtBottom(test)).toBe(true)
  })

  it('NFR-09 a program that sends nothing but marks leaves a bounded number of markers', async () => {
    const test = createTestSession(20, 5, 5000)
    let markers = 0
    const { engine } = test.session
    const register = engine.registerMarker.bind(engine)
    engine.registerMarker = (offset) => {
      const marker = register(offset)
      if (marker !== undefined) {
        markers += 1
        marker.onDispose(() => { markers -= 1 })
      }
      return marker
    }
    await test.feed('\x1b]133;A\x07'.repeat(3000))
    expect(markers).toBeLessThanOrEqual(2)
    await test.feed('\x1b]133;A\x07\r\n'.repeat(3000))
    expect(markers).toBeLessThanOrEqual(MAX_PROMPTS + 1)
  })
})
