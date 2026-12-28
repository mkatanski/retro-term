import type { CellGrid, CursorState } from '../contracts/cell-grid'
import type { GridMetrics, RenderInput } from '../contracts/render'
import { copyOf } from '../find'
import { drawQuestion, type QuestionLine } from './question-line'

export type QuestionPicture = Pick<RenderInput, 'grid' | 'cursor' | 'plates'> & { readonly metrics: GridMetrics }

/** Draws the line into copies of what the terminal shows, which knows nothing of it. */
export interface QuestionOverlay {
  draw<Picture extends QuestionPicture>(picture: Picture, line: QuestionLine, row: number): Picture
  /** The line is gone; what is drawn next is the terminal's own grid. */
  leave(grid: CellGrid): void
}

interface Composed {
  /** What it was made of. */
  readonly facts: readonly unknown[]
  readonly grid: CellGrid
}

export function createQuestionOverlay(): QuestionOverlay {
  let composed: Composed | null = null
  let hidden: { readonly from: CursorState; readonly cursor: CursorState } | null = null

  const hide = (cursor: CursorState): CursorState => {
    if (hidden?.from !== cursor) hidden = { from: cursor, cursor: { ...cursor, visible: false } }
    return hidden.cursor
  }

  return {
    draw(picture, line, row) {
      const { grid, cursor, plates, metrics: { originX, originY, cellWidth, cellHeight } } = picture
      const facts = [grid, grid.revision, line.text, row]
      if (composed === null || facts.some((fact, index) => fact !== composed?.facts[index])) {
        // Revisions must keep rising across both grids, or the line would stay on the screen.
        const copy = copyOf(grid, 0, Math.max(grid.revision, composed?.grid.revision ?? 0) + 1)
        drawQuestion(copy, row, line)
        composed = { facts, grid: copy }
      }
      return {
        ...picture,
        grid: composed.grid,
        cursor: cursor.row === row ? hide(cursor) : cursor,
        // Pictures of programs stand in front of the text, but not in front of this.
        plates: [...plates, { x: originX, y: originY + row * cellHeight, width: grid.cols * cellWidth, height: cellHeight }],
      }
    },
    leave(grid) {
      if (composed === null) return
      grid.revision = Math.max(grid.revision, composed.grid.revision) + 1
      composed = null
    },
  }
}
