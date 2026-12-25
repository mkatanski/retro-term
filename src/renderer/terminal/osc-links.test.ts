import { describe, expect, it } from 'vitest'
import { CellFlag } from '../contracts/cell-grid'
import { linkNumber } from './osc-links'
import { createTestSession, type TestSession } from './testing'

const open = (target: string, params = ''): string => `\x1b]8;${params};${target}\x1b\\`
const CLOSE = open('')
const link = (target: string, text: string, params = ''): string => `${open(target, params)}${text}${CLOSE}`

/** The target of the link in every cell of the buffer that has one, as `line,col`. */
function targets({ session }: TestSession): Record<string, string> {
  const { engine, links } = session
  const buffer = engine.buffer.active
  const found: Record<string, string> = {}
  for (let line = 0; line < buffer.length; line += 1) {
    for (let col = 0; col < engine.cols; col += 1) {
      const cell = buffer.getLine(line)?.getCell(col)
      const stored = cell === undefined ? null : links.get(linkNumber(cell))
      if (stored !== null) found[`${line},${col}`] = stored.target
    }
  }
  return found
}

const A = 'https://example.com/a'
const B = 'https://example.com/b'

describe('OSC 8', () => {
  it('LINK-01 marks the cells written while a link is open, blanks and wide characters too', async () => {
    const test = createTestSession(10, 3)
    await test.feed(`x${link(A, 'a 日')}y`)
    expect(targets(test)).toEqual({ '0,1': A, '0,2': A, '0,3': A, '0,4': A })
  })

  it('LINK-01 an address may hold semicolons, a new link ends the one before, and SGR 0 does not', async () => {
    const test = createTestSession(10, 3)
    await test.feed(`${open(`${A};1;2`)}a\x1b[1;31mb\x1b[mc${open(B)}d${CLOSE}e`)
    expect(targets(test)).toEqual({ '0,0': `${A};1;2`, '0,1': `${A};1;2`, '0,2': `${A};1;2`, '0,3': B })
  })

  it('LINK-01 a link goes with its text when it scrolls and when it rewraps', async () => {
    const test = createTestSession(10, 3)
    await test.feed(`12345678${link(A, 'abcd')}\r\n1\r\n2\r\n3`)
    expect(targets(test)).toEqual({ '0,8': A, '0,9': A, '1,0': A, '1,1': A })
    test.session.resize(20, 3)
    expect(targets(test)).toEqual({ '0,8': A, '0,9': A, '0,10': A, '0,11': A })
    test.session.resize(6, 3)
    expect(targets(test)).toEqual({ '1,2': A, '1,3': A, '1,4': A, '1,5': A })
  })

  it('LINK-01 a link that is written again stays, and other text takes its place', async () => {
    const test = createTestSession(10, 3)
    await test.feed(`${link(A, 'abcd')}\r${link(A, 'ab')}`)
    expect(targets(test)).toEqual({ '0,0': A, '0,1': A, '0,2': A, '0,3': A })
    await test.feed('xx')
    expect(targets(test)).toEqual({ '0,0': A, '0,1': A })
    await test.feed('\r\x1b[K')
    expect(targets(test)).toEqual({})
  })

  it('LINK-01 a character put in before a link moves it', async () => {
    const test = createTestSession(10, 3)
    await test.feed(`${link(A, 'ab')}\r\x1b[2@`)
    expect(targets(test)).toEqual({ '0,2': A, '0,3': A })
  })

  it('LINK-04 what would never be opened is no link', async () => {
    const test = createTestSession(20, 3)
    await test.feed(`${link('javascript:alert(1)', 'one')} ${link('vscode://file/x', 'two')}`)
    expect(targets(test)).toEqual({})
  })

  it('LINK-02 a link looks like the text around it, unless the program has underlined it itself', async () => {
    const test = createTestSession(20, 3)
    await test.frame(`${link(A, 'a')}\x1b[4m${link(A, 'b')}\x1b[m${open(A)}\x1b[4:3mc\x1b[24md${CLOSE}`)
    const underlined = Array.from(test.session.grid.flags.slice(0, 5), (flags) => (flags & CellFlag.Underline) !== 0)
    expect(underlined).toEqual([false, true, true, false, false])
  })

  it('LINK-05 links that have scrolled away leave no markers and at most 4,096 targets', async () => {
    const test = createTestSession(20, 3, 10)
    const before = test.session.engine.buffer.active.length
    let output = ''
    for (let index = 0; index < 6000; index += 1) output += `${link(`https://example.com/${index}`, 'x', `id=${index}`)}\r\n`
    await test.feed(output)
    expect(before).toBeLessThanOrEqual(13)
    expect(test.session.links.size).toBe(4096)
    expect(Object.keys(targets(test))).toHaveLength(12)
  })

  it('a full reset forgets the links', async () => {
    const test = createTestSession(20, 3)
    await test.feed(`${link(A, 'a')}\x1bc${link(B, 'b')}`)
    expect(targets(test)).toEqual({ '0,0': B })
    expect(test.session.links.size).toBe(1)
  })
})
