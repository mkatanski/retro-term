/**
 * Two marks that show which part of the screen a program has, when something like tmux stands between it and us (`part.set`
 * in docs/api.md). They are letters, so whatever moves the text moves them, too. `sdk/retro-term.mjs` writes them; a test
 * keeps the two in step.
 */

/** Of the private area. Never drawn, copied or read out as a letter. */
export const MARK = '\u{10eeed}'
/** One for each hexadecimal digit, on top of the letter. All of them are among those that pictures in tmux use, and take two bytes. */
export const MARK_SIGNS: readonly string[] = [
  0x0305, 0x030d, 0x030e, 0x0310, 0x0312, 0x033d, 0x033e, 0x033f, 0x0346, 0x034a, 0x034b, 0x034c, 0x0350, 0x0351, 0x0352, 0x0357,
].map((code) => String.fromCodePoint(code))
/** Digits in one mark. tmux keeps no more than 21 bytes in a cell, and this makes 20. */
export const MARK_DIGITS = 8

/** The part of a screen that belongs to a program. */
export interface ScreenPart {
  /** 16 hexadecimal digits by chance: the first half stands in the first cell of the part, the other one in its last. */
  readonly marks: string
  /** Its size as the program knows it. While the marks are further apart, or closer, nobody can tell where it is. */
  readonly cols: number
  readonly rows: number
}

export const isMarks = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{16}$/.test(value)

/** What the program writes into the first and into the last cell. */
export function marksOf(marks: string): readonly [first: string, last: string] {
  const mark = (digits: string): string => MARK + [...digits].map((digit) => MARK_SIGNS[Number.parseInt(digit, 16)] ?? '').join('')
  return [mark(marks.slice(0, MARK_DIGITS)), mark(marks.slice(MARK_DIGITS))]
}
