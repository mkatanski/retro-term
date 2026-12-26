import type { IDisposable, IMarker } from '@xterm/headless'
import type { TerminalEngine } from './terminal-session'

/** Numbers for the lines of a terminal that stay the same while old lines are dropped above them. */
export class LineNumbers {
  /** What `dropped` was when there was a marker to tell. */
  private lastDropped = 0
  private readonly engine: TerminalEngine
  /** On a line that has left the screen, which nothing but dropping can move any more. */
  private marker: IMarker | undefined
  private markedNumber = 0
  /** A full reset gives the terminal new buffers, and the marker stays behind in the old one. */
  private wasReset = false
  private readonly resets: IDisposable
  /** How many lines fitted above the screen at the last look. */
  private limit: number
  /** What makes other lines out of the text, or shows another text. */
  shape: string

  constructor(engine: TerminalEngine) {
    this.engine = engine
    this.shape = this.currentShape
    this.limit = this.currentLimit
    this.resets = engine.parser.registerEscHandler({ final: 'c' }, () => {
      this.wasReset = true
      return false
    })
    this.mark()
  }

  /** The number of the first line there is, also between output and update(): a key may come first. */
  get dropped(): number {
    return this.marker === undefined || this.marker.isDisposed ? this.lastDropped : this.markedNumber - this.marker.line
  }

  /** Call after output. False when the old numbers mean nothing any more, and counting begins again at 0. */
  update(): boolean {
    const isKnown = !this.wasReset && this.shape === this.currentShape && (this.marker === undefined ? !this.isFull : !this.marker.isDisposed)
    if (!isKnown) {
      this.startOver()
      return false
    }
    this.lastDropped = this.dropped
    // Dropped lines take the marker along, so it stays as far down as it can: the history may get shorter at any time.
    if (this.marker === undefined || this.marker.line < this.engine.buffer.active.baseY - 1) this.mark()
    this.limit = this.currentLimit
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

  /** Whether lines may have been dropped, before the history got longer, too. */
  private get isFull(): boolean {
    const { active } = this.engine.buffer
    return active.type === 'normal' && active.baseY >= Math.min(this.limit, this.currentLimit)
  }

  private get currentLimit(): number {
    return this.engine.options.scrollback ?? 0
  }

  private get currentShape(): string {
    const { cols, rows, buffer } = this.engine
    return `${cols}x${rows} ${buffer.active.type}`
  }

  private startOver(): void {
    this.forget()
    this.wasReset = false
    this.shape = this.currentShape
    this.limit = this.currentLimit
    this.lastDropped = 0
    this.mark()
  }

  private mark(): void {
    const { baseY, cursorY, type } = this.engine.buffer.active
    if (type === 'alternate' || baseY === 0) return
    this.marker?.dispose()
    this.marker = this.engine.registerMarker(-cursorY - 1)
    this.markedNumber = this.lastDropped + baseY - 1
  }
}
