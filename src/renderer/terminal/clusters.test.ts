import { describe, expect, it } from 'vitest'
import { signsOf } from './clusters'
import { textWidth } from './unicode'
import { unicode11 } from './unicode-11'

const FAMILY = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}'
const FLAG = '\u{1f1f5}\u{1f1f1}'
const THUMB = '\u{1f44d}\u{1f3fd}'
const HEART = '\u2764\ufe0f'

/** The same numbers for every run. */
function numbers(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return Math.floor((state / 2 ** 32) * below)
  }
}

describe('TEXT-08 clusters', () => {
  it.each([
    ['a family', FAMILY, 2],
    ['a flag', FLAG, 2],
    ['a skin tone', THUMB, 2],
    ['a heart that U+FE0F makes an emoji', HEART, 2],
    ['a heart that is text', '\u2764', 1],
    ['a kiss of 10 characters', '\u{1f469}\u{1f3fb}\u200d\u2764\ufe0f\u200d\u{1f48b}\u200d\u{1f468}\u{1f3fb}', 2],
    ['the flag of England', '\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}', 2],
    ['a keycap', '1\ufe0f\u20e3', 2],
    ['an eye in a bubble without its U+FE0F', '\u{1f441}\u200d\u{1f5e8}', 2],
    ['an emoji that is newer than Unicode 11', '\u{1fae0}', 2],
    ['half of a flag', '\u{1f1f5}', 1],
    ['a letter with a stroke', '\u0142', 1],
    ['a letter and its accent', 'e\u0301', 1],
    ['a Chinese character', '\u6f22', 2],
    ['a syllable in three parts', '\u1100\u1161\u11a8', 2],
  ])('%s is one sign', (_, text, width) => {
    expect(signsOf(text)).toEqual([{ text, width }])
    expect(textWidth(text)).toBe(width)
  })

  it.each([
    ['flags side by side', `${FLAG}\u{1f1e9}\u{1f1ea}`, [FLAG, '\u{1f1e9}\u{1f1ea}']],
    ['a third half', `${FLAG}\u{1f1e9}`, [FLAG, '\u{1f1e9}']],
    ['an emoji after a joiner that joins nothing', 'a\u200d\u{1f469}', ['a\u200d', '\u{1f469}']],
    ['a digit after a digit', '12', ['1', '2']],
    ['a letter after a family', `${FAMILY}x`, [FAMILY, 'x']],
  ])('%s: signs end where they should', (_, text, expected) => {
    expect(signsOf(text).map((sign) => sign.text)).toEqual(expected)
  })

  it('U+FE0F widens an emoji and nothing else', () => {
    expect(['a\ufe0f', '\u2713\ufe0f', '\u0142\ufe0f'].map((text) => signsOf(text))).toEqual([
      [{ text: 'a\ufe0f', width: 1 }], [{ text: '\u2713\ufe0f', width: 1 }], [{ text: '\u0142\ufe0f', width: 1 }],
    ])
  })

  it('ends a sign exactly where Unicode ends a grapheme cluster', () => {
    const next = numbers(5)
    const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })
    const pool = [
      'a', '1', '#', '\u0142', '\u0301', '\u6f22', '\u{1f469}', '\u{1f468}', '\u200d', '\ufe0f', '\ufe0e', '\u{1f3fd}', '\u{1f1f5}', '\u{1f1f1}', '\u2764',
      '\u0915', '\u094d', '\u0937', '\u093f', '\u200c', '\u0e01', '\u0e33', '\u1100', '\uac00', '\uac01', '\u20e3', '\u{1f3f4}', '\u{e0067}', '\u{e007f}', '\u00a9', '\u0d15', '\u0d4d', '\u0d4e',
    ]
    for (let run = 0; run < 20_000; run += 1) {
      const text = `x${Array.from({ length: 2 + next(7) }, () => pool[next(pool.length)] ?? '').join('')}`
      expect(signsOf(text).map((sign) => sign.text), JSON.stringify(text)).toEqual(Array.from(segmenter.segment(text), ({ segment }) => segment))
    }
  })
})

describe('TERM-03 single characters', () => {
  it('keep the width of Unicode 11, apart from emoji that came later', () => {
    const others: string[] = []
    for (let code = 0x20; code < 0x20000; code += 1) {
      if (code >= 0xd800 && code <= 0xdfff) continue
      const char = String.fromCodePoint(code)
      if (textWidth(char) !== Math.max(1, unicode11.wcwidth(code))) others.push(char)
    }
    expect(others.filter((char) => !/^\p{Emoji_Presentation}$/u.test(char))).toEqual([])
    expect(others.every((char) => textWidth(char) === 2)).toBe(true)
  })

  it('a character without a width goes to the one before, as it always has', () => {
    expect(signsOf('a\u200bb').map(({ text }) => text)).toEqual(['a\u200b', 'b'])
    expect(signsOf('a\u200eb').map(({ text }) => text)).toEqual(['a\u200e', 'b'])
    // An Arabic sign that would take the digits after it along is on the letter before it already.
    expect(signsOf('a\u060012').map(({ text }) => text)).toEqual(['a\u0600', '1', '2'])
  })

  it('a text is as wide as its characters, but never wider than two columns', () => {
    // Thai and Hindi: a vowel that takes a column of its own for every program that does not know clusters.
    expect(signsOf('\u0e01\u0e33')).toEqual([{ text: '\u0e01\u0e33', width: 2 }])
    expect(signsOf('\u0915\u094d\u0937\u093f')).toEqual([{ text: '\u0915\u094d\u0937\u093f', width: 2 }])
  })
})
