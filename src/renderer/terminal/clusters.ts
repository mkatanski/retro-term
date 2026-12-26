import type { IUnicodeVersionProvider } from '@xterm/headless'
import { Kind, kindOf } from './cluster-kinds'
import { unicode11 } from './unicode-11'

/**
 * xterm asks for the properties of each character it writes, and gives back those of the one before: bit 0 says that
 * both are one sign, bits 1 and 2 are the columns of that sign, the rest is ours. We keep there what the next
 * character has to know about the cluster so far.
 */
const JOINED = 1
const WIDTH_SHIFT = 1
const WIDTH_MASK = 3
const STATE_SHIFT = 3

/** Whether a character went to the sign before it. */
export const isJoined = (properties: number): boolean => (properties & JOINED) !== 0
/** Columns of the sign that a character belongs to. */
export const widthOf = (properties: number): number => (properties >> WIDTH_SHIFT) & WIDTH_MASK

const State = {
  /** The next character belongs to this one, whatever it is. */
  Prepended: 1 << 0,
  /** An Indic consonant, and whether it is linked to the next one. */
  Consonant: 1 << 1,
  Linked: 1 << 2,
  /** An emoji, and whether a joiner stands behind it. */
  Pictograph: 1 << 3,
  JoinedOn: 1 << 4,
  HalfFlag: 1 << 5,
  HangulL: 1 << 6,
  HangulV: 1 << 7,
  HangulT: 1 << 8,
  /** The last character is an emoji if U+FE0F follows. */
  MaybeEmoji: 1 << 9,
  /** The last character was U+FE0F: with U+20E3 behind it a digit is a keycap. */
  Selected: 1 << 10,
} as const

const FIRST_STATE: Readonly<Partial<Record<Kind, number>>> = {
  [Kind.Prepend]: State.Prepended,
  [Kind.Consonant]: State.Consonant,
  [Kind.Pictograph]: State.Pictograph,
  [Kind.Regional]: State.HalfFlag,
  [Kind.HangulL]: State.HangulL,
  [Kind.HangulV]: State.HangulV,
  [Kind.HangulLV]: State.HangulV,
  [Kind.HangulT]: State.HangulT,
  [Kind.HangulLVT]: State.HangulT,
}

/** The kinds that go to the character before them only after one of these; marks always do, the rest never. */
const JOINS_AFTER: Readonly<Partial<Record<Kind, number>>> = {
  [Kind.Pictograph]: State.JoinedOn,
  [Kind.Regional]: State.HalfFlag,
  [Kind.Consonant]: State.Linked,
  [Kind.HangulL]: State.HangulL,
  [Kind.HangulV]: State.HangulL | State.HangulV,
  [Kind.HangulLV]: State.HangulL,
  [Kind.HangulLVT]: State.HangulL,
  [Kind.HangulT]: State.HangulV | State.HangulT,
}

const isMark = (kind: number): boolean => kind >= Kind.Extend && kind <= Kind.Linker

/** State of a cluster after one more character. */
function stateAfter(state: number, kind: number): number {
  switch (kind) {
    case Kind.Extend:
      return state & (State.Consonant | State.Linked | State.Pictograph)
    case Kind.EmojiSelector:
      return (state & (State.Consonant | State.Linked | State.Pictograph)) | State.Selected
    case Kind.ExtendOnly:
      return state & State.Pictograph
    case Kind.Joiner:
      return (state & (State.Consonant | State.Linked)) | ((state & State.Pictograph) === 0 ? 0 : State.JoinedOn)
    case Kind.Linker:
      return (state & (State.Pictograph | State.Consonant)) | ((state & State.Consonant) === 0 ? 0 : State.Linked)
    case Kind.Spacing:
      return 0
    case Kind.Regional:
      return (state & State.HalfFlag) === 0 ? State.HalfFlag : 0
    default:
      return FIRST_STATE[kind as Kind] ?? 0
  }
}

