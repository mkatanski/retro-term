import { MAX_LINK_LENGTH } from '@shared/links'

/** A part of a text, `to` exclusive. */
export interface TextRange {
  readonly from: number
  readonly to: number
}

const SCHEME = /(?<![\p{L}\p{N}])(?:(?:https?|ftp|file):\/\/|mailto:)/giu
/** Blanks, quotes, frames and what else no address holds as it is. */
const STOP = /[\s\p{Cc}\p{Cf}\p{Co}<>"`|\\\u2018-\u201f\u2026\u2500-\u259f«»‹›。、，；：！？（）「」『』【】《》]/u
const PUNCTUATION = ".,;:!?'*"
const COMPLETE = /^(?:[a-z]+:\/\/(?:[\p{L}\p{N}[/_~]|.*@)|mailto:[^@]+@.)/iu

const CLOSED_BY: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' }
const CLOSING = new Set(Object.values(CLOSED_BY))

/** Up to the first bracket without its other half. */
function balancedPart(text: string): string {
  const open: { readonly at: number; readonly closedBy: string }[] = []
  for (let at = 0; at < text.length; at += 1) {
    const char = text.charAt(at)
    const closedBy = CLOSED_BY[char]
    if (closedBy !== undefined) open.push({ at, closedBy })
    else if (CLOSING.has(char) && open.pop()?.closedBy !== char) return text.slice(0, Math.min(at, open[0]?.at ?? at))
  }
  return text.slice(0, open[0]?.at)
}

/** By hand: a pattern for the end of a text starts anew at each dot of a long row of them (NFR-09). */
function withoutPunctuationAtEnd(text: string): string {
  let end = text.length
  while (end > 0 && PUNCTUATION.includes(text.charAt(end - 1))) end -= 1
  return text.slice(0, end)
}

/** What of a text without blanks is one address, given that it begins with a scheme. */
function addressAtStart(text: string, isQuoted: boolean): string {
  const quoteEnd = isQuoted ? text.indexOf("'") : -1
  const unquoted = quoteEnd < 0 ? text : text.slice(0, quoteEnd)
  // Lists are written without blanks, too.
  const listEnd = unquoted.search(/[,;](?:https?|ftp|file|mailto):/i)
  const address = withoutPunctuationAtEnd(balancedPart(listEnd < 0 ? unquoted : unquoted.slice(0, listEnd)))
  return COMPLETE.test(address) ? address : ''
}

/** The word without blanks around a position, as far as an address can reach. */
function wordAround(text: string, at: number): TextRange {
  let from = at
  let to = at
  while (from > 0 && at - from < MAX_LINK_LENGTH && !STOP.test(text.charAt(from - 1))) from -= 1
  while (to < text.length && to - at <= MAX_LINK_LENGTH && !STOP.test(text.charAt(to))) to += 1
  return { from, to }
}

/** The address (LINK-01) that the character at `at` is part of. */
export function findAddress(text: string, at: number): TextRange | null {
  const { from, to } = wordAround(text, at)
  const word = text.slice(from, to)
  let next = 0
  for (const { index } of word.matchAll(SCHEME)) {
    if (from + index > at) return null
    // An address may hold another one.
    if (index < next) continue
    const { length } = addressAtStart(word.slice(index), word.charAt(index - 1) === "'")
    if (at < from + index + length) return length > MAX_LINK_LENGTH ? null : { from: from + index, to: from + index + length }
    next = index + length
  }
  return null
}
