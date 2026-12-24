import { ANSI_PALETTE } from '../../contracts/ansi-palette'
import { CellFlag, type CellGrid } from '../../contracts/cell-grid'
import { createTextLab } from '../../gpu/text/lab/show-text'
import { gridFromLines } from '../fixtures'
import type { LabScene } from '../lab-scene'

const PLAIN = CellFlag.DefaultFg | CellFlag.DefaultBg

const ROWS: readonly (readonly [label: string, flags: number])[] = [
  ['plain', 0],
  ['bold', CellFlag.Bold],
  ['dim', CellFlag.Dim],
  ['italic', CellFlag.Italic],
  ['bold italic', CellFlag.Bold | CellFlag.Italic],
  ['underline', CellFlag.Underline],
  ['strikethrough', CellFlag.Strikethrough],
  ['inverse', CellFlag.Inverse],
  ['selected', CellFlag.Selected],
  ['inverse selected', CellFlag.Inverse | CellFlag.Selected],
  ['bold inverse', CellFlag.Bold | CellFlag.Inverse],
  ['dim inverse', CellFlag.Dim | CellFlag.Inverse],
  ['hidden', CellFlag.Invisible],
  ['blink', CellFlag.Blink],
]
const LABEL_WIDTH = 18
const SAMPLE = 'mwMWHB agjqy ZAŻÓŁĆ #42'

function style(grid: CellGrid, row: number, flags: number): void {
  for (let col = LABEL_WIDTH; col < Math.min(grid.cols, LABEL_WIDTH + SAMPLE.length); col++) grid.flags[row * grid.cols + col] = PLAIN | flags
  // The same attributes on coloured text and on a coloured background.
  for (const [start, color] of [[43, ANSI_PALETTE[1]], [50, ANSI_PALETTE[4]]] as const) {
    for (let col = start; col < Math.min(grid.cols, start + 6); col++) {
      const cell = row * grid.cols + col
      grid.fg[cell] = color ?? 0
      grid.flags[cell] = CellFlag.DefaultBg | flags
    }
  }
  for (let col = 57; col < Math.min(grid.cols, 63); col++) {
    const cell = row * grid.cols + col
    grid.bg[cell] = ANSI_PALETTE[4] ?? 0
    grid.flags[cell] = CellFlag.DefaultFg | flags
  }
}

/** TERM-02: every text attribute. Options: phosphor, font, raster=1, time (0.6 is the dark half of a blink). */
const scene: LabScene = {
  async render(context) {
    const lab = await createTextLab(context)
    const { cols, rows } = lab.pass.metrics
    const lines = ROWS.map(([label]) => `${label.padEnd(LABEL_WIDTH)}${SAMPLE.padEnd(25)}red Aa blue g field `)
    const grid = gridFromLines(lines, cols, rows)
    ROWS.forEach(([, flags], row) => { if (row < rows) style(grid, row, flags) })
    lab.show(grid, { time: Number(context.params.get('time') ?? 0) })
  },
}

export default scene
