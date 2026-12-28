import { marksOf } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { PLACEHOLDER } from '../terminal'
import { createTestSession } from '../terminal/testing'
import { edgeMoved, lastLine, moved, type Motion, type Place } from './motions'

/** Walks from a place, and says where every step ends. */
async function walk(text: string, from: readonly [line: number, col: number], motions: readonly Motion[], cols = 20, step = moved): Promise<string[]> {
  const { session, feed } = createTestSession(cols, 5, 100)
  await feed(text)
  let place: Place = { line: from[0], col: from[1] }
  return motions.map((motion) => {
    place = step(session.engine.buffer.active, place, motion, place.col)
    return `${place.line}:${place.col}`
  })
}
const FAMILY = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}'
const FLAG = '\u{1f1f5}\u{1f1f1}'
const HEART = '\u2764\ufe0f'
const times = (count: number, motion: Motion): Motion[] => Array.from({ length: count }, () => motion)

describe('SEL-02 characters and rows', () => {
  it('goes on in the next line behind the text of a line, and back to its end', async () => {
    expect(await walk('ab\r\ncd', [0, 0], times(5, 'right'))).toEqual(['0:1', '1:0', '1:1', '1:1', '1:1'])
    expect(await walk('ab\r\ncd', [1, 1], times(4, 'left'))).toEqual(['1:0', '0:1', '0:0', '0:0'])
  })

  it('steps over wide characters and whole ones, never into them', async () => {
    expect(await walk('a漢b', [0, 0], times(3, 'right'))).toEqual(['0:1', '0:3', '0:3'])
    expect(await walk('a漢b', [0, 3], times(2, 'left'))).toEqual(['0:1', '0:0'])
    expect(await walk('漢漢\r\nabcd', [1, 3], ['up'])).toEqual(['0:2'])
    expect(await walk('漢漢\r\nabcd', [1, 1], ['up'])).toEqual(['0:0'])
    expect(await walk('e\u0301x', [0, 0], ['right'])).toEqual(['0:1'])
  })

  it('TEXT-10 takes an emoji of several characters as one', async () => {
    expect(await walk(`a${FAMILY}${FLAG}b`, [0, 0], times(4, 'right'))).toEqual(['0:1', '0:3', '0:5', '0:5'])
    expect(await walk(`a${FAMILY}${FLAG}b`, [0, 5], times(4, 'left'))).toEqual(['0:3', '0:1', '0:0', '0:0'])
    expect(await walk(`${FAMILY}${FLAG}\r\nabcd`, [1, 3], ['up'])).toEqual(['0:2'])
    // Neither fits into the last column of its row.
    expect(await walk(`abcd${FAMILY}xy${HEART}`, [0, 3], times(4, 'right'), 5)).toEqual(['1:0', '1:2', '1:3', '2:0'])
    expect(await walk(`${FAMILY}${FLAG}`, [0, 0], times(3, 'right'), 20, edgeMoved)).toEqual(['0:2', '0:4', '0:4'])
    expect(await walk(`${FAMILY}${FLAG}`, [0, 4], times(3, 'left'), 20, edgeMoved)).toEqual(['0:2', '0:0', '0:0'])
  })

  it('knows no end of a line where it only wraps', async () => {
    expect(await walk('abcdefgh', [0, 4], times(2, 'right'), 5)).toEqual(['1:0', '1:1'])
    expect(await walk('abcdefgh', [1, 0], ['left'], 5)).toEqual(['0:4'])
    // The wide character did not fit into the first row and left a gap there.
    expect(await walk('abcd漢e', [0, 3], ['right', 'left'], 5)).toEqual(['1:0', '0:3'])
  })

  it('stays in its column over shorter lines, between the top and the last line', async () => {
    const { session, feed } = createTestSession(20, 5, 100)
    await feed('abcdef\r\nx\r\nabcdef')
    const { active } = session.engine.buffer
    expect(moved(active, { line: 0, col: 4 }, 'down', 4)).toEqual({ line: 1, col: 4 })
    expect(moved(active, { line: 1, col: 4 }, 'down', 4)).toEqual({ line: 2, col: 4 })
    expect(moved(active, { line: 2, col: 4 }, 'down', 4)).toEqual({ line: 2, col: 4 })
    expect(moved(active, { line: 0, col: 4 }, 'up', 4)).toEqual({ line: 0, col: 4 })
    expect(lastLine(active)).toBe(2)
  })
})

