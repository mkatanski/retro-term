import { describe, expect, it } from 'vitest'
import { findWord } from './find-word'

/** The word at the first `^` below the text. */
const at = (text: string, mark: string): string | null => {
  const word = findWord(text, mark.indexOf('^'))
  return word === null ? null : text.slice(word.from, word.to)
}

describe('findWord', () => {
  it.each([
    ['see the dictionary now', '         ^', 'dictionary'],
    ['see the dictionary now', '        ^', 'dictionary'],
    ['see the dictionary now', '                 ^', 'dictionary'],
    ['zażółć gęślą jaźń', '         ^', 'gęślą'],
    ["they don't know", '         ^', "don't"],
    ['they don’t know', '         ^', 'don’t'],
    ["the 'quoted' word", '     ^', 'quoted'],
    ['(alpha) beta', '  ^', 'alpha'],
    ['well-known', '     ^', 'known'],
    ['src/renderer/links', '     ^', 'renderer'],
    ['error: failed.', '^', 'error'],
    ['macOS getUserName', '^', 'macOS'],
    ['cafe\u0301 noir', '^', 'cafe\u0301'],
  ])('APP-16 in %j', (text, mark, word) => {
    expect(at(text, mark)).toBe(word)
  })

  it('APP-16 cuts text without blanks where its words end', () => {
    const word = at('今日は良い天気です', '     ^') ?? ''
    expect(word).toContain('天')
    expect(word.length).toBeLessThan(9)
  })

  it.each([
    ['a blank', 'one two', '   ^'],
    ['punctuation', 'one, two', '   ^'],
    ['a number', 'line 1234', '     ^'],
    ['a hash', 'commit 3e51aae', '         ^'],
    ['part of an identifier', 'my_name x', '    ^'],
    ['an address', 'at https://example.com/path', '              ^'],
    ['a mail address', 'mailto:me@example.com', '              ^'],
    ['what is behind the text', 'one', '      ^'],
  ])('APP-16 finds none at %s', (_, text, mark) => {
    expect(at(text, mark)).toBeNull()
  })

  it('NFR-09 a run of letters without end is no word, and costs nothing', () => {
    const text = 'a'.repeat(100_000)
    const started = performance.now()
    expect(findWord(text, 50_000)).toBeNull()
    expect(findWord(text, 0)).toBeNull()
    expect(performance.now() - started).toBeLessThan(200)
  })
})
