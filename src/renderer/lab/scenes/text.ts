import { createTextLab } from '../../gpu/text/lab/show-text'
import { gridFromLines, REFERENCE_TEXT } from '../fixtures'
import type { LabScene } from '../lab-scene'

/** The reference text in the real font. Options: phosphor, font, raster=1. */
const scene: LabScene = {
  async render(context) {
    const lab = await createTextLab(context)
    const { cols, rows } = lab.pass.metrics
    lab.show(gridFromLines(REFERENCE_TEXT, cols, rows), {
      cursor: { col: 0, row: REFERENCE_TEXT.length, visible: true, style: 'block', blink: false, focused: true, movedAt: 0 },
    })
  },
}

export default scene
