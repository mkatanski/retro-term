import type { CellGrid, CursorState } from '../../contracts/cell-grid'
import { STEADY_SIGNAL } from '../../contracts/signal'
import { createContactSheet } from '../../gpu/crt/lab/contact-sheet'
import { createTubeLab } from '../../gpu/crt/lab/tube-lab'
import { gridFromLines, TUI_TEXT } from '../fixtures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams } from '../monitor'

const MINUTE = 60
const FRAME = 0.1
/** Enough frames for the afterglow of the last picture to go. */
const SETTLED = 60
const CURSOR: CursorState = { col: 0, row: 1, visible: true, style: 'block', blink: false, focused: true, movedAt: 0 }

/**
 * TUBE-01, TUBE-03: what a picture leaves behind. The upper row shows an empty screen after it stood there for 2, 5 and
 * 20 minutes, the lower row the same screen 5 and 10 minutes later and after a degaussing.
 * Options: those of the `monitor` scene; ?burn=1 for the strongest ghost.
 */
const scene: LabScene = {
  async render({ width, height, dpr, params }) {
    const sheet = createContactSheet(3, 2, width, height, dpr)
    const lab = await createTubeLab(settingsFromParams(params), { still: true })
    const { cols, rows } = lab.metrics
    const picture = gridFromLines(TUI_TEXT, cols, rows)
    const empty = gridFromLines(['ls'], cols, rows)
    const part = lab.part(0, 0, 0.7, 0.5)

    let time = 0
    const show = (grid: CellGrid, degauss = 0): void => {
      for (let frame = 0; frame < SETTLED; frame += 1) {
        time += FRAME
        lab.draw(time, grid, { cursor: CURSOR, signal: { ...STEADY_SIGNAL, degauss: frame === 0 ? degauss : 0 } })
      }
    }
    const stand = (grid: CellGrid, minutes: number): void => {
      show(grid)
      lab.age(minutes * MINUTE)
      show(empty)
    }

    let stood = 0
    for (const minutes of [2, 5, 20]) {
      stand(picture, minutes - stood)
      stood = minutes
      sheet.add(lab.canvas, part, `the picture stood there for ${minutes} min`)
    }
    for (const minutes of [5, 10]) {
      stand(empty, 5)
      sheet.add(lab.canvas, part, `${minutes} min later`)
    }
    stand(picture, 20)
    show(empty, 1)
    sheet.add(lab.canvas, part, 'after another 20 min and a degaussing')
  },
}

export default scene
