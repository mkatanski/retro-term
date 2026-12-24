const ESC = '\x1b'
const RETURN_AND_CSI = `\r${ESC}[`
/** ECH with more columns than any line has: xterm stops at the end of the line. */
const ERASE_CHARACTERS = '9999X'
/** Enough for a character and the colours zsh puts around it. */
const LOOK_BACK = 64

const COLORS_AT_END = new RegExp(`(?:${ESC}\\[[\\d;:]*m)+$`)
const SEQUENCE_AT_END = new RegExp(`${ESC}(?:\\[[0-?]*[ -/]*[@-~]|[ -/]*[0-~])$`)
const CHARACTER_AT_END = /[^\p{Cc}]$/u

function endsWithCharacter(text: string): boolean {
  const plain = text.replace(COLORS_AT_END, '')
  return CHARACTER_AT_END.test(plain) && !SEQUENCE_AT_END.test(plain)
}

/**
 * Keeps typed lines whole. zsh takes a line to the next row by printing one more character, then returns and
 * erases the row with EL. For xterm an erased first column means that the row no longer continues the one above,
 * so the line would be copied and rewrapped in two pieces (INPUT-05, TERM-11). ECH erases the same cells and
 * leaves that alone. An erasure after anything but a printed character is a row being given up and stays as it is.
 */
export class SoftWraps {
  /** The end of the output so far: the sequence may arrive in pieces. */
  private seen = ''

  /** Has to be given all output, in order. Returns what the parser should get in its place. */
  keep(data: string): string {
    const text = this.seen + data
    let result = ''
    let from = this.seen.length
    for (let at = text.indexOf(RETURN_AND_CSI); at >= 0; at = text.indexOf(RETURN_AND_CSI, at + 1)) {
      const parameter = at + RETURN_AND_CSI.length
      const final = text[parameter] === '0' ? parameter + 1 : parameter
      if (final < from || text[final] !== 'K' || !endsWithCharacter(text.slice(Math.max(0, at - LOOK_BACK), at))) continue
      result += text.slice(from, final) + ERASE_CHARACTERS
      from = final + 1
    }
    this.seen = text.slice(-LOOK_BACK)
    return result === '' ? data : result + text.slice(from)
  }
}
