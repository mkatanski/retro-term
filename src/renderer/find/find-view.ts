import type { LineNumbers, TerminalSession, TextSpan } from '../terminal'

export type ScrolledTerminal = Pick<TerminalSession, 'engine' | 'scrollLines' | 'scrollToBottom'>

/**
 * What the user sees of a terminal while something covers the last rows of the tube. At the bottom of the text the
 * picture can be lifted by as many, so that everything can be looked at (FIND-01).
 */
export class FindView {
  private readonly session: ScrolledTerminal
  private readonly numbers: LineNumbers
  private readonly covered: number
  private lifted = 0
  /** The first line that was shown at the beginning; null for the bottom, wherever that is by now. */
  private readonly savedLine: number | null
  /** False once the lines have other numbers than then. */
  private isSaved = true

  constructor(session: ScrolledTerminal, numbers: LineNumbers, covered: number) {
    this.session = session
    this.numbers = numbers
    this.covered = covered
    const { viewportY } = this.buffer
    this.savedLine = this.isAtBottom ? null : numbers.dropped + viewportY
  }

  /** Rows that the picture is moved up by. */
  get lift(): number {
    return this.isAtBottom ? this.lifted : 0
  }

  shows({ startLine, endLine }: TextSpan): boolean {
    return startLine >= this.firstLine && endLine < this.firstLine + this.rows
  }

  /** Brings text into view, with some of what is around it. */
  reveal(span: TextSpan): void {
    if (this.shows(span)) return
    const { baseY, viewportY } = this.buffer
    const wanted = Math.max(0, Math.min(baseY + this.covered, span.startLine - this.numbers.dropped - Math.floor(this.rows / 2)))
    this.session.scrollLines(Math.min(baseY, wanted) - viewportY)
    this.lifted = Math.max(0, wanted - baseY)
  }

  /** Takes a turn of the wheel that is about the last rows. False when it is for the terminal. */
  wheel(deltaY: number): boolean {
    if (!this.isAtBottom || this.covered === 0) return false
    const lifted = deltaY > 0 ? this.covered : deltaY < 0 ? 0 : this.lifted
    if (lifted === this.lifted) return false
    this.lifted = lifted
    return true
  }

  /** As it was at the beginning. */
  restore(): void {
    this.lifted = 0
    if (this.savedLine === null) this.session.scrollToBottom()
    else if (this.isSaved) this.session.scrollLines(this.savedLine - this.numbers.dropped - this.buffer.viewportY)
  }

  /** The lines have other numbers now. */
  forget(): void {
    this.isSaved = false
  }

  private get buffer(): TerminalSession['engine']['buffer']['active'] {
    return this.session.engine.buffer.active
  }

  private get isAtBottom(): boolean {
    return this.buffer.viewportY === this.buffer.baseY
  }

  private get firstLine(): number {
    return this.numbers.dropped + this.buffer.viewportY + this.lift
  }

  private get rows(): number {
    return Math.max(1, this.session.engine.rows - this.covered)
  }
}
