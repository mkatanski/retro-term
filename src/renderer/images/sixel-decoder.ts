import { fitsLimits, MAX_SIDE } from './limits'
import type { PixelSize } from './picture-frame'
import { COLOR_REGISTERS, createRegisters, fromHls, fromPercent } from './sixel-colors'

/** Pixels as R, G, B, A, from the top left. */
export interface RawPicture extends PixelSize {
  readonly pixels: Uint8Array<ArrayBuffer>
}

export interface SixelPicture extends PixelSize {
  /** The part from the top left that anything was drawn in. The rest is transparent, however large it is said to be. */
  readonly drawn: PixelSize
  /** Memory it needs until pixels() was called. */
  readonly bytes: number
  /** What was drawn, put together only now. */
  readonly pixels: () => RawPicture
}

const BAND_HEIGHT = 6
/** Width of a band before anything is known about the picture. */
const FIRST_CAPACITY = 64
/** Encoders paint a pixel once or twice. Painting everything over and over is only meant to keep the terminal busy. */
const MAX_PAINTED = 4 * MAX_SIDE * MAX_SIDE
const MAX_PARAMETER = 100_000
const MAX_PARAMETERS = 5

const codeOf = (char: string): number => char.charCodeAt(0)
const FIRST_SIXEL = codeOf('?')
const LAST_SIXEL = codeOf('~')
const RETURN = codeOf('$')
const NEXT_BAND = codeOf('-')
const REPEAT = codeOf('!')
const COLOR = codeOf('#')
const RASTER = codeOf('"')
const SEPARATOR = codeOf(';')
const ZERO = codeOf('0')
const NINE = codeOf('9')

/** Six rows of pixels, `capacity` wide. */
interface Band {
  readonly pixels: Uint32Array
  readonly capacity: number
}

/**
 * Decodes sixel data as it arrives. Memory grows with what is drawn, not with the size the data claims. What is not
 * painted stays transparent, whatever the background parameter says.
 */
export class SixelDecoder {
  private readonly registers = createRegisters()
  private color = this.registers[0] ?? 0
  private readonly bands: Band[] = []
  private bandIndex = 0
  private x = 0
  private declared: PixelSize = { width: 0, height: 0 }
  private paintedWidth = 0
  private paintedHeight = 0
  private painted = 0
  private refused = false
  /** Command whose parameters are being read, 0 for none. */
  private command = 0
  private readonly parameters = new Uint32Array(MAX_PARAMETERS)
  private parameter = 0

  /** Takes characters from `from` on; returns the index of the first one that is not sixel data, or `to`. */
  read(text: string, from: number, to: number): number {
    for (let at = from; at < to; at += 1) {
      const code = text.charCodeAt(at)
      if (code >= FIRST_SIXEL && code <= LAST_SIXEL) {
        const count = this.command === REPEAT ? Math.max(1, this.parameters[0] ?? 0) : 1
        if (this.command !== 0) this.endCommand()
        this.draw(code - FIRST_SIXEL, count)
      } else if (code >= ZERO && code <= NINE) this.addDigit(code - ZERO)
      else if (code === SEPARATOR) this.parameter += 1
      else if (code === REPEAT || code === COLOR || code === RASTER) {
        this.endCommand()
        this.command = code
      } else if (code === RETURN || code === NEXT_BAND) {
        this.endCommand()
        this.x = 0
        if (code === NEXT_BAND) this.bandIndex += 1
      } else return at
    }
    return to
  }

  /** The finished picture, or null when nothing was drawn or it is too large. */
  finish(): SixelPicture | null {
    this.endCommand()
    const drawn = { width: this.paintedWidth, height: this.paintedHeight }
    const width = Math.max(this.declared.width, drawn.width)
    const height = Math.max(this.declared.height, drawn.height)
    if (this.refused || drawn.width === 0 || !fitsLimits(width, height)) return null
    const bytes = this.bands.reduce((sum, { pixels }) => sum + pixels.byteLength, 0)
    return { width, height, drawn, bytes, pixels: () => this.join(drawn) }
  }

  private join({ width, height }: PixelSize): RawPicture {
    const pixels = new Uint32Array(width * height)
    this.bands.forEach((band, index) => {
      for (let row = 0; row < BAND_HEIGHT && index * BAND_HEIGHT + row < height; row += 1) {
        const start = row * band.capacity
        pixels.set(band.pixels.subarray(start, start + Math.min(width, band.capacity)), (index * BAND_HEIGHT + row) * width)
      }
    })
    return { width, height, pixels: new Uint8Array(pixels.buffer) }
  }

  private addDigit(digit: number): void {
    const { parameter } = this
    if (parameter < MAX_PARAMETERS) this.parameters[parameter] = Math.min(MAX_PARAMETER, (this.parameters[parameter] ?? 0) * 10 + digit)
  }

  private endCommand(): void {
    const [first = 0, second = 0, third = 0, fourth = 0, fifth = 0] = this.parameters
    if (this.command === COLOR) this.useColor(first % COLOR_REGISTERS, second, third, fourth, fifth)
    else if (this.command === RASTER) {
      this.declared = { width: third, height: fourth }
      if (third > MAX_SIDE || fourth > MAX_SIDE) this.refused = true
    }
    this.command = 0
    this.parameter = 0
    this.parameters.fill(0)
  }

  private useColor(register: number, system: number, a: number, b: number, c: number): void {
    if (system === 1) this.registers[register] = fromHls(a, b, c)
    else if (system === 2) this.registers[register] = fromPercent(a, b, c)
    this.color = this.registers[register] ?? 0
  }

  private draw(bits: number, count: number): void {
    const { x } = this
    const end = x + count
    if (this.refused || end > MAX_SIDE) {
      this.refused = true
      return
    }
    this.x = end
    if (bits === 0) return
    if (this.bandIndex * BAND_HEIGHT >= MAX_SIDE || this.painted > MAX_PAINTED) {
      this.refused = true
      return
    }
    const { pixels, capacity } = this.bandFor(end)
    const { color } = this
    for (let row = 0; bits >> row !== 0; row += 1) {
      if (((bits >> row) & 1) === 0) continue
      if (count === 1) pixels[row * capacity + x] = color
      else pixels.fill(color, row * capacity + x, row * capacity + end)
      this.painted += count
      this.paintedHeight = Math.max(this.paintedHeight, this.bandIndex * BAND_HEIGHT + row + 1)
    }
    this.paintedWidth = Math.max(this.paintedWidth, end)
  }

  /** The band the beam is in, at least `width` wide. */
  private bandFor(width: number): Band {
    const band = this.bands[this.bandIndex]
    if (band !== undefined && band.capacity >= width) return band
    const { paintedWidth } = this
    // Most bands are as wide as the one above.
    const capacity = width <= paintedWidth ? paintedWidth : Math.min(MAX_SIDE, Math.max(FIRST_CAPACITY, width * 2))
    const pixels = new Uint32Array(capacity * BAND_HEIGHT)
    for (let row = 0; band !== undefined && row < BAND_HEIGHT; row += 1) {
      pixels.set(band.pixels.subarray(row * band.capacity, (row + 1) * band.capacity), row * capacity)
    }
    while (this.bands.length < this.bandIndex) this.bands.push({ pixels: new Uint32Array(0), capacity: 0 })
    const grown = { pixels, capacity }
    this.bands[this.bandIndex] = grown
    return grown
  }
}