describe('SEL-02 words', () => {
  const TEXT = 'git  push(origin)\r\n\r\n  main'

  it('w goes to the next word; what ends a double click is a word of its own', async () => {
    expect(await walk(TEXT, [0, 0], times(7, 'word'))).toEqual(['0:5', '0:9', '0:10', '0:16', '2:2', '2:5', '2:5'])
  })

  it('TEXT-10 an emoji is a word, or a part of one', async () => {
    const text = `x ${FAMILY}${FLAG} ok${HEART} z`
    expect(await walk(text, [0, 0], times(3, 'word'))).toEqual(['0:2', '0:7', '0:12'])
    expect(await walk(text, [0, 0], times(3, 'word-end'))).toEqual(['0:4', '0:9', '0:12'])
    expect(await walk(text, [0, 12], times(3, 'word-back'))).toEqual(['0:7', '0:2', '0:0'])
  })

  it('IMG-10 a picture in the text is no word: it is stepped over like blanks', async () => {
    const picture = `${PLACEHOLDER}\u0305\u0305${PLACEHOLDER.repeat(5)}`
    expect(await walk(`a ${picture}b c\r\n${picture}\r\nd`, [0, 0], [...times(3, 'word'), ...times(3, 'word-back')])).toEqual(['0:8', '0:10', '2:0', '0:10', '0:8', '0:0'])
    expect(await walk(`ab ${picture}`, [0, 0], ['line-end'])).toEqual(['0:1'])
  })

  it('REMOTE-42 so are the marks of a part of the screen', async () => {
    const [first, last] = marksOf('0123456789abcdef')
    expect(await walk(`a ${first}b c\r\n${last}\r\nd`, [0, 0], [...times(3, 'word'), ...times(3, 'word-back')])).toEqual(['0:3', '0:5', '2:0', '0:5', '0:3', '0:0'])
    expect(await walk(`ab ${last}`, [0, 0], ['line-end'])).toEqual(['0:1'])
  })

  it('b goes to the beginning of the word, then to the one before', async () => {
    expect(await walk(TEXT, [2, 4], times(7, 'word-back'))).toEqual(['2:2', '0:16', '0:10', '0:9', '0:5', '0:0', '0:0'])
  })

  it('e goes to the end of the word, then to that of the next one', async () => {
    expect(await walk(TEXT, [0, 1], times(7, 'word-end'))).toEqual(['0:2', '0:8', '0:9', '0:15', '0:16', '2:5', '2:5'])
  })

  it('knows words across a wrap', async () => {
    expect(await walk('ab cdefg hi', [0, 0], times(3, 'word'), 5)).toEqual(['0:3', '1:4', '2:0'])
    expect(await walk('ab cdefg hi', [0, 0], times(2, 'word-end'), 5)).toEqual(['0:1', '1:2'])
    expect(await walk('ab cdefg hi', [1, 1], ['word-back'], 5)).toEqual(['0:3'])
  })
})

describe('SEL-02 lines and ends', () => {
  it('0, ^ and $ mean the whole line, however often it wraps', async () => {
    const text = '  abcdefgh  '
    expect(await walk(text, [1, 2], ['line-start'], 5)).toEqual(['0:0'])
    expect(await walk(text, [1, 2], ['line-text'], 5)).toEqual(['0:2'])
    expect(await walk(text, [0, 1], ['line-end'], 5)).toEqual(['1:4'])
  })

  it('stays at the beginning of a line without text', async () => {
    expect(await walk('a\r\n\r\nb', [1, 7], ['line-text'])).toEqual(['1:0'])
    expect(await walk('a\r\n\r\nb', [1, 7], ['line-end'])).toEqual(['1:0'])
  })

  it('g and G go to both ends of the scrollback', async () => {
    const lines = Array.from({ length: 12 }, (_, index) => `row ${index}`).join('\r\n')
    expect(await walk(lines, [5, 2], ['top', 'bottom'])).toEqual(['0:0', '11:0'])
  })

  it('the last line is that of the cursor when there is no text below it', async () => {
    const { session, feed } = createTestSession(20, 5, 100)
    await feed('a\r\n\r\n')
    expect(lastLine(session.engine.buffer.active)).toBe(2)
    await feed('\x1b[1;1H')
    expect(lastLine(session.engine.buffer.active)).toBe(0)
  })
})

