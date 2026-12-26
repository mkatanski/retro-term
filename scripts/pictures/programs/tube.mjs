// What the programs for the pictures have in common: the whole tube, measured in CSS px, until they are killed.
import { setInterval } from 'node:timers'
import { connect } from '../../../sdk/retro-term.mjs'

/** Row and column count from 1. */
export const write = (row, column, text) => process.stdout.write(`\x1b[${Math.round(row)};${Math.round(column)}H${text}`)

/** Gives the monitor, the size of the text area in cells and in px, and the options from the command line. */
export async function openTube(name) {
  const monitor = await connect({ name })
  const { cols, rows, cell } = monitor.state
  process.stdout.write('\x1b[?1049h\x1b[?25l\x1b[2J')
  setInterval(() => undefined, 60_000)
  return { monitor, cols, rows, cell, width: cols * cell.width, height: rows * cell.height, options: JSON.parse(process.argv[2] ?? '{}') }
}
