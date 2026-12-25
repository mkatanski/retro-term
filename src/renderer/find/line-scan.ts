import type { MatchList } from './match-list'
import type { RowText } from './row-text'

/**
 * Looks for a text row by row. Of each row it keeps just enough for a match that goes on in the next one, so a line
 * without an end costs no more than others.
 */
export class LineScan {
  private readonly needle: string
  /** The end of the rows before, and where its units stand. */
  private text = ''
  private lines: number[] = []
  private starts: number[] = []
  private ends: number[] = []

  constructor(needle: string) {
    this.needle = needle
  }

  copy(): LineScan {
    const copy = new LineScan(this.needle)
    copy.text = this.text
    copy.lines = [...this.lines]
    copy.starts = [...this.starts]
    copy.ends = [...this.ends]
    return copy
  }

  /** The next row; `isWrapped` when it goes on with the line before. */
  row(line: number, { text, starts, ends }: RowText, isWrapped: boolean, matches: MatchList): void {
    const { needle } = this
    if (!isWrapped) this.keep('', 0)
    const before = this.text.length
    const whole = this.text + text
    const place = (unit: number): { readonly line: number; readonly start: number; readonly end: number } => {
      if (unit < before) return { line: this.lines[unit] ?? 0, start: this.starts[unit] ?? 0, end: this.ends[unit] ?? 0 }
      const own = unit - before
      return { line, start: starts?.[own] ?? own, end: ends?.[own] ?? own + 1 }
    }
    let from = 0
    for (let found = whole.indexOf(needle); found >= 0; found = whole.indexOf(needle, from)) {
      const first = place(found)
      const last = place(found + needle.length - 1)
      matches.push({ startLine: first.line, startCol: first.start, endLine: last.line, endCol: last.end })
      from = found + needle.length
    }

    const kept = Math.max(from, whole.length - needle.length + 1)
    const places = Array.from({ length: Math.max(0, whole.length - kept) }, (_, index) => place(kept + index))
    this.text = whole.slice(kept)
    this.lines = places.map((unit) => unit.line)
    this.starts = places.map((unit) => unit.start)
    this.ends = places.map((unit) => unit.end)
  }

  private keep(text: string, length: number): void {
    this.text = text
    this.lines.length = length
    this.starts.length = length
    this.ends.length = length
  }
}
