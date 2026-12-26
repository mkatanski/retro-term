const ESC = '\x1b'
const BEL = '\x07'
const ST = `${ESC}\\`
const CANCELS = '\x18\x1a'
/** Characters that end an OSC sequence: BEL, ESC and C1 ST regularly, CAN and SUB by cancelling it. */
const ENDS = `${BEL}${ESC}\x9c${CANCELS}`

/** OSC 4, 10 and 11: the sequences by which colours are asked for (TERM-08, COLOR-07). */
const BEGIN = new RegExp(`${ESC}\\](?:4|1[01])(?=[;${ENDS}])`, 'g')
const END = new RegExp(`[${ENDS}]`, 'g')
const UNFINISHED = new RegExp(`${ESC}(?:\\](?:4|1[01]?)?)?$`)
const LONGEST_BEGIN = `${ESC}]10`.length
const MANY = 1024

/**
 * How the colour queries in the output of a program ended. xterm answers with the terminator of the question, and
 * scripts that read up to it depend on that; the parser does not tell its handlers which one it was.
 */
export class QueryTerminators {
  /** The last characters, if a query may begin with them. */
  private tail = ''
  /** In the middle of a query, whose end is still to come. */
  private isInside = false
  private ends: string[] = []
  private taken = 0
  private unparsed = 0

  /** Has to see everything the parser will see, before it does. */
  watch(data: string): void {
    this.unparsed += 1
    if (!this.isInside && this.tail === '' && !data.includes(ESC)) return
    const text = this.tail + data
    let at = 0
    this.tail = ''
    for (;;) {
      if (!this.isInside) {
        BEGIN.lastIndex = at
        if (!BEGIN.test(text)) break
        at = BEGIN.lastIndex
        this.isInside = true
      }
      END.lastIndex = at
      const end = END.exec(text)
      if (end === null) return
      this.isInside = false
      if (!CANCELS.includes(end[0])) this.ends.push(end[0] === BEL ? BEL : ST)
      // An ESC may begin the next one.
      at = end[0] === ESC ? end.index : end.index + 1
    }
    this.tail = UNFINISHED.exec(text.slice(Math.max(at, text.length - LONGEST_BEGIN)))?.[0] ?? ''
  }

  /** The parser is through with what one call of `watch` was told of. */
  parsed(): void {
    this.unparsed -= 1
    // Should the parser have taken one for something else, the next answers end rightly again.
    if (this.unparsed === 0 && this.ends.length > 0) this.drop(this.ends.length)
  }

  /** The end of the next query, in the order in which the parser meets them. */
  next(): string {
    const end = this.ends[this.taken]
    if (end === undefined) return ST
    this.taken += 1
    // Moving a long list up for each of a flood would take for ever.
    if (this.taken >= MANY && this.taken * 2 > this.ends.length) this.drop(this.taken)
    return end
  }

  private drop(count: number): void {
    this.ends = this.ends.slice(count)
    this.taken = 0
  }
}
