import { describe, expect, it } from 'vitest'
import { createOsdText, osdLine } from './osd-text'

describe('osdLine', () => {
  it.each([
    ['plain', 'SHIELD 2', 'SHIELD 2'],
    ['letters with accents', 'Zażółć', 'Zażółć'],
    ['composed when it can be', 'Zaz\u0307', 'Zaż'],
    ['no line ends, bells or escapes', 'a\r\nb\x07\x1b[31mc', 'a b[31mc'],
    ['nothing that changes the direction or takes no room', 'a\u202eb\u200dc\u0301\u0301\u0301d', 'abćd'],
    ['one cell for each letter', 'a漢😀', 'a??'],
    ['spaces once, and none at the ends', '  a   b ', 'a b'],
    ['no longer than a name', 'x'.repeat(100), 'x'.repeat(32)],
  ])('API-04 %s', (_name, text, expected) => {
    expect(osdLine(text)).toBe(expected)
  })
})

describe('createOsdText', () => {
  function setup() {
    const log: string[] = []
    const state = { isFree: true }
    const text = createOsdText((label, value, t) => {
      if (state.isFree) log.push(`${t} ${label}=${value}`)
      return state.isFree
    })
    return { text, log, state }
  }

  it('API-04 shows a value at once', () => {
    const { text, log } = setup()
    text.show('SHIELD', 40.4)
    text.look(1)
    expect(log).toEqual(['1 SHIELD=40'])
    expect(text.nextChange(1)).toBe(Number.POSITIVE_INFINITY)
  })

  it('API-08 of a flood it shows ten a second, and always the last', () => {
    const { text, log } = setup()
    for (let step = 0; step <= 100; step += 1) {
      const t = step / 100
      text.show('LOAD', step)
      text.look(t)
    }
    text.look(text.nextChange(1))
    expect(log.length).toBeLessThanOrEqual(12)
    expect(log.at(-1)).toMatch(/LOAD=100$/)
  })

  it('waits until the monitor has said what it has to say itself', () => {
    const { text, log, state } = setup()
    state.isFree = false
    text.show('SHIELD', '')
    text.look(1)
    expect(log).toEqual([])
    expect(text.nextChange(1)).toBeGreaterThan(1)
    state.isFree = true
    text.look(3)
    expect(log).toEqual(['3 SHIELD='])
  })

  it('is forgotten when the channel is not shown any more, and says nothing without a label', () => {
    const { text, log } = setup()
    text.show('SHIELD', 1)
    text.drop()
    text.show('\u200d', 1)
    text.look(1)
    expect(log).toEqual([])
  })

  it('a value that is no number is none, and a bar ends at its ends', () => {
    const { text, log } = setup()
    text.show('A', Number.NaN)
    text.look(1)
    text.show('B', 400)
    text.look(2)
    expect(log).toEqual(['1 A=0', '2 B=100'])
  })
})
