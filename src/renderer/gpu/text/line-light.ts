import { hexToLinear, type LinearRgb, type Phosphor } from '../phosphor'
import { resolveCellColors, type CellColors } from './cell-colors'
import { luminance } from './color-space'
import { phosphorLight, sourceTint } from './phosphor-light'

/** Contrast of a line against what is behind it, and against its text. */
const SEEN = 3.02
const DISTINCT = 1.5
/** Where a field and its text leave no room for more. */
const BARELY_SEEN = 1.5
const AMBIENT = 0.05
const ROUNDING = 1e-6

/**
 * Light of an underline that has a colour of its own (TEXT-12). The COLOR tube shows the colour. A single phosphor
 * has only brighter and darker: the line is as bright as text of its colour would be, or as near to that as it can
 * be and still be told from the text above it (COLOR-02).
 */
export function lineLight(color: number, { glyph, field }: CellColors, phosphor: Phosphor): LinearRgb {
  if (!phosphor.monochrome) return hexToLinear(color)
  const text = resolveCellColors({ fg: color, bg: null, bold: false, dim: false, swapped: false, solid: false }, phosphor)
  const wanted = luminance(text.glyph)
  const base = luminance(phosphor.rasterCentre) + AMBIENT
  const [above, behind] = [luminance(glyph), field === null ? 0 : luminance(field)]

  const brighter = (than: number, contrast: number): number => contrast * (than + base) - base
  const darker = (than: number, contrast: number): number => (than + base) / contrast - base
  const nearest = (seen: number): number | null => {
    const fits = (level: number): boolean =>
      level >= 0 && level <= luminance(phosphor.hot) + ROUNDING
      && (level >= brighter(behind, seen) - ROUNDING || level <= darker(behind, seen) + ROUNDING)
      && (level >= brighter(above, DISTINCT) - ROUNDING || level <= darker(above, DISTINCT) + ROUNDING)
    const levels = [wanted, brighter(behind, seen), darker(behind, seen), brighter(above, DISTINCT), darker(above, DISTINCT)]
    const distance = (level: number): number => Math.abs(Math.cbrt(level) - Math.cbrt(wanted))
    return levels.filter(fits).reduce<number | null>((best, level) => (best === null || distance(level) < distance(best) ? level : best), null)
  }
  const level = nearest(SEEN) ?? nearest(BARELY_SEEN)
  return level === null ? glyph : phosphorLight(phosphor, level, sourceTint(color))
}
