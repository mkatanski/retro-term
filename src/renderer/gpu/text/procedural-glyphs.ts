import { drawBlockElement } from './block-elements'
import { drawBoxDrawing } from './box-drawing'
import { drawBraille } from './braille'
import type { CoverageBitmap } from './coverage-bitmap'
import type { CellBox } from './grid-metrics'
import { drawPowerline } from './powerline'

/** Glyphs that must fill the cell and join their neighbours are drawn here; null leaves the character to a font. */
export function drawProceduralGlyph(grapheme: string, box: CellBox): CoverageBitmap | null {
  const code = grapheme.codePointAt(0)
  if (code === undefined || grapheme.length !== 1) return null
  return drawBoxDrawing(code, box) ?? drawBlockElement(code, box) ?? drawBraille(code, box) ?? drawPowerline(code, box)
}

/** True for solid shapes that continue a neighbouring background and so must have exactly its colour. */
export function isAreaGlyph(grapheme: string): boolean {
  if (grapheme.length !== 1) return false
  const code = grapheme.charCodeAt(0)
  return (code >= 0x2580 && code <= 0x259f) || (code >= 0xe0b0 && code <= 0xe0b3)
}
