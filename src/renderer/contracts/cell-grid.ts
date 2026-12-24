/** Bit flags stored per cell. */
export const CellFlag = {
  Bold: 1 << 0,
  Dim: 1 << 1,
  Italic: 1 << 2,
  Underline: 1 << 3,
  Strikethrough: 1 << 4,
  Inverse: 1 << 5,
  Invisible: 1 << 6,
  Blink: 1 << 7,
  /** First half of a double-width character. */
  Wide: 1 << 8,
  /** Second half of a double-width character; `chars` is ''. */
  WideTail: 1 << 9,
  Selected: 1 << 10,
  /** `fg` holds no colour: use the phosphor's own text colour. */
  DefaultFg: 1 << 11,
  /** `bg` holds no colour: the cell emits no background light. */
  DefaultBg: 1 << 12,
} as const

/**
 * What the CRT should show: row-major, `row * cols + col`.
 * The terminal owns and mutates one instance; the renderer only reads it.
 */
export interface CellGrid {
  readonly cols: number
  readonly rows: number
  /** One grapheme per cell; '' for blank cells and wide tails. */
  readonly chars: string[]
  /** 0xRRGGBB, sRGB. Inverse and Selected are NOT applied; the renderer applies them. */
  readonly fg: Uint32Array
  readonly bg: Uint32Array
  readonly flags: Uint16Array
  /** When the cell last changed, in seconds on the RenderInput.time clock. Drives the "freshly written" flash. */
  readonly changedAt: Float64Array
  /** Grows by one whenever anything visible changed, so unchanged frames can skip work. */
  revision: number
}

export type CursorStyle = 'block' | 'underline' | 'bar'

export interface CursorState {
  readonly col: number
  readonly row: number
  readonly visible: boolean
  readonly style: CursorStyle
  readonly blink: boolean
  /** An unfocused window draws a hollow, steady block. */
  readonly focused: boolean
  /** Seconds; the blink restarts here so the cursor stays solid while typing. */
  readonly movedAt: number
}

const BLANK_FLAGS = CellFlag.DefaultFg | CellFlag.DefaultBg

export function createCellGrid(cols: number, rows: number): CellGrid {
  const size = cols * rows
  return {
    cols,
    rows,
    chars: new Array<string>(size).fill(''),
    fg: new Uint32Array(size),
    bg: new Uint32Array(size),
    flags: new Uint16Array(size).fill(BLANK_FLAGS),
    changedAt: new Float64Array(size).fill(Number.NEGATIVE_INFINITY),
    revision: 0,
  }
}
