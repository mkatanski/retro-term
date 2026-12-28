import { changesOf, type Change } from '../catalog/values'
import { shorten, wrap } from '../draw/surface'
import { changesInView } from '../layout'
import type { Figure, FigureInput, Plot } from './plot'

/** Columns between the longest name and the values. */
const GAP = 2
/** With less room than this for them there are only names. */
const VALUE_COLS = 6

/** From present to factory; where that is too long, what the factory says is worth more. */
const valueFor = (from: string, to: string, cols: number): string => {
  const both = `${from} > ${to}`
  return both.length <= cols ? both : shorten(`> ${to}`, cols)
}

/** The small field: each value below its name while all of them fit like that, else only names. */
function drawCompact(plot: Plot, changes: readonly Change[]): void {
  const { cells } = plot
  const [col, width, room] = [cells.col + 2, cells.cols - 4, cells.rows - 2]
  const paired = 2 * changes.length <= room
  const lines = changes.length === 0 ? wrap('EVERYTHING IS AS IT LEFT THE FACTORY', width)
    : changes.flatMap(({ row, from, to }) => [shorten(row.label, width), ...(paired ? [` ${valueFor(from, to, width - 1)}`] : [])])
  const fits = lines.length <= room
  for (const [index, line] of (fits ? lines : lines.slice(0, room - 1)).entries()) {
    plot.label(col, cells.row + 1 + index, line, { dim: changes.length === 0 || (paired && index % 2 === 1) })
  }
  if (!fits) plot.label(col, cells.row + room, `AND ${lines.length - room + 1} MORE`, { dim: true })
}

/** `first` is the change the list begins with once it has been scrolled. */
function draw(plot: Plot, all: readonly Change[], first: number, asked: boolean): void {
  if (plot.compact) {
    drawCompact(plot, all)
    return
  }
  const { cells } = plot
  const room = cells.rows - 2
  const col = cells.col + 2
  const width = cells.cols - 4
  const changes = all.slice(first)
  const fits = changes.length <= room
  const shown = fits ? changes : changes.slice(0, Math.max(0, room - 1))
  const labelCols = Math.max(0, ...shown.map(({ row }) => row.label.length)) + GAP
  if (changes.length === 0) plot.label(col, cells.row + 1, 'EVERYTHING IS AS IT LEFT THE FACTORY', { dim: true })
  shown.forEach(({ row, from, to }, index) => {
    const line = cells.row + 1 + index
    plot.label(col, line, shorten(row.label, width))
    if (width - labelCols >= VALUE_COLS) plot.label(col + labelCols, line, valueFor(from, to, width - labelCols))
  })
  if (!fits) plot.label(col, cells.row + 1 + shown.length, `AND ${changes.length - shown.length} MORE${asked ? ', DOWN SHOWS THEM' : ''}`, { dim: true })
}

/** Everything a restore would change, from present to factory. */
export function restoreList({ state, settings }: FigureInput): Figure {
  const changes = changesOf(settings, state.servers)
  const reading = changes.length === 0 ? 'NOTHING CHANGED' : changes.length === 1 ? '1 CHANGE' : `${changes.length} CHANGES`
  return { title: 'BACK TO THE FACTORY', reading, draw: (plot) => { draw(plot, changes, state.restore === null ? 0 : changesInView(state).first, state.restore !== null) } }
}
