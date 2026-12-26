import { CellFlag, createCellGrid, type CellGrid, type CursorState } from '../contracts/cell-grid'
import type { GridMetrics, RenderInput } from '../contracts/render'
import { drawCopyLine, type CopyCursor, type Stand } from '../copy'
import { spanColumns } from '../terminal/buffer-text'
import type { FieldState } from './draw-field'
import { drawFindLine, light } from './draw-find'
import type { Hunt } from './hunt'

export type FindPicture = Pick<RenderInput, 'grid' | 'cursor' | 'images'> & {
  readonly metrics: GridMetrics
  /** When it will look different without anything happening; Infinity for never. */
  readonly next: number
  /** The text may be older than the buffer that the matches were found in. */
  readonly pending: boolean
}

export interface FindScene {
  readonly stand: Pick<Stand, 'firstRow' | 'view'>
  readonly hunt: Pick<Hunt, 'version' | 'matchesInView' | 'isCurrent'>
  readonly line:
    | { readonly kind: 'field'; readonly field: FieldState; readonly isFocused: boolean }
    | { readonly kind: 'copy'; readonly cursor: CopyCursor; readonly isFocused: boolean }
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
export function copyOf(source: CellGrid, lift: number, revision: number): CellGrid {
  const { cols, rows } = source
  const from = lift * cols
  const copy = createCellGrid(cols, rows)
  source.chars.slice(from).forEach((char, index) => { copy.chars[index] = char })
  copy.fg.set(source.fg.subarray(from))
  copy.bg.set(source.bg.subarray(from))
  copy.underlineColor.set(source.underlineColor.subarray(from))
  copy.flags.set(source.flags.subarray(from))
  copy.changedAt.set(source.changedAt.subarray(from))
  copy.revision = revision
  return copy
}

function lightingOf({ stand, hunt, line: { kind } }: FindScene, { cols, rows }: CellGrid): Lighting {
  const { firstRow: firstLine, view: { lift } } = stand
  const lights: Light[] = []
  for (const match of hunt.matchesInView) {
    // In copy mode the cursor tells where the user is.
    const isCurrent = kind === 'field' && hunt.isCurrent(match)
    for (let line = Math.max(firstLine, match.startLine); line <= match.endLine; line += 1) {
      const row = line - firstLine - lift
      const [from, to] = spanColumns(match, line, cols)
      if (row >= 0 && row < rows) lights.push({ row, from, to, isCurrent })
    }
  }
  return { lift, lights }
}

/** Within the light of a selection nobody would see the cursor: its own cell stays dark, so that it blinks there. */
function unselect({ flags, cols }: CellGrid, { row, col }: Pick<CursorState, 'row' | 'col'>): void {
  const index = row * cols + col
  const cells = ((flags[index] ?? 0) & CellFlag.Wide) === 0 ? [index] : [index, index + 1]
  for (const cell of cells) flags[cell] = (flags[cell] ?? 0) & ~CellFlag.Selected
}

export function createFindOverlay(): FindOverlay {
  let composed: Composed | null = null

  /** The cursor of copy mode on the picture; it waits at the edge while the view is on its way. */
  const placeOf = ({ line, col, isAhead }: CopyCursor, { stand: { firstRow, view } }: FindScene): { readonly row: number; readonly col: number; readonly visible: boolean } => {
    const row = line - firstRow - view.lift
    return { row: Math.max(0, Math.min(view.rows - 1, row)), col, visible: isAhead || (row >= 0 && row < view.rows) }
  }

  const compose = ({ grid, pending }: FindPicture, scene: FindScene, facts: readonly unknown[], t: number): Composed => {
    const { line, count } = scene
    // A program that holds its picture back (mode 2026) has moved the lines already. The text is the same, so its light is, too.
    const lighting = pending && composed !== null ? composed.lighting : lightingOf(scene, grid)
    // Revisions must keep rising across both grids, or the line would stay on screen.
    const copy = copyOf(grid, lighting.lift, Math.max(grid.revision, composed?.grid.revision ?? 0) + 1)
    for (const { row, from, to, isCurrent } of lighting.lights) if (row < copy.rows) light(copy, row, from, Math.min(to, copy.cols), isCurrent, line.kind === 'copy')
    if (line.kind === 'copy') drawCopyLine(copy, count)
    const place = line.kind === 'copy' ? placeOf(line.cursor, scene)
      : { row: grid.rows - 1, col: drawFindLine(copy, line.field, count), visible: line.field.from === line.field.to }
    if (line.kind === 'copy' && place.visible) unselect(copy, place)
    const previous = composed?.cursor
    const isSame = previous?.col === place.col && previous.row === place.row && previous.focused === line.isFocused
    return {
      facts,
      lighting,
      grid: copy,
      cursor: { ...place, style: 'block', blink: true, focused: line.isFocused, movedAt: isSame ? previous.movedAt : t },
    }
  }

  return {
    draw(picture, scene, t) {
      const { grid, images, metrics, pending } = picture
      const { stand, hunt, line, count } = scene
      const onLine = line.kind === 'field' ? [line.field.text, line.field.from, line.field.to, line.field.composed?.join()] : [line.cursor.line, line.cursor.col, line.cursor.isAhead]
      const facts = [grid, grid.revision, pending, hunt.version, stand.firstRow, stand.view.lift, count, line.kind, line.isFocused, ...onLine]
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
