import type { LineNumbers, TerminalSession, TextSpan } from '../terminal'

export type ScrolledTerminal = Pick<TerminalSession, 'engine' | 'scrollLines' | 'scrollToBottom'>

type Lines = Pick<TextSpan, 'startLine' | 'endLine'>

/**
 * What the user sees of a terminal while something covers the last rows of the tube. At the bottom of the text the
 * picture can be lifted by as many, so that everything can be looked at (FIND-01).
 */
export class TextView {
  private readonly session: ScrolledTerminal
  private readonly numbers: LineNumbers
  private readonly covered: number
  private lifted = 0
  /** The first line that was shown at the beginning; null for the bottom, wherever that is by now. */
  private savedLine: number | null = null
  /** The first line that was shown at the beginning, be it at the bottom. */
  private startLine = 0
  /** False once the lines have other numbers than then. */
  private isSaved = true
  /** The first line in view while output may not move it; null while the view follows the output. */
  private heldLine: number | null = null

  constructor(session: ScrolledTerminal, numbers: LineNumbers, covered: number) {
    this.session = session
    this.numbers = numbers
    this.covered = covered
    this.save()
  }

  /** This is where it goes back to from now on. Nothing holds it any more. */
  save(): void {
    const isStillThere = this.savedLine === null && this.heldLine !== null && this.isSaved && this.topLine >= this.startLine
    this.savedLine = this.isAtBottom || isStillThere ? null : this.topLine
    this.startLine = this.topLine
    this.isSaved = true
    this.heldLine = null
  }

  /** Rows that the picture is moved up by. */
  get lift(): number {
    return this.isAtBottom ? this.lifted : 0
  }

  /** The number of the first line that can be seen. */
  get firstLine(): number {
    return this.numbers.dropped + this.buffer.viewportY + this.lift
  }

  /** Rows that can be seen. */
  get rows(): number {
    return Math.max(1, this.session.engine.rows - this.covered)
  }

  shows({ startLine, endLine }: Lines): boolean {
    return startLine >= this.firstLine && endLine < this.firstLine + this.rows
  }

  /** Brings text into view, with some of what is around it. */
  reveal(lines: Lines): void {
    if (!this.shows(lines)) this.moveTo(lines.startLine - Math.floor(this.rows / 2))
  }

  /** Moves no further than it takes to see a line. */
  follow(line: number): void {
    const { firstLine, rows } = this
    if (line < firstLine) this.moveTo(line)
    else if (line >= firstLine + rows) this.moveTo(line - rows + 1)
  }

  /** Negative numbers scroll towards older lines. */
  scroll(lines: number): void {
    this.moveTo(this.firstLine + lines)
  }

  /** Takes a turn of the wheel that is about the last rows. False when it is for the terminal. */
  wheel(deltaY: number): boolean {
    if (!this.isAtBottom || this.covered === 0) return false
    const lifted = deltaY > 0 ? this.covered : deltaY < 0 ? 0 : this.lifted
    if (lifted === this.lifted) return false
    this.lifted = lifted
    return true
  }

  /** From now on output moves nothing (SEL-01). */
  hold(): void {
    this.heldLine = this.firstLine
  }

  /** Call after output: brings back the lines that are held. */
  keep(): void {
    if (this.heldLine === null || this.heldLine === this.firstLine) return
    this.moveTo(this.heldLine)
  }

  /** As it was at the beginning. */
  restore(): void {
    this.lifted = 0
    this.heldLine = null
    if (this.savedLine === null) this.session.scrollToBottom()
    else if (this.isSaved) this.session.scrollLines(this.savedLine - this.topLine)
  }

  /** The end of holding it. The view stays with older lines when the user went there; otherwise it follows the output again. */
  leave(): void {
    this.heldLine = null
    this.lifted = 0
    if (this.savedLine === null && (!this.isSaved || this.topLine >= this.startLine)) this.session.scrollToBottom()
  }

  /** The lines have other numbers now. */
  forget(): void {
    this.isSaved = false
    this.heldLine = null
  }

  private get buffer(): TerminalSession['engine']['buffer']['active'] {
    return this.session.engine.buffer.active
  }

  /** The number of the first line on the screen, lifted or not. */
  private get topLine(): number {
    return this.numbers.dropped + this.buffer.viewportY
  }

  private get isAtBottom(): boolean {
    return this.buffer.viewportY === this.buffer.baseY
  }

  private moveTo(line: number): void {
    const { baseY, viewportY } = this.buffer
    const wanted = Math.max(0, Math.min(baseY + this.covered, line - this.numbers.dropped))
    this.session.scrollLines(Math.min(baseY, wanted) - viewportY)
    this.lifted = Math.max(0, wanted - baseY)
    if (this.heldLine !== null) this.heldLine = this.firstLine
  }
}