describe('NFR-09 text without an end of blank rows', () => {
  /** How many rows a motion looks at. */
  async function looks(from: Place, motion: Motion, step = moved): Promise<number> {
    const { session, feed } = createTestSession(20, 5, 2000)
    await feed(`one${'\r\n'.repeat(1000)}`)
    const { active } = session.engine.buffer
    let count = 0
    const counted = new Proxy(active, {
      get(buffer, name) {
        if (name === 'getLine') return (line: number) => { count += 1; return buffer.getLine(line) }
        const value: unknown = Reflect.get(buffer, name, buffer)
        return value
      },
    })
    step(counted, from, motion, from.col)
    return count
  }

  it.each(['word', 'word-end', 'word-back', 'line-text'] as const)('%s looks at every row only a few times', async (motion) => {
    const from = { line: motion === 'word-back' ? 1000 : 1, col: 0 }
    expect(await looks(from, motion)).toBeLessThan(20_000)
    expect(await looks(from, motion, edgeMoved)).toBeLessThan(20_000)
  })

  it('^ of an empty line does not even look at those below', async () => {
    expect(await looks({ line: 1, col: 0 }, 'line-text')).toBeLessThan(50)
  })
})

describe('SEL-03 the caret between two characters', () => {
  const walkEdge = (text: string, from: readonly [number, number], motions: readonly Motion[], cols = 20): Promise<string[]> => walk(text, from, motions, cols, edgeMoved)

  it('stands behind the last character before it goes to the next line', async () => {
    expect(await walkEdge('ab\r\n漢', [0, 1], times(4, 'right'))).toEqual(['0:2', '1:0', '1:2', '1:2'])
    expect(await walkEdge('ab\r\n漢', [1, 2], times(5, 'left'))).toEqual(['1:0', '0:2', '0:1', '0:0', '0:0'])
  })

  it('knows no end of a line where it only wraps', async () => {
    expect(await walkEdge('abcdefgh', [0, 4], times(2, 'right'), 5)).toEqual(['0:5', '1:1'])
    expect(await walkEdge('abcdefgh', [1, 1], times(2, 'left'), 5)).toEqual(['1:0', '0:4'])
    expect(await walkEdge('abcd漢e', [0, 3], times(2, 'right'), 5)).toEqual(['0:4', '1:2'])
  })

  it('goes to the ends of words and lines', async () => {
    expect(await walkEdge('git  push\r\nmain', [0, 0], times(4, 'word-end'))).toEqual(['0:3', '0:9', '1:4', '1:4'])
    expect(await walkEdge('git  push\r\nmain', [1, 4], times(4, 'word-back'))).toEqual(['1:0', '0:5', '0:0', '0:0'])
    expect(await walkEdge('git  push\r\nmain', [0, 2], ['line-end', 'line-start'])).toEqual(['0:9', '0:0'])
  })

  it('never stands inside a wide character', async () => {
    expect(await walkEdge('漢漢漢\r\nabc', [1, 1], ['up'])).toEqual(['0:0'])
    expect(await walkEdge('abc\r\n漢漢漢', [0, 3], ['down'])).toEqual(['1:2'])
  })

  it('goes to the ends of the text above the first and below the last line', async () => {
    expect(await walkEdge('abcdef\r\nx\r\nabcdef', [1, 1], ['down', 'down', 'up', 'up', 'up'])).toEqual(['2:1', '2:6', '1:1', '0:1', '0:0'])
  })
})
