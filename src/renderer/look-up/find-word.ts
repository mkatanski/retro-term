import { isWord, MAX_WORD_LENGTH } from '@shared/look-up'
import { findAddress, type TextRange } from '../links'

const LETTERS = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu
/** Beside letters these make an identifier, a hash or a number of a version. */
const NOT_LANGUAGE = /[\p{N}_]/u
const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' })

/**
 * The word of a language (APP-16) that the character at `at` is part of. What Chromium takes for one is wider, but
 * nobody looks up "x86", "my_name" or the parts of an address.
 */
export function findWord(text: string, at: number): TextRange | null {
  const start = Math.max(0, at - MAX_WORD_LENGTH - 1)
  const near = text.slice(start, at + MAX_WORD_LENGTH + 1)
  for (const { index, 0: letters } of near.matchAll(LETTERS)) {
    const from = start + index
    const to = from + letters.length
    if (at < from) return null
    if (at >= to) continue
    if (NOT_LANGUAGE.test(text.charAt(from - 1)) || NOT_LANGUAGE.test(text.charAt(to)) || findAddress(text, at) !== null) return null
    // Some languages write their words without blanks.
    const segment = segmenter.segment(letters).containing(at - from)
    return segment?.isWordLike === true && isWord(segment.segment) ? { from: from + segment.index, to: from + segment.index + segment.segment.length } : null
  }
  return null
}
