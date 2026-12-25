import { CellFlag } from '../../contracts/cell-grid'
import { createTextLab } from '../../gpu/text/lab/show-text'
import { gridFromLines } from '../fixtures'
import type { LabScene } from '../lab-scene'

const LINES = [
  'const f = (a) => a <= 3 && a !== 0 || a >= 9',
  'x -> y  x <- y  a <-> b  a <--> b  c ---> d',
  'x => y  x <== y  a <=> b  a ==> b  c <=== d',
  'a == b  a === b  a != b  a !== b  // note',
  'xs |> map  f <| x  std::vec  https://x.y  a||b',
  '=====  ----  ////  >>=  <<<<<<<  ->>  <!--',
] as const

/** TEXT-07: every line with its signs joined, below it the letters as typed, and at the end all lines in bold. Options: phosphor, font. */
const scene: LabScene = {
  async render(context) {
    const lab = await createTextLab(context)
    const { cols, rows } = lab.pass.metrics
    // Slanted text is never joined, so one picture shows both.
    const grid = gridFromLines(LINES.flatMap((line) => [line, line]).concat(LINES), cols, rows)
    for (let cell = 0; cell < grid.flags.length; cell += 1) {
      const row = Math.floor(cell / cols)
      if (row < 2 * LINES.length && row % 2 === 1) grid.flags[cell] = (grid.flags[cell] ?? 0) | CellFlag.Italic | CellFlag.Dim
      if (row >= 2 * LINES.length) grid.flags[cell] = (grid.flags[cell] ?? 0) | CellFlag.Bold
    }
    grid.revision += 1
    lab.show(grid, { settings: { ligatures: true } })
  },
}

export default scene
