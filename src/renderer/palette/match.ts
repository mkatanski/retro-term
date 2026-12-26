import { wordsOf } from './fold'

/** The words of a thing, ready to be compared. */
export interface WordIndex {
  /** What it is called; it may have several names. */
  readonly names: readonly (readonly string[])[]
  /** What else is said about it. */
  readonly others: readonly string[]
}

export interface Searchable {
  readonly index: WordIndex
  /** It is only about another thing of the list, and stands behind everything that is not. */
  readonly isLast: boolean
}

export const indexOf = (names: readonly string[], others: readonly string[]): WordIndex =>
  ({ names: names.map(wordsOf), others: others.flatMap(wordsOf) })

/** How well a text fits, the best first. */
const Fit = { Same: 0, Beginning: 1, Word: 2, Initials: 3, Inside: 4, Other: 5, InsideOther: 6, None: 7 } as const

/**
 * Whether a part is made of the beginnings of words that follow each other: `nc` and `newch` of "New Channel". Looks at each
 * pair of a word and a place in the part once.
 */
function isOfBeginnings(part: string, words: readonly string[]): boolean {
  /** How far into the part one can get with the words so far. */
  let reached = new Set<number>()
  for (const word of words) {
    const next = new Set<number>()
    // Any word may be the first one.
    for (const from of [0, ...reached]) {
      for (let length = 1; length <= word.length && word[length - 1] === part[from + length - 1]; length += 1) next.add(from + length)
    }
    if (next.has(part.length)) return true
    reached = next
  }
  return false
}

function fitOfPart(part: string, name: readonly string[], others: readonly string[]): number {
  if (name.some((word) => word.startsWith(part))) return Fit.Word
  if (isOfBeginnings(part, name)) return Fit.Initials
  if (name.some((word) => word.includes(part))) return Fit.Inside
  if (others.some((word) => word.startsWith(part))) return Fit.Other
  return others.some((word) => word.includes(part)) ? Fit.InsideOther : Fit.None
}

function fitOf(parts: readonly string[], { names, others }: WordIndex): number {
  const text = parts.join(' ')
  return Math.min(...names.map((name) => {
    const whole = name.join(' ')
    if (whole === text) return Fit.Same
    // It is as good as its worst part.
    return whole.startsWith(text) ? Fit.Beginning : Math.max(...parts.map((part) => fitOfPart(part, name, others)))
  }))
}

/** The things that every part of the text fits, the best first and otherwise in their own order. Null when there is nothing to look for. */
export function rank<Thing extends Searchable>(things: readonly Thing[], text: string): Thing[] | null {
  const parts = wordsOf(text)
  if (parts.length === 0) return null
  return things
    .map((thing) => ({ thing, fit: fitOf(parts, thing.index) }))
    .filter(({ fit }) => fit < Fit.None)
    // Sorting is stable: what fits equally well stays in the order of the list.
    .sort((a, b) => Number(a.thing.isLast) - Number(b.thing.isLast) || a.fit - b.fit)
    .map(({ thing }) => thing)
}
