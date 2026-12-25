import type { GridMetrics } from '../../contracts/render'
import { textCells } from '../letters'

const FREE = 0
const MARK = 1
const TEXT = 2

/** Which cells of the screen are spoken for. */
export interface Board {
  readonly cols: number
  readonly rows: number
  /** True when the text fits there and touches no other text: the cell before and the cell after stay empty. */
  isFree(col: number, row: number, length: number): boolean
  isText(col: number, row: number): boolean
  take(col: number, row: number, length: number): void
  /** A cell no text may cover, but may stand next to. */
  mark(col: number, row: number): void
}

export function createBoard(cols: number, rows: number): Board {
  const cells = new Uint8Array(Math.max(0, cols * rows))
  const inside = (col: number, row: number): boolean => col >= 0 && col < cols && row >= 0 && row < rows
  const at = (col: number, row: number): number => (inside(col, row) ? (cells[row * cols + col] ?? FREE) : FREE)

  return {
    cols,
    rows,
    isFree(col, row, length) {
      if (length <= 0 || !inside(col, row) || col + length > cols) return false
      if (at(col - 1, row) === TEXT || at(col + length, row) === TEXT) return false
      for (let offset = 0; offset < length; offset += 1) if (at(col + offset, row) !== FREE) return false
      return true
    },
    isText: (col, row) => at(col, row) === TEXT,
    take(col, row, length) {
      for (let offset = 0; offset < length; offset += 1) if (inside(col + offset, row)) cells[row * cols + col + offset] = TEXT
    },
    mark(col, row) {
      if (inside(col, row) && at(col, row) === FREE) cells[row * cols + col] = MARK
    },
  }
}

/** A label for the echo at x, y: CSS px from the top-left corner of the screen. */
export interface Tag {
  readonly id: string
  readonly text: string
  readonly x: number
  readonly y: number
}

export interface Place {
  readonly col: number
  readonly row: number
}

export interface PlacedTag extends Tag, Place {
  /** Which of the places around its echo it has. */
  readonly choice: number
}

/** Where a label is or was a moment ago: it goes on glowing there. */
export interface Trace extends Place {
  readonly id: string
  readonly length: number
}

/** Rows tried, nearest first. */
const ROW_OFFSETS = [0, -1, 1, -2, 2, -3, 3, -4, 4] as const
/** Empty cells between an echo and its label. */
const GAP = 1

/** Right of the echo, then left of it, on its row and then further and further away. */
function candidates(col: number, row: number, length: number): Place[] {
  return ROW_OFFSETS.flatMap((offset) => [
    { col: col + GAP + 1, row: row + offset },
    { col: col - GAP - length, row: row + offset },
  ])
}

/**
 * Gives every label a place of its own, the first ones first. A label stays on the side of its echo it was on
 * (`previous`: choices by id) while there is room, so labels do not jump about, and keeps off the `traces` of others,
 * which would shine through it, if it can. One that fits nowhere is left out.
 */
export function placeTags(
  tags: readonly Tag[], board: Board, metrics: GridMetrics, previous: ReadonlyMap<string, number>, traces: readonly Trace[] = [],
): PlacedTag[] {
  const cellOf = (tag: Tag): Place => ({
    col: Math.floor((tag.x - metrics.originX) / metrics.cellWidth),
    row: Math.floor((tag.y - metrics.originY) / metrics.cellHeight),
  })
  for (const { col, row } of tags.map(cellOf)) board.mark(col, row)

  return tags.flatMap((tag): PlacedTag[] => {
    const anchor = cellOf(tag)
    const length = textCells(tag.text)
    const places = candidates(anchor.col, anchor.row, length)
    const isFree = ({ col, row }: Place): boolean => board.isFree(col, row, length)
    const isClean = (place: Place): boolean => isFree(place) && !traces.some(({ id, col, row, length: other }) =>
      id !== tag.id && row === place.row && col < place.col + length && place.col < col + other)
    const before = previous.get(tag.id) ?? -1
    const best = (isGood: (place: Place) => boolean): number => {
      const kept = places[before]
      return kept !== undefined && isGood(kept) ? before : places.findIndex(isGood)
    }
    const clean = best(isClean)
    const choice = clean >= 0 ? clean : best(isFree)
    const place = places[choice]
    if (place === undefined) return []
    board.take(place.col, place.row, length)
    return [{ ...tag, ...place, choice }]
  })
}
