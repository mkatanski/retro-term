import { FONT_SIZES } from '@shared/settings'
import { cellBox } from '../gpu/text'

/** The next size that looks different on a display with this pixel ratio, or the same one at the end of the scale. */
export function zoomStep(fontSize: number, direction: 1 | -1, dpr: number): number {
  const { pixel } = cellBox(fontSize, dpr)
  const sizes = direction === 1 ? FONT_SIZES : [...FONT_SIZES].reverse()
  return sizes.find((size) => (cellBox(size, dpr).pixel - pixel) * direction > 0) ?? fontSize
}
