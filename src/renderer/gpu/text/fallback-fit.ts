import type { CellBox } from './grid-metrics'

/** Measurements of a grapheme in em. `left` and `right` are the edges of the ink from the origin. */
export interface InkMetrics {
  readonly advance: number
  readonly left: number
  readonly right: number
  readonly ascent: number
  readonly descent: number
}

/** How to draw a grapheme of another font, in device px from the top-left corner of its cell. */
export interface FallbackPlacement {
  readonly fontSize: number
  readonly x: number
  readonly baseline: number
  readonly scaleX: number
}

/** Advance of Menlo and SF Mono: their letters fill a cell without any scaling. */
const MONOSPACE_ADVANCE = 0.602
/** Broad symbols in one cell are squeezed sideways down to this before they get smaller. */
const MIN_SQUEEZE = 0.72

const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high)

export function fitFallback(ink: InkMetrics, box: CellBox, cells: 1 | 2): FallbackPlacement {
  const width = cells * box.width
  const natural = cells === 2 ? width : width / MONOSPACE_ADVANCE
  const occupied = Math.max(ink.advance, ink.right - ink.left) * natural
  const narrowing = Math.min(1, width / occupied)
  const scaleX = Math.max(MIN_SQUEEZE, narrowing)
  const fontSize = Math.min((natural * narrowing) / scaleX, box.height / Math.max(ink.ascent + ink.descent, Number.EPSILON))

  const unit = fontSize * scaleX
  const centred = (width - ink.advance * unit) / 2
  return {
    fontSize,
    scaleX,
    x: clamp(centred, -ink.left * unit, width - ink.right * unit),
    baseline: clamp(box.baseline, ink.ascent * fontSize, box.height - ink.descent * fontSize),
  }
}
