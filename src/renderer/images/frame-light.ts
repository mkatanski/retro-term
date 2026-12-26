import { toDrive } from '../gpu/pictures/picture-tone'
import { toneOf } from '../gpu/pictures/exposure'
import type { PixelRect } from './image-store'
import type { LightGrid } from './light-record'
import type { PixelSize } from './picture-frame'
import { createWorkCanvas } from './work-canvas'

type Cells = Pick<LightGrid, 'cols' | 'rows'>

export interface LightRequest extends Cells {
  /** The part of the picture that is shown. */
  readonly source: PixelRect
  /** On a tube with one phosphor, which has its own idea of light and dark. */
  readonly isMonochrome: boolean
  /** Pixels that may be looked at. */
  readonly samples: number
}

export type MeasureLight = (bitmap: ImageBitmap, request: LightRequest) => LightGrid

/** Linear light for the numbers in a picture. */
const LINEAR = Float32Array.from({ length: 256 }, (_, value) => {
  const share = value / 255
  return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
})

/** The average light of each cell. `shine`: what a tube with one phosphor makes of the light of a pixel; null when it shows the colours. */
export function lightGrid(pixels: Uint8ClampedArray, { width, height }: PixelSize, { cols, rows }: Cells, shine: ((light: number) => number) | null): LightGrid {
  const levels = new Float32Array(cols * rows)
  const reds = shine === null ? new Float32Array(cols * rows) : null
  const counts = new Uint32Array(cols * rows)
  // One shade after the other would cost a root each.
  const shades = Float32Array.from({ length: 1025 }, (_, shade) => shine?.(shade / 1024) ?? shade / 1024)
  for (let y = 0, at = 0; y < height; y += 1) {
    const row = Math.floor((y * rows) / height) * cols
    for (let x = 0; x < width; x += 1, at += 4) {
      const cell = row + Math.floor((x * cols) / width)
      const [red, green, blue] = [LINEAR[pixels[at] ?? 0] ?? 0, LINEAR[pixels[at + 1] ?? 0] ?? 0, LINEAR[pixels[at + 2] ?? 0] ?? 0]
      const opacity = (pixels[at + 3] ?? 0) / 255
      levels[cell] = (levels[cell] ?? 0) + (shades[Math.round((0.2126 * red + 0.7152 * green + 0.0722 * blue) * 1024)] ?? 0) * opacity
      if (reds !== null) reds[cell] = (reds[cell] ?? 0) + Math.max(0, red - green - blue) * opacity
      counts[cell] = (counts[cell] ?? 0) + 1
    }
  }
  const average = (sums: Float32Array): Float32Array => sums.map((sum, cell) => sum / Math.max(1, counts[cell] ?? 0))
  return { cols, rows, levels: average(levels), ...(reds === null ? {} : { reds: average(reds) }) }
}

/**
 * Which pixels to look at: a grid of so many over that part of the picture. It is a little different each time, so that
 * no pattern can be made to fall between them.
 */
export function sampleArea(source: PixelRect, { cols, rows }: Cells, samples: number, random: () => number): { readonly from: PixelRect } & PixelSize {
  if (source.width * source.height <= samples) return { from: source, width: Math.max(cols, source.width), height: Math.max(rows, source.height) }
  const shape = Math.sqrt(samples / (source.width * source.height))
  // Where one side needs more than its share, less is left for the other.
  const most = { across: samples / Math.max(rows, source.height * shape), down: samples / Math.max(cols, source.width * shape) }
  const side = (from: number, length: number, count: number, least: number): readonly [number, number, number] => {
    const [wide, start] = [(length / count) * (1 + random() * 0.15), random()]
    const whole = Math.floor(length / wide - start)
    return whole < least ? [from, length, least] : [from + start * wide, whole * wide, whole]
  }
  const [x, width, across] = side(source.x, source.width, most.across, cols)
  const [y, height, down] = side(source.y, source.height, most.down, rows)
  return { from: { x, y, width, height }, width: across, height: down }
}

/** Looks at the pixels of pictures. */
export function createLightMeter(random: () => number = Math.random): MeasureLight {
  const prepare = createWorkCanvas()
  return (bitmap, { source, cols, rows, isMonochrome, samples }) => {
    // A closed bitmap has no size.
    if (bitmap.width === 0) return { cols, rows, levels: new Float32Array(cols * rows) }
    const { from, width, height } = sampleArea(source, { cols, rows }, samples, random)
    const { context } = prepare(width, height)
    context.imageSmoothingEnabled = false
    context.drawImage(bitmap, from.x, from.y, from.width, from.height, 0, 0, width, height)
    const tone = isMonochrome ? toneOf(bitmap) : null
    const { data } = context.getImageData(0, 0, width, height)
    // Even steps of drive look even: the light is about its cube.
    return lightGrid(data, { width, height }, { cols, rows }, tone === null ? null : (light) => toDrive(tone, light) ** 3)
  }
}
