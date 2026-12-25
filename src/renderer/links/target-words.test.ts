import { describe, expect, it } from 'vitest'
import { targetWords } from './target-words'

describe('targetWords', () => {
  it.each([
    ['https://example.com/a?b=c#d', 'https://example.com/a?b=c#d'],
    ['https://google.com@evil.example/', 'https://google.com@evil.example/'],
    ['mailto:me@example.com', 'mailto:me@example.com'],
    // A Cyrillic letter that looks like the Latin one.
    ['https://p\u0430ypal.com/', 'https://xn--pypal-4ve.com/'],
    ['https://example.com/zażółć', 'https://example.com/za%C5%BC%C3%B3%C5%82%C4%87'],
    ['https://example.com/\u202egnp.exe', 'https://example.com/%E2%80%AEgnp.exe'],
    ['https://exa\u200bmple.com/', 'https://example.com/'],
  ])('LINK-03 tells where %j leads', (target, words) => {
    expect(targetWords(target)).toBe(words)
  })

  it('LINK-03 leaves nothing in it that is not plain to see', () => {
    for (const target of ['http://\u0430 b', 'https://[\u202e', 'https://e.com/\x1b[2J', 'ftp://a\x9bb\u2066']) {
      expect(targetWords(target)).toMatch(/^[\x20-\x7e]+$/)
    }
  })
})
