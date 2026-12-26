import type { ScreenArea } from '../contracts/pictures'
import type { GridMetrics } from '../contracts/render'
import type { Link } from './find-link'

/** Pictures over the text of the terminal, and where its cells are. */
export interface LyingPictures {
  readonly images: readonly ScreenArea[]
  readonly metrics: Pick<GridMetrics, 'cellWidth' | 'cellHeight' | 'originX' | 'originY'>
}

/** Whether a picture lies on part of the link. The address may go on under there, and lead elsewhere than it seems (LINK-03). */
export function isUnderPicture({ parts }: Link, { images, metrics: { cellWidth, cellHeight, originX, originY } }: LyingPictures): boolean {
  return parts.some(({ row, from, to }) => images.some(({ x, y, width, height }) =>
    x < originX + to * cellWidth && x + width > originX + from * cellWidth && y < originY + (row + 1) * cellHeight && y + height > originY + row * cellHeight))
}