// What is known of a character: its kind, its columns, and whether U+FE0F makes an emoji of it.
const KIND_MASK = 0x1f
const COLUMNS_SHIFT = 5
const EMOJI = 1 << 7
const PAGE_BITS = 8
const PAGE_SIZE = 1 << PAGE_BITS

const pages: (Uint8Array | undefined)[] = []

function learn(code: number, page: Uint8Array): number {
  const char = String.fromCodePoint(code)
  const kind = kindOf(char)
  // Half a flag takes one column, so that a whole one takes two. Emoji newer than Unicode 11 are as wide as all others.
  const columns = kind !== Kind.Regional && /^\p{Emoji_Presentation}$/u.test(char) ? 2 : unicode11.wcwidth(code)
  const known = kind | (columns << COLUMNS_SHIFT) | (/^\p{Emoji}$/u.test(char) ? EMOJI : 0)
  page[code & (PAGE_SIZE - 1)] = known
  return known
}

function lookUp(code: number): number {
  const page = (pages[code >> PAGE_BITS] ??= new Uint8Array(PAGE_SIZE))
  const known = page[code & (PAGE_SIZE - 1)] ?? 0
  return known === 0 ? learn(code, page) : known
}

const KEYCAP = 0x20e3
const ONE_COLUMN = 1 << WIDTH_SHIFT
const TAKES_NEXT = State.Prepended << STATE_SHIFT

/** Most text is ASCII, and always the same answer makes the parser faster than any table (NFR-01). */
function charProperties(code: number, preceding: number): number {
  const isFree = (preceding & TAKES_NEXT) === 0
  if (code < 0x7f && code >= 0x20 && isFree) return ONE_COLUMN
  const known = lookUp(code)
  const kind = known & KIND_MASK
  const columns = (known >> COLUMNS_SHIFT) & WIDTH_MASK
  if (isFree && kind === Kind.Plain && columns !== 0) return columns << WIDTH_SHIFT

  const before = widthOf(preceding)
  const isEmoji = (known & EMOJI) === 0 ? 0 : State.MaybeEmoji
  if (before !== 0) {
    const state = preceding >> STATE_SHIFT
    if (isMark(kind) || (!isFree && kind !== Kind.Control) || (state & (JOINS_AFTER[kind as Kind] ?? 0)) !== 0) {
      // As wide as its characters, so that programs which count those agree with us as often as they can.
      const isWide = (kind === Kind.EmojiSelector && (state & State.MaybeEmoji) !== 0) || (code === KEYCAP && (state & State.Selected) !== 0)
      const width = isWide ? 2 : Math.min(2, before + columns)
      return ((stateAfter(state, kind) | isEmoji) << STATE_SHIFT) | (width << WIDTH_SHIFT) | JOINED
    }
    // It has no column of its own and goes to the sign before, but belongs to no cluster.
    if (columns === 0) return (before << WIDTH_SHIFT) | JOINED
  }
  return ((stateAfter(0, kind) | isEmoji) << STATE_SHIFT) | (columns << WIDTH_SHIFT)
}

/** Tells xterm which characters are one sign in one place, and how many columns that takes (TEXT-08). */
export const clusters: IUnicodeVersionProvider = {
  version: 'clusters',
  wcwidth: (code) => unicode11.wcwidth(code),
  charProperties,
}

/** What the terminal writes in one place. */
export interface Sign {
  readonly text: string
  /** Columns; 0 for a mark that has nothing to go to. */
  readonly width: number
}

/** A text as the terminal writes it: one sign after the other. */
export function signsOf(text: string): readonly Sign[] {
  const signs: Sign[] = []
  let properties = 0
  let sign = ''
  for (const char of text) {
    const width = widthOf(properties)
    properties = charProperties(char.codePointAt(0) ?? 0, properties)
    if (isJoined(properties)) sign += char
    else {
      if (sign !== '') signs.push({ text: sign, width })
      sign = char
    }
  }
  if (sign !== '') signs.push({ text: sign, width: widthOf(properties) })
  return signs
}
