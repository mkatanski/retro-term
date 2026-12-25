import { capsOf } from '../catalog/caps'
import type { DrawerWords } from '../model/drawer-words'
import { drawCaps } from './caps'
import type { Columns } from './row'
import type { Surface } from './surface'

/**
 * How far the frame stays inside its last line, in row pitches: its outer edge is the edge of the line, so that the
 * filled button there ends with it. Above it runs on the edge of the first line, clear of the key caps on both sides.
 */
const BELOW = 0.05
/** The frame runs through the middle of the margins left and right of the rows. */
const OUTSET = 0.5

export const drawerEdge = (end: number): number => end + OUTSET

/** The heavy frame round a row and the lines of its drawer. It lies in the margins, so it cuts no row beside it. */
export function drawDrawerFrame(s: Surface, row: number, lines: number, end: number): void {
  const [left, right] = [s.x(-OUTSET), s.x(drawerEdge(end))]
  const [top, bottom] = [s.y(row), s.y(row + 1 + lines - BELOW)]
  s.strokes.rect(left, top, right - left, bottom - top, { width: 2.5, light: 1.7 })
}

/** Top and bottom of the frame of a button, in row pitches: the drawer's own frame runs below it. */
const [BUTTON_TOP, BUTTON_BOTTOM] = [0.08, 0.82]

/** A button of a drawer: its words in a frame, the chosen one filled, as everything that has the focus. */
function drawChoice(s: Surface, col: number, row: number, text: string, chosen: boolean): number {
  const words = ` ${text} `
  if (chosen) s.slab(col, row, words)
  else s.text(col, row, words)
  if (!chosen) s.strokes.rect(s.x(col), s.y(row + BUTTON_TOP), words.length * s.cw, (BUTTON_BOTTOM - BUTTON_TOP) * s.ch, { width: 1.5, light: 0.9 })
  return col + words.length + 2
}

/** What stands beside the label of the row that is being recorded. Returns where it ends. */
export function drawDrawerHead(s: Surface, row: number, { control }: Columns, words: DrawerWords): number {
  if (words.prompt !== null) {
    s.text(control, row, words.prompt, { hot: true })
    return control + words.prompt.length
  }
  if (words.caps === null) return control
  const { shortcut, struck, open } = words.caps
  const names = shortcut === '' ? [] : capsOf(shortcut)
  return drawCaps(s, control, row, open ? [...names, '  '] : names, 2, struck)
}

/** The lines below the row: what is asked, and the buttons in the last one. */
export function drawDrawerBody(s: Surface, row: number, lines: number, { label }: Columns, words: DrawerWords, target: string): void {
  s.area(0, row, s.metrics.cols, lines + 1, { kind: 'drawer', row: target })
  words.lines.slice(0, lines - 1).forEach((line, index) => {
    s.text(label, row + 1 + index, line, { hot: true })
  })
  let col = label
  for (const { id, key, text, chosen } of words.buttons) {
    const from = col
    if (key === null) col = drawChoice(s, col, row + lines, text, chosen)
    else {
      s.text(col, row + lines, key)
      s.text(col + key.length + 1, row + lines, text, { dim: true })
      col += key.length + 1 + text.length + 3
    }
    s.area(from - 1, row + lines, col - from - 1, 1, { kind: 'button', button: id })
  }
}
