import type { PixelRect } from './image-store'
import type { PixelSize } from './picture-frame'
import { createWorkCanvas } from './work-canvas'

/** A part of a picture and where it goes. */
export interface Layer {
  readonly bitmap: ImageBitmap
  readonly from: PixelRect
  readonly x: number
  readonly y: number
  /** Replaces what is there, with its transparency; otherwise it is laid over that. */
  readonly overwrites: boolean
}

/** Lays pictures over a colour, 0xRRGGBBAA. */
export type Compose = (size: PixelSize, background: number, layers: readonly Layer[]) => ImageBitmap

export const allOf = ({ width, height }: PixelSize): PixelRect => ({ x: 0, y: 0, width, height })

const cssColor = (color: number): string =>
  `rgb(${[24, 16, 8].map((shift) => (color >>> shift) & 0xff).join(' ')} / ${(color & 0xff) / 0xff})`

/**
 * Makes the frames of films. The canvas is one of the CPU: the frames outlive the loss of the GPU, and none of them is
 * there before it is shown.
 */
export function createComposer(): Compose {
  const prepare = createWorkCanvas()
  return ({ width, height }, background, layers) => {
    const { canvas, context } = prepare(width, height)
    if ((background & 0xff) !== 0) {
      context.fillStyle = cssColor(background)
      context.fillRect(0, 0, width, height)
    }
    for (const { bitmap, from, x, y, overwrites } of layers) {
      if (overwrites) context.clearRect(x, y, from.width, from.height)
      context.drawImage(bitmap, from.x, from.y, from.width, from.height, x, y, from.width, from.height)
    }
    return canvas.transferToImageBitmap()
  }
}
