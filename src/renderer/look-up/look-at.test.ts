import { describe, expect, it } from 'vitest'
import { createTestSession } from '../terminal/testing'
import { namesUnder, wordUnder } from './look-at'

const show = async (text: string, cols = 20, rows = 4) => {
  const test = createTestSession(cols, rows)
  await test.feed(text)
  return { ...test, at: (col: number, row: number) => ({ word: wordUnder(test.session, { col, row }), names: namesUnder(test.session, { col, row }) }) }
}

describe('wordUnder and namesUnder', () => {
  it('APP-16 tells the word of a cell and where it stands', async () => {
    const { at } = await show('see the word\r\nzażółć')
    expect(at(9, 0).word).toEqual({ text: 'word', row: 0, from: 8, to: 12, cells: 4 })
    expect(at(2, 1).word).toEqual({ text: 'zażółć', row: 1, from: 0, to: 6, cells: 6 })
    expect(at(7, 0).word).toBeNull()
    expect(at(15, 0).word).toBeNull()
    expect(at(5, 3)).toEqual({ word: null, names: [] })
  })

  it('APP-16 a word that wraps is whole from each of its rows, and stands where the pointer is', async () => {
    const { at } = await show('abc dictionary', 10)
    expect(at(6, 0).word).toEqual({ text: 'dictionary', row: 0, from: 4, to: 10, cells: 10 })
    expect(at(1, 1).word).toEqual({ text: 'dictionary', row: 1, from: 0, to: 4, cells: 10 })
  })

  it('APP-16 counts the cells of wide letters', async () => {
    const { at } = await show('x 日本 y')
    expect(at(3, 0).word).toEqual({ text: '日本', row: 0, from: 2, to: 6, cells: 4 })
    expect(at(5, 0).word?.text).toBe('日本')
  })

  it('APP-16 reads what is in view, also further up', async () => {
    const { session, feed, at } = await show('first\r\n')
    await feed('\r\n\r\n\r\n\r\nlast')
    expect(at(1, 3).word?.text).toBe('last')
    session.scrollLines(-10)
    expect(at(1, 0).word?.text).toBe('first')
  })

  it('APP-16 names files across a wrap', async () => {
    const { at } = await show('ls\r\nsrc/renderer/app/main.ts', 10)
    expect(at(2, 2).names).toEqual(['src/renderer/app/main.ts'])
  })

  it('APP-16 finds nothing in text that nobody can see', async () => {
    const { at } = await show('\x1b[8mhidden\x1b[0m \x1b[30;40msecret\x1b[0m')
    expect(at(2, 0)).toEqual({ word: null, names: [] })
    expect(at(9, 0)).toEqual({ word: null, names: [] })
  })

  it('APP-16 COLOR-07 finds nothing in text that a program has given the colour of its background', async () => {
    const { at, frame } = await show('\x1b[31;44msecret\x1b[0m')
    expect(at(2, 0).word).not.toBeNull()
    await frame('\x1b]4;1;#123456;4;#123456\x07')
    expect(at(2, 0)).toEqual({ word: null, names: [] })
  })
})
