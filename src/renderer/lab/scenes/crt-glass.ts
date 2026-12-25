import { createContactSheet } from '../../gpu/crt/lab/contact-sheet'
import { createTubeLab } from '../../gpu/crt/lab/tube-lab'
import { gridFromLines, REFERENCE_TEXT } from '../fixtures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams } from '../monitor'

const FIELDS = [
  { glass: 0, x: 0, y: 0 },
  { glass: 0.4, x: 0, y: 0 },
  { glass: 1, x: 0, y: 0 },
  { glass: 1, x: -1, y: -1 },
  { glass: 1, x: 1, y: 1 },
] as const

/**
 * GLASS-01, GLASS-02: the upper right of the display with clean glass, with the default dirt and with all of it, then with
 * the window in the upper left and in the lower right corner of its display: the light moves, the dirt does not.
 * Options: those of the `monitor` scene but ?glass; ?part=x,y,width,height (0..1 of the glass) for another part.
 */
const scene: LabScene = {
  async render({ width, height, dpr, params }) {
    const sheet = createContactSheet(2, 3, width, height, dpr)
    for (const { glass, x, y } of FIELDS) {
      const lab = await createTubeLab({ ...settingsFromParams(params), glass }, { still: true })
      const [left = 0.45, top = -0.02, w = 0.58, h = 0.5] = params.get('part')?.split(',').map(Number) ?? []
      const grid = gridFromLines(REFERENCE_TEXT, lab.metrics.cols, lab.metrics.rows)
      lab.draw(0, grid, { place: { x, y } })
      sheet.add(lab.canvas, lab.part(left, top, w, h), `glass ${glass * 100}, window at ${x}, ${y}`)
      lab.dispose()
    }
  },
}

export default scene
