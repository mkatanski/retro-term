import { describe, expect, it } from 'vitest'
import { wordsOf } from './fold'

describe('PAL-02 text without case and accents', () => {
  it.each([
    ['New Channel', ['new', 'channel']],
    ['TEXT & KEYS', ['text', 'keys']],
    ['Burn-in', ['burn', 'in']],
    ['ZAŻÓŁĆ gęślą jaźń', ['zazolc', 'gesla', 'jazn']],
    ['Łódź Đorđe Ørsted', ['lodz', 'dorde', 'orsted']],
    // The same letter as one sign and as a letter with an accent of its own.
    ['café cafe\u0301', ['cafe', 'cafe']],
    ['~/work/retro-term', ['work', 'retro', 'term']],
    ['日本 語', ['日本', '語']],
    ['P7', ['p7']],
    [' / ', []],
    ['', []],
  ])('%s', (text, words) => { expect(wordsOf(text)).toEqual(words) })
})
