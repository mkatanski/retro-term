import { ANSI_PALETTE } from '../../contracts/ansi-palette'
import { CellFlag, UNDERLINE_STYLES, underlineFlags, type CellGrid } from '../../contracts/cell-grid'
import { createTextLab } from '../../gpu/text/lab/show-text'
import { gridFromLines } from '../fixtures'
import type { LabScene } from '../lab-scene'
import { settingsFromParams, showMonitor } from '../monitor'

const PLAIN = CellFlag.DefaultFg | CellFlag.DefaultBg

const ROWS: readonly (readonly [label: string, flags: number])[] = [
  ['plain', 0],
  ['bold', CellFlag.Bold],
  ['dim', CellFlag.Dim],
  ['italic', CellFlag.Italic],
  ['bold italic', CellFlag.Bold | CellFlag.Italic],
  ...UNDERLINE_STYLES.map((style) => [style, underlineFlags(style)] as const),
  ['overline', CellFlag.Overline],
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

const LINE_ROWS: readonly (readonly [label: string, flags: number])[] = [
  ...UNDERLINE_STYLES.map((style) => [style, underlineFlags(style)] as const),
  ['overline', CellFlag.Overline],
  ['all', underlineFlags('curly') | CellFlag.Overline | CellFlag.Strikethrough],
]
const LINE_LABEL = 9
/** Text, colour of the line below it, further flags. */
const LINE_SAMPLES: readonly (readonly [text: string, color: number | null, flags: number])[] = [
  ['agjqy MWA', null, 0],
  ['wrong gy', ANSI_PALETTE[1] ?? 0, 0],
  ['warn gjy', ANSI_PALETTE[11] ?? 0, 0],
  ['hint gjy', ANSI_PALETTE[12] ?? 0, 0],
  ['inverse', ANSI_PALETTE[1] ?? 0, CellFlag.Inverse],
  ['dim gjy', ANSI_PALETTE[1] ?? 0, CellFlag.Dim],
  ['漢字', null, 0],
]

/** TEXT-11 and TEXT-12: every kind of line, in the light of the text and in others. */
function linesGrid(cols: number, rows: number): CellGrid {
  const grid = gridFromLines([], cols, rows)
  LINE_ROWS.forEach(([label, lines], row) => {
    const put = (col: number, char: string, flags: number, color: number | null): void => {
      if (col >= cols || row >= rows) return
      const cell = row * cols + col
      grid.chars[cell] = char === ' ' ? '' : char
      grid.flags[cell] = PLAIN | flags | (color === null ? 0 : CellFlag.UnderlineColored)
      grid.underlineColor[cell] = color ?? 0
    }
    Array.from(label).forEach((char, col) => { put(col, char, 0, null) })
    let col = LINE_LABEL
    for (const [text, color, flags] of LINE_SAMPLES) {
      for (const char of text) {
        const isWide = char > '\u2e80'
        put(col, char, lines | flags | (isWide ? CellFlag.Wide : 0), color)
        if (isWide) put(col + 1, '', lines | flags | CellFlag.WideTail, color)
        col += isWide ? 2 : 1
      }
      col += 1
    }
  })
  return grid
}

function attributesGrid(cols: number, rows: number): CellGrid {
  const lines = ROWS.map(([label]) => `${label.padEnd(LABEL_WIDTH)}${SAMPLE.padEnd(25)}red Aa blue g field `)
  const grid = gridFromLines(lines, cols, rows)
  ROWS.forEach(([, flags], row) => { if (row < rows) style(grid, row, flags) })
  return grid
}

/**
 * TERM-02: every text attribute, or with lines=1 every line below and above the text (TEXT-11, TEXT-12). Options:
 * phosphor, font, raster=1, time (0.6 is the dark half of a blink), crt=1 for the complete monitor.
 */
const scene: LabScene = {
  async render(context) {
    const { params } = context
    const createGrid = params.get('lines') === '1' ? linesGrid : attributesGrid
    if (params.get('crt') === '1') {
      await showMonitor(context, settingsFromParams(params), ({ metrics }) => ({ grid: createGrid(metrics.cols, metrics.rows) }))
      return
    }
    const lab = await createTextLab(context)
    const { cols, rows } = lab.pass.metrics
    lab.show(createGrid(cols, rows), { time: Number(params.get('time') ?? 0) })
  },
}

export default scene
