import type { IBuffer, IMarker, Terminal } from '@xterm/headless'
import { logicalLineSpan } from './buffer-text'

const PASTE = '\x1b[200~'

/** Knows where the text begins that the user is editing, so that clearing the screen can keep all of it. */
export class PromptStart {
  private readonly terminal: Terminal
  private readonly onAnswered: (line: number) => void
  /** Where the shell said that its prompt begins; null when it said nothing or a command is running. */
  private mark: { readonly line: IMarker; readonly besideOutput: boolean } | null = null

  /** `onAnswered` gets the line of each marked prompt once there is nothing more to edit. */
  constructor(terminal: Terminal, onAnswered: (line: number) => void) {
    this.terminal = terminal
    this.onAnswered = onAnswered
  }

  /** The shell is about to print its prompt. */
  begin(): void {
    this.end()
    const line = this.terminal.registerMarker(0)
    if (line !== undefined) this.mark = { line, besideOutput: this.buffer.cursorX > 0 }
  }

  /** A command is running. */
  end(): void {
    if (this.mark === null) return
    this.onAnswered(this.line)
    this.forget()
  }

  /** What was marked is gone. */
  forget(): void {
    this.mark?.line.dispose()
    this.mark = null
  }

  /** Not every shell says when a command starts, but it takes an Enter that is not part of a paste. */
  typed(data: string): void {
    if (data.includes('\r') && !data.startsWith(PASTE)) this.end()
  }

  /** Line of the buffer; without a word from the shell the first row of the line with the cursor. */
  get line(): number {
    const { buffer, mark } = this
    const cursorLine = buffer.baseY + buffer.cursorY
    if (mark === null) return logicalLineSpan(buffer, cursorLine).startLine
    // Ctrl+L erases the marked row; the shell then draws its prompt again at the top of the screen.
    if (mark.line.isDisposed) return buffer.baseY
    const { line } = mark.line
    // After output without a line end zsh goes to the next row, while bash prints its prompt right there.
    const movedDown = mark.besideOutput && line < cursorLine && buffer.getLine(line + 1)?.isWrapped === false
    return movedDown ? line + 1 : line
  }

  /** Null when the shell has not said where its prompt is, or there is none. */
  get markedLine(): number | null {
    return this.mark === null ? null : this.line
  }

  private get buffer(): IBuffer {
    return this.terminal.buffer.active
  }
}
