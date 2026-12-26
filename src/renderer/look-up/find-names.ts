import { isFileName, MAX_NAME_LENGTH, MAX_NAMES } from '@shared/look-up'
import type { TextRange } from '../links'

/** A name may have blanks in it. It is tried with as many words before and behind the one under the pointer. */
const MOST_NEIGHBOURS = 4
const QUOTES: readonly (readonly [string, string])[] = [["'", "'"], ['"', '"'], ['`', '`'], ['“', '”'], ['‘', '’'], ['«', '»']]
const BEFORE_NAME = '([{<"\'`“‘«'
/** The last four are what `ls -F` writes behind a name. */
const BEHIND_NAME = ')]}>"\'`”’»,;:.!?*@=|'
const BLANK = /\s/
/** What programs draw frames with. */
const FRAME = /[\p{Cc}\u2500-\u259f]/u

/**
 * What the text around the character at `at` may name as a file (APP-16), the longest readings first. Which of them
 * exists, main finds out.
 */
export function findNames(text: string, at: number): readonly string[] {
  if (at >= text.length || BLANK.test(text.charAt(at))) return []
  // No name reaches further, however long the line is (NFR-09).
  const start = Math.max(0, at - MAX_NAME_LENGTH)
  const near = text.slice(start, at + MAX_NAME_LENGTH)
  const pointed = at - start
  const words = wordsIn(near, runAround(near, pointed))
  const own = words.findIndex(({ from, to }) => pointed >= from && pointed < to)
  const word = words[own]
  if (word === undefined) return []

  const phrases: TextRange[] = []
  for (let first = Math.max(0, own - MOST_NEIGHBOURS); first <= own; first += 1) {
    for (let last = own; last <= Math.min(words.length - 1, own + MOST_NEIGHBOURS); last += 1) {
      if (first < last) phrases.push({ from: words[first]?.from ?? word.from, to: words[last]?.to ?? word.to })
    }
  }
  phrases.sort((a, b) => b.to - b.from - (a.to - a.from))
  const read = (range: TextRange): string[] => readings(near.slice(range.from, range.to), pointed - range.from)
  const alone = unique(read(word))
  return unique([...unique([...quotedAround(near, pointed).flatMap(read), ...phrases.flatMap(read)]).slice(0, MAX_NAMES - alone.length), ...alone])
}

const unique = (names: readonly string[]): readonly string[] => [...new Set(names)].filter(isFileName)

/** The text around a position up to two blanks or a frame, which end every name. */
function runAround(text: string, at: number): TextRange {
  const isBlank = (index: number): boolean => index < 0 || index >= text.length || BLANK.test(text.charAt(index))
  let from = at
  let to = at + 1
  while (from > 0 && !FRAME.test(text.charAt(from - 1)) && !(isBlank(from - 1) && isBlank(from - 2))) from -= 1
  while (to < text.length && !FRAME.test(text.charAt(to)) && !(isBlank(to) && isBlank(to + 1))) to += 1
  return { from, to }
}

/** A blank behind a backslash belongs to the word. */
function wordsIn(text: string, { from, to }: TextRange): readonly TextRange[] {
  const words: TextRange[] = []
  let begin = from
  for (let index = from; index <= to; index += 1) {
    if (index < to && (!BLANK.test(text.charAt(index)) || (index > begin && text.charAt(index - 1) === '\\'))) continue
    if (index > begin) words.push({ from: begin, to: index })
    begin = index + 1
  }
  return words
}

/** What stands between two quotes, whatever it is. */
function quotedAround(text: string, at: number): readonly TextRange[] {
  return QUOTES.flatMap(([open, close]) => {
    const from = at === 0 ? -1 : text.lastIndexOf(open, at - 1)
    const to = text.indexOf(close, at)
    return from < 0 || to <= at ? [] : [{ from: from + 1, to }]
  })
}

/** A name as it stands there, without the punctuation around it, and without what compilers and grep write behind it. */
function readings(raw: string, at: number): string[] {
  const colon = raw.indexOf(':', at)
  const read = [raw, withoutPunctuation(raw, at), ...(colon < 0 ? [] : [withoutPunctuation(raw.slice(0, colon), at)])]
  return read.flatMap((name) => (name.includes('\\') ? [name, name.replace(/\\(.)/gu, '$1')] : [name]))
}

/** The character at `at` stays, whatever it is. */
function withoutPunctuation(text: string, at: number): string {
  let from = 0
  let to = text.length
  while (from < at && BEFORE_NAME.includes(text.charAt(from))) from += 1
  while (to - 1 > at && BEHIND_NAME.includes(text.charAt(to - 1))) to -= 1
  return text.slice(from, to)
}
