import type { IBuffer, IMarker, Terminal } from '@xterm/headless'
import { logicalLineSpan, type BufferPosition } from './buffer-text'
import { clickWayOf, type ClickWay } from './command-click'
import type { PromptPlace } from './prompt-history'
import type { MarkOptions } from './shell-marks'

const PASTE = '\x1b[200~'

/** Knows where the text begins that the user is editing, so that clearing the screen can keep all of it. */
export class PromptStart {
  private readonly terminal: Terminal
  private readonly onAnswered: (prompt: PromptPlace, commandEnd: number | null) => void
  /** Where the shell said that its prompt begins; null when it said nothing or a command is running. */
  private mark: { readonly line: IMarker; readonly col: number } | null = null
  /** Where the command begins: rows below the mark, and the column, while the grid is this wide. */
  private command: { readonly below: number; readonly col: number; readonly cols: number } | null = null
  /** How the shell takes a click into the command (INPUT-16). */
  clickWay: ClickWay | null = null

  /** `onAnswered` gets each marked prompt once there is nothing more to edit. */
  constructor(terminal: Terminal, onAnswered: (prompt: PromptPlace, commandEnd: number | null) => void) {
    this.terminal = terminal
    this.onAnswered = onAnswered
  }

  /** The shell is about to print its prompt. */
  begin(options: MarkOptions = new Map()): void {
    this.end()
    this.clickWay = clickWayOf(options)
    const line = this.terminal.registerMarker(0)
    if (line !== undefined) this.mark = { line, col: this.buffer.cursorX }
  }

  /** The prompt is complete, and the command begins. Only some shells say so. */
  promptEnds(options: MarkOptions): void {
    this.clickWay = clickWayOf(options) ?? this.clickWay
    this.command = null
    this.keepCommandStart()
  }

  /** A command is running. */
  end(): void {
    this.answer(null)
  }

  /** What was marked is gone. */
  forget(): void {
    this.mark?.line.dispose()
    this.mark = null
    this.command = null
    this.clickWay = null
  }

  /** Not every shell says when a command starts, but it takes an Enter that is not part of a paste. */
  typed(data: string): void {
    // Without a word from the shell the command begins where the cursor stands before the first key.
    if (this.command === null) this.keepCommandStart()
    if (!data.includes('\r') || data.startsWith(PASTE)) return
    const { baseY, cursorY } = this.buffer
    this.answer(logicalLineSpan(this.buffer, baseY + cursorY).endLine)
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
    const movedDown = mark.col > 0 && line < cursorLine && buffer.getLine(line + 1)?.isWrapped === false
    return movedDown ? line + 1 : line
  }

  /** Null when the shell has not said where its prompt is, or there is none. */
  get marked(): PromptPlace | null {
    const { mark, line } = this
    if (mark === null) return null
    return { line, outputEnd: mark.line.isDisposed ? { line, col: 0 } : { line: mark.line.line, col: mark.col } }
  }

  /** Where the command that is being typed begins; the beginning of the prompt while that is all that is known. */
  get commandStart(): BufferPosition {
    const { command, line, mark } = this
    if (mark === null || command?.cols !== this.terminal.cols) return { line, col: 0 }
    return { line: (mark.line.isDisposed ? line : mark.line.line) + command.below, col: command.col }
  }

  private keepCommandStart(): void {
    if (this.mark === null || this.mark.line.isDisposed) return
    const { baseY, cursorX, cursorY } = this.buffer
    this.command = { below: baseY + cursorY - this.mark.line.line, col: cursorX, cols: this.terminal.cols }
  }

  private answer(commandEnd: number | null): void {
    const { marked } = this
    if (marked === null) return
    this.onAnswered(marked, commandEnd)
    this.forget()
  }

  private get buffer(): IBuffer {
    return this.terminal.buffer.active
  }
}
