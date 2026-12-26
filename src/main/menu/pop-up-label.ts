const LONGEST = 40
const END = 16
/** Marks that turn the reading direction, and other kinds of line ends. */
const MISLEADING = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\u2028\u2029]/gu

/** What an item of the menu does, and with what: text of a program, which may be long and mean harm. */
export function quotedLabel(action: string, name: string): string {
  const letters = [...name.replace(MISLEADING, '')]
  const short = letters.length <= LONGEST ? letters : [...letters.slice(0, LONGEST - END - 1), '…', ...letters.slice(-END)]
  return `${action} "${short.join('')}"`
}
