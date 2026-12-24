const ESC = '\x1b'
const BEL = '\x07'
const ST = `${ESC}\\`
/** Characters that end an OSC sequence: BEL, ESC and C1 ST regularly, CAN and SUB by cancelling it. */
const ENDS = `${BEL}${ESC}\x9c\x18\x1a`

const COMPLETE = new RegExp(`${ESC}\\]1[01];[^${ENDS}]*([${BEL}${ESC}\x9c])`, 'g')
const UNFINISHED = new RegExp(`${ESC}(?:\\](?:1(?:[01](?:;[^${ENDS}]*)?)?)?)?$`)
/** No colour query is this long. */
const LONGEST = 256

/**
 * How the colour queries in the output of a program ended. xterm answers with the terminator of the question, and
 * scripts that read up to it depend on that; the parser does not tell its handlers which one it was.
 */
export class QueryTerminators {
  private unfinished = ''
  private readonly ends: string[] = []

  /** Has to see everything the parser will see, before it does. */
  watch(data: string): void {
    if (this.unfinished === '' && !data.includes(ESC)) return
    const text = this.unfinished + data
    for (const [, end] of text.matchAll(COMPLETE)) this.ends.push(end === BEL ? BEL : ST)
    const rest = UNFINISHED.exec(text)?.[0] ?? ''
    this.unfinished = rest.length > LONGEST ? '' : rest
  }

  /** The end of the next query, in the order in which the parser meets them. */
  next(): string {
    return this.ends.shift() ?? ST
  }
}
