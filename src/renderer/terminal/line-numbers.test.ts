import { describe, expect, it } from 'vitest'
import { LineNumbers } from './line-numbers'
import { createTestSession } from './testing'

const count = (from: number, to: number): string => Array.from({ length: to - from + 1 }, (_, index) => `\r\n${from + index}`).join('')

function setup(rows = 5, scrollback = 10) {
  const test = createTestSession(20, rows, scrollback)
  const numbers = new LineNumbers(test.session.engine)
  const textOf = (number: number): string | undefined => test.session.engine.buffer.active.getLine(number - numbers.dropped)?.translateToString(true)
  return { ...test, numbers, textOf }
}

describe('FIND-01 line numbers that stay', () => {
  it('counts from the top while there is room', async () => {
    const { feed, numbers, textOf } = setup()
    await feed(`0${count(1, 12)}`)
    expect(numbers.update()).toBe(true)
    expect(numbers.dropped).toBe(0)
    expect(textOf(7)).toBe('7')
  })

  it('keeps the number of a line while others are dropped above it', async () => {
    const { feed, numbers, textOf } = setup()
    await feed('0')
    for (let last = 1; last < 100; last += 3) {
      await feed(count(last, last + 2))
      expect(numbers.update()).toBe(true)
      expect(textOf(last), `line ${last}`).toBe(String(last))
    }
    expect(numbers.dropped).toBeGreaterThan(80)
  })

  it('starts over when more than all of it went by unseen', async () => {
    const { feed, numbers, textOf } = setup()
    await feed(`0${count(1, 8)}`)
    numbers.update()
    await feed(count(9, 60))
    expect(numbers.update()).toBe(false)
    expect(numbers.dropped).toBe(0)
    expect(textOf(0)).toBe('46')
    expect(numbers.update()).toBe(true)
  })

  it('starts over when it all came at once', async () => {
    const { feed, numbers } = setup()
    await feed(`0${count(1, 60)}`)
    expect(numbers.update()).toBe(false)
  })

  it('starts over after a full reset, which leaves the marker behind', async () => {
    const { feed, numbers, textOf } = setup()
    await feed(`0${count(1, 40)}`)
    numbers.update()
    await feed('\x1bcnew')
    expect(numbers.update()).toBe(false)
    expect(textOf(0)).toBe('new')
    for (let last = 1; last < 60; last += 3) {
      await feed(count(last, last + 2))
      expect(numbers.update()).toBe(true)
      expect(textOf(last), `line ${last}`).toBe(String(last))
    }
  })

  it('starts over when the scrollback is cleared, the size changes or another screen comes', async () => {
    const { feed, session, numbers } = setup()
    await feed(`0${count(1, 12)}`)
    numbers.update()
    await feed('\x1b[3J')
    expect(numbers.update()).toBe(false)
    await feed(count(1, 12))
    numbers.update()
    session.resize(10, 5)
    expect(numbers.update()).toBe(false)
    await feed('\x1b[?1049h')
    expect(numbers.update()).toBe(false)
    expect(numbers.update()).toBe(true)
    await feed('\x1b[?1049l')
    expect(numbers.update()).toBe(false)
  })

  it('TERM-16 keeps the number of a line when the history gets shorter or longer', async () => {
    const { feed, numbers, textOf, session } = setup(5, 100)
    await feed(`0${count(1, 60)}`)
    numbers.update()
    await feed(count(61, 90))
    numbers.update()
    session.setHistory(10)
    expect(numbers.update()).toBe(true)
    expect(numbers.dropped).toBe(76)
    expect(textOf(80)).toBe('80')
    session.setHistory(100)
    await feed(count(91, 150))
    expect(numbers.update()).toBe(true)
    expect(textOf(80)).toBe('80')
  })

  it('SEL-01 is right about dropped lines before anybody has called update()', async () => {
    const { feed, numbers, session } = setup(5, 20)
    await feed(`0${count(1, 60)}`)
    numbers.update()
    const before = numbers.dropped
    await feed(count(61, 67))
    expect(numbers.dropped - before).toBe(7)
    session.setHistory(10)
    expect(numbers.dropped - before).toBe(17)
    expect(numbers.update()).toBe(true)
    expect(numbers.dropped - before).toBe(17)
  })

  it('TERM-16 does not take a longer history for a sign that nothing was dropped', async () => {
    const { feed, numbers, session } = setup()
    await feed(`0${count(1, 60)}`)
    session.setHistory(100)
    expect(numbers.update()).toBe(false)
    expect(numbers.update()).toBe(true)
  })
})
