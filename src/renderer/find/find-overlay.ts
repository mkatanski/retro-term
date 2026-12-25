import { createCellGrid, type CellGrid, type CursorState } from '../contracts/cell-grid'
import type { GridMetrics, RenderInput } from '../contracts/render'
import { spanColumns } from '../terminal/buffer-text'
import { drawFindLine, light, type FieldState } from './draw-find'
import type { Hunt } from './hunt'

export type FindPicture = Pick<RenderInput, 'grid' | 'cursor' | 'images'> & {
  readonly metrics: GridMetrics
  /** When it will look different without anything happening; Infinity for never. */
  readonly next: number
  /** The text may be older than the buffer that the matches were found in. */
  readonly pending: boolean
}

export interface FindScene {
  readonly hunt: Pick<Hunt, 'version' | 'firstLine' | 'matchesInView' | 'isCurrent' | 'view'>
  readonly field: FieldState
  readonly isFocused: boolean
  readonly count: string
}

/** Draws the line and the matches into copies of what the terminal shows (FIND-01). */
export interface FindOverlay {
  draw<Picture extends FindPicture>(picture: Picture, scene: FindScene, t: number): Picture
  /** The line is closed; what is drawn next is the terminal's own grid. */
  leave(grid: CellGrid): void
}

/** Lit cells `[from, to)` of a row. */
interface Light {
  readonly row: number
  readonly from: number
  readonly to: number
  readonly isCurrent: boolean
}

/** What belongs to the text that is drawn, and to no other. */
interface Lighting {
  readonly lift: number
  readonly lights: readonly Light[]
}

interface Composed {
  readonly lighting: Lighting
  /** What it was made of. */
  readonly facts: readonly unknown[]
  readonly grid: CellGrid
  readonly cursor: CursorState
}

/** A copy, moved up by some rows. The last rows are free then. */
function copyOf(source: CellGrid, lift: number, revision: number): CellGrid {
  const { cols, rows } = source
  const from = lift * cols
  const copy = createCellGrid(cols, rows)
  source.chars.slice(from).forEach((char, index) => { copy.chars[index] = char })
  copy.fg.set(source.fg.subarray(from))
  copy.bg.set(source.bg.subarray(from))
  copy.flags.set(source.flags.subarray(from))
  copy.changedAt.set(source.changedAt.subarray(from))
  copy.revision = revision
  return copy
}

function lightingOf(hunt: FindScene['hunt'], { cols, rows }: CellGrid): Lighting {
  const { firstLine } = hunt
  const { lift } = hunt.view
  const lights: Light[] = []
  for (const match of hunt.matchesInView) {
    const isCurrent = hunt.isCurrent(match)
    for (let line = Math.max(firstLine, match.startLine); line <= match.endLine; line += 1) {
      const row = line - firstLine - lift
      const [from, to] = spanColumns(match, line, cols)
      if (row >= 0 && row < rows) lights.push({ row, from, to, isCurrent })
    }
  }
  return { lift, lights }
}

export function createFindOverlay(): FindOverlay {
  let composed: Composed | null = null

  const compose = ({ grid, pending }: FindPicture, { hunt, field, isFocused, count }: FindScene, facts: readonly unknown[], t: number): Composed => {
    // A program that holds its picture back (mode 2026) has moved the lines already. The text is the same, so its light is, too.
    const lighting = pending && composed !== null ? composed.lighting : lightingOf(hunt, grid)
    // Revisions must keep rising across both grids, or the line would stay on screen.
    const copy = copyOf(grid, lighting.lift, Math.max(grid.revision, composed?.grid.revision ?? 0) + 1)
    for (const { row, from, to, isCurrent } of lighting.lights) if (row < copy.rows) light(copy, row, from, Math.min(to, copy.cols), isCurrent)
    const col = drawFindLine(copy, field, count)
    const previous = composed?.cursor
    const isSame = previous?.col === col && previous.focused === isFocused
    return {
      facts,
      lighting,
      grid: copy,
      cursor: {
        col, row: grid.rows - 1, visible: field.from === field.to, style: 'block', blink: true, focused: isFocused,
        movedAt: isSame ? previous.movedAt : t,
      },
    }
  }

  return {
    draw(picture, scene, t) {
      const { grid, images, metrics, pending } = picture
      const { hunt, field, isFocused, count } = scene
      const facts = [grid, grid.revision, pending, hunt.version, hunt.firstLine, hunt.view.lift, field.text, field.from, field.to, field.composed?.join(), isFocused, count]
      if (composed === null || facts.some((fact, index) => fact !== composed?.facts[index])) composed = compose(picture, scene, facts, t)
      const { lift } = composed.lighting
      const moved = lift === 0 ? images : images.map((image) => ({ ...image, y: image.y - lift * metrics.cellHeight }))
      return { ...picture, grid: composed.grid, cursor: composed.cursor, images: moved }
    },
    leave(grid) {
      if (composed === null) return
      grid.revision = Math.max(grid.revision, composed.grid.revision) + 1
      composed = null
    },
  }
}
