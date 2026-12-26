import type { LinearRgb, Phosphor } from '../gpu/phosphor'
import { resolveCellColors, type CellStyle } from '../gpu/text/cell-colors'
import { keptContrast, paletteColor, type Palette } from './palette'

const PLAIN: CellStyle = { fg: null, bg: null, bold: false, dim: false, swapped: false, solid: false }
const UNLIT: LinearRgb = [0, 0, 0]

/** What the tube shows for plain text in a colour of the palette, on nothing (COLOR-02, COLOR-04). */
export const textLight = (index: number, palette: Palette, phosphor: Phosphor): LinearRgb =>
  resolveCellColors({ ...PLAIN, fg: paletteColor(index, palette), floor: keptContrast(index, palette) }, phosphor).glyph

/** What it shows for a cell that is filled with it. */
export const fieldLight = (index: number, palette: Palette, phosphor: Phosphor): LinearRgb =>
  resolveCellColors({ ...PLAIN, bg: paletteColor(index, palette) }, phosphor).field ?? UNLIT
