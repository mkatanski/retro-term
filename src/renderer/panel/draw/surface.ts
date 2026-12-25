import { CellFlag, createCellGrid, type CellGrid } from '../../contracts/cell-grid'
import type { GridMetrics } from '../../contracts/render'
import { StrokeList, type Pen } from '../../gpu/pictures'
import type { PageId } from '../catalog/rows'
import type { ButtonId, HintId } from '../model/events'

/** The text, cut with an ellipsis where it is longer than `cols`. */
export const shorten = (text: string, cols: number): string => (text.length <= cols ? text : `${text.slice(0, Math.max(0, cols - 1))}…`)

/** The end of a path says more than its beginning. */
export const shortenPath = (path: string, cols: number): string => (path.length <= cols ? path : `…${path.slice(path.length - Math.max(0, cols - 1))}`)

/** The text in lines of at most `cols` letters, broken between words. */
export function wrap(text: string, cols: number): string[] {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const last = lines.at(-1)
    if (last !== undefined && last.length + 1 + word.length <= cols) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

export interface Look {
  readonly dim?: boolean
  /** Driven harder than default text. Bold would do that too, but it closes the letters at the small size. */
  readonly hot?: boolean
  readonly inverse?: boolean
}

/** What a place on the screen is, for the pointer and for the widgets that lie over the drawing. */
export type Target =
  | { readonly kind: 'tab'; readonly page: PageId }
  | { readonly kind: 'row'; readonly row: string; readonly part: 'body' | 'label' | 'scale' | 'reading' | 'switch' | 'button' | 'caps' | 'value' | 'list' }
  | { readonly kind: 'stop'; readonly row: string; readonly index: number }
  | { readonly kind: 'hint'; readonly hint: HintId; readonly name: string }
  | { readonly kind: 'button'; readonly button: ButtonId }
  | { readonly kind: 'cap'; readonly key: string }
  /** An entry of the open list. */
  | { readonly kind: 'option'; readonly index: number }
  /** The line on which the text of a key is written, and each letter on it. */
  | { readonly kind: 'writing' }
  | { readonly kind: 'letter'; readonly at: number }
  | { readonly kind: 'notch'; readonly line: number }
  | { readonly kind: 'drawer'; readonly row: string }
  | { readonly kind: 'call' }
  | { readonly kind: 'find' }
  | { readonly kind: 'status' }

export interface HitArea {
  /** CSS px in the picture, as in GridMetrics. */
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly target: Target
  /** Of a slider's scale: where 0 and 100 lie. */
  readonly from?: number
  readonly to?: number
}

export type Direction = 'left' | 'right' | 'up' | 'down'
/** A triangle round a point; `size` is half its length, CSS px. */
export interface Arrow {
  readonly x: number
  readonly y: number
  readonly size: number
  readonly direction: Direction
}

const TOWARDS: Readonly<Record<Direction, readonly [number, number]>> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }
/** Half the base of an arrow, in its sizes. */
const ARROW_BASE = 1.3

/** From where to where a level line runs through an arrow; the same place twice where it misses it. */
function arrowAcross({ x, y, size, direction }: Arrow, at: number): readonly [number, number] {
  const [dx, dy] = TOWARDS[direction]
  if (dy === 0) {
    const share = 1 - Math.abs(at - y) / (size * ARROW_BASE)
    if (share <= 0) return [x, x]
    const [base, tip] = [x - dx * size, x + dx * size * (2 * share - 1)]
    return [Math.min(base, tip), Math.max(base, tip)]
  }
  // 0 at the tip, 1 at the base.
  const share = (1 - ((at - y) * dy) / size) / 2
  if (share < 0 || share > 1) return [x, x]
  return [x - size * ARROW_BASE * share, x + size * ARROW_BASE * share]
}

/** The parts of the screen that appear one after the other when it opens. */
export type Layer = 'dial' | 'rows' | 'field'

const HOT = 0xffffff
/** Row pitch for which the widths of the strokes were chosen. */
const NOMINAL_ROW = 26.5
/** In a picture that is hard to read nothing is fainter than this. */
const LEAST_LIGHT = 0.6

