import { continuation, type LineNumbers, type TerminalEngine, type TextSpan } from '../terminal'
import { LineScan } from './line-scan'
import { MatchList } from './match-list'
import { readRow } from './row-text'
import { comparable } from './whole-signs'

/** Seconds of work in one go: keys and frames must not wait for it (FIND-04). */
const PIECE = 0.008
/** Rows between two looks at the clock. */
const ROWS_AT_ONCE = 16

/**
 * All places of a text in the buffer that is shown. What has left the screen is read once, because nothing can change
 * it any more; the screen is read again after output, and so is the row above it, whose text ends where the next begins.
 */
export class Search {
  readonly matches = new MatchList()
  /** Changes whenever the matches may have. */
  version = 0
  private readonly engine: TerminalEngine
  private readonly numbers: LineNumbers
  private readonly needle: string
  private readonly ignoresCase: boolean
  /** Stands after the last row that cannot change any more, and so do the next two. */
  private settledScan: LineScan
  private settledRow: number
  private settledCount = 0
  private isDirty = true

  /** `numbers` are those of the same terminal; whoever keeps them up to date begins a new search when they start over. */
  constructor(engine: TerminalEngine, numbers: LineNumbers, needle: string) {
    this.engine = engine
    this.numbers = numbers
    this.ignoresCase = needle === needle.toLowerCase()
    this.needle = comparable(needle)
    this.settledScan = new LineScan(this.needle)
    this.settledRow = numbers.dropped
  }

  /** There was output. */
  touch(): void {
    this.isDirty = true
  }

  /** The matches are those of the text as it is now. */
  get isComplete(): boolean {
    return !this.isDirty
  }

  /** Works for a while; `now` in seconds. */
  advance(now: () => number): void {
    if (!this.isDirty) return
    const deadline = now() + PIECE
    const { active } = this.engine.buffer
    const { dropped } = this.numbers
    const { matches } = this
    this.version += 1
    if (this.needle === '') {
      this.isDirty = false
      return
    }

    matches.truncate(this.settledCount)
    matches.dropBefore(dropped)
    if (this.settledRow < dropped) {
      // Rows went by unread, so what is kept of the last one goes on nowhere.
      this.settledRow = dropped
      this.settledScan = new LineScan(this.needle)
    }
    const settled = dropped + Math.max(0, active.baseY - 1)
    while (this.settledRow < settled) {
      const end = Math.min(settled, this.settledRow + ROWS_AT_ONCE)
      this.read(this.settledScan, this.settledRow, end)
      this.settledRow = end
      this.settledCount = matches.count
      if (now() >= deadline && end < settled) return
    }
    this.settledCount = matches.count
    this.read(this.settledScan.copy(), this.settledRow, dropped + active.length)
    this.isDirty = false
  }

  /** The matches on some rows, even while the rest is still being read. */
  between(first: number, end: number): TextSpan[] {
    if (this.needle === '') return []
    if (!this.isComplete) return this.readBetween(first, end)
    const { matches } = this
    let index = matches.countUpTo(first, -1)
    while ((matches.at(index - 1)?.endLine ?? -1) >= first) index -= 1
    const found: TextSpan[] = []
    for (let match = matches.at(index); match !== null && match.startLine < end; match = matches.at(index)) {
      found.push(match)
      index += 1
    }
    return found
  }

  private readBetween(first: number, end: number): TextSpan[] {
    const matches = new MatchList()
    // Far enough above for a match that ends here.
    const from = Math.max(this.numbers.dropped, first - Math.ceil(this.needle.length / this.engine.cols) - 1)
    this.read(new LineScan(this.needle), from, end, matches)
    return Array.from({ length: matches.count }, (_, index) => matches.at(index)).flatMap((match) => (match === null || match.endLine < first ? [] : [match]))
  }

  private read(scan: LineScan, from: number, end: number, matches = this.matches): void {
    const { active } = this.engine.buffer
    const { dropped } = this.numbers
    for (let row = from; row < Math.min(end, dropped + active.length); row += 1) {
      const line = active.getLine(row - dropped)
      if (line === undefined) return
      scan.row(row, readRow(line, continuation(active, row - dropped), this.ignoresCase), line.isWrapped, matches)
    }
  }
}
