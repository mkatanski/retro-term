/** Control characters that must not reach a shell from a paste: all but Tab and CR, both C0 and C1. */
const UNSAFE = /[^\P{Cc}\t\r]/gu

const PASTE_START = '\x1b[200~'
const PASTE_END = '\x1b[201~'

/**
 * Text as a terminal types it: line ends are CR. Without ESC and CSI left in it,
 * a paste cannot contain the end marker, so nothing in it can pass for typed input.
 */
export function encodePaste(text: string, bracketed: boolean): string {
  const clean = text.replace(/\r\n|\n/g, '\r').replace(UNSAFE, '')
  if (clean === '') return ''
  return bracketed ? PASTE_START + clean + PASTE_END : clean
}
