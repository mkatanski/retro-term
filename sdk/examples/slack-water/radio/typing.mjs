// The line that is being typed, key by key.

const LONGEST = 24
/** What takes one column in every terminal. */
const LETTER = /^[ -~\u00a1-\u00ac\u00ae-\u024f]$/

/** The line after one more key. */
export function typeKey(line, { name, text = '', ctrl = false }) {
  if (name === 'backspace') return line.slice(0, -1)
  if (ctrl || line.length >= LONGEST) return line
  if (name === 'space') return `${line} `
  return LETTER.test(text) ? line + text.toUpperCase() : line
}

/** The ship that a line begins with. A letter that begins a word is none: SLOW is not for ship S. */
export const shipIn = (line) => /^[A-Z](?![A-Z])/.exec(line)?.[0]
