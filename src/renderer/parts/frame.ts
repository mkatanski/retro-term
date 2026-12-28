import { marksOf, type ScreenPart } from '@shared/api'
import type { CellArea } from '../scene'
import type { ScreenMarks } from '../terminal'

/**
 * Where a part of the screen is, by its marks (REMOTE-42). Null while nobody can tell: a mark is missing or there twice, or
 * they are not as far apart as the part is large. That is so for a moment while something like tmux moves its panes.
 */
export function frameOf(marks: ScreenMarks, part: ScreenPart): CellArea | null {
  const [first, last] = marksOf(part.marks).map((mark) => marks.get(mark) ?? null)
  if (first == null || last == null) return null
  const { cols, rows } = part
  if (last.col - first.col + 1 !== cols || last.row - first.row + 1 !== rows) return null
  return { left: first.col, top: first.row, right: last.col + 1, bottom: last.row + 1 }
}
