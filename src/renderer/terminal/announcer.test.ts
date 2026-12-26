// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createAnnouncer, type Announcer } from './announcer'
import { createTestSession, type TestSession } from './testing'

const PROMPT = '\x1b]133;D;0\x07\x1b]133;A\x07% '
const START = '\x1b]133;C\x07'

let element: HTMLElement
let announcer: Announcer
let test: TestSession
/** Seconds. */
let time: number

/** Messages since the last call; one array of lines for each. */
function heard(): string[][] {
  const messages = [...element.children].map((message) => [...message.children].map((line) => line.textContent))
  element.replaceChildren()
  return messages
}

/** Output, and enough time for the next message. */
async function print(data: string): Promise<string[][]> {
  await test.feed(data)
  time += 60
  announcer.update(time)
  return heard()
}

function open(cols = 40, rows = 6, scrollback = 200): void {
  test = createTestSession(cols, rows, scrollback)
  announcer.attach(test.session)
}

const count = (from: number, to: number): string => Array.from({ length: to - from + 1 }, (_, index) => `line ${from + index}\r\n`).join('')

beforeEach(() => {
  element = document.createElement('div')
  announcer = createAnnouncer(element)
  time = 1
  open()
})

describe('A11Y-05 what a screen reader hears', () => {
  it('is finished lines, in order and once', async () => {
    expect(await print('one\r\ntwo\r\nthr')).toEqual([['one', 'two']])
    expect(await print('ee')).toEqual([])
    expect(await print('\r\n\r\n  \r\nfour\r\n')).toEqual([['three', 'four']])
    expect(await print('')).toEqual([])
  })

  it('is whole lines, however often they are wrapped', async () => {
    open(10)
    expect(await print('a long line that wraps\r\n漢字漢字漢字漢字\r\n')).toEqual([['a long line that wraps', '漢字漢字漢字漢字']])
  })

  it('TERM-16 says nothing when the history gets shorter or longer', async () => {
    open(40, 5, 500)
    await print(count(1, 400))
    // Behind a full-screen program nobody looks.
    for (const [begin, end] of [['', ''], ['\x1b[?1049h', '\x1b[?1049l']] as const) {
      await print(begin)
      test.session.setHistory(10)
      expect(await print('')).toEqual([])
      expect(await print(`${end}next\r\n`)).toEqual([['next']])
      test.session.setHistory(500)
      expect(await print('')).toEqual([])
      expect(await print(count(1, 2))).toEqual([['line 1', 'line 2']])
      await print(count(3, 400))
    }
  })

  it('goes on while the output scrolls and old lines are dropped', async () => {
    open(40, 5, 10)
    for (let index = 0; index < 60; index += 2) {
      expect(await print(count(index, index + 1))).toEqual([[`line ${index}`, `line ${index + 1}`]])
    }
  })

  it('is at most one message each 250 ms, and less while the reader is still busy', async () => {
    await test.feed('a\r\n')
    announcer.update(1)
    await test.feed('b\r\n')
    expect(announcer.update(1.1)).toBeCloseTo(1.25)
    expect(heard()).toEqual([['a']])
    await test.feed('c\r\n')
    announcer.update(1.25)
    expect(heard()).toEqual([['b', 'c']])
    await test.feed(`${'long '.repeat(20)}\r\n`)
    announcer.update(2)
    await test.feed('d\r\n')
    expect(announcer.update(3)).toBeGreaterThan(4)
    expect(heard()).toHaveLength(1)
    expect(announcer.update(7)).toBe(Infinity)
    expect(heard()).toEqual([['d']])
  })

  it('does not wait for a reader that the user has interrupted with a key', async () => {
    await test.feed(`${'long '.repeat(100)}\r\n`)
    announcer.update(1)
    heard()
    test.session.input('x')
    await test.feed('x\r\nanswer\r\n')
    announcer.update(1.3)
    expect(heard()).toEqual([['answer']])
  })

  it('is a summary when there is more than it could read', async () => {
    expect(await print(count(1, 20))).toEqual([Array.from({ length: 20 }, (_, index) => `line ${index + 1}`)])
    expect(await print(count(1, 21))).toEqual([['21 lines of output, the last: line 21']])
    expect(await print(count(1, 150))).toEqual([['150 lines of output, the last: line 150']])
    expect(await print(`${'x'.repeat(200)}\r\n`.repeat(8))).toEqual([[`8 lines of output, the last: ${'x'.repeat(200)}`]])
  })

  it('NFR-09 counts a flood without reading it', async () => {
    open(40, 5, 1000)
    expect(await print(count(1, 700))).toEqual([['700 lines of output, the last: line 700']])
  })

  it('NFR-09 says so when it has lost count, and shortens a line without an end', async () => {
    open(40, 5, 50)
    const [[summary = ''] = []] = await print(count(1, 5000))
    // Those it still has: 50 of the scrollback and the screen, whose last row is empty.
    expect(summary).toBe('More than 54 lines of output, the last: line 5000')
    const [[line = ''] = []] = await print(`${'y'.repeat(600)}\r\n`)
    expect(line).toBe(`${'y'.repeat(300)}…`)
    expect(element.children.length).toBeLessThan(5)
  })

  it('keeps only the last few messages', async () => {
    for (let index = 0; index < 20; index += 1) {
      await test.feed(`${index}\r\n`)
      time += 60
      announcer.update(time)
    }
    expect(heard().flat()).toEqual(['16', '17', '18', '19'])
  })
})

