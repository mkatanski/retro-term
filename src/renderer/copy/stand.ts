import { LineNumbers, spanText, type TerminalSession, type TextSpan } from '../terminal'
import { TextView, type ScrolledTerminal } from './text-view'

export type ReadTerminal = ScrolledTerminal & Pick<TerminalSession, 'promptLines' | 'outputSpan' | 'selectOutput'> & { readonly selection: Pick<TerminalSession['selection'], 'range' | 'span' | 'clear'> }

/** One terminal as the find line and copy mode look at it: its lines by numbers that last, and what is seen of them. */
export class Stand {
  readonly session: ReadTerminal
  readonly numbers: LineNumbers
  readonly view: TextView
  /** Rises when the numbers of before mean nothing any more. */
  epoch = 0

  /** `covered`: rows at the bottom of the tube that something else is drawn on. */
  constructor(session: ReadTerminal, covered: number) {
    this.session = session
    this.numbers = new LineNumbers(session.engine)
    this.view = new TextView(session, this.numbers, covered)
  }

  /** Call after output, and before anything asks for a line. */
  update(): void {
    if (!this.numbers.update()) {
      this.view.forget()
      this.epoch += 1
    }
    this.view.keep()
  }

  /** The number of the first row of the screen, lifted or not. */
  get firstRow(): number {
    return this.numbers.dropped + this.session.engine.buffer.active.viewportY
  }

  /** The text of a span of numbered lines. */
  textOf(span: TextSpan): string {
    const { dropped } = this.numbers
    return spanText(this.session.engine.buffer.active, { ...span, startLine: span.startLine - dropped, endLine: span.endLine - dropped })
  }

  dispose(): void {
    this.numbers.dispose()
  }
}
