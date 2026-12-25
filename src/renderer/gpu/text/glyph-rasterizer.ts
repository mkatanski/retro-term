import { cropBitmap, downsample, shearRows, smearRight, type CoverageBitmap } from './coverage-bitmap'
import { fallbackFamily, isPrivateUse } from './fallback-family'
import { fitFallback, type InkMetrics } from './fallback-fit'
import type { GlyphImage, GlyphRequest } from './glyph-atlas'
import { FONT_PIXELS_PER_EM, type CellBox } from './grid-metrics'
import { drawLigatureTile } from './ligatures'
import { drawProceduralGlyph } from './procedural-glyphs'
import { isInVt323 } from './vt323-coverage'
import { VT323_FAMILY } from './vt323-font'

const MEASURE_SIZE = 100
/** No font has this one, so it looks like every other character that is missing. */
const MISSING = '\u{10fffd}'
const COMPARE_SIZE = 32
/**
 * Above this size the browser fills outlines; below it, it thickens letters, which closes the half-pixel
 * gaps in m and w. So VT323 is drawn larger than this and scaled down.
 */
const OUTLINE_SIZE = 257
/** Space around the cell for accents, smear and slant, in font pixels. */
const MARGIN = 3
const ITALIC_SLOPE = 0.2
/** Row of the letter, counted up from the baseline, that stays in place when the letter leans. */
const ITALIC_PIVOT = 3
/** Characters that are emoji only on request; without the selector the system may pick its colour version. */
const TEXT_BY_DEFAULT = /^(?=\p{Emoji})\P{Emoji_Presentation}$/u
const TEXT_SELECTOR = '\ufe0e'

const NOTHING: CoverageBitmap = { width: 0, height: 0, data: new Uint8Array() }

function toImage(coverage: CoverageBitmap, left: number, top: number): GlyphImage {
  const { bitmap, left: inkLeft, top: inkTop } = cropBitmap(coverage)
  const pixels = new Uint8Array(bitmap.data.length * 4).fill(255)
  bitmap.data.forEach((alpha, index) => { pixels[index * 4 + 3] = alpha })
  return { left: left + inkLeft, top: top + inkTop, width: bitmap.width, height: bitmap.height, colored: false, pixels }
}

/** Coverage of black text on an empty canvas. */
function alphaOf({ width, height, data }: ImageData): CoverageBitmap {
  const alpha = new Uint8Array(width * height)
  for (let index = 0; index < alpha.length; index++) alpha[index] = data[index * 4 + 3] ?? 0
  return { width, height, data: alpha }
}

/** Draws glyphs with the browser's fonts, or by our own rules where cells have to join. Needs loadVt323() first. */
export class GlyphRasterizer {
  readonly #context: OffscreenCanvasRenderingContext2D
  #box: CellBox

  constructor(box: CellBox) {
    const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
    if (context === null) throw new Error('No 2D canvas for drawing glyphs')
    this.#context = context
    this.#box = box
  }

  setBox(box: CellBox): void {
    this.#box = box
  }

