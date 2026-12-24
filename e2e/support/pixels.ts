import { PNG } from 'pngjs'

export interface Rgb {
  readonly r: number
  readonly g: number
  readonly b: number
}

export interface Rgba extends Rgb {
  readonly a: number
}

export interface Image {
  readonly width: number
  readonly height: number
  readonly data: Uint8Array
}

export interface Region {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export function decodePng(file: Buffer): Image {
  const { width, height, data } = PNG.sync.read(file)
  return { width, height, data }
}

export function pixelAt(image: Image, x: number, y: number): Rgba {
  const offset = (Math.floor(y) * image.width + Math.floor(x)) * 4
  const [r = 0, g = 0, b = 0, a = 0] = image.data.subarray(offset, offset + 4)
  return { r, g, b, a }
}

/** The pixels of a region, clipped to the picture. */
function pixelsIn(image: Image, region: Region): Rgba[] {
  const left = Math.max(0, Math.floor(region.x))
  const top = Math.max(0, Math.floor(region.y))
  const right = Math.min(image.width, Math.ceil(region.x + region.width))
  const bottom = Math.min(image.height, Math.ceil(region.y + region.height))
  if (right <= left || bottom <= top) throw new Error(`Region ${JSON.stringify(region)} is outside the ${image.width}x${image.height} picture`)
  const pixels: Rgba[] = []
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) pixels.push(pixelAt(image, x, y))
  }
  return pixels
}

function average(pixels: readonly Rgba[]): Rgba {
  const sum = { r: 0, g: 0, b: 0, a: 0 }
  for (const pixel of pixels) {
    sum.r += pixel.r
    sum.g += pixel.g
    sum.b += pixel.b
    sum.a += pixel.a
  }
  const n = pixels.length
  return { r: sum.r / n, g: sum.g / n, b: sum.b / n, a: sum.a / n }
}

export const meanColor = (image: Image, region: Region): Rgba => average(pixelsIn(image, region))

const linear = (channel: number): number => {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** Relative luminance, 0..1. */
export const luminance = ({ r, g, b }: Rgb): number => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)

/** Mean colour of the brightest `fraction` of a region: the text, whatever surrounds it. */
export function brightestColor(image: Image, region: Region, fraction = 0.02): Rgba {
  const sorted = pixelsIn(image, region).sort((a, b) => luminance(b) - luminance(a))
  return average(sorted.slice(0, Math.max(1, Math.round(sorted.length * fraction))))
}

/**
 * `mean` is the average absolute channel difference (0..255), `changed` the fraction of pixels in which
 * any channel moved by more than `tolerance`.
 */
export function difference(before: Image, after: Image, region?: Region, tolerance = 8): { mean: number; changed: number } {
  if (before.width !== after.width || before.height !== after.height) throw new Error('The two pictures differ in size')
  const area = region ?? { x: 0, y: 0, width: before.width, height: before.height }
  const first = pixelsIn(before, area)
  const second = pixelsIn(after, area)
  let total = 0
  let changed = 0
  first.forEach((pixel, index) => {
    const other = second[index] ?? pixel
    const channels = [Math.abs(pixel.r - other.r), Math.abs(pixel.g - other.g), Math.abs(pixel.b - other.b)]
    total += channels.reduce((sum, value) => sum + value, 0)
    if (Math.max(...channels) > tolerance) changed += 1
  })
  return { mean: total / (first.length * 3), changed: changed / first.length }
}

/** Number of pixels of a region whose light changed by at least the given WCAG contrast ratio. */
export function contrastingPixels(before: Image, after: Image, region: Region, ratio: number): number {
  const second = pixelsIn(after, region)
  return pixelsIn(before, region).filter((pixel, index) => {
    const [first, other] = [luminance(pixel) + 0.05, luminance(second[index] ?? pixel) + 0.05]
    return Math.max(first, other) / Math.min(first, other) >= ratio
  }).length
}

/** HSV hue in degrees; 0 for greys. */
export function hue({ r, g, b }: Rgb): number {
  const max = Math.max(r, g, b)
  const span = max - Math.min(r, g, b)
  if (span === 0) return 0
  const sector = max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4
  return sector * 60
}

/** HSV saturation, 0..1. */
export function saturation({ r, g, b }: Rgb): number {
  const max = Math.max(r, g, b)
  return max === 0 ? 0 : (max - Math.min(r, g, b)) / max
}
