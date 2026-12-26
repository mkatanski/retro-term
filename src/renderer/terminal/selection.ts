import type { IBuffer, IMarker, Terminal } from '@xterm/headless'
import { characterSpan, contentSpan, joinSpans, lineText, logicalLineSpan, spanColumns, spanText, wordSpan, type TextSpan } from './buffer-text'
import type { CellPosition } from './cell-position'

type Unit = 'character' | 'word' | 'line'

const shiftSpan = (span: TextSpan, lines: number): TextSpan => ({ ...span, startLine: span.startLine + lines, endLine: span.endLine + lines })

/**
 * Selected text. It is tied to the text, not to the screen: it moves with scrolling output
 * and ends when the text under it changes (INPUT-05).
 */
export class Selection {
  private readonly terminal: Terminal
  private readonly onChange: () => void
  private unit: Unit = 'character'
  /** Follows the line where the selection began. The alternate screen has no markers and needs none. */
  private marker: IMarker | undefined
  private fixedLine = 0
  /** Spans count lines from the line where the selection began. */
  private anchor: TextSpan | null = null
  private selected: TextSpan | null = null
  /** Selected text on lines that a program can still change, from `watchedLine` on. */
  private watchedLine = 0
  private watchedText: string[] = []
  /** Made with the mouse, and not copied yet. */
  private fresh = false

  constructor(terminal: Terminal, onChange: () => void) {
    this.terminal = terminal
    this.onChange = onChange
  }

  get isEmpty(): boolean {
    this.validate()
    return this.selected === null
  }

  /** Whether the mouse has made it, and nobody has copied it yet (SEL-06). */
  get isFresh(): boolean {
    return this.fresh
  }

  /** Whether any of it is on the screen. */
  get isInView(): boolean {
    const { span, buffer } = this
    return span !== null && span.endLine >= buffer.viewportY && span.startLine < buffer.viewportY + this.terminal.rows
  }

  /** From now on it is one that the mouse has made. */
  freshen(): void {
    this.fresh = this.anchor !== null
  }

  /** Puts down one end; nothing is selected until extend(). For the mouse, as are word() and line(). */
  start(cell: CellPosition): void {
    this.begin('character', characterSpan(this.buffer, this.toBuffer(cell)), false)
    this.fresh = true
  }

  word(cell: CellPosition): void {
    this.begin('word', wordSpan(this.buffer, this.toBuffer(cell)), true)
    this.fresh = true
  }

  line(cell: CellPosition): void {
    this.begin('line', logicalLineSpan(this.buffer, this.toBuffer(cell).line), true)
    this.fresh = true
  }

  /** Whole lines, which some mark has told. */
  lines(span: TextSpan): void {
    this.begin('line', span, true)
  }

  all(): void {
    const span = contentSpan(this.buffer)
    if (span === null) this.clear()
    else this.begin('character', span, true)
  }

  /** Text found some other way. */
  range(span: TextSpan): void {
    this.begin('character', span, true)
  }

  /** Moves the other end, by whole words or lines if the selection began with one. */
  extend(cell: CellPosition): void {
    this.validate()
    if (this.anchor === null) return
    const { line, col } = this.toBuffer(cell)
    const { buffer, unit } = this
    const span = unit === 'word' ? wordSpan(buffer, { line, col }) : unit === 'line' ? logicalLineSpan(buffer, line) : characterSpan(buffer, { line, col })
    this.select(joinSpans(this.anchor, shiftSpan(span, -this.originLine)))
  }

  clear(): void {
    if (this.anchor === null) return
    this.marker?.dispose()
    this.marker = undefined
    this.anchor = null
    this.selected = null
    this.fresh = false
    this.watchedText = []
    this.onChange()
  }

  /** Where it is in the buffer now. */
  get span(): TextSpan | null {
    this.validate()
    return this.selected === null ? null : shiftSpan(this.selected, this.originLine)
  }

  text(): string {
    const { span } = this
    return span === null ? '' : spanText(this.buffer, span)
  }

  /** The text, for the clipboard. */
  take(): string {
    this.fresh = false
    return this.text()
  }

  /** Selected columns `[from, to)` of a buffer line. */
  columns(line: number, cols: number): readonly [number, number] {
    return this.selected === null ? [0, 0] : spanColumns(this.selected, line - this.originLine, cols)
  }

  /** Clears the selection if its text is no longer what was selected. */
  validate(): void {
    if (this.anchor === null) return
    const origin = this.originLine
    const { buffer } = this
    const lastLine = (this.selected ?? this.anchor).endLine + origin
    if (origin < 0 || lastLine >= buffer.length) {
      this.clear()
      return
    }
    if (this.selected === null) return
    const span = shiftSpan(this.selected, origin)
    if (this.watchedText.some((text, index) => lineText(buffer, span, origin + this.watchedLine + index) !== text)) {
      this.clear()
      return
    }
    // What has scrolled off the screen can no longer change.
    const offScreen = Math.min(this.watchedText.length, buffer.baseY - origin - this.watchedLine)
    if (offScreen > 0) {
      this.watchedText.splice(0, offScreen)
      this.watchedLine += offScreen
    }
  }

  private get buffer(): IBuffer {
    return this.terminal.buffer.active
  }

  private get originLine(): number {
    return this.marker === undefined ? this.fixedLine : this.marker.line
  }

  private toBuffer({ col, row }: CellPosition): { line: number; col: number } {
    return { line: this.buffer.viewportY + row, col }
  }

  private begin(unit: Unit, span: TextSpan, selected: boolean): void {
    this.clear()
    const { baseY, cursorY } = this.buffer
    this.unit = unit
    this.fixedLine = span.startLine
    this.marker = this.terminal.registerMarker(span.startLine - baseY - cursorY)
    this.anchor = shiftSpan(span, -span.startLine)
    if (selected) this.select(this.anchor)
  }

  private select(span: TextSpan): void {
    const { buffer, originLine } = this
    this.selected = span
    this.watchedLine = Math.max(span.startLine, buffer.baseY - originLine)
    this.watchedText = []
    for (let line = this.watchedLine; line <= span.endLine; line += 1) {
      this.watchedText.push(lineText(buffer, shiftSpan(span, originLine), originLine + line))
    }
    this.onChange()
  }
}
