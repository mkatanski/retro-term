import { CellFlag, type CursorState } from '../../contracts/cell-grid'
import { createTextLab } from '../../gpu/text/lab/show-text'
import { gridFromLines } from '../fixtures'
import type { LabScene } from '../lab-scene'

const LINES = ['user@host ~ % Żółć', 'inverse line Ż ok', 'wide 漢 cell'] as const

/**
 * TERM-06. Options: phosphor, font, style=block|underline|bar, focused=0, col, row (1 is an inverse line, row 2
 * column 5 a wide character).
 */
const scene: LabScene = {
  async render(context) {
    const { params } = context
    const lab = await createTextLab(context)
    const { cols, rows } = lab.pass.metrics
    const grid = gridFromLines(LINES, cols, rows)
    for (let col = 0; col < Math.min(cols, 20); col++) grid.flags[cols + col] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Inverse
    grid.flags[2 * cols + 5] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.Wide
    grid.flags[2 * cols + 6] = CellFlag.DefaultFg | CellFlag.DefaultBg | CellFlag.WideTail
    grid.chars[2 * cols + 6] = ''
    const style = (['block', 'underline', 'bar'] as const).find((name) => name === params.get('style')) ?? 'block'
    const cursor: CursorState = {
      style, col: Number(params.get('col') ?? 14), row: Number(params.get('row') ?? 0),
      visible: true, blink: true, focused: params.get('focused') !== '0', movedAt: 0,
    }
    lab.show(grid, { cursor })
  },
}

export default scene
