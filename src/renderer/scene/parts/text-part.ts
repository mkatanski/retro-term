import type { TextElement } from '@shared/api'
import type { GridMetrics } from '../../contracts/render'
import { TONE_FLAGS, columnOf, splitText, type Run } from '../letters'
import { cellAt, type Space } from '../space'
import { PLAIN_PART, type Part } from './part'

export function createTextPart(first: TextElement): Part {
  let element = first
  let cells: Run['cells'] | null = null
  let version = 0

  const runIn = (space: Space, metrics: GridMetrics): Run => {
    cells ??= splitText(element.text)
    const { x, y } = cellAt(space, metrics, element.at)
    return { col: columnOf(element.align, x, cells.length, space.cells.right), row: y, cells, flags: TONE_FLAGS[element.tone] }
  }

  return {
    ...PLAIN_PART,
    get element() {
      return element
    },
    get letterVersion() {
      return version
    },
    become(next) {
      if (next.type !== 'text') return false
      const { at, text, align, tone } = element
      if (next.text !== text) cells = null
      if (cells === null || next.align !== align || next.tone !== tone || next.at[0] !== at[0] || next.at[1] !== at[1]) version += 1
      element = next
      return true
    },
    isSeen(_t, { space, metrics }) {
      const { col, row, cells: { length } } = runIn(space, metrics)
      const { left, top, right, bottom } = space.cells
      return row >= top && row < bottom && col < right && col + length > left
    },
    letter(_t, { space, metrics }, board) {
      const run = runIn(space, metrics)
      board.take(run.col, run.row, run.cells.length)
      return [run]
    },
    draw: () => false,
  }
}
