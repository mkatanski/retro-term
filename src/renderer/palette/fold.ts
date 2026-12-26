/** Letters whose stroke is no accent to Unicode, and those that are two letters. */
const PLAIN_LETTERS: Readonly<Record<string, string>> = { ł: 'l', đ: 'd', ø: 'o', ß: 'ss', æ: 'ae', œ: 'oe' }

/** Without case and accents: "ZAŻÓŁĆ" is "zazolc". */
const fold = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[łđøßæœ]/g, (letter) => PLAIN_LETTERS[letter] ?? letter)

/** The words of a text as they are compared; signs only part them. */
export const wordsOf = (text: string): readonly string[] => fold(text).match(/[\p{L}\p{N}]+/gu) ?? []
