import { ANSI_PALETTE } from '../../contracts/ansi-palette'
import { createTextLab } from '../../gpu/text/lab/show-text'
import { gridFromLines, paintAnsiRows, TUI_TEXT } from '../fixtures'
import type { LabScene } from '../lab-scene'

/** Box drawing, blocks, fallback glyphs and the ANSI colours. Options: phosphor, font, raster=1. */
const scene: LabScene = {
  async render(context) {
    const lab = await createTextLab(context)
    const { cols, rows } = lab.pass.metrics
    const grid = gridFromLines(TUI_TEXT, cols, rows)
    paintAnsiRows(grid, TUI_TEXT.length + 1, ANSI_PALETTE)
    lab.show(grid)
  },
}

export default scene
