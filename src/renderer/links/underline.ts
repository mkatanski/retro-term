import { CellFlag, type CellGrid } from '../contracts/cell-grid'
import type { Link } from './find-link'

export interface Underline {
  /** The grid itself without a link, else a copy with a line under all of it (LINK-02). */
  apply(grid: CellGrid, link: Link | null): CellGrid
}

interface Drawn {
  readonly source: CellGrid
  readonly sourceRevision: number
  readonly link: Link
  readonly grid: CellGrid
}

const coversTheSame = (one: Link, other: Link): boolean =>
  one.parts.length === other.parts.length
  && one.parts.every(({ row, from, to }, index) => {
    const part = other.parts[index]
    return part?.row === row && part.from === from && part.to === to
  })

export function createUnderline(): Underline {
  let drawn: Drawn | null = null

  return {
    apply(grid, link) {
      if (link === null) {
        // As with the OSD: revisions must keep rising across both grids, or the line would stay.
        if (drawn !== null) grid.revision = Math.max(grid.revision, drawn.grid.revision) + 1
        drawn = null
        return grid
      }
      if (drawn?.source === grid && drawn.sourceRevision === grid.revision && coversTheSame(drawn.link, link)) return drawn.grid
      const flags = grid.flags.slice()
      for (const { row, from, to } of link.parts) {
        if (row >= grid.rows) continue
        for (let cell = row * grid.cols + from; cell < row * grid.cols + Math.min(to, grid.cols); cell += 1) flags[cell] = (flags[cell] ?? 0) | CellFlag.Underline
      }
      // Only the flags differ, and nobody writes into a grid that is handed out here.
      const copy: CellGrid = { ...grid, flags, revision: Math.max(grid.revision, drawn?.grid.revision ?? 0) + 1 }
      drawn = { source: grid, sourceRevision: grid.revision, link, grid: copy }
      return copy
    },
  }
}
