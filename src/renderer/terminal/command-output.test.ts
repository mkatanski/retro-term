import { describe, expect, it, vi } from 'vitest'
import { spanText } from './buffer-text'
import { createTestSession, type TestSession } from './testing'

const A = '\x1b]133;A\x07'
const C = '\x1b]133;C\x07'
const D = '\x1b]133;D;0\x07'
const PROMPT = `${A}% `

/** Types a command as a user does, and the shell echoes it and runs it. */
async function run(test: TestSession, name: string, output: string, { start = C, prompt = PROMPT } = {}): Promise<void> {
  await test.feed(name)
  test.session.input('\r')
  await test.feed(`\r\n${start}${output}${D}${prompt}`)
}

const outputAt = ({ session }: TestSession, line: number | null): string | null => {
  const span = session.outputSpan(line)
  return span === null ? null : spanText(session.engine.buffer.active, span)
}
const lineOf = ({ session: { engine: { buffer: { active } } } }: TestSession, text: string): number =>
  Array.from({ length: active.length }, (_, line) => active.getLine(line)?.translateToString(true)).lastIndexOf(text)
const lines = (count: number): string => Array.from({ length: count }, (_, index) => `row ${index}\r\n`).join('')

describe('INPUT-19 the output of a command', () => {
  it('goes from the row after the command to the row before the next prompt', async () => {
    const test = createTestSession(20, 6)
    await test.feed(PROMPT)
    await run(test, 'one', 'a\r\n\r\nb  \r\n')
    await run(test, 'two', 'c\r\n')
    expect([outputAt(test, lineOf(test, 'a')), outputAt(test, lineOf(test, '% one')), outputAt(test, lineOf(test, 'c'))]).toEqual(['a\n\nb', 'a\n\nb', 'c'])
    expect(outputAt(test, null), 'of the last one').toBe('c')
    expect(outputAt(test, lineOf(test, '%')), 'the line being edited is no output').toBeNull()
  })

  it('is there while the command still runs', async () => {
    const test = createTestSession(20, 6)
    await test.feed(`${PROMPT}one`)
    test.session.input('\r')
    await test.feed(`\r\n${C}a\r\nb`)
    expect(outputAt(test, null)).toBe('a\nb')
    expect(outputAt(test, lineOf(test, 'a'))).toBe('a\nb')
  })

  it('ends where the program stopped, though it left the line open', async () => {
    const test = createTestSession(20, 6)
    await test.feed(PROMPT)
    // zsh marks the open end with a sign of its own, bash goes on in the same row.
    await run(test, 'one', 'open', { prompt: `${A}%\r\n% ` })
    await run(test, 'two', 'left')
    expect([outputAt(test, lineOf(test, 'open%')), outputAt(test, null)]).toEqual(['open', 'left'])
  })

  it('follows a command and a prompt of several rows, and text that is wrapped anew', async () => {
    const test = createTestSession(20, 8)
    const prompt = `${A}\r\n~/work\r\n% `
    await test.feed(prompt)
    await run(test, 'x'.repeat(30), `${'y'.repeat(30)}\r\nz\r\n`, { prompt })
    const all = `${'y'.repeat(30)}\nz`
    expect(outputAt(test, null)).toBe(all)
    test.session.resize(12, 8)
    expect(outputAt(test, null)).toBe(all)
    test.session.resize(40, 8)
    expect(outputAt(test, null)).toBe(all)
  })

  it('is what is left of it when its beginning has left the scrollback', async () => {
    const test = createTestSession(20, 5, 20)
    await test.feed(PROMPT)
    await run(test, 'one', lines(60))
    const text = outputAt(test, null)
    expect(text?.split('\n').at(-1)).toBe('row 59')
    expect(text?.split('\n')).toHaveLength(24)
    expect(outputAt(test, 0)).toBe(text)
  })

  it('TERM-16 is what is left of it when the history gets shorter', async () => {
    const test = createTestSession(20, 6, 100)
    await test.feed(PROMPT)
    await run(test, 'one', 'gone\r\n')
    await run(test, 'two', lines(60))
    await run(test, 'three', 'c\r\n')
    test.session.setHistory(20)
    const text = outputAt(test, lineOf(test, 'row 50'))?.split('\n')
    expect(text?.at(-1)).toBe('row 59')
    expect(text?.[0]).toBe(test.session.engine.buffer.active.getLine(0)?.translateToString(true))
    expect(outputAt(test, null)).toBe('c')
    test.session.setHistory(100)
    expect(outputAt(test, 0)?.split('\n')).toEqual(text)
  })

  it('is nothing after the screen was erased, and never what an older command has printed', async () => {
    const test = createTestSession(20, 5, 20)
    await test.feed(PROMPT)
    await run(test, 'one', lines(12))
    await run(test, 'clear', '\x1b[H\x1b[2J')
    expect(outputAt(test, null)).toBeNull()
    expect(outputAt(test, 0)?.startsWith('row 0')).toBe(true)
    const small = createTestSession(20, 5, 20)
    await small.feed(PROMPT)
    await run(small, 'one', lines(60))
    await run(small, 'clear', '\x1b[H\x1b[J')
    expect(outputAt(small, null)).toBeNull()
  })

  it.each([['2J', '\x1b[H\x1b[2J'], ['J', '\x1b[H\x1b[J'], ['2J and 3J', '\x1b[2J\x1b[3J\x1b[H']])('begins where the command went on after it had cleared the screen: %s', async (_, clear) => {
    const test = createTestSession(20, 5, 20)
    await test.feed(PROMPT)
    await run(test, 'one', lines(9))
    await run(test, 'clear; two', `old\r\n${clear}${lines(7)}`)
    expect(outputAt(test, null)?.split('\n')).toEqual(Array.from({ length: 7 }, (_row, index) => `row ${index}`))
    expect(test.session.promptLines, 'it is no prompt to jump to').not.toContain(lineOf(test, 'row 0'))
    await run(test, 'three', 'c\r\n')
    expect(outputAt(test, null)).toBe('c')
    expect(outputAt(test, lineOf(test, 'row 6'))?.startsWith('row 0')).toBe(true)
  })

  it.each([['CSI M', '\x1b[2;1H\x1b[2M'], ['CSI L', '\x1b[1;4r\x1b[1;1H\x1b[3L\x1b[r'], ['CSI S', '\x1b[2;8r\x1b[3S\x1b[r'], ['CSI T', '\x1b[1;4r\x1b[3T\x1b[r']])('is none of the text above, when a program has taken the prompt away: %s', async (_, takeAway) => {
    const test = createTestSession(20, 8, 100)
    await test.feed(`old text\r\n${PROMPT}`)
    await run(test, 'one', 'out\r\n')
    await run(test, 'two', `${takeAway}\x1b[8;1H`)
    const { active } = test.session.engine.buffer
    const all = Array.from({ length: active.length }, (_row, line) => outputAt(test, line))
    expect(all.filter((text) => text?.includes('old text'))).toEqual([])
  })

  it('is nothing for a command without a word, without marks, and in a full-screen program', async () => {
    const test = createTestSession(20, 5)
    await test.feed(PROMPT)
    await run(test, 'true', '')
    expect(outputAt(test, null)).toBeNull()
    const plain = createTestSession(20, 5)
    await plain.feed('% one\r\na\r\n% ')
    expect([outputAt(plain, null), outputAt(plain, 1)]).toEqual([null, null])
    await run(test, 'one', 'a\r\n')
    await test.feed('\x1b[?1049h')
    expect(outputAt(test, null)).toBeNull()
  })

  it('of a bash that says too late when a command starts begins below its Enter', async () => {
    const test = createTestSession(20, 5, 20)
    const late = { start: '', prompt: `${C.replace('C', 'C;late=1')}${D}${PROMPT}` }
    await test.feed(PROMPT)
    await test.feed('one')
    test.session.input('\r')
    await test.feed(`\r\na\r\nb\r\n${late.prompt}`)
    expect(outputAt(test, null)).toBe('a\nb')
    await test.feed('two')
    test.session.input('\r')
    await test.feed(`\r\n${lines(60)}${late.prompt}`)
    expect(outputAt(test, null)?.split('\n')).toHaveLength(24)
  })

  it('PAL-03 is known to be there or not', async () => {
    const test = createTestSession(20, 6, 100)
    expect(test.session.hasOutput).toBe(false)
    await test.feed(PROMPT)
    await run(test, 'true', '')
    expect(test.session.hasOutput).toBe(false)
    await test.feed('one')
    test.session.input('\r')
    await test.feed(`\r\n${C}\r\n\r\n`)
    expect(test.session.hasOutput, 'blank rows so far').toBe(false)
    await test.feed('a')
    expect(test.session.hasOutput).toBe(true)
    await test.feed(`\r\n${D}${PROMPT}`)
    expect(test.session.hasOutput).toBe(true)
    await test.feed('\x1b[?1049h')
    expect(test.session.hasOutput).toBe(false)
  })

  it('NFR-09 PAL-03 looks at no more rows than the screen has to know that', async () => {
    const test = createTestSession(20, 6, 2000)
    await test.feed(PROMPT)
    test.session.input('\r')
    await test.feed(`\r\n${C}a${'\r\n'.repeat(1500)}`)
    const { active } = test.session.engine.buffer
    const looks = vi.spyOn(Object.getPrototypeOf(active) as typeof active, 'getLine')
    expect(test.session.hasOutput).toBe(true)
    expect(looks.mock.calls.length).toBeLessThan(50)
    looks.mockRestore()
  })

  it('NFR-09 is asked for in time, however many marks there are', async () => {
    const test = createTestSession(20, 5, 5000)
    await test.feed(`${A}x\r\n${C}\r\n`.repeat(3000))
    const before = performance.now()
    test.session.outputSpan(null)
    expect(performance.now() - before).toBeLessThan(50)
  })
})