describe('A11Y-05 what it does not hear', () => {
  it('is what the user types at the prompt', async () => {
    await print(PROMPT)
    test.session.input('ls\r')
    expect(await print(`ls\r\n${START}a.txt\r\n${PROMPT}`)).toEqual([['a.txt']])
    expect(await print(`\r\n${PROMPT}\r\n${PROMPT}`)).toEqual([])
  })

  it('is what the user types where no shell tells of its prompt', async () => {
    await print('>>> ')
    test.session.input('1')
    test.session.input('+1\r')
    expect(await print('1+1\r\n2\r\n>>> ')).toEqual([['2']])
  })

  it('is a full-screen program', async () => {
    await print(PROMPT)
    test.session.input('vim\r')
    expect(await print(`vim\r\n${START}\x1b[?1049hone\r\ntwo\r\n~\r\n`)).toEqual([])
    expect(await print(`three\r\n\x1b[?1049lbye\r\n${PROMPT}`)).toEqual([['bye']])
  })

  it('is what was there before the channel was shown', async () => {
    const other = createTestSession(40, 6)
    await other.feed('old\r\nnews\r\n')
    announcer.attach(other.session)
    await test.feed('somewhere else\r\n')
    await other.feed('fresh\r\n')
    time += 60
    announcer.update(time)
    expect(heard()).toEqual([['fresh']])
  })

  it('is the screen drawn again after a new size', async () => {
    await print('one\r\ntwo\r\n')
    test.session.resize(20, 4)
    expect(await print('')).toEqual([])
    expect(await print('three\r\n')).toEqual([['three']])
  })

  it('is lines that a program draws over and over', async () => {
    expect(await print('10%\r\n20%\r\n')).toEqual([['10%', '20%']])
    expect(await print('\x1b[2A30%\r\n40%\r\n')).toEqual([])
    expect(await print('done\r\n')).toEqual([['done']])
  })
})

describe('A11Y-05 after the screen was cleared', () => {
  it('hears every line after a reset, even once the scrollback is full again', async () => {
    open(40, 5, 50)
    await print(count(1, 80))
    await print('\x1bc')
    for (let from = 1; from < 300; from += 10) {
      expect(await print(count(from, from + 9))).toEqual([Array.from({ length: 10 }, (_, index) => `line ${from + index}`)])
    }
  })

  it.each([
    ['clear', '\x1b[3J\x1b[H\x1b[2J'], ['Ctrl+L', '\x1b[H\x1b[2J'], ['home and erase below', '\x1b[H\x1b[J'], ['reset', '\x1bc'],
  ])('%s: hears what comes next, though it stands where other lines were', async (_, clear) => {
    await print(count(1, 5))
    expect(await print(`${clear}new\r\nnews\r\n`)).toEqual([['new', 'news']])
    await print(count(1, 30))
    expect(await print(`${clear}new\r\nnews\r\n`)).toEqual([['new', 'news']])
  })

  it('goes on after the terminal itself was cleared', async () => {
    await print(count(1, 4))
    test.session.clear()
    await print('')
    expect(await print('new\r\nnews\r\n')).toEqual([['new', 'news']])
  })

  it('hears the last line of output that has no end', async () => {
    await print(PROMPT)
    test.session.input('x\r')
    expect(await print(`x\r\n${START}no end${PROMPT}`)).toEqual([['no end']])
    test.session.input('y\r')
    // What zsh prints ahead of its marks: an inverse % and blanks up to the next row.
    expect(await print(`y\r\n${START}100%\x1b[7m%\x1b[27m${' '.repeat(39)}\r \r${PROMPT}`)).toEqual([['100%']])
  })
})
