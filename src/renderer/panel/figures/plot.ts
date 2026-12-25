import type { Settings } from '@shared/settings'
import type { Machine } from '../catalog/values'
import type { Look, Surface } from '../draw/surface'
import type { Area } from '../layout'
import type { PanelState } from '../model/state'

interface Box {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** The part of the measuring field a figure draws in. Lengths are CSS px in the picture. */
export class Plot implements Box {
  readonly s: Surface
  /** The cells inside the frame. */
  readonly cells: Area
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
  /** Side of a square of the graph paper: two columns. */
  readonly unit: number
  /** The small field of a narrow screen: no title, no paper, only the essential. */
  readonly compact: boolean
  /** Where the paper must stay away. */
  readonly holes: Box[] = []

  constructor(s: Surface, cells: Area, top: number, compact: boolean) {
    this.s = s
    this.cells = cells
    this.left = s.x(cells.col)
    this.right = s.x(cells.col + cells.cols)
    this.top = top
    this.bottom = s.y(cells.row + cells.rows)
    this.unit = 2 * s.cw
    this.compact = compact
  }

  get cx(): number {
    return (this.left + this.right) / 2
  }

  get cy(): number {
    return (this.top + this.bottom) / 2
  }

  get width(): number {
    return this.right - this.left
  }

  get height(): number {
    return this.bottom - this.top
  }

  /**
   * The length of one unit of a figure that is `across` by `down` units large: a square of the paper, or less where
   * the field is too small for it. Never more: free space gets more squares, not larger things.
   */
  fit(across: number, down: number): number {
    return Math.min(this.unit, (this.width - this.unit * 0.5) / across, (this.height - this.unit * 0.5) / down)
  }

  /** Text on the paper, which stays away from it. */
  label(col: number, row: number, text: string, look: Look = {}): void {
    this.s.text(col, row, text, look)
    this.hole(col, row, text.length, 1)
  }

  /** Keeps the paper out of these cells. */
  hole(col: number, row: number, cols: number, rows: number): void {
    const { s } = this
    this.holes.push({ left: s.x(col) - 3, right: s.x(col + cols) + 3, top: s.y(row) - 1, bottom: s.y(row + rows) + 1 })
  }

  /** Keeps the paper out of a part given in px. */
  clear(left: number, top: number, right: number, bottom: number): void {
    this.holes.push({ left, top, right, bottom })
  }

  /** The column in which a text of this length is centred on `x`. */
  colAt(x: number, length: number): number {
    return Math.round((x - this.s.x(0)) / this.s.cw - length / 2)
  }

  /** The column in which a text of this length stands in the middle. */
  centred(length: number): number {
    return this.cells.col + Math.floor((this.cells.cols - length) / 2)
  }
}

/** What a figure may know. */
export interface FigureInput {
  readonly state: PanelState
  readonly settings: Settings
  readonly machine: Machine
  readonly load: readonly number[]
  /** The row the figure is shown for; null for the dial. */
  readonly row: string | null
}

/** One figure of the measuring field: what it is called, what it reads, and its drawing. */
export interface Figure {
  readonly title: string
  readonly reading: string
  draw(plot: Plot): void
}

/** A number in 0..1 that is the same for the same `seed`: figures must not change from frame to frame. */
export function scatter(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}
