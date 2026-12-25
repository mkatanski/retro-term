import { FONT_SIZES } from '@shared/settings'
import { computeLayout, type Size } from '../chassis/layout'
import { computeGridMetrics } from '../gpu/text'

/** From here on the measuring field stands beside the controls. */
export const WIDE_COLS = 104
export const WIDE_ROWS = 20
const SMALLEST = 18.75

/** The text size of the screens that are not the terminal: the largest that still leaves room for a wide layout. */
export function panelFontSize(window: Size, dpr: number): number {
  const { screen, scale } = computeLayout(window)
  const fits = (size: number): boolean => {
    const { cols, rows } = computeGridMetrics(screen, size, dpr, scale)
    return cols >= WIDE_COLS && rows >= WIDE_ROWS
  }
  return FONT_SIZES.filter((size) => size > SMALLEST && fits(size)).at(-1) ?? SMALLEST
}
