import { marksOf } from '@shared/api'
import { describe, expect, it } from 'vitest'
import { paletteColor } from '../terminal'
import { createTestSession, type TestSession } from '../terminal/testing'
import { findLink } from './find-link'

const osc = (target: string, text: string, params = ''): string => `\x1b]8;${params};${target}\x07${text}\x1b]8;;\x07`

const A = 'https://example.com/a'
const at = ({ session }: TestSession, col: number, row: number) => findLink(session, { col, row })

describe('findLink', () => {
  it('LINK-01 finds an address on the row under the pointer', async () => {
    const test = createTestSession(40, 5)
    await test.feed(`top\r\nsee ${A}, or not`)
    expect(at(test, 4, 1)).toEqual({ target: A, isHidden: false, parts: [{ row: 1, from: 4, to: 4 + A.length }] })
    expect(at(test, 3, 1)).toBeNull()
    expect(at(test, 4 + A.length, 1)).toBeNull()
    expect(at(test, 4, 0)).toBeNull()
  })

  it('LINK-01 finds an address across wrapped rows, also where a wide character did not fit', async () => {
    const test = createTestSession(10, 5)
    await test.feed('x https://a.bc/1234日本 y')
    const link = at(test, 1, 1)
    expect(link).toEqual({ target: 'https://a.bc/1234日本', isHidden: false, parts: [{ row: 0, from: 2, to: 10 }, { row: 1, from: 0, to: 9 }, { row: 2, from: 0, to: 4 }] })
    expect(at(test, 9, 1)).toBeNull()
    for (const [col, row] of [[2, 0], [9, 0], [8, 1], [0, 2], [3, 2]] as const) expect(at(test, col, row)).toEqual(link)
  })

  it('REMOTE-42 an address ends at the mark of a part of the screen, as at a blank', async () => {
    const [first, last] = marksOf('0123456789abcdef')
    const test = createTestSession(40, 5)
    await test.feed(`${first}${A}${last}b`)
    expect(at(test, 1, 0)).toEqual({ target: A, isHidden: false, parts: [{ row: 0, from: 1, to: 1 + A.length }] })
    expect([at(test, 0, 0), at(test, 1 + A.length, 0)]).toEqual([null, null])
  })

  it('LINK-01 does not join rows that the program has not wrapped', async () => {
    const test = createTestSession(21, 5)
    await test.feed(`${A}\r\nbcd`)
    expect(at(test, 0, 0)?.target).toBe(A)
    expect(at(test, 0, 1)).toBeNull()
  })

  it('LINK-02 shows only the rows on the screen, but knows the whole target', async () => {
    const test = createTestSession(10, 3)
    await test.feed(`https://example.com/${'x'.repeat(40)}`)
    expect(at(test, 0, 0)).toEqual({
      target: `https://example.com/${'x'.repeat(40)}`, isHidden: false,
      parts: [{ row: 0, from: 0, to: 10 }, { row: 1, from: 0, to: 10 }, { row: 2, from: 0, to: 10 }],
    })
    test.session.scrollLines(-3)
    expect(at(test, 9, 0)?.parts).toHaveLength(3)
  })

  it('LINK-01, LINK-02 finds the whole OSC 8 link around the pointer, across rows', async () => {
    const test = createTestSession(10, 5)
    await test.feed(`x ${osc(A, 'one 日 three')} y ${osc(A, 'z')}`)
    const parts = [{ row: 0, from: 2, to: 10 }, { row: 1, from: 0, to: 4 }]
    expect(at(test, 7, 0)).toEqual({ target: A, isHidden: true, parts })
    expect(at(test, 3, 1)).toEqual({ target: A, isHidden: true, parts })
    expect(at(test, 7, 1)).toEqual({ target: A, isHidden: true, parts: [{ row: 1, from: 7, to: 8 }] })
    expect(at(test, 1, 0)).toBeNull()
  })

  it('LINK-02 an OSC 8 link with a name is one link wherever its parts are', async () => {
    const test = createTestSession(12, 5)
    await test.feed(`| ${osc(A, 'one', 'id=1')} |\r\n| ${osc(A, 'two', 'id=1')} |\r\n| ${osc(A, 'six', 'id=2')} |`)
    expect(at(test, 3, 1)?.parts).toEqual([{ row: 0, from: 2, to: 5 }, { row: 1, from: 2, to: 5 }])
    expect(at(test, 3, 2)?.parts).toEqual([{ row: 2, from: 2, to: 5 }])
  })

  it('LINK-03 the target of an OSC 8 link counts, whatever its text says', async () => {
    const test = createTestSession(40, 5)
    await test.feed(osc('https://evil.example', 'https://bank.example'))
    expect(at(test, 3, 0)).toMatchObject({ target: 'https://evil.example', isHidden: true })
  })

  it('LINK-05 a link that had to make room is only text', async () => {
    const test = createTestSession(40, 5)
    await test.feed(osc(A, 'one'))
    for (let index = 0; index < 4096; index += 1) test.session.links.add({ uri: `${A}/${index}` })
    expect(at(test, 1, 0)).toBeNull()
  })

  it.each([['the scrollback is full', 10, ''], ['a full-screen program runs', 100, '\x1b[?1049h']])(
    'LINK-03 the last row does not go on in the first one, though xterm keeps them in a ring: %s',
    async (_, scrollback, enter) => {
      const test = createTestSession(16, 4, scrollback)
      // The first row there is goes on with a line that has begun above it.
      await test.feed(`${enter}${'x'.repeat(16)}.evil.example/x\r\n${'y\r\n'.repeat(scrollback === 10 ? 12 : 2)}https://good.com`)
      const { active } = test.session.engine.buffer
      expect(active.getLine(0)?.translateToString(true)).toBe('.evil.example/x')
      expect(active.getLine(active.length)?.isWrapped).toBe(true)
      expect(at(test, 3, 3)?.target).toBe('https://good.com')
    },
  )

  it.each([['hidden', '\x1b[8m'], ['in the colour of its background', '\x1b[31;41m'], ['in the same true colour', '\x1b[38;2;9;9;9;48;2;9;9;9m'], ['in the same colour by another name', '\x1b[38;5;196;48;2;255;0;0m'], ['black on the dark glass', '\x1b[38;2;0;0;0m']])(
    'LINK-03 an address ends before text that is %s',
    async (_, style) => {
      const test = createTestSession(60, 4)
      await test.feed(`https://good.com${style}.evil.example/x\x1b[0m \x1b[41;32mhttps://red.example/`)
      expect(at(test, 3, 0)?.target).toBe('https://good.com')
      expect(at(test, 20, 0)).toBeNull()
      expect(at(test, 36, 0)?.target).toBe('https://red.example/')
    },
  )

  it('LINK-03 COLOR-07 an address ends before text whose colour a program has made that of its background', async () => {
    const test = createTestSession(60, 4)
    await test.frame('https://good.com\x1b[31;44m.evil.example/x\x1b[0m')
    expect(at(test, 3, 0)?.target).toBe('https://good.com.evil.example/x')
    await test.frame('\x1b]4;1;#123456;4;#123456\x07')
    expect(at(test, 3, 0)?.target).toBe('https://good.com')
    expect(at(test, 20, 0)).toBeNull()
  })

  it.each([['a true colour of the same value', '\x1b[38;2;10;10;10m'], ['ANSI 8 of the same value, which may be fainter', '\x1b[90m']])(
    'LINK-03 COLOR-04 tells where an address leads that goes from a changed ANSI colour, which can be read, on in %s', async (_, style) => {
      const test = createTestSession(60, 4)
      await test.frame(`\x1b]4;1;#0a0a0a;8;#0a0a0a\x07\x1b[31mhttps://good.com${style}.evil.example/x\x1b[0m \x1b[31mhttps://one.example/`)
      expect(at(test, 3, 0)).toMatchObject({ target: 'https://good.com.evil.example/x', isHidden: true })
      expect(at(test, 36, 0)).toMatchObject({ target: 'https://one.example/', isHidden: false })
    })

  it('LINK-03 with the usual colours an ANSI colour and a true colour of the same value are one look, for they are drawn alike', async () => {
    const test = createTestSession(60, 4)
    const [r, g, b] = [paletteColor(1) >> 16, (paletteColor(1) >> 8) & 0xff, paletteColor(1) & 0xff]
    await test.frame(`\x1b[31mhttps://good.com\x1b[38;2;${r};${g};${b}m/all/of/it`)
    expect(at(test, 3, 0)).toMatchObject({ target: 'https://good.com/all/of/it', isHidden: false })
  })

  it('LINK-03 COLOR-04 a black that a program has made of an ANSI colour can be read on the glass, but not on a field of its own', async () => {
    const test = createTestSession(60, 4)
    await test.frame('\x1b]4;1;#000000\x07https://good.com\x1b[31m.evil.example/x\x1b[0m\r\nhttps://good.com\x1b[31;41m.evil.example/x\x1b[0m\r\nhttps://good.com\x1b[38;2;0;0;0m.evil.example/x')
    expect(at(test, 3, 0)).toMatchObject({ target: 'https://good.com.evil.example/x', isHidden: true })
    expect(at(test, 3, 1)?.target).toBe('https://good.com')
    expect(at(test, 3, 2)?.target).toBe('https://good.com')
  })

  it('LINK-03 tells where an address leads that changes its colour, for the rest may be too faint to see', async () => {
    const test = createTestSession(60, 4)
    await test.feed('https://good.com\x1b[38;2;9;9;9m.evil.example/x\x1b[0m \x1b[4;33mhttps://one.example/\x1b[0m')
    expect(at(test, 3, 0)).toMatchObject({ target: 'https://good.com.evil.example/x', isHidden: true })
    expect(at(test, 36, 0)).toMatchObject({ target: 'https://one.example/', isHidden: false })
  })

  it('LINK-01 a blank last cell belongs to the line, unless a wide character comes next', async () => {
    const test = createTestSession(10, 4)
    // The program has moved over the last cell of the row, and a narrow letter follows.
    await test.feed('https://ab.cd\x1b[1;10H\x1b[X')
    expect(at(test, 0, 0)?.target).toBe('https://a')
  })

  it('LINK-05 looks only as far as an address can reach, however long the line is', async () => {
    const test = createTestSession(80, 24, 10_000)
    await test.feed('https://a.bc/'.repeat(60_000))
    const lines = { read: 0 }
    const buffer = test.session.engine.buffer.active
    const getLine = buffer.getLine.bind(buffer)
    const engine = { ...test.session.engine, cols: 80, rows: 24, buffer: { active: { ...buffer, type: buffer.type, baseY: buffer.baseY, viewportY: buffer.viewportY, length: buffer.length, getLine: (line: number) => {
      lines.read += 1
      return getLine(line)
    } } } }
    expect(findLink({ engine, links: test.session.links, palette: test.session.palette }, { col: 5, row: 12 })).toBeNull()
    expect(lines.read).toBeGreaterThan(0)
    expect(lines.read).toBeLessThan(200)
  })

  it('LINK-05 a letter with a thousand marks belongs to no address', async () => {
    const test = createTestSession(40, 5)
    await test.feed(`https://a.bc/x${'\u0301'.repeat(1000)}y`)
    expect(at(test, 1, 0)?.target).toBe('https://a.bc/')
  })
})
