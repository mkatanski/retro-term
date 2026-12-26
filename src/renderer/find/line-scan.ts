import type { MatchList } from './match-list'
import type { RowText } from './row-text'
import { cutsEmoji } from './whole-signs'

/** Where a unit of the text stands. */
interface Place {
  readonly line: number
  readonly start: number
  readonly end: number
}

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
    const place = (unit: number): Place => {
      if (unit < before) return { line: this.lines[unit] ?? 0, start: this.starts[unit] ?? 0, end: this.ends[unit] ?? 0 }
      const own = unit - before
      return { line, start: starts?.[own] ?? own, end: ends?.[own] ?? own + 1 }
    }
    /** Whether a match may begin or end before this unit (TEXT-10). */
    const isBorder = (unit: number): boolean => {
      if (unit === 0 || unit >= whole.length || !cutsEmoji(whole, unit)) return true
      const [left, right] = [place(unit - 1), place(unit)]
      return left.line !== right.line || left.start !== right.start
    }
    let from = 0
    for (let found = whole.indexOf(needle); found >= 0; found = whole.indexOf(needle, from)) {
      if (!isBorder(found) || !isBorder(found + needle.length)) {
        from = found + 1
        continue
      }
      const first = place(found)
      const last = place(found + needle.length - 1)
      matches.push({ startLine: first.line, startCol: first.start, endLine: last.line, endCol: last.end })
      from = found + needle.length
    }

    // One more unit than a match could need, to see whether it begins within a sign.
    const kept = Math.max(from, whole.length - needle.length)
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