/** Strokes that grow with the text, but never become thinner than on the nominal screen. */
class ScaledStrokes extends StrokeList {
  readonly #factor: number
  readonly #least: number

  constructor(factor: number, least: number) {
    super()
    this.#factor = factor
    this.#least = least
  }

  override line(x0: number, y0: number, x1: number, y1: number, { width, light }: Pen): this {
    return super.line(x0, y0, x1, y1, { width: width * this.#factor, light: Math.max(light, this.#least) })
  }

  /** A line that only decorates: it stays faint where everything else is lifted. */
  faint(x0: number, y0: number, x1: number, y1: number, { width, light }: Pen): void {
    super.line(x0, y0, x1, y1, { width: width * this.#factor, light })
  }
}

/** Text cells, strokes and hit areas of one picture, all addressed in cells. */
export class Surface {
  readonly grid: CellGrid
  readonly strokes: ScaledStrokes
  readonly metrics: GridMetrics
  readonly areas: HitArea[] = []
  /** Which strokes belong to which layer: [layer, first stroke]. */
  readonly layers: [Layer, number][] = []
  /** False when the picture is so dark, blurred or noisy that dim text would be lost in it. */
  readonly #dimmable: boolean
  readonly #factor: number

  constructor(metrics: GridMetrics, dimmable = true) {
    this.metrics = metrics
    this.#dimmable = dimmable
    this.#factor = Math.max(1, metrics.cellHeight / NOMINAL_ROW)
    this.strokes = new ScaledStrokes(this.#factor, dimmable ? 0 : LEAST_LIGHT)
    this.grid = createCellGrid(metrics.cols, metrics.rows)
    this.grid.revision = 1
  }

  get cw(): number {
    return this.metrics.cellWidth
  }

  get ch(): number {
    return this.metrics.cellHeight
  }

  /** How much thicker than nominal the strokes are drawn. */
  get factor(): number {
    return this.#factor
  }

  /** Pen width that is this share of the row pitch at every size. */
  heavy(share: number): number {
    return (share * this.ch) / this.#factor
  }

  /** Pen width of this many CSS px at every size. */
  exact(px: number): number {
    return px / this.#factor
  }

  /** Left edge of a column, CSS px in the screen rect. Fractions are welcome. */
  x(col: number): number {
    return this.metrics.originX + col * this.cw
  }

  y(row: number): number {
    return this.metrics.originY + row * this.ch
  }

  /** Everything drawn from now on belongs to this layer. */
  layer(layer: Layer): void {
    this.layers.push([layer, this.strokes.count])
  }

  text(col: number, row: number, text: string, look: Look = {}): void {
    const { cols, rows, chars, flags, fg } = this.grid
    if (row < 0 || row >= rows) return
    ;[...text].forEach((char, offset) => {
      const at = col + offset
      if (at < 0 || at >= cols) return
      const cell = row * cols + at
      chars[cell] = char === ' ' ? '' : char
      fg[cell] = HOT
      flags[cell] = CellFlag.DefaultBg
        | (look.hot === true ? 0 : CellFlag.DefaultFg)
        | (look.dim === true && this.#dimmable ? CellFlag.Dim : 0)
        | (look.inverse === true ? CellFlag.Inverse : 0)
    })
  }

  textRight(end: number, row: number, text: string, look: Look = {}): void {
    this.text(end - [...text].length, row, text, look)
  }

  /** False when the picture is so dark, blurred or noisy that dark letters on a lit plate would close. */
  get hasPlates(): boolean {
    return this.#dimmable
  }

  /**
   * A lit plate with dark text, from half a column to half a column: that much wider than the text unless told
   * otherwise. Where it could not be read, a heavy frame with bright letters.
   */
  plate(col: number, row: number, text: string, from = col - 0.5, to = col + [...text].length + 0.5): void {
    const [first, last] = [Math.ceil(from), Math.floor(to)]
    const cells = text.padStart(text.length + col - first).padEnd(last - first)
    this.slab(first, row, cells, from, to)
    if (!this.hasPlates) return
    if (first > from) this.#half(first - 1, row, '▐', first - 0.25)
    if (last < to) this.#half(last, row, '▌', last + 0.25)
  }

  /** The same, of whole cells: as wide as its text with all blanks. */
  slab(col: number, row: number, text: string, from = col, to = col + [...text].length): void {
    this.text(col, row, text, this.hasPlates ? { inverse: true } : { hot: true })
    if (!this.hasPlates) this.box(from, row, to - from, 1, { width: 2.5, light: 2 })
  }

  /** Half a lit cell. Beyond the last column there are no cells, so a stroke of the same size stands in. */
  #half(col: number, row: number, char: string, middle: number): void {
    if (col >= 0 && col < this.grid.cols) this.text(col, row, char)
    else {
      const width = this.cw / 2
      this.strokes.line(this.x(middle), this.y(row) + width / 2, this.x(middle), this.y(row + 1) - width / 2, { width: width / this.#factor, light: 1 })
    }
  }

  /** A frame whose outer edge is exactly the edge of these cells, so that it encloses what a plate would fill. */
  box(col: number, row: number, cols: number, rows: number, pen: Pen): void {
    const half = (pen.width * this.#factor) / 2
    this.strokes.rect(this.x(col) + half, this.y(row) + half, cols * this.cw - 2 * half, rows * this.ch - 2 * half, pen)
  }

  /** A lit box of any size, with the dark shape of an arrow in it if there is one: a plate where no cells fit. */
  fill(x: number, y: number, width: number, height: number, arrow?: Arrow): void {
    const pen = { width: this.exact(2), light: 1 }
    for (let line = 1; line < height; line += 1) {
      const at = y + Math.min(line, height - 1)
      const [from, to] = arrow === undefined ? [x, x] : arrowAcross(arrow, at)
      if (from < to) this.strokes.line(x + 1, at, from - 1, at, pen).line(to + 1, at, x + width - 1, at, pen)
      else this.strokes.line(x + 1, at, x + width - 1, at, pen)
    }
  }

  /** Whole cells of one grey: 0 is unlit, 1 is the light of default text. */
  shade(col: number, row: number, cols: number, rows: number, level: number): void {
    const { chars, flags, fg } = this.grid
    const grey = Math.round(255 * level)
    for (let line = row; line < row + rows; line += 1) {
      for (let at = col; at < col + cols; at += 1) {
        if (at < 0 || at >= this.grid.cols || line < 0 || line >= this.grid.rows) continue
        const cell = line * this.grid.cols + at
        chars[cell] = '█'
        fg[cell] = (grey << 16) | (grey << 8) | grey
        flags[cell] = CellFlag.DefaultBg
      }
    }
  }

  /** The arrow that stands in the middle of a cell. */
  arrowIn(col: number, row: number, direction: Direction): Arrow {
    return { x: this.x(col + 0.5), y: this.y(row + 0.49), size: this.ch * 0.15, direction }
  }

  /** A small solid arrow in the middle of a cell. */
  arrow(col: number, row: number, direction: Direction, light = 1): void {
    this.drawArrow(this.arrowIn(col, row, direction), light)
  }

  drawArrow({ x: cx, y: cy, size, direction }: Arrow, light = 1): void {
    const [dx, dy] = TOWARDS[direction]
    const tip: [number, number] = [cx + dx * size, cy + dy * size]
    const base = (side: number): [number, number] => [cx - dx * size + dy * side * size * ARROW_BASE, cy - dy * size + dx * side * size * ARROW_BASE]
    this.strokes.polyline([tip, base(1), base(-1), tip, [cx - dx * size * 0.4, cy - dy * size * 0.4]], { width: 1.4, light })
  }

  /** A line of dashes. */
  dashes(x0: number, x1: number, y: number, pen: Pen): void {
    const [dash, gap] = [this.cw * 0.6, this.cw * 0.4]
    for (let x = x0; x < x1; x += dash + gap) this.strokes.line(x, y, Math.min(x1, x + dash), y, pen)
  }

  /** Remembers what lies in these cells. Later areas lie on top of earlier ones. */
  area(col: number, row: number, cols: number, rows: number, target: Target, scale?: { readonly from: number; readonly to: number }): void {
    this.areas.push({ x: this.x(col), y: this.y(row), width: cols * this.cw, height: rows * this.ch, target, ...scale })
  }
}
