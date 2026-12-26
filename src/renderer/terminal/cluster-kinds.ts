/** What a character does to the ones around it when text is divided into grapheme clusters (UAX #29). */
export const Kind = {
  /** Begins a cluster, and the next letter begins another one. */
  Plain: 1,
  /** A mark: goes to whatever is before it. */
  Extend: 2,
  /** A mark that ends a chain of Indic consonants (ZWNJ). */
  ExtendOnly: 3,
  /** A mark that ends a chain of emoji, too: most Indic vowels. */
  Spacing: 4,
  Joiner: 5,
  /** U+FE0F: the character before it is meant as an emoji. */
  EmojiSelector: 6,
  /** Joins two Indic consonants. */
  Linker: 7,
  Consonant: 8,
  /** Goes to nothing, and nothing goes to it. */
  Control: 9,
  /** Goes to whatever comes after it. */
  Prepend: 10,
  /** Korean letters, and syllables without and with an end. */
  HangulL: 11,
  HangulV: 12,
  HangulT: 13,
  HangulLV: 14,
  HangulLVT: 15,
  /** Half of a flag. */
  Regional: 16,
  /** An emoji or something like it: joiners join these. */
  Pictograph: 17,
} as const
export type Kind = (typeof Kind)[keyof typeof Kind]

const JOINER = '\u200d'
const EMOJI = '\u{1f469}'
const KA = '\u0915'
const VIRAMA = '\u094d'
const HANGUL_L = '\u1100'
const HANGUL_V = '\u1161'
const HANGUL_T = '\u11a8'

const PICTOGRAPH = /^\p{Extended_Pictographic}$/u
const REGIONAL = /^\p{Regional_Indicator}$/u

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })
const isOneCluster = (text: string): boolean => segmenter.segment(text).containing(0)?.segment.length === text.length

function markKind(char: string): Kind {
  if (isOneCluster(KA + char + KA)) return Kind.Linker
  if (!isOneCluster(EMOJI + char + JOINER + EMOJI)) return Kind.Spacing
  return isOneCluster(KA + VIRAMA + char + KA) ? Kind.Extend : Kind.ExtendOnly
}

/** Korean, or null. */
function hangulKind(char: string): Kind | null {
  if (isOneCluster(HANGUL_L + char)) {
    if (isOneCluster(HANGUL_V + char)) return Kind.HangulV
    if (!isOneCluster(char + HANGUL_V)) return Kind.HangulLVT
    return isOneCluster(char + HANGUL_T) ? Kind.HangulLV : Kind.HangulL
  }
  return isOneCluster(HANGUL_V + char) ? Kind.HangulT : null
}

/**
 * JavaScript does not tell the property itself, but its segmenter knows it: this tries out beside which characters it
 * keeps this one. That takes microseconds, so nobody should ask twice.
 */
export function kindOf(char: string): Kind {
  if (char === JOINER) return Kind.Joiner
  if (char === '\ufe0f') return Kind.EmojiSelector
  if (REGIONAL.test(char)) return Kind.Regional
  if (PICTOGRAPH.test(char)) return Kind.Pictograph
  if (isOneCluster(`a${char}`)) return markKind(char)
  if (isOneCluster(`${char}a`)) return Kind.Prepend
  if (!isOneCluster(`${char}\u0301`)) return Kind.Control
  if (isOneCluster(KA + VIRAMA + char)) return Kind.Consonant
  return hangulKind(char) ?? Kind.Plain
}
