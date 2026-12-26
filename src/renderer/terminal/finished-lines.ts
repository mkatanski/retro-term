import { isTyped } from '@shared/is-typed'
import type { IBuffer, IDisposable } from '@xterm/headless'
import { continuation } from './buffer-text'
import { LineNumbers } from './line-numbers'
import { withoutPlaceholders } from './placeholder'
import type { TerminalSession } from './terminal-session'

/** What was printed since the last time somebody asked. */
export interface FinishedText {
  /** All of it, or null when that is too much to read. */
  readonly lines: readonly string[] | null
  readonly count: number
  /** False when some went by uncounted. */
  readonly isExact: boolean
  readonly last: string
}

/** More than this and nobody wants to listen to all of it. */
const MOST_LINES = 20
const MOST_CHARACTERS = 1000
const LONGEST_LINE = 300
/** Rows read in one go. Of a flood only the rows are counted (NFR-09). */
const MOST_ROWS = 200

const isEnter = (data: string): boolean => data.includes('\r') && !data.startsWith('\x1b[200~')

/** Collects the lines that programs have finished: no prompt, nothing that the user types, no full-screen program (A11Y-05). */
export class FinishedLines {
  private readonly buffers: TerminalSession['engine']['buffer']
  private readonly numbers: LineNumbers
  private readonly subscriptions: readonly IDisposable[]
  /** The first line that has not been looked at. */
  private next = 0
  /** Where that is when the numbers begin again, because the lines are about to be wiped. */
  private startAgain: number | null = null
  /** The line that the user has typed in. */
  private typedLine = -1
  /** The shell shows its prompt; what is there belongs to it and to the user. */
  private isAtPrompt = false
  private lines: string[] = []
  private characters = 0
  private count = 0
  private isExact = true
  private last = ''

  constructor(session: Pick<TerminalSession, 'engine' | 'onInput'>) {
    const { parser, buffer } = session.engine
    this.buffers = buffer
    this.numbers = new LineNumbers(session.engine)
    this.next = this.cursorRow
    this.subscriptions = [
      { dispose: session.onInput((data) => { if (isTyped(data)) this.typed(data) }) },
      parser.registerOscHandler(133, (data) => {
        if (data.startsWith('A')) this.promptBegins()
        else if (data.startsWith('C')) this.commandBegins()
        return false
      }),
      parser.registerCsiHandler({ final: 'J' }, ([what = 0]) => {
        const { cursorX, cursorY } = buffer.active
        // What comes next stands where there were lines before.
        if (what === 2 || (what === 0 && cursorX === 0 && cursorY === 0)) this.goBackTo(() => this.topRow)
        else if (what === 3) this.goBackTo(() => this.cursorRow)
        return false
      }),
      parser.registerEscHandler({ final: 'c' }, () => {
        this.goBackTo(() => 0)
        return false
      }),
    ]
  }

  /** Looks at what is new. */
  collect(): void {
    if (this.isCovered) return
    this.follow()
    if (!this.isAtPrompt) this.read(this.startOf(this.cursorRow))
  }

  /** Null when there is nothing new. */
  take(): FinishedText | null {
    if (this.count === 0) return null
    const { lines, characters, count, isExact, last } = this
    this.lines = []
    this.characters = 0
    this.count = 0
    this.isExact = true
    this.last = ''
    return { lines: isExact && count === lines.length && characters <= MOST_CHARACTERS ? lines : null, count, isExact, last }
  }

  get isEmpty(): boolean {
    return this.count === 0
  }

  dispose(): void {
    for (const subscription of this.subscriptions) subscription.dispose()
    this.numbers.dispose()
  }

  private get topRow(): number {
    return this.numbers.dropped + this.buffers.active.baseY
  }

  private get cursorRow(): number {
    return this.topRow + this.buffers.active.cursorY
  }

  /** A full-screen program is there. The lines behind it wait. */
  private get isCovered(): boolean {
    return this.buffers.active.type === 'alternate'
  }

  /** Keeps the numbers right. */
  private follow(): void {
    const { numbers, startAgain } = this
    const { shape } = numbers
    this.startAgain = null
    if (numbers.update()) return
    this.typedLine = -1
    this.next = startAgain ?? 0
    if (startAgain !== null) return
    if (shape === numbers.shape) {
      // More has gone by than the terminal keeps. What it still has is counted as it is read.
      this.isExact = false
    } else {
      // The same text in other lines.
      this.next = this.startOf(this.cursorRow)
    }
  }

  /** Lines from this one on will be new, though they may stand where others were. */
  private goBackTo(row: () => number): void {
    if (this.isCovered) return
    this.collect()
    this.next = Math.min(this.next, row())
    this.startAgain = Math.max(0, this.next - this.topRow)
  }

  private typed(data: string): void {
    if (this.isCovered) return
    this.collect()
    this.typedLine = this.startOf(this.cursorRow)
    // Not every shell says when a command begins.
    if (!isEnter(data) || !this.isAtPrompt) return
    this.isAtPrompt = false
    this.next = this.typedLine
  }

  private promptBegins(): void {
    if (this.isCovered) return
    this.collect()
    if (!this.isAtPrompt) this.readOpenLine()
    this.isAtPrompt = true
    this.next = this.cursorRow
  }

  /** The last line of a command has no end when the prompt comes right after it. */
  private readOpenLine(): void {
    const { cursorX, cursorY, baseY } = this.buffers.active
    const isMarked = cursorX === 0 && this.buffers.active.getLine(baseY + cursorY)?.isWrapped === true
    if (cursorX > 0) this.read(this.cursorRow + 1)
    // zsh has put its mark there and moved on to the next row.
    else if (isMarked) this.read(this.cursorRow, (text) => text.replace(/[%#]$/, ''))
  }

  private commandBegins(): void {
    if (this.isCovered) return
    this.follow()
    this.isAtPrompt = false
    this.next = this.cursorRow
  }

  /** The first row of the line that a row belongs to, but none that has been read already. */
  private startOf(row: number): number {
    const { active } = this.buffers
    let start = row
    while (start > this.next && active.getLine(start - this.numbers.dropped)?.isWrapped === true) start -= 1
    return start
  }

  /** Reads up to a row, which is not part of it. */
  private read(end: number, tidy = (text: string): string => text): void {
    const { active } = this.buffers
    const { dropped } = this.numbers
    if (end - this.next > MOST_ROWS) {
      this.count += end - this.next - 1
      this.next = this.startOf(end - 1)
    }
    while (this.next < end) {
      const line = readLine(active, this.next - dropped, end - dropped)
      if (this.next !== this.typedLine) this.add(tidy(line.text))
      this.next = line.end + dropped
    }
  }

  private add(text: string): void {
    if (text.trim() === '') return
    this.count += 1
    this.last = text
    this.characters += text.length
    if (this.lines.length < MOST_LINES) this.lines.push(text)
  }
}

/** A line with all its wrapped rows, but no more of its text than anybody would listen to. */
function readLine(buffer: IBuffer, first: number, end: number): { readonly text: string; readonly end: number } {
  let text = ''
  let row = first
  let goesOn = true
  while (goesOn) {
    goesOn = continuation(buffer, row) !== null
    if (text.length <= LONGEST_LINE) text += withoutPlaceholders(buffer.getLine(row)?.translateToString(!goesOn) ?? '')
    row += 1
    goesOn &&= row < end
  }
  const trimmed = text.trimEnd()
  return { text: trimmed.length > LONGEST_LINE ? `${trimmed.slice(0, LONGEST_LINE)}…` : trimmed, end: row }
}
