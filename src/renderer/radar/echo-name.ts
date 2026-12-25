const ELLIPSIS = '…'
/** Nothing behind this is ever looked at. */
const LONGEST_INPUT = 64
const WORD_END = /[ .-]/
const TRAILING_SEPARATORS = /[ .\-_(]+$/

/** Latin letters, digits and signs: one cell each, left to right, no control over the screen. */
const isPlain = (code: number): boolean => (code >= 0x21 && code <= 0x7e) || (code >= 0xa1 && code <= 0x24f && code !== 0xad)

function plain(name: string): string {
  const chars = [...name.slice(0, LONGEST_INPUT * 2)].slice(0, LONGEST_INPUT).map((char) => {
    const code = char.codePointAt(0) ?? 0
    if (char === ' ' || char === '\t' || char === '\n' || char === '\r' || code === 0xa0) return ' '
    return isPlain(code) ? char : '?'
  })
  return chars.join('').replace(/ +/g, ' ').trim()
}

/** `com.apple.WebKit.WebContent` is known as `WebContent`. */
function withoutDomain(name: string): string {
  if (name.includes(' ')) return name
  const parts = name.split('.').filter((part) => part !== '')
  const last = parts.at(-1)
  return parts.length >= 3 && last !== undefined && last.length > 3 ? last : name
}

/** A process name for a label of at most `max` cells: cut at the end of a word where there is one. */
export function echoName(name: string, max: number): string {
  const width = Math.max(1, Math.floor(max))
  const clean = plain(name)
  if (clean === '') return '?'
  if (clean.length <= width) return clean
  const short = withoutDomain(clean)
  if (short.length <= width) return short

  const room = width - 1
  const head = short.slice(0, room)
  const next = short.charAt(room)
  let end = room
  if (!WORD_END.test(next)) {
    const lastBreak = Math.max(head.lastIndexOf(' '), head.lastIndexOf('.'), head.lastIndexOf('-'))
    if (lastBreak >= room / 2) end = lastBreak
  }
  return head.slice(0, end).replace(TRAILING_SEPARATORS, '') + ELLIPSIS
}
