import type { IDisposable, IMarker } from '@xterm/headless'
import type { TerminalEngine } from './terminal-session'

/** Numbers for the lines of a terminal that stay the same while old lines are dropped above them. */
export class LineNumbers {
  /** The number of the first line there is. */
  dropped = 0
  private readonly engine: TerminalEngine
  /** On a line that has left the screen, which nothing but dropping can move any more. */
  private marker: IMarker | undefined
  private markedNumber = 0
  /** A full reset gives the terminal new buffers, and the marker stays behind in the old one. */
  private wasReset = false
  private readonly resets: IDisposable
  /** What makes other lines out of the text, or shows another text. */
  shape: string

  constructor(engine: TerminalEngine) {
    this.engine = engine
    this.shape = this.currentShape
    this.resets = engine.parser.registerEscHandler({ final: 'c' }, () => {
      this.wasReset = true
      return false
    })
    this.mark()
  }

  /** Call after output. False when the old numbers mean nothing any more, and counting begins again at 0. */
  update(): boolean {
    const isKnown = !this.wasReset && this.shape === this.currentShape && (this.marker === undefined ? !this.isFull : !this.marker.isDisposed)
    if (!isKnown) {
      this.startOver()
      return false
    }
    if (this.marker !== undefined) this.dropped = this.markedNumber - this.marker.line
    // Dropped lines take the marker along, so it moves on long before.
    if (this.marker === undefined || this.marker.line < this.engine.buffer.active.baseY / 2) this.mark()
    return true
  }

  dispose(): void {
    this.resets.dispose()
    this.forget()
  }

  private forget(): void {
    this.marker?.dispose()
    this.marker = undefined
  }

  /** Whether the next line drops one. */
  private get isFull(): boolean {
    const { active } = this.engine.buffer
    return active.type === 'normal' && active.baseY >= (this.engine.options.scrollback ?? 0)
  }

  private get currentShape(): string {
    const { cols, rows, buffer } = this.engine
    return `${cols}x${rows} ${buffer.active.type}`
  }

  private startOver(): void {
    this.forget()
    this.wasReset = false
    this.shape = this.currentShape
    this.dropped = 0
    this.mark()
  }

  private mark(): void {
    const { baseY, cursorY, type } = this.engine.buffer.active
    if (type === 'alternate' || baseY === 0) return
    this.marker?.dispose()
    this.marker = this.engine.registerMarker(-cursorY - 1)
    this.markedNumber = this.dropped + baseY - 1
  }
}
