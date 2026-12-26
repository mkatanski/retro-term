import { DEFAULT_SETTINGS } from '@shared/settings'
import { beforeEach, describe, expect, it } from 'vitest'
import { createCellGrid, type CellGrid, type CursorState } from '../contracts/cell-grid'
import type { ScreenArea } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import { createCatalogue } from './entries'
import { createPaletteOverlay, type OverlayScene, type PaletteOverlay, type PalettePicture } from './palette-overlay'

const metrics: GridMetrics = { cols: 100, rows: 24, cellWidth: 10, cellHeight: 20, originX: 5, originY: 7 }
const cursor: CursorState = { col: 3, row: 3, visible: true, style: 'bar', blink: false, focused: true, movedAt: 0 }
const entries = createCatalogue()(DEFAULT_SETTINGS, [])
const scene: OverlayScene = { entries, first: 0, marked: 0, field: { text: '', from: 0, to: 0, composed: null }, isFocused: true, isIdle: () => false }

let grid: CellGrid
let overlay: PaletteOverlay

beforeEach(() => {
  grid = createCellGrid(metrics.cols, metrics.rows)
  grid.revision = 7
  overlay = createPaletteOverlay()
})

const draw = (changed: Partial<OverlayScene> = {}, t = 1, plates: readonly ScreenArea[] = []): PalettePicture =>
  overlay.draw({ grid, cursor, plates, metrics }, { ...scene, ...changed }, t)

describe('PAL-01 the palette over the picture of the terminal', () => {
  it('leaves the terminal as it is, and draws nothing anew while nothing changes', () => {
    const first = draw()
    expect(grid.chars.every((char) => char === '')).toBe(true)
    expect(first.grid.revision).toBeGreaterThan(grid.revision)
    expect(draw({}, 2).grid).toBe(first.grid)
  })

  it('is drawn anew for each thing that shows, with a revision that only rises', () => {
    let { revision } = draw().grid
    const changes: readonly Partial<OverlayScene>[] = [
      { marked: 1 }, { first: 1, marked: 1 }, { entries: entries.slice(3) }, { isFocused: false }, { isIdle: ({ id }) => id === entries[1]?.id },
      { field: { ...scene.field, text: 'n', from: 1, to: 1 } },
    ]
    for (const change of changes) {
      const next = draw(change).grid.revision
      expect(next).toBeGreaterThan(revision)
      revision = next
    }
    grid.revision += 1
    expect(draw(changes.at(-1)).grid.revision).toBeGreaterThan(revision)
  })

  it('does not care for what is out of view', () => {
    expect(draw().grid).toBe(draw({ isIdle: ({ id }) => id === entries.at(-1)?.id }).grid)
  })

  it('gives the terminal back with a revision of its own', () => {
    const { revision } = draw({ marked: 2 }).grid
    overlay.leave(grid)
    expect(grid.revision).toBeGreaterThan(revision)
    const after = grid.revision
    overlay.leave(grid)
    expect(grid.revision).toBe(after)
  })

  it('has the cursor in the field, which only counts as moved when it has', () => {
    const first = draw().cursor
    expect(first).toMatchObject({ visible: true, focused: true, movedAt: 1 })
    expect(draw({ marked: 1 }, 2).cursor.movedAt).toBe(1)
    const typed = draw({ field: { text: 'ab', from: 2, to: 2, composed: null } }, 3).cursor
    expect(typed).toMatchObject({ row: first.row, col: first.col + 2, movedAt: 3 })
    expect(draw({ field: { text: 'ab', from: 0, to: 2, composed: null } }, 4).cursor.visible).toBe(false)
  })

  it('covers pictures of programs, besides what covers them already', () => {
    const other: ScreenArea = { x: 1, y: 2, width: 3, height: 4 }
    const { plates } = draw({}, 1, [other])
    expect(plates[0]).toBe(other)
    // 80 columns in the middle, one row down, with an empty column on either side.
    expect(plates[1]).toMatchObject({ x: 5 + 9 * 10, y: 7 + 20, width: 82 * 10 })
  })
})
