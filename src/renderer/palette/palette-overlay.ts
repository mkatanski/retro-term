import type { CellGrid, CursorState } from '../contracts/cell-grid'
import type { ScreenArea } from '../contracts/pictures'
import type { GridMetrics, RenderInput } from '../contracts/render'
import { copyOf } from '../find'
import { drawPalette, type PaletteScene } from './draw-palette'
import { paletteLayout, type PaletteLayout } from './layout'

export type PalettePicture = Pick<RenderInput, 'grid' | 'cursor' | 'plates'> & { readonly metrics: GridMetrics }

export interface OverlayScene extends PaletteScene {
  /** The field has the keyboard. */
  readonly isFocused: boolean
}

/** Draws the palette into copies of what the terminal shows. */
export interface PaletteOverlay {
  draw<Picture extends PalettePicture>(picture: Picture, scene: OverlayScene, t: number): Picture
  /** The palette is closed; what is drawn next is the terminal's own grid. */
  leave(grid: CellGrid): void
}

interface Composed {
  /** What it was made of. */
  readonly facts: readonly unknown[]
  readonly grid: CellGrid
  readonly cursor: CursorState
  readonly plate: ScreenArea
}

/** Pictures of programs stand in front of the text, but not in front of the palette. */
const plateOf = ({ col, row, cols, rows, gutter }: PaletteLayout, { originX, originY, cellWidth, cellHeight }: GridMetrics): ScreenArea =>
  ({ x: originX + (col - gutter) * cellWidth, y: originY + row * cellHeight, width: (cols + 2 * gutter) * cellWidth, height: rows * cellHeight })

export function createPaletteOverlay(): PaletteOverlay {
  let composed: Composed | null = null

  const compose = ({ grid, metrics }: PalettePicture, scene: OverlayScene, facts: readonly unknown[], t: number): Composed => {
    const layout = paletteLayout(grid)
    // Revisions must keep rising across both grids, or the palette would stay on the screen.
    const copy = copyOf(grid, 0, Math.max(grid.revision, composed?.grid.revision ?? 0) + 1)
    const place = drawPalette(copy, layout, scene)
    const { field: { from, to }, isFocused } = scene
    const previous = composed?.cursor
    const isSame = previous?.col === place.col && previous.row === place.row && previous.focused === isFocused
    return {
      facts,
      grid: copy,
      cursor: { ...place, visible: from === to, style: 'block', blink: true, focused: isFocused, movedAt: isSame ? previous.movedAt : t },
      plate: plateOf(layout, metrics),
    }
  }

  return {
    draw(picture, scene, t) {
      const { grid, metrics, plates } = picture
      const { field, entries, first, marked, isIdle, isFocused } = scene
      const { room } = paletteLayout(grid)
      const idle = entries.slice(first, first + room).map((entry) => (isIdle(entry) ? '-' : '+')).join('')
      const facts = [grid, grid.revision, metrics, entries, first, marked, idle, isFocused, field.text, field.from, field.to, field.composed?.join()]
      if (composed === null || facts.some((fact, index) => fact !== composed?.facts[index])) composed = compose(picture, scene, facts, t)
      return { ...picture, grid: composed.grid, cursor: composed.cursor, plates: [...plates, composed.plate] }
    },
    leave(grid) {
      if (composed === null) return
      grid.revision = Math.max(grid.revision, composed.grid.revision) + 1
      composed = null
    },
  }
}