  draw(request: GlyphRequest): GlyphImage {
    if (request.tile !== undefined) return toImage(drawLigatureTile(request.tile, this.#box, request.bold), 0, 0)
    const grapheme = request.grapheme.normalize('NFC')
    const procedural = drawProceduralGlyph(grapheme, this.#box)
    if (procedural !== null) return toImage(procedural, 0, 0)
    return isInVt323(grapheme) ? this.#drawVt323(grapheme, request) : this.#drawFallback(grapheme, request)
  }

  #drawVt323(grapheme: string, { bold, italic }: GlyphRequest): GlyphImage {
    const { pixel, baseline } = this.#box
    const margin = MARGIN * pixel
    const em = FONT_PIXELS_PER_EM * pixel
    const zoom = Math.max(1, Math.ceil(OUTLINE_SIZE / em))
    const { width, height } = this.#area(1)
    const context = this.#prepare(width * zoom, height * zoom)
    context.font = `${em * zoom}px ${VT323_FAMILY}`
    context.fillText(grapheme, margin * zoom, (margin + baseline) * zoom)
    let coverage = downsample(alphaOf(context.getImageData(0, 0, width * zoom, height * zoom)), zoom)
    // Half a font pixel is the font's own horizontal dot. A whole one would run into the next letter.
    if (bold) coverage = smearRight(coverage, Math.ceil(pixel / 2), Math.ceil(pixel / 2))
    if (italic) coverage = shearRows(coverage, margin + baseline - ITALIC_PIVOT * pixel, pixel, ITALIC_SLOPE)
    return toImage(coverage, -margin, -margin)
  }

  #drawFallback(grapheme: string, { bold, italic, wide }: GlyphRequest): GlyphImage {
    const text = !wide && TEXT_BY_DEFAULT.test(grapheme) ? grapheme + TEXT_SELECTOR : grapheme
    const cells = wide ? 2 : 1
    const style = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}`
    const family = fallbackFamily(grapheme)
    // A box in place of an icon says nothing, so the cell stays empty.
    if (isPrivateUse(grapheme) && this.#isMissing(text, family)) return toImage(NOTHING, 0, 0)
    const margin = MARGIN * this.#box.pixel
    const { fontSize, x, baseline, scaleX } = fitFallback(this.#measure(text, style, family), this.#box, cells)
    const { width, height } = this.#area(cells)
    const context = this.#prepare(width, height)
    context.font = `${style}${fontSize}px ${family}`
    context.setTransform(scaleX, 0, 0, 1, margin + x, margin + baseline)
    context.fillText(text, 0, 0)
    const drawn = context.getImageData(0, 0, width, height)
    const { data } = drawn
    const coverage = alphaOf(drawn)
    // Text is filled with black, so any other colour comes from a colour font.
    if (!data.some((channel, index) => index % 4 !== 3 && channel !== 0)) return toImage(coverage, -margin, -margin)

    const { bitmap, left, top } = cropBitmap(coverage)
    const pixels = new Uint8Array(bitmap.width * bitmap.height * 4)
    for (let row = 0; row < bitmap.height; row++) {
      const start = ((top + row) * width + left) * 4
      pixels.set(data.subarray(start, start + bitmap.width * 4), row * bitmap.width * 4)
    }
    return { left: left - margin, top: top - margin, width: bitmap.width, height: bitmap.height, colored: true, pixels }
  }

  #isMissing(text: string, family: string): boolean {
    const size = 2 * COMPARE_SIZE
    const [drawn, missing] = [text, MISSING].map((sample) => {
      const context = this.#prepare(size, size)
      context.font = `${COMPARE_SIZE}px ${family}`
      context.fillText(sample, COMPARE_SIZE / 2, 1.5 * COMPARE_SIZE)
      return alphaOf(context.getImageData(0, 0, size, size)).data
    })
    return drawn?.every((alpha, index) => alpha === missing?.[index]) ?? false
  }

  #measure(text: string, style: string, family: string): InkMetrics {
    this.#context.font = `${style}${MEASURE_SIZE}px ${family}`
    const { width, actualBoundingBoxLeft, actualBoundingBoxRight, actualBoundingBoxAscent, actualBoundingBoxDescent } = this.#context.measureText(text)
    return {
      advance: width / MEASURE_SIZE,
      left: -actualBoundingBoxLeft / MEASURE_SIZE,
      right: actualBoundingBoxRight / MEASURE_SIZE,
      ascent: actualBoundingBoxAscent / MEASURE_SIZE,
      descent: actualBoundingBoxDescent / MEASURE_SIZE,
    }
  }

  #area(cells: number): { width: number; height: number } {
    const { pixel, width, height } = this.#box
    return { width: cells * width + 2 * MARGIN * pixel, height: height + 2 * MARGIN * pixel }
  }

  /** An empty canvas of at least this size, ready for black text. */
  #prepare(width: number, height: number): OffscreenCanvasRenderingContext2D {
    const context = this.#context
    const { canvas } = context
    context.setTransform(1, 0, 0, 1, 0, 0)
    if (canvas.width < width || canvas.height < height) {
      canvas.width = Math.max(canvas.width, width)
      canvas.height = Math.max(canvas.height, height)
    } else {
      context.clearRect(0, 0, width, height)
    }
    context.fillStyle = '#000'
    context.textBaseline = 'alphabetic'
    return context
  }
}
